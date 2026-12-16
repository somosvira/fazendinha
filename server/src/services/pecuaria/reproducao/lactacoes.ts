import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { confirmarFato } from "../idempotencia.js";
import { travarRotinaLeiteTx } from "../leite/configuracoes.js";
import { lactacaoVigenteLeite } from "../leite/populacao.calc.js";
import { consultarOrigensGeraisTx } from "../leite/origens-gerais.js";
import { auditar, dadosAuditoria, hojeFazendaDate, RebanhoError, travarAnimais } from "../rebanho/regras.js";
import { transacaoPecuaria } from "../transacao.js";
import { operacaoIdempotenteTx } from "./operacoes.js";
import { reconciliarAvisoSecagemAnimalTx } from "./alertas/produtor.js";
import { conferirPartoDeclaradoDaCompraTx, conferirHorasLactacao, conferirIntervaloLactacaoTx, lactacaoNoEscopo, validarAberturaManualTx } from "./lactacao-parto.js";
import { conferirMatrizTx, dia, erro } from "./registros.js";
import { horarioLactacaoSchema } from "./peso-secagem.schemas.js";
import { data, motivo, sitio, uuid } from "./schemas.js";

export const lactacaoHistoricaSchema = z.object({
  chave: uuid, animalId: uuid, propriedadeId: sitio, inicio: data,
  inicioHorario: horarioLactacaoSchema.nullish(), encerradaEm: data.nullish(),
  encerramentoHorario: horarioLactacaoSchema.nullish(), partoId: uuid.nullish(), partoDeclaradoId: uuid.nullish(), motivo,
}).strict();

export const reversaoAberturaSchema = z.object({
  chave: uuid, animalId: uuid, propriedadeId: sitio, motivo, versaoEsperada: z.number().int().positive().optional(),
}).strict();

/** Complementa somente o intervalo conhecido. Uma lactação anterior à compra conta no plantel a partir da entrada. */
export function registrarLactacaoHistorica(
  input: z.infer<typeof lactacaoHistoricaSchema>, usuarioId: number | null,
) {
  return confirmarFato(input, usuarioId, "LACTACAO_HISTORICA", async (tx) => {
    const inicio = dia(input.inicio);
    const fim = input.encerradaEm ? dia(input.encerradaEm) : null;
    const hoje = hojeFazendaDate();
    if (inicio > hoje || (fim && (fim < inicio || fim > hoje)))
      erro("Informe um intervalo conhecido até a data atual", "inicio");
    const { naCompra, horarioParto } = await validarAberturaManualTx(tx, input.animalId, input.propriedadeId, inicio, fim, input.partoId);
    if (input.partoDeclaradoId) {
      if (!naCompra || input.partoId) erro("O parto declarado só se aplica à compra em lactação sem parto operacional", "partoDeclaradoId");
      await conferirPartoDeclaradoDaCompraTx(tx, input.partoDeclaradoId, input.animalId, input.propriedadeId, inicio);
    }
    if (horarioParto && input.inicioHorario && horarioParto !== input.inicioHorario)
      erro("A hora de abertura diverge do parto vinculado", "inicioHorario");
    const inicioHorario = horarioParto ?? input.inicioHorario;
    conferirHorasLactacao(inicio, inicioHorario, fim, input.encerramentoHorario);
    if (fim) await conferirMatrizTx(tx, input.animalId, input.propriedadeId, fim);
    await conferirIntervaloLactacaoTx(tx, input.animalId, inicio, fim, undefined, inicioHorario, input.encerramentoHorario);
    const registro = await tx.lactacaoAnimal.create({ data: {
      animalId: input.animalId, propriedadeId: input.propriedadeId,
      inicio, inicioHorario, encerradaEm: fim, encerramentoHorario: input.encerramentoHorario,
      encerramentoPropriedadeId: fim ? input.propriedadeId : null, partoId: input.partoId, partoDeclaradoId: input.partoDeclaradoId,
      motivoEncerramento: fim ? input.motivo : null,
      origem: naCompra ? "COMPRA_EM_LACTACAO" : "HISTORICO_INFORMADO", criadoPorId: usuarioId,
    } });
    await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: registro.id,
      animalId: input.animalId, propriedadeId: input.propriedadeId,
      acao: "HISTORICO_INFORMADO", usuarioId, depois: { ...registro, motivo: input.motivo } });
    await reconciliarAvisoSecagemAnimalTx(tx, input.animalId, usuarioId);
    return lactacaoNoEscopo(registro, input.propriedadeId);
  }, async (tx, id) => {
    const registro = await tx.lactacaoAnimal.findFirst({ where: { id, animalId: input.animalId, propriedadeId: input.propriedadeId } });
    if (!registro) throw new RebanhoError("CONFLITO", "A abertura registrada foi revertida. Confira o histórico antes de continuar");
    return lactacaoNoEscopo(registro, input.propriedadeId);
  });
}

