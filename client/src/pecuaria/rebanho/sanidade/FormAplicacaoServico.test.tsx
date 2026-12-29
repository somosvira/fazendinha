import { previaImpactosTeste } from "./impactos.fixture";
// @vitest-environment jsdom
import { createPortal } from "react-dom";
import { EditorExecucaoProtocolo } from "../protocolos/EditorExecucaoProtocolo";
import { reqProtocolo, type TarefaOperacional } from "../protocolos/api";
import { alterarControle } from "../../../lib/controles.fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FormAplicacaoServico } from "./FormAplicacaoServico";
import { listarComprasDiretas, listarServicos, listarTiposAplicacao, reqSanidade, SanidadeApiError } from "./api";
import { buscarPaginaProdutos, listarCategorias, listarProdutos } from "../../../estoque/api";
import { listarPartidasNutricionais } from "../nutricao/api";
import { buscarFichaAnimal } from "../api";
import { getPropriedadeAtiva, setPropriedadeAtiva } from "../../../propriedadeScope";

vi.mock("../components/responsaveis-api", () => ({ listarResponsaveis: async () => ({ itens: [] }) }));
vi.mock("../protocolos/api",async original=>({...await original<typeof import("../protocolos/api")>(),reqProtocolo:vi.fn()}));
vi.mock("./api", async original => ({
  ...await original<typeof import("./api")>(),
  listarServicos: vi.fn().mockResolvedValue([{ id: "servico", numero: 12, descricao: "Atendimento" }]),
  listarTiposAplicacao: vi.fn().mockResolvedValue([{ id: "tipo", nome: "Tratamento personalizado", ativo: true }, { id: "inativo", nome: "Inativo", ativo: false }]),
  listarComprasDiretas: vi.fn().mockResolvedValue([]), reqSanidade: vi.fn().mockResolvedValue([]), registrarAplicacao: vi.fn(),
}));
const { ITEM_CATALOGO } = vi.hoisted(() => ({ ITEM_CATALOGO: { id: "catalogo-1", nome: "Biomox 20% PS", apresentacao: "sachê 100 g", nomeCompleto: "Biomox 20% PS (sachê 100 g)", fabricante: { id: "fab", nome: "Vetbrands" }, classificacaoTecnica: null, unidadeSugerida: "G", categoriaSugeridaId: "categoria-sanitaria", usoSanitario: true, usoNutricional: false, usoGenetico: false } }));
vi.mock("../../../estoque/api", () => ({
  listarCategorias: vi.fn().mockResolvedValue([
    { id: "cat-geral", nome: "Administrativo", ativo: true, ordem: 0, usoSanitario: false },
    { id: "cat-off", nome: "Sanidade antiga", ativo: false, ordem: 0, usoSanitario: true },
    { id: "cat-san", nome: "Sanidade", ativo: true, ordem: 5, usoSanitario: true },
  ]),
  listarProdutos: vi.fn().mockResolvedValue([{ id: "produto", nome: "Medicamento teste", unidade: "ML", usoSanitario: true, rastrearPartidas: false, perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 48 } }]),
  buscarPaginaProdutos: vi.fn(async ({ origem }) => ({ itens: origem === "meus" ? [{ id: "produto", nome: "Medicamento teste", unidade: "ML", usoSanitario: true }] : [ITEM_CATALOGO], total: 1, pagina: 1, porPagina: 10 })),
  buscarProdutosUnificado: vi.fn().mockResolvedValue({ meus: [{ id: "produto", nome: "Medicamento teste", unidade: "ML", usoSanitario: true }], catalogo: [ITEM_CATALOGO] }),
}));
vi.mock("../nutricao/api", () => ({ listarPartidasNutricionais: vi.fn().mockResolvedValue([]) }));
vi.mock("../api", () => ({ buscarFichaAnimal: vi.fn().mockResolvedValue({ sexo: "F", aptidao: "LEITE" }) }));
vi.mock("../../../components/DatePicker", () => ({ DatePicker: ({ value, onChange, popoverClassName, abrirNoCampo: _abrir, ...p }: { value: string; onChange: (v: string) => void; popoverClassName?: string; abrirNoCampo?: boolean }) => <input {...p} data-calendario={popoverClassName} type="date" value={value} onChange={(e) => onChange(e.target.value)} /> }));
afterEach(() => { cleanup(); setPropriedadeAtiva(null); });
beforeEach(() => { vi.clearAllMocks(); vi.mocked(reqSanidade).mockResolvedValue([]); });

