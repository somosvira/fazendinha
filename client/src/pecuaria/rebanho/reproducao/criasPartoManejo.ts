import type { CriaInput } from "./api";

export type CriaLinha = CriaInput & { pesoTexto?: string; destinoManual?: boolean; pendente?: boolean };
export const novaCria = (): CriaLinha => ({ viva: true, sexo: "F", aptidao: "LEITE", pendente: true });

export function criaPreenchida(c: CriaLinha) {
  return !!(c.brinco?.trim() || c.nome?.trim() || c.pesoTexto?.trim() || c.aptidao !== "LEITE" || c.destinoManual);
}

export const LIMITE_CRIAS = 10;

// Mesmo sem brinco ou peso, a escolha do desfecho já é informação da cria.
export const criaComDados = (c: CriaLinha) => !!c.animalExistenteId || !c.pendente || criaPreenchida(c);

export function minimoCrias(crias: CriaLinha[]) {
  return crias.reduce((minimo, c, i) => c.animalExistenteId ? i + 1 : minimo, 1);
}

export function ajustarCrias(crias: CriaLinha[], quantidade: number) {
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > LIMITE_CRIAS) {
    throw new Error("Escolha de 1 a 10 crias.");
  }
  if (quantidade < minimoCrias(crias)) throw new Error("Confira a declaração antes de remover crias conciliadas.");
  return Array.from({ length: quantidade }, (_, i) => crias[i] ?? novaCria());
}