type Reversao = z.infer<typeof reversaoAberturaSchema>;

/** As listas do dia são preenchidas antes das primeiras aferições. A existência
 * de um participante pendente não comprova leite. Preserve cada linha e versão. */
async function desvincularPendentesTx(tx: Prisma.TransactionClient, lactacaoId: string, input: Reversao, usuarioId: number | null) {
  const { propriedadeId, animalId, motivo } = input;
  await travarRotinaLeiteTx(tx, propriedadeId);
  const registros = await tx.participanteProducaoLeite.findMany({
    where: { lactacaoId },
    include: {
      dia: { select: { propriedadeId: true, sessoes: { select: { id: true } } } },
      medicoes: { select: { estado: true, litros: true, _count: { select: { origensEstoque: true } } } },
    },
  });
  if (registros.some(p => p.animalId !== animalId || p.dia.propriedadeId !== propriedadeId))
    throw new RebanhoError("CONFLITO", "Confira as participações vinculadas em outro sítio antes de reverter");
  if (registros.some(p => p.medicoes.some(m => m.estado !== "PENDENTE" || m.litros !== null || m._count.origensEstoque)))
    throw new RebanhoError("CONFLITO", "Há ordenha registrada na lactação. Revise os controles antes de reverter");
  const sessoes = registros.flatMap(p => p.dia.sessoes.map(s => s.id));
  if (sessoes.length) {
    await tx.$queryRaw`SELECT id FROM pecuaria."SessaoOrdenha" WHERE id = ANY(${sessoes}::text[]) ORDER BY id FOR NO KEY UPDATE`;
    if (await tx.entradaProducaoLeite.findFirst({ where: { sessaoId: { in: sessoes }, status: "CONFIRMADA" }, select: { id: true } }))
      throw new RebanhoError("CONFLITO", "Há uma ordenha confirmada no estoque. Revise a entrada antes de reverter");
  }
  // Duas atualizações por situação e uma auditoria coletiva evitam uma ida
  // ao banco por participante em correções tardias de várias semanas.
  const exclusao = { excluidoEm: new Date(), motivoExclusao: motivo };
  const ativos = registros.filter(p => !p.excluidoEm).map(p => p.id);
  const excluidos = registros.filter(p => p.excluidoEm).map(p => p.id);
  if (ativos.length) await tx.participanteProducaoLeite.updateMany({
    where: { lactacaoId, id: { in: ativos }, excluidoEm: null }, data: { lactacaoId: null, ...exclusao },
  });
  if (excluidos.length) await tx.participanteProducaoLeite.updateMany({
    where: { lactacaoId, id: { in: excluidos }, excluidoEm: { not: null } }, data: { lactacaoId: null },
  });
  await tx.auditoriaPecuaria.createMany({ data: registros.map(({ dia, medicoes, ...antes }) =>
    dadosAuditoria({ entidade: "ParticipanteProducaoLeite", entidadeId: antes.id, animalId, propriedadeId,
      acao: "DESVINCULO_REVERSAO_ABERTURA", usuarioId, antes,
      depois: { ...antes, lactacaoId: null, ...(!antes.excluidoEm ? exclusao : {}), motivo } })) });
  await tx.diaProducaoLeite.updateMany({ where: { id: { in: registros.map(p => p.diaId) } }, data: { versao: { increment: 1 } } });
  await tx.sessaoOrdenha.updateMany({ where: { id: { in: sessoes } }, data: { versao: { increment: 1 } } });
}

