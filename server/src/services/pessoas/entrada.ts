import { z } from "zod";

export const LIMITE_LINHAS_IMPORTACAO = 150;
export const LIMITE_BYTES_PLANILHA = 2 * 1024 * 1024;

export class PessoasError extends Error {
  constructor(public code: "NAO_ENCONTRADO" | "CONFLITO" | "VALIDACAO", mensagem: string, public campo?: string) {
    super(mensagem);
  }
}

export const nomePessoa = z.string().trim().min(2).max(180).refine(v => /\p{L}/u.test(v), "Informe um nome válido");
export const dataBanco = (dia: string) => new Date(`${dia}T00:00:00Z`);
export const diaISO = (dia: Date) => dia.toISOString().slice(0, 10);
export const dataPessoa = z.string().regex(/^(?!0000)\d{4}-\d{2}-\d{2}$/).refine(v => {
  const data = dataBanco(v);
  return Number.isFinite(data.getTime()) && diaISO(data) === v;
}, "Informe uma data válida");
export const valorPessoa = z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/, "Informe um valor com até dois centavos")
  .refine(v => Number(v) > 0, "Informe um valor positivo em centavos");
