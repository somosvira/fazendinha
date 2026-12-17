import { Prisma } from "@prisma/client";
import { resolverFinalidadeLeite, type FinalidadeContextoLeite } from "./finalidade.calc.js";
import type { AnimalContextoLeite } from "./populacao.calc.js";

export interface PlantelDia {
  data: string;
  vacasLactantes: number;
  horarioEstimado: boolean;
  emRevisao: boolean;
}
interface LactacaoPlantel {
  inicio: Date;
  inicioHorario: string | null;
  encerradaEm: Date | null;
  encerramentoHorario: string | null;
  encerramentoPorPartoId: string | null;
  PartoAnimal: { status: string; ocorridoEm: Date | null; horarioEstimado: boolean; data: Date } | null;
}
type AnimalPlantel = Pick<AnimalContextoLeite, "dataEntrada" | "dataNascimento" | "localizacoes" | "baixas"> & {
  destinos: FinalidadeContextoLeite[];
  LactacaoAnimal: LactacaoPlantel[];
};
const horaLocal = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const DIA = 86_400_000;
const dataTexto = (t: number) => new Date(t).toISOString().slice(0, 10);

// As datas estão em UTC 00:00 no banco. O horário civil só desloca a participação
// na média para o próximo dia. DEL, data do procedimento e litros são preservados.
function limiteDaMedia(data: Date, horario: string | null) {
  return data.getTime() + (horario && horario > "12:00" ? DIA : 0);
}

export function contarPlantelLeite(
  animais: readonly AnimalPlantel[], propriedadeIds: readonly number[], inicio: string, fim: string,
): Map<string, PlantelDia> {
  const sitios = new Set(propriedadeIds);
  const de = Date.parse(inicio), ate = Date.parse(fim);
  const calendario = new Map<number, PlantelDia>();
  for (let t = de; t <= ate; t += DIA) {
    calendario.set(t, { data: dataTexto(t), vacasLactantes: 0, horarioEstimado: false, emRevisao: false });
  }

  for (const animal of animais) {
    // A raiz da consulta é o animal, não a localização. Uma transferência e dois
    // intervalos contíguos jamais podem acrescentar duas vacas na mesma data.
    const contados = new Set<number>();
    for (const lactacao of animal.LactacaoAnimal) {
      const parto = lactacao.PartoAnimal;
      const horarioParto = parto?.ocorridoEm && parto.data.getTime() === lactacao.inicio.getTime()
        ? horaLocal.format(parto.ocorridoEm) : null;
      const horarioInicio = lactacao.inicioHorario ?? horarioParto;
      const primeiro = Math.max(de, animal.dataEntrada.getTime(), animal.dataNascimento.getTime(), lactacao.inicio.getTime());
      const ultimo = Math.min(ate, lactacao.encerradaEm?.getTime() ?? ate);
      const entra = limiteDaMedia(lactacao.inicio, horarioInicio);
      const sai = lactacao.encerradaEm ? limiteDaMedia(lactacao.encerradaEm, lactacao.encerramentoHorario) : Infinity;
      for (let t = primeiro; t <= ultimo; t += DIA) {
        const data = new Date(t), dia = calendario.get(t)!;
        if (animal.baixas.some(b => b.data < data)) continue;
        const locais = animal.localizacoes.filter(l => l.desde <= data && (l.ate === null || l.ate > data ||
          animal.baixas.some(b => b.data.getTime() === t && b.localizacaoFechadaId === l.id)));
        if (!locais.some(l => sitios.has(l.propriedadeId))) continue;
        const destino = resolverFinalidadeLeite(animal.destinos, data, animal.baixas);
        if (!destino.elegivel) {
          if (t >= entra && t < sai && (destino.codigo === "FINALIDADE_AUSENTE" || destino.codigo === "FINALIDADE_CONFLITANTE"))
            dia.emRevisao = true;
          continue;
        }
        if ((t === lactacao.inicio.getTime() && (!horarioInicio || parto?.horarioEstimado)) ||
            (t === lactacao.encerradaEm?.getTime() && !lactacao.encerramentoHorario))
          dia.horarioEstimado = true;
        if (t < entra || t >= sai) continue;
        if (locais.length !== 1 || contados.has(t) || (parto && parto.status !== "VALIDO")) {
          dia.emRevisao = true;
          continue;
        }
        // Um encerramento por novo parto dá um limite documental à lactação,
        // mas ainda não comprova quando a vaca deixou de ser ordenhada.
        if (lactacao.encerramentoPorPartoId) dia.emRevisao = true;
        dia.vacasLactantes++;
        contados.add(t);
      }
    }
  }
  return new Map(Array.from(calendario.values(), d => [d.data, d]));
}

export function calcularMediaPlantelDia(plantel: PlantelDia, litros: number | null, completa = true) {
  const estado = plantel.emRevisao ? "EM_REVISAO" : litros === null ? "SEM_VOLUME" : !completa ? "INCOMPLETO"
    : plantel.vacasLactantes === 0 ? "SEM_LACTANTES" : "APURADO";
  const mediaPorLactante = estado === "APURADO" && litros !== null
    ? new Prisma.Decimal(litros).div(plantel.vacasLactantes).toNumber() : null;
  return { ...plantel, litrosPlantel: litros, estado, mediaPorLactante };
}
export type MediaPlantelDia = ReturnType<typeof calcularMediaPlantelDia>;

export function resumirMediaPlantel(dias: readonly MediaPlantelDia[]) {
  const validos = dias.filter(d => d.mediaPorLactante !== null);
  const vacasDia = validos.reduce((s, d) => s + d.vacasLactantes, 0);
  const litros = validos.reduce((s, d) => s.plus(d.litrosPlantel!), new Prisma.Decimal(0));
  return {
    diasValidos: validos.length, diasConsultados: dias.length, vacasDia,
    litrosPlantel: vacasDia ? litros.toNumber() : null,
    mediaPorLactante: vacasDia ? litros.div(vacasDia).toNumber() : null,
    horarioEstimado: dias.some(d => d.horarioEstimado),
    emRevisao: dias.some(d => d.emRevisao),
  };
}
