// Condomínios de animais: encaixe com o Financeiro (estorno e correção), leitura e ajuste de percentuais.
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { transacaoPecuaria } from "../pecuaria/transacao.js";
import { percentualEmUnidades, unidadesEmPercentual } from "./rateio.calc.js";
import { LeiloesError, type AjustarComposicaoInput, type CotaInput } from "./schemas.js";

import { FinanceiroError } from "../financeiro/regras.js";
import { auditar } from "../pecuaria/rebanho/regras.js";

const dataUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Estorno da compra: encerra os condomínios ligados aos itens da operação e fecha a composição vigente.
 * Nada é apagado; a data nunca fica antes do início da composição vigente.
 */
export async function encerrarCondominiosDaOperacaoTx(tx: Prisma.TransactionClient, operacaoId: string, dataIso: string, usuarioId?: number | null) {
  const condominios = await tx.condominioAnimal.findMany({
    where: { encerradoEm: null, itensOperacao: { some: { operacaoId } } },
    include: { composicoes: { where: { vigenteAte: null }, select: { id: true, vigenteDesde: true } } },
  });
  // Prenhez (ou outro ativo de genética) da compra estornada: cancelada, com o histórico preservado.
  await tx.ativoGenetico.updateMany({
    where: { situacao: "PENDENTE", itensOperacao: { some: { operacaoId } } },
    data: { situacao: "CANCELADO", encerradoEm: dataUtc(dataIso), motivoEncerramento: "Compra estornada no Financeiro" },
  });
  for (const condominio of condominios) {
    const vigente = condominio.composicoes[0];
    const data = vigente && iso(vigente.vigenteDesde) > dataIso ? iso(vigente.vigenteDesde) : dataIso;
    if (vigente) await tx.composicaoCondominio.update({ where: { id: vigente.id }, data: { vigenteAte: dataUtc(data) } });
    await tx.condominioAnimal.update({ where: { id: condominio.id }, data: { encerradoEm: dataUtc(data) } });
    await auditar(tx, {
      entidade: "CondominioAnimal", entidadeId: condominio.id, acao: "ENCERRADO_POR_ESTORNO", animalId: condominio.animalId,
      usuarioId, propriedadeId: condominio.propriedadeId, depois: { operacaoId, encerradoEm: data },
    });
  }
  return condominios.length;
}

/** A compra de um arremate é corrigida pelo fluxo de Leilões (estornar e registrar de novo), não pela correção do Financeiro. */
export async function exigirCorrecaoForaDeArremateTx(tx: Prisma.TransactionClient, operacaoOriginalId: string) {
  const arremate = await tx.arremateLeilao.findUnique({ where: { operacaoId: operacaoOriginalId }, select: { id: true } });
  if (arremate) throw new FinanceiroError("CONFLITO", "Este arremate foi registrado em Leilões. Estorne a compra e registre o arremate de novo.", "corrigeOperacaoId");
}

// ===================== Leitura e ajuste =====================

export const includeCondominio = {
  animal: { select: { id: true, nome: true, brinco: true, sexo: true, observacao: true } },
  genitorExterno: { select: { id: true, nome: true, sexo: true, codigo: true } },
  ativoGenetico: { select: { id: true, tipo: true, descricao: true, situacao: true, receptora: { select: { brinco: true } }, custodiante: { select: { nome: true } } } },
  custodiante: { select: { id: true, nome: true } },
  propriedade: { select: { id: true, nome: true } },
  arremate: {
    include: {
      leiloeira: { select: { id: true, nome: true } },
      vendedor: { select: { id: true, nome: true } },
      operacao: {
        select: {
          id: true, numero: true, status: true, valorTotal: true,
          compromissos: {
            orderBy: { dataVencimento: "asc" as const },
            select: {
              id: true, valorOriginal: true, status: true, dataVencimento: true, numeroParcela: true,
              liquidacoes: { where: { transacao: { status: "CONFIRMADA" as const } }, select: { valor: true } },
            },
          },
        },
      },
    },
  },
  composicoes: {
    orderBy: [{ vigenteDesde: "desc" as const }, { criadoEm: "desc" as const }],
    include: { cotas: { orderBy: { ordem: "asc" as const }, include: { parceiro: { select: { id: true, nome: true } } } } },
  },
} satisfies Prisma.CondominioAnimalInclude;

export type CondominioCompleto = Prisma.CondominioAnimalGetPayload<{ include: typeof includeCondominio }>;
type Compromisso = NonNullable<CondominioCompleto["arremate"]>["operacao"]["compromissos"][number];

