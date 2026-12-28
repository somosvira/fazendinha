// Caixa de arremates: documentos enviados (PDF ou foto) viram propostas "Para conferir". Nada aqui cria
// compra, animal ou condomínio: isso só acontece quando o usuário confere e clica em "Registrar arremate",
// e então `vincularPropostaTx` marca a proposta e anexa os documentos à compra, na mesma transação.
import crypto from "node:crypto";
import type { Prisma, PropostaArremate, TipoDocumentoFinanceiro } from "@prisma/client";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { getStorage } from "../../lib/storage.js";
import { papeisDoParceiro, parceiroComercial } from "../financeiro/papeis.js";
import { auditar } from "../pecuaria/rebanho/regras.js";
import { transacaoPecuaria } from "../pecuaria/transacao.js";
import { extrairDocumento, LeituraFalhouError, LeituraIndisponivelError, type ArquivoLeitura } from "./leitura.js";
import { avisoSemValores, consolidarProposta, extracaoSchema, somenteDigitos, type CamposProposta, type ExtracaoDocumento, type ParceiroRef } from "./leitura.calc.js";
import { LeiloesError } from "./schemas.js";

export const MAX_DOCUMENTO_ARREMATE_BYTES = 10 * 1024 * 1024;

/** Formato pelos primeiros bytes (o nome e o tipo declarado não são confiáveis). */
export function detectarFormato(buffer: Buffer): { mimeType: string; extensao: string } | null {
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return { mimeType: "application/pdf", extensao: "pdf" };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mimeType: "image/jpeg", extensao: "jpg" };
  if (buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return { mimeType: "image/png", extensao: "png" };
  if (buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") return { mimeType: "image/webp", extensao: "webp" };
  return null;
}

type Leitor = (arquivo: ArquivoLeitura) => Promise<ExtracaoDocumento>;
type Db = Prisma.TransactionClient | typeof prisma;

async function contextoConsolidacao(db: Db) {
  const [config, parceiros] = await Promise.all([
    db.configuracaoLeiloes.findUnique({ where: { id: 1 }, select: { documentosComprador: true } }),
    db.parceiro.findMany({
      where: { ativo: true, ...parceiroComercial },
      select: { id: true, nome: true, tipo: true, documento: true, papeis: { select: { papel: true } } },
    }),
  ]);
  return {
    documentosNos: config?.documentosComprador ?? [],
    parceiros: parceiros.map((p): ParceiroRef => ({ id: p.id, nome: p.nome, documento: p.documento ? somenteDigitos(p.documento) : null, papeis: papeisDoParceiro(p) })),
  };
}

const extracaoGuardada = (json: unknown) => { const r = extracaoSchema.safeParse(json); return r.success ? r.data : null; };

export async function receberDocumento(
  input: { propriedadeId: number; usuarioId: number | null; nome: string; buffer: Buffer; origem: "UPLOAD" | "EMAIL" },
  ler: Leitor = (a) => extrairDocumento(a),
) {
  if (!input.buffer.length) throw new LeiloesError("VALIDACAO", "O arquivo está vazio");
  if (input.buffer.length > MAX_DOCUMENTO_ARREMATE_BYTES) throw new LeiloesError("VALIDACAO", "O arquivo passa de 10 MB");
  const formato = detectarFormato(input.buffer);
  if (!formato) throw new LeiloesError("VALIDACAO", "Formato não suportado. Envie PDF, JPG, PNG ou WEBP");
  const nome = input.nome.trim().slice(0, 180) || `documento.${formato.extensao}`;
  const sha256 = crypto.createHash("sha256").update(input.buffer).digest("hex");

  const existente = await prisma.documentoArremate.findUnique({
    where: { sha256 }, select: { propriedadeId: true, propostaId: true },
  });
  if (existente) {
    if (existente.propriedadeId !== input.propriedadeId) throw new LeiloesError("CONFLITO", "Este arquivo já foi enviado em outro sítio");
    const proposta = existente.propostaId ? await prisma.propostaArremate.findFirst({
      where: { id: existente.propostaId, propriedadeId: input.propriedadeId }, select: { id: true, situacao: true },
    }) : null;
    if (!proposta) throw new LeiloesError("CONFLITO", "Este arquivo já foi enviado");
    return { propostaId: proposta.id, situacao: proposta.situacao, duplicado: true };
  }

  // Guarda antes de ler: o documento fica salvo mesmo que a leitura falhe.
  const storage = await getStorage();
  const storageKey = `${env.STORAGE_NAMESPACE}/leiloes/documentos/${sha256}.${formato.extensao}`;
  const put = await storage.putObject({ key: storageKey, body: input.buffer, contentType: formato.mimeType });

  let extracao: ExtracaoDocumento | null = null;
  let erroLeitura: string | null = null;
  try { extracao = await ler({ buffer: input.buffer, mimeType: formato.mimeType, nome }); }
  catch (erro) { erroLeitura = erro instanceof LeituraFalhouError || erro instanceof LeituraIndisponivelError ? erro.message : "A leitura automática falhou."; }

  try {
    return await transacaoPecuaria(async (tx) => {
      const documento = {
        propriedadeId: input.propriedadeId, origem: input.origem, nome, mimeType: formato.mimeType, tamanhoBytes: input.buffer.length,
        sha256, storageKey: put.storageKey, bucket: put.bucket, tipoDetectado: extracao?.tipoDocumento ?? null,
        ...(extracao ? { extracao: extracao as unknown as Prisma.InputJsonValue } : {}), erroLeitura, criadoPorId: input.usuarioId,
      };
      if (!extracao) {
        // Ilegível: o usuário preenche tudo à mão, então nenhum campo é marcado como pendente.
        const campos = { ...consolidarProposta([], { documentosNos: [], parceiros: [] }), origens: {}, avisos: [] };
        const proposta = await tx.propostaArremate.create({ data: {
          propriedadeId: input.propriedadeId, situacao: "ILEGIVEL", chaveDedupe: null, campos: campos as unknown as Prisma.InputJsonValue,
          motivo: erroLeitura, criadoPorId: input.usuarioId,
        } });
        await tx.documentoArremate.create({ data: { ...documento, propostaId: proposta.id } as Prisma.DocumentoArremateUncheckedCreateInput });
        return { propostaId: proposta.id, situacao: proposta.situacao, duplicado: false };
      }

      const ctx = await contextoConsolidacao(tx);
      const sozinho = consolidarProposta([extracao], ctx);
      const aberta = sozinho.chaveDedupe
        ? await tx.propostaArremate.findFirst({
            where: { propriedadeId: input.propriedadeId, chaveDedupe: sozinho.chaveDedupe, situacao: "PARA_CONFERIR" },
            select: { id: true, documentos: { orderBy: { criadoEm: "asc" }, select: { extracao: true } } },
          })
        : null;
      if (aberta) {
        const anteriores = aberta.documentos.map((d) => extracaoGuardada(d.extracao)).filter((e): e is ExtracaoDocumento => !!e);
        const campos = consolidarProposta([...anteriores, extracao], ctx);
        await tx.propostaArremate.update({ where: { id: aberta.id }, data: { campos: campos as unknown as Prisma.InputJsonValue } });
        await tx.documentoArremate.create({ data: { ...documento, propostaId: aberta.id } as Prisma.DocumentoArremateUncheckedCreateInput });
        return { propostaId: aberta.id, situacao: "PARA_CONFERIR" as const, duplicado: false };
      }
      const proposta = await tx.propostaArremate.create({ data: {
        propriedadeId: input.propriedadeId, situacao: "PARA_CONFERIR", chaveDedupe: sozinho.chaveDedupe,
        campos: sozinho as unknown as Prisma.InputJsonValue, criadoPorId: input.usuarioId,
      } });
      await tx.documentoArremate.create({ data: { ...documento, propostaId: proposta.id } as Prisma.DocumentoArremateUncheckedCreateInput });
      return { propostaId: proposta.id, situacao: proposta.situacao, duplicado: false };
    });
  } catch (erro) {
    // A chave é o sha256: se um envio concorrente do mesmo arquivo gravou primeiro, o objeto é dele e fica.
    const emUso = await prisma.documentoArremate.findUnique({ where: { sha256 }, select: { id: true } }).catch(() => undefined);
    // Só remova se o banco confirmou a ausência. Uma falha nessa leitura
    // não prova que outro envio não tenha vinculado a mesma chave.
    if (emUso === null) { try { await storage.deleteObject({ key: put.storageKey }); } catch { /* sobra no R2; não esconde o erro original */ } }
    throw erro;
  }
}

// ---------- leitura ----------

const pendencias = (campos: CamposProposta) => Object.values(campos.origens ?? {}).filter((o) => o !== "lido").length;

// Versões anteriores gravavam a resposta bruta do provedor junto do motivo de falha.
const erroDeLeituraPublico = (texto: string | null) => texto?.startsWith("A leitura automática falhou:") ? "A leitura automática falhou." : texto;

// O registro manual mantém a falha antiga. Só o descarte substitui o motivo por texto do operador.
function motivoPublico({ situacao, motivo }: Pick<PropostaArremate, "situacao" | "motivo">) {
  return situacao === "DESCARTADA" ? motivo : erroDeLeituraPublico(motivo);
}

/** Oculta lance e comissão nos campos e nos avisos, inclusive quando a comissão é percentual. */
function camposVisiveis(campos: CamposProposta, veValores: boolean): CamposProposta {
  if (veValores) return campos;
  return { ...campos, valores: { lanceParcela: null, parcelas: campos.valores.parcelas, comissaoPct: null }, avisos: campos.avisos.filter(avisoSemValores) };
}

const ABERTAS = ["PARA_CONFERIR", "ILEGIVEL"] as const;
const resumoDocumento = { id: true, nome: true, tipoDetectado: true, origem: true } as const;
const resumoProposta = {
  id: true, situacao: true, criadoEm: true, motivo: true, arremateId: true, campos: true,
} as const;

export async function listarPropostas(propriedadeId: number | null, situacao: "abertas" | "todas", veValores: boolean) {
  const propostas = await prisma.propostaArremate.findMany({
    where: { ...(propriedadeId ? { propriedadeId } : {}), ...(situacao === "abertas" ? { situacao: { in: [...ABERTAS] } } : {}) },
    select: { ...resumoProposta, documentos: { orderBy: { criadoEm: "asc" }, select: resumoDocumento } },
    orderBy: { criadoEm: "desc" },
    take: 200,
  });
  return propostas.map((p) => {
    const campos = camposVisiveis(p.campos as unknown as CamposProposta, veValores);
    return {
      id: p.id, situacao: p.situacao, criadoEm: p.criadoEm, motivo: motivoPublico(p), arremateId: p.arremateId,
      leilao: { nome: campos.leilao.nome, data: campos.leilao.data, lote: campos.leilao.lote, leiloeiraNome: campos.leilao.leiloeiraNome },
      animal: { nome: campos.animal.nome, registro: campos.animal.registro },
      valores: veValores ? campos.valores : null,
      compradores: campos.compradores.length,
      pendencias: pendencias(campos),
      avisos: campos.avisos.length,
      documentos: p.documentos.map((d) => ({ id: d.id, nome: d.nome, tipo: d.tipoDetectado, origem: d.origem })),
    };
  });
}

export async function detalheProposta(id: string, propriedadeId: number | null, veValores: boolean) {
  const p = await prisma.propostaArremate.findFirst({
    where: { id, ...(propriedadeId ? { propriedadeId } : {}) },
    select: {
      ...resumoProposta, propriedadeId: true,
      documentos: {
        orderBy: { criadoEm: "asc" },
        select: { ...resumoDocumento, mimeType: true, erroLeitura: true, criadoEm: true },
      },
    },
  });
  if (!p) throw new LeiloesError("NAO_ENCONTRADO", "Proposta não encontrada");
  return {
    id: p.id, propriedadeId: p.propriedadeId, situacao: p.situacao, criadoEm: p.criadoEm, motivo: motivoPublico(p), arremateId: p.arremateId,
    campos: camposVisiveis(p.campos as unknown as CamposProposta, veValores),
    documentos: p.documentos.map((d) => ({ id: d.id, nome: d.nome, mimeType: d.mimeType, tipo: d.tipoDetectado, origem: d.origem, erroLeitura: erroDeLeituraPublico(d.erroLeitura), criadoEm: d.criadoEm })),
  };
}

export async function linkDocumento(id: string, propriedadeId: number | null) {
  const d = await prisma.documentoArremate.findFirst({
    where: { id, ...(propriedadeId ? { propriedadeId } : {}) },
    select: { storageKey: true, mimeType: true, nome: true },
  });
  if (!d) throw new LeiloesError("NAO_ENCONTRADO", "Documento não encontrado");
  // Sem filename: sem "Content-Disposition: attachment", o PDF/foto abre na própria tela da conferência.
  return { url: await (await getStorage()).getSignedDownloadUrl({ key: d.storageKey, ttlSeconds: 600 }), mimeType: d.mimeType, nome: d.nome };
}

// ---------- decisões ----------

export async function descartarProposta(id: string, propriedadeId: number, motivo: string, usuarioId: number | null) {
  const texto = motivo.trim();
  if (texto.length < 3) throw new LeiloesError("VALIDACAO", "Explique o motivo do descarte", "motivo");
  const r = await prisma.propostaArremate.updateMany({
    where: { id, propriedadeId, situacao: { in: [...ABERTAS] } },
    data: { situacao: "DESCARTADA", motivo: texto.slice(0, 500), resolvidoEm: new Date(), resolvidoPorId: usuarioId },
  });
  if (!r.count) {
    const existe = await prisma.propostaArremate.findFirst({ where: { id, propriedadeId } });
    throw existe ? new LeiloesError("CONFLITO", "Esta proposta já foi registrada ou descartada") : new LeiloesError("NAO_ENCONTRADO", "Proposta não encontrada");
  }
}

const TIPO_FINANCEIRO: Record<string, TipoDocumentoFinanceiro> = { CONTRATO: "CONTRATO", BOLETO: "BOLETO" };

/** Chamado dentro da transação do registro: marca a proposta e anexa seus documentos à compra. */
export async function vincularPropostaTx(
  tx: Prisma.TransactionClient,
  input: { propostaId: string; propriedadeId: number; arremateId: string; operacaoId: string; usuarioId: number | null },
) {
  const proposta = await tx.propostaArremate.findFirst({
    where: { id: input.propostaId, propriedadeId: input.propriedadeId },
    select: {
      id: true, situacao: true, arremateId: true,
      documentos: { select: {
        sha256: true, nome: true, bucket: true, storageKey: true, tipoDetectado: true, mimeType: true, tamanhoBytes: true,
      } },
    },
  });
  if (!proposta) throw new LeiloesError("NAO_ENCONTRADO", "Proposta não encontrada");
  if (proposta.situacao === "REGISTRADA" && proposta.arremateId === input.arremateId) return; // repetição do mesmo registro
  const r = await tx.propostaArremate.updateMany({
    where: { id: proposta.id, situacao: { in: [...ABERTAS] } },
    data: { situacao: "REGISTRADA", arremateId: input.arremateId, resolvidoEm: new Date(), resolvidoPorId: input.usuarioId },
  });
  if (!r.count) throw new LeiloesError("CONFLITO", "Esta proposta já foi registrada ou descartada");
  if (!proposta.documentos.length) return;
  const existentes = await tx.documentoFinanceiro.findMany({
    where: { sha256: { in: proposta.documentos.map(d => d.sha256) } }, select: { sha256: true },
  });
  const anexados = new Set(existentes.map(d => d.sha256));
  for (const d of proposta.documentos) {
    if (anexados.has(d.sha256)) continue;
    const documento = await tx.documentoFinanceiro.create({ data: {
      tipo: TIPO_FINANCEIRO[d.tipoDetectado ?? ""] ?? "OUTRO", nome: d.nome, storageDriver: "r2", bucket: d.bucket, storageKey: d.storageKey,
      mimeType: d.mimeType, tamanhoBytes: d.tamanhoBytes, sha256: d.sha256, operacaoId: input.operacaoId,
    } });
    await auditar(tx, { entidade: "DocumentoFinanceiro", entidadeId: documento.id, acao: "ANEXADO", usuarioId: input.usuarioId, propriedadeId: input.propriedadeId, depois: { operacaoId: input.operacaoId, propostaId: proposta.id, nome: d.nome } });
  }
}

// ---------- configuração ----------

export async function lerConfiguracao() {
  const config = await prisma.configuracaoLeiloes.findUnique({ where: { id: 1 } });
  return { documentosComprador: config?.documentosComprador ?? [] };
}

export async function salvarConfiguracao(input: { documentosComprador: string[] }, usuarioId: number | null) {
  const preenchidos = input.documentosComprador.filter((l) => l.trim());
  const documentos = [...new Set(preenchidos.map(somenteDigitos))];
  if (preenchidos.some((l) => /[^\d\s./-]/.test(l)) || documentos.some((d) => d.length !== 11 && d.length !== 14))
    throw new LeiloesError("VALIDACAO", "Informe CPF (11 dígitos) ou CNPJ (14 dígitos)", "documentosComprador");
  if (documentos.length > 20) throw new LeiloesError("VALIDACAO", "Cadastre até 20 documentos", "documentosComprador");
  const config = await prisma.configuracaoLeiloes.upsert({
    where: { id: 1 },
    create: { id: 1, documentosComprador: documentos, atualizadoPorId: usuarioId },
    update: { documentosComprador: documentos, atualizadoPorId: usuarioId },
  });
  return { documentosComprador: config.documentosComprador };
}
