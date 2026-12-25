import type { Prisma } from "@prisma/client";
import { obterContextosAnimaisNaDataTx } from "../reproducao/contexto-animal.js";
import { obterEstadosReprodutivosTx } from "../reproducao/registros.js";

type Campo = "propriedade" | "lote" | "situacaoReprodutiva" | "emProtocolo" | "ultimaTentativa" | "previsaoParto";
type Valor = string | null;

const rotulosSituacao: Record<string, string> = {
  APTA: "Apta",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
  DESCONHECIDA: "Desconhecida",
  GESTANTE: "Gestante",
  VAZIA: "Vazia",
};

function ordenarIds(
  animais: readonly { id: string; brinco: string }[],
  valorDe: (id: string) => Valor,
  direcao: "asc" | "desc",
): string[] {
  return animais.map(a => ({ ...a, valor: valorDe(a.id) })).sort((a, b) => {
    const desempate = () => a.brinco.localeCompare(b.brinco, "pt-BR") || a.id.localeCompare(b.id);
    if (a.valor == null || b.valor == null) {
      return a.valor == null && b.valor == null ? desempate() : a.valor == null ? 1 : -1;
    }
    const comparacao = a.valor.localeCompare(b.valor, "pt-BR");
    return (direcao === "asc" ? comparacao : -comparacao) || desempate();
  }).map(a => a.id);
}

/** O where já contém os filtros e o escopo autorizado. As datas usam os mesmos fatos da lista de Reprodução. */
export async function idsOrdenadosPorAcompanhamento(
  tx: Prisma.TransactionClient,
  where: Prisma.AnimalWhereInput,
  campo: Campo,
  direcao: "asc" | "desc",
  hoje: Date,
  propriedadeEscopo: number | null,
): Promise<string[]> {
  const animais = await tx.animal.findMany({
    where,
    select: {
      id: true, brinco: true, sexo: true, dataEntrada: true, dataNascimento: true,
      baixas: { where: { estornadaEm: null }, take: 1, select: { id: true } },
      localizacoes: {
        orderBy: [{ desde: "desc" }, { criadoEm: "desc" }], take: 1,
        select: { desde: true, ate: true, propriedade: { select: { id: true, nome: true } }, lote: { select: { nome: true } } },
      },
    },
  });
  const valores = new Map<string, Valor>();

  if (campo === "propriedade" || campo === "lote") {
    for (const animal of animais) {
      valores.set(animal.id, animal.localizacoes[0]?.[campo]?.nome ?? null);
    }
  } else {
    // A situação exibida provém do contexto dos cartões das fêmeas ativas.
    const matrizes = animais.filter(a => a.sexo === "F" && !a.baixas.length);
    if (campo === "situacaoReprodutiva") {
      const contextos = await obterContextosAnimaisNaDataTx(tx, matrizes.map(a => a.id), hoje);
      for (const [id, contexto] of contextos) {
        valores.set(id, rotulosSituacao[contexto.situacaoReprodutiva] ?? null);
      }
    } else {
      // Os demais campos aparecem nas sugestões da visita para fêmeas presentes na data.
      const ids = matrizes.filter(a => {
        const local = a.localizacoes[0];
        return local && a.dataEntrada <= hoje && a.dataNascimento <= hoje && local.desde <= hoje
          && (!local.ate || local.ate > hoje)
          && (propriedadeEscopo == null || local.propriedade.id === propriedadeEscopo);
      }).map(a => a.id);
      if (ids.length && campo === "emProtocolo") {
        const programacoes = await tx.programacaoIatf.findMany({
          where: { status: "ABERTA", ...(propriedadeEscopo == null ? {} : { propriedadeId: propriedadeEscopo }) },
          select: { id: true },
        });
        const emProtocolo = await tx.participanteIatf.findMany({
          where: { programacaoId: { in: programacoes.map(p => p.id) }, encerradoEm: null, animalId: { in: ids } },
          select: { animalId: true },
        });
        const participantes = new Set(emProtocolo.map(p => p.animalId));
        for (const id of ids) valores.set(id, participantes.has(id) ? "Sim" : "Não");
      } else if (ids.length) {
        const estados = await obterEstadosReprodutivosTx(tx, ids, hoje);
        for (const [id, estado] of estados) {
          const gestacao = estado.gestacao;
          const data = campo === "ultimaTentativa" ? estado.ultimaTentativa?.data
            : gestacao?.status === "VALIDO" && !gestacao.encerradaEm ? gestacao.previsaoParto : null;
          valores.set(id, data?.toISOString().slice(0, 10) ?? null);
        }
      }
    }
  }

  return ordenarIds(animais, id => valores.get(id) ?? null, direcao);
}
