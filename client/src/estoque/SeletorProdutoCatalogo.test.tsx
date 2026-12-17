// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SeletorProdutoCatalogo, type ProdutoEscolhido } from "./SeletorProdutoCatalogo";
import { buscarPaginaProdutos, type ProdutoDTO } from "./api";
vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), buscarPaginaProdutos: vi.fn() }));
const { resultadoCadastro } = vi.hoisted(() => ({ resultadoCadastro: vi.fn() }));
vi.mock("../financeiro/FormProduto", () => ({
  FormProduto: ({ onSalvo }: { onSalvo: (produto: ProdutoDTO) => void }) => <button type="button"
    onClick={() => onSalvo(resultadoCadastro())}>Confirmar produto cadastrado</button>,
}));
const local = { id: "p1", nome: "Produto local", unidade: "UN", apresentacao: "frasco", fabricante: { nome: "Fabricante" } } as ProdutoDTO;
const catalogo = { id: "c1", nome: "Referência", nomeCompleto: "Referência (caixa)", apresentacao: "caixa", fabricante: { id: "f", nome: "Fábrica" }, classificacaoTecnica: { id: "t", nome: "Medicamento" }, unidadeSugerida: "UN" as const, categoriaSugeridaId: null, usoGenetico: false, usoNutricional: false, usoSanitario: true };
function Montado({ aoMudar = vi.fn(), somenteMeus = false }: { aoMudar?: (v: ProdutoEscolhido | null) => void; somenteMeus?: boolean }) {
  const [valor, setValor] = useState<ProdutoEscolhido | null>({ tipo: "produto", produtoId: local.id, nome: local.nome, produto: local });
  return <SeletorProdutoCatalogo rotulo="Produto do item 1" value={valor} somenteMeus={somenteMeus} onChange={v => { setValor(v); aoMudar(v); }} />;
}
beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); vi.mocked(buscarPaginaProdutos).mockImplementation(async ({ origem }) => ({ itens: origem === "meus" ? [local] : [catalogo], total: 1, pagina: 1, porPagina: 10 })); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("invalida a escolha quando o produto deixa de estar permitido", () => {
  const mudou = vi.fn();
  const props = { rotulo: "Produto", value: null, somenteMeus: true, onChange: mudou };
  const { rerender } = render(<SeletorProdutoCatalogo {...props} produtosPermitidos={[local]} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  fireEvent.click(screen.getByRole("radio", { name: /Produto local/ }));
  rerender(<SeletorProdutoCatalogo {...props} produtosPermitidos={[]} />);
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
  expect(mudou).not.toHaveBeenCalled();
  rerender(<SeletorProdutoCatalogo {...props} produtosPermitidos={[local]} />);
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
});
it("encontra produto local sem exigir acentos", () => {
  render(<SeletorProdutoCatalogo rotulo="Produto" value={null} somenteMeus produtosPermitidos={[{ id: "p2", nome: "Solução" }]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar produto" }), { target: { value: "solucao" } });
  expect(screen.getByRole("radio", { name: /Solução/ })).toBeTruthy();
});
it("mostra a embalagem própria que será usada na entrada quando a apresentação textual vem do catálogo", async () => {
  const adotado = {
    ...local, unidade: "ML" as const, apresentacao: "Frasco 250 mL",
    embalagemPropria: { conteudo: "500", unidadeConteudo: "ML" as const, rotulo: "Frasco" },
    origemCampos: { nome: "catalogo", apresentacao: "catalogo", fabricante: "catalogo", classificacaoTecnica: "catalogo" } as const,
  };
  vi.mocked(buscarPaginaProdutos).mockResolvedValue({ itens: [adotado], total: 1, pagina: 1, porPagina: 10 });
  render(<SeletorProdutoCatalogo rotulo="Produto" value={null} destino="estoque" onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  fireEvent.click(await screen.findByRole("radio", { name: /Produto local.*Frasco de 500 mL/ }));
  expect(within(screen.getByRole("region", { name: "Resumo do produto selecionado" })).getByText("Frasco de 500 mL")).toBeTruthy();
  expect(screen.queryByText("Frasco 250 mL")).toBeNull();
});
it("confirma explicitamente o catálogo e conserva busca ao trocar de aba", async () => {
  const mudou = vi.fn(); render(<Montado aoMudar={mudou} />); fireEvent.click(screen.getByRole("button", { name: "Produto do item 1" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar produto" }), { target: { value: "ref" } });
  fireEvent.click(screen.getByRole("tab", { name: "Catálogo" }));
  expect((screen.getByRole("searchbox", { name: "Buscar produto" }) as HTMLInputElement).value).toBe("ref");
  fireEvent.click(await screen.findByRole("radio", { name: /Referência/ }));
  expect(mudou).not.toHaveBeenCalled();
  expect(screen.getByText(/Medicamento/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
  expect(mudou).toHaveBeenCalledWith(expect.objectContaining({ tipo: "catalogo", produtoCatalogoId: "c1" }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Produto do item 1" })));
});
it("cancelar ou Escape preserva valor e devolve foco", async () => {
  const mudou = vi.fn(); render(<Montado aoMudar={mudou} />); const campo = screen.getByRole("button", { name: "Produto do item 1" });
  fireEvent.click(campo); fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(document.activeElement).toBe(campo));
  fireEvent.click(campo); fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(mudou).not.toHaveBeenCalled(); expect(campo.textContent).toContain("Produto local");
});
it("restrição local e mudança de busca não permitem confirmar seleção antiga", async () => {
  render(<Montado somenteMeus />); fireEvent.click(screen.getByRole("button", { name: "Produto do item 1" }));
  expect(screen.queryByRole("tab", { name: "Catálogo" })).toBeNull();
  await screen.findByRole("radio", { name: /Produto local/ });
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar produto" }), { target: { value: "outro" } });
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  expect(within(screen.getByRole("dialog")).queryByRole("radio")).toBeNull();
});
it("confirmar a mesma identidade não altera a linha de origem", async () => {
  const mudou = vi.fn(); render(<Montado aoMudar={mudou} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto do item 1" }));
  await screen.findByRole("radio", { name: /Produto local/ });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
  expect(mudou).not.toHaveBeenCalled();
});

it("preserva seleção sem oferecer limpeza ou cadastro quando o fluxo proíbe", async () => {
  vi.mocked(buscarPaginaProdutos).mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 });
  const mudou = vi.fn();
  render(<SeletorProdutoCatalogo rotulo="Produto planejado" value={{ tipo: "produto", produtoId: local.id, nome: local.nome, produto: local }} limpavel={false} permitirCadastro={false} onChange={mudou} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto planejado" }));
  expect(await screen.findByText("Nenhum produto encontrado.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cadastrar produto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Limpar seleção" })).toBeNull();
  expect(mudou).not.toHaveBeenCalled();
});

it("abre diretamente o catálogo e retorna ao botão externo ao cancelar", async () => {
  function MontadoExterno() {
    const [aberto, setAberto] = useState(false);
    const [gatilho] = useState(() => ({ current: null as HTMLButtonElement | null }));
    return <><button ref={gatilho} onClick={() => setAberto(true)}>Ver catálogo</button>{aberto && <SeletorProdutoCatalogo abertoInicial abaInicial="catalogo" retornoFoco={gatilho} aoFechar={() => setAberto(false)} rotulo="Produto planejado" value={null} onChange={vi.fn()} />}</>;
  }
  render(<MontadoExterno />);
  const botao = screen.getByRole("button", { name: "Ver catálogo" }); fireEvent.click(botao);
  expect(screen.getByRole("tab", { name: "Catálogo" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(document.activeElement).toBe(botao));
});

it("mantém a paginação e o foco durante a consulta da página seguinte", async () => {
  const seguinte = { ...local, id: "p2", nome: "Produto da página seguinte" };
  const buscar = vi.mocked(buscarPaginaProdutos);
  let concluirPagina: (dados: Awaited<ReturnType<typeof buscarPaginaProdutos>>) => void = () => {};
  buscar.mockImplementation(({ pagina }) => pagina === 2
    ? new Promise(resolve => { concluirPagina = resolve; })
    : Promise.resolve({ itens: [local], total: 80, pagina: 1, porPagina: 10 }));

  render(<Montado somenteMeus />);
  fireEvent.click(screen.getByRole("button", { name: "Produto do item 1" }));
  await screen.findByRole("radio", { name: /Produto local/ });
  const lista = screen.getByRole("radiogroup", { name: "Produtos encontrados" }).parentElement!;
  lista.scrollTop = 180;
  const paginacao = screen.getByRole("navigation", { name: "Paginação de produtos" });
  const proxima = within(paginacao).getByRole("button", { name: "Próxima" });
  expect(within(paginacao).getByRole("button", { name: "Página 3" })).toBeTruthy();
  expect(within(paginacao).queryByRole("button", { name: "Página 7" })).toBeNull();
  proxima.focus();
  fireEvent.click(proxima);

  expect(screen.getByRole("navigation", { name: "Paginação de produtos" })).toBe(paginacao);
  expect(proxima.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(proxima);
  expect(screen.getByRole("status").textContent).toBe("Buscando produtos…");
  expect(lista.scrollTop).toBe(0);
  expect(screen.queryByRole("radio")).toBeNull();
  expect((screen.getByRole("button", { name: "Confirmar seleção" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(paginacao).getByRole("button", { name: "Página 3" }));

  await waitFor(() => expect(buscar).toHaveBeenCalledWith(expect.objectContaining({ pagina: 2 }), expect.anything()));
  concluirPagina({ itens: [seguinte], total: 80, pagina: 2, porPagina: 10 });
  await screen.findByRole("radio", { name: /Produto da página seguinte/ });
  expect(buscar).toHaveBeenCalledTimes(2);
  expect(document.activeElement).toBe(proxima);
  expect(within(paginacao).getByRole("button", { name: "Página 2" }).getAttribute("aria-current")).toBe("page");
  expect(within(paginacao).getByText(/11–20 de 80/)).toBeTruthy();
});

it("mudar itens por página reinicia a consulta e conserva o filtro", async () => {
  vi.mocked(buscarPaginaProdutos).mockImplementation(async ({ pagina, porPagina }) => ({ itens: [catalogo], total: 73, pagina, porPagina }));
  render(<SeletorProdutoCatalogo rotulo="Produto" value={null} somenteCatalogo onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar produto" }), { target: { value: "ref" } });
  fireEvent.click(await screen.findByRole("button", { name: "Página 2" }));
  await waitFor(() => expect(buscarPaginaProdutos).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 2 }), expect.anything()));
  await screen.findByRole("radio");
  fireEvent.click(screen.getByRole("combobox", { name: "Itens por página" }));
  fireEvent.click(await screen.findByRole("option", { name: /^25$/ }));
  await waitFor(() => expect(buscarPaginaProdutos).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 1, porPagina: 25, q: "ref" }), expect.anything()));
});


it.each([
  ["sanitário inativo no preparo", true, false, true, false],
  ["não sanitário no preparo", true, true, false, false],
  ["sanitário ativo no preparo", true, true, true, true],
  ["cadastro comum fora do preparo", false, true, false, true],
] as const)("trata produto recém-cadastrado: %s", async (_nome, preparo, ativo, usoSanitario, deveSelecionar) => {
  const onChange = vi.fn();
  const produto = { ...local, ativo, usoSanitario };
  resultadoCadastro.mockReturnValue(produto);
  vi.mocked(buscarPaginaProdutos).mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 });
  render(<SeletorProdutoCatalogo rotulo="Produto" value={null} uso="sanitario" permitirCadastro
    contextoPreparo={preparo ? "Incluído no serviço · Matriz 101" : undefined} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Produto" }));
  fireEvent.click(await screen.findByRole("button", { name: "Cadastrar produto" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar produto cadastrado" }));
  if (deveSelecionar) {
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tipo: "produto", produtoId: produto.id }));
  } else {
    expect(await screen.findByText("Produto cadastrado. Para esta preparação, selecione um produto ativo com uso sanitário.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Selecionar produto" })).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  }
});