async function escolherEstoque() {
  fireEvent.click(screen.getByRole("button", { name: /Medicamento do estoque/ }));
  fireEvent.click(await screen.findByRole("radio", { name: /Medicamento teste/ }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
}
async function escolherCatalogo() {
  fireEvent.click(screen.getByRole("button", { name: /Produto cadastrado/ }));
  fireEvent.click(screen.getByRole("tab", { name: "Catálogo" }));
  fireEvent.click(await screen.findByRole("radio", { name: /Biomox/ }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
}
async function preencher() {
  await alterarControle(screen.getByLabelText(/Tipo de aplicação/), { target: { value: "tipo" } });
  await escolherEstoque();
  await alterarControle(screen.getByLabelText(/^Quantidade aplicada$/), { target: { value: "10" } });
  await alterarControle(screen.getByLabelText(/^Data/), { target: { value: "2026-09-10" } });
  await alterarControle(screen.getByLabelText(/Hora/), { target: { value: "10:00" } });
}
function submeter() { fireEvent.submit(document.getElementById("form-aplicacao-sanitaria")!); }
function cargaAplicacao() { return JSON.parse(vi.mocked(reqSanidade).mock.calls.find(([path]) => path === "/aplicacoes/coletivas")![1]!.body as string); }

describe("aplicações na planilha de Sanidade", () => {
  const animais = [
    { id: "animal-a", brinco: "A", nome: "Aurora", propriedadeId: 1 },
    { id: "animal-b", brinco: "B", nome: "Brisa", propriedadeId: 1 },
  ];
  const linha = (brinco: string) => within(screen.getByRole("rowgroup", { name: brinco }));
  const comuns = () => within(document.querySelector<HTMLFieldSetElement>("fieldset.san-aplicacao-comum")!);
  const clicar = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const colar = (texto: string) => fireEvent.paste(linha("A").getByLabelText(/^Quantidade/), { clipboardData: { getData: () => texto } });
  async function abrir({ tipoDoPerfil = false } = {}) {
    const onSalvo = vi.fn(), onRetirar = vi.fn(), onFechar = vi.fn();
    const tela = (grupo: typeof animais) => <FormAplicacaoServico animais={grupo} animalId={grupo[0].id}
      propriedadeId={1} contextoColetivo="Fazenda Teste" onSalvo={onSalvo} onRetirar={onRetirar} onFechar={onFechar} />;
    const { rerender } = render(tela(animais));
    await comuns().findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    if (!tipoDoPerfil) await alterarControle(comuns().getByLabelText("Tipo de aplicação"), { target: { value: "tipo" } });
    await escolherEstoque();
    await alterarControle(comuns().getByLabelText("Hora"), { target: { value: "10:00" } });
    await alterarControle(comuns().getByLabelText("Quantidade comum"), { target: { value: "2" } });
    fireEvent.change(comuns().getByLabelText("Via de aplicação (opcional)"), { target: { value: "IM" } });
    return { onSalvo, onRetirar, manterSegunda: () => rerender(tela(animais.slice(1))) };
  }

  it("permite completar as aplicações na grade e remove os erros do topo quando todos os animais estão prontos", async () => {
    render(<FormAplicacaoServico animais={animais} animalId={animais[0].id}
      propriedadeId={1} contextoColetivo="Fazenda Teste" onSalvo={vi.fn()} onFechar={vi.fn()} />);
    await comuns().findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    clicar("Revisar aplicações");
    expect(comuns().getByText("Informe a hora da aplicação.")).toBeTruthy();
    const colarCampo = (campo: string, texto: string) => fireEvent.paste(linha("A").getByLabelText(campo),
      { clipboardData: { getData: () => texto } });
    colarCampo("Medicamento", "Medicamento teste\t2\tSC\nMedicamento teste\t3\tIV");
    colarCampo("Tipo de aplicação", "Tratamento personalizado\nTratamento personalizado");
    colarCampo("Hora", "11:00\n12:05");
    expect(comuns().queryAllByRole("alert")).toHaveLength(0);
    expect(comuns().getByLabelText("Quantidade comum")).toHaveProperty("value", "");
    clicar("Revisar aplicações");
    expect(screen.getByLabelText("A · Aurora", { selector: "summary" }).textContent).toContain("2 mL · SC");
    expect(screen.getByLabelText("B · Brisa", { selector: "summary" }).textContent).toContain("3 mL · IV");
    expect(reqSanidade).not.toHaveBeenCalled();
  });

  it("confere e envia em litros as duas linhas ao restaurar a quantidade comum antes de mudar a unidade", async () => {
    const { onSalvo } = await abrir();
    const quantidade = comuns().getByLabelText("Quantidade comum");
    fireEvent.change(quantidade, { target: { value: "3" } });
    const celula = linha("A").getByLabelText(/^Quantidade/);
    fireEvent.change(celula, { target: { value: "2" } });
    fireEvent.change(celula, { target: { value: "3" } });
    await alterarControle(comuns().getByLabelText("Unidade"), { target: { value: "L" } });
    expect(quantidade).toHaveProperty("value", "");
    fireEvent.change(quantidade, { target: { value: "0.003" } });
    clicar("Revisar aplicações");
    for (const resumo of ["A · Aurora", "B · Brisa"]) {
      expect(screen.getByLabelText(resumo, { selector: "summary" }).textContent).toContain("0,003 L");
    }
    vi.mocked(reqSanidade).mockImplementation(async caminho => caminho === "/aplicacoes/coletivas"
      ? { aplicacoes: animais.map(a => ({ id: "registro-" + a.id, animalId: a.id })) }
      : { exigeConfirmacao: false });
    clicar("Salvar 2 aplicações");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    expect(cargaAplicacao().itens).toMatchObject(animais.map(a => ({
      animalId: a.id, produtoId: "produto", dose: "0.003", unidadeDose: "L",
    })));
  });

  it("revisa e envia os dados de cada animal quando só o segundo usa outro medicamento", async () => {
    vi.mocked(listarTiposAplicacao).mockResolvedValueOnce([
      { id: "tipo", nome: "Tratamento personalizado", ativo: true },
      { id: "outro-tipo", nome: "Outro procedimento", ativo: true },
    ]);
    vi.mocked(listarProdutos).mockResolvedValueOnce([
      { id: "produto", nome: "Medicamento teste", unidade: "ML", ativo: true, usoSanitario: true,
        perfilSanitario: { tipoAplicacaoId: "tipo", viaPadrao: "IM", carenciaLeiteHoras: 0, carenciaCarneHoras: 48, referenciaTecnica: null } },
      { id: "outro", nome: "Produto alternativo", unidade: "G", ativo: true, usoSanitario: true,
        perfilSanitario: { tipoAplicacaoId: "tipo", viaPadrao: "Externa", carenciaLeiteHoras: 24, carenciaCarneHoras: 72, referenciaTecnica: null } },
    ]);
    const { onSalvo } = await abrir({ tipoDoPerfil: true });
    expect(comuns().getByLabelText("Tipo de aplicação").textContent).toContain("Tratamento personalizado");
    const celulaB = (campo: string) => screen.getByRole("rowgroup", { name: "B" })
      .querySelector<HTMLElement>(`td[data-campo="${campo}"] :is(button[role="combobox"], select:not([aria-hidden]), input:not([type="hidden"]))`)!;
    fireEvent.paste(celulaB("medicamento"), { clipboardData: { getData: () => "Produto alternativo" } });
    expect(celulaB("dose")).toHaveProperty("value", "");
    expect(celulaB("via")).toHaveProperty("value", "Externa");
    expect(celulaB("unidade")).toHaveProperty("value", "G");
    fireEvent.change(celulaB("dose"), { target: { value: "1,5" } });
    fireEvent.change(celulaB("data"), { target: { value: "2026-09-09" } });
    fireEvent.change(celulaB("hora"), { target: { value: "08:15" } });
    fireEvent.paste(celulaB("tipoId"), { clipboardData: { getData: () => "Outro procedimento" } });

    fireEvent.change(comuns().getByLabelText("Data"), { target: { value: "2026-09-10" } });
    fireEvent.change(comuns().getByLabelText("Hora"), { target: { value: "12:30" } });
    fireEvent.change(comuns().getByLabelText("Quantidade comum"), { target: { value: "3" } });
    fireEvent.change(comuns().getByLabelText("Via de aplicação (opcional)"), { target: { value: "SC" } });
    clicar("Revisar aplicações");
    expect(screen.getByLabelText("A · Aurora", { selector: "summary" }).textContent).toContain("Medicamento teste · 3 mL · SC");
    const segunda = screen.getByLabelText("B · Brisa", { selector: "summary" });
    expect(segunda.textContent).toContain("Produto alternativo · 1,5 g · Externa");
    fireEvent.click(segunda);
    const detalhes = within(segunda.closest("details")!);
    for (const valor of ["Outro procedimento", "09/09/2026", "08:15", "24 h", "72 h"]) expect(detalhes.getByText(valor)).toBeTruthy();
    expect(reqSanidade).not.toHaveBeenCalled();
    vi.mocked(reqSanidade).mockImplementation(async caminho => caminho === "/aplicacoes/coletivas"
      ? { aplicacoes: animais.map(a => ({ id: "registro-" + a.id, animalId: a.id })) }
      : { exigeConfirmacao: false });
    clicar("Salvar 2 aplicações");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    expect(cargaAplicacao().itens).toMatchObject([
      { animalId: "animal-a", produtoId: "produto", nomeProdutoAplicado: "Medicamento teste", dose: "3", unidadeDose: "ML", via: "SC",
        tipoAplicacaoId: "tipo", data: "2026-09-10", aplicadaEm: "2026-09-10T15:30:00.000Z", carenciaLeiteHoras: 0, carenciaCarneHoras: 48 },
      { animalId: "animal-b", produtoId: "outro", nomeProdutoAplicado: "Produto alternativo", dose: "1.5", unidadeDose: "G", via: "Externa",
        tipoAplicacaoId: "outro-tipo", data: "2026-09-09", aplicadaEm: "2026-09-09T11:15:00.000Z", carenciaLeiteHoras: 24, carenciaCarneHoras: 72 },
    ]);
  });

  it("limpa só os ajustes da linha inválida e confere as quantidades efetivas com origem e carências", async () => {
    await abrir();
    colar("0\tSC\n1,5\tIV");
    clicar("Revisar aplicações");
    expect(screen.getByText(/Confira os campos indicados/)).toBeTruthy();
    expect(screen.queryByLabelText("A · Aurora", { selector: "summary" })).toBeNull();
    clicar("Limpar A");
    expect(linha("A").getByLabelText(/^Quantidade/)).toHaveProperty("value", "2");
    expect(linha("A").getByLabelText("Via de aplicação")).toHaveProperty("value", "IM");
    clicar("Revisar aplicações");
    const primeira = screen.getByLabelText("A · Aurora", { selector: "summary" });
    const segunda = screen.getByLabelText("B · Brisa", { selector: "summary" });
    expect(primeira.textContent).toContain("Medicamento teste · 2 mL · IM");
    expect(segunda.textContent).toContain("Medicamento teste · 1,5 mL · IV");
    fireEvent.click(segunda);
    const detalhes = within(segunda.closest("details")!);
    for (const campo of ["Estoque", "Tratamento personalizado", "10:00", "0 h", "48 h"]) expect(detalhes.getByText(campo)).toBeTruthy();
    expect(reqSanidade).not.toHaveBeenCalled();
  });

  it("destaca a via da linha recusada e preserva os dados das duas aplicações", async () => {
    await abrir();
    colar("1\tSC\n1,5\tIV");
    clicar("Revisar aplicações");
    vi.mocked(reqSanidade).mockImplementation(async caminho => {
      if (caminho === "/aplicacoes/coletivas") throw new SanidadeApiError("Via incompatível", "VALIDACAO", "itens.1.via", undefined, 422);
      return { exigeConfirmacao: false };
    });
    clicar("Salvar 2 aplicações");
    await waitFor(() => expect(linha("B").getByRole("button", { name: /Pendência/, description: /Via incompatível/ })).toBeTruthy());
    expect(linha("A").getByLabelText("Via de aplicação")).toHaveProperty("value", "SC");
    expect(linha("B").getByLabelText("Via de aplicação")).toHaveProperty("value", "IV");
  });

  it("retira o primeiro animal, mantém ajustes do segundo e pede o impacto só dele depois da revisão", async () => {
    const { onSalvo, onRetirar, manterSegunda } = await abrir();
    colar("1\tSC\n1,5\tIV");
    clicar("Retirar A da seleção");
    clicar("Retirar animal");
    expect(onRetirar).toHaveBeenCalledWith("animal-a");
    manterSegunda();
    expect(linha("B").getByLabelText("Via de aplicação")).toHaveProperty("value", "IV");
    clicar("Revisar aplicações");
    expect(screen.getByLabelText("B · Brisa", { selector: "summary" }).closest("details")?.open).toBe(true);
    vi.mocked(reqSanidade).mockImplementation(async (path, init) => path === "/impactos-protocolares/previa"
      ? previaImpactosTeste(JSON.parse(String(init?.body))) : { aplicacoes: [{ id: "registro", animalId: "animal-b" }] });
    clicar("Salvar 1 aplicação");
    await screen.findByText("Preparo autorizado · v2");
    expect(onSalvo).not.toHaveBeenCalled();
    expect(reqSanidade).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(vi.mocked(reqSanidade).mock.calls[0][1]?.body))).toMatchObject({ animalId: "animal-b" });
    fireEvent.change(screen.getByLabelText("Motivo da confirmação"), { target: { value: "Procedimento conferido" } });
    fireEvent.click(screen.getByLabelText(/Conferi as participações/));
    clicar("Confirmar dados e impactos");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    expect(cargaAplicacao().itens).toMatchObject([{
      animalId: "animal-b", dose: "1.5", via: "IV", unidadeDose: "ML", origemInsumo: "BAIXA_ESTOQUE",
      impacto: { revisao: "a".repeat(64), motivo: "Procedimento conferido" },
    }]);
  });
});

describe("aplicação sanitária V3", () => {
  it("envia o sítio histórico A no envelope e no fato com o sítio atual B ativo", async () => {
    setPropriedadeAtiva(2);
    vi.mocked(buscarFichaAnimal).mockResolvedValueOnce({ sexo: "F", aptidao: "LEITE", historicoLocalizacoes: [
      { desde: "2026-09-20", ate: null, propriedade: { id: 2, nome: "Sítio B" } },
      { desde: "2026-09-01", ate: "2026-09-20", propriedade: { id: 1, nome: "Sítio A" } },
    ] } as Awaited<ReturnType<typeof buscarFichaAnimal>>);
    const medicamento = { id: "produto", nome: "Medicamento teste", unidade: "ML", usoSanitario: true, rastrearPartidas: true } as Awaited<ReturnType<typeof listarProdutos>>[number];
    vi.mocked(listarProdutos).mockResolvedValueOnce([medicamento]).mockResolvedValueOnce([medicamento]);
    vi.mocked(listarPartidasNutricionais).mockResolvedValueOnce([{ id: "lote-a", codigo: "Lote do sítio A", saldo: "20", validade: "2026-10-31" } as Awaited<ReturnType<typeof listarPartidasNutricionais>>[number]]);
    render(<FormAplicacaoServico animalId="animal" propriedadeId={2} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    await alterarControle(screen.getByLabelText(/^Data/), { target: { value: "2026-09-10" } });
    await waitFor(() => expect(listarServicos).toHaveBeenLastCalledWith(1));
    await waitFor(() => expect(listarComprasDiretas).toHaveBeenLastCalledWith(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Registrar aplicação" })).toHaveProperty("disabled", false));
    await preencher();
    await screen.findByText(/Lote do sítio A · saldo/);
    expect(listarPartidasNutricionais).toHaveBeenLastCalledWith("produto", 1);
    await alterarControle(screen.getByLabelText(/Lote de estoque/), { target: { value: "lote-a" } }); submeter();
    await waitFor(() => expect(cargaAplicacao()).toMatchObject({ propriedadeId: 1, itens: [{ propriedadeId: 1, partidaId: "lote-a", data: "2026-09-10" }] }));
    expect(getPropriedadeAtiva()).toBe(2);
  });
  it("mantém o estoque do Bezerreiro no sítio selecionado e recusa data anterior à transferência", async () => {
    setPropriedadeAtiva(2);
    vi.mocked(buscarFichaAnimal).mockResolvedValueOnce({ sexo: "F", aptidao: "LEITE", historicoLocalizacoes: [
      { desde: "2026-09-20", ate: null, propriedade: { id: 2, nome: "Sítio B" } },
      { desde: "2026-09-01", ate: "2026-09-20", propriedade: { id: 1, nome: "Sítio A" } },
    ] } as Awaited<ReturnType<typeof buscarFichaAnimal>>);
    render(<FormAplicacaoServico propriedadeFixa animalId="animal" propriedadeId={2} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    await preencher();
    submeter();
    expect(document.getElementById("san-data-erro")?.textContent).toContain("O animal estava em outro sítio");
    expect(listarServicos).not.toHaveBeenCalledWith(1);
    expect(listarProdutos).not.toHaveBeenCalledWith({ ativo: true }, 1);
    expect(vi.mocked(reqSanidade).mock.calls.some(([path]) => path === "/aplicacoes/coletivas")).toBe(false);
    await alterarControle(screen.getByLabelText(/^Data/), { target: { value: "2026-09-20" } });
    submeter();
    await waitFor(() => expect(cargaAplicacao()).toMatchObject({ propriedadeId: 2, itens: [{ propriedadeId: 2, data: "2026-09-20" }] }));
  });

  it("bloqueia a aplicação do Bezerreiro sem ficha, localização ou data e permite consultar a ficha novamente", async () => {
    vi.mocked(buscarFichaAnimal).mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce({ historicoLocalizacoes: [] } as unknown as Awaited<ReturnType<typeof buscarFichaAnimal>>);
    render(<FormAplicacaoServico propriedadeFixa animalId="animal" propriedadeId={2} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByText("Não foi possível consultar a localização do animal.");
    const botao = screen.getByRole("button", { name: "Registrar aplicação" });
    expect(botao).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(botao).toHaveProperty("disabled", false));
    expect(buscarFichaAnimal).toHaveBeenCalledTimes(2);
    await preencher();
    submeter();
    expect(document.getElementById("san-data-erro")?.textContent).toContain("Não há sítio comprovado nessa data.");
    await alterarControle(screen.getByLabelText(/^Data/), { target: { value: "" } });
    submeter();
    expect(document.getElementById("san-data-erro")?.textContent).toContain("Informe uma data até hoje.");
    expect(vi.mocked(reqSanidade).mock.calls.some(([path]) => path === "/aplicacoes/coletivas")).toBe(false);
  });

  it("identifica animais de outro sítio e recusa o conjunto antes de enviar", async () => {
    render(<FormAplicacaoServico animalId="a" propriedadeId={1} animais={[{ id: "a", brinco: "RN01", propriedadeId: 1 }, { id: "b", brinco: "RN02", propriedadeId: 2 }, { id: "c", brinco: "RT01", propriedadeId: null }]} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
    expect(document.getElementById("san-data-erro")?.textContent).toContain("RN02, RT01");
    expect(document.activeElement).toBe(screen.getByLabelText(/^Data/));
    expect(screen.getByLabelText(/^Quantidade aplicada$/)).toHaveProperty("value", "10");
    expect(vi.mocked(reqSanidade).mock.calls.some(([path]) => path === "/aplicacoes/coletivas")).toBe(false);
  });
  it.each([false, true])("retry após timeout mantém chave e edição cria outra (coletiva: %s)", async (coletiva) => {
    const onSalvo = vi.fn();
    vi.mocked(reqSanidade).mockImplementation(async (path) => { if (path === "/aplicacoes/coletivas") throw new Error("Tempo de resposta excedido. Tente novamente."); return []; });
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} animais={coletiva ? [{ id: "a", brinco: "RN01", propriedadeId: 1 }] : undefined} onFechar={vi.fn()} onSalvo={onSalvo} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
    if (coletiva) submeter();
    const envios = () => vi.mocked(reqSanidade).mock.calls.filter(([path]) => path === "/aplicacoes/coletivas").map(([, init]) => JSON.parse(init!.body as string));
    const botao = () => screen.getByRole("button", { name: coletiva ? "Confirmar todas as aplicações" : "Registrar aplicação" });
    await waitFor(() => expect(botao()).toHaveProperty("disabled", false));
    expect(envios()).toHaveLength(1);
    expect(screen.getAllByText(/Tempo de resposta excedido/).length).toBeGreaterThan(0);
    submeter();
    await waitFor(() => expect(envios()).toHaveLength(2));
    await waitFor(() => expect(botao()).toHaveProperty("disabled", false));
    expect(envios()[1]).toEqual(envios()[0]);
    await alterarControle(screen.getByLabelText(coletiva ? /Quantidade aplicada em RN01/ : /^Quantidade aplicada$/), { target: { value: "7" } });
    submeter();
    await waitFor(() => expect(envios()).toHaveLength(3));
    await waitFor(() => expect(botao()).toHaveProperty("disabled", false));
    expect(envios()[2].chave).not.toBe(envios()[0].chave);
    expect(envios()[2].itens[0].dose).toBe("7");
    expect(screen.getByRole("button", { name: /Medicamento do estoque/ }).textContent).toContain("Medicamento teste");
    expect(onSalvo).not.toHaveBeenCalled();
  });
  it("aplica estoque sem Serviço com prazo zero informado e confirmação idempotente", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    expect(screen.queryByText("Inativo")).toBeNull();
    await alterarControle(screen.getByLabelText(/Tipo de aplicação/), { target: { value: "tipo" } });
    await escolherEstoque();
    await alterarControle(screen.getByLabelText(/Quantidade aplicada/), { target: { value: "10" } });
    await alterarControle(screen.getByLabelText(/^Data/), { target: { value: "2026-09-10" } });
    await alterarControle(screen.getByLabelText(/Hora/), { target: { value: "10:00" } });
    expect(screen.getByLabelText(/Serviço de atendimento/).getAttribute("aria-required")).not.toBe("true");
    fireEvent.submit(document.getElementById("form-aplicacao-sanitaria")!);
    await waitFor(() => expect(reqSanidade).toHaveBeenCalledWith("/aplicacoes/coletivas", expect.any(Object), 1));
    const call = vi.mocked(reqSanidade).mock.calls.find(([path]) => path === "/aplicacoes/coletivas")!;
    const payload = JSON.parse(call[1]!.body as string);
    expect(payload.chave).toMatch(/^[a-f0-9-]{36}$/);
    expect(payload.itens[0]).toMatchObject({ origemInsumo: "BAIXA_ESTOQUE", dose: "10", unidadeDose: "ML", estadoCarenciaLeite: "INFORMADO", carenciaLeiteHoras: 0 });
    expect(payload.itens[0].operacaoServicoId).toBeUndefined();
    expect(payload.itens[0].nomeProdutoAplicado).toBe("Medicamento teste");
    expect(screen.queryByLabelText(/Medicamento utilizado/)).toBeNull();
  });
  it("mantém o preparo da aplicação e a validade acima da adesão ao protocolo da matriz", async () => {
    render(<FormAplicacaoServico camada="sobreDetalhe" animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    expect(screen.getByRole("dialog").classList.contains("z-[1300]")).toBe(true);
    expect(screen.getByLabelText(/Validade \(opcional\)/).getAttribute("data-calendario")).toBe("z-[1300]");
  });
  it("medicamento incluído em Serviço aceita nome livre e Produto opcional", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    expect(screen.getByLabelText(/Produto cadastrado/).getAttribute("aria-required")).not.toBe("true");
    expect(screen.getByLabelText(/Serviço que incluiu/).getAttribute("aria-required")).toBe("true");
    expect((screen.getByLabelText(/Medicamento utilizado/) as HTMLInputElement).readOnly).toBe(false);
    expect(screen.queryByLabelText(/Partida do Produto/)).toBeNull();
  });
  it("valida os campos no formulário, indica o erro e foca o primeiro", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    expect(document.getElementById("form-aplicacao-sanitaria")).toHaveProperty("noValidate", true);
    submeter();
    expect(document.activeElement).toBe(screen.getByLabelText(/^Hora/));
    expect(screen.getByLabelText(/Tipo de aplicação/).getAttribute("aria-describedby")).toBe("san-tipo-erro");
    expect(screen.getByLabelText(/Medicamento do estoque/).getAttribute("aria-invalid")).toBe("true");
    expect(vi.mocked(reqSanidade).mock.calls.some(([path]) => path === "/aplicacoes/coletivas")).toBe(false);
  });
  it("salva medicamento livre incluído no Serviço e preserva dose", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    await alterarControle(screen.getByLabelText(/Medicamento utilizado/), { target: { value: "  Medicação do veterinário  " } });
    await alterarControle(screen.getByLabelText(/Serviço que incluiu/), { target: { value: "servico" } });
    submeter();
    await waitFor(() => expect(cargaAplicacao().itens[0]).toMatchObject({ nomeProdutoAplicado: "Medicação do veterinário", operacaoServicoId: "servico", dose: "10", estadoCarenciaLeite: "NAO_INFORMADO" }));
    expect(cargaAplicacao().itens[0].produtoId).toBeUndefined();
  });
  it("origem não localizada exige nome e motivo, sem reutilizar o Produto anterior", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "SEM_ORIGEM_JUSTIFICADA" } });
    submeter();
    expect(screen.getByLabelText(/Medicamento utilizado/)).toHaveProperty("value", "");
    expect(document.getElementById("san-justificativa")?.getAttribute("aria-invalid")).toBe("true");
    await alterarControle(screen.getByLabelText(/Medicamento utilizado/), { target: { value: "Dose recebida" } });
    await alterarControle(screen.getByLabelText(/Justificativa da origem/), { target: { value: "Comprovante ainda não encontrado" } });
    submeter();
    await waitFor(() => expect(cargaAplicacao().itens[0]).toMatchObject({ nomeProdutoAplicado: "Dose recebida", justificativaSemOrigem: "Comprovante ainda não encontrado" }));
    expect(cargaAplicacao().itens[0].produtoId).toBeUndefined();
    expect(cargaAplicacao().itens[0].operacaoServicoId).toBeUndefined();
  });
  it("rejeita quantidade com subprecisão na linha coletiva e preserva revisão", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} animais={[{ id: "a", brinco: "RN01", propriedadeId: 1 }]} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
    await alterarControle(screen.getByLabelText(/Quantidade aplicada em RN01/), { target: { value: "0.0001" } }); submeter();
    expect(document.activeElement).toBe(screen.getByLabelText(/Quantidade aplicada em RN01/));
    expect(document.getElementById("san-dose-a-erro")?.textContent).toContain("três casas decimais");
    expect(vi.mocked(reqSanidade).mock.calls.some(([path]) => path === "/aplicacoes/coletivas")).toBe(false);
  });
  it("executa tarefa com o nome preenchido pelo Produto sem campo duplicado", async () => {
    vi.mocked(reqSanidade).mockImplementation(async (path) => path === "/tarefas/execucao/previa" ? { fingerprint: "a".repeat(64), itens: [{ tarefaId: "tarefa", animalId: "animal", referencia: "SNAPSHOT_PLANEJADO", diferencas: [], motivoObrigatorio: false, carencia: null }], consumos: [], temDesvios: false } : []);
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} tarefa={{ id: "tarefa", produtoId: "produto", tipoAplicacaoId: "tipo", dose: "5", unidade: "ML" }} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    await alterarControle(screen.getByLabelText(/Hora/), { target: { value: "10:00" } });
    submeter();
    await screen.findByText("Realização conforme o planejamento.");
    expect(screen.getByLabelText(/^Quantidade aplicada$/)).toHaveProperty("disabled", true);
    submeter();
    await waitFor(() => expect(reqSanidade).toHaveBeenCalledWith("/tarefas/execucao/confirmacao", expect.any(Object), 1));
    const envio = vi.mocked(reqSanidade).mock.calls.find(([path]) => path === "/tarefas/execucao/confirmacao")!;
    expect(JSON.parse(envio[1]!.body as string)).toMatchObject({ fingerprint: "a".repeat(64), itens: [{ tipo: "APLICACAO", tarefaId: "tarefa", nomeProdutoAplicado: "Medicamento teste" }] });
  });
  it("alterna origens limpando nome e perfil e libera nome livre apenas sem Produto", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    expect(screen.getByLabelText(/Medicamento utilizado/)).toHaveProperty("value", "");
    expect(screen.getByLabelText(/^Leite$/)).toHaveProperty("value", "NAO_INFORMADO");
    fireEvent.click(screen.getByRole("button", { name: /Produto cadastrado/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /Medicamento teste/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção" }));
    expect(screen.queryByLabelText(/Medicamento utilizado/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Produto cadastrado/ }));
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(screen.getByLabelText(/Medicamento utilizado/)).toHaveProperty("value", "");
  });
  it("item do catálogo no insumo incluso preenche unidade, sem diálogo, e envia produtoCatalogoId sem produtoId", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    await alterarControle(screen.getByLabelText(/Serviço/), { target: { value: "servico" } });
    await escolherCatalogo();
    expect(screen.getAllByRole("dialog")).toHaveLength(1); // só o formulário: nenhum diálogo extra
    expect(screen.queryByLabelText(/Medicamento utilizado/)).toBeNull();
    expect(screen.getByLabelText(/Unidade/)).toHaveProperty("value", expect.stringMatching(/G/i));
    submeter();
    await waitFor(() => expect(cargaAplicacao().itens[0]).toMatchObject({ produtoCatalogoId: "catalogo-1", categoriaId: "categoria-sanitaria", nomeProdutoAplicado: "Biomox 20% PS (sachê 100 g)", origemInsumo: "INCLUSO_SERVICO" }));
    expect(cargaAplicacao().itens[0].produtoId).toBeUndefined();
  });
  it("item do catálogo sem categoria sugerida exige categoria ativa (uso sanitário primeiro) e a envia como categoriaId", async () => {
    vi.mocked(buscarPaginaProdutos).mockResolvedValue({ itens: [{ ...ITEM_CATALOGO, categoriaSugeridaId: null }], total: 1, pagina: 1, porPagina: 10 } as never);
    try {
      render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
      await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
      await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
      await alterarControle(screen.getByLabelText(/Serviço/), { target: { value: "servico" } });
      expect(screen.queryByLabelText(/Categoria do produto novo/)).toBeNull();
      await escolherCatalogo();
      await screen.findByRole("combobox", { name: /Categoria do produto novo/ });
      await screen.findByRole("option", { hidden: true, name: "Administrativo" });
      const nomes = screen.getAllByRole("option", { hidden: true }).map((o) => o.textContent ?? "");
      expect(nomes.filter((n) => ["Sanidade", "Administrativo", "Sanidade antiga"].includes(n))).toEqual(["Sanidade", "Administrativo"]);
      submeter();
      await waitFor(() => expect(document.getElementById("san-categoria-adocao-erro")?.textContent).toContain("Selecione a categoria"));
      expect(vi.mocked(reqSanidade).mock.calls.some(([path]) => path === "/aplicacoes/coletivas")).toBe(false);
      await alterarControle(screen.getByRole("combobox", { name: /Categoria do produto novo/ }), { target: { value: "cat-san" } });
      submeter();
      await waitFor(() => expect(cargaAplicacao().itens[0]).toMatchObject({ produtoCatalogoId: "catalogo-1", categoriaId: "cat-san" }));
    } finally { vi.mocked(buscarPaginaProdutos).mockImplementation(async ({ origem }) => ({ itens: origem === "meus" ? [{ id: "produto", nome: "Medicamento teste", unidade: "ML", usoSanitario: true }] : [ITEM_CATALOGO], total: 1, pagina: 1, porPagina: 10 }) as never); }
  });
  it("com categoria sugerida não pede categoria nem lista categorias", async () => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    await escolherCatalogo();
    expect(screen.queryByLabelText(/Categoria do produto novo/)).toBeNull();
    expect(listarCategorias).not.toHaveBeenCalled();
  });
  it.each([["tarefa com desvio", true], ["tarefa conforme o planejamento", false]])("%s: o seletor oferece só Meus produtos", async (_n, comDesvio) => {
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} tarefa={{ id: "tarefa", produtoId: "produto", tipoAplicacaoId: "tipo", dose: "5", unidade: "ML" }} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
    if (comDesvio) fireEvent.click(screen.getByRole("button", { name: "Registrar desvio" }));
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    const seletor = screen.getByRole("button", { name: /Produto cadastrado/ });
    if (!comDesvio) { expect(seletor).toHaveProperty("disabled", true); return; }
    fireEvent.click(seletor);
    await screen.findByRole("radio", { name: /Medicamento teste/ });
    expect(screen.queryByRole("tab", { name: "Catálogo" })).toBeNull();
    expect(screen.queryByRole("radio", { name: /Biomox/ })).toBeNull();
  });
  it("conflito de nome na adoção mostra a mensagem e 'Usar produto existente' troca para o produto da fazenda", async () => {
    vi.mocked(reqSanidade).mockImplementation(async (path) => { if (path === "/aplicacoes/coletivas") throw Object.assign(new Error("Já existe um produto da fazenda chamado “Biomox”."), { campo: "itens.0.produtoCatalogoId", code: "CONFLITO", produtoExistente: { id: "produto", nome: "Medicamento teste" } }); return []; });
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "INCLUSO_SERVICO" } });
    await alterarControle(screen.getByLabelText(/Serviço/), { target: { value: "servico" } });
    await escolherCatalogo();
    submeter();
    fireEvent.click(await screen.findByRole("button", { name: "Usar produto existente" }));
    expect(screen.queryByRole("button", { name: "Usar produto existente" })).toBeNull();
    expect(screen.getByRole("button", { name: /Produto cadastrado/ }).textContent).toContain("Medicamento teste");
    expect(screen.queryByLabelText(/Medicamento utilizado/)).toBeNull();
  });
  it("compra direta deriva o nome do item e apaga vínculo ao trocar origem", async () => {
    vi.mocked(listarComprasDiretas).mockResolvedValueOnce([{ id: "compra", produtoId: "produto", disponivel: "50", unidade: "ML", produto: { nome: "Medicamento comprado" }, operacao: { numero: 3, data: "2026-09-01" } }]);
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher();
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "COMPRA_CONSUMO_DIRETO" } });
    await alterarControle(screen.getByLabelText(/Item confirmado/), { target: { value: "compra" } });
    expect(screen.queryByLabelText(/Medicamento utilizado/)).toBeNull(); submeter();
    await waitFor(() => expect(cargaAplicacao().itens[0]).toMatchObject({ nomeProdutoAplicado: "Medicamento comprado", itemCompraDiretaId: "compra" }));
    await alterarControle(screen.getByLabelText(/Origem do medicamento/), { target: { value: "SEM_ORIGEM_JUSTIFICADA" } });
    expect(screen.getByLabelText(/Medicamento utilizado/)).toHaveProperty("value", "");
  });
  it("erro de saldo da API fica na quantidade, preserva os dados e permite corrigir", async () => {
    vi.mocked(reqSanidade).mockImplementation(async (path) => { if (path === "/aplicacoes/coletivas") throw Object.assign(new Error("Saldo de estoque insuficiente neste sítio"), { campo: "itens.0.dose", code: "VALIDACAO" }); return []; });
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Quantidade aplicada$/)));
    expect(document.getElementById("san-dose-erro")?.textContent).toContain("Saldo de estoque insuficiente");
    expect(screen.getByLabelText(/^Quantidade aplicada$/)).toHaveProperty("value", "10");
    expect(screen.getByRole("button", { name: /Medicamento do estoque/ }).textContent).toContain("Medicamento teste");
  });
  it("erro coletivo foca carência sempre visível e mantém quantidades revisadas enquanto dados comuns são corrigidos", async () => {
    vi.mocked(reqSanidade).mockImplementation(async (path) => { if (path === "/aplicacoes/coletivas") throw Object.assign(new Error("Informe o prazo em horas inteiras"), { campo: "itens.1.carenciaLeiteHoras" }); return []; });
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} animais={[{ id: "a", brinco: "RN01", propriedadeId: 1 }, { id: "b", brinco: "RN02", propriedadeId: 1 }]} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
    await alterarControle(screen.getByLabelText(/Quantidade aplicada em RN02/), { target: { value: "7" } });
    const prazo = document.getElementById("san-prazo-0")!;
    expect(prazo.closest("details")).toBeNull(); submeter();
    await waitFor(() => expect(document.activeElement).toBe(prazo));
    expect(prazo.closest("section")).toBeTruthy();
    expect(document.getElementById("san-prazo-0-erro")?.textContent).toContain("RN02");
    expect(prazo).not.toHaveProperty("disabled", true);
    fireEvent.click(screen.getByText("Voltar aos dados comuns")); submeter();
    expect(screen.getByLabelText(/Quantidade aplicada em RN02/)).toHaveProperty("value", "7");
  });
  it("erro do lote coletivo aponta ao seletor comum sem apagar a revisão", async () => {
    vi.mocked(listarProdutos).mockResolvedValueOnce([{ id: "produto", nome: "Medicamento teste", unidade: "ML", usoSanitario: true, rastrearPartidas: true } as Awaited<ReturnType<typeof listarProdutos>>[number]]);
    vi.mocked(listarPartidasNutricionais).mockResolvedValueOnce([{ id: "lote", codigo: "A", saldo: "20", validade: "2026-10-31" } as Awaited<ReturnType<typeof listarPartidasNutricionais>>[number]]);
    vi.mocked(reqSanidade).mockImplementation(async (path) => { if (path === "/aplicacoes/coletivas") throw Object.assign(new Error("Saldo do lote insuficiente neste sítio"), { campo: "itens.0.partidaId" }); return []; });
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} animais={[{ id: "a", brinco: "RN01", propriedadeId: 1 }]} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); await screen.findByText(/A · saldo/);
    await alterarControle(screen.getByLabelText(/Lote de estoque/), { target: { value: "lote" } }); submeter(); submeter();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/Lote de estoque/)));
    expect(screen.getByLabelText(/Quantidade aplicada em RN01/)).toHaveProperty("value", "10");
    expect(screen.getByLabelText(/Lote de estoque/)).toHaveProperty("value", "lote");
  });
});
it("devolve a aplicação criada para atualizar a ficha e abrir o fato salvo", async () => {
  vi.mocked(reqSanidade).mockImplementation(async (path) => path === "/aplicacoes/coletivas" ? { aplicacoes: ["aplicacao-criada"] } : []);
  const onSalvo = vi.fn();
  render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith("aplicacao-criada", 1));
});

