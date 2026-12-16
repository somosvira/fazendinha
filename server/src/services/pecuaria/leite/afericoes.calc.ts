import { RebanhoError } from "../rebanho/regras.js";
import { contextoAnimalLeite, lactacaoVigenteLeite, type AnimalContextoLeite, type LactacaoContextoLeite } from "./populacao.calc.js";

export class AfericaoLeiteError extends Error {
  constructor(public code: "AFERICAO_DUPLICADA" | "LACTACAO_AMBIGUA", mensagem: string) {
    super(mensagem);
  }
}

export function contextoAfericaoFicha(
  animal: AnimalContextoLeite, lactacoes: readonly LactacaoContextoLeite[], propriedadeId: number, data: Date,
) {
  const contexto = contextoAnimalLeite(animal, [], propriedadeId, data);
  const vigentes = lactacoes.filter(l => l.animalId === animal.id && lactacaoVigenteLeite(l, data));
  const encerradaNoDia = lactacoes.some(l =>
    l.animalId === animal.id && l.encerradaEm?.getTime() === data.getTime());
  if (vigentes.length > 1 || (vigentes.length && encerradaNoDia))
    throw new AfericaoLeiteError("LACTACAO_AMBIGUA", "Há uma transição de lactação nesta data. Registre pela ordenha comprovada.");
  if (vigentes.length === 0)
    throw new RebanhoError("CONFLITO", "A ficha exige lactação vigente na data. Confira a lactação e a secagem.", "data");
  return { ...contexto, lactacao: vigentes[0] };
}
