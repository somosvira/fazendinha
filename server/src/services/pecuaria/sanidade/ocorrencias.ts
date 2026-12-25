import { conferirImpactosTx, aplicarImpactosTx, type ConfirmacaoImpacto } from "../reproducao/impactos.js";
import { operacaoIdempotenteTx } from "../reproducao/operacoes.js";
import { reconciliarAlertasReprodutivosAnimalTx } from "../reproducao/alertas/produtor.js";
import { validarContextoHistoricoAnimalTx, type ContextoHistoricoAnimalInput } from "../importacao/pesagens.js";
import { filtrosFatos, limites, type ConsultaSanitaria } from "./consulta.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { RebanhoError, auditar, travarAnimais } from "../rebanho/regras.js";
import { conferirAnimalNoFato } from "../fatos.js";
import { transacaoPecuaria } from "../transacao.js";

const dia = (s: string) => new Date(`${s}T00:00:00Z`);

export async function listarDoencas(incluirInativos = false) {
  return prisma.doenca.findMany({ where: incluirInativos ? {} : { ativo: true }, orderBy: { nome: "asc" } });
}

export async function editarDoenca(id: string, input: { nome?: string; ativo?: boolean; motivoBaixaSugeridoId?: string | null }, usuarioId: number | null) {
  return transacaoPecuaria(async (tx) => {
    const antes = await tx.doenca.findUnique({ where: { id } });
    if (!antes) throw new RebanhoError("NAO_ENCONTRADO", "Doença não encontrada");
    if (input.motivoBaixaSugeridoId && !(await tx.motivoBaixa.findUnique({ where: { id: input.motivoBaixaSugeridoId } }))) {
      throw new RebanhoError("VALIDACAO", "Motivo de baixa não encontrado", "motivoBaixaSugeridoId");
    }
    await tx.ocorrenciaSanitaria.updateMany({ where: { doencaId: id, doencaNomeSnapshot: null }, data: { doencaNomeSnapshot: antes.nome } });
    const depois = await tx.doenca.update({ where: { id }, data: { ...input, ...(input.nome ? { nome: input.nome.trim() } : {}) } });
    await auditar(tx, { entidade: "Doenca", entidadeId: id, acao: "EDICAO", usuarioId, antes, depois });
    return depois;
  });
}

export async function criarDoenca(nome: string, motivoBaixaSugeridoId: string | null, usuarioId: number | null) {
  return prisma.$transaction(async (tx) => {
    if (motivoBaixaSugeridoId && !(await tx.motivoBaixa.findUnique({ where: { id: motivoBaixaSugeridoId } }))) {
      throw new RebanhoError("VALIDACAO", "Motivo de baixa não encontrado", "motivoBaixaSugeridoId");
    }
    const doenca = await tx.doenca.create({ data: { nome: nome.trim(), motivoBaixaSugeridoId } });
    await auditar(tx, { entidade: "Doenca", entidadeId: doenca.id, acao: "CADASTRO", usuarioId, depois: doenca });
    return doenca;
  });
}

