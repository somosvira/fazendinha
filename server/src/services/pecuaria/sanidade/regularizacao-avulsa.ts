import type { AplicacaoProduto, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../db.js";
import { conferirAnimalNoFato } from "../fatos.js";
import { paginaSubstitutosSchema } from "../protocolos/substitutos.js";
import { auditar, RebanhoError, travarAnimais } from "../rebanho/regras.js";
import { operacaoIdempotenteTx } from "../reproducao/operacoes.js";
import { substituirEvidenciaAplicacaoTx, validarSubstitutoTx } from "../reproducao/regularizacao.js";
import { motivo, sitio, uuid } from "../reproducao/schemas.js";
import { transacaoPecuaria } from "../transacao.js";

type Tx = Prisma.TransactionClient;
export const regularizacaoAvulsaSchema = z.object({
  propriedadeId: sitio, chave: uuid, motivo, fatoId: uuid,
  acao: z.literal("VINCULAR_SUBSTITUTO"), versaoSubstituta: z.string().datetime(),
}).strict();
type Regularizacao = z.infer<typeof regularizacaoAvulsaSchema>;

export async function emRevisaoAvulsaTx(tx: Tx, fato: AplicacaoProduto) {
  if (fato.status !== "ANULADO" || !fato.consumoMantido || fato.administracaoMantida !== null ||
      fato.propriedadeId == null || fato.tarefaId || fato.consumoOriginalId) return false;
  const [tarefa, visita] = await Promise.all([
    tx.vinculoTarefaProtocolo.findFirst({ where: { aplicacaoId: fato.id }, select: { id: true } }),
    tx.participanteVisita.findFirst({ where: { fatoTipo: "AplicacaoProduto", fatoId: fato.id }, select: { id: true } }),
  ]);
  return !tarefa && !visita;
}

async function originalTx(tx: Tx, id: string, propriedadeId: number, travar = false) {
  const original = await tx.aplicacaoProduto.findFirst({ where: { id, propriedadeId } });
  if (!original) throw new RebanhoError("NAO_ENCONTRADO", "Aplicação não encontrada neste sítio");
  if (travar) await travarAnimais(tx, [original.animalId]);
  if (!await emRevisaoAvulsaTx(tx, original))
    throw new RebanhoError("CONFLITO", "A aplicação não está em revisão avulsa. Atualize o histórico e confira a origem.");
  return original;
}

/** O registro clínico não pode representar outro consumo, outra tarefa ou uma visita. */
async function candidatasTx(tx: Tx, original: AplicacaoProduto, fatoId?: string) {
  const fatos = await tx.aplicacaoProduto.findMany({
    where: {
      id: fatoId, animalId: original.animalId, propriedadeId: original.propriedadeId, data: original.data,
      status: "VALIDO", origemInsumo: "SEM_ORIGEM_JUSTIFICADA", consumoOriginalId: null,
      movimentoEstoqueId: null, itemCompraDiretaId: null, operacaoServicoId: null,
      valorProdutoAtribuido: null, valorServicoAtribuido: null, consumoMantido: false,
      tarefaId: null, vinculosProtocolo: { none: {} },
      OR: [
        ...(original.produtoId ? [{ produtoId: original.produtoId }] : []),
        { produtoId: null, nomeProdutoAplicado: { equals: original.nomeProdutoAplicado, mode: "insensitive" } },
      ],
    },
    orderBy: [{ criadoEm: "desc" }, { id: "asc" }],
  });
  if (!fatos.length) return [];
  const visitas = await tx.participanteVisita.findMany({
    where: { fatoTipo: "AplicacaoProduto", fatoId: { in: fatos.map(f => f.id) } }, select: { fatoId: true },
  });
  const ocupadas = new Set(visitas.map(p => p.fatoId));
  return fatos.filter(f => !ocupadas.has(f.id));
}

export async function substitutasAvulsas(id: string, propriedadeId: number, consulta: unknown) {
  const filtro = paginaSubstitutosSchema.parse(consulta);
  const original = await originalTx(prisma, id, propriedadeId);
  const candidatas = await candidatasTx(prisma, original);
  const opcoes = candidatas.map(f => {
    const dia = f.data.toISOString().slice(0, 10).split("-").reverse().join("/");
    const hora = f.aplicadaEm?.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
    const prazo = (h: number | null, estado: string) => h != null ? h + " h" : estado === "NAO_APLICAVEL" ? "não se aplica" : "não informado";
    return { id: f.id, versao: f.atualizadoEm.toISOString(), descricao: [
      f.nomeProdutoAplicado, dia, hora, f.dose && `${f.dose} ${f.unidadeDose ?? ""}`,
      "Leite " + prazo(f.carenciaLeiteHoras, f.estadoCarenciaLeite),
      "Carne " + prazo(f.carenciaCarneHoras, f.estadoCarenciaCarne), f.responsavel,
    ].filter(Boolean).join(" · ") };
  }).filter(o => !filtro.busca || o.descricao.toLocaleLowerCase("pt-BR").includes(filtro.busca.toLocaleLowerCase("pt-BR")));
  const pagina = Math.min(filtro.pagina, Math.max(1, Math.ceil(opcoes.length / filtro.porPagina)));
  return { pagina, porPagina: filtro.porPagina, total: opcoes.length, itens: opcoes.slice((pagina - 1) * filtro.porPagina, pagina * filtro.porPagina) };
}

export async function regularizarAvulsa(id: string, dados: Regularizacao, usuarioId: number) {
  const input = regularizacaoAvulsaSchema.parse(dados);
  if (!Number.isSafeInteger(usuarioId) || usuarioId < 1) throw new RebanhoError("VALIDACAO", "Identifique o responsável pela revisão");
  return transacaoPecuaria(tx => operacaoIdempotenteTx(tx, { ...input, id }, usuarioId, "EVIDENCIA_AVULSA", async () => {
    const original = await originalTx(tx, id, input.propriedadeId, true);
    await conferirAnimalNoFato(tx, original.animalId, input.propriedadeId, original.data);
    await validarSubstitutoTx(tx, "AplicacaoProduto", input, original.animalId, original.data, id);
    const [substituta] = await candidatasTx(tx, original, input.fatoId);
    if (!substituta || substituta.atualizadoEm.toISOString() !== input.versaoSubstituta)
      throw new RebanhoError("CONFLITO", "O registro substituto mudou ou não está disponível. Confira a aplicação novamente.");
    await tx.aplicacaoProduto.update({ where: { id: substituta.id }, data: { consumoOriginalId: original.id } });
    await substituirEvidenciaAplicacaoTx(tx, original.id, input, usuarioId);
    return { id, substitutaId: substituta.id };
  }));
}

/** A anulação da evidência clínica não desfaz nem libera o consumo físico original. */
export async function reabrirRevisaoAvulsaTx(tx: Tx, substituta: AplicacaoProduto, motivo: string, usuarioId: number | null) {
  if (!substituta.consumoOriginalId) return;
  const antes = await tx.aplicacaoProduto.findFirst({ where: {
    id: substituta.consumoOriginalId, animalId: substituta.animalId, propriedadeId: substituta.propriedadeId,
    status: "ANULADO", consumoMantido: true, administracaoMantida: false,
  } });
  if (!antes) throw new RebanhoError("CONFLITO", "Confira a aplicação original antes de anular o registro substituto.");
  const depois = await tx.aplicacaoProduto.update({ where: { id: antes.id }, data: { administracaoMantida: null } });
  await auditar(tx, { entidade: "AplicacaoProduto", entidadeId: antes.id, animalId: antes.animalId, propriedadeId: antes.propriedadeId,
    acao: "REVISAO_REABERTA", antes, depois: { ...depois, substitutoAnuladoId: substituta.id, motivo }, usuarioId });
}