it("aplicação coordenada pela IATF não solicita outra hora nem fabrica aplicadaEm", async () => {
  const registrar = vi.fn().mockResolvedValue(undefined);
  render(<FormAplicacaoServico animalId="animal" propriedadeId={1} momentoIatf="2026-09-10" dataInicial="2026-09-10" onRegistrar={registrar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
  await alterarControle(screen.getByLabelText(/Tipo de aplicação/), {target:{value:"tipo"}});
  await escolherEstoque();
  await alterarControle(screen.getByLabelText(/^Quantidade aplicada$/), {target:{value:"2"}});
  const hora=screen.getByLabelText(/Horário não informado na IATF/) as HTMLInputElement;
  expect(hora.required).toBe(false);expect(hora.disabled).toBe(true);expect(hora.value).toBe("");
  submeter();
  await waitFor(()=>expect(registrar).toHaveBeenCalledWith(expect.objectContaining({data:"2026-09-10",aplicadaEm:undefined,dose:"2"})));
  expect(vi.mocked(reqSanidade).mock.calls.some(([path])=>path==="/aplicacoes/coletivas")).toBe(false);
});


it("preenche parâmetros da visita sem criar vínculo sanitário e conserva sítio explícito", async () => {
  setPropriedadeAtiva(99);
  const registrar = vi.fn().mockResolvedValue(undefined);
  render(<FormAplicacaoServico animalId="animal" propriedadeId={7} momentoIatf="2026-10-14T09:00" dataInicial="2026-10-14"
    parametrosIniciais={{ produtoId: "produto", tipoAplicacaoId: "tipo", dose: "2.5", unidade: "ML", via: "IM" }}
    onRegistrar={registrar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
  expect(screen.getByRole("button", { name: /Medicamento do estoque/ }).textContent).toContain("Medicamento teste");
  expect(screen.getByLabelText(/^Quantidade aplicada$/)).toHaveProperty("value", "2.5");
  submeter();
  await waitFor(() => expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 7, dose: "2.5", produtoId: "produto", via: "IM", aplicadaEm: "2026-10-14T12:00:00.000Z" })));
  expect(vi.mocked(registrar).mock.calls[0][0].tarefaId).toBeUndefined();
  expect(buscarFichaAnimal).toHaveBeenCalledWith("animal", undefined, 7);
  expect(listarProdutos).toHaveBeenCalledWith({ ativo: true }, 7);
});

it("completa tipo operacional não planejado sem exigir desvio nem reaplicar vazio ao coletivo",async()=>{
    const ficha={sexo:"F",aptidao:"LEITE",historicoLocalizacoes:[{desde:"2026-08-01",ate:null,propriedade:{id:1,nome:"Sítio"}}]};
    vi.mocked(buscarFichaAnimal).mockResolvedValueOnce(ficha as Awaited<ReturnType<typeof buscarFichaAnimal>>).mockResolvedValueOnce(ficha as Awaited<ReturnType<typeof buscarFichaAnimal>>).mockResolvedValueOnce(ficha as Awaited<ReturnType<typeof buscarFichaAnimal>>);
    const tarefas=["animal","outro"].map((animalId,i)=>({id:`tarefa${i}`,animalId,produtoId:"produto",tipoAplicacaoId:"",dose:"2",unidade:"ML",previstaPara:"2026-09-10"}));
    const conferir=vi.fn().mockResolvedValue(undefined);
    render(<FormAplicacaoServico animalId="animal" propriedadeId={1} tarefa={tarefas[0]} tarefas={tarefas} animais={[{id:"animal",brinco:"RN01",propriedadeId:1},{id:"outro",brinco:"RN02",propriedadeId:1}]} onConferirConjunto={conferir} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
    await screen.findByText("Tratamento personalizado");
    expect(screen.getByLabelText(/Tipo de aplicação/)).toHaveProperty("disabled",false);
    await alterarControle(screen.getByLabelText(/Tipo de aplicação/),{target:{value:"tipo"}});
    fireEvent.change(screen.getByLabelText(/Hora/),{target:{value:"10:00"}});
    submeter();await screen.findByText("Revisão por animal");submeter();
    await waitFor(()=>expect(conferir).toHaveBeenCalledTimes(1));
    expect(conferir.mock.calls[0][0]).toMatchObject([{tipoAplicacaoId:"tipo",dose:"2"},{tipoAplicacaoId:"tipo",dose:"2"}]);
    expect(conferir.mock.calls[0][0].some((i:object)=>"desvio" in i)).toBe(false);
  });


it("editor real conserva DIA e horário opcional na aplicação reprodutiva individual e coletiva",async()=>{
  const ficha={sexo:"F",aptidao:"LEITE",historicoLocalizacoes:[{desde:"2026-08-01",ate:null,propriedade:{id:1,nome:"Sítio"}}]};
  for(let n=0;n<4;n++)vi.mocked(buscarFichaAnimal).mockResolvedValueOnce(ficha as Awaited<ReturnType<typeof buscarFichaAnimal>>);
  const tarefas:TarefaOperacional[]=["animal","outro"].map((animalId,n)=>{
    const animal={id:animalId,brinco:`RN0${n+1}`,nome:null};const etapa={nome:"Aplicação",tipo:"APLICACAO" as const,intervalo:0,unidade:"DIAS" as const,planoAplicacao:{produtoId:"produto",dose:"2",unidadeDose:"ML" as const}};
    return{id:`tarefa${n}`,tarefaId:`tarefa${n}`,participacaoId:`participacao${n}`,etapaId:"etapa",animal,propriedadeId:1,situacao:"SEM_REGISTRO",previstaPara:"2026-09-10",previsaoOriginal:null,previsaoIndividual:false,precisaoTemporal:"DIA",realizadaEm:null,precisaoRealizacao:null,previsaoPendente:false,ultimoEvento:null,vinculoAtual:null,acoes:{atender:true,justificar:true,adiar:true,retificar:false,regularizar:false},tarefaOrigem:{id:`tarefa${n}`,etapaId:"etapa",execucaoId:`participacao${n}`,tipo:"APLICACAO",previstaEm:"2026-09-10",previstaPara:"2026-09-10",status:"PENDENTE",situacao:"PENDENTE",parametros:{tipo:"APLICACAO"},planejadoSnapshot:{etapa,previstaEm:"2026-09-10",previsaoOriginal:"2026-09-10",inicioReferencia:"2026-09-10"},execucao:{animalId,propriedadeId:1,animal,protocolo:{nome:"Reprodutivo",versao:1}}}};
  });
  vi.mocked(reqProtocolo).mockResolvedValue({fingerprint:"a".repeat(64),temDesvios:false,tarefas:{itens:[],total:2,pagina:1,porPagina:10},consumos:{itens:[],total:0,pagina:1,porPagina:10}});
  const {rerender}=render(<EditorExecucaoProtocolo tarefas={[tarefas[0]]} reprodutivo onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await screen.findByText("Tratamento personalizado");
  expect(screen.getByLabelText(/Horário não informado na IATF/)).toHaveProperty("required",false);
  await alterarControle(screen.getByLabelText(/Tipo de aplicação/),{target:{value:"tipo"}});submeter();
  await waitFor(()=>expect(reqProtocolo).toHaveBeenCalledTimes(1));
  expect(vi.mocked(reqProtocolo).mock.calls[0][2]).toMatchObject({itens:[{data:"2026-09-10",aplicadaEm:undefined}]});
  rerender(<EditorExecucaoProtocolo key="coletivo" tarefas={tarefas} reprodutivo onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await screen.findByText("Tratamento personalizado");await alterarControle(screen.getByLabelText(/Tipo de aplicação/),{target:{value:"tipo"}});
  submeter();await screen.findByText("Revisão por animal");submeter();
  await waitFor(()=>expect(reqProtocolo).toHaveBeenCalledTimes(2));
  expect(vi.mocked(reqProtocolo).mock.calls[1][2]).toMatchObject({itens:[{aplicadaEm:undefined},{aplicadaEm:undefined}]});
  fireEvent.change(screen.getByLabelText("Horário (opcional) · Data da aplicação"),{target:{value:"09:30"}});submeter();
  await waitFor(()=>expect(reqProtocolo).toHaveBeenCalledTimes(3));
  expect(vi.mocked(reqProtocolo).mock.calls[2][2]).toMatchObject({itens:[{aplicadaEm:"2026-09-10T12:30:00.000Z"},{aplicadaEm:"2026-09-10T12:30:00.000Z"}]});
});

it("coletivo sem tarefa entrega os itens conferidos ao adaptador sem POST interno",async()=>{
 const conferir=vi.fn().mockResolvedValue(undefined);
 render(<FormAplicacaoServico animalId="a" propriedadeId={1} animais={[{id:'a',brinco:'RN01',propriedadeId:1},{id:'b',brinco:'RN02',propriedadeId:1}]} onConferirConjunto={conferir} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
 await screen.findByRole('option',{hidden:true,name:'Tratamento personalizado'});await preencher();submeter();await screen.findByText('Revisão por animal');submeter();
 await waitFor(()=>expect(conferir).toHaveBeenCalledTimes(1));
 expect(conferir.mock.calls[0][0]).toMatchObject([{animalId:'a',produtoId:'produto',dose:'10'},{animalId:'b',produtoId:'produto',dose:'10'}]);
 expect(vi.mocked(reqSanidade).mock.calls.some(([path])=>path==='/aplicacoes/coletivas')).toBe(false);
});

it("aplicação coordenada só entrega fato e hash após conferir impacto explícito", async () => {
  vi.mocked(reqSanidade).mockImplementation(async (path, init) => path === "/impactos-protocolares/previa" ? previaImpactosTeste(JSON.parse(String(init?.body))) : []);
  const registrar = vi.fn().mockResolvedValue(undefined);
  render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onRegistrar={registrar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" }); await preencher(); submeter();
  await screen.findByText("Preparo autorizado · v2"); expect(registrar).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Motivo da confirmação"), { target: { value: "Confirmado com responsável" } });
  fireEvent.click(screen.getByLabelText(/Conferi as participações/)); fireEvent.click(screen.getByRole("button", { name: "Confirmar dados e impactos" }));
  await waitFor(() => expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ animalId: "animal", propriedadeId: 1, chave: expect.any(String), impacto: { revisao: "a".repeat(64), motivo: "Confirmado com responsável" } })));
});


it("isola o envio do formulário filho na aplicação sanitária", async () => {
  const registrar = vi.fn();
  render(<FormAplicacaoServico animalId="animal" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}
    onRegistrar={registrar}
    conteudoExtra={createPortal(<form aria-label="Cadastro auxiliar da aplicação" onSubmit={e => e.preventDefault()}>
      <button type="submit">Salvar cadastro auxiliar</button>
    </form>, document.body)} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
  fireEvent.submit(document.querySelector(`form[aria-label="Cadastro auxiliar da aplicação"]`)!);
  expect(screen.queryByText("Selecione o tipo de aplicação.")).toBeNull();
  expect(registrar).not.toHaveBeenCalled();
  expect(vi.mocked(reqSanidade).mock.calls.some(([caminho]) => caminho === "/aplicacoes/coletivas")).toBe(false);
});


it("protege a escolha explícita do medicamento no preparo e ignora a carga inicial", async () => {
  const fechar = vi.fn();
  const props = {
    animalId: "animal", propriedadeId: 1, onFechar: fechar, onSalvo: vi.fn(),
    identificacaoPreparo: "Matriz 101", onConferirConjunto: vi.fn(),
  };
  const { unmount } = render(<FormAplicacaoServico {...props}
    parametrosIniciais={{ produtoId: "produto", tipoAplicacaoId: "tipo", dose: "2.5", unidade: "ML" }} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
  fireEvent.click(screen.getByRole("button", { name: "Voltar à etapa" }));
  expect(fechar).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Descartar alterações?")).toBeNull();
  unmount();

  render(<FormAplicacaoServico {...props} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
  fireEvent.click(screen.getByRole("button", { name: "Medicamento do estoque" }));
  fireEvent.click(await screen.findByRole("radio", { name: /Medicamento teste/ }));
  fireEvent.click(screen.getByRole("button", { name: "Usar produto selecionado" }));
  fireEvent.click(screen.getByRole("button", { name: "Voltar à etapa" }));
  expect(await screen.findByText("Descartar alterações?")).toBeTruthy();
  expect(fechar).toHaveBeenCalledTimes(1);
});

it("reabre o preparo da matriz com medicamento, responsável e carências, sem executar a aplicação", async () => {
  const guardar = vi.fn().mockResolvedValue(undefined);
  render(<FormAplicacaoServico animalId="animal" propriedadeId={1} identificacaoPreparo="101 · Amora"
    animais={[{ id: "animal", brinco: "101", propriedadeId: 1 }]} momentoIatf="2026-01-03T11:00" onFechar={vi.fn()}
    onSalvo={vi.fn()} onConferirConjunto={guardar} rotuloSubmeter="Guardar preparação"
    preparoGuardado={{ animalId: "animal", propriedadeId: 1, data: "2026-01-03", tipoAplicacaoId: "tipo",
      origemInsumo: "INCLUSO_SERVICO", operacaoServicoId: "servico", nomeProdutoAplicado: "Medicamento incluído",
      responsavel: "Marta", dose: "2", unidadeDose: "ML", via: "Oral", estadoCarenciaLeite: "INFORMADO",
      estadoCarenciaCarne: "NAO_INFORMADO", carenciaLeiteHoras: 0, carenciaCarneHoras: null }} />);
  await screen.findByRole("option", { hidden: true, name: "Tratamento personalizado" });
  expect(screen.getByRole("dialog", { name: "Preparar aplicação sanitária" })).toBeTruthy();
  expect(screen.getByLabelText(/Medicamento utilizado/)).toHaveProperty("value", "Medicamento incluído");
  expect(screen.getByLabelText("Nome do responsável")).toHaveProperty("value", "Marta");
  fireEvent.click(screen.getByRole("button", { name: "Revisar preparação" }));
  expect(guardar).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Guardar preparação" }));
  await waitFor(() => expect(guardar).toHaveBeenCalledWith([expect.objectContaining({
    animalId: "animal", origemInsumo: "INCLUSO_SERVICO", operacaoServicoId: "servico", dose: "2", unidadeDose: "ML",
    responsavel: "Marta", via: "Oral", carenciaLeiteHoras: 0, carenciaCarneHoras: null,
  })]));
  expect(vi.mocked(reqSanidade).mock.calls.some(([caminho]) => caminho === "/aplicacoes/coletivas")).toBe(false);
});

it("revalida cadastros ao revisar e não transforma medicamento indisponível em texto livre", async () => {
  vi.mocked(listarProdutos).mockRejectedValueOnce(new Error("Sem conexão")).mockResolvedValueOnce([]);
  const guardar = vi.fn();
  render(<FormAplicacaoServico animalId="animal" propriedadeId={1} identificacaoPreparo="101 · Amora"
    animais={[{ id: "animal", brinco: "101", propriedadeId: 1 }]} momentoIatf="2026-01-03T11:00" onFechar={vi.fn()}
    onSalvo={vi.fn()} onConferirConjunto={guardar} rotuloSubmeter="Guardar preparação"
    preparoGuardado={{ animalId: "animal", propriedadeId: 1, data: "2026-01-03", tipoAplicacaoId: "tipo",
      origemInsumo: "INCLUSO_SERVICO", operacaoServicoId: "servico", nomeProdutoAplicado: "Antigo", produtoId: "inativo",
      dose: "2", unidadeDose: "ML", estadoCarenciaLeite: "NAO_INFORMADO", estadoCarenciaCarne: "NAO_INFORMADO",
      carenciaLeiteHoras: null, carenciaCarneHoras: null }} />);
  const tentar = await screen.findByRole("button", { name: "Tentar novamente" });
  expect(screen.getByRole("button", { name: "Revisar preparação" })).toHaveProperty("disabled", true);
  expect(screen.getByLabelText("Origem do medicamento").closest("fieldset[disabled]")).toBeTruthy();
  fireEvent.submit(document.getElementById("form-aplicacao-sanitaria")!);
  expect(guardar).not.toHaveBeenCalled();
  fireEvent.click(tentar);
  expect(await screen.findByText(/medicamento guardado está indisponível/)).toBeTruthy();
  expect(screen.getByLabelText(/Medicamento utilizado/)).toHaveProperty("value", "");
  fireEvent.click(screen.getByRole("button", { name: "Revisar preparação" }));
  expect(screen.getByText("Informe o medicamento utilizado.")).toBeTruthy();
  expect(guardar).not.toHaveBeenCalled();
});