export function whereOcorrencias(animalId: string | undefined, propriedadeId: number | null, filtro?: ConsultaSanitaria): Prisma.OcorrenciaSanitariaWhereInput {
  return { ...filtrosFatos(filtro, "inicio"), ...(filtro?.situacao === "ABERTA" ? { fim: null } : filtro?.situacao === "ENCERRADA" ? { fim: { not: null } } : {}), ...(filtro?.doencaId ? { doencaId: filtro.doencaId } : {}), ...(animalId ? { animalId } : {}), ...(propriedadeId == null ? {} : { propriedadeId }) };
}
export async function listarOcorrencias(animalId: string | undefined, propriedadeId: number | null, filtro?: ConsultaSanitaria) {
  const lista = await prisma.ocorrenciaSanitaria.findMany({ where: whereOcorrencias(animalId, propriedadeId, filtro),
    include: { animal: { select: { id: true, brinco: true, nome: true } }, doenca: { select: { id: true, nome: true } }, _count: { select: { aplicacoes: true, exames: true, execucoes: true } } },
    orderBy: [{ inicio: "desc" }, { criadoEm: "desc" }, { id: "asc" }], ...limites(filtro) });
  return lista.map((o) => ({ ...o, doenca: { ...o.doenca, nome: o.doencaNomeSnapshot ?? o.doenca.nome } }));
}
/** Contagens do recorte inteiro, sem confundir a página da lista com o panorama. */
export async function listarOcorrenciasPaginadas(animalId: string | undefined, propriedadeId: number | null, filtro: ConsultaSanitaria) {
  const where = whereOcorrencias(animalId, propriedadeId, filtro);
  // Abertas e encerradas ignoram a situação escolhida, para as abas mostrarem sempre os dois totais.
  const base = whereOcorrencias(animalId, propriedadeId, { ...filtro, situacao: undefined });
  const [itens, total, abertas, encerradas, anuladas, grupos] = await Promise.all([
    listarOcorrencias(animalId, propriedadeId, filtro), prisma.ocorrenciaSanitaria.count({ where }),
    prisma.ocorrenciaSanitaria.count({ where: { AND: [base, { status: "VALIDO", fim: null }] } }),
    prisma.ocorrenciaSanitaria.count({ where: { AND: [base, { status: "VALIDO", fim: { not: null } }] } }),
    prisma.ocorrenciaSanitaria.count({ where: { AND: [where, { status: "ANULADO" }] } }),
    prisma.ocorrenciaSanitaria.groupBy({ by: ["doencaId", "doencaNomeSnapshot"], where: { AND: [where, { status: "VALIDO", fim: null }] }, _count: { _all: true } }),
  ]);
  const doencas = grupos.length ? await prisma.doenca.findMany({ where: { id: { in: [...new Set(grupos.map(g => g.doencaId))] } }, select: { id: true, nome: true } }) : [];
  const nomes = new Map(doencas.map(d => [d.id, d.nome]));
  const porDoenca = grupos.map(g => ({ id: g.doencaId, nome: g.doencaNomeSnapshot ?? nomes.get(g.doencaId) ?? "Doença não identificada", quantidade: g._count._all })).sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome));
  return { itens, total, pagina: filtro.pagina, porPagina: filtro.porPagina, resumo: { abertas, encerradas, anuladas, porDoenca } };
}

export type CriarOcorrenciaInput = { chave?:string; impacto?:ConfirmacaoImpacto; animalId: string; propriedadeId: number; doencaId: string; inicio: string; observacao?: string | null };
/** Gravador factual de baixo nível. Uso direto restrito à importação com contexto histórico; operação atual usa criarOcorrenciaOperacionalTx. */
export async function criarOcorrenciaTx(tx: Prisma.TransactionClient, input: CriarOcorrenciaInput, usuarioId: number | null, historico?: ContextoHistoricoAnimalInput) {
  await travarAnimais(tx, [input.animalId]);
  const inicio = dia(input.inicio);
  if (historico) await validarContextoHistoricoAnimalTx(tx, historico);
  else await conferirAnimalNoFato(tx, input.animalId, input.propriedadeId, inicio, "inicio");
  const doenca = await tx.doenca.findFirst({ where: { id: input.doencaId, ativo: true } });
  if (!doenca) throw new RebanhoError("VALIDACAO", "Selecione uma doença ativa", "doencaId");
  const criada = await tx.ocorrenciaSanitaria.create({ data: { animalId: input.animalId, propriedadeId: historico?.contexto === "EXTERNO" ? null : input.propriedadeId, ...(historico ? { origem: "IDEAGRI" } : {}),
    doencaId: input.doencaId, doencaNomeSnapshot: doenca.nome, inicio, observacao: input.observacao?.trim() || null } });
  await auditar(tx, { entidade: "OcorrenciaSanitaria", entidadeId: criada.id, animalId: input.animalId, propriedadeId: criada.propriedadeId, acao: "REGISTRO", usuarioId, depois: criada });
  return criada;
}
/** Escrita operacional compartilhada: prévia + fato + efeitos na transação do chamador. */
export async function criarOcorrenciaOperacionalTx(tx: Prisma.TransactionClient, input: CriarOcorrenciaInput, usuarioId: number | null) {
  const previa=await conferirImpactosTx(tx,{origem:"OCORRENCIA",animalId:input.animalId,propriedadeId:input.propriedadeId,data:input.inicio,doencaId:input.doencaId},input.impacto);
  if(previa.exigeConfirmacao&&(!input.chave||!usuarioId||usuarioId<1))throw new RebanhoError("VALIDACAO","Impactos exigem chave idempotente e sessão real");
  const criada=await criarOcorrenciaTx(tx,input,usuarioId);
  await aplicarImpactosTx(tx,previa,{tipo:"OcorrenciaSanitaria",id:criada.id},input.impacto,usuarioId);
  return criada;
}
export async function criarOcorrencia(input: CriarOcorrenciaInput, usuarioId: number | null) {
  return transacaoPecuaria(tx => input.chave?operacaoIdempotenteTx(tx,{...input,chave:input.chave},usuarioId,"OCORRENCIA_COM_IMPACTOS",()=>criarOcorrenciaOperacionalTx(tx,input,usuarioId)):criarOcorrenciaOperacionalTx(tx,input,usuarioId));
}

