// Aplica a herança de participação: cria o condomínio da cria (ou do ativo gerado) com a composição herdada.
// Sem lançamento financeiro. Ver docs/pecuaria/planos/ativos-geneticos.md (Herança de participação).
import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { exigirNoEscopo } from "../pecuaria/rebanho/animais.js";
import { auditar } from "../pecuaria/rebanho/regras.js";
import { cotasHerdadas } from "./heranca.calc.js";
import { LeiloesError } from "./schemas.js";
import { percentualEmUnidades, unidadesEmPercentual } from "./rateio.calc.js";
import type { CotaInput } from "./schemas.js";

const dataUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);

type AlvoHeranca = { animalId: string } | { genitorExternoId: string; custodianteId: string } | { ativoGeneticoId: string };

/**
 * Condomínio da cria. `cotas` null = só nós: não há condomínio, exceto para cria que fica fora do rebanho,
 * que precisa do condomínio para continuar visível (100% nossa, com quem a mantém).
 */
export async function criarCondominioHerdadoTx(
  tx: Prisma.TransactionClient,
  input: { propriedadeId: number; alvo: AlvoHeranca; cotas: CotaInput[] | null; data: string; herdadaDeId: string | null; motivoAjuste?: string | null; usuarioId: number | null },
): Promise<string | null> {
  const fora = "genitorExternoId" in input.alvo;
  if (!input.cotas && !fora) return null;
  const cotas: CotaInput[] = input.cotas ?? [{ propria: true, percentual: "100" }];
  const condominio = await tx.condominioAnimal.create({ data: {
    propriedadeId: input.propriedadeId,
    animalId: "animalId" in input.alvo ? input.alvo.animalId : null,
    genitorExternoId: "genitorExternoId" in input.alvo ? input.alvo.genitorExternoId : null,
    ativoGeneticoId: "ativoGeneticoId" in input.alvo ? input.alvo.ativoGeneticoId : null,
    custodianteId: "custodianteId" in input.alvo ? input.alvo.custodianteId : null,
    criadoPorId: input.usuarioId,
  } });
  // Com composição de origem: HERANCA (o motivo registra um eventual ajuste). Sem origem (ativo só nosso): AJUSTE explicado.
  const composicao = await tx.composicaoCondominio.create({ data: {
    condominioId: condominio.id, vigenteDesde: dataUtc(input.data),
    origem: input.herdadaDeId ? "HERANCA" : "AJUSTE",
    herdadaDeId: input.herdadaDeId,
    motivo: input.motivoAjuste?.trim() || (input.herdadaDeId ? null : "Cria de ativo só nosso, mantida fora do rebanho"),
    criadoPorId: input.usuarioId,
  } });
  const linhas = cotas.map((c, i) => ({
    composicaoId: composicao.id, propria: "propria" in c, parceiroId: "parceiroId" in c ? c.parceiroId : null,
    percentual: unidadesEmPercentual(percentualEmUnidades(c.percentual)), ordem: i + 1,
  }));
  await tx.cotaCondominio.createMany({ data: linhas });
  await auditar(tx, {
    entidade: "CondominioAnimal", entidadeId: condominio.id, acao: "CRIADO_POR_HERANCA", animalId: "animalId" in input.alvo ? input.alvo.animalId : null,
    usuarioId: input.usuarioId, propriedadeId: input.propriedadeId, depois: { herdadaDeId: input.herdadaDeId, cotas: linhas, motivo: input.motivoAjuste ?? null },
  });
  return condominio.id;
}

/** Encerra o condomínio (e a composição vigente) de um ativo que virou animal ou foi perdido. */
export async function encerrarCondominioTx(tx: Prisma.TransactionClient, condominio: { id: string; composicoes: { id: string; vigenteDesde: Date; vigenteAte: Date | null }[] }, data: string) {
  const vigente = condominio.composicoes.find((c) => c.vigenteAte === null);
  const fim = vigente && vigente.vigenteDesde > dataUtc(data) ? vigente.vigenteDesde : dataUtc(data);
  if (vigente) await tx.composicaoCondominio.update({ where: { id: vigente.id }, data: { vigenteAte: fim } });
  await tx.condominioAnimal.update({ where: { id: condominio.id }, data: { encerradoEm: fim } });
}

// ---------- parto no rebanho ----------

type CotaComposicao = { propria: boolean; parceiroId: string | null; percentual: { toString(): string }; parceiro: { nome: string } | null };
type ComposicaoComCotas = { id: string; vigenteDesde: Date; vigenteAte: Date | null; cotas: CotaComposicao[] };
type CondominioComComposicoes = { id: string; encerradoEm: Date | null; composicoes: ComposicaoComCotas[] };

export type OrigemHeranca = {
  tipo: "PRENHEZ" | "LOTE" | "DOADORA" | "MAE";
  ativoId?: string;
  composicaoId: string;
  descricao: string;
  cotas: { propria: boolean; parceiroId: string | null; percentual: string; nome: string }[];
  condominio?: { id: string; composicoes: { id: string; vigenteDesde: Date; vigenteAte: Date | null }[] };
};

