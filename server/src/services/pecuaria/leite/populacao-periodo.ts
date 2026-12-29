import { agruparPorAnimal } from "../agrupar-por-animal.js";
import type { Prisma } from "@prisma/client";
import { carregarCriasLeiteTx } from "./populacao-crias.js";
import { contextoAnimalLeite, criaEmCrescimentoLeite, lactacaoVigenteLeite } from "./populacao.calc.js";
import { resolverFinalidadeLeite } from "./finalidade.calc.js";
import { RebanhoError } from "../rebanho/regras.js";
export type EstadoPopulacaoLeite = "ELEGIVEIS" | "SEM_ANIMAIS_ELEGIVEIS" | "FINALIDADE_PENDENTE";
/** Confere calendário sem transformar falta de folha ou cadastro em zero medido. */
export async function consultarPopulacaoPeriodoLeiteTx(tx: Prisma.TransactionClient, propriedadeId: number, inicio: string, fim: string, animalId?: string,
  turnosGerais?: ReadonlyMap<number, readonly { id: string; horario: string | null }[]>,
) {
  const animais = await tx.animal.findMany({ where: { sexo: "F", ...(animalId ? { id: animalId } : {}),
    localizacoes: { some: { propriedadeId, desde: { lte: new Date(fim) }, OR: [{ ate: null }, { ate: { gte: new Date(inicio) } }] } } },
    select: {
      id: true, sexo: true, brinco: true, nome: true, dataNascimento: true, dataEntrada: true, nascimentoEstimado: true, partosAntesDaEntrada: true,
      destinos: { select: { id: true, aptidao: true, desde: true, ate: true } },
      localizacoes: { select: { id: true, propriedadeId: true, desde: true, ate: true } },
      baixas: { where: { estornadaEm: null }, select: { id: true, data: true, destinoFechadoId: true, localizacaoFechadaId: true } },
    } });
  const lactacoes = animais.length ? await tx.lactacaoAnimal.findMany({
    where: { animalId: { in: animais.map(a => a.id) }, inicio: { lte: new Date(fim) } },
    select: { id: true, animalId: true, inicio: true, encerradaEm: true, inicioHorario: true, encerramentoHorario: true },
  }) : [];
  const porAnimal = agruparPorAnimal(lactacoes);
  const crias = await carregarCriasLeiteTx(tx, animais, porAnimal, new Date(inicio), new Date(fim));
  const dias = [];
  for (let t = Date.parse(inicio); t <= Date.parse(fim); t += 86400000) {
    const data = new Date(t), elegiveis: string[] = [], potenciais: string[] = [], pendentes: string[] = [];
    const turnos = turnosGerais?.get(t);
    const porSessao = turnos?.length ? new Map(turnos.map(s => [s.id, [] as string[]])) : undefined;
    for (const animal of animais) {
      if (animal.dataEntrada > data || animal.dataNascimento > data || animal.baixas.some(b => b.data < data)) continue;
      if (!animal.localizacoes.some(l => l.propriedadeId === propriedadeId && l.desde <= data && (l.ate === null || l.ate > data || animal.baixas.some(b => b.data.getTime() === t && b.localizacaoFechadaId === l.id)))) continue;
      const finalidade = resolverFinalidadeLeite(animal.destinos, data, animal.baixas);
      if (!finalidade.elegivel) {
        if (["FINALIDADE_AUSENTE", "FINALIDADE_CONFLITANTE"].includes(finalidade.codigo)) pendentes.push(animal.id);
        continue;
      }
      const proprias = porAnimal.get(animal.id) ?? [];
      // A vaca pode parir ou secar entre duas ordenhas. Somente o turno
      // compatível exige sua presença. No custo do dia ela entra uma única vez.
      const vigentes = porSessao && turnos
        ? turnos.filter(s => proprias.some(l => lactacaoVigenteLeite(l, data, s.horario)))
        : undefined;
      if (vigentes ? !vigentes.length : !proprias.some(l => lactacaoVigenteLeite(l, data))) {
        if (vigentes && proprias.some(l => +l.inicio === t && l.inicioHorario)) continue;
        // Uma lactação desconhecida pode ser conciliada por inclusão explícita.
        // Sem essa conferência não é possível provar um dia vazio.
        if (!proprias.some(l => l.encerradaEm !== null && l.encerradaEm <= data) &&
            !criaEmCrescimentoLeite(crias.get(animal.id), animal.dataNascimento, data)) potenciais.push(animal.id);
        continue;
      }
      try {
        if (vigentes && porSessao) {
          for (const s of vigentes) contextoAnimalLeite(animal, proprias, propriedadeId, data, s.horario);
          for (const s of vigentes) porSessao.get(s.id)!.push(animal.id);
        } else contextoAnimalLeite(animal, proprias, propriedadeId, data);
        elegiveis.push(animal.id);
      }
      catch (e) { if (!(e instanceof RebanhoError)) throw e; potenciais.push(animal.id); }
    }
    dias.push({ data: data.toISOString().slice(0, 10), estado: (pendentes.length ? "FINALIDADE_PENDENTE" : elegiveis.length || potenciais.length ? "ELEGIVEIS" : "SEM_ANIMAIS_ELEGIVEIS") as EstadoPopulacaoLeite, elegiveis, potenciais, pendentes, ...(porSessao && { porSessao }) });
  }
  return dias;
}
