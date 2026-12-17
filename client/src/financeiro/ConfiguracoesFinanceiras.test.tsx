import { abrirFiltrosConsulta, alterarControle, aplicarFiltrosConsulta } from "../lib/controles.fixture";
import { alternarPapelParceiro, papelSelecionado } from "./papeis-parceiro.fixture";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConfiguracoesFinanceiras } from "./ConfiguracoesFinanceiras";
import { uid } from "../lib/uid.fixture";
import { ApiError, atualizarGrupoCategoria, criarGrupoCategoria, atualizarCategoria, atualizarConta, atualizarParceiro, atualizarProduto, criarCategoria, criarCentroCusto, criarConta, criarParceiro, obterConfiguracoesFinanceiras, type ContasSemelhantes, type ConfiguracoesFinanceiras as Config } from "./novo-api";
import { criarProduto as criarProdutoEstoque, editarProduto as editarProdutoEstoque } from "../estoque/api";

/* Mantém ApiError real (o formulário usa instanceof) e substitui só as chamadas. */
vi.mock("./novo-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./novo-api")>()),
  obterConfiguracoesFinanceiras: vi.fn(),
  criarConta: vi.fn(), atualizarConta: vi.fn(), criarParceiro: vi.fn(), atualizarParceiro: vi.fn(),
  criarGrupoCategoria: vi.fn(), atualizarGrupoCategoria: vi.fn(),
  criarCategoria: vi.fn(), atualizarCategoria: vi.fn(),
  criarCentroCusto: vi.fn(), atualizarCentroCusto: vi.fn(),
  atualizarProduto: vi.fn(),
}));
/* `FormProduto` salva sempre via `estoque/api.ts` (rota liberada às três áreas,
 * mesmo service do server) — só o toggle ativo/inativo da tabela usa
 * `atualizarProduto` de `novo-api.ts` diretamente (ver ConfiguracoesFinanceiras.tsx). */
vi.mock("../estoque/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../estoque/api")>()),
  criarProduto: vi.fn(), editarProduto: vi.fn(),
}));

const config: Config = {
  gruposCategorias: [{ id: uid(40), nome: "Criação Animal", ativo: true, ordem: 0 }, { id: uid(41), nome: "Grupo antigo", ativo: false, ordem: 1 }],
  contas: [
    { id: uid(1), nome: "Banco principal", tipo: "BANCO", instituicao: "Sicoob", identificacao: "Ag. 1 · C/C 2", agencia: "1", numeroConta: "2", titular: "Fazenda Rio Novo", ordem: 0, saldoAbertura: "1000", dataSaldoAbertura: "2026-09-01", saldoAtual: "1200", incluirNoSaldoGeral: true, ativo: true, temMovimentos: true },
    { id: uid(2), nome: "Gaveta", tipo: "CAIXA", instituicao: null, identificacao: null, saldoAbertura: "0", dataSaldoAbertura: "2026-09-01", saldoAtual: "0", incluirNoSaldoGeral: false, ativo: false, temMovimentos: false },
  ],
  parceiros: [
    { id: uid(7), nome: "Cooperativa", documento: "11222333000181", tipo: "FORNECEDOR", telefone: "3499990000", email: "coop@x.com", ativo: true, referencias: 2 },
    { id: uid(8), nome: "Agro Minas", documento: null, tipo: "FORNECEDOR", telefone: null, email: null, ativo: true, referencias: 0 },
  ],
  categorias: [{ id: uid(11), nome: "Insumos", ativo: true, ordem: 0, usoGenetico: false, _count: { operacoes: 2, produtos: 1 } }],
  centrosCusto: [{ id: uid(20), nome: "Atividade leiteira", ativo: true, ordem: 0, _count: { operacoes: 3, produtos: 0 } }],
  produtos: [],
  produtosCadastro: [{ id: uid(30), nome: "Ração 22%", usoNutricional: true, unidade: "KG", minimoEstoque: "500", categoriaId: uid(11), categoriaNome: "Insumos", categoria: { id: uid(11), nome: "Insumos", usoGenetico: false }, ativo: true, centroCustoIds: [uid(20)], centrosCusto: [{ id: uid(20), nome: "Atividade leiteira", ativo: true }], fornecedores: [{ id: uid(7), nome: "Cooperativa", ativo: true }] }],
};

/* A tabela responsiva renderiza tabela E cartões (CSS decide o que aparece);
 * no jsdom os dois existem, então pegamos sempre a primeira ocorrência. */
const primeiro = (role: string, name: string | RegExp) => screen.getAllByRole(role, { name })[0];

beforeEach(() => {
  history.replaceState(null, "", "/financeiro/configuracoes");
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(config);
  vi.mocked(atualizarConta).mockResolvedValue(config.contas[0]);
  vi.mocked(atualizarParceiro).mockResolvedValue(config.parceiros[0]);
});
afterEach(cleanup);

async function montar(aba: "contas" | "parceiros" | "produtos" | "categorias" | "centros" = "contas") {
  render(<ConfiguracoesFinanceiras />);
  await screen.findAllByText("Banco principal");
  if (aba === "parceiros") fireEvent.click(screen.getByRole("tab", { name: /Clientes e fornecedores/ }));
  if (aba === "produtos") {
    fireEvent.click(screen.getByRole("tab", { name: /^Produtos$/ }));
    await screen.findByRole("textbox", { name: "Buscar produto" });
  }
  if (aba === "categorias") fireEvent.click(screen.getByRole("tab", { name: /^Categorias$/ }));
  if (aba === "centros") fireEvent.click(screen.getByRole("tab", { name: /Centros de custo/ }));
}

