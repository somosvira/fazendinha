import type { ModoFinanceiro, Prisma } from "@prisma/client";
import { temArea, temPermissao } from "../auth/papeis.js";
import type { UsuarioContexto } from "../auth/sessao.js";
import { podeVerDadosSalariais } from "../financeiro/visibilidade.js";
import { podeVerValoresFinanceiros } from "../pecuaria/custos/permissoes.js";
import type { Campo, Contexto, Fonte, Modelo, Resultado } from "./tipos.js";

export function acessoModulos(u: UsuarioContexto, modo?: ModoFinanceiro) {
  const pessoal = u.id > 0 && u.status === "ATIVO";
  const aba = (id: string) => u.dono || u.abas.includes(id);
  const financeiro = pessoal && temArea(u, "financeiro");
  const pecuaria = pessoal && temArea(u, "pecuaria");
  const valores = financeiro && podeVerValoresFinanceiros(u);
  return {
    pessoal,
    financeiro,
    pecuaria,
    valores,
    relatorio: pessoal && aba("relatorio"),
    salarios: financeiro && podeVerDadosSalariais(u),
    contas: valores && aba("caixinha") && modo === "CONTAS",
    balanco: valores && aba("caixinha") && modo === "GASTOS",
    gastos: valores && aba("gastos"),
    cadastros: financeiro && aba("cadastros"),
    administracao: pessoal && temPermissao(u, "gerenciarAcessos"),
  };
}

export type Acesso = ReturnType<typeof acessoModulos>;
export type ConsultaModulo = Fonte & {
  consultar: (c: Contexto) => Promise<Resultado>;
  modelo?: Omit<Modelo, "fonte" | "campos" | "nome"> & Partial<Pick<Modelo, "campos" | "nome">>;
};

export const texto = (id: string, nome: string, ajuda?: string): Campo => ({ id, nome, tipo: "texto", ajuda });
export const data = (id: string, nome: string, ajuda?: string): Campo => ({ id, nome, tipo: "data", ajuda });
export const simNao = (id: string, nome: string, ajuda?: string): Campo => ({ id, nome, tipo: "booleano", ajuda });
export const numero = (id: string, nome: string, unidade?: string, ajuda?: string): Campo => ({
  id,
  nome,
  tipo: "numero",
  unidade,
  ajuda,
});
export const reais = (id: string, nome: string, ajuda?: string) => numero(id, nome, "R$", ajuda);

export const periodo = ({ inicio, fim }: Contexto) => ({ gte: new Date(inicio), lte: new Date(fim) });
export const dia = (d?: Date | null) => d?.toISOString().slice(0, 10) ?? null;
export const quantia = (v: Prisma.Decimal | number | string | null | undefined) => (v == null ? null : Number(v));
export const lista = (itens: (string | null | undefined)[]) =>
  [...new Set(itens.filter(Boolean))].join(", ") || null;
export const situacao = (ativo: boolean) => (ativo ? "Ativo" : "Inativo");
export const rotulo = (valor?: string | null) =>
  valor ? valor[0] + valor.slice(1).toLowerCase().replaceAll("_", " ") : null;
export const op = (numero?: number | null) => (numero == null ? null : `OP-${String(numero).padStart(4, "0")}`);
export const avisoCadastro = "Cadastro compartilhado pela fazenda. A situação exibida é a atual.";