const incluirComposicoes = { composicoes: { include: { cotas: { orderBy: { ordem: "asc" as const }, include: { parceiro: { select: { nome: true } } } } } } };

/** Composição vigente na data (não a de hoje): vigenteDesde <= data < vigenteAte. */
function vigenteNaData(c: CondominioComComposicoes | null | undefined, data: string) {
  const dia = dataUtc(data);
  return c?.composicoes.find((k) => k.vigenteDesde <= dia && (!k.vigenteAte || k.vigenteAte > dia)) ?? null;
}
const cotasDe = (k: ComposicaoComCotas) => k.cotas.map((c) => ({ propria: c.propria, parceiroId: c.parceiroId, percentual: c.percentual.toString(), nome: c.propria ? "Nós" : c.parceiro?.nome ?? "Sócio" }));

/**
 * De onde a cria de um parto herda os sócios, nesta ordem: prenhez comprada ligada à gestação; TE com embrião de
 * doadora em condomínio; mãe em condomínio. `null` = nada a herdar (100% nossa).
 */
export async function origemHerancaTx(
  tx: Prisma.TransactionClient,
  input: { animalId: string; data: string; gestacaoId: string | null; tentativa: { tipo: string; materialId: string | null } | null },
): Promise<OrigemHeranca | null> {
  if (input.gestacaoId) {
    const ativo = await tx.ativoGenetico.findUnique({ where: { gestacaoId: input.gestacaoId }, include: { condominios: { where: { encerradoEm: null }, include: incluirComposicoes } } }) as
      | { id: string; descricao: string; condominios: CondominioComComposicoes[] } | null;
    if (ativo) {
      const k = vigenteNaData(ativo.condominios[0], input.data) ?? ativo.condominios[0]?.composicoes.find((x) => !x.vigenteAte) ?? null;
      return { tipo: "PRENHEZ", ativoId: ativo.id, composicaoId: k?.id ?? "", descricao: ativo.descricao, cotas: k ? cotasDe(k) : [], condominio: ativo.condominios[0] };
    }
  }
  const condominioDoAnimal = (animalId: string) => tx.condominioAnimal.findFirst({
    where: { animalId, OR: [{ encerradoEm: null }, { encerradoEm: { gt: dataUtc(input.data) } }] },
    include: incluirComposicoes,
  }) as Promise<CondominioComComposicoes | null>;
  if (input.tentativa?.tipo === "TE" && input.tentativa.materialId) {
    const material = await tx.materialGenetico.findUnique({
      where: { id: input.tentativa.materialId },
      select: { doadoraId: true, ativoGenetico: { select: { id: true, descricao: true, condominios: { orderBy: { criadoEm: "desc" }, include: incluirComposicoes } } } },
    }) as { doadoraId: string | null; ativoGenetico: { id: string; descricao: string; condominios: CondominioComComposicoes[] } | null } | null;
    // Embrião de lote comprado (Leilões → Genética, recebido no sítio): a cria herda os sócios do lote. Lote comprado
    // só por nós não tem condomínio, e aí não há o que herdar (nem da doadora: o embrião é nosso).
    const lote = material?.ativoGenetico;
    if (lote) {
      const c = lote.condominios[0];
      // Lote já encerrado no parto (embriões usados antes): vale a última composição dele.
      const ultima = c ? [...c.composicoes].sort((a, b) => b.vigenteDesde.getTime() - a.vigenteDesde.getTime())[0] : undefined;
      const k = c ? vigenteNaData(c, input.data) ?? ultima ?? null : null;
      return k ? { tipo: "LOTE", ativoId: lote.id, composicaoId: k.id, descricao: lote.descricao, cotas: cotasDe(k) } : null;
    }
    if (material?.doadoraId) {
      const k = vigenteNaData(await condominioDoAnimal(material.doadoraId), input.data);
      return k ? { tipo: "DOADORA", composicaoId: k.id, descricao: "Condomínio da doadora do embrião", cotas: cotasDe(k) } : null;
    }
    return null;
  }
  const k = vigenteNaData(await condominioDoAnimal(input.animalId), input.data);
  return k ? { tipo: "MAE", composicaoId: k.id, descricao: "Condomínio da mãe", cotas: cotasDe(k) } : null;
}

/** Ajuste manual dos donos: só sócios cadastrados e ativos (os herdados vêm da composição de origem). */
export async function exigirSociosAjusteTx(tx: Prisma.TransactionClient, decisao: { modo: string; cotas?: CotaInput[] }) {
  if (decisao.modo !== "AJUSTAR") return;
  const ids = [...new Set((decisao.cotas ?? []).flatMap((c) => ("parceiroId" in c ? [c.parceiroId] : [])))];
  if (!ids.length) return;
  const ativos = new Set((await tx.parceiro.findMany({ where: { id: { in: ids }, ativo: true }, select: { id: true } })).map((p) => p.id));
  if (ids.some((id) => !ativos.has(id))) throw new LeiloesError("VALIDACAO", "Selecione sócios cadastrados e ativos", "donoCria.cotas");
}

