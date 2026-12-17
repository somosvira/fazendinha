import type { Prisma } from "@prisma/client";
import { contarPlantelLeite } from "./indicadores-plantel.calc.js";

/** Reconstrói o período em lote, sem usar o efetivo atual ou as linhas da ordenha.
 * As correções retroativas entram na próxima leitura, sem regravar os litros. */
export async function consultarPlantelLeiteTx(
  tx: Prisma.TransactionClient, propriedadeIds: readonly number[], inicio: string, fim: string,
) {
  const intervalo = { inicio: { lte: new Date(fim) }, OR: [{ encerradaEm: null }, { encerradaEm: { gte: new Date(inicio) } }] };
  const animais = await tx.animal.findMany({
    where: {
      sexo: "F", dataEntrada: { lte: new Date(fim) }, LactacaoAnimal: { some: intervalo },
      localizacoes: { some: { propriedadeId: { in: [...propriedadeIds] }, desde: { lte: new Date(fim) },
        OR: [{ ate: null }, { ate: { gte: new Date(inicio) } }] } },
    },
    select: {
      dataNascimento: true, dataEntrada: true,
      localizacoes: { select: { id: true, propriedadeId: true, desde: true, ate: true } },
      destinos: { select: { id: true, aptidao: true, desde: true, ate: true } },
      baixas: { where: { estornadaEm: null }, select: { id: true, data: true, localizacaoFechadaId: true, destinoFechadoId: true } },
      LactacaoAnimal: { where: intervalo, select: {
        inicio: true, inicioHorario: true, encerradaEm: true, encerramentoHorario: true, encerramentoPorPartoId: true,
        PartoAnimal: { select: { status: true, ocorridoEm: true, horarioEstimado: true, data: true } },
      } },
    },
  });
  return contarPlantelLeite(animais, propriedadeIds, inicio, fim);
}