export async function encerrarOcorrenciaTx(tx: Prisma.TransactionClient, id: string, propriedadeId: number | null, input: { fim: string; desfecho: string | null }, usuarioId: number | null) {
    const original = await tx.ocorrenciaSanitaria.findFirst({ where: { id, propriedadeId, status: "VALIDO" } });
    if (!original) throw new RebanhoError("NAO_ENCONTRADO", "Ocorrência não encontrada");
    await travarAnimais(tx, [original.animalId]);
    const atual = await tx.ocorrenciaSanitaria.findUniqueOrThrow({ where: { id } });
    if (atual.status !== "VALIDO") throw new RebanhoError("CONFLITO", "A ocorrência foi anulada; atualize a consulta");
    if (atual.fim) throw new RebanhoError("CONFLITO", "Ocorrência já encerrada");
    const fim = dia(input.fim);
    if (fim < atual.inicio) throw new RebanhoError("VALIDACAO", "O fim não pode anteceder o início", "fim");
    const baixa = await tx.baixaAnimal.findFirst({ where: { animalId: atual.animalId, estornadaEm: null } });
    if (fim > new Date() || (baixa && fim > baixa.data)) throw new RebanhoError("VALIDACAO", "O desfecho não pode ocorrer no futuro ou após a baixa", "fim");
    const salva = await tx.ocorrenciaSanitaria.update({ where: { id }, data: { fim, desfecho: input.desfecho?.trim() || null } });
    await auditar(tx, { entidade: "OcorrenciaSanitaria", entidadeId: id, animalId: atual.animalId, propriedadeId, acao: "ENCERRAMENTO", usuarioId,
      antes: atual, depois: salva });
    await reconciliarAlertasReprodutivosAnimalTx(tx,atual.animalId,usuarioId);
    return salva;
}
export async function encerrarOcorrencia(id: string, propriedadeId: number, input: { fim: string; desfecho: string }, usuarioId: number | null) {
  return transacaoPecuaria(tx => encerrarOcorrenciaTx(tx, id, propriedadeId, input, usuarioId));
}

export async function anularOcorrencia(id: string, propriedadeId: number, motivo: string, usuarioId: number | null) {
  return transacaoPecuaria(async (tx) => {
    const original = await tx.ocorrenciaSanitaria.findFirst({ where: { id, propriedadeId, status: "VALIDO" } });
    if (!original) throw new RebanhoError("NAO_ENCONTRADO", "Ocorrência não encontrada");
    await travarAnimais(tx, [original.animalId]);
    const atual = await tx.ocorrenciaSanitaria.findUniqueOrThrow({ where: { id } });
    if (atual.status !== "VALIDO") throw new RebanhoError("CONFLITO", "A ocorrência já foi anulada; atualize a consulta");
    if (atual.partoRetencaoPlacentaId) throw new RebanhoError("CONFLITO", "Desvincule a ocorrência na correção do parto antes de anular");
    const fatos = await Promise.all([
      tx.aplicacaoProduto.count({ where: { ocorrenciaId: id, status: "VALIDO" } }),
      tx.exameAnimal.count({ where: { ocorrenciaId: id, status: "VALIDO" } }),
      tx.participacaoProtocolo.count({ where: { ocorrenciaId: id, canceladaEm: null } }),
    ]);
    if (fatos.some(Boolean)) throw new RebanhoError("CONFLITO", "A ocorrência tem fatos clínicos ativos; revise-os antes de anular");
    const salva = await tx.ocorrenciaSanitaria.update({ where: { id }, data: { status: "ANULADO", motivoAnulacao: motivo, anuladoEm: new Date() } });
    await auditar(tx, { entidade: "OcorrenciaSanitaria", entidadeId: id, animalId: original.animalId, propriedadeId, acao: "ANULACAO", usuarioId,
      antes: atual, depois: { status: salva.status, motivo } });
    await reconciliarAlertasReprodutivosAnimalTx(tx,atual.animalId,usuarioId);
    return salva;
  });
}
