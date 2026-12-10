import { executarComGuardaNavegacao } from "../../../navegacaoGuardada";
import { consultarBezerreiro } from "../bezerreiro/api";
// @vitest-environment jsdom
import { alterarControle } from "../../../lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NovoAnimal } from "./NovoAnimal";
import { cadastrarAnimal, listarAnimais, listarCategorias, listarGenitores, obterCatalogos, preverComposicaoAnimal } from "../api";
import type { AnimalResumo, Catalogos } from "../types";
import { navegarPara } from "../../../router";
import { getPropriedadeAtiva } from "../../../propriedadeScope";

vi.mock("../bezerreiro/api",()=>({consultarBezerreiro:vi.fn()}));

const toastMocks = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("../../../components/Toast", () => ({ useToast: () => toastMocks }));

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  obterCatalogos: vi.fn(),
  listarCategorias: vi.fn(),
  listarAnimais: vi.fn(),
  cadastrarAnimal: vi.fn(),
  listarGenitores: vi.fn(),
  preverComposicaoAnimal: vi.fn(),
}));
vi.mock("../../../router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../router")>()),
  navegarPara: vi.fn(),
}));
vi.mock("../../../propriedadeScope", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../propriedadeScope")>()),
  getPropriedadeAtiva: vi.fn(),
}));

const catalogos: Catalogos = {
  racas: [{ id: "raca-1", nome: "Nelore", sigla: "NE", base: true }],
  motivosBaixa: [],
  propriedades: [{ id: 1, nome: "Sede", apelido: "Apelido antigo" }],
  lotes: [{ id: "lote-1", nome: "Lote A", propriedadeId: 1 }],
};

const catalogoComDoisSitios: Catalogos = {
  ...catalogos,
  propriedades: [...catalogos.propriedades, { id: 2, nome: "Sítio Sul", apelido: null }],
};

const painelAnimaisVazio = { totalAtivos: 0, porCategoria: [], porSitio: [], femeasAtivas: 0, receptorasAtivas: 0 };

function criaDoSitio(id: string, brinco: string, sexo: AnimalResumo["sexo"], dataNascimento: string): AnimalResumo {
  return {
    id, brinco, sexo, dataNascimento, nome: null, dataEntrada: dataNascimento, origem: "COMPRADO",
    categoria: null, categoriaOrigem: "SEM_CATEGORIA", categoriaCalculada: null, idadeMeses: 24, idadeNaBaixa: false,
    propriedade: { id: 1, nome: "Sede" }, lote: null, aptidao: "LEITE", papelReprodutivo: null,
    composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO", gmdRecente: null, noLocalDesde: dataNascimento, baixa: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(consultarBezerreiro).mockResolvedValue({perfis:[]});
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(obterCatalogos).mockResolvedValue(catalogos);
  vi.mocked(getPropriedadeAtiva).mockReturnValue(null);
  vi.mocked(listarCategorias).mockResolvedValue({ itens: [], semCategoria: 0 });
  vi.mocked(listarGenitores).mockResolvedValue([]);
  vi.mocked(listarAnimais).mockResolvedValue({ itens: [], total: 0, painel: painelAnimaisVazio });
  vi.mocked(preverComposicaoAnimal).mockResolvedValue(null);
});
afterEach(cleanup);

async function montar() {
  render(<NovoAnimal onVoltar={vi.fn()} />);
  await screen.findByRole("heading", { name: "Novo animal" });
  await screen.findByLabelText("Sítio");
  expect(screen.getByRole("option", { hidden: true,  name: "Sede" })).toBeTruthy();
  expect(screen.queryByRole("option", { hidden: true,  name: "Apelido antigo" })).toBeNull();
}

