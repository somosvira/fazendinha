export const paginasConfiguracao = {
  modo: "Modo de operação",
  contas: "Contas financeiras",
  parceiros: "Clientes e fornecedores",
  produtos: "Produtos",
  categorias: "Categorias",
  grupos: "Grupos de categorias",
  centros: "Centros de custo",
} as const;

export type PaginaConfiguracao = keyof typeof paginasConfiguracao;

export function paginaConfiguracaoAtual() {
  const pagina = new URLSearchParams(window.location.search).get("aba");
  return pagina && Object.hasOwn(paginasConfiguracao, pagina) ? pagina as PaginaConfiguracao : null;
}
