import type { Context } from "hono";
import { getUsuario } from "../../middleware/permissao.js";
import { temArea, temPermissao } from "../auth/papeis.js";
import type { UsuarioContexto } from "../auth/sessao.js";

export function podeVerValores(c: Context) {
  const u = getUsuario(c);
  return !!u && temArea(u, "financeiro") && temPermissao(u, "verValores");
}

export function podeVerSalarios(c: Context) {
  return podeConsultarFolhaComValores(getUsuario(c));
}

export function podeConsultarFolhaComValores(u: UsuarioDadosSalariais | null | undefined) {
  return !!u && u.id > 0 && temArea(u, "financeiro") && temPermissao(u, "verValores");
}

type UsuarioDadosSalariais = Pick<UsuarioContexto, "id" | "dono" | "areas" | "abas" | "flags">;
// O painel gerencial, metas e o assistente têm autorização própria para análises agregadas.
export function podeVerDadosSalariais(u: UsuarioDadosSalariais | null | undefined) {
  return !!u && podeConsultarFolhaComValores(u) && (u.dono || u.abas.includes("gastos")) && temPermissao(u, "verSalarios");
}

// Os contratos indicam os valores protegidos e as listas de vínculos bancários.
// Quantidades, saldos físicos e a identidade dos fatos operacionais são preservados.
type Contrato = { readonly [campo: string]: true | "listaVazia" | Contrato };
export type Mascarado<T, C extends Contrato> = T extends readonly (infer I)[] ? Mascarado<I, C>[] : T extends object ? {
  [K in keyof T]: K extends keyof C ? C[K] extends true ? T[K] | null : C[K] extends "listaVazia" ? [] : C[K] extends Contrato ? Mascarado<T[K], C[K]> : T[K] : T[K]
} : T;
export function mascararDto<T, C extends Contrato>(dados: T, contrato: C): Mascarado<T, C> {
  if (Array.isArray(dados)) return dados.map(item => mascararDto(item, contrato)) as Mascarado<T, C>;
  if (!dados || typeof dados !== "object") return dados as Mascarado<T, C>;
  const copia: Record<string, unknown> = Object.fromEntries(Object.entries(dados));
  for (const [campo, regra] of Object.entries(contrato)) {
    if (!Object.hasOwn(copia, campo)) continue;
    if (regra === true) copia[campo] = null;
    else if (regra === "listaVazia") copia[campo] = [];
    else copia[campo] = mascararDto(copia[campo], regra);
  }
  return copia as Mascarado<T, C>;
}

export const valoresConta = { saldoAbertura: true, saldoAtual: true, ultimaOperacao: true } as const;
export const valoresMovimentoEstoque = { custoUnitario: true, valorTotal: true, valorTotalMovimento: true, evidenciaValor: true } as const;
export const valoresTransacao = { valorTotal: true, movimentos: "listaVazia", liquidacoes: { valor: true }, operacao: { valorTotal: true } } as const;
export const valoresCompromisso = {
  folhaParcela: true,
  valorOriginal: true, valorLiquidado: true, saldoPendente: true, saldoExigivel: true,
  operacao: { valorTotal: true }, liquidacoes: { valor: true, transacao: valoresTransacao },
} as const;
const valoresProcedimento = { valorProdutoAtribuido: true, valorServicoAtribuido: true } as const;
export const valoresOperacao = {
  valorTotal: true, composicaoComercial: true, itens: { valorUnitario: true, valorTotal: true, valorProdutoAtribuido: true, valorServicoAtribuido: true },
  compromissos: valoresCompromisso, transacoes: valoresTransacao, movimentosEstoque: valoresMovimentoEstoque,
  perdas: valoresMovimentoEstoque, transferencias: valoresMovimentoEstoque, procedimentosServico: { valor: true }, referenciaValor: true, evidenciaValor: true,
  pagamentoFolha: true, preparacaoFolha: true,
  procedimentosSanitarios: { aplicacoes: valoresProcedimento, exames: valoresProcedimento, execucoes: valoresProcedimento, protocolos: valoresProcedimento, tentativas: valoresProcedimento },
  resumoCancelamento: { compromissos: valoresCompromisso, transacoes: valoresTransacao, impactosPorConta: "listaVazia" },
} as const;

export function apresentarValores<T, C extends Contrato>(c: Context, dados: T, contrato: C): T | Mascarado<T, C> {
  return podeVerValores(c) ? dados : mascararDto(dados, contrato);
}
