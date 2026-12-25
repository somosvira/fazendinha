import type { Prisma } from "@prisma/client";
import { agruparPorAnimal } from "../agrupar-por-animal.js";
import { calcularContextoAnimalNaData, dataCalendarioContexto, type ContextoAnimalNaData } from "./contexto-animal.calc.js";
import { obterProducaoELocalizacaoTx } from "./contexto-animal.js";
import { historicoTemporal, resumoGestacaoNaData } from "./leitura-previsao.js";
import { contadoresCiclo, resumirAcompanhamentoReprodutivo, situacaoReprodutiva } from "./regras.calc.js";

function semPropriedade<T extends { propriedadeId: number | null }>(fato: T | undefined) {
  if (!fato) return null;
  const { propriedadeId, ...resumo } = fato;
  return resumo;
}

/** Projeção clínica acompanha o animal. O chamador autoriza sua localização na data consultada. */
async function lerEstadosTx(tx: Prisma.TransactionClient, ids: string[], data: Date, comContexto: boolean, ignorarGestacaoId?: string) {
  const animalId = { in: ids };
  const base = { animalId, status: "VALIDO" as const, data: { lte: data } };
  const [animais, tentativas, avaliacoes, partos, restricoes, gestacoes, iniciais, producao] = await Promise.all([
    tx.animal.findMany({
      where: { id: { in: ids } },
      select: { id: true, dataEntrada: true, partosAntesDaEntrada: true },
    }),
    tx.tentativaReprodutiva.findMany({
      where: base, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "asc" }],
      select: { id: true, animalId: true, propriedadeId: true, data: true, criadoEm: true, idadeEmbriaoDias: true,
        tipo: true, status: true, ordem: true, ciclo: true, touroId: true, touroExternoId: true, geneticaSnapshot: true },
    }),
    tx.avaliacaoReprodutiva.findMany({
      where: ignorarGestacaoId ? { ...base, OR: [{ gestacaoId: null }, { gestacaoId: { not: ignorarGestacaoId } }] } : base,
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "asc" }],
      select: { id: true, animalId: true, data: true, resultado: true, sexoFetal: true, gestacaoId: true, status: true },
    }),
    tx.partoAnimal.findMany({
      where: base, orderBy: [{ data: "desc" }, { id: "asc" }],
      select: { id: true, animalId: true, propriedadeId: true, data: true, tipo: true, status: true, incluidoSaldoAnterior: true, retencaoPlacenta: true },
    }),
    tx.restricaoReprodutiva.findMany({
      where: { ...base, OR: [{ ate: null }, { ate: { gt: data } }] },
      select: { id: true, animalId: true, tipo: true, data: true, ate: true, motivo: true, acoes: true, status: true },
    }),
    tx.gestacaoAnimal.findMany({
      where: { ...(ignorarGestacaoId ? { id: { not: ignorarGestacaoId } } : {}), animalId, status: "VALIDO", confirmadaEm: { lte: data } },
      orderBy: [{ confirmadaEm: "desc" }, { id: "asc" }],
      select: { id: true, animalId: true, propriedadeId: true, confirmadaEm: true, encerradaEm: true, tipoEncerramento: true,
        tentativaId: true, previsaoParto: true, HistoricoPrevisaoParto: historicoTemporal, sexoFetal: true, status: true },
    }),
    tx.situacaoInicialReprodutiva.findMany({
      where: base, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
      select: { id: true, criadoEm: true, animalId: true, data: true, situacao: true, status: true },
    }),
    comContexto ? obterProducaoELocalizacaoTx(tx, ids, data) : null,
  ]);
  const grupos = {
    partos: agruparPorAnimal(partos), tentativas: agruparPorAnimal(tentativas), avaliacoes: agruparPorAnimal(avaliacoes),
    restricoes: agruparPorAnimal(restricoes), gestacoes: agruparPorAnimal(gestacoes), iniciais: agruparPorAnimal(iniciais),
  };
  const temporais = new Map<string, ContextoAnimalNaData>();
  const corte = data.toISOString().slice(0, 10);
  const estados = new Map(animais.map(animal => {
    const { id } = animal;
    const fatos = {
      tentativas: grupos.tentativas.get(id) ?? [], partos: grupos.partos.get(id) ?? [],
      avaliacoes: grupos.avaliacoes.get(id) ?? [], gestacoes: grupos.gestacoes.get(id) ?? [], iniciais: grupos.iniciais.get(id) ?? [],
    };
    if (producao) temporais.set(id, calcularContextoAnimalNaData({
      animal, ...fatos, lactacoes: producao.lactacoes.get(id) ?? [], localizacoes: producao.localizacoes.get(id) ?? [],
    }, data));

    // O contexto precisa do sítio e da idade embrionária. Mantenha a projeção
    // do estado clínico com os mesmos campos usados nas fichas e snapshots.
    const registro = semPropriedade(fatos.gestacoes[0]);
    const conhecida = registro ? resumoGestacaoNaData(registro, corte) : null;
    const avaliacoesAnimal = fatos.avaliacoes.map(({ status, ...avaliacao }) => avaliacao);
    const gestacao = conhecida && (!conhecida.encerradaEm || conhecida.encerradaEm > data)
      ? { ...conhecida, encerradaEm: null, sexoFetal: avaliacoesAnimal.find(v => v.gestacaoId === conhecida.id && v.sexoFetal)?.sexoFetal ?? null }
      : null;
    const [ultimaTentativa = null] = fatos.tentativas.slice(0, 1).map(({ propriedadeId, criadoEm, idadeEmbriaoDias, ...tentativa }) => tentativa);
    const ultimoParto = semPropriedade(fatos.partos[0]);
    return [id, {
      situacao: situacaoReprodutiva({ referencia: data, gestacao: conhecida, avaliacoes: avaliacoesAnimal, ultimaTentativa, ultimoParto, inicial: fatos.iniciais[0] }),
      ...contadoresCiclo(animal.partosAntesDaEntrada, fatos.partos, fatos.tentativas, data),
      resumoAcompanhamento: resumirAcompanhamentoReprodutivo(fatos.partos, fatos.iniciais, fatos.tentativas, data),
      gestacao, ultimaTentativa, ultimoParto, avaliacoes: avaliacoesAnimal,
      restricoes: grupos.restricoes.get(id) ?? [],
    }] as const;
  }));
  return { estados, temporais };
}

type Projecoes = Awaited<ReturnType<typeof lerEstadosTx>>;

/** Ficha e visita usam as mesmas seis fontes clínicas para ambos os eixos. */
export async function obterEstadosComContextoTx(tx: Prisma.TransactionClient, animalIds: string[], data: Date): Promise<Projecoes> {
  if (!animalIds.length) return { estados: new Map(), temporais: new Map() };
  return lerEstadosTx(tx, [...new Set(animalIds)], dataCalendarioContexto(data), true);
}

export async function obterEstadosReprodutivosTx(tx: Prisma.TransactionClient, animalIds: string[], data: Date, ignorarGestacaoId?: string): Promise<Projecoes["estados"]> {
  if (!animalIds.length) return new Map();
  return (await lerEstadosTx(tx, [...new Set(animalIds)], data, false, ignorarGestacaoId)).estados;
}