describe("NovoAnimal", () => {
  it.each([
    { contexto: "sítio ativo na barra lateral", catalogo: catalogoComDoisSitios, ativo: 2, nome: "Sítio Sul" },
    { contexto: "fazenda com um único sítio", catalogo: catalogos, ativo: null, nome: "Sede" },
  ])("inicia com $contexto e permite detalhar sem selecionar o sítio novamente", async ({ catalogo, ativo, nome }) => {
    vi.mocked(obterCatalogos).mockResolvedValue(catalogo);
    vi.mocked(getPropriedadeAtiva).mockReturnValue(ativo);
    await montar();
    expect(screen.getByLabelText("Sítio").textContent).toBe(nome);
    expect(screen.queryByRole("button", { name: "Escolher sítio" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Partos antes da entrada"), { target: { value: "1" } });
    await detalharParto("Vincular cria existente");
    await waitFor(() => expect(listarAnimais).toHaveBeenCalledWith(expect.anything(), ativo ?? 1, expect.anything()));
  });

  it("em Consolidado, leva ao campo Sítio e usa a escolha apenas no cadastro", async () => {
    vi.mocked(obterCatalogos).mockResolvedValue(catalogoComDoisSitios);
    await montar();
    const sitio = screen.getByLabelText("Sítio");
    expect(sitio.textContent).toBe("Selecione");
    fireEvent.change(screen.getByLabelText("Partos antes da entrada"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Escolher sítio" }));
    await waitFor(() => expect(document.activeElement).toBe(sitio));
    await alterarControle(sitio, { target: { value: "2" } });
    await detalharParto("Vincular cria existente");
    await waitFor(() => expect(listarAnimais).toHaveBeenCalledWith(expect.anything(), 2, expect.anything()));
    expect(getPropriedadeAtiva()).toBeNull();
  });

  it("preserva composição desconhecida ao cancelar seleção", async () => {
    await montar();
    expect(screen.getByText("64/64 sem informação")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Pai.*Selecionar pai/ }));
    const seletor = screen.getByRole("dialog", { name: "Selecionar pai" });
    fireEvent.click(within(seletor).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("64/64 sem informação")).toBeTruthy();
  });

  it("não apresenta um resumo válido quando há linha incompleta", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Editar composição" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar raça" }));
    expect(screen.getByText(/Complete ou corrija as linhas/)).toBeTruthy();
    expect(screen.queryByText("64/64 sem informação")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    expect(screen.getByText("Selecione a raça em todas as linhas de composição")).toBeTruthy();
  });

  it("bloqueia fechamento e envio repetido enquanto salva", async () => {
    let resolver!: (valor: never) => void;
    vi.mocked(cadastrarAnimal).mockReturnValue(new Promise(resolve => { resolver = resolve; }));
    const voltar = vi.fn();
    history.replaceState({ cadastroAnimalOrigem: "/pecuaria/rebanho/animais" }, "", "/pecuaria/rebanho/animais/novo?retorno=%2Fpecuaria%2Frebanho%2Fanimais");
    render(<NovoAnimal onVoltar={voltar} />);
    await screen.findByLabelText("Sítio");
    fireEvent.change(screen.getByLabelText("Brinco"), { target: { value: "R1" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledTimes(1));
    fireEvent.submit(document.getElementById("form-novo-animal")!);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const ouvinte = vi.fn();
    window.addEventListener("popstate", ouvinte);
    history.replaceState(null, "", "/financeiro/operacoes");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(ouvinte).not.toHaveBeenCalled();
    expect(history.state).toBeNull();
    expect(location.pathname).toBe("/pecuaria/rebanho/animais/novo");
    window.removeEventListener("popstate", ouvinte);
    expect(cadastrarAnimal).toHaveBeenCalledTimes(1);
    const acaoShell = vi.fn();
    await executarComGuardaNavegacao(acaoShell);
    expect(acaoShell).not.toHaveBeenCalled();
    expect(voltar).not.toHaveBeenCalled();
    resolver({ id: "animal-1", avisos: [] } as never);
  });

  it("valida ECC e envia escore decimal independente do peso", async () => {
    vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "ecc-1", avisos: [] } as never);
    await montar();
    fireEvent.change(screen.getByLabelText("Brinco"), { target: { value: "ECC1" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    const ecc = screen.getByLabelText("Escore de condição corporal (ECC) opcional");
    fireEvent.change(ecc, { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    expect(screen.getByText("Informe um ECC entre 1 e 5")).toBeTruthy();
    expect(cadastrarAnimal).not.toHaveBeenCalled();
    fireEvent.change(ecc, { target: { value: "3,25" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledWith(expect.objectContaining({ eccEntrada: 3.25, pesoEntradaKg: null })));
  });

  it("cadastra finalidade Reprodução sem alterar papel nem sexo", async () => {
    vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "repro-1", avisos: [] } as never);
    await montar();
    fireEvent.change(screen.getByLabelText("Brinco"), { target: { value: "R1" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    await alterarControle(screen.getByLabelText("Papel reprodutivo"), { target: { value: "DOADORA" } });
    await alterarControle(screen.getByLabelText("Finalidade"), { target: { value: "REPRODUCAO" } });
    expect(screen.getByLabelText("Finalidade").textContent).toContain("Reprodução");
    expect(screen.getByLabelText("Papel reprodutivo").textContent).toContain("Doadora");
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledWith(expect.objectContaining({ aptidao: "REPRODUCAO", papelReprodutivo: "DOADORA", sexo: "F" })));
  });

  it("permite repetir prévia de filiação sem perder parcela manual", async () => {
    vi.mocked(listarGenitores).mockImplementation(filtros => Promise.resolve(filtros?.sexo === "M" ? [{ id: "pai-1", sexo: "M", nome: "Touro", codigo: null, fornecedor: null, fornecedorId: null, observacao: null, ativo: true, composicao: [], composicaoRotulo: "", filhos: 0 }] : []));
    vi.mocked(preverComposicaoAnimal).mockRejectedValueOnce(new Error("rede indisponível")).mockResolvedValueOnce({ itens: [{ racaId: "raca-1", sigla: "NE", fracao64: 32 }], rotulo: "1/2 NE" });
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Editar composição" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar raça" }));
    await alterarControle(screen.getByLabelText("Raça"), { target: { value: "raca-1" } });
    fireEvent.change(screen.getByLabelText("Fração (/64)"), { target: { value: "16" } });
    fireEvent.click(screen.getByRole("button", { name: /Pai.*Selecionar pai/ }));
    const seletor = screen.getByRole("dialog", { name: "Selecionar pai" });
    fireEvent.click(within(seletor).getByRole("button", { name: "Genitores externos" }));
    fireEvent.click(await within(seletor).findByRole("radio", { name: /Touro/ }));
    fireEvent.click(within(seletor).getByRole("button", { name: "Usar como pai" }));
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("16/64 informados")).toBeTruthy();
    expect((screen.getByLabelText("Fração (/64)") as HTMLInputElement).value).toBe("16");
  });

  it("conserva parcela manual ao confirmar genitor e exige revisão se exceder", async () => {
    vi.mocked(listarGenitores).mockImplementation(filtros => Promise.resolve(filtros?.sexo === "M" ? [{ id: "pai-1", sexo: "M", nome: "Touro", codigo: null, fornecedor: null, fornecedorId: null, observacao: null, ativo: true, composicao: [], composicaoRotulo: "", filhos: 0 }] : []));
    vi.mocked(preverComposicaoAnimal).mockResolvedValue({ itens: [{ racaId: "raca-1", sigla: "NE", fracao64: 32 }], rotulo: "1/2 NE" });
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Editar composição" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar raça" }));
    await alterarControle(screen.getByLabelText("Raça"), { target: { value: "raca-1" } });
    fireEvent.change(screen.getByLabelText("Fração (/64)"), { target: { value: "48" } });
    fireEvent.click(screen.getByRole("button", { name: /Pai.*Selecionar pai/ }));
    const seletor = screen.getByRole("dialog", { name: "Selecionar pai" });
    fireEvent.click(within(seletor).getByRole("button", { name: "Genitores externos" }));
    fireEvent.click(await within(seletor).findByRole("radio", { name: /Touro/ }));
    fireEvent.click(within(seletor).getByRole("button", { name: "Usar como pai" }));
    expect(await screen.findByText(/Complete ou corrija as linhas/)).toBeTruthy();
    expect((screen.getByLabelText("Fração (/64)") as HTMLInputElement).value).toBe("48");
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    expect(screen.getByText(/parcela informada não pode passar de 32\/64/)).toBeTruthy();
  });

  it("ao selecionar um pai, fixa a metade herdada e limita a parte informável", async () => {
    vi.mocked(listarGenitores).mockImplementation((filtros) => Promise.resolve(filtros?.sexo === "M" ? [{ id: "pai-1", sexo: "M", nome: "Touro", codigo: null, fornecedor: null, fornecedorId: null, observacao: null, ativo: true, composicao: [], composicaoRotulo: "", filhos: 0 }] : []));
    vi.mocked(preverComposicaoAnimal).mockResolvedValue({ itens: [{ racaId: "raca-1", sigla: "NE", fracao64: 32 }], rotulo: "1/2 NE" });
    vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "filho-1", avisos: [] } as never);
    await montar();
    await alterarControle(screen.getByLabelText("Brinco"), { target: { value: "filho-1" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /Pai.*Selecionar pai/ }));
    const seletor = screen.getByRole("dialog", { name: "Selecionar pai" });
    fireEvent.click(within(seletor).getByRole("button", { name: "Genitores externos" }));
    fireEvent.click(await within(seletor).findByRole("radio", { name: /Touro/ }));
    fireEvent.click(within(seletor).getByRole("button", { name: "Usar como pai" }));
    expect(await screen.findByText(/32\/64 calculados pela filiação · 1\/2 NE/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledWith(expect.objectContaining({ composicao: [{ racaId: "raca-1", fracao64: 32 }] })));
  });
  it("mostra erros de validação ao submeter sem brinco, nascimento ou sítio", async () => {
    vi.mocked(obterCatalogos).mockResolvedValue(catalogoComDoisSitios);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    expect(await screen.findByText("Informe o brinco")).toBeTruthy();
    expect(screen.getByText("Selecione o sítio")).toBeTruthy();
    expect(cadastrarAnimal).not.toHaveBeenCalled();
  });

  it("mantém origem comprada sem faixa nem atalho de parto", async () => {
    await montar();
    expect(screen.queryByText("Animal comprado")).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar nascimento pelo parto" })).toBeNull();
    expect(screen.queryByLabelText("Origem")).toBeNull();
  });

  it("trocar o sexo para macho esconde e zera papel reprodutivo e partos (R1)", async () => {
    vi.mocked(cadastrarAnimal).mockResolvedValue({
      id: "animal-2", brinco: "boi-1", nome: null, sexo: "M", categoria: null, categoriaOrigem: "SEM_CATEGORIA", categoriaCalculada: null, idadeMeses: 0, idadeNaBaixa: false,
      dataNascimento: "2026-01-01", dataEntrada: "2026-01-01", origem: "NASCIDO", propriedade: { id: 1, nome: "Sede" },
      lote: null, aptidao: "CORTE", papelReprodutivo: "NENHUM", composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO",
      gmdRecente: null, noLocalDesde: null,
      brincoEletronico: null, sisbov: null, nascimentoEstimado: false, partosAntesDaEntrada: 0, observacao: null,
      composicao: [], historicoLocalizacoes: [], historicoDestinos: [], historicoPesagens: [], historicoCategoriasManuais: [],
      baixa: null,
      peso: { ultimo: null, gmdRecente: null, gmdDesdeEntrada: null, gmdPeriodo: { dias: null, valor: null, pesagens: 0 } },
      historicoBaixas: [],
      filiacao: { mae: null, pai: null },
      filhosCount: 0,
      avisos: [],
    });
    await montar();
    // fêmea: papel e partos aparecem; troca o papel antes de trocar de sexo
    expect(screen.getByLabelText("Papel reprodutivo")).toBeTruthy();
    await alterarControle(screen.getByLabelText("Papel reprodutivo"), { target: { value: "RECEPTORA" } });
    await alterarControle(screen.getByLabelText("Partos antes da entrada"), { target: { value: "2" } });

    await alterarControle(screen.getByLabelText("Sexo"), { target: { value: "M" } });
    expect(screen.queryByLabelText("Papel reprodutivo")).toBeNull();
    expect(screen.queryByLabelText("Partos antes da entrada")).toBeNull();

    await alterarControle(screen.getByLabelText("Brinco"), { target: { value: "boi-1" } });
    await alterarControle(screen.getByLabelText("Data de nascimento"), { target: { value: "2026-01-01" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledWith(expect.objectContaining({
      sexo: "M", papelReprodutivo: "NENHUM", partosAntesDaEntrada: 0,
    })));
  });

  it("filtra o lote pelo sítio selecionado e envia o cadastro completo", async () => {
    vi.mocked(cadastrarAnimal).mockResolvedValue({
      id: "animal-1", brinco: "1234", nome: null, sexo: "F", categoria: { id: "cat-crescimento", nome: "Em crescimento" }, categoriaOrigem: "AUTOMATICA", categoriaCalculada: { id: "cat-crescimento", nome: "Em crescimento" }, idadeMeses: 0, idadeNaBaixa: false,
      dataNascimento: "2026-01-01", dataEntrada: "2026-01-01", origem: "NASCIDO", propriedade: { id: 1, nome: "Sede" },
      lote: null, aptidao: "LEITE", papelReprodutivo: "NENHUM", composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO",
      gmdRecente: null, noLocalDesde: null,
      brincoEletronico: null, sisbov: null, nascimentoEstimado: false, partosAntesDaEntrada: 0, observacao: null,
      composicao: [], historicoLocalizacoes: [], historicoDestinos: [], historicoPesagens: [], historicoCategoriasManuais: [],
      baixa: null,
      peso: { ultimo: null, gmdRecente: null, gmdDesdeEntrada: null, gmdPeriodo: { dias: null, valor: null, pesagens: 0 } },
      historicoBaixas: [],
      filiacao: { mae: null, pai: null },
      filhosCount: 0,
      avisos: [],
    });
    await montar();
    await alterarControle(screen.getByLabelText("Brinco"), { target: { value: "1234" } });
    await alterarControle(screen.getByLabelText("Data de nascimento"), { target: { value: "2026-01-01" } });
    await alterarControle(screen.getByLabelText("Data de entrada"), { target: { value: "2026-02-01" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    expect(screen.getByRole("option", { hidden: true, name: "Lote A" })).toBeTruthy();
    await alterarControle(screen.getByLabelText("Lote"), { target: { value: "lote-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledWith(expect.objectContaining({
      brinco: "1234", dataNascimento: "2026-01-01", dataEntrada: "2026-02-01", origem: "COMPRADO", propriedadeId: 1, loteId: "lote-1", aptidao: "LEITE",
    })));
    expect(navegarPara).toHaveBeenCalledWith("/pecuaria/rebanho/animais/animal-1?retorno=%2Fpecuaria%2Frebanho%2Fanimais");
  });

  it("mostra o aviso de filiação devolvido ao salvar sem bloquear o cadastro", async () => {
    vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "animal-aviso", avisos: [{ campo: "maeId", mensagem: "A mãe teria menos de 15 meses de idade no parto" }] } as never);
    await montar();
    await alterarControle(screen.getByLabelText("Brinco"), { target: { value: "B2" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(toastMocks.warn).toHaveBeenCalledWith("Animal salvo com aviso", "A mãe teria menos de 15 meses de idade no parto"));
    expect(navegarPara).toHaveBeenCalledWith("/pecuaria/rebanho/animais/animal-aviso?retorno=%2Fpecuaria%2Frebanho%2Fanimais");
  });
});

 describe("sugestão de Bezerreiro no cadastro", () => {
  const perfil={id:"p",ativo:true,loteId:"lote-1",lote:{id:"lote-1",nome:"Lote A"}};
  const categoria={id:"cat-bezerra",nome:"Bezerra",sexo:"F" as const,automatica:true,ativo:true,ordem:1,idadeMinMeses:null,idadeMaxMeses:12,partos:"SEM" as const,ideagriId:null,padrao:false,regra:"menos de 12 meses",animaisAtivos:0,manuaisAbertas:0};
  it("sugere somente para categoria Bezerra e preserva Sem lote após escolha", async()=>{
   vi.mocked(listarCategorias).mockResolvedValue({itens:[categoria],semCategoria:0});vi.mocked(consultarBezerreiro).mockResolvedValue({perfis:[perfil]});await montar();
   await alterarControle(screen.getByLabelText("Sítio"),{target:{value:"1"}});
   await waitFor(()=>expect(consultarBezerreiro).toHaveBeenCalled()); await waitFor(()=>expect(screen.getByLabelText("Lote").textContent).toContain("Lote A"));
   await alterarControle(screen.getByLabelText("Lote"),{target:{value:"__sem_lote__"}});
   fireEvent.change(screen.getByLabelText("Nome"),{target:{value:"Luz"}});expect(screen.getByLabelText("Lote").textContent).toContain("Sem lote");
  });
  it("não sugere para categoria adulta apesar de perfil único",async()=>{
   vi.mocked(listarCategorias).mockResolvedValue({itens:[{...categoria,nome:"Vaca",idadeMaxMeses:null}],semCategoria:0});vi.mocked(consultarBezerreiro).mockResolvedValue({perfis:[perfil]});await montar();await alterarControle(screen.getByLabelText("Sítio"),{target:{value:"1"}});
   await waitFor(()=>expect(consultarBezerreiro).toHaveBeenCalled());expect(screen.getByLabelText("Lote").textContent).toContain("Sem lote");
  });
 });

describe("payload do cadastro compartilhado", () => {
  it("segue enviando exatamente o corpo do cadastro avulso (origem comprado, sítio escolhido, sem nulos a menos)", async () => {
    vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "novo-1", avisos: [] } as never);
    await montar();
    fireEvent.change(screen.getByLabelText("Brinco"), { target: { value: " 4321 " } });
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Estrela" } });
    await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
    await alterarControle(screen.getByLabelText("Finalidade"), { target: { value: "CORTE" } });
    fireEvent.change(screen.getByLabelText("Peso de entrada (kg)"), { target: { value: "180.5" } });
    fireEvent.change(screen.getByLabelText("Observação"), { target: { value: " lote de leilão " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
    await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledOnce());
    const corpo = vi.mocked(cadastrarAnimal).mock.calls[0][0];
    expect(corpo).toEqual({
      brinco: "4321", nome: "Estrela", brincoEletronico: null, sisbov: null, sexo: "F",
      dataNascimento: corpo.dataNascimento, nascimentoEstimado: false, origem: "COMPRADO", dataEntrada: corpo.dataEntrada, partosAntesDaEntrada: 0,
      observacao: "lote de leilão", propriedadeId: 1, loteId: null, aptidao: "CORTE", papelReprodutivo: "NENHUM", composicao: [], pesoEntradaKg: 180.5,
      maeId: null, maeExternaId: null, paiId: null, paiExternoId: null,
    });
    expect(corpo.dataEntrada).toBe(corpo.dataNascimento);
  });

  it("mantém os ids históricos dos campos da página", async () => {
    await montar();
    for (const id of ["novo-animal-brinco", "novo-animal-nome", "novo-animal-sexo", "novo-animal-data-nascimento", "novo-animal-data-entrada", "novo-animal-propriedade", "novo-animal-lote", "novo-animal-aptidao", "novo-animal-peso", "novo-animal-observacao", "campo-genitor-mae", "campo-genitor-pai"]) {
      expect(document.getElementById(id), id).toBeTruthy();
    }
  });
});

async function detalharParto(escolha: string) {
  fireEvent.click(screen.getByRole("button", { name: "Detalhar parto" }));
  const modal = screen.getByRole("dialog", { name: "Detalhar parto" });
  expect(within(modal).getByRole("button", { name: "Continuar" })).toHaveProperty("disabled", true);
  fireEvent.click(within(modal).getByRole("radio", { name: escolha }));
  fireEvent.click(within(modal).getByRole("button", { name: "Continuar" }));
}

it("vincula gêmeos ao mesmo parto e só grava o histórico com o cadastro", async () => {
  const guarda = vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "matriz" } as Awaited<ReturnType<typeof cadastrarAnimal>>);
  vi.mocked(listarAnimais).mockResolvedValue({ total: 3, painel: painelAnimaisVazio, itens: [
    criaDoSitio("cria-1", "FM-01", "F", "2023-11-23"),
    criaDoSitio("cria-2", "FM-02", "M", "2023-11-23"),
    criaDoSitio("cria-3", "FM-03", "M", "2024-11-23"),
  ] });
  await montar();
  await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Brinco"), { target: { value: "FM-21" } });
  fireEvent.change(screen.getByLabelText("Data de nascimento"), { target: { value: "01/01/2020" } });
  fireEvent.blur(screen.getByLabelText("Data de nascimento"));
  fireEvent.change(screen.getByLabelText("Partos antes da entrada"), { target: { value: "2" } });

  await detalharParto("Vincular cria existente");
  const modal = screen.getByRole("dialog", { name: "Vincular cria existente" });
  const selecionar = within(modal).getByRole("button", { name: "Vincular cria" });
  expect(selecionar).toHaveProperty("disabled", true);
  expect(within(modal).queryByText("Cria não cadastrada")).toBeNull();
  fireEvent.click(await within(modal).findByRole("radio", { name: /FM-01/ }));
  fireEvent.click(within(modal).getByRole("switch", { name: /mãe genética/ }));
  fireEvent.click(within(modal).getByRole("button", { name: "Adicionar outra cria do mesmo parto" }));
  expect(await within(modal).findByRole("radio", { name: /FM-03/ })).toHaveProperty("disabled", true);
  fireEvent.click(within(modal).getByRole("radio", { name: /FM-02/ }));
  fireEvent.click(within(modal).getByRole("button", { name: "Vincular crias" }));

  expect(await screen.findByText("1 de 2 anteriores identificados")).toBeTruthy();
  expect(screen.getByRole("article", { name: /FM-01 e FM-02/ })).toBeTruthy();
  expect(listarAnimais).toHaveBeenCalledWith(expect.objectContaining({ situacao: "TODOS" }), 1, expect.anything());
  expect(guarda).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Rever vínculo" }));
  const rever = screen.getByRole("dialog", { name: "Rever parto anterior" });
  expect(within(rever).getAllByRole("switch", { name: /mãe genética/ })[0]).toHaveProperty("checked", true);
  fireEvent.click(within(rever).getByRole("button", { name: "Cancelar" }));

  fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
  await waitFor(() => expect(guarda).toHaveBeenCalledWith(expect.objectContaining({
    partosAntesDaEntrada: 2,
    partosDeclarados: [expect.objectContaining({
      crias: [{ animalId: "cria-1", maeGeneticaDeclarada: true }, { animalId: "cria-2" }],
      referencia: null, saldoAnterior: "INCLUIDO",
    })],
  })));
});

it("guarda o parto acompanhado no rascunho até a confirmação da matriz", async () => {
  vi.mocked(cadastrarAnimal).mockResolvedValue({ id: "matriz", avisos: [] } as never);
  await montar();
  await alterarControle(screen.getByLabelText("Sítio"), { target: { value: "1" } });
  await detalharParto("Registrar parto detalhado");
  const dialogo = await screen.findByRole("dialog", { name: "Registrar parto" });
  expect(within(dialogo).getByText("Matriz em cadastro")).toBeTruthy();
  await waitFor(() => expect(within(dialogo).queryByText("Carregando lotes do sítio…")).toBeNull());
  fireEvent.submit(dialogo.querySelector("form")!);
  expect(await screen.findByRole("button", { name: "Remover parto acompanhado do rascunho" })).toBeTruthy();
  expect(cadastrarAnimal).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
  expect(await screen.findByText("Informe o brinco")).toBeTruthy();
  expect(cadastrarAnimal).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Brinco"), { target: { value: "FM-22" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar animal" }));
  await waitFor(() => expect(cadastrarAnimal).toHaveBeenCalledWith(expect.objectContaining({
    brinco: "FM-22", partoNaEntrada: expect.objectContaining({ semTentativa: true, crias: [expect.objectContaining({ viva: true })] }),
  })));
  expect(cadastrarAnimal).toHaveBeenCalledTimes(1);
});
