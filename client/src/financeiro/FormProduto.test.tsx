import { alterarControle } from "../lib/controles.fixture";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { listarMaterialGenetico } from "@/pecuaria/rebanho/api";
import { FormProduto } from "./FormProduto";
import { uid } from "../lib/uid.fixture";

const mocks = vi.hoisted(() => ({
  listarFornecedores: vi.fn(),
  listarCategorias: vi.fn(),
  listarCentrosCusto: vi.fn(),
  listarTiposAplicacaoSanitarios: vi.fn(),
  buscarPaginaProdutos: vi.fn(),
  criarProduto: vi.fn(),
  editarProduto: vi.fn(),
}));

vi.mock("../estoque/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../estoque/api")>()),
  listarFornecedores: mocks.listarFornecedores,
  listarCategorias: mocks.listarCategorias,
  listarCentrosCusto: mocks.listarCentrosCusto,
  listarTiposAplicacaoSanitarios: mocks.listarTiposAplicacaoSanitarios,
  buscarPaginaProdutos: mocks.buscarPaginaProdutos,
  criarProduto: mocks.criarProduto,
  editarProduto: mocks.editarProduto,
}));

vi.mock("@/pecuaria/rebanho/api", async original => ({ ...await original<typeof import("@/pecuaria/rebanho/api")>(), listarMaterialGenetico: vi.fn() }));