/** Aplica a herança às crias vivas do parto e conclui (ou perde) a prenhez comprada ligada à gestação. */
export async function aplicarHerancaPartoTx(
  tx: Prisma.TransactionClient,
  input: {
    origem: OrigemHeranca | null; crias: { animalId: string }[]; data: string;
    decisao: { modo: "HERDAR" | "NOS" | "AJUSTAR"; cotas?: CotaInput[]; motivo?: string | null };
    propriedadeId: number; usuarioId: number | null; desfecho: "NASCIMENTO" | "ABORTO";
  },
) {
  const { origem } = input;
  if (!origem) return [];
  await exigirSociosAjusteTx(tx, input.decisao);
  const cotas = cotasHerdadas(origem.cotas.length ? origem.cotas : null, input.decisao);
  const condominios: string[] = [];
  for (const cria of input.crias) {
    const id = await criarCondominioHerdadoTx(tx, {
      propriedadeId: input.propriedadeId, alvo: { animalId: cria.animalId }, cotas, data: input.data,
      herdadaDeId: origem.composicaoId || null, motivoAjuste: input.decisao.modo === "AJUSTAR" ? input.decisao.motivo ?? null : null, usuarioId: input.usuarioId,
    });
    if (id) condominios.push(id);
  }
  if (origem.tipo === "PRENHEZ" && origem.ativoId) {
    const primeira = input.crias[0]?.animalId ?? null;
    await tx.ativoGenetico.update({
      where: { id: origem.ativoId },
      data: primeira
        ? { situacao: "CONCLUIDO", encerradoEm: dataUtc(input.data), criaAnimalId: primeira }
        : { situacao: "PERDIDO", encerradoEm: dataUtc(input.data), motivoEncerramento: input.desfecho === "ABORTO" ? "Aborto registrado no parto da receptora" : "Parto sem cria viva" },
    });
    if (origem.condominio) await encerrarCondominioTx(tx, origem.condominio, input.data);
  }
  return condominios;
}

/** Anulação do parto: encerra os condomínios herdados das crias e reabre a prenhez comprada concluída por ele. */
export async function desfazerHerancaPartoTx(tx: Prisma.TransactionClient, input: { partoId: string; data: string; propriedadeId: number; usuarioId: number | null }) {
  const crias = (await tx.criaParto.findMany({ where: { partoId: input.partoId }, select: { animalId: true } }))
    .flatMap((c) => (c.animalId ? [c.animalId] : []));
  if (!crias.length) return;
  const herdados = await tx.condominioAnimal.findMany({
    where: { animalId: { in: crias }, encerradoEm: null },
    include: { composicoes: { select: { id: true, vigenteDesde: true, vigenteAte: true } } },
  });
  for (const c of herdados) await encerrarCondominioTx(tx, c, input.data);
  const prenhezes = await tx.ativoGenetico.findMany({
    where: { criaAnimalId: { in: crias }, situacao: "CONCLUIDO" },
    include: { condominios: { orderBy: { criadoEm: "desc" }, take: 1, include: { composicoes: { orderBy: { vigenteDesde: "desc" }, take: 1, select: { id: true, vigenteDesde: true, vigenteAte: true } } } } },
  });
  for (const p of prenhezes) {
    await tx.ativoGenetico.update({ where: { id: p.id }, data: { situacao: "PENDENTE", encerradoEm: null, criaAnimalId: null } });
    const cond = p.condominios[0];
    if (cond) {
      if (cond.composicoes[0]) await tx.composicaoCondominio.update({ where: { id: cond.composicoes[0].id }, data: { vigenteAte: null } });
      await tx.condominioAnimal.update({ where: { id: cond.id }, data: { encerradoEm: null } });
    }
    await auditar(tx, { entidade: "AtivoGenetico", entidadeId: p.id, acao: "REABERTO_POR_ANULACAO_DE_PARTO", animalId: null, usuarioId: input.usuarioId, propriedadeId: input.propriedadeId, depois: { partoId: input.partoId } });
  }
}

/** Prévia para o formulário de parto: de onde a cria vai herdar os sócios (null = 100% nossa). */
export async function previaHerancaCria(input: { animalId: string; data: string; gestacaoId?: string | null }, escopo: number | null) {
  await exigirNoEscopo(prisma, input.animalId, escopo);
  const gestacao = input.gestacaoId
    ? await prisma.gestacaoAnimal.findFirst({ where: { id: input.gestacaoId, animalId: input.animalId }, select: { id: true, tentativaId: true } })
    : await prisma.gestacaoAnimal.findFirst({ where: { animalId: input.animalId, status: "VALIDO", encerradaEm: null }, select: { id: true, tentativaId: true }, orderBy: { confirmadaEm: "desc" } });
  const tentativa = gestacao?.tentativaId ? await prisma.tentativaReprodutiva.findUnique({ where: { id: gestacao.tentativaId }, select: { tipo: true, materialId: true } }) : null;
  const origem = await origemHerancaTx(prisma as unknown as Prisma.TransactionClient, { animalId: input.animalId, data: input.data, gestacaoId: gestacao?.id ?? null, tentativa });
  return { origem: origem && origem.cotas.length ? { tipo: origem.tipo, descricao: origem.descricao, cotas: origem.cotas } : null };
}
