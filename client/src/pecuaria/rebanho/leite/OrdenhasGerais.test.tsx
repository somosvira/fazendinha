import { hojeOperacional } from "./modelo";
import { selecionarCampoLeite } from "./select-campo-teste";
// @vitest-environment jsdom
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OrdenhasGerais } from "./OrdenhasGerais";
import { consultarParcelas, contextoParcelas, salvarParcelas } from "./parcelas-api";
import type { ConsultaParcelas, ContextoParcelas } from "./parcelas-types";
import { chaveRascunhoOrdenha } from "./RegistroOrdenha";
import { responsavelDeFora } from "../components/responsavel.fixture";
vi.mock("../components/responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [] }) }));
vi.mock("./parcelas-api", () => ({ consultarParcelas: vi.fn(), contextoParcelas: vi.fn(), salvarParcelas: vi.fn(), confirmarParcelas: vi.fn() }));
const escopo = vi.hoisted(() => ({ sitio: 1 as number | null, pedirTrocaSitio: (_id: number | null) => {} }));
vi.mock("../../../propriedadeScope", () => ({ getPropriedadeAtiva: () => escopo.sitio, EVENTO_SITIO_TROCADO: "terrano:sitio-trocado", pedirTrocaSitio: (id: number | null) => escopo.pedirTrocaSitio(id) }));
vi.mock("../../../estoque/api", () => ({ listarProdutos: vi.fn(async () => []) }));
vi.mock("@/components/DatePicker", () => ({ DatePicker: ({ onChange, somenteIcone: _somenteIcone, ...props }: { somenteIcone?: boolean; onChange: (v: string) => void }) => <input type="date" {...props} onChange={e => onChange(e.target.value)} /> }));
const contexto: ContextoParcelas = {
  configuracao: { id: "c", propriedadeId: 1, vigenteDesde: "2026-10-01", inicial: false, fonteProducao: "GERAL", ordenhas: [{ posicaoId: "manha", nome: "Manhã", ordem: 1 }] },
  sessoes: [{ id: null, posicaoId: "manha", nome: "Manhã", ordem: 1 }], medicoes: [], tanques: [], animais: [], origensAutomaticas: [],
  contexto: { carencias: [], partos: [], origensColostro: [], criterioColostro: null },
};
const lista: ConsultaParcelas = {
  propriedadeId: 1, periodo: { inicio: "2026-10-01", fim: "2026-10-24" }, pagina: 1, porPagina: 20, total: 1,
  itens: [{ id: "s1", diaId: "d1", dataOperacional: "2026-10-24", posicaoId: "manha", nome: "Manhã", ordem: 1, fonteProducao: "GERAL", litros: 0, situacao: "PENDENTE_ESTOQUE", porNatureza: [{ natureza: "COMERCIAL", litros: 0 }], parcelas: [] }],
  resumo: { totalLitros: 0, sessoes: 1, semAfericao: 0, pendentesEstoque: 1, porNatureza: [] },
};
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  history.replaceState(null, "", "/pecuaria/rebanho/leite?leiteModo=geral&ordenhasInicio=2026-10-01&ordenhasFim=2026-10-24");
  vi.mocked(consultarParcelas).mockImplementation(async (_sitio, q) => ({ ...lista, pagina: Number(q.get("pagina")), porPagina: Number(q.get("porPagina")) }));
  vi.mocked(contextoParcelas).mockResolvedValue(contexto);
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => { cleanup(); vi.resetAllMocks(); escopo.sitio = 1; });
it("abre na consulta, distingue zero de ausência e mantém o período ao abrir e voltar", async () => {
  render(<OrdenhasGerais podeLancar />);
  await screen.findAllByText("Manhã");
  expect(screen.queryByLabelText("Data da ordenha")).toBeNull();
  expect(screen.getAllByText("0 L").length).toBeGreaterThan(0);
  fireEvent.click(screen.getAllByRole("button", { name: /Editar registro|Consultar/ })[0]);
  await screen.findByLabelText("Data da ordenha");
  expect(new URLSearchParams(location.search).get("registroId")).toBe("s1");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await screen.findByText("Ordenhas");
  expect(new URLSearchParams(location.search).get("ordenhasInicio")).toBe("2026-10-01");
});
it("régua não preenche litros e a mudança de data preserva o volume do rascunho", async () => {
  history.replaceState(null, "", "/?leiteModo=registro&rascunhoOrdenha=r1&dataOperacional=2026-10-24");
  render(<OrdenhasGerais podeLancar />);
  const litros = await screen.findByLabelText("Litros informados manualmente");
  fireEvent.change(screen.getByLabelText("Régua (mm) · opcional"), { target: { value: "100" } });
  expect((litros as HTMLInputElement).value).toBe("");
  fireEvent.change(litros, { target: { value: "25" } });
  fireEvent.change(screen.getByLabelText("Data da ordenha"), { target: { value: "2026-10-23" } });
  await waitFor(() => expect(contextoParcelas).toHaveBeenLastCalledWith(1, "2026-10-23"));
  expect((await screen.findByLabelText("Litros informados manualmente") as HTMLInputElement).value).toBe("25");
  const salvo = JSON.parse(sessionStorage.getItem(chaveRascunhoOrdenha(1, "r1"))!);
  expect(salvo).toMatchObject({ data: "2026-10-23", parcelas: [expect.objectContaining({ litros: "25", regua: "100" })] });
});
it("conflito de versão conserva os campos e não confirma estoque", async () => {
  history.replaceState(null, "", "/?leiteModo=registro&rascunhoOrdenha=r1&dataOperacional=2026-10-24");
  vi.mocked(salvarParcelas).mockRejectedValue(new Error("A parcela foi alterada por outra pessoa. Confira a versão."));
  render(<OrdenhasGerais podeLancar />);
  fireEvent.change(await screen.findByLabelText("Litros informados manualmente"), { target: { value: "25" } });
  await responsavelDeFora("Maria");
  fireEvent.change(screen.getByLabelText("Identificação do recipiente"), { target: { value: "Balde segregado" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
  await screen.findByText("A parcela foi alterada por outra pessoa. Confira a versão.");
  expect((screen.getByLabelText("Litros informados manualmente") as HTMLInputElement).value).toBe("25");
  expect((screen.getByLabelText("Nome do responsável") as HTMLInputElement).value).toBe("Maria");
});
it("permite parcelas adicionais da mesma natureza e não abre restrições sem contexto", async () => {
  history.replaceState(null, "", "/?leiteModo=registro&rascunhoOrdenha=r1&dataOperacional=2026-10-24");
  render(<OrdenhasGerais podeLancar />);
  await screen.findByLabelText("Litros informados manualmente");
  expect(screen.queryByRole("region", { name: "Parcelas de Colostro" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Incluir outra origem" }));
  expect(screen.getAllByLabelText("Litros informados manualmente")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Colostro" }));
  expect(screen.getByLabelText("Justificativa do registro direto")).toBeTruthy();
  await act(async () => {});
});
it("consulta classificação pendente como estado separado das três naturezas", async () => {
  render(<OrdenhasGerais podeLancar />);
  await screen.findAllByText("Manhã");
  fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
  fireEvent.click(screen.getByLabelText("Somente classificação pendente"));
  expect((screen.getByRole("combobox", { name: "Natureza do leite" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  await waitFor(() => expect(consultarParcelas).toHaveBeenLastCalledWith(1, expect.any(URLSearchParams)));
  await waitFor(() => expect(vi.mocked(consultarParcelas).mock.lastCall?.[1].get("natureza")).toBe("A_CLASSIFICAR"));
});

it("encaminha sessão individual ao controle individual preservando data, ordenha e filtros", async () => {
  vi.mocked(consultarParcelas).mockResolvedValue({ ...lista, itens: [{ ...lista.itens[0], fonteProducao: "INDIVIDUAL", litros: 117 }] });
  render(<OrdenhasGerais podeLancar />);
  fireEvent.click((await screen.findAllByRole("button", { name: /Editar registro|Consultar/ }))[0]);
  const params = new URLSearchParams(location.search);
  expect(params.get("leiteModo")).toBe("individual");
  expect(params.get("dataOperacional")).toBe("2026-10-24");
  expect(params.get("ordenha")).toBe("manha");
  expect(params.get("ordenhasInicio")).toBe("2026-10-01");
  expect(params.has("registroId")).toBe(false);
  expect(params.has("rascunhoOrdenha")).toBe(false);
  expect(contextoParcelas).not.toHaveBeenCalled();
});

/** `dias` dias com 2 ordenhas cada, paginados por dia inteiro como o servidor faz. */
function paginarFixtures(dias = 10) {
  vi.mocked(consultarParcelas).mockImplementation(async (_sitio, q) => {
    const pagina = Number(q.get("pagina")), porPagina = Number(q.get("porPagina"));
    const datas = Array.from({ length: dias }, (_, i) => `2026-10-${String(24 - i).padStart(2, "0")}`);
    const daPagina = datas.slice((pagina - 1) * porPagina, pagina * porPagina);
    const itens = daPagina.flatMap(data => [1, 2].map(ordem => ({ ...lista.itens[0], id: `${data}-${ordem}`, dataOperacional: data, ordem, nome: ordem === 1 ? "Manhã" : "Tarde" })));
    return { ...lista, paginarPor: "dia" as const, total: dias * 2, totalDias: dias, pagina, porPagina, itens };
  });
}
it("pagina por dias inteiros, sem seletor de tamanho, mantendo filtros", async () => {
  paginarFixtures();
  history.replaceState(null, "", "/pecuaria/leite?ordenhasInicio=2026-10-01&ordenhasFim=2026-10-24&ordenhasBusca=manhã&ordenhasNatureza=COMERCIAL&ordenhasTamanho=12");
  render(<OrdenhasGerais podeLancar={false} />);
  await screen.findByText("1–7 de 10 dias");
  const primeira = vi.mocked(consultarParcelas).mock.lastCall?.[1];
  expect(primeira?.get("paginarPor")).toBe("dia");
  expect(primeira?.get("porPagina")).toBe("7");
  expect(screen.queryByRole("combobox", { name: "Itens por página" })).toBeNull();
  expect(screen.getAllByRole("button", { name: /Consultar/ })).toHaveLength(14);
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await screen.findByText("8–10 de 10 dias");
  const query = vi.mocked(consultarParcelas).mock.lastCall?.[1];
  expect(query?.get("pagina")).toBe("2");
  expect(query?.get("busca")).toBe("manhã");
  expect(query?.get("natureza")).toBe("COMERCIAL");
  expect(screen.getAllByRole("button", { name: /Consultar/ })).toHaveLength(6);
});
it("retoma a página ao abrir e voltar de um registro", async () => {
  paginarFixtures();
  history.replaceState(null, "", "/?leiteModo=geral&ordenhasInicio=2026-10-01&ordenhasFim=2026-10-24&paginaOrdenhas=2");
  render(<OrdenhasGerais podeLancar />);
  await screen.findByText("8–10 de 10 dias");
  fireEvent.click(screen.getAllByRole("button", { name: /Editar registro|Consultar/ })[0]);
  await screen.findByLabelText("Data da ordenha");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await screen.findByText("8–10 de 10 dias");
  expect(new URLSearchParams(location.search).get("paginaOrdenhas")).toBe("2");
  expect(new URLSearchParams(location.search).get("ordenhasInicio")).toBe("2026-10-01");
});
it("reconsulta a última página válida quando a página da URL excede os dias", async () => {
  paginarFixtures(9);
  history.replaceState(null, "", "/?paginaOrdenhas=9");
  render(<OrdenhasGerais podeLancar={false} />);
  await screen.findByText("8–9 de 9 dias");
  expect(new URLSearchParams(location.search).get("paginaOrdenhas")).toBe("2");
  expect(vi.mocked(consultarParcelas).mock.lastCall?.[1].get("pagina")).toBe("2");
  expect(screen.getAllByRole("button", { name: /Consultar/ })).toHaveLength(4);
});

it("mostra o dia atual como abertura padrão sem criar um filtro removível", async () => {
  history.replaceState(null, "", "/?leiteSecao=ordenhas");
  render(<OrdenhasGerais podeLancar={false} />);
  await screen.findAllByText("Manhã");
  expect(screen.queryByRole("button", { name: /^Remover filtro:/ })).toBeNull();
  expect((screen.getByLabelText("Dia das ordenhas") as HTMLInputElement).value).toBe(hojeOperacional());
});
it("remover período personalizado volta ao dia atual e retira o chip", async () => {
  render(<OrdenhasGerais podeLancar={false} />);
  await screen.findAllByText("Manhã");
  fireEvent.click(screen.getByRole("button", { name: "Remover filtro: 01/10/2026 a 24/10/2026" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Remover filtro:/ })).toBeNull());
  expect((screen.getByLabelText("Dia das ordenhas") as HTMLInputElement).value).toBe(hojeOperacional());
  expect(new URLSearchParams(location.search).has("ordenhasInicio")).toBe(false);
});
it("retorna o foco ao acionador depois de fechar a ordenha em modal", async () => {
  render(<OrdenhasGerais podeLancar />);
  const abrir = (await screen.findAllByRole("button", { name: /Editar registro|Consultar/ }))[0];
  abrir.focus(); fireEvent.click(abrir);
  await screen.findByLabelText("Data da ordenha");
  expect(screen.getByRole("dialog").getAttribute("data-slot")).toBe("dialog-content");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(()=>expect(document.activeElement).toBe(screen.getAllByRole("button", { name:/Editar registro|Consultar/ })[0]));
});
it("retorna ao botão de novo registro ao fechar sem descartar o rascunho local", async () => {
  render(<OrdenhasGerais podeLancar />);
  await screen.findAllByText("Manhã");
  const novo=screen.getByRole("button",{name:"Registrar ordenha"});novo.focus();fireEvent.click(novo);
  await screen.findByLabelText("Data da ordenha");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole("button",{name:"Registrar ordenha"})));
  const retomar=await screen.findByRole("button",{name:"Retomar rascunho"});retomar.focus();fireEvent.click(retomar);
  await screen.findByLabelText("Data da ordenha");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole("button",{name:"Retomar rascunho"})));
});

it("reúne data e registro no cabeçalho do módulo sem duplicar ações na consulta", async () => {
 const destino = document.createElement("div"); document.body.append(destino);
 const { unmount } = render(<OrdenhasGerais podeLancar acoesContainer={destino}/>);
 await screen.findAllByText("Manhã");
 expect(destino.querySelector('[data-ordenha-registro="novo"]')).not.toBeNull();
 expect(destino.querySelector('input[aria-label="Dia das ordenhas"]')).not.toBeNull();
 expect(screen.queryByRole("heading", {name:"Ordenhas"})).toBeNull();
 unmount(); destino.remove();
});
it("período sem ordenhas não mostra o resumo vazio, só o estado vazio da lista", async () => {
  vi.mocked(consultarParcelas).mockResolvedValue({ ...lista, total: 0, itens: [], resumo: { totalLitros: null, sessoes: 0, semAfericao: 0, pendentesEstoque: 0, porNatureza: [] } });
  render(<OrdenhasGerais podeLancar />);
  await screen.findByText("Nenhuma ordenha neste período");
  expect(screen.queryByLabelText("Resumo das ordenhas")).toBeNull();
  expect(screen.queryByText(/0 de 0 ordenhas/)).toBeNull();
  expect(screen.queryByText("Não informado")).toBeNull();
});
it("ordenhas sem aferição mostram Sem aferição no volume, sem confundir com zero", async () => {
  vi.mocked(consultarParcelas).mockResolvedValue({ ...lista, resumo: { totalLitros: null, sessoes: 1, semAfericao: 1, pendentesEstoque: 0, porNatureza: [] } });
  render(<OrdenhasGerais podeLancar />);
  const resumo = await screen.findByLabelText("Resumo das ordenhas");
  expect(resumo.textContent).toContain("Sem aferição");
  expect(resumo.textContent).toContain("0 de 1 ordenhas com aferição");
});
it("em Consolidado lista as ordenhas de todos os sítios com o sítio de cada linha e abre no sítio da linha", async () => {
  escopo.sitio = null;
  const pedidos: (number | null)[] = [];
  escopo.pedirTrocaSitio = id => { pedidos.push(id); window.dispatchEvent(new CustomEvent("terrano:sitio-trocado", { detail: id })); };
  vi.mocked(consultarParcelas).mockResolvedValue({ ...lista, propriedadeId: null, consolidado: true, itens: [{ ...lista.itens[0], propriedadeId: 2, sitio: "Mexicana" }] });
  render(<OrdenhasGerais podeLancar />);
  expect(await screen.findByText("Mexicana")).toBeTruthy();
  expect(vi.mocked(consultarParcelas).mock.calls[0][0]).toBeNull();
  expect(screen.queryByRole("columnheader", { name: "Sítio" })).toBeNull();
  // Dia com um único sítio: uma faixa só (data · sítio), sem repetir o resumo.
  expect(screen.getAllByText("1 ordenha · 0 L")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /Registrar ordenha/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Consultar Manhã \(Mexicana\)/ }));
  expect(pedidos).toEqual([2]);
  expect(new URLSearchParams(location.search).get("registroId")).toBe("s1");
});
it("em Consolidado, dia com vários sítios mostra o total do dia e uma faixa por sítio", async () => {
  escopo.sitio = null;
  const base = lista.itens[0];
  vi.mocked(consultarParcelas).mockResolvedValue({ ...lista, propriedadeId: null, consolidado: true, total: 3, itens: [
    { ...base, id: "a", propriedadeId: 1, sitio: "Sítio principal", litros: 10 },
    { ...base, id: "b", propriedadeId: 2, sitio: "Mexicana", litros: 5 },
    { ...base, id: "c", propriedadeId: 2, sitio: "Mexicana", ordem: 2, nome: "Tarde", litros: 5 },
  ] });
  render(<OrdenhasGerais podeLancar />);
  expect(await screen.findByText("3 ordenhas · 20 L")).toBeTruthy();
  expect(screen.getByText("2 ordenhas · 10 L")).toBeTruthy();
  expect(screen.getByText("1 ordenha · 10 L")).toBeTruthy();
  expect(screen.getByText("Mexicana")).toBeTruthy();
});
it("em Consolidado num dia só não repete a data dentro da tabela", async () => {
  escopo.sitio = null;
  history.replaceState(null, "", "/pecuaria/rebanho/leite?leiteModo=geral&ordenhasInicio=2026-10-24&ordenhasFim=2026-10-24");
  vi.mocked(consultarParcelas).mockResolvedValue({ ...lista, propriedadeId: null, consolidado: true, itens: [{ ...lista.itens[0], propriedadeId: 2, sitio: "Mexicana" }] });
  render(<OrdenhasGerais podeLancar />);
  expect(await screen.findByText("Mexicana")).toBeTruthy();
  expect(screen.queryByText("24/10/2026")).toBeNull();
});