beforeEach(() => {
  vi.mocked(listarMaterialGenetico).mockResolvedValue([]);
  mocks.listarTiposAplicacaoSanitarios.mockResolvedValue({ itens: [{ id: uid(77), nome: "Hormônio", ativo: true }], total: 1, pagina: 1, porPagina: 10 });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const categorias = [{ id: uid(11), nome: "Insumos" as const, ativo: true, ordem: 0, usoGenetico: false }];
const centros = [{ id: uid(20), nome: "Atividade leiteira", ativo: true, ordem: 0 }];
const fornecedores = [{ id: uid(7), nome: "Cooperativa", documento: null, tipo: "FORNECEDOR" as const, telefone: null, email: null, ativo: true, referencias: 0 }];
const produtoCriado = {
  id: uid(99), nome: "Sal mineral", unidade: "KG" as const,
  categoriaId: uid(11), categoriaNome: "Insumos" as const, ativo: true,
  categoria: { id: uid(11), nome: "Insumos", usoGenetico: false },
  centroCustoIds: [], centrosCusto: [], fornecedores: [],
};

async function selecionarUso(nome: string) {
  const tipos = screen.getByRole("button", { name: "Tipos de uso" });
  fireEvent.click(tipos);
  fireEvent.click(await screen.findByRole("option", { name: nome }));
  fireEvent.click(tipos);
  await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Tipos de uso"));
}

describe("tipos de uso e validação dos perfis", () => {
  it("envia a remoção explícita da identidade ao desmarcar o uso genético", async () => {
    const produto = { ...produtoCriado, usoGenetico: true, materialGeneticoId: uid(89) };
    mocks.editarProduto.mockResolvedValue(produto);
    render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Remover Genético" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produto.id, expect.objectContaining({ usoGenetico: false, materialGeneticoId: null })));
  });
  it("editar categoria conserva usos e perfil, sem reenviar referência técnica histórica", async () => {
    const produto = { ...produtoCriado, unidade: "ML" as const, rastrearPartidas: true, usoSanitario: true, perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 48, viaPadrao: "Intramuscular", referenciaTecnica: "Referência histórica" } };
    mocks.editarProduto.mockResolvedValue(produto);
    render(<FormProduto produto={produto} categorias={[...categorias, { ...categorias[0], id: uid(12), nome: "Nutrição" }]} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    expect(screen.queryByLabelText(/Referência técnica/)).toBeNull();
    expect(screen.getByText("Ativo")).toBeTruthy();
    expect((screen.getByRole("switch", { name: "Controlar lotes por validade" }) as HTMLInputElement).disabled).toBe(true);
    await alterarControle(screen.getByLabelText("Categoria"), { target: { value: uid(12) } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produto.id, expect.objectContaining({
      categoriaId: uid(12), usoSanitario: true,
      perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 48, viaPadrao: "Intramuscular", tipoAplicacaoId: null, orientacaoUso: null },
    })));
  });
  beforeEach(() => { vi.clearAllMocks(); mocks.criarProduto.mockResolvedValue(produtoCriado); });
  const montar = async () => {
    render(<FormProduto produto={null} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Nome do produto"), { target: { value: "Produto de teste" } });
    await alterarControle(screen.getByLabelText("Categoria"), { target: { value: uid(11) } });
    await selecionarUso("Nutricional");
  };
  it.each(["-1", "101", "abc", "90,255"])("recusa MS %s no campo e mantém o formulário", async (valor) => {
    await montar(); await alterarControle(screen.getByLabelText("Matéria seca (%)"), { target: { value: valor } });
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    expect(await screen.findByText("Informe a matéria seca entre 0% e 100%.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Matéria seca (%)"));
    expect(mocks.criarProduto).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Nome do produto") as HTMLInputElement).value).toBe("Produto de teste");
  });
  it.each([["0", 0], ["100", 100], ["90,25", 90.25], ["", null]])("aceita MS %s preservando o significado", async (valor, esperado) => {
    await montar(); await alterarControle(screen.getByLabelText("Matéria seca (%)"), { target: { value: valor } });
    await selecionarUso("Sanitário");
    fireEvent.click(screen.getByRole("radio", { name: "Sem carência de leite (0 horas)" }));
    fireEvent.click(screen.getByRole("radio", { name: "Sem carência de carne (0 horas)" }));
    fireEvent.click(screen.getByRole("switch", { name: "Controlar lotes por validade" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    await waitFor(() => expect(mocks.criarProduto).toHaveBeenCalledWith(expect.objectContaining({ usoNutricional: true, usoSanitario: true, rastrearPartidas: true, perfilNutricional: { materiaSecaPercentual: esperado } })));
  });
});

describe("FormProduto sem props", () => {
  it("carrega fornecedores/categorias/centros do estoque e chama onSalvo com o produto criado", async () => {
    mocks.listarFornecedores.mockResolvedValue(fornecedores);
    mocks.listarCategorias.mockResolvedValue(categorias);
    mocks.listarCentrosCusto.mockResolvedValue(centros);
    mocks.criarProduto.mockResolvedValue(produtoCriado);
    const onSalvo = vi.fn();

    render(<FormProduto produto={null} onSalvo={onSalvo} onFechar={vi.fn()} />);

    await waitFor(() => expect(mocks.listarFornecedores).toHaveBeenCalledTimes(1));
    expect(mocks.listarCategorias).toHaveBeenCalledTimes(1);
    expect(mocks.listarCentrosCusto).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(/Carregando fornecedores/)).toBeNull());
    // Fornecedores e centros são multiselects: as opções só aparecem ao abrir o dropdown.
    fireEvent.click(screen.getByRole("button", { name: "Fornecedores do produto" }));
    fireEvent.click(await screen.findByRole("option", { name: "Cooperativa" }));
    expect(screen.getByRole("button", { name: "Remover Cooperativa" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fornecedores do produto" })); // fecha o dropdown
    await waitFor(() => expect(screen.queryByRole("option", { name: "Cooperativa" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Centros de custo" }));
    fireEvent.click(await screen.findByRole("option", { name: "Atividade leiteira" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remover Atividade leiteira" })).toBeTruthy());

    await alterarControle(screen.getByLabelText("Nome do produto"), { target: { value: "Sal mineral" } });
    await alterarControle(screen.getByLabelText("Unidade"), { target: { value: "KG" } });
    await alterarControle(screen.getByLabelText(/^Categoria/), { target: { value: uid(11) } });
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));

    await waitFor(() => expect(mocks.criarProduto).toHaveBeenCalledWith(expect.objectContaining({ nome: "Sal mineral", unidade: "KG", categoriaId: uid(11), fornecedorIds: [uid(7)], centroCustoIds: [uid(20)] })));
    expect(mocks.criarProduto.mock.calls[0][0]).not.toHaveProperty("estocavel");
    expect(screen.queryByLabelText(/Controla estoque/)).toBeNull();
    await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(produtoCriado));
  });

  it("categoria é obrigatória: sem ela não envia e mostra o erro no campo", async () => {
    vi.clearAllMocks();
    mocks.listarFornecedores.mockResolvedValue(fornecedores);
    mocks.listarCategorias.mockResolvedValue(categorias);
    mocks.listarCentrosCusto.mockResolvedValue(centros);

    render(<FormProduto produto={null} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    await waitFor(() => expect(mocks.listarFornecedores).toHaveBeenCalled());

    await alterarControle(screen.getByLabelText("Nome do produto"), { target: { value: "Sal mineral" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));

    expect(await screen.findByText("Produto precisa de uma categoria")).toBeTruthy();
    expect(mocks.criarProduto).not.toHaveBeenCalled();
  });

  it("foca o primeiro campo inválido a cada envio e mantém o foco ao corrigir", async () => {
    render(<FormProduto produto={null} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    const enviar = screen.getByRole("button", { name: "Criar produto" });
    const nome = screen.getByLabelText("Nome do produto");
    const categoria = screen.getByLabelText("Categoria");

    fireEvent.click(enviar);
    await waitFor(() => expect(document.activeElement?.id).toBe(nome.id));
    expect(nome.getAttribute("aria-invalid")).toBe("true");
    expect(categoria.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Revise os campos indicados para criar o produto.")).toBeTruthy();
    fireEvent.change(nome, { target: { value: "Produto revisado" } });
    expect(document.activeElement?.id).toBe(nome.id);
    expect(nome.getAttribute("aria-invalid")).toBe("false");

    fireEvent.click(enviar);
    await waitFor(() => expect(document.activeElement?.id).toBe(categoria.id));
  });

  it("mostra erro visível quando o carregamento falha", async () => {
    mocks.listarFornecedores.mockRejectedValue(new Error("Falha de rede"));
    mocks.listarCategorias.mockResolvedValue([]);
    mocks.listarCentrosCusto.mockResolvedValue([]);

    render(<FormProduto produto={null} onSalvo={vi.fn()} onFechar={vi.fn()} />);

    expect(await screen.findByText(/Falha de rede/)).toBeTruthy();
  });
});

describe("FormProduto — multiselects de centros e fornecedores", () => {
  it("mostra vínculos inativos como chip rotulado e sem opção nova inativa; enviar mantém os ids", async () => {
    vi.clearAllMocks();
    const centrosMistos = [...centros, { id: uid(21), nome: "Café antigo", ativo: false, ordem: 1 }, { id: uid(22), nome: "Descontinuado", ativo: false, ordem: 2 }];
    const parceiros = [...fornecedores, { ...fornecedores[0], id: uid(8), nome: "Ex-fornecedor", ativo: false }];
    const produto = { ...produtoCriado, unidade: "KG" as const, centroCustoIds: [uid(21)], centrosCusto: [{ id: uid(21), nome: "Café antigo", ativo: false }], fornecedores: [{ id: uid(8), nome: "Ex-fornecedor", ativo: false }] };
    mocks.editarProduto.mockResolvedValue(produto);
    render(<FormProduto produto={produto} parceiros={parceiros} categorias={categorias} centros={centrosMistos} onSalvo={vi.fn()} onFechar={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Remover Café antigo (inativo)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remover Ex-fornecedor (inativo)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Centros de custo" }));
    expect(await screen.findByRole("option", { name: "Atividade leiteira" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Descontinuado" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Centros de custo" }));

    await alterarControle(screen.getByLabelText(/^Categoria/), { target: { value: uid(11) } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(uid(99), expect.objectContaining({ centroCustoIds: [uid(21)], fornecedorIds: [uid(8)] })));
  });

  it("mostra o erro do servidor por campo junto ao multiselect", async () => {
    vi.clearAllMocks();
    const { ApiError } = await import("../estoque/api");
    mocks.criarProduto.mockRejectedValue(new ApiError("Fornecedor inválido", 400, "VALIDACAO", "fornecedorIds"));
    render(<FormProduto produto={null} parceiros={fornecedores} categorias={categorias} centros={centros} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Nome do produto"), { target: { value: "Sal mineral" } });
    await alterarControle(screen.getByLabelText(/^Categoria/), { target: { value: uid(11) } });
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    const alerta = await screen.findByText("Fornecedor inválido");
    expect(alerta.getAttribute("role")).toBe("alert");
    expect(screen.getByRole("button", { name: "Fornecedores do produto" }).getAttribute("aria-invalid")).toBe("true");
  });
});


describe("proteção dos vínculos ao fechar", () => {
  it.each([["Fornecedores do produto", "Cooperativa"], ["Centros de custo", "Atividade leiteira"]])("confirma descarte após alterar somente %s", async (controle, opcao) => {
    const fechar = vi.fn();
    render(<FormProduto produto={null} parceiros={fornecedores} categorias={categorias} centros={centros} onSalvo={vi.fn()} onFechar={fechar} />);
    fireEvent.click(screen.getByRole("button", { name: controle }));
    fireEvent.click(await screen.findByRole("option", { name: opcao }));
    fireEvent.click(screen.getByRole("button", { name: controle }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(await screen.findByRole("heading", { name: "Descartar alterações?" })).toBeTruthy();
    expect(fechar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(screen.getByRole("button", { name: `Remover ${opcao}` })).toBeTruthy();
  });

  it("protege o rascunho ao cancelar após alternar apenas o controle de lotes", async () => {
    const fechar = vi.fn();
    render(<FormProduto produto={null} parceiros={[]} categorias={categorias} centros={[]} onSalvo={vi.fn()} onFechar={fechar} />);
    fireEvent.click(screen.getByRole("switch", { name: "Controlar lotes por validade" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(await screen.findByRole("heading", { name: "Descartar alterações?" })).toBeTruthy();
    expect(fechar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(screen.getByRole("switch", { name: "Controlar lotes por validade", checked: true })).toBeTruthy();
  });

  it("protege o rascunho ao cancelar após selecionar apenas um tipo de uso", async () => {
    const fechar = vi.fn();
    render(<FormProduto produto={null} parceiros={[]} categorias={categorias} centros={[]} onSalvo={vi.fn()} onFechar={fechar} />);
    await selecionarUso("Genético");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(await screen.findByRole("heading", { name: "Descartar alterações?" })).toBeTruthy();
    expect(fechar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(screen.getByRole("button", { name: "Remover Genético" })).toBeTruthy();
  });
});

it("configura tipo padrão e orientação opcionais no produto compartilhado", async () => {
  vi.clearAllMocks();
  mocks.criarProduto.mockResolvedValue(produtoCriado);
  render(<FormProduto produto={null} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Nome do produto"), { target: { value: "Produto sanitário" } });
  await alterarControle(screen.getByLabelText("Categoria"), { target: { value: uid(11) } });
  await selecionarUso("Sanitário");
  fireEvent.click(screen.getByRole("radio", { name: "Sem carência de leite (0 horas)" }));
  fireEvent.click(screen.getByRole("radio", { name: "Sem carência de carne (0 horas)" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Tipo de aplicação padrão" }));
  fireEvent.click(await screen.findByRole("option", { name: "Hormônio" }));
  fireEvent.change(screen.getByLabelText("Orientação de uso"), { target: { value: "Conferir o rótulo do produto" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
  await waitFor(() => expect(mocks.criarProduto).toHaveBeenCalledWith(expect.objectContaining({ perfilSanitario: expect.objectContaining({ tipoAplicacaoId: uid(77), orientacaoUso: "Conferir o rótulo do produto", viaPadrao: null }) })));
});


describe("carência explícita do produto sanitário", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.criarProduto.mockResolvedValue(produtoCriado); });
  const novoSanitario = async () => {
    render(<FormProduto produto={null} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Nome do produto"), { target: { value: "Produto sanitário" } });
    await alterarControle(screen.getByLabelText("Categoria"), { target: { value: uid(11) } });
    await selecionarUso("Sanitário");
  };
  it("exige escolher separadamente leite e carne sem presumir zero", async () => {
    await novoSanitario();
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    expect(await screen.findByText("Escolha a carência de leite.")).toBeTruthy();
    expect(screen.getByText("Escolha a carência de carne.")).toBeTruthy();
    expect(mocks.criarProduto).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Sem carência de leite (0 horas)"));
    fireEvent.click(screen.getByRole("radio", { name: "Sem carência de leite (0 horas)" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    expect(mocks.criarProduto).not.toHaveBeenCalled();
  });
  it("exige prazo positivo só para com carência e envia zero explícito", async () => {
    await novoSanitario();
    fireEvent.click(screen.getByRole("radio", { name: "Sem carência de leite (0 horas)" }));
    fireEvent.click(screen.getByRole("radio", { name: "Com carência de carne" }));
    expect(screen.queryByLabelText("Prazo de leite (horas)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    expect(await screen.findByText("Informe um prazo de carne em horas inteiras, maior que zero.")).toBeTruthy();
    expect(mocks.criarProduto).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Prazo de carne (horas)"), { target: { value: "48" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    await waitFor(() => expect(mocks.criarProduto).toHaveBeenCalledWith(expect.objectContaining({ perfilSanitario: expect.objectContaining({ carenciaLeiteHoras: 0, carenciaCarneHoras: 48 }) })));
  });
  it.each(["0", "-1", "1.5"])("recusa prazo positivo inválido %s", async (valor) => {
    await novoSanitario();
    fireEvent.click(screen.getByRole("radio", { name: "Com carência de leite" }));
    fireEvent.click(screen.getByRole("radio", { name: "Sem carência de carne (0 horas)" }));
    fireEvent.change(screen.getByLabelText("Prazo de leite (horas)"), { target: { value: valor } });
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    expect(await screen.findByText("Informe um prazo de leite em horas inteiras, maior que zero.")).toBeTruthy();
    expect(mocks.criarProduto).not.toHaveBeenCalled();
  });
  it("mantém não informado do legado ao editar outro campo", async () => {
    const produto = { ...produtoCriado, unidade: "ML" as const, usoSanitario: true, perfilSanitario: { carenciaLeiteHoras: null, carenciaCarneHoras: 0, viaPadrao: null, referenciaTecnica: null } };
    mocks.editarProduto.mockResolvedValue(produto);
    render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    expect(screen.getByRole("radio", { name: "Não informado para leite (legado)", checked: true })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Não informado para carne (legado)" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produto.id, expect.objectContaining({ perfilSanitario: expect.objectContaining({ carenciaLeiteHoras: null, carenciaCarneHoras: 0 }) })));
  });
});

it('edita o cadastro comercial preservando o código de referência', async () => {
  vi.clearAllMocks();
  const produto = { ...produtoCriado, unidade: 'KG' as const, codigoReferencia: 'ORIG-10' };
  mocks.editarProduto.mockResolvedValue(produto);
  render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Apresentação'), { target: { value: 'Saco 25 kg' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar produto' }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalled());
  const dados = mocks.editarProduto.mock.calls[0][1];
  expect(dados).toMatchObject({ codigoReferencia: 'ORIG-10', apresentacao: 'Saco 25 kg' });
  expect(dados).not.toHaveProperty('composicao'); expect(dados).not.toHaveProperty('chaveReenvio');
});

it('no modo somente leitura não oferece salvar nem cadastro de catálogo', () => {
  render(<FormProduto produto={{ ...produtoCriado, unidade: 'KG' as const }} categorias={categorias} centros={[]} parceiros={[]} somenteLeitura onSalvo={vi.fn()} onFechar={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Salvar produto' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Cadastrar (fabricante|classificação técnica)/ })).toBeNull();
});

it("mostra a apresentação estruturada do produto manual e a preserva ao salvar outra informação", async () => {
  vi.clearAllMocks();
  const produto = { ...produtoCriado, unidade: "ML" as const, apresentacao: null, embalagemPropria: { conteudo: "1500", unidadeConteudo: "ML" as const, rotulo: "Frasco" } };
  mocks.editarProduto.mockResolvedValue(produto);
  render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  expect((screen.getByLabelText("Apresentação") as HTMLInputElement).value).toBe("Frasco de 1500 mL");
  fireEvent.change(screen.getByLabelText("Nome do produto", { exact: false }), { target: { value: "Produto renomeado" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledOnce());
  expect(mocks.editarProduto.mock.calls[0][1]).not.toHaveProperty("apresentacao");
  expect(mocks.editarProduto.mock.calls[0][1]).not.toHaveProperty("conteudoEmbalagem");
});

it("identifica o tipo de aplicação em consulta sem abrir o seletor", async () => {
  const produto = { ...produtoCriado, unidade: "ML" as const, usoSanitario: true, perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 0, tipoAplicacaoId: uid(77), viaPadrao: null, referenciaTecnica: null } };
  render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} somenteLeitura onSalvo={vi.fn()} onFechar={vi.fn()} />);
  expect(screen.getByText("Tipo de aplicação padrão")).toBeTruthy();
  expect(await screen.findByText("Hormônio")).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: "Tipo de aplicação padrão" })).toBeNull();
});

describe("produto adotado do catálogo", () => {
  const adotado = {
    ...produtoCriado, unidade: "G" as const, produtoCatalogoId: uid(500), nomeAlterado: true,
    nome: "Biomox da fazenda", apresentacao: "sachê 100 g", fabricanteId: null, classificacaoTecnicaId: null,
    origemCampos: { nome: "fazenda", apresentacao: "catalogo", fabricante: "catalogo", classificacaoTecnica: "catalogo" } as const,
    catalogo: { id: uid(500), nomeCompleto: "Biomox 20% PS (sachê 100 g)", ativo: true },
    principiosAtivos: [{ id: uid(600), nome: "Amoxicilina", ordem: 1 }, { id: uid(601), nome: "Colistina", ordem: 2 }],
  };
  beforeEach(() => { vi.clearAllMocks(); });
  const montar = (extra: Partial<Parameters<typeof FormProduto>[0]> = {}) => render(<FormProduto produto={adotado} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} {...extra} />);

  it("mostra o campo alterado e apresenta os princípios ativos sem edição", () => {
    montar();
    const origens = Array.from(document.querySelectorAll("[data-origem]")).map((e) => [e.getAttribute("data-origem"), e.textContent]);
    expect(origens).toEqual([["fazenda", "Alterado pela fazendaRestaurar"]]);
    expect(screen.queryByText("Do catálogo")).toBeNull();
    const secao = screen.getByRole("region", { name: "Princípios ativos" });
    expect(secao.textContent).toContain("Amoxicilina");
    expect(secao.textContent).toContain("Colistina");
    expect(secao.querySelector("input")).toBeNull();
    expect(within(secao).getAllByRole("button").map(botao => botao.getAttribute("aria-label"))).toEqual(["Ajuda: princípios ativos"]);
  });

  it("produto manual não mostra marcas nem princípios ativos", () => {
    render(<FormProduto produto={{ ...produtoCriado, unidade: "KG" as const }} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
    expect(document.querySelector("[data-origem]")).toBeNull();
    expect(screen.queryByText("Princípios ativos")).toBeNull();
    expect(screen.queryByRole("button", { name: /Restaurar/ })).toBeNull();
  });

  it("Restaurar nome envia restaurarNome, traz o nome do catálogo e avisa a ficha sem fechar o painel", async () => {
    const restaurado = { ...adotado, nome: "Biomox 20% PS (sachê 100 g)", nomeAlterado: false, origemCampos: { ...adotado.origemCampos, nome: "catalogo" as const } };
    mocks.editarProduto.mockResolvedValue(restaurado);
    const onRestaurado = vi.fn(); const onFechar = vi.fn();
    montar({ onRestaurado, onFechar });
    fireEvent.click(screen.getByRole("button", { name: "Restaurar nome do catálogo" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(adotado.id, { restaurarNome: true }));
    await waitFor(() => expect((screen.getByLabelText("Nome do produto", { exact: false }) as HTMLInputElement).value).toBe("Biomox 20% PS (sachê 100 g)"));
    expect(screen.queryByRole("button", { name: /Restaurar/ })).toBeNull();
    expect(onRestaurado).toHaveBeenCalledWith(restaurado);
    expect(onFechar).not.toHaveBeenCalled();
  });

  it("Restaurar apresentação alterada explicita a restauração e mostra um eventual erro", async () => {
    const alterada = { ...adotado, origemCampos: { ...adotado.origemCampos, apresentacao: "fazenda" as const } };
    mocks.editarProduto.mockRejectedValueOnce(new Error("Já existe um produto chamado “Biomox 20% PS (sachê 100 g)”."));
    montar({ produto: alterada });
    fireEvent.click(screen.getAllByRole("button", { name: /Restaurar/ })[1]);
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(adotado.id, { restaurarApresentacao: true }));
    expect((await screen.findAllByRole("alert")).some((a) => a.textContent?.includes("Já existe um produto chamado"))).toBe(true);
    expect(screen.getAllByRole("button", { name: /Restaurar/ })).toHaveLength(2);
  });
  it("preserva a apresentação local estruturada sem texto e permite restaurar a apresentação do catálogo", async () => {
    const local = { ...adotado, embalagemPropria: { conteudo: "500", unidadeConteudo: "G" as const, rotulo: "Sachê" } };
    const campo = () => screen.getByLabelText("Apresentação") as HTMLInputElement;
    mocks.editarProduto.mockResolvedValueOnce(local).mockResolvedValueOnce(adotado);
    montar({ produto: local });
    expect(campo().value).toBe("Sachê de 500 g");
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledTimes(1));
    expect(mocks.editarProduto.mock.calls[0][1]).not.toHaveProperty("apresentacao");
    expect(mocks.editarProduto.mock.calls[0][1]).not.toHaveProperty("restaurarApresentacao");
    fireEvent.click(screen.getByRole("button", { name: "Restaurar apresentação do catálogo" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenLastCalledWith(adotado.id, { restaurarApresentacao: true }));
    await waitFor(() => expect(campo().value).toBe(adotado.apresentacao));
  });

  it("salvar sem mexer nos campos herdados não os envia (a herança é preservada); alterar um deles envia o valor", async () => {
    mocks.editarProduto.mockResolvedValue(adotado);
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledTimes(1));
    for (const campo of ["apresentacao", "fabricanteId", "classificacaoTecnicaId"]) expect(mocks.editarProduto.mock.calls[0][1]).not.toHaveProperty(campo);
    fireEvent.change(screen.getByLabelText("Apresentação"), { target: { value: "sachê 200 g" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
    await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledTimes(2));
    expect(mocks.editarProduto.mock.calls[1][1]).toMatchObject({ apresentacao: "sachê 200 g" });
  });

  it("no modo somente leitura mostra a origem mas não oferece Restaurar", () => {
    montar({ somenteLeitura: true });
    expect(screen.getByText("Alterado pela fazenda")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Restaurar/ })).toBeNull();
  });
});

it("referência preenche herança e mantém complementos editados até salvar", async () => {
  const referencia = { id: uid(500), nome: "Referência", nomeCompleto: "Referência (frasco)", apresentacao: "frasco", fabricante: { id: uid(501), nome: "Fabricante" }, classificacaoTecnica: null, unidadeSugerida: "ML", categoriaSugeridaId: null, usoGenetico: false, usoSanitario: false, usoNutricional: true };
  mocks.buscarPaginaProdutos.mockResolvedValue({ itens: [referencia], total: 1, pagina: 1, porPagina: 10 });
  mocks.criarProduto.mockClear().mockResolvedValue(produtoCriado);
  render(<FormProduto produto={null} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Categoria"), { target: { value: uid(11) } });
  await alterarControle(screen.getByLabelText("Unidade"), { target: { value: "KG" } });
  await alterarControle(screen.getByLabelText("Código de referência"), { target: { value: "PRÓPRIO" } });
  vi.mocked(listarMaterialGenetico).mockResolvedValue([{ id: uid(89), nome: "Sêmen de referência", ativo: true } as Awaited<ReturnType<typeof listarMaterialGenetico>>[number]]);
  await selecionarUso("Genético");
  fireEvent.click(screen.getByRole("combobox", { name: "Material genético do catálogo" }));
  fireEvent.click(await screen.findByRole("option", { name: "Sêmen de referência" }));
  fireEvent.click(screen.getByRole("button", { name: "Referência do catálogo" }));
  fireEvent.click(await screen.findByRole("radio", { name: /Referência/ }));
  expect(mocks.criarProduto).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
  expect((screen.getByLabelText("Nome do produto") as HTMLInputElement).value).toBe("Referência (frasco)");
  expect(screen.queryByText("Do catálogo")).toBeNull();
  expect(screen.getByRole("button", { name: "Remover Genético" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remover Nutricional" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
  await waitFor(() => expect(mocks.criarProduto).toHaveBeenCalledWith(expect.objectContaining({ produtoCatalogoId: uid(500), unidade: "KG", codigoReferencia: "PRÓPRIO", usoGenetico: true, materialGeneticoId: uid(89), usoNutricional: true })));
  expect(mocks.criarProduto.mock.calls[0][0]).not.toHaveProperty("fabricanteId");
});

it("configura embalagem e converte os limites para a unidade de estoque", async () => {
  mocks.editarProduto.mockClear().mockResolvedValue(produtoCriado);
  const luvas = { ...produtoCriado, nome: "Luvas", unidade: "UN" as const, controlePorCaixa: false };
  render(<FormProduto produto={luvas} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  fireEvent.click(screen.getByRole("switch", { name: "Possui embalagem?" }));
  fireEvent.change(screen.getByLabelText("Nome da embalagem"), { target: { value: "Caixa" } });
  fireEvent.change(screen.getByLabelText("Conteúdo da embalagem (un)"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("radio", { name: "Caixa" }));
  fireEvent.change(screen.getByLabelText("Estoque mínimo (Caixa)"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Aviso de reposição (Caixa)"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(luvas.id, expect.objectContaining({ controlePorCaixa: true, unidadePrincipal: "EMBALAGEM", permiteFracionamento: false, conteudoEmbalagem: "100", unidadeConteudoEmbalagem: "UN", rotuloEmbalagem: "Caixa", minimoEstoque: 300, avisoReposicao: 400 })));
});

it("salva frasco sem conteúdo como unidade de contagem", async () => {
  mocks.editarProduto.mockClear().mockResolvedValue(produtoCriado);
  render(<FormProduto produto={{ ...produtoCriado, unidade: "UN" }} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  fireEvent.click(screen.getByRole("switch", { name: "Possui embalagem?" }));
  fireEvent.change(screen.getByLabelText("Nome da embalagem"), { target: { value: "Frasco" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produtoCriado.id, expect.objectContaining({ controlePorCaixa: true, unidadeContagem: "Frasco", conteudoEmbalagem: null, permiteFracionamento: false })));
});

it("reabre unidade de contagem sem inventar conteúdo", async () => {
  mocks.editarProduto.mockClear().mockResolvedValue(produtoCriado);
  const produto = { ...produtoCriado, unidade: "UN" as const, controlePorCaixa: true, unidadeContagem: "Frasco", fatorCaixa: "1", conteudoEmbalagem: null };
  render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  expect((screen.getByLabelText("Conteúdo da embalagem (un)") as HTMLInputElement).value).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produto.id, expect.objectContaining({ unidadeContagem: "Frasco" })));
  expect(mocks.editarProduto.mock.calls[0][1]).not.toHaveProperty("conteudoEmbalagem");
});

it("preserva limites ao editar embalagem com divisão não exata", async () => {
  mocks.editarProduto.mockClear().mockResolvedValue(produtoCriado);
  const produto = { ...produtoCriado, unidade: "KG" as const, controlePorCaixa: true, unidadePrincipal: "EMBALAGEM" as const, rotuloEmbalagem: "Saco", conteudoEmbalagem: "3", minimoEstoque: "1.00", avisoReposicao: "2.00" };
  render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produto.id, expect.objectContaining({ minimoEstoque: 1, avisoReposicao: 2 })));
});

it("permite configurar aviso de reposição no produto convencional e valida a relação com o mínimo", async () => {
  mocks.editarProduto.mockClear().mockResolvedValue(produtoCriado);
  render(<FormProduto produto={produtoCriado} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  const aviso = screen.getByLabelText("Aviso de reposição (kg)");
  fireEvent.change(screen.getByLabelText("Estoque mínimo (kg)"), { target: { value: "4" } });
  fireEvent.change(aviso, { target: { value: "3.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  expect(await screen.findByText("O aviso de reposição precisa ser igual ou maior que o estoque mínimo.")).toBeTruthy();
  expect(mocks.editarProduto).not.toHaveBeenCalled();
  fireEvent.change(aviso, { target: { value: "5.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produtoCriado.id, expect.objectContaining({ controlePorCaixa: false, minimoEstoque: 4, avisoReposicao: 5.25 })));
});


it("mostra limite não divisível na unidade base e preserva o valor ao salvar", async () => {
  mocks.editarProduto.mockClear().mockResolvedValue(produtoCriado);
  const produto = { ...produtoCriado, unidade: "UN" as const, controlePorCaixa: true, unidadePrincipal: "EMBALAGEM" as const, rotuloEmbalagem: "Caixa", conteudoEmbalagem: "30", minimoEstoque: "10.00", avisoReposicao: "20.00" };
  render(<FormProduto produto={produto} categorias={categorias} centros={[]} parceiros={[]} onSalvo={vi.fn()} onFechar={vi.fn()} />);
  expect((screen.getByLabelText("Estoque mínimo (un)") as HTMLInputElement).value).toBe("10.00");
  expect((screen.getByLabelText("Aviso de reposição (un)") as HTMLInputElement).value).toBe("20.00");
  fireEvent.click(screen.getByRole("button", { name: "Salvar produto" }));
  await waitFor(() => expect(mocks.editarProduto).toHaveBeenCalledWith(produto.id, expect.objectContaining({ minimoEstoque: 10, avisoReposicao: 20 })));
});


it("isola o envio do formulário filho ao criar produto, inclusive com dados inválidos", async () => {
  const submeterPai = vi.fn((evento: { preventDefault: () => void }) => evento.preventDefault());
  const salvo = vi.fn();
  render(<form onSubmit={submeterPai}>
    <FormProduto produto={null} parceiros={fornecedores} categorias={categorias} centros={centros}
      onSalvo={salvo} onFechar={vi.fn()} />
  </form>);
  fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
  expect(await screen.findByText("Informe um nome com pelo menos 2 caracteres")).toBeTruthy();
  expect(salvo).not.toHaveBeenCalled();
  expect(submeterPai).not.toHaveBeenCalled();
});