const emAberto = (c: Compromisso) => c.status === "PENDENTE" || c.status === "PARCIAL";
const saldo = (c: Compromisso) => c.valorOriginal.minus(c.liquidacoes.reduce((s, l) => s.plus(l.valor), new Prisma.Decimal(0)));

const PREFIXO_REGISTRO = "Registro informado no arremate: ";
/** O registro ABCZ do animal que entrou no rebanho é guardado na observação pelo arremate (ver arremates.ts). */
const registroDaObservacao = (obs: string | null) => obs?.split("\n").find((l) => l.startsWith(PREFIXO_REGISTRO))?.slice(PREFIXO_REGISTRO.length).trim() || null;

/** Nome da parcela para leitura: com comissão, a nº 1 é a comissão e as do lance são renumeradas. */
function descricaoParcela(numero: number | null, comComissao: boolean, parcelasLance: number) {
  if (numero == null) return "Parcela";
  if (comComissao && numero === 1) return "Comissão do leiloeiro";
  return `Parcela ${comComissao ? numero - 1 : numero} de ${parcelasLance}`;
}

export function montarCondominioDTO(c: CondominioCompleto, verValores: boolean, autores: Map<number, string> = new Map()) {
  const vigente = c.composicoes.find((k) => k.vigenteAte === null) ?? c.composicoes[0];
  const inicio = c.composicoes.at(-1);
  const nossa = vigente?.cotas.find((q) => q.propria);
  const compromissos = (c.arremate?.operacao.compromissos ?? []).filter((x) => x.status !== "CANCELADO");
  const total = compromissos.length;
  const proximas = compromissos.filter(emAberto).slice(0, 3);
  const ativo = c.ativoGenetico;
  const dto = {
    id: c.id,
    propriedadeId: c.propriedadeId,
    // O que tem dono: animal do rebanho, animal de fora ou ativo de genética (prenhez, aspiração, embriões).
    alvo: ativo ? { tipo: ativo.tipo, nome: ativo.descricao, ativoId: ativo.id } : { tipo: "ANIMAL" as const, nome: c.animal ? c.animal.nome ?? `Animal ${c.animal.brinco}` : c.genitorExterno?.nome ?? "Animal" },
    animal: c.animal
      ? { animalId: c.animal.id, nome: c.animal.nome ?? `Animal ${c.animal.brinco}`, brinco: c.animal.brinco, sexo: c.animal.sexo, registro: registroDaObservacao(c.animal.observacao) }
      : ativo ? { animalId: null, nome: ativo.descricao, brinco: null, sexo: null, registro: null }
        : { animalId: null, nome: c.genitorExterno?.nome ?? "Animal", brinco: null, sexo: c.genitorExterno?.sexo ?? null, registro: c.genitorExterno?.codigo ?? null },
    onde: c.animal ? { tipo: "SITIO" as const, nome: c.propriedade.nome }
      : ativo?.receptora ? { tipo: "SITIO" as const, nome: `Receptora ${ativo.receptora.brinco} · ${c.propriedade.nome}` }
        : { tipo: "FORA" as const, nome: c.custodiante?.nome ?? ativo?.custodiante?.nome ?? "Fora do rebanho" },
    nossaParte: nossa && !c.encerradoEm ? nossa.percentual.toString() : null,
    socios: (vigente?.cotas ?? []).map((q) => ({ nome: q.propria ? "Nós" : q.parceiro?.nome ?? "Sócio", parceiroId: q.parceiroId, percentual: q.percentual.toString(), propria: q.propria })),
    desde: inicio ? iso(inicio.vigenteDesde) : iso(c.criadoEm),
    vigenteDesde: vigente ? iso(vigente.vigenteDesde) : null,
    encerradoEm: c.encerradoEm ? iso(c.encerradoEm) : null,
    pagas: compromissos.filter((x) => x.status === "LIQUIDADO").length,
    totalParcelas: total,
    origem: c.arremate ? {
      leilao: c.arremate.leilao, data: iso(c.arremate.data), lote: c.arremate.lote, numeroNota: c.arremate.numeroNota,
      leiloeira: c.arremate.leiloeira.nome, vendedor: c.arremate.vendedor?.nome ?? null,
      parcelas: c.arremate.parcelas, comissaoPct: c.arremate.comissaoPct.toString(),
      operacao: { id: c.arremate.operacao.id, numero: c.arremate.operacao.numero, status: c.arremate.operacao.status },
      ...(verValores ? { notaCheia: c.arremate.notaCheia.toFixed(2), lanceParcela: c.arremate.lanceParcela.toFixed(2) } : {}),
    } : null,
    historico: c.composicoes.map((k) => ({
      id: k.id, origem: k.origem, vigenteDesde: iso(k.vigenteDesde), vigenteAte: k.vigenteAte ? iso(k.vigenteAte) : null, motivo: k.motivo,
      autor: k.criadoPorId ? autores.get(k.criadoPorId) ?? null : null, criadoEm: k.criadoEm.toISOString(),
      cotas: k.cotas.map((q) => ({ nome: q.propria ? "Nós" : q.parceiro?.nome ?? "Sócio", percentual: q.percentual.toString(), propria: q.propria })),
    })),
  };
  if (!verValores) return dto;
  return {
    ...dto,
    investido: c.arremate ? c.arremate.operacao.valorTotal.toFixed(2) : null,
    aPagar: compromissos.filter(emAberto).reduce((s, x) => s.plus(saldo(x)), new Prisma.Decimal(0)).toFixed(2),
    proximasParcelas: proximas.map((x) => ({
      numero: x.numeroParcela, total, vencimento: iso(x.dataVencimento), valor: saldo(x).toFixed(2),
      descricao: descricaoParcela(x.numeroParcela, !!c.arremate && c.arremate.comissaoPct.gt(0), c.arremate?.parcelas ?? total),
    })),
  };
}
export type CondominioDTO = ReturnType<typeof montarCondominioDTO>;