async function escolherSelect(painel: HTMLElement, rotulo: string, opcao: string) {
  const grupo = within(painel).queryByRole("group", { name: rotulo });
  if (grupo) { fireEvent.click(within(grupo).getByRole("button", { name: opcao })); return; }
  let consulta = painel;
  let lateral = false;
  if (!within(painel).queryByRole("combobox", { name: rotulo })) {
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    consulta = await screen.findByRole("dialog", { name: "Filtros" }); lateral = true;
  }
  fireEvent.click(within(consulta).getByRole("combobox", { name: rotulo }));
  fireEvent.click(await screen.findByRole("option", { name: opcao }));
  if (lateral) { fireEvent.click(within(consulta).getByRole("button", { name: "Aplicar filtros" })); await waitFor(()=>expect(screen.queryByRole("dialog",{name:"Filtros"})).toBeNull()); }
}

describe("ConfiguracoesFinanceiras — contas", () => {
  const contaSemelhante = (token: string) => new ApiError("Conta semelhante encontrada", 409, "CONTA_SEMELHANTE", undefined, undefined, undefined, {
    token,
    propriedadeNome: "Fazenda Horizonte",
    contas: [{ id: uid(1), nome: "Banco principal", instituicao: "Sicoob", agencia: "0001", numeroConta: "0012345", digito: "0", ativo: true, correspondencia: "MESMA_IDENTIDADE" }],
  } satisfies ContasSemelhantes);

  it("preserva o rascunho e exige nova ciência se as contas semelhantes mudarem", async () => {
    vi.mocked(criarConta).mockRejectedValueOnce(contaSemelhante("primeira")).mockRejectedValueOnce(contaSemelhante("primeira"))
      .mockRejectedValueOnce(contaSemelhante("atualizada")).mockResolvedValue(config.contas[0]);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog", { name: "Nova conta" });
    for (const [rotulo, value] of [["Nome de exibição", "Conta da fazenda"], ["Agência", "0001"], ["Número da conta", "0012345"], ["Titular", "Fazenda Horizonte"]]) {
      await alterarControle(within(painel).getByLabelText(rotulo), { target: { value } });
    }
    fireEvent.change(within(painel).getByLabelText("Instituição"), { target: { value: "001" } });
    fireEvent.click(await screen.findByRole("option", { name: /Banco do Brasil S\.A\..*Código 001/ }));
    const submeter = () => fireEvent.click(within(painel).getByRole("button", { name: /^Criar conta$/ }));
    submeter();
    const aviso = () => screen.findByRole("dialog", { name: "Conta semelhante encontrada" });
    let modal = within(await aviso());
    expect(modal.getByText("0012345-0")).toBeTruthy();
    expect(modal.queryByRole("button", { name: "Ver conta existente" })).toBeNull();
    fireEvent.click(modal.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect((within(painel).getByLabelText("Número da conta") as HTMLInputElement).value).toBe("0012345"));
    submeter();
    modal = within(await aviso());
    fireEvent.click(modal.getByRole("switch"));
    fireEvent.click(modal.getByRole("button", { name: "Criar mesmo assim" }));
    await waitFor(async () => expect((within(await aviso()).getByRole("switch") as HTMLInputElement).checked).toBe(false));
    modal = within(await aviso());
    expect((modal.getByRole("button", { name: "Criar mesmo assim" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(modal.getByRole("switch"));
    fireEvent.click(modal.getByRole("button", { name: "Criar mesmo assim" }));
    await waitFor(() => expect(criarConta).toHaveBeenLastCalledWith(expect.objectContaining({ confirmacaoContaSemelhante: "atualizada", numeroConta: "0012345", instituicaoIspb: "00000000" })));
  });

  it("bloqueia os dados durante envio e reenvio e permite revisar após erro", async () => {
    let rejeitar!: (erro: Error) => void;
    vi.mocked(criarConta).mockImplementationOnce(() => new Promise((_, reject) => { rejeitar = reject; }))
      .mockImplementationOnce(() => new Promise((_, reject) => { rejeitar = reject; }))
      .mockResolvedValue(config.contas[0]);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog", { name: "Nova conta" });
    for (const [rotulo, value] of [["Nome de exibição", "Conta"], ["Agência", "1"], ["Número da conta", "0012345"], ["Titular", "Fazenda"]]) {
      await alterarControle(within(painel).getByLabelText(rotulo), { target: { value } });
    }
    const instituicao = within(painel).getByLabelText("Instituição");
    fireEvent.change(instituicao, { target: { value: "Sicoob" } });
    fireEvent.blur(instituicao);
    const numero = within(painel).getByLabelText("Número da conta") as HTMLInputElement;
    fireEvent.click(within(painel).getByRole("button", { name: "Abrir calendário" }));
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeTruthy();
    fireEvent.submit(painel.querySelector("form")!);
    expect(screen.queryByRole("button", { name: "Próximo mês" })).toBeNull();
    for (const rotulo of ["Nome de exibição", "Número da conta", "Tipo", "Tipo bancário", "Instituição", "Data do saldo de abertura", "Incluir no saldo geral", "Observações"]) {
      expect(within(painel).getByLabelText(rotulo).matches(":disabled")).toBe(true);
    }
    expect(numero.value).toBe("0012345");
    await act(async () => rejeitar(contaSemelhante("token")));
    const modal = within(await screen.findByRole("dialog", { name: "Conta semelhante encontrada" }));
    fireEvent.click(modal.getByRole("switch"));
    fireEvent.click(modal.getByRole("button", { name: "Criar mesmo assim" }));
    expect(criarConta).toHaveBeenLastCalledWith(expect.objectContaining({ numeroConta: "0012345", confirmacaoContaSemelhante: "token" }));
    expect(numero.matches(":disabled")).toBe(true);
    await act(async () => rejeitar(new Error("Falha na rede")));
    expect(await screen.findAllByText("Falha na rede")).toHaveLength(2);
    expect(numero.matches(":disabled")).toBe(false);
    await alterarControle(numero, { target: { value: "456" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(criarConta).toHaveBeenLastCalledWith(expect.objectContaining({ numeroConta: "456" })));
  });

  it("permite reativar depois de confirmar as contas semelhantes", async () => {
    vi.mocked(atualizarConta).mockRejectedValueOnce(contaSemelhante("reativacao"));
    await montar();
    fireEvent.click(primeiro("button", "Reativar Gaveta"));
    const modal = within(await screen.findByRole("dialog", { name: "Conta semelhante encontrada" }));
    fireEvent.click(modal.getByRole("switch"));
    fireEvent.click(modal.getByRole("button", { name: "Reativar mesmo assim" }));
    await waitFor(() => expect(atualizarConta).toHaveBeenLastCalledWith(uid(2), { ativo: true, confirmacaoContaSemelhante: "reativacao" }, undefined));
  });

  it("mantém o nome livre no rascunho e remove o ISPB anterior ao salvar", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({
      ...config,
      contas: [{ ...config.contas[0], instituicao: "Banco do Brasil S.A.", instituicaoIspb: "00000000" }, config.contas[1]],
    });
    await montar();
    fireEvent.click(primeiro("button", "Editar Banco principal"));
    const painel = await screen.findByRole("dialog", { name: "Editar Banco principal" });
    const campo = within(painel).getByRole("combobox", { name: "Instituição" }) as HTMLInputElement;
    expect(campo.value).toBe("Banco do Brasil S.A.");
    campo.focus();
    fireEvent.change(campo, { target: { value: "Cooperativa de teste" } });
    expect(await screen.findByText(/O nome digitado pode ser usado/)).toBeTruthy();
    fireEvent.keyDown(campo, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox", { name: "Sugestões de instituições" })).toBeNull());
    expect(screen.queryByRole("dialog", { name: "Descartar alterações?" })).toBeNull();
    fireEvent.click(within(painel).getByRole("button", { name: "Fechar" }));
    const aviso = within(await screen.findByRole("dialog", { name: "Descartar alterações?" }));
    fireEvent.click(aviso.getByRole("button", { name: "Continuar editando" }));
    expect(campo.value).toBe("Cooperativa de teste");
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar conta" }));
    await waitFor(() => expect(atualizarConta).toHaveBeenCalledWith(uid(1), expect.objectContaining({ instituicao: "Cooperativa de teste", instituicaoIspb: null }), undefined));
  });

  it("mostra instituição em coluna e deixa o valor de abertura apenas nos detalhes", async () => {
    await montar();
    const tabela = screen.getByRole("table", { name: "Contas financeiras" });
    const linha = within(tabela).getByText("Banco principal").closest("tr")!;
    expect(within(tabela).getByRole("columnheader", { name: "Instituição" })).toBeTruthy();
    expect(within(linha).getByText("Sicoob")).toBeTruthy();
    expect(within(linha).getByText("01/09/2026")).toBeTruthy();
    expect(within(linha).queryByText("R$ 1.000,00")).toBeNull();
    fireEvent.click(linha);
    const painel = await screen.findByRole("dialog");
    expect((within(painel).getByLabelText("Saldo de abertura") as HTMLInputElement).value).toBe("1.000,00");
  });

  it("exige instituição para banco, aceita caixa sem banco e não oferece tipo dinheiro", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome de exibição"), { target: { value: "Caixa de teste" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar conta" }));
    expect(within(painel).getAllByText("Informe a instituição financeira")).toHaveLength(2);
    expect(criarConta).not.toHaveBeenCalled();
    expect(within(painel).queryByRole("option", { name: "Dinheiro" })).toBeNull();
    await escolherSelect(painel, "Tipo", "Caixa físico");
    await alterarControle(within(painel).getByLabelText("Local"), { target: { value: "Escritório" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(criarConta).toHaveBeenCalledWith(expect.objectContaining({ tipo: "CAIXA", saldoAbertura: 0, local: "Escritório" })));
  });

  it("nova conta sem agência leva o foco ao campo e mostra o aviso com ícone no rodapé", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome de exibição"), { target: { value: "Conta de teste" } });
    const instituicao = within(painel).getByLabelText("Instituição");
    fireEvent.change(instituicao, { target: { value: "Sicoob" } });
    fireEvent.blur(instituicao);
    fireEvent.click(within(painel).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(document.activeElement).toBe(within(painel).getByLabelText("Agência")));
    const rodape = document.querySelector('[data-slot="dialog-footer"] [role="alert"]')!;
    expect(rodape.textContent).toBe("Informe a agência");
    expect(rodape.querySelector("svg")).toBeTruthy();
    expect(criarConta).not.toHaveBeenCalled();
  });

  it("saldo de abertura aceita valor colado com R$ e salva no padrão brasileiro", async () => {
    vi.mocked(criarConta).mockResolvedValue(config.contas[0]);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome de exibição"), { target: { value: "Aplicação" } });
    await escolherSelect(painel, "Tipo", "Aplicação financeira");
    const instituicao = within(painel).getByLabelText("Instituição");
    fireEvent.change(instituicao, { target: { value: "Sicredi" } });
    fireEvent.blur(instituicao);
    const saldo = within(painel).getByLabelText("Saldo de abertura") as HTMLInputElement;
    fireEvent.change(saldo, { target: { value: "R$ 1.234,56" } });
    fireEvent.blur(saldo);
    expect(saldo.value).toBe("1.234,56");
    fireEvent.click(within(painel).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(criarConta).toHaveBeenCalledWith(expect.objectContaining({ saldoAbertura: 1234.56 })));
  });

  it("ignora eventos de teclado dos botões filhos e bloqueia reativação duplicada", async () => {
    let concluir!: (conta: Config["contas"][number]) => void;
    vi.mocked(atualizarConta).mockImplementation(() => new Promise((resolve) => { concluir = resolve; }));
    await montar();
    const botao = primeiro("button", "Reativar Gaveta");
    fireEvent.keyDown(botao, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(atualizarConta).toHaveBeenCalledTimes(1);
    concluir(config.contas[1]);
    await waitFor(() => expect(obterConfiguracoesFinanceiras).toHaveBeenCalledTimes(2));
  });
  it("nova conta abre painel com todos os campos e envia data e saldo geral do formulário", async () => {
    vi.mocked(criarConta).mockResolvedValue(config.contas[0]);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog");
    for (const rotulo of ["Nome de exibição", "Tipo", "Instituição", "Identificação da conta", "Saldo de abertura", "Data do saldo de abertura", "Incluir no saldo geral"]) {
      expect(within(painel).getByLabelText(rotulo)).toBeTruthy();
    }
    await alterarControle(within(painel).getByLabelText("Nome de exibição"), { target: { value: "Aplicação CDB" } });
    await escolherSelect(painel, "Tipo", "Aplicação financeira");
    const instituicao = within(painel).getByLabelText("Instituição");
    fireEvent.change(instituicao, { target: { value: "748" } });
    await screen.findByRole("option", { name: /BANCO COOPERATIVO SICREDI S.A./ });
    fireEvent.keyDown(instituicao, { key: "ArrowDown" });
    fireEvent.keyDown(instituicao, { key: "Enter" });
    await alterarControle(within(painel).getByLabelText("Saldo de abertura"), { target: { value: "500" } });
    await alterarControle(within(painel).getByLabelText("Data do saldo de abertura"), { target: { value: "2026-03-15" } });
    fireEvent.click(within(painel).getByRole("switch", { name: "Incluir no saldo geral" }));
    fireEvent.click(within(painel).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(criarConta).toHaveBeenCalledWith(expect.objectContaining({ nome: "Aplicação CDB", tipo: "APLICACAO", instituicao: "BANCO COOPERATIVO SICREDI S.A.", instituicaoIspb: "01181521", identificacao: null, saldoAbertura: 500, dataSaldoAbertura: "2026-03-15", incluirNoSaldoGeral: false, ordem: 1 })));
    await waitFor(() => expect(obterConfiguracoesFinanceiras).toHaveBeenCalledTimes(2));
  });

  it("usa moeda sem setas, selects estilizados e remove a ordem numérica do formulário", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog");
    const saldo = within(painel).getByLabelText("Saldo de abertura") as HTMLInputElement;
    expect(saldo.type).toBe("text");
    expect(saldo.inputMode).toBe("decimal");
    expect(saldo.value).toBe("");
    expect(saldo.placeholder).toBe("0,00");
    fireEvent.blur(saldo);
    expect(saldo.value).toBe("");
    expect(within(painel).getByText("R$")).toBeTruthy();
    expect(within(painel).queryByLabelText("Ordem de exibição")).toBeNull();
    expect(within(painel).getByRole("combobox", { name: "Tipo" }).getAttribute("data-slot")).toBe("select-trigger");
    expect(within(painel).getByRole("combobox", { name: "Tipo bancário" }).getAttribute("data-slot")).toBe("select-trigger");
    await alterarControle(within(painel).getByLabelText("Titular"), { target: { value: "Fazenda 123 Rio Novo" } });
    expect((within(painel).getByLabelText("Titular") as HTMLInputElement).value).toBe("Fazenda  Rio Novo");
  });

  it("saldo de abertura seleciona o valor ao focar, para digitar por cima", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog");
    const saldo = within(painel).getByLabelText("Saldo de abertura") as HTMLInputElement;
    await alterarControle(saldo, { target: { value: "1500" } });
    fireEvent.blur(saldo);
    expect(saldo.value).toBe("1.500,00");
    fireEvent.focus(saldo);
    expect(saldo.value).toBe("1500,00");
    await waitFor(() => { expect(saldo.selectionStart).toBe(0); expect(saldo.selectionEnd).toBe(saldo.value.length); });
  });

  it("ações da linha têm dica no hover e não há setas de reordenar", async () => {
    await montar();
    const editar = primeiro("button", "Editar Banco principal");
    fireEvent.mouseEnter(editar);
    expect(await screen.findByText("Editar", { exact: true })).toBeTruthy();
    fireEvent.mouseLeave(editar);
    const desativar = primeiro("button", "Desativar Banco principal");
    fireEvent.mouseEnter(desativar);
    expect(await screen.findByText("Desativar", { exact: true })).toBeTruthy();
    fireEvent.mouseLeave(desativar);
    expect(screen.queryByRole("button", { name: /Mover .* para (cima|baixo)/ })).toBeNull();
  });

  it("abas são um tablist com a aba ativa marcada", async () => {
    await montar("categorias");
    expect(screen.getByRole("tab", { name: /^Categorias$/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: /Contas financeiras/ }).getAttribute("aria-selected")).toBe("false");
  });

  it("editar carrega os valores atuais, trava abertura com movimentos e envia só o que mudou", async () => {
    await montar();
    fireEvent.click(primeiro("button", "Editar Banco principal"));
    const painel = await screen.findByRole("dialog");
    expect((within(painel).getByLabelText("Nome de exibição") as HTMLInputElement).value).toBe("Banco principal");
    expect((within(painel).getByLabelText("Instituição") as HTMLInputElement).value).toBe("Sicoob");
    expect((within(painel).getByLabelText("Saldo de abertura") as HTMLInputElement).disabled).toBe(true);
    expect((within(painel).getByLabelText("Data do saldo de abertura") as HTMLInputElement).disabled).toBe(true);
    expect(within(painel).getByText(/já possui movimentos/)).toBeTruthy();
    await alterarControle(within(painel).getByLabelText("Nome de exibição"), { target: { value: "Banco BB" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar conta" }));
    await waitFor(() => expect(atualizarConta).toHaveBeenCalledWith(uid(1), { nome: "Banco BB" }, undefined));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("clicar na linha abre a edição e o ícone de editar não abre duas vezes", async () => {
    await montar();
    fireEvent.click(primeiro("button", "Editar Banco principal"));
    await screen.findByRole("dialog");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getAllByText("Gaveta")[0].closest("tr")!);
    const painel = await screen.findByRole("dialog");
    expect(within(painel).getByRole("heading", { name: "Editar Gaveta" })).toBeTruthy();
    expect((within(painel).getByLabelText("Saldo de abertura") as HTMLInputElement).disabled).toBe(false);
  });

  it("desativar pede confirmação e reativar não", async () => {
    await montar();
    fireEvent.click(primeiro("button", "Reativar Gaveta"));
    await waitFor(() => expect(atualizarConta).toHaveBeenCalledWith(uid(2), { ativo: true }, undefined));
    expect(screen.queryByRole("heading", { name: /Desativar/ })).toBeNull();

    fireEvent.click(primeiro("button", "Desativar Banco principal"));
    expect(await screen.findByRole("heading", { name: "Desativar Banco principal?" })).toBeTruthy();
    expect(screen.getByText(/extrato e todos os movimentos continuam/)).toBeTruthy();
    expect(atualizarConta).not.toHaveBeenCalledWith(uid(1), { ativo: false }, undefined);
    fireEvent.click(screen.getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(atualizarConta).toHaveBeenCalledWith(uid(1), { ativo: false }, undefined));
    await waitFor(() => expect(obterConfiguracoesFinanceiras).toHaveBeenCalledTimes(3));
  });
});

describe("ConfiguracoesFinanceiras — produtos", () => {
  it("consulta produtos somente ao entrar na aba de cadastro", async () => {
    await montar("produtos");
    expect(obterConfiguracoesFinanceiras).toHaveBeenNthCalledWith(1, undefined, undefined, "nenhum");
    expect(obterConfiguracoesFinanceiras).toHaveBeenNthCalledWith(2, undefined, undefined, "cadastro");
    expect(obterConfiguracoesFinanceiras).toHaveBeenCalledTimes(2);
  });

  it("abre a edição pelo nome/linha e mantém Ver no estoque como navegação separada", async () => {
    await montar("produtos");
    const tabela = screen.getByRole("table", { name: "Produtos" });
    fireEvent.click(within(tabela).getByText("Ração 22%").closest("tr")!);
    const painel = await screen.findByRole("dialog");
    expect(within(painel).getByRole("heading", { name: "Editar Ração 22%" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const link = screen.getAllByRole("link", { name: "Ver no estoque" })[0];
    expect(link.getAttribute("href")).toBe(`/estoque/produtos/${uid(30)}`);
    link.addEventListener("click", (evento) => evento.preventDefault(), { once: true });
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("mantém os controles de cadastro indisponíveis para quem não pode lançar", async () => {
    render(<ConfiguracoesFinanceiras podeEditar={false} />);
    await screen.findByRole("table", { name: "Contas financeiras" });
    fireEvent.click(screen.getByRole("tab", { name: /^Produtos$/ }));
    const link = (await screen.findAllByRole("link", { name: "Ver no estoque" }))[0];
    expect(link.getAttribute("href")).toBe(`/estoque/produtos/${uid(30)}`);
    expect(screen.queryByRole("button", { name: "Desativar Ração 22%" })).toBeNull();
    expect(screen.queryByRole("heading", { name: /Desativar Ração/ })).toBeNull();
    fireEvent.click(within(screen.getByRole("table", { name: "Produtos" })).getByText("Ração 22%").closest("tr")!);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Consultar Ração 22%" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Salvar produto" })).toBeNull();
    expect((screen.getByLabelText("Nome do produto") as HTMLInputElement).closest("fieldset")?.disabled).toBe(true);
    expect(atualizarProduto).not.toHaveBeenCalled();
  });

  it("cadastra produto sem exigir fornecedor", async () => {
    vi.mocked(criarProdutoEstoque).mockResolvedValue(config.produtosCadastro![0]);
    await montar("produtos");
    expect(screen.getByRole("table", { name: "Produtos" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Novo produto" }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome do produto"), { target: { value: "Sal mineral" } });
    await alterarControle(within(painel).getByLabelText("Unidade"), { target: { value: "KG" } });
    await alterarControle(within(painel).getByLabelText(/^Categoria/), { target: { value: uid(11) } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar produto" }));
    await waitFor(() => expect(criarProdutoEstoque).toHaveBeenCalledWith(expect.objectContaining({ nome: "Sal mineral", unidade: "KG", categoriaId: uid(11), fornecedorIds: [], centroCustoIds: [] })));
  });

  it("edita o produto com vários fornecedores opcionais", async () => {
    vi.mocked(editarProdutoEstoque).mockResolvedValue(config.produtosCadastro![0]);
    await montar("produtos");
    fireEvent.click(primeiro("button", "Editar Ração 22%"));
    const painel = await screen.findByRole("dialog");
    // Fornecedor já vinculado aparece como chip removível no multiselect.
    expect(within(painel).getByRole("button", { name: "Remover Cooperativa" })).toBeTruthy();
    expect(within(painel).getByRole("button", { name: "Remover Atividade leiteira" })).toBeTruthy();
    fireEvent.click(within(painel).getByRole("button", { name: "Fornecedores do produto" }));
    fireEvent.click(await screen.findByRole("option", { name: "Agro Minas" }));
    expect(within(painel).getByRole("button", { name: "Remover Agro Minas" })).toBeTruthy();
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(editarProdutoEstoque).toHaveBeenCalledWith(uid(30), expect.objectContaining({ fornecedorIds: [uid(7), uid(8)] })));
  });

  it("desativa produto explicando que os movimentos históricos ficam preservados", async () => {
    await montar("produtos");
    fireEvent.click(primeiro("button", "Desativar Ração 22%"));
    expect(await screen.findByText(/movimentos e saldos históricos continuam vinculados/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(atualizarProduto).toHaveBeenCalledWith(uid(30), { ativo: false }));
  });

  it("filtra produtos por centro de custo", async () => {
    await montar("produtos");
    expect(screen.getByRole("table", { name: "Produtos" })).toBeTruthy();
    await escolherSelect(document.body, "Filtrar por centro de custo", "Sem centro");
    expect(screen.queryByText("Ração 22%")).toBeNull();
    await escolherSelect(document.body, "Filtrar por centro de custo", "Atividade leiteira");
    expect(screen.getAllByText("Ração 22%").length).toBeGreaterThan(0);
  });

  it("filtra produtos pelo próprio uso sem depender da categoria", async () => {
    await montar("produtos");
    await escolherSelect(document.body, "Filtrar por uso", "Uso nutricional");
    expect(screen.getAllByText("Ração 22%").length).toBeGreaterThan(0);
    await escolherSelect(document.body, "Filtrar por uso", "Sem uso específico");
    expect(screen.queryByText("Ração 22%")).toBeNull();
  });

  it("mantém busca e filtros na mesma barra e limpa os filtros sem perder a lista", async () => {
    await montar("produtos");
    const busca = screen.getByRole("textbox", { name: "Buscar produto" });
    const barra = busca.closest<HTMLElement>(".consulta-barra")!;
    expect(screen.getByRole("button",{name:"Filtrar por situação"})).toBeTruthy();
    expect(within(barra).getByRole("button", {name:/Filtros/})).toBeTruthy();
    await escolherSelect(barra, "Filtrar por centro de custo", "Sem centro");
    expect(screen.queryByText("Ração 22%")).toBeNull();
    fireEvent.click(within(barra).getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getAllByText("Ração 22%").length).toBeGreaterThan(0);
  });
});

describe("ConfiguracoesFinanceiras — produtos da categoria", () => {
  const comDuas: Config = {
    ...config,
    categorias: [config.categorias[0], { id: uid(12), nome: "Serviços", ativo: true, ordem: 1, usoGenetico: false, _count: { operacoes: 0, produtos: 0 } }],
    produtosCadastro: [config.produtosCadastro![0], { ...config.produtosCadastro![0], id: uid(31), nome: "Outro produto", categoriaId: uid(99), categoriaNome: "Outra", categoria: { id: uid(99), nome: "Outra", usoGenetico: false } }],
  };
  it("abre a aba Produtos filtrada pelo ID exato da categoria, com o filtro na URL", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(comDuas);
    await montar("categorias");
    fireEvent.click(primeiro("button", "Ver produtos de Insumos (1)"));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("categoriaProduto")).toBe(uid(11)));
    expect(new URLSearchParams(window.location.search).get("aba")).toBe("produtos");
    expect((await screen.findAllByText("Ração 22%")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Outro produto")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Remover filtro: Categoria: Insumos/ }));
    expect((await screen.findAllByText("Outro produto")).length).toBeGreaterThan(0);
    expect(new URLSearchParams(window.location.search).has("categoriaProduto")).toBe(false);
  });
  it("recarregar o destino mantém o filtro, e categoria sem produtos mostra a lista vazia", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(comDuas);
    history.replaceState(null, "", `/financeiro/configuracoes?aba=produtos&categoriaProduto=${uid(12)}`);
    render(<ConfiguracoesFinanceiras />);
    expect(await screen.findByRole("button", { name: /Remover filtro: Categoria: Serviços/ })).toBeTruthy();
    expect(screen.queryByText("Ração 22%")).toBeNull();
    expect(screen.queryByText("Outro produto")).toBeNull();
  });
  it("quem só consulta vê a ação Ver produtos, sem editar nem desativar a categoria", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue(comDuas);
    render(<ConfiguracoesFinanceiras podeEditar={false} />);
    await screen.findAllByText("Banco principal");
    fireEvent.click(screen.getByRole("tab", { name: /^Categorias$/ }));
    expect(primeiro("button", "Ver produtos de Insumos (1)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar Insumos" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ver produtos de Serviços/ })).toBeNull();
  });
});

describe("ConfiguracoesFinanceiras — parceiros", () => {
  it("mantém o filtro de papel junto à busca", async () => {
    await montar("parceiros");
    const busca = screen.getByRole("textbox", { name: /Buscar clientes e fornecedores/i });
    const barra = busca.closest<HTMLElement>(".consulta-barra")!;
    await abrirFiltrosConsulta(barra);
    expect(screen.getByRole("combobox", { name: "Filtrar por papel do parceiro" })).toBeTruthy();
  });

  it("mantém o vínculo de colaborador ao editar um parceiro comercial sem oferecê-lo como opção", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({ ...config, parceiros: [
      { ...config.parceiros[0], papeis: ["FORNECEDOR", "FUNCIONARIO"] },
      { ...config.parceiros[0], id: uid(98), nome: "Somente equipe", tipo: "FUNCIONARIO", papeis: ["FUNCIONARIO"] },
    ] });
    await montar("parceiros");
    expect(screen.queryByText("Somente equipe")).toBeNull();
    fireEvent.click(primeiro("button", "Editar Cooperativa"));
    const painel = await screen.findByRole("dialog");
    expect(papelSelecionado(painel, "Funcionário/colaborador")).toBe(false);
    await alternarPapelParceiro(painel, "Prestador de serviço");
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar parceiro" }));
    await waitFor(() => expect(atualizarParceiro).toHaveBeenCalledWith(uid(7), {
      papeis: ["FORNECEDOR", "PRESTADOR_SERVICO", "FUNCIONARIO"],
    }));
  });

  it("edita múltiplos papéis e preferências sem reenviar dados que não mudaram", async () => {
    await montar("parceiros");
    fireEvent.click(primeiro("button", "Editar Cooperativa"));
    const painel = await screen.findByRole("dialog");
    await alternarPapelParceiro(painel, "Prestador de serviço");
    fireEvent.click(within(painel).getByRole("switch", { name: "Este telefone possui WhatsApp" }));
    await alterarControle(within(painel).getByLabelText("Condição sugerida"), { target: { value: "A_PRAZO" } });
    await alterarControle(within(painel).getByLabelText("Intervalo em dias"), { target: { value: "30" } });
    await alterarControle(within(painel).getByLabelText("Forma de pagamento sugerida"), { target: { value: "BOLETO" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar parceiro" }));
    await waitFor(() => expect(atualizarParceiro).toHaveBeenCalledWith(uid(7), { papeis: ["FORNECEDOR", "PRESTADOR_SERVICO"], telefoneWhatsapp: true, condicaoPagamentoPreferida: "A_PRAZO", intervaloPagamentoDias: 30, formaPagamentoPreferida: "BOLETO" }));
  });
  it("recusa uma lista de prazos no novo intervalo único", async () => {
    await montar("parceiros");
    fireEvent.click(primeiro("button", "Editar Cooperativa"));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Condição sugerida"), { target: { value: "A_PRAZO" } });
    await alterarControle(within(painel).getByLabelText("Intervalo em dias"), { target: { value: "30/60" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar parceiro" }));
    expect(within(painel).getByLabelText("Intervalo em dias").getAttribute("aria-invalid")).toBe("true");
    expect(atualizarParceiro).not.toHaveBeenCalled();
  });
  it("edição carrega nome, documento formatado, papel, telefone e e-mail", async () => {
    await montar("parceiros");
    fireEvent.click((await screen.findAllByText("Cooperativa"))[0].closest("tr")!);
    const painel = await screen.findByRole("dialog");
    expect((within(painel).getByLabelText("Nome / razão social") as HTMLInputElement).value).toBe("Cooperativa");
    expect((within(painel).getByLabelText("CPF/CNPJ") as HTMLInputElement).value).toBe("11.222.333/0001-81");
    expect(papelSelecionado(painel, "Fornecedor")).toBe(true);
    expect((within(painel).getByLabelText("Telefone") as HTMLInputElement).value).toBe("3499990000");
    expect((within(painel).getByLabelText("E-mail") as HTMLInputElement).value).toBe("coop@x.com");
  });

  it("desativar explica o número de registros ligados", async () => {
    await montar("parceiros");
    fireEvent.click(primeiro("button", "Desativar Cooperativa"));
    expect(await screen.findByText(/Os 2 registros já ligados/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(atualizarParceiro).toHaveBeenCalledWith(uid(7), { ativo: false }));
  });

  it.each([
    [0, "Nenhum registro está ligado"],
    [1, "O registro já ligado"],
  ])("descreve corretamente o impacto com %i referência(s)", async (referencias, mensagem) => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({
      ...config,
      parceiros: [{ ...config.parceiros[0], referencias }],
    });
    await montar("parceiros");
    fireEvent.click(primeiro("button", "Desativar Cooperativa"));
    expect(await screen.findByText(new RegExp(mensagem))).toBeTruthy();
  });

  it("valida e-mail e documento junto ao campo sem chamar a API", async () => {
    await montar("parceiros");
    fireEvent.click(screen.getByRole("button", { name: /Novo parceiro/ }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome / razão social"), { target: { value: "Zé" } });
    await alterarControle(within(painel).getByLabelText("CPF/CNPJ"), { target: { value: "123" } });
    await alterarControle(within(painel).getByLabelText("E-mail"), { target: { value: "abc" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar parceiro" }));
    expect(await within(painel).findByText("E-mail inválido")).toBeTruthy();
    expect(within(painel).getAllByText(/11 dígitos/)).toHaveLength(2);
    expect(within(painel).getByLabelText("E-mail").getAttribute("aria-invalid")).toBe("true");
    expect(criarParceiro).not.toHaveBeenCalled();
  });

  it("erro de conflito do servidor aparece no campo documento", async () => {
    vi.mocked(criarParceiro).mockRejectedValue(new ApiError("Já existe um parceiro com este CPF/CNPJ", 409, "CONFLITO", "documento"));
    await montar("parceiros");
    fireEvent.click(screen.getByRole("button", { name: /Novo parceiro/ }));
    const painel = await screen.findByRole("dialog");
    expect(papelSelecionado(painel, "Fornecedor")).toBe(false);
    await alternarPapelParceiro(painel, "Fornecedor");
    await alterarControle(within(painel).getByLabelText("Nome / razão social"), { target: { value: "Cooperativa 2" } });
    await alterarControle(within(painel).getByLabelText("CPF/CNPJ"), { target: { value: "11.222.333/0001-81" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar parceiro" }));
    expect(await within(painel).findAllByText("Já existe um parceiro com este CPF/CNPJ")).toHaveLength(2);
    expect(criarParceiro).toHaveBeenCalledWith(expect.objectContaining({ nome: "Cooperativa 2", documento: "11222333000181", papeis: ["FORNECEDOR"], telefone: null, email: null }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("ConfiguracoesFinanceiras — categorias e centros de custo", () => {
  it("não salva categoria sem grupo e mostra a mensagem de obrigatoriedade", async () => {
    await montar("categorias");
    fireEvent.click(screen.getByRole("button", { name: "Nova categoria" }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText(/Nome da categoria/), { target: { value: "Ração" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar categoria" }));
    expect((await within(painel).findAllByText("Selecione o grupo da categoria")).length).toBeGreaterThan(0);
    expect(criarCategoria).not.toHaveBeenCalled();
    await alterarControle(within(painel).getByLabelText(/Grupo de categorias/), { target: { value: uid(40) } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar categoria" }));
    await waitFor(() => expect(criarCategoria).toHaveBeenCalledWith({ nome: "Ração", grupoId: uid(40), ordem: 1 }));
  });

  it("associa o grupo no cadastro da categoria e não oferece grupos inativos", async () => {
    await montar("categorias");
    fireEvent.click(screen.getByRole("button", { name: "Nova categoria" }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome da categoria"), { target: { value: "Ração" } });
    fireEvent.click(within(painel).getByRole("combobox", { name: "Grupo de categorias" }));
    expect(screen.queryByRole("option", { name: "Grupo antigo (inativo)" })).toBeNull();
    fireEvent.click(await screen.findByRole("option", { name: "Criação Animal" }));
    fireEvent.click(within(painel).getByRole("button", { name: "Criar categoria" }));
    await waitFor(() => expect(criarCategoria).toHaveBeenCalledWith(expect.objectContaining({ grupoId: uid(40) })));
  });

  it("conserva grupo inativo na edição e permite trocar por um grupo ativo", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({ ...config, categorias: [{ ...config.categorias[0], grupoId: uid(41), grupo: config.gruposCategorias![1] }] });
    await montar("categorias");
    fireEvent.click(primeiro("button", "Editar Insumos"));
    const painel = await screen.findByRole("dialog");
    expect(within(painel).getByRole("combobox", { name: "Grupo de categorias" }).textContent).toContain("Grupo antigo (inativo)");
    await escolherSelect(painel, "Grupo de categorias", "Criação Animal");
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar categoria" }));
    await waitFor(() => expect(atualizarCategoria).toHaveBeenCalledWith(uid(11), expect.objectContaining({ grupoId: uid(40) })));
  });

  it("cria grupos nas configurações", async () => {
    await montar();
    fireEvent.click(screen.getByRole("tab", { name: "Grupos de categorias" }));
    fireEvent.click(screen.getByRole("button", { name: "Novo grupo" }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome do grupo de categorias"), { target: { value: "Administrativo" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar grupo" }));
    await waitFor(() => expect(criarGrupoCategoria).toHaveBeenCalledWith({ nome: "Administrativo", ordem: 2 }));
  });

  it("desativa grupo explicando a preservação dos vínculos", async () => {
    await montar();
    fireEvent.click(screen.getByRole("tab", { name: "Grupos de categorias" }));
    fireEvent.click(primeiro("button", "Desativar Criação Animal"));
    expect(await screen.findByText(/categorias já vinculadas e suas operações permanecem disponíveis/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(atualizarGrupoCategoria).toHaveBeenCalledWith(uid(40), { ativo: false }));
  });

  it("oculta ações dos grupos para acesso de consulta", async () => {
    render(<ConfiguracoesFinanceiras abaInicial="grupos" podeEditar={false} />);
    await screen.findAllByText("Criação Animal");
    expect(screen.queryByRole("button", { name: "Novo grupo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar Criação Animal" })).toBeNull();
  });

  it("cria um centro de custo sem natureza financeira", async () => {
    await montar("centros");
    expect(screen.getByRole("table", { name: "Centros de custo" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Novo centro de custo" }));
    const painel = await screen.findByRole("dialog");
    await alterarControle(within(painel).getByLabelText("Nome do centro de custo"), { target: { value: "Implantação de pomar" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Criar centro" }));
    await waitFor(() => expect(criarCentroCusto).toHaveBeenCalledWith({ nome: "Implantação de pomar", ordem: 1 }));
  });

  it("oculta ações de criação para acesso somente consulta", async () => {
    render(<ConfiguracoesFinanceiras podeEditar={false} />);
    await screen.findAllByText("Banco principal");
    expect(screen.getByText("Você tem acesso de consulta a estes cadastros.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nova conta" })).toBeNull();
  });
});

describe("Cadastros financeiros — localização e paginação", () => {
  it("pagina parceiros e busca em toda a lista por nome ou documento", async () => {
    vi.mocked(obterConfiguracoesFinanceiras).mockResolvedValue({ ...config, parceiros: [
      ...Array.from({ length: 16 }, (_, indice) => ({ ...config.parceiros[0], id: uid(100 + indice), nome: `Fornecedor ${indice + 1}`, documento: null })),
      { ...config.parceiros[0], id: uid(200), nome: "Cooperativa distante", documento: "11222333000181" },
    ] });
    await montar("parceiros");
    const tabela = screen.getByRole("table", { name: "Clientes e fornecedores" });
    expect(within(tabela).getAllByRole("row")).toHaveLength(16);
    expect(within(tabela).queryByText("Cooperativa distante")).toBeNull();
    await alterarControle(screen.getByRole("textbox", { name: "Buscar clientes e fornecedores" }), { target: { value: "11.222.333/0001-81" } });
    expect(within(tabela).getByText("Cooperativa distante")).toBeTruthy();
    expect(within(tabela).queryByText("Fornecedor 1")).toBeNull();
  });
});

describe("Cadastros financeiros — proteção de alterações", () => {
  it("confirma o descarte ao fechar um formulário alterado e permite continuar", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    const painel = await screen.findByRole("dialog", { name: "Nova conta" });
    await alterarControle(within(painel).getByLabelText("Nome de exibição"), { target: { value: "Conta em preenchimento" } });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    const confirmacao = await screen.findByRole("dialog", { name: "Descartar alterações?" });
    fireEvent.click(within(confirmacao).getByRole("button", { name: "Continuar editando" }));
    expect((within(painel).getByLabelText("Nome de exibição") as HTMLInputElement).value).toBe("Conta em preenchimento");
    expect(criarConta).not.toHaveBeenCalled();
  });
});


it("abre o cadastro exato em consulta pela URL, sem oferecer escrita", async () => {
  window.history.replaceState(null, "", `/financeiro/configuracoes?aba=parceiros&parceiro=${uid(7)}`);
  try {
    render(<ConfiguracoesFinanceiras podeEditar={false} />);
    const dialogo = await screen.findByRole("dialog", { name: "Cooperativa" });
    expect(within(dialogo).getByText("11.222.333/0001-81")).toBeTruthy();
    expect(within(dialogo).getByText("coop@x.com")).toBeTruthy();
    expect(within(dialogo).queryByRole("button", { name: /Salvar/ })).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Fechar" }));
    expect(new URLSearchParams(window.location.search).has("parceiro")).toBe(false);
  } finally { window.history.replaceState(null, "", "/financeiro/configuracoes"); }
});