/** A reversão corrige apenas a abertura equivocada. A secagem e os controles dependentes exigem revisão própria. */
export async function reverterAberturaTx(tx: Prisma.TransactionClient, id: string, input: Reversao, usuarioId: number | null) {
  const { animalId, propriedadeId } = input;
  if (input.motivo.trim().length < 5) erro("Informe o motivo da reversão", "motivo");
  await travarAnimais(tx, [animalId]);
  return operacaoIdempotenteTx(tx, { ...input, id }, usuarioId, "REVERSAO_ABERTURA_LACTACAO", async () => {
    const anterior = await tx.lactacaoAnimal.findFirst({
      where: { id, animalId, propriedadeId, partoId: { not: null } },
      include: { _count: { select: { participacoesProducaoLeite: true, controlesHistoricosLeite: true, vinculosPesagemSecagem: true } } },
    });
    if (!anterior) throw new RebanhoError("NAO_ENCONTRADO", "Abertura por parto não encontrada neste sítio");
    await conferirMatrizTx(tx, animalId, propriedadeId, anterior.inicio);
    if (input.versaoEsperada !== undefined && input.versaoEsperada !== anterior.versao)
      throw new RebanhoError("CONFLITO", "A lactação foi alterada. Confira o histórico antes de reverter", "versaoEsperada");
    if (anterior.encerradaEm || anterior._count.controlesHistoricosLeite || anterior._count.vinculosPesagemSecagem)
      throw new RebanhoError("CONFLITO", "A abertura tem encerramento, controle histórico ou peso vinculado. Revise os vínculos antes de reverter");
    // A participação do dia pode pertencer à lactação anterior quando há
    // ordenhas dos dois lados da hora do parto. Verifique a medição também.
    if (await tx.medicaoLeite.findFirst({ where: { lactacaoId: id }, select: { id: true } }))
      throw new RebanhoError("CONFLITO", "Há medição individual vinculada à abertura. Revise o registro antes de reverter");
    if (await tx.afericaoReferenciaLeite.findFirst({ where: { lactacaoId: id, anuladaEm: null }, select: { id: true } }))
      throw new RebanhoError("CONFLITO", "Há aferição da ficha vinculada à abertura. Revise a aferição antes de reverter");
    const origens = await consultarOrigensGeraisTx(tx, [animalId], anterior.inicio);
    if (origens.some(o => o.evidencias.some(e => e.lactacaoId === id) || lactacaoVigenteLeite(anterior, o.data, o.horario)))
      throw new RebanhoError("CONFLITO", "Confira as ordenhas gerais que identificam a matriz nesta lactação antes de reverter");
    if (anterior._count.participacoesProducaoLeite) await desvincularPendentesTx(tx, id, input, usuarioId);
    // O histórico completo da abertura continua em auditoria e o parto permanece válido.
    await tx.lactacaoAnimal.delete({ where: { id, versao: anterior.versao } });
    const resultado = { id, animalId, partoId: anterior.partoId, motivo: input.motivo, revertida: true };
    await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: id, animalId, propriedadeId,
      acao: "REVERSAO_ABERTURA", usuarioId, antes: anterior, depois: resultado });
    await reconciliarAvisoSecagemAnimalTx(tx, animalId, usuarioId);
    return resultado;
  });
}

export function reverterAbertura(id: string, input: Reversao, usuarioId: number | null) {
  return transacaoPecuaria(tx => reverterAberturaTx(tx, id, input, usuarioId));
}