/** Ajuste manual: a nossa parte não muda (isso tem efeito financeiro) e algo precisa mudar. */
export function validarAjusteComposicao(vigente: { propria: boolean; parceiroId: string | null; percentual: Prisma.Decimal }[], novas: CotaInput[]) {
  const unidades = (p: Prisma.Decimal | string) => percentualEmUnidades(typeof p === "string" ? p : p.toFixed(10));
  const nossaAntes = vigente.find((q) => q.propria);
  const nossaDepois = novas.find((q) => "propria" in q);
  if (!nossaAntes || !nossaDepois || unidades(nossaAntes.percentual) !== unidades(nossaDepois.percentual)) {
    throw new LeiloesError("VALIDACAO", "A nossa parte não muda neste ajuste. Use a venda ou a compra de cota.", "cotas");
  }
  const chave = (id: string | null, u: bigint) => `${id ?? "nos"}:${u}`;
  const antes = new Set(vigente.map((q) => chave(q.parceiroId, unidades(q.percentual))));
  const depois = new Set(novas.map((q) => chave("parceiroId" in q ? q.parceiroId : null, unidades(q.percentual))));
  if (antes.size === depois.size && [...antes].every((k) => depois.has(k))) throw new LeiloesError("VALIDACAO", "Nada mudou nos percentuais", "cotas");
}

async function autoresDe(registros: CondominioCompleto[]) {
  const ids = [...new Set(registros.flatMap((c) => c.composicoes.flatMap((k) => (k.criadoPorId ? [k.criadoPorId] : []))))];
  if (!ids.length) return new Map<number, string>();
  const usuarios = await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } });
  return new Map(usuarios.map((u) => [u.id, u.nome]));
}

export async function listarCondominios(propriedadeId: number | null, situacao: "ativos" | "encerrados" | "todos", verValores: boolean) {
  const registros = await prisma.condominioAnimal.findMany({
    where: { ...(propriedadeId ? { propriedadeId } : {}), ...(situacao === "ativos" ? { encerradoEm: null } : situacao === "encerrados" ? { encerradoEm: { not: null } } : {}) },
    include: includeCondominio,
    orderBy: { criadoEm: "desc" },
  });
  const autores = await autoresDe(registros);
  return registros.map((c) => montarCondominioDTO(c, verValores, autores));
}

export async function detalheCondominio(id: string, propriedadeId: number | null, verValores: boolean) {
  const c = await prisma.condominioAnimal.findFirst({ where: { id, ...(propriedadeId ? { propriedadeId } : {}) }, include: includeCondominio });
  if (!c) throw new LeiloesError("NAO_ENCONTRADO", "Condomínio não encontrado");
  return montarCondominioDTO(c, verValores, await autoresDe([c]));
}

