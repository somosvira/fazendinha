import type { Prisma } from "@prisma/client";
import { consultarOrigensGeraisTx } from "./origens-gerais.js";
import { lactacaoVigenteLeite } from "./populacao.calc.js";
import { RebanhoError } from "../rebanho/regras.js";

/** Não invalida silenciosamente a origem de uma medição resolvida. Exclusão explícita mantém a trilha. */
export async function conferirLactacaoComProducaoTx(tx: Prisma.TransactionClient, animalId: string, lactacaoId: string, inicio: Date, fim: Date | null, encerramentoHorario?: string | null, inicioHorario?: string | null) {
  const controles = await tx.controleHistoricoLeite.findMany({ where: { lactacaoId }, select: { id: true, inicio: true, fim: true } });
  if (controles.some(c => c.inicio < inicio || fim !== null && c.fim >= fim))
    throw new RebanhoError("CONFLITO", "A alteração da lactação invalida um controle histórico de leite vinculado; reconcilie o documento antes", "encerradaEm");
  const afericaoIncompativel = await tx.afericaoReferenciaLeite.findFirst({
    where: { lactacaoId, anuladaEm: null, OR: [
      { dataOperacional: { lt: inicio } },
      ...(fim ? [{ dataOperacional: { gte: fim } }] : []),
    ] },
    select: { id: true },
  });
  if (afericaoIncompativel)
    throw new RebanhoError("CONFLITO", "A alteração da lactação invalida uma aferição da ficha. Revise a aferição antes de continuar.", "encerradaEm");
  const foraDoIntervalo: Prisma.DiaProducaoLeiteWhereInput[] = [{ dataOperacional: { lt: inicio } }];
  if (fim) foraDoIntervalo.push({ dataOperacional: { gte: fim } });
  if (inicioHorario) foraDoIntervalo.push({ dataOperacional: inicio });
  const proposta = { id: lactacaoId, animalId, inicio, encerradaEm: fim, inicioHorario, encerramentoHorario };
  const participantes = await tx.participanteProducaoLeite.findMany({ where: {
    animalId, excluidoEm: null, medicoes: { some: { estado: "MEDIDO" } },
    OR: [
      { lactacaoId, dia: { OR: foraDoIntervalo } },
      { medicoes: { some: { lactacaoId, estado: "MEDIDO" } }, dia: { OR: foraDoIntervalo } },
      // Uma lactação antes ausente não pode ser conciliada como seca sobre litros existentes.
      ...(fim ? [{ lactacaoId: null, dia: { dataOperacional: { gte: fim } } }] : []),
    ],
  }, select: { lactacaoId: true, dia: { select: { dataOperacional: true } },
    medicoes: { where: { estado: "MEDIDO" }, select: { lactacaoId: true, sessao: { select: { horario: true } } } } } });
  const gerais = await consultarOrigensGeraisTx(tx, [animalId]);
  if (gerais.length) {
    const anteriores = await tx.lactacaoAnimal.findMany({ where: { animalId }, select: { id: true, animalId: true, inicio: true, encerradaEm: true, inicioHorario: true, encerramentoHorario: true } });
    const lactacoes = [...anteriores.filter(l => l.id !== lactacaoId), proposta];
    const antes = anteriores.find(l => l.id === lactacaoId);
    for (const geral of gerais) {
      const vigentes = lactacoes.filter(l => lactacaoVigenteLeite(l, geral.data, geral.horario));
      const vinculoAnterior = geral.evidencias.some(e => e.lactacaoId === lactacaoId) || Boolean(antes && lactacaoVigenteLeite(antes, geral.data, geral.horario));
      if ((vinculoAnterior && !lactacaoVigenteLeite(proposta, geral.data, geral.horario)) || vigentes.length > 1 ||
          (!vigentes.length && lactacoes.some(l => l.encerradaEm && l.encerradaEm <= geral.data)))
        throw new RebanhoError("CONFLITO", "A alteração da lactação invalida uma origem geral; regularize suas confirmações e corrija explicitamente os animais de origem antes", "encerradaEm");
    }
  }
  if (!participantes.length) return;
  const outras = participantes.some(p => p.lactacaoId === null)
    ? await tx.lactacaoAnimal.findMany({ where: { animalId, id: { not: lactacaoId } }, select: { id: true, animalId: true, inicio: true, encerradaEm: true, inicioHorario: true, encerramentoHorario: true } }) : [];
  if (participantes.some(p => {
    const medicoes = p.medicoes ?? [{ lactacaoId: null, sessao: { horario: null } }];
    return medicoes.some(m => {
      const vinculo = m.lactacaoId ?? p.lactacaoId;
      if (vinculo && vinculo !== lactacaoId) return false;
      const candidatas = vinculo ? [proposta] : [proposta, ...outras];
      return !candidatas.some(l => lactacaoVigenteLeite(l, p.dia.dataOperacional, m.sessao.horario));
    });
  }))
    throw new RebanhoError("CONFLITO", "A alteração da lactação invalida produção já medida; regularize explicitamente a folha antes", "encerradaEm");
}
