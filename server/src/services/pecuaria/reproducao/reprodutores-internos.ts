import type { z } from "zod";
import { conferirLocalizacaoAnimalNoFato, ondeLocalizacaoNoFato } from "../fatos.js";
import { RebanhoError } from "../rebanho/regras.js";
import { transacaoPecuaria } from "../transacao.js";
import type { reprodutoresInternosQuerySchema } from "./schemas.js";

export function listarReprodutoresInternos(entrada: z.infer<typeof reprodutoresInternosQuerySchema>) {
  const data = new Date(`${entrada.data}T00:00:00Z`);
  return transacaoPecuaria(async (tx) => {
    const { animal, local } = await conferirLocalizacaoAnimalNoFato(tx, entrada.animalId, data);
    if (animal.sexo !== "F")
      throw new RebanhoError("VALIDACAO", "Reprodução exige uma fêmea", "animalId");
    if (local.propriedadeId !== entrada.propriedadeId)
      throw new RebanhoError("VALIDACAO", "Confira novamente o sítio do animal na data da tentativa", "propriedadeId");

    const localizacaoNoDia = ondeLocalizacaoNoFato(data, {
      baixasQueFecharam: { some: { data, estornadaEm: null } },
    });
    const candidatos = await tx.animal.findMany({
      where: {
        sexo: "M",
        dataNascimento: { lte: data },
        dataEntrada: { lte: data },
        baixas: { none: { estornadaEm: null, data: { lt: data } } },
        localizacoes: { some: { ...localizacaoNoDia, propriedadeId: local.propriedadeId } },
      },
      orderBy: [{ brinco: "asc" }, { id: "asc" }],
      select: {
        id: true, brinco: true,
        localizacoes: { where: localizacaoNoDia, take: 2, select: { id: true } },
      },
    });
    // A localização no dia deve ser única, inclusive quando há intervalos de sítios diferentes.
    return candidatos
      .filter(({ localizacoes }) => localizacoes.length === 1)
      .map(({ id, brinco }) => ({ id, brinco }));
  });
}