export async function ajustarComposicao(id: string, input: Omit<AjustarComposicaoInput, "propriedadeId">, usuarioId: number | null, propriedadeId: number) {
  await transacaoPecuaria(async (tx) => {
    const c = await tx.condominioAnimal.findFirst({
      where: { id, propriedadeId },
      include: { composicoes: { where: { vigenteAte: null }, include: { cotas: true } } },
    });
    if (!c) throw new LeiloesError("NAO_ENCONTRADO", "Condomínio não encontrado");
    if (c.encerradoEm) throw new LeiloesError("CONFLITO", "Este condomínio está encerrado");
    const vigente = c.composicoes[0];
    if (!vigente) throw new LeiloesError("CONFLITO", "Condomínio sem composição vigente");
    validarAjusteComposicao(vigente.cotas, input.cotas);
    if (input.vigenteDesde < iso(vigente.vigenteDesde)) {
      throw new LeiloesError("VALIDACAO", `A nova composição precisa valer a partir de ${iso(vigente.vigenteDesde).split("-").reverse().join("/")} ou depois`, "vigenteDesde");
    }
    const socios = input.cotas.flatMap((q) => ("parceiroId" in q ? [q.parceiroId] : []));
    const ativos = await tx.parceiro.count({ where: { id: { in: socios }, ativo: true } });
    if (ativos !== socios.length) throw new LeiloesError("VALIDACAO", "Selecione sócios cadastrados e ativos", "cotas");
    await tx.composicaoCondominio.update({ where: { id: vigente.id }, data: { vigenteAte: dataUtc(input.vigenteDesde) } });
    const nova = await tx.composicaoCondominio.create({ data: { condominioId: c.id, vigenteDesde: dataUtc(input.vigenteDesde), origem: "AJUSTE", motivo: input.motivo, criadoPorId: usuarioId } });
    const cotas = input.cotas.map((q, i) => ({
      composicaoId: nova.id, propria: "propria" in q, parceiroId: "parceiroId" in q ? q.parceiroId : null,
      percentual: unidadesEmPercentual(percentualEmUnidades(q.percentual)), ordem: i + 1,
    }));
    await tx.cotaCondominio.createMany({ data: cotas });
    await auditar(tx, {
      entidade: "CondominioAnimal", entidadeId: c.id, acao: "COMPOSICAO_AJUSTADA", animalId: c.animalId, usuarioId, propriedadeId: c.propriedadeId,
      antes: vigente.cotas.map((q) => ({ parceiroId: q.parceiroId, propria: q.propria, percentual: q.percentual.toString() })), depois: { motivo: input.motivo, vigenteDesde: input.vigenteDesde, cotas },
    });
  });
  return detalheCondominio(id, propriedadeId, true);
}

export async function listarArremates(propriedadeId: number | null, verValores: boolean) {
  const arremates = await prisma.arremateLeilao.findMany({
    where: propriedadeId ? { propriedadeId } : {},
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
    include: {
      leiloeira: { select: { nome: true } },
      operacao: { select: { id: true, numero: true, status: true, valorTotal: true, itens: { where: { ordem: 1 }, select: { descricao: true, animal: { select: { id: true, nome: true, brinco: true } }, ativoGenetico: { select: { id: true, descricao: true } } } } } },
      condominios: { select: { id: true, encerradoEm: true, genitorExterno: { select: { nome: true } }, composicoes: { where: { vigenteAte: null }, select: { cotas: { where: { propria: true }, select: { percentual: true } } } } } },
    },
  });
  return arremates.map((a) => {
    const cond = a.condominios[0];
    const item = a.operacao.itens[0];
    return {
      id: a.id, leilao: a.leilao, data: iso(a.data), lote: a.lote, leiloeira: a.leiloeira.nome,
      objeto: a.objeto,
      ativoId: item?.ativoGenetico?.id ?? null,
      animal: item?.ativoGenetico ? { animalId: null, nome: item.ativoGenetico.descricao }
        : item?.animal ? { animalId: item.animal.id, nome: item.animal.nome ?? `Animal ${item.animal.brinco}` } : { animalId: null, nome: cond?.genitorExterno?.nome ?? item?.descricao ?? "Animal" },
      condominioId: cond?.id ?? null,
      nossaParte: cond ? cond.composicoes[0]?.cotas[0]?.percentual.toString() ?? null : "100",
      operacao: { id: a.operacao.id, numero: a.operacao.numero, status: a.operacao.status },
      ...(verValores ? { notaCheia: a.notaCheia.toFixed(2), nossoValor: a.operacao.valorTotal.toFixed(2) } : {}),
    };
  });
}
