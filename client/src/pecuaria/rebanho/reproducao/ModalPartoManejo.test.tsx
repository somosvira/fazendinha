// @vitest-environment jsdom
import { alterarControle } from "@/lib/controles.fixture";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { ModalPartoManejo, PlanilhaPartoColetivo } from "./ModalPartoManejo";
import { ListaManejoReprodutivo } from "./ListaManejoReprodutivo";
import { consultarContextoParto, listarPartosDeclarados } from "./maternidade-api";
import { registrarParto, reqV4, type PartoInput } from "./api";
import { preverImpactos } from "../sanidade/impactos-api";
import { listarLotes, RebanhoApiError } from "../api";
import { useSugestaoBezerreiro } from "../bezerreiro/useSugestaoBezerreiro";

vi.mock("./maternidade-api", async importar => ({ ...(await importar<typeof import("./maternidade-api")>()), consultarContextoParto: vi.fn(), listarPartosDeclarados: vi.fn() }));
vi.mock("./api", async importar => ({ ...(await importar<typeof import("./api")>()), registrarParto: vi.fn(), reqV4: vi.fn() }));
vi.mock("../sanidade/impactos-api", () => ({ preverImpactos: vi.fn() }));
vi.mock("../api", async importar => ({ ...(await importar<typeof import("../api")>()), listarLotes: vi.fn() }));
vi.mock("../../../api/propriedades", async importar => ({ ...(await importar<typeof import("../../../api/propriedades")>()), usePropriedades: () => ({ data: [{ id: 1, nome: "Sítio 1" }] }) }));
vi.mock("../components/CampoResponsavel", async importar => ({ ...(await importar<typeof import("../components/CampoResponsavel")>()), CampoResponsavel: () => null }));
vi.mock("../bezerreiro/useSugestaoBezerreiro", () => ({ useSugestaoBezerreiro: vi.fn(), AjudaDestinoBezerreiro: () => null }));
vi.mock("../../../lib/hoje", async importar => ({ ...(await importar<typeof import("../../../lib/hoje")>()), getHojeISO: () => "2026-12-19" }));

const animais = [{ animalId: "a", brinco: "A-01", nome: "Aurora" }, { animalId: "b", brinco: "B-02", nome: "Brisa" }, { animalId: "c", brinco: "C-03", nome: "Estrela" }];
const linhaMatriz = (nome: string) => within(screen.getByRole("table", { name: "Registro de partos" })).getByRole("rowgroup", { name: nome });
const grupo = (nome: string) => within(linhaMatriz(nome));

async function escolherDesfecho(linha: ReturnType<typeof grupo>, valor: "F_VIVA" | "M_VIVO" | "F_NATIMORTA" | "M_NATIMORTO" | "ABORTO") {
  const controle = await linha.findByRole("combobox", { name: "Desfecho do parto" });
  await waitFor(() => expect(controle).toHaveProperty("disabled", false));
  await alterarControle(controle, { target: { value: valor } });
}

function conferirFoco(nome: string) {
  expect(linhaMatriz(nome).contains(document.activeElement)).toBe(true);
}

beforeEach(() => {
  vi.mocked(listarLotes).mockResolvedValue([]);
  vi.mocked(useSugestaoBezerreiro).mockReturnValue({ perfis: [], carregando: false, erro: "", tentar: vi.fn() });
  vi.mocked(listarPartosDeclarados).mockResolvedValue([]);
  vi.mocked(consultarContextoParto).mockImplementation(async id => ({ situacao: "GESTANTE", gestacao: { id: `g-${id}`, tentativaId: `t-${id}`, previsaoParto: "2026-12-19" }, tentativas: [{ id: `t-${id}`, data: "2026-03-01", tipo: "IA" }], lactacaoAnterior: null }));
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

async function preencherDuas(onSalvo = vi.fn(), onFechar = vi.fn()) {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={onFechar} onSalvo={onSalvo}/>);
  for (const a of animais.slice(0, 2)) {
    const linha = grupo(`${a.brinco} · ${a.nome}`);
    await escolherDesfecho(linha, "F_VIVA");
    fireEvent.change(linha.getByLabelText("Brinco"), { target: { value: `Cria-${a.animalId}` } });
  }
  return onSalvo;
}

const botaoRevisar = () => screen.getByRole("button", { name: "Revisar partos" });

async function revisarPartos(quantidade: number) {
  const envios = vi.mocked(registrarParto).mock.calls.length;
  expect(screen.queryByRole("button", { name: /^Salvar \d+ partos?$/ })).toBeNull();
  fireEvent.click(botaoRevisar());
  const confirmar = await screen.findByRole("button", { name: quantidade === 1 ? "Salvar 1 parto" : `Salvar ${quantidade} partos` });
  expect(registrarParto).toHaveBeenCalledTimes(envios);
  return confirmar;
}

async function revisarESalvar(quantidade: number) {
  fireEvent.click(await revisarPartos(quantidade));
}

it("revisa só as matrizes iniciadas, preserva as edições ao cancelar a saída e confirma os valores atualizados", async () => {
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: `p-${p.animalId}`, animalId: p.animalId, data: p.data }));
  const fechar = vi.fn();
  const salvos = await preencherDuas(vi.fn(), fechar);
  await revisarPartos(2);
  expect(screen.getByText("1 linha em branco será ignorada.")).toBeTruthy();
  const resumos = Array.from(document.querySelectorAll<HTMLElement>("details > summary[aria-label]"));
  expect(resumos.map(resumo => resumo.getAttribute("aria-label"))).toEqual(["A-01 · Aurora", "B-02 · Brisa"]);
  const detalhes = resumos[0].closest("details")!;
  expect(detalhes.open).toBe(false);
  fireEvent.click(resumos[0]);
  expect(detalhes.open).toBe(true);
  fireEvent.click(resumos[0]);
  expect(detalhes.open).toBe(false);
  expect(registrarParto).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Voltar à planilha" }));
  const a = grupo("A-01 · Aurora");
  expect(valoresCria(a)).toMatchObject({ desfecho: "F_VIVA", brinco: "Cria-a" });
  fireEvent.change(a.getByLabelText("Brinco"), { target: { value: "Cria-a-revisada" } });
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos animais" }));
  fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fechar).not.toHaveBeenCalled();
  expect(valoresCria(grupo("A-01 · Aurora")).brinco).toBe("Cria-a-revisada");
  expect(valoresCria(grupo("B-02 · Brisa")).brinco).toBe("Cria-b");
  expect(grupo("C-03 · Estrela").getByText("Sem lançamento")).toBeTruthy();
  const confirmar = await revisarPartos(2);
  expect(screen.getByLabelText("A-01 · Aurora", { selector: "summary" }).closest("details")?.textContent).toContain("Cria-a-revisada");
  expect(registrarParto).not.toHaveBeenCalled();
  fireEvent.click(confirmar);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a", "b"]));
  expect(vi.mocked(registrarParto).mock.calls.map(([p]) => [p.animalId, p.crias[0].brinco])).toEqual([["a", "Cria-a-revisada"], ["b", "Cria-b"]]);
});

it("confere o impacto da última matriz antes de gravar a primeira e revisa a doença colada pelo nome", async () => {
  vi.mocked(reqV4).mockResolvedValue([{ id: "rp", nome: "Retenção placentária" }]);
  vi.mocked(preverImpactos).mockImplementation(async entrada => ({
    versao: 1, entrada, revisao: "revisao-rp", exigeConfirmacao: true, dispositivos: [],
    itens: [{ participacaoId: "p1", protocolo: { nome: "IATF", versao: 1, finalidade: "IA" }, efeito: "AVISAR",
      regras: [], tarefas: [], automacoes: [], dispositivos: [] }],
  }));
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: `p-${p.animalId}`, animalId: p.animalId, data: p.data }));
  const salvos = await preencherDuas();
  const b = grupo("B-02 · Brisa");
  await alterarControle(b.getByLabelText("Retenção de placenta"), { target: { value: "SIM" } });
  await alterarControle(b.getByLabelText("Ocorrência sanitária de retenção"), { target: { value: "CRIAR" } });
  await b.findByRole("option", { name: "Retenção placentária" });
  colarCelulas(b.getByLabelText("Doença da ocorrência"), "retencao placentaria");
  fireEvent.change(b.getByLabelText("Início real da ocorrência"), { target: { value: "19/12/2026" } });
  fireEvent.click(botaoRevisar());
  const confirmarImpactos = await b.findByRole("switch", { name: "Confirmo os impactos desta ocorrência" });
  expect(registrarParto).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Salvar 2 partos" })).toBeNull();
  fireEvent.change(b.getByLabelText("Motivo"), { target: { value: "Conferido com a equipe" } });
  fireEvent.click(confirmarImpactos);
  const confirmar = await revisarPartos(2);
  const resumo = screen.getByLabelText("B-02 · Brisa", { selector: "summary" });
  fireEvent.click(resumo);
  const conferencia = within(resumo.closest("details")!);
  expect(conferencia.getByText("Retenção placentária · 19/12/2026")).toBeTruthy();
  expect(conferencia.getByText("IATF")).toBeTruthy();
  fireEvent.click(confirmar);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a", "b"]));
  expect(vi.mocked(registrarParto).mock.calls[1][0].ocorrenciaRetencao).toMatchObject({
    doencaId: "rp", impacto: { revisao: "revisao-rp", motivo: "Conferido com a equipe" },
  });
});

it("salva os dois partos preenchidos, mantém a terceira matriz e o recibo", async () => {
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: `parto-${p.animalId}`, animalId: p.animalId, data: p.data, lactacaoAberta: { id: `l-${p.animalId}`, inicio: p.data } }));
  const fechar = vi.fn();
  const salvos = await preencherDuas(vi.fn(), fechar);
  expect(grupo("C-03 · Estrela").getByText("Sem lançamento")).toBeTruthy();
  await revisarESalvar(2);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a", "b"]));
  expect(vi.mocked(registrarParto).mock.calls.map(([p]) => [p.animalId, p.tentativaConfirmadaId, p.lactacaoAnterior])).toEqual([["a", "t-a", null], ["b", "t-b", null]]);
  expect(fechar).toHaveBeenCalledTimes(1);
});

it("repete apenas a matriz sem confirmação com a mesma chave e payload", async () => {
  const salvo = { id: "p-a", animalId: "a", data: "2026-12-19" };
  vi.mocked(registrarParto).mockResolvedValueOnce(salvo).mockRejectedValueOnce(new TypeError("Rede indisponível")).mockResolvedValueOnce({ ...salvo, id: "p-b", animalId: "b" });
  const salvos = await preencherDuas();
  await revisarESalvar(2);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  expect(grupo("A-01 · Aurora").getByText("Parto registrado")).toBeTruthy();
  expect(grupo("B-02 · Brisa").getByText("Rede indisponível")).toBeTruthy();
  conferirFoco("B-02 · Brisa");
  const pendente = grupo("B-02 · Brisa").getByRole("button", { name: "Pendência de B-02" });
  fireEvent.click(pendente, { detail: 1 });
  await waitFor(() => expect(pendente.getAttribute("aria-expanded")).toBe("true"));
  expect(screen.queryByRole("button", { name: "Retirar da seleção" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Retirar B-02 da seleção" })).toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
  expect(vi.mocked(registrarParto).mock.calls[2][0]).toEqual(vi.mocked(registrarParto).mock.calls[1][0]);
  expect(vi.mocked(registrarParto).mock.calls.map(([p]) => p.animalId)).toEqual(["a", "b", "b"]);
});


it("preserva a falha de outra matriz ao recuperar uma confirmação perdida", async () => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new TypeError("Rede indisponível")).mockRejectedValueOnce(new RebanhoApiError("Brinco já cadastrado", 400)).mockResolvedValueOnce({ id: "p-a", animalId: "a", data: "2026-12-19" }).mockResolvedValueOnce({ id: "p-b", animalId: "b", data: "2026-12-19" });
  const fechar = vi.fn();
  const salvos = await preencherDuas(vi.fn(), fechar);
  await revisarESalvar(2);
  await waitFor(() => expect(grupo("B-02 · Brisa").getByText("Brinco já cadastrado")).toBeTruthy());
  const peso = grupo("B-02 · Brisa").getByLabelText("Peso da matriz (kg)");
  fireEvent.change(peso, { target: { value: "450" } });
  expect(grupo("B-02 · Brisa").getByLabelText("Data real da pesagem").matches(":invalid")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  fireEvent.change(peso, { target: { value: "" } });
  expect(fechar).not.toHaveBeenCalled();
  expect((grupo("B-02 · Brisa").getByLabelText("Brinco") as HTMLInputElement).value).toBe("Cria-b");
  fireEvent.change(grupo("B-02 · Brisa").getByLabelText("Brinco"), { target: { value: "Cria-b-corrigida" } });
  const confirmar = await revisarPartos(1);
  expect(document.querySelectorAll("details > summary[aria-label]")).toHaveLength(1);
  expect(screen.getByLabelText("B-02 · Brisa", { selector: "summary" }).closest("details")?.textContent).toContain("Cria-b-corrigida");
  fireEvent.click(confirmar);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
  expect(fechar).toHaveBeenCalledTimes(1);
  expect(vi.mocked(registrarParto).mock.calls[2][0]).toEqual(vi.mocked(registrarParto).mock.calls[0][0]);
  expect(vi.mocked(registrarParto).mock.calls[3][0].chave).not.toBe(vi.mocked(registrarParto).mock.calls[1][0].chave);
});


it("concilia o recibo e a seleção após sucesso, recusa, resposta perdida e uma linha em branco", async () => {
  const api = await vi.importActual<typeof import("./api")>("./api");
  vi.mocked(reqV4).mockImplementation(api.reqV4);
  vi.mocked(registrarParto).mockImplementation(api.registrarParto);
  const itens = [...animais, { animalId: "d", brinco: "D-04", nome: "Flora" }]
    .map(({ animalId: id, brinco, nome }) => ({ id, brinco, nome, propriedade: { id: 1 } }));
  const gravados = new Map<string, PartoInput>();
  const pedidos: PartoInput[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.includes("/animais?")) return Response.json({ itens, total: itens.length });
    if (url.includes("/visitas/sugestoes?")) return Response.json({ animais: [], protocolosIatf: [] });
    if (!url.endsWith("/reproducao/partos")) throw new Error("Rota inesperada " + url);
    const parto: PartoInput = JSON.parse(String(init.body));
    pedidos.push(parto);
    if (parto.crias[0].brinco === "Cria-b") return Response.json({ error: "Brinco já cadastrado" }, { status: 422 });
    // A gravação de C terminou no servidor. Só a entrega do primeiro recibo falhou.
    if (!gravados.has(parto.chave)) {
      gravados.set(parto.chave, parto);
      if (parto.animalId === "c") throw new TypeError("Conexão interrompida");
    }
    return Response.json({ id: "p-" + parto.animalId, animalId: parto.animalId, data: parto.data }, { status: 201 });
  });
  try {
    render(<ListaManejoReprodutivo propriedadeId={1} podeLancar/>);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Marcar animais da página" }));
    fireEvent.click(screen.getByRole("button", { name: "Parto" }));
    await screen.findByRole("table", { name: "Registro de partos" });
    const ultima = grupo("C-03 · Estrela");
    await waitFor(() => expect(ultima.getByLabelText("Tentativa compatível")).toHaveProperty("value", "t-c"));
    colarCelulas(grupo("A-01 · Aurora").getByLabelText("Desfecho do parto"),
      "Fêmea viva\tCria-a\nMacho vivo\tCria-b\nFêmea viva\tCria-c");
    await revisarESalvar(3);
    const repetir = await screen.findByRole("button", { name: "Tentar novamente" });
    expect(grupo("A-01 · Aurora").getByText("Parto registrado")).toBeTruthy();
    expect(grupo("C-03 · Estrela").getByText("Conexão interrompida")).toBeTruthy();
    expect(gravados.size).toBe(2);
    fireEvent.click(repetir);
    await screen.findByRole("button", { name: "Revisar partos" });
    expect(pedidos[3]).toEqual(pedidos[2]);
    expect(gravados.size).toBe(2);
    fireEvent.change(grupo("B-02 · Brisa").getByLabelText("Brinco"), { target: { value: "Cria-b-nova" } });
    await revisarESalvar(1);
    const recibo = within(await screen.findByRole("region", { name: "Partos registrados" }));
    expect(recibo.getByText("3 partos registrados")).toBeTruthy();
    for (const a of animais) expect(recibo.getByText(a.brinco)).toBeTruthy();
    expect(pedidos.map(p => p.animalId)).toEqual(["a", "b", "c", "c", "b"]);
    expect(pedidos[4].chave).not.toBe(pedidos[1].chave);
    expect(pedidos[4].crias[0]).toMatchObject({ brinco: "Cria-b-nova", sexo: "M" });
    expect(gravados.size).toBe(3);
    expect(screen.getByText("1 marcada")).toBeTruthy();
    expect((await screen.findByRole("checkbox", { name: "Marcar D-04" })).getAttribute("aria-checked")).toBe("true");
  } finally {
    vi.unstubAllGlobals();
  }
}, 20000);

it("permite corrigir uma matriz quando o reenvio recebe recusa definitiva", async () => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new TypeError("Rede indisponível")).mockResolvedValueOnce({ id: "p-b", animalId: "b", data: "2026-12-19" }).mockRejectedValueOnce(new RebanhoApiError("Brinco inválido", 422));
  const salvos = await preencherDuas();
  await revisarESalvar(2);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() => expect(grupo("A-01 · Aurora").getByText("Brinco inválido")).toBeTruthy());
  expect(grupo("A-01 · Aurora").getByLabelText("Brinco")).toBeTruthy();
  expect(vi.mocked(registrarParto).mock.calls[2][0]).toEqual(vi.mocked(registrarParto).mock.calls[0][0]);
  vi.mocked(registrarParto).mockResolvedValueOnce({ id: "p-a", animalId: "a", data: "2026-12-19" });
  fireEvent.change(grupo("A-01 · Aurora").getByLabelText("Brinco"), { target: { value: "Cria-a-corrigida" } });
  await revisarESalvar(1);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  expect(vi.mocked(registrarParto).mock.calls[3][0].chave).not.toBe(vi.mocked(registrarParto).mock.calls[2][0].chave);
});

it("reconfere somente o parto recusado por mudança de previsão após uma queda de rede", async () => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new TypeError("Sem rede"))
    .mockResolvedValueOnce({ id: "p-b", animalId: "b", data: "2026-12-19" })
    .mockRejectedValueOnce(new RebanhoApiError("A previsão mudou", 409, "CONFLITO", "previsaoPartoConferida"))
    .mockResolvedValueOnce({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const salvos = await preencherDuas();
  await revisarESalvar(2);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
  vi.mocked(consultarContextoParto).mockClear().mockResolvedValueOnce({
    situacao: "GESTANTE", gestacao: { id: "g-a", tentativaId: "t-a", previsaoParto: "2026-12-20" },
    tentativas: [{ id: "t-a", data: "2026-03-01", tipo: "IA" }], lactacaoAnterior: null,
  });
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  const a = grupo("A-01 · Aurora");
  const tentativa = await a.findByLabelText("Tentativa compatível");
  await waitFor(() => expect(tentativa).toHaveProperty("disabled", false));
  expect(vi.mocked(consultarContextoParto).mock.calls.map(([id]) => id)).toEqual(["a"]);
  expect(a.getByLabelText("Brinco")).toHaveProperty("value", "Cria-a");
  expect(grupo("B-02 · Brisa").getByText("Parto registrado")).toBeTruthy();
  await alterarControle(tentativa, { target: { value: "t-a" } });
  await revisarESalvar(1);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  const pedidos = vi.mocked(registrarParto).mock.calls.map(([p]) => p);
  expect(pedidos.map(p => p.animalId)).toEqual(["a", "b", "a", "a"]);
  expect(pedidos[2]).toEqual(pedidos[0]);
  expect(pedidos[3].previsaoPartoConferida).toBe("2026-12-20");
  expect(pedidos[3].chave).not.toBe(pedidos[0].chave);
}, 20000);

it("permite limpar um desfecho marcado por engano sem criar parto", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const linha = grupo("A-01 · Aurora");
  await escolherDesfecho(linha, "M_VIVO");
  fireEvent.click(linha.getByRole("button", { name: "Limpar" }));
  expect(linha.getByText("Sem lançamento")).toBeTruthy();
  expect(linha.getByRole("textbox", { name: "Brinco" })).toHaveProperty("value", "");
  expect(botaoRevisar()).toHaveProperty("disabled", true);
  expect(registrarParto).not.toHaveBeenCalled();
});

it("o registro individual tem uma data e mantém campos opcionais editáveis sem abrir detalhes", async () => {
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const linha = grupo("A-01 · Aurora");
  expect(screen.getByRole("dialog", { name: "Registrar parto" }).getAttribute("data-acao")).toBe("parto");
  expect(screen.getByRole("textbox", { name: "Data do parto" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Alterar data" })).toBeNull();
  for (const nome of ["Brinco", "Nome da cria", "Peso ao nascer (kg)", "Observações do parto"]) {
    expect(await linha.findByRole("textbox", { name: nome })).toHaveProperty("disabled", false);
  }
  fireEvent.change(linha.getByRole("textbox", { name: "Brinco" }), { target: { value: "Cria-A" } });
  await escolherDesfecho(linha, "F_VIVA");
  expect(linha.getByRole("textbox", { name: "Brinco" })).toHaveProperty("value", "Cria-A");
  expect(linha.queryByRole("button", { name: /Detalhes de/ })).toBeNull();
  expect(linha.queryByRole("button", { name: "Pós-parto" })).toBeNull();
  expect(linha.getByRole("button", { name: "Adicionar cria" })).toBeTruthy();
  expect(linha.queryByRole("combobox", { name: "Quantidade de crias" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Revisar partos" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
  expect(linha.getByRole("textbox", { name: "Brinco" })).toHaveProperty("value", "Cria-A");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("uma edição sem desfecho habilita a revisão e mantém o foco na linha até corrigir", async () => {
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-b", animalId: "b", data: "2026-12-19" });
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const b = grupo("B-02 · Brisa");
  await b.findByRole("combobox", { name: "Desfecho do parto" });
  fireEvent.change(b.getByRole("textbox", { name: "Brinco" }), { target: { value: "Cria-b" } });
  expect(botaoRevisar()).toHaveProperty("disabled", false);
  fireEvent.click(botaoRevisar());
  await b.findByText("Escolha o desfecho do parto.");
  expect(screen.queryByRole("button", { name: "Salvar 1 parto" })).toBeNull();
  await waitFor(() => conferirFoco("B-02 · Brisa"));
  expect(registrarParto).not.toHaveBeenCalled();

  await escolherDesfecho(b, "F_VIVA");
  const confirmar = await revisarPartos(1);
  expect(screen.getByLabelText("B-02 · Brisa", { selector: "summary" }).closest("details")).toHaveProperty("open", true);
  fireEvent.click(confirmar);
  await waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(1));
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({ animalId: "b", desfecho: "NASCIMENTO", crias: [{ brinco: "Cria-b", sexo: "F", viva: true }] });
});

it("oferece ambos os sexos de natimorto e aborto, sem lotes nem finalidade para natimortos", async () => {
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const linha = grupo("A-01 · Aurora");
  for (const desfecho of ["F_NATIMORTA", "M_NATIMORTO"] as const) {
    await escolherDesfecho(linha, desfecho);
    expect(linha.getByRole("textbox", { name: "Brinco" })).toBeTruthy();
    expect(linha.queryByRole("combobox", { name: /Lote da cria/ })).toBeNull();
    expect(linha.queryByRole("combobox", { name: "Finalidade" })).toBeNull();
    expect(linha.queryByRole("textbox", { name: "Explicação do aborto" })).toBeNull();
  }
  await escolherDesfecho(linha, "ABORTO");
  fireEvent.change(linha.getByRole("textbox", { name: "Explicação do aborto" }), { target: { value: "Motivo informado" } });
  expect(linha.getByRole("combobox", { name: "Iniciar lactação após aborto" })).toBeTruthy();
  expect(linha.queryByRole("combobox", { name: /Lote da cria/ })).toBeNull();
  await escolherDesfecho(linha, "M_VIVO");
  expect(linha.getByRole("textbox", { name: "Observações do parto" })).toHaveProperty("value", "");
  expect(linha.queryByRole("combobox", { name: "Iniciar lactação após aborto" })).toBeNull();
  expect(linha.queryByRole("textbox", { name: "Explicação do aborto" })).toBeNull();
});

it("salva aborto com explicação e decisão de lactação, sem criar crias nem lançar matrizes vazias", async () => {
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-b", animalId: "b", data: "2026-12-19" });
  const onSalvo = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo}/>);
  const b = grupo("B-02 · Brisa");
  await escolherDesfecho(b, "ABORTO");
  fireEvent.change(b.getByRole("textbox", { name: "Explicação do aborto" }), { target: { value: "Motivo informado" } });
  await alterarControle(b.getByRole("combobox", { name: "Iniciar lactação após aborto" }), { target: { value: "NAO" } });
  await revisarESalvar(1);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["b"]));
  expect(registrarParto).toHaveBeenCalledTimes(1);
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({ animalId: "b", desfecho: "ABORTO", observacao: "Motivo informado", iniciarLactacao: false, crias: [] });
});

it("conserva nome e peso preenchidos antes do desfecho e envia valores decimais como números", async () => {
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: `p-${p.animalId}`, animalId: p.animalId, data: p.data }));
  const onSalvo = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo}/>);
  for (const [i, peso] of ["31,5", "32.75"].entries()) {
    const linha = grupo(`${animais[i].brinco} · ${animais[i].nome}`);
    fireEvent.change(await linha.findByRole("textbox", { name: "Nome da cria" }), { target: { value: `Cria ${i + 1}` } });
    fireEvent.change(linha.getByRole("textbox", { name: "Peso ao nascer (kg)" }), { target: { value: peso } });
    await escolherDesfecho(linha, i === 0 ? "F_VIVA" : "M_VIVO");
    fireEvent.change(linha.getByRole("textbox", { name: "Brinco" }), { target: { value: `CR-${i + 1}` } });
    fireEvent.blur(linha.getByRole("textbox", { name: "Peso ao nascer (kg)" }));
  }
  await revisarESalvar(2);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["a", "b"]));
  expect(vi.mocked(registrarParto).mock.calls.map(([p]) => p.crias[0])).toMatchObject([
    { nome: "Cria 1", brinco: "CR-1", pesoKg: 31.5 },
    { nome: "Cria 2", brinco: "CR-2", pesoKg: 32.75 },
  ]);
});

it("permite confirmar nascimento sem tentativa quando o contexto não oferece vínculo", async () => {
  vi.mocked(consultarContextoParto).mockResolvedValue({ situacao: "DESCONHECIDA", gestacao: null, tentativas: [], lactacaoAnterior: null });
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const onSalvo = vi.fn();
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo}/>);
  const linha = grupo("A-01 · Aurora");
  await escolherDesfecho(linha, "F_VIVA");
  await alterarControle(await linha.findByRole("combobox", { name: "Tentativa compatível" }), { target: { value: "sem-tentativa" } });
  fireEvent.change(linha.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar parto" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["a"]));
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({ animalId: "a", semTentativa: true });
});

it("bloqueia envio de data inválida sem aproveitar o dia anterior", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await escolherDesfecho(grupo("A-01 · Aurora"), "M_VIVO");
  const data = screen.getByRole("textbox", { name: "Data comum" });
  fireEvent.change(data, {target:{value:"31/02/2026"}});
  fireEvent.blur(data);
  fireEvent.click(botaoRevisar());
  expect(data).toHaveProperty("validity", expect.objectContaining({valid:false}));
  expect(registrarParto).not.toHaveBeenCalled();
});


it("revisa todas as páginas e volta para a mesma busca sem incluir matrizes em branco", async () => {
  const todas = Array.from({ length: 13 }, (_, i) => ({ animalId: String(i), brinco: "A-" + i }));
  render(<PlanilhaPartoColetivo animais={todas} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await escolherDesfecho(grupo("A-0"), "F_VIVA");
  fireEvent.click(screen.getByRole("button", { name: "Avançar página" }));
  await escolherDesfecho(grupo("A-12"), "M_VIVO");
  fireEvent.change(screen.getByLabelText("Buscar no grupo"), { target: { value: "A-12" } });
  await revisarPartos(2);
  expect(screen.getByText("11 linhas em branco serão ignoradas.")).toBeTruthy();
  expect(screen.getByLabelText("A-0", { selector: "summary" }).textContent).toContain("Fêmea viva");
  expect(screen.getByLabelText("A-12", { selector: "summary" }).textContent).toContain("Macho vivo");
  fireEvent.click(screen.getByRole("button", { name: "Voltar à planilha" }));
  expect(screen.getByLabelText("Buscar no grupo")).toHaveProperty("value", "A-12");
  expect(grupo("A-12").getByLabelText("Desfecho do parto")).toHaveProperty("value", "M_VIVO");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("volta à primeira matriz com erro mesmo em outra página do grupo", async () => {
  const todas = Array.from({ length: 13 }, (_, i) => ({ animalId: String(i), brinco: "A-" + i }));
  render(<PlanilhaPartoColetivo animais={todas} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  for (const brinco of ["A-0", "A-12"]) {
    const linha = grupo(brinco);
    await escolherDesfecho(linha, "M_VIVO");
    fireEvent.change(linha.getByLabelText("Brinco"), { target: { value: "Duplicado" } });
    if (brinco === "A-0") fireEvent.click(screen.getByRole("button", { name: "Avançar página" }));
  }
  fireEvent.click(botaoRevisar());
  await screen.findByText("Brinco duplicado repetido no grupo.");
  expect(screen.queryByRole("button", { name: "Salvar 2 partos" })).toBeNull();
  conferirFoco("A-0");
  fireEvent.click(screen.getByRole("button", { name: "Retirar A-0 da seleção" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retirar matriz" }));
  expect(grupo("A-12").queryByText("Brinco duplicado repetido no grupo.")).toBeNull();
  expect(grupo("A-12").getByLabelText("Brinco")).toHaveProperty("value", "Duplicado");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("mantém um cabeçalho de campos e abre o desfecho pelo Enter sem trocar de matriz", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const tabela = screen.getByRole("table", { name: "Registro de partos" }) as HTMLTableElement;
  expect(tabela.tHead?.rows).toHaveLength(1);
  expect(screen.queryByText(/O nascimento, inclusive de natimorto/)).toBeNull();
  const lista = await grupo("A-01 · Aurora").findByRole("combobox", { name: "Desfecho do parto" });
  const abrir = vi.fn();
  Object.defineProperty(lista, "showPicker", { value: abrir });
  act(() => lista.focus());
  expect(fireEvent.keyDown(lista, { key: "Enter" })).toBe(false);
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(lista);
  expect(screen.getByRole("columnheader", { name: "Desfecho do parto" }).hasAttribute("data-ativa")).toBe(true);
  expect(registrarParto).not.toHaveBeenCalled();
});

it("navega entre células vazias pelas setas e desce com Enter sem enviar o formulário", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  const b = grupo("B-02 · Brisa");
  const brinco = await a.findByRole("textbox", { name: "Brinco" }) as HTMLInputElement;
  act(() => brinco.focus());
  fireEvent.keyDown(brinco, { key: "ArrowRight" });
  const nome = a.getByRole("textbox", { name: "Nome da cria" });
  expect(document.activeElement).toBe(nome);
  fireEvent.keyDown(nome, { key: "ArrowLeft" });
  expect(document.activeElement).toBe(brinco);

  fireEvent.change(brinco, { target: { value: "CR-A" } });
  brinco.setSelectionRange(2, 2);
  expect(fireEvent.keyDown(brinco, { key: "ArrowRight" })).toBe(true);
  expect(document.activeElement).toBe(brinco);
  // O browser continua responsável pelo Tab e pela edição do cursor.
  expect(fireEvent.keyDown(brinco, { key: "Tab" })).toBe(true);
  fireEvent.keyDown(brinco, { key: "Enter" });
  const brincoB = b.getByRole("textbox", { name: "Brinco" });
  expect(document.activeElement).toBe(brincoB);
  fireEvent.keyDown(brincoB, { key: "Enter", shiftKey: true });
  expect(document.activeElement).toBe(brinco);
  expect(registrarParto).not.toHaveBeenCalled();
});

it("exige o desfecho de uma segunda cria e registra as duas no mesmo parto", async () => {
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const onSalvo = vi.fn();
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo}/>);
  const linha = grupo("A-01 · Aurora");
  await escolherDesfecho(linha, "F_VIVA");
  fireEvent.change(linha.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-01" } });
  fireEvent.click(linha.getByRole("button", { name: "Adicionar cria" }));
  const segundo = linha.getAllByRole("combobox", { name: "Desfecho do parto" })[1];
  expect(segundo).toHaveProperty("value", "");
  fireEvent.click(screen.getByRole("button", { name: "Salvar parto" }));
  await linha.findByText("Escolha o desfecho de cada cria ou remova a linha extra.");
  expect(registrarParto).not.toHaveBeenCalled();

  await alterarControle(segundo, { target: { value: "M_NATIMORTO" } });
  fireEvent.change(linha.getAllByRole("textbox", { name: "Brinco" })[1], { target: { value: "CR-02" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar parto" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["a"]));
  expect(registrarParto).toHaveBeenCalledTimes(1);
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({
    animalId: "a", desfecho: "NASCIMENTO",
    crias: [{ brinco: "CR-01", sexo: "F", viva: true }, { brinco: "CR-02", sexo: "M", viva: false }],
  });
});

it("exige data para peso da matriz com vírgula e envia ECC zero apenas na matriz preenchida", async () => {
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: `p-${p.animalId}`, animalId: p.animalId, data: p.data }));
  const onSalvo = await preencherDuas();
  const a = grupo("A-01 · Aurora");
  fireEvent.change(a.getByRole("textbox", { name: "Peso da matriz (kg)" }), { target: { value: "452,5" } });
  fireEvent.change(a.getByRole("textbox", { name: "ECC da matriz" }), { target: { value: "0" } });
  const data = a.getByRole("textbox", { name: "Data real da pesagem" });
  expect(data).toHaveProperty("required", true);
  fireEvent.click(botaoRevisar());
  expect(data).toHaveProperty("validity", expect.objectContaining({ valid: false }));
  expect(registrarParto).not.toHaveBeenCalled();

  fireEvent.change(data, { target: { value: "19/12/2026" } });
  fireEvent.blur(data);
  await revisarESalvar(2);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["a", "b"]));
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({
    animalId: "a", pesoMatriz: { acao: "REGISTRAR", pesoKg: 452.5, data: "2026-12-19" },
    escoreMatriz: { acao: "REGISTRAR", valor: 0 },
  });
  expect(vi.mocked(registrarParto).mock.calls[1][0]).toMatchObject({ animalId: "b" });
  expect(vi.mocked(registrarParto).mock.calls[1][0]).not.toHaveProperty("escoreMatriz");
  expect(vi.mocked(registrarParto).mock.calls[1][0]).not.toHaveProperty("pesoMatriz");
});

it("exige os horários da secagem e do parto na mesma data e só aceita secagem anterior", async () => {
  vi.mocked(consultarContextoParto).mockResolvedValue({
    situacao: "GESTANTE", gestacao: { id: "g-a", tentativaId: "t-a", previsaoParto: "2026-12-19" },
    tentativas: [{ id: "t-a", data: "2026-03-01", tipo: "IA" }],
    lactacaoAnterior: { id: "l-a", versao: 3, inicio: "2026-08-01", inicioHorario: null },
  });
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const onSalvo = vi.fn();
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo}/>);
  const linha = grupo("A-01 · Aurora");
  await escolherDesfecho(linha, "F_VIVA");
  fireEvent.change(linha.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-A" } });
  await alterarControle(await linha.findByRole("combobox", { name: "Secagem anterior" }), { target: { value: "SECAGEM_REAL" } });
  const data = linha.getByRole("textbox", { name: "Data real da secagem" });
  fireEvent.change(data, { target: { value: "19/12/2026" } });
  fireEvent.blur(data);
  fireEvent.change(linha.getByRole("textbox", { name: "Motivo da secagem" }), { target: { value: "Secagem antes do parto" } });
  const horaSecagem = linha.getByLabelText("Hora da secagem");
  const horaParto = linha.getByLabelText("Hora do parto");
  const erro = "Na mesma data, informe os dois horários. A secagem deve ocorrer antes do parto.";
  const salvar = () => fireEvent.click(screen.getByRole("button", { name: "Salvar parto" }));

  salvar();
  await linha.findByText(erro);
  expect(registrarParto).not.toHaveBeenCalled();
  fireEvent.change(horaSecagem, { target: { value: "10:00" } });
  salvar();
  await linha.findByText(erro);
  expect(registrarParto).not.toHaveBeenCalled();
  fireEvent.change(horaParto, { target: { value: "09:00" } });
  salvar();
  await linha.findByText(erro);
  expect(registrarParto).not.toHaveBeenCalled();

  fireEvent.change(horaSecagem, { target: { value: "07:00" } });
  salvar();
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["a"]));
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({
    data: "2026-12-19", ocorridoEm: "2026-12-19T12:00:00.000Z", horarioEstimado: false,
    lactacaoAnterior: { id: "l-a", versaoEsperada: 3, decisao: "SECAGEM_REAL", data: "2026-12-19", horario: "07:00", motivo: "Secagem antes do parto", propriedadeId: 1 },
  });
});

it("preserva a cria digitada e seu peso ao conciliar outra já cadastrada", async () => {
  vi.mocked(listarPartosDeclarados).mockResolvedValue([{
    id: "declarada", versao: 1, propriedadeId: 1, referencia: "2026-12-19", saldoAnterior: "ADICIONAL",
    nascimentoEstimado: false, criadoEm: "2026-12-19", fonteData: "DECLARADA",
    crias: [{ animalId: "x", cria: { id: "x", sexo: "F", brinco: "CR-X", nome: null, dataNascimento: "2026-12-19", nascimentoEstimado: false } }],
  }]);
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-a", animalId: "a", data: "2026-12-19" });
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const linha = grupo("A-01 · Aurora");
  await escolherDesfecho(linha, "M_VIVO");
  fireEvent.change(linha.getByLabelText("Brinco"), { target: { value: "CR-A" } });
  fireEvent.change(linha.getByLabelText("Peso ao nascer (kg)"), { target: { value: "32,5" } });
  const declaracao = await linha.findByLabelText("Declaração do mesmo parto");
  await alterarControle(declaracao, { target: { value: "declarada" } });
  fireEvent.change(linha.getAllByLabelText("Peso ao nascer (kg)")[0], { target: { value: "30" } });
  await alterarControle(declaracao, { target: { value: "sem-declaracao" } });
  await alterarControle(declaracao, { target: { value: "declarada" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar parto" }));
  await waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(1));
  expect(vi.mocked(registrarParto).mock.calls[0][0].crias).toMatchObject([
    { animalExistenteId: "x", pesoKg: 30, sexo: "F" },
    { brinco: "CR-A", pesoKg: 32.5, sexo: "M" },
  ]);
});

it("volta a ignorar a linha quando os únicos textos digitados são apagados", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const nome = await grupo("A-01 · Aurora").findByLabelText("Nome da cria");
  fireEvent.change(nome, { target: { value: "Ametista" } });
  expect(botaoRevisar()).toHaveProperty("disabled", false);
  fireEvent.change(nome, { target: { value: "   " } });
  expect(botaoRevisar()).toHaveProperty("disabled", true);
});

function copiarCelula(campo: HTMLElement) {
  act(() => campo.focus());
  const setData = vi.fn();
  fireEvent.copy(campo, { clipboardData: { setData } });
  return setData;
}

function colarCelulas(campo: HTMLElement, texto: string) {
  act(() => campo.focus());
  const getData = vi.fn((tipo: string) => tipo === "text/plain" ? texto : "");
  fireEvent.paste(campo, { clipboardData: { getData, types: ["text/plain"] } });
  return getData;
}

function valoresCria(linha: ReturnType<typeof grupo>) {
  return {
    desfecho: (linha.getByRole("combobox", { name: "Desfecho do parto" }) as HTMLSelectElement).value,
    brinco: (linha.getByRole("textbox", { name: "Brinco" }) as HTMLInputElement).value,
    nome: (linha.getByRole("textbox", { name: "Nome da cria" }) as HTMLInputElement).value,
    peso: (linha.getByRole("textbox", { name: "Peso ao nascer (kg)" }) as HTMLInputElement).value,
  };
}

it("copia o rótulo visível do desfecho e cola na mesma coluna de outra matriz", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  const b = grupo("B-02 · Brisa");
  await escolherDesfecho(a, "F_VIVA");
  fireEvent.change(a.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-A" } });
  const setData = copiarCelula(a.getByRole("combobox", { name: "Desfecho do parto" }));
  expect(setData).toHaveBeenCalledWith("text/plain", "Fêmea viva");

  const textoCopiado = setData.mock.calls.find(([tipo]) => tipo === "text/plain")![1] as string;
  const getData = colarCelulas(b.getByRole("combobox", { name: "Desfecho do parto" }), textoCopiado);
  expect(getData).toHaveBeenCalledWith("text/plain");
  await waitFor(() => expect(valoresCria(b)).toEqual({ desfecho: "F_VIVA", brinco: "", nome: "", peso: "" }));
  expect(valoresCria(a).brinco).toBe("CR-A");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("cola um bloco do Excel em duas matrizes e envia as crias com os vínculos próprios", async () => {
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: `p-${p.animalId}`, animalId: p.animalId, data: p.data }));
  const onSalvo = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={onSalvo}/>);
  const a = grupo("A-01 · Aurora");
  const b = grupo("B-02 · Brisa");
  await waitFor(() => {
    expect(a.getByRole("combobox", { name: "Tentativa compatível" })).toHaveProperty("value", "t-a");
    expect(b.getByRole("combobox", { name: "Tentativa compatível" })).toHaveProperty("value", "t-b");
  });
  colarCelulas(a.getByRole("combobox", { name: "Desfecho do parto" }), "Fêmea viva\tCR-11\tLuma\t31,5\r\nMacho vivo\tCR-12\tSol\t32,75\r\n");

  await waitFor(() => expect(valoresCria(b)).toEqual({ desfecho: "M_VIVO", brinco: "CR-12", nome: "Sol", peso: "32,75" }));
  expect(valoresCria(a)).toEqual({ desfecho: "F_VIVA", brinco: "CR-11", nome: "Luma", peso: "31,5" });
  expect(grupo("C-03 · Estrela").getByText("Sem lançamento")).toBeTruthy();
  await revisarESalvar(2);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(["a", "b"]));
  expect(vi.mocked(registrarParto).mock.calls.map(([p]) => p)).toMatchObject([
    { animalId: "a", gestacaoId: "g-a", tentativaConfirmadaId: "t-a", crias: [{ brinco: "CR-11", nome: "Luma", sexo: "F", viva: true, pesoKg: 31.5 }] },
    { animalId: "b", gestacaoId: "g-b", tentativaConfirmadaId: "t-b", crias: [{ brinco: "CR-12", nome: "Sol", sexo: "M", viva: true, pesoKg: 32.75 }] },
  ]);
});

it("recusa o bloco inteiro quando uma opção é inválida, mesmo depois de uma linha válida", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  const b = grupo("B-02 · Brisa");
  await escolherDesfecho(a, "M_VIVO");
  fireEvent.change(a.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-A" } });
  fireEvent.change(a.getByRole("textbox", { name: "Nome da cria" }), { target: { value: "Original A" } });
  fireEvent.change(b.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-B" } });
  const antes = [valoresCria(a), valoresCria(b)];
  colarCelulas(a.getByRole("combobox", { name: "Desfecho do parto" }), "Fêmea viva\tALTERADA-A\tNova A\t30,5\nOpção inexistente\tALTERADA-B\tNova B\t32");
  expect([valoresCria(a), valoresCria(b)]).toEqual(antes);
  expect(screen.getByRole("alert").textContent).toContain("B-02 · Brisa · Desfecho do parto");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("desfaz uma colagem válida e recupera todos os valores anteriores do bloco", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  const b = grupo("B-02 · Brisa");
  await escolherDesfecho(a, "M_VIVO");
  fireEvent.change(a.getByRole("textbox", { name: "Brinco" }), { target: { value: "CR-A" } });
  fireEvent.change(a.getByRole("textbox", { name: "Peso ao nascer (kg)" }), { target: { value: "28,5" } });
  const antes = [valoresCria(a), valoresCria(b)];
  colarCelulas(a.getByRole("combobox", { name: "Desfecho do parto" }), "Fêmea viva\tNOVA-A\tMar\t30,5\nMacho vivo\tNOVA-B\tSol\t32");
  await waitFor(() => expect(valoresCria(a).brinco).toBe("NOVA-A"));
  expect(valoresCria(b).brinco).toBe("NOVA-B");

  fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
  await waitFor(() => expect([valoresCria(a), valoresCria(b)]).toEqual(antes));
  expect(botaoRevisar()).toHaveProperty("disabled", false);
  expect(registrarParto).not.toHaveBeenCalled();
});

it("arrasta o desfecho pela coluna, preserva os outros campos e desfaz sem enviar", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const [a, b, c] = animais.map(m => grupo(m.brinco + " · " + m.nome));
  await escolherDesfecho(a, "F_VIVA");
  await escolherDesfecho(b, "M_VIVO");
  fireEvent.change(b.getByLabelText("Brinco"), { target: { value: "BR-12" } });
  const origem = a.getByLabelText("Desfecho do parto");
  act(() => origem.focus());
  const alca = await screen.findByRole("button", { name: "Arrastar para preencher" });
  Object.assign(alca, { setPointerCapture: vi.fn() });
  for (const [i, matriz] of [a, b, c].entries()) {
    const linha = matriz.getByLabelText("Brinco").closest("tr")!;
    vi.spyOn(linha, "getBoundingClientRect").mockReturnValue({ bottom: (i + 1) * 50 } as DOMRect);
  }
  const ponteiro = (evento: string, clientY: number) => fireEvent(alca, new MouseEvent(evento, { bubbles: true, clientY }));
  ponteiro("pointerdown", 48);
  ponteiro("pointermove", 132);
  expect(screen.getByText("Preencher 2 células")).toBeTruthy();
  expect(valoresCria(c).desfecho).toBe("");
  ponteiro("pointerup", 132);
  expect(valoresCria(b)).toMatchObject({ desfecho: "F_VIVA", brinco: "BR-12" });
  expect(valoresCria(c).desfecho).toBe("F_VIVA");
  fireEvent.keyDown(origem, { key: "z", metaKey: true });
  expect(valoresCria(b)).toMatchObject({ desfecho: "M_VIVO", brinco: "BR-12" });
  expect(valoresCria(c).desfecho).toBe("");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("preserva células em branco e vínculos individuais ao colar até a coluna de hora", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const b = grupo("B-02 · Brisa");
  await waitFor(() => expect(b.getByLabelText("Tentativa compatível")).toHaveProperty("value", "t-b"));
  fireEvent.change(b.getByLabelText("Brinco"), { target: { value: "BR-12" } });
  colarCelulas(b.getByLabelText("Desfecho do parto"), "Fêmea viva\t\tLua\t33,7\tLeite\tSem lote\tIA · 15/03/2026\t19/12/2026\t11:45\tSim");
  expect(valoresCria(b)).toMatchObject({ brinco: "BR-12", nome: "Lua", peso: "33,7" });
  expect(b.getByLabelText("Tentativa compatível")).toHaveProperty("value", "t-b");
  expect(b.getByLabelText("Hora do parto")).toHaveProperty("value", "11:45");
  expect(b.getByLabelText("Horário estimado")).toHaveProperty("value", "SIM");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("recusa colagem além da última linha visível sem aplicar a primeira célula", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const c = grupo("C-03 · Estrela");
  colarCelulas(c.getByLabelText("Brinco"), "Cria-1\nCria-2");
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("ultrapassa"));
  expect(c.getByLabelText("Brinco")).toHaveProperty("value", "");
  expect(botaoRevisar()).toHaveProperty("disabled", true);
});

it("abre o coletivo na página e protege alterações ao voltar ou mudar de sítio", async () => {
  const fechar = vi.fn(), trocar = vi.fn();
  render(<PlanilhaPartoColetivo animais={[animais[0]]} propriedadeId={1} onFechar={fechar} onSalvo={vi.fn()}/>);
  const pagina = within(screen.getByRole("region", { name: "Registrar partos" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(pagina.getByRole("heading", { name: "Registrar partos" })).toBe(document.activeElement);
  expect(pagina.getByLabelText("Data comum")).toBeTruthy();
  const a = grupo("A-01 · Aurora");
  expect(a.queryByText("Em branco")).toBeNull();
  expect(pagina.getByRole("columnheader", { name: "Status" })).toHaveProperty("cellIndex", 1);
  expect(pagina.getByRole("columnheader", { name: "Crias" })).toHaveProperty("cellIndex", 2);
  expect(a.queryByRole("button", { name: "Adicionar cria" })).toBeNull();
  await escolherDesfecho(a, "F_VIVA");
  expect(await a.findByText("Pronto")).toBeTruthy();
  const sair = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(sair);
  expect(sair.defaultPrevented).toBe(true);
  act(() => { void executarComGuardaNavegacao(trocar, "troca-sitio"); });
  fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(trocar).not.toHaveBeenCalled();
  expect(valoresCria(a).desfecho).toBe("F_VIVA");
  expect(pagina.queryByRole("button", { name: "Voltar à lista" })).toBeNull();
  fireEvent.click(pagina.getByRole("button", { name: "Voltar aos animais" }));
  fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
  await waitFor(() => expect(fechar).toHaveBeenCalledTimes(1));
  expect(registrarParto).not.toHaveBeenCalled();
});

it("retorna à consulta sem pedir descarte quando todas as linhas estão vazias", async () => {
  const fechar = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={fechar} onSalvo={vi.fn()}/>);
  await waitFor(() => expect(grupo("A-01 · Aurora").getByLabelText("Tentativa compatível")).toHaveProperty("value","t-a"));
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos animais" }));
  expect(fechar).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("bloqueia a troca de tela durante o envio coletivo", async () => {
  let confirmar!: () => void;
  vi.mocked(registrarParto).mockImplementation(p => new Promise(resolve => {
    confirmar = () => resolve({ id: "p-a", animalId: p.animalId, data: p.data });
  }));
  const fechar = vi.fn(), trocar = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={fechar} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  await escolherDesfecho(a, "F_VIVA");
  await a.findByText("Pronto");
  await revisarESalvar(1);
  await waitFor(() => expect(registrarParto).toHaveBeenCalledOnce());
  await act(async () => { await executarComGuardaNavegacao(trocar); });
  expect(trocar).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Voltar à planilha" })).toHaveProperty("disabled", true);
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => confirmar());
  expect(fechar).toHaveBeenCalledOnce();
});

it("mantém a edição ao cancelar a volta pelo histórico e libera uma única navegação ao descartar", async () => {
  const navegou = vi.fn();
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=ciclos");
  window.addEventListener("popstate", navegou);
  try {
    render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
    const a = grupo("A-01 · Aurora");
    await escolherDesfecho(a, "M_VIVO");
    const voltar = () => {
      window.history.pushState(null, "", "/pecuaria/reproducao?rotina=agenda");
      fireEvent(window, new PopStateEvent("popstate"));
    };
    voltar();
    fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(location.search).toBe("?rotina=ciclos"));
    expect(navegou).not.toHaveBeenCalled();
    expect(valoresCria(a).desfecho).toBe("M_VIVO");
    voltar();
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(navegou).toHaveBeenCalledTimes(1));
    expect(location.search).toBe("?rotina=agenda");
  } finally {
    window.removeEventListener("popstate", navegou);
    window.history.replaceState(null, "", "/");
  }
});

it.each(["{", "null", "{}", '{"id":"p-b","animalId":"b"}'])("preserva o envio sem recibo da matriz e repete só a chave pendente (%s)", async corpo => {
  const api = await vi.importActual<typeof import("./api")>("./api");
  vi.mocked(registrarParto).mockImplementation(api.registrarParto);
  const resposta = (id: string) => new Response(JSON.stringify({ id: "p-" + id, animalId: id, data: "2026-12-19" }), { status: 201 });
  const servidor = vi.fn()
    .mockResolvedValueOnce(new Response(corpo, { status: 201 }))
    .mockResolvedValueOnce(resposta("b"))
    .mockResolvedValueOnce(resposta("a"));
  vi.stubGlobal("fetch", servidor);
  try {
    const salvos = await preencherDuas();
    await revisarESalvar(2);
    await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
    const mensagem = corpo === "{"
      ? "A confirmação ficou incompleta. Consulte o registro antes de repetir a operação."
      : "Não foi possível confirmar o parto desta matriz. Tente novamente para conferir o envio.";
    expect(grupo("A-01 · Aurora").getByText(mensagem)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(salvos).toHaveBeenLastCalledWith(["a"]));
    expect(servidor).toHaveBeenCalledTimes(3);
    expect(servidor.mock.calls[2][1].body).toBe(servidor.mock.calls[0][1].body);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("protege o registro individual no histórico, no recarregamento e ao cancelar o modal", async () => {
  const fechar = vi.fn();
  const navegou = vi.fn();
  window.addEventListener("popstate", navegou);
  try {
    render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={fechar} onSalvo={vi.fn()}/>);
    const a = grupo("A-01 · Aurora");
    await escolherDesfecho(a, "F_VIVA");
    const recarregar = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(recarregar);
    expect(recarregar.defaultPrevented).toBe(true);
    fireEvent(window, new PopStateEvent("popstate"));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(valoresCria(a).desfecho).toBe("F_VIVA"));
    expect(navegou).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(fechar).toHaveBeenCalledTimes(1));
    expect(registrarParto).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener("popstate", navegou);
  }
});

it("mostra o parto do dia sem bloquear um novo lançamento e envia apenas a linha iniciada", async () => {
  const partosNaData = [{ id: "anterior", versao: 2, comLactacao: true }];
  vi.mocked(consultarContextoParto).mockResolvedValueOnce({ situacao: "VAZIA", gestacao: null, tentativas: [], lactacaoAnterior: null, partosNaData });
  vi.mocked(registrarParto).mockResolvedValue({ id: "novo", animalId: "a", data: "2026-12-19" });
  const salvo = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={salvo}/>);
  const linha = grupo("A-01 · Aurora");
  expect(await linha.findByText(/Já há um parto registrado em 19\/12\/2026.+A lactação será mantida/)).toBeTruthy();
  fireEvent.click(linha.getByRole("button", { name: "Aviso de A-01" }));
  expect((await screen.findByRole("link", { name: /Ver parto/ })).getAttribute("href")).toBe("/pecuaria/reproducao/partos/anterior?sitio=1");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByText("Repetir consulta")).toBeNull();
  await escolherDesfecho(linha, "ABORTO");
  expect(linha.getByText("Lactação mantida")).toBeTruthy();
  await escolherDesfecho(linha, "F_VIVA");
  await alterarControle(linha.getByRole("combobox", { name: "Tentativa compatível" }), { target: { value: "sem-tentativa" } });
  const confirmar = await revisarPartos(1);
  const detalhes = screen.getByLabelText("A-01 · Aurora", { selector: "summary" }).closest("details")!;
  expect(detalhes.open).toBe(true);
  expect(within(detalhes).getByRole("region", { name: "Conferência de parto" }).textContent).toContain("Manter a lactação iniciada nesta data");
  fireEvent.click(confirmar);
  await waitFor(() => expect(salvo).toHaveBeenCalledWith(["a"]));
  expect(registrarParto).toHaveBeenCalledTimes(1);
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({
    animalId: "a", semTentativa: true, lactacaoAnterior: null, partosConferidosNaData: partosNaData,
  });
});

it("avisa sobre parto recente e previsão distante apenas nas matrizes correspondentes", async () => {
  vi.mocked(consultarContextoParto)
    .mockResolvedValueOnce({ situacao: "VAZIA", gestacao: null, tentativas: [], ultimoPartoEm: "2026-11-19" })
    .mockResolvedValueOnce({ situacao: "GESTANTE", gestacao: { id: "g", tentativaId: "t", previsaoParto: "2027-01-19" }, tentativas: [] });
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  expect(await grupo("A-01 · Aurora").findByText(/Parto recente em 19\/11\/2026/)).toBeTruthy();
  expect(await grupo("B-02 · Brisa").findByText(/31 dias antes da previsão de 19\/01\/2027/)).toBeTruthy();
  expect(grupo("C-03 · Estrela").queryByText(/Parto recente|dias antes/)).toBeNull();
});

it("oferece repetir consulta para falha de rede e não para data que exige correção", async () => {
  vi.mocked(consultarContextoParto)
    .mockRejectedValueOnce(new TypeError("Falha de conexão"))
    .mockRejectedValueOnce(new RebanhoApiError("Confira a data de entrada da matriz", 422));
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  const b = grupo("B-02 · Brisa");
  expect(await b.findByText("Confira a data de entrada da matriz")).toBeTruthy();
  expect(b.queryByText("Repetir consulta")).toBeNull();
  const pendencia = a.getByRole("button", { name: "Pendência de A-01" });
  fireEvent.click(pendencia, { detail: 0 });
  const repetir = await screen.findByRole("button", { name: "Repetir consulta" });
  await waitFor(() => expect(document.activeElement).toBe(repetir));
  fireEvent.click(repetir);
  await waitFor(() => expect(a.getByLabelText("Tentativa compatível")).toHaveProperty("value", "t-a"));
  expect(a.queryByText("Falha de conexão")).toBeNull();
});

it("deixa o primeiro Escape para a lista nativa sem descartar o parto individual", async () => {
  const fechar = vi.fn();
  render(<ModalPartoManejo animais={[animais[0]]} propriedadeId={1} onFechar={fechar} onSalvo={vi.fn()}/>);
  const lista = await grupo("A-01 · Aurora").findByRole("combobox", { name: "Desfecho do parto" });
  fireEvent.keyDown(within(lista).getByRole("option", { name: "Fêmea viva" }), { key: "Escape" });
  expect(fechar).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "Registrar parto" })).toBeTruthy();
  fireEvent.keyDown(lista, { key: "Escape" });
  await waitFor(() => expect(fechar).toHaveBeenCalledTimes(1));
});

it("explica a pendência na coluna Status sem ocupar uma linha adicional", async () => {
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const a = grupo("A-01 · Aurora");
  fireEvent.change(await a.findByLabelText("Brinco"), { target: { value: "F123" } });
  const botao = await a.findByRole("button", { name: "Pendência de A-01" });
  expect(a.getAllByRole("row")).toHaveLength(1);
  expect(botao.closest("td")?.cellIndex).toBe(1);
  fireEvent.click(botao, { detail: 1 });
  const balao = await screen.findByRole("dialog", { name: "Pendência de A-01" });
  expect(balao.textContent).toContain("Escolha o desfecho do parto.");
  expect(within(balao).getByRole("button", { name: "Retirar da seleção" })).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pendência de A-01" })).toBeNull());
});

it("permite cancelar e confirmar a retirada pela pendência sem alterar as outras matrizes", async () => {
  const retirar = vi.fn(), fechar = vi.fn(), salvo = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={fechar} onSalvo={salvo} onRetirar={retirar}/>);
  const a = grupo("A-01 · Aurora");
  fireEvent.change(await a.findByLabelText("Brinco"), { target: { value: "F123" } });
  const b = grupo("B-02 · Brisa");
  await escolherDesfecho(b, "M_VIVO");
  fireEvent.change(b.getByLabelText("Brinco"), { target: { value: "M456" } });

  async function pedirRetirada() {
    fireEvent.click(await a.findByRole("button", { name: "Pendência de A-01" }), { detail: 1 });
    const pendencia = await screen.findByRole("dialog", { name: "Pendência de A-01" });
    fireEvent.click(within(pendencia).getByRole("button", { name: "Retirar da seleção" }));
    return within(await screen.findByRole("dialog", { name: "Retirar matriz da seleção?" }));
  }

  const primeira = await pedirRetirada();
  fireEvent.click(primeira.getByRole("button", { name: "Manter na planilha" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Retirar matriz da seleção?" })).toBeNull());
  expect(retirar).not.toHaveBeenCalled();
  expect(valoresCria(a).brinco).toBe("F123");
  expect(valoresCria(b)).toMatchObject({ desfecho: "M_VIVO", brinco: "M456" });

  const segunda = await pedirRetirada();
  fireEvent.click(segunda.getByRole("button", { name: "Retirar matriz" }));
  expect(retirar).toHaveBeenCalledTimes(1);
  expect(retirar).toHaveBeenCalledWith("a");
  expect(screen.queryByRole("rowgroup", { name: "A-01 · Aurora" })).toBeNull();
  expect(valoresCria(grupo("B-02 · Brisa"))).toMatchObject({ desfecho: "M_VIVO", brinco: "M456" });
  expect(grupo("C-03 · Estrela").getByText("Sem lançamento")).toBeTruthy();
  expect(botaoRevisar()).toBeTruthy();
  expect(registrarParto).not.toHaveBeenCalled();
  expect(salvo).not.toHaveBeenCalled();
  expect(fechar).not.toHaveBeenCalled();
});

it("retira só a matriz confirmada após colagem e mantém os outros registros e as colunas de gêmeos", async () => {
  const retirar = vi.fn(), salvo = vi.fn();
  vi.mocked(registrarParto).mockImplementation(async p => ({ id: "salvo", animalId: p.animalId, data: p.data }));
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={salvo} onRetirar={retirar}/>);
  const a = grupo("A-01 · Aurora");
  await waitFor(() => expect(a.getByLabelText("Tentativa compatível")).toHaveProperty("value", "t-a"));
  colarCelulas(a.getByLabelText("Desfecho do parto"), "Fêmea viva\tF1\nMacho vivo\tM2");
  const botao = await a.findByRole("button", { name: "Retirar A-01 da seleção" });
  fireEvent.click(botao);
  fireEvent.click(await screen.findByRole("button", { name: "Manter na planilha" }));
  expect(retirar).not.toHaveBeenCalled();
  expect(valoresCria(a).brinco).toBe("F1");
  fireEvent.click(botao);
  fireEvent.click(await screen.findByRole("button", { name: "Retirar matriz" }));
  expect(retirar).toHaveBeenCalledWith("a");
  expect(screen.queryByRole("rowgroup", { name: "A-01 · Aurora" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  const b = grupo("B-02 · Brisa");
  expect(valoresCria(b).brinco).toBe("M2");
  const quantidade = b.getByRole("combobox", { name: "Quantidade de crias" });
  expect(quantidade.closest("td")?.cellIndex).toBe(2);
  expect(quantidade).toHaveProperty("value", "1");
  expect(within(quantidade).getAllByRole("option").map(o => (o as HTMLOptionElement).value).filter(Boolean))
    .toEqual(Array.from({ length: 10 }, (_, i) => String(i + 1)));
  await alterarControle(quantidade, { target: { value: "2" } });
  const crias = b.getAllByLabelText("Desfecho do parto");
  expect(crias.map(c => c.closest("td")?.cellIndex)).toEqual([3, 3]);
  await alterarControle(crias[1], { target: { value: "F_VIVA" } });
  await revisarESalvar(1);
  await waitFor(() => expect(salvo).toHaveBeenCalledWith(["b"]));
  expect(registrarParto).toHaveBeenCalledTimes(1);
  expect(vi.mocked(registrarParto).mock.calls[0][0].crias).toHaveLength(2);
});

it("mantém o foco da busca ao zerar os resultados e ao voltar a exibir matrizes", async () => {
  const todas = Array.from({ length: 13 }, (_, i) => ({ animalId: String(i), brinco: "V-" + i }));
  render(<PlanilhaPartoColetivo animais={todas} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  const busca = screen.getByLabelText("Buscar no grupo");
  act(() => busca.focus());
  fireEvent.change(busca, { target: { value: "V-999" } });
  expect(screen.getByText(/Nenhuma matriz encontrada/)).toBeTruthy();
  expect(document.activeElement).toBe(busca);
  fireEvent.change(busca, { target: { value: "V-9" } });
  expect(await screen.findByRole("rowgroup", { name: "V-9" })).toBeTruthy();
  expect(document.activeElement).toBe(busca);
});

it("ao retirar a única matriz da segunda página volta à anterior sem perder o rascunho", async () => {
  const todas = Array.from({ length: 13 }, (_, i) => ({ animalId: String(i), brinco: "V-" + i }));
  const retirar = vi.fn();
  render(<PlanilhaPartoColetivo animais={todas} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} onRetirar={retirar}/>);
  await escolherDesfecho(grupo("V-0"), "M_VIVO");
  fireEvent.click(screen.getByRole("button", { name: "Avançar página" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retirar V-12 da seleção" }));
  expect(retirar).toHaveBeenCalledWith("12");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByLabelText("Buscar no grupo")).toBeNull();
  expect(grupo("V-0").getByLabelText("Desfecho do parto")).toHaveProperty("value", "M_VIVO");
  expect(registrarParto).not.toHaveBeenCalled();
});

it.each([408, 429])("conserva a chave no HTTP %s e repete somente o envio congelado apesar de outra data inválida", async status => {
  vi.mocked(registrarParto)
    .mockRejectedValueOnce(new RebanhoApiError("Envio sem confirmação", status))
    .mockResolvedValueOnce({ id: "p-b", animalId: "b", data: "2026-12-19" })
    .mockResolvedValueOnce({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const fechar = vi.fn();
  const salvos = await preencherDuas(vi.fn(), fechar);
  await revisarESalvar(2);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
  const c = grupo("C-03 · Estrela");
  await escolherDesfecho(c, "F_VIVA");
  const data = c.getByLabelText("Data desta matriz");
  fireEvent.change(data, { target: { value: "32/12/2026" } });
  expect(data.matches(":invalid")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  expect(vi.mocked(registrarParto).mock.calls.map(([p]) => p.animalId)).toEqual(["a", "b", "a"]);
  expect(vi.mocked(registrarParto).mock.calls[2][0]).toEqual(vi.mocked(registrarParto).mock.calls[0][0]);
  expect(fechar).not.toHaveBeenCalled();
  expect(c.getByLabelText("Desfecho do parto")).toHaveProperty("value", "F_VIVA");
  expect(data).toHaveProperty("value", "32/12/2026");
});

it("confere a genética da TE e mantém protegidos os dados da tentativa de outro sítio", async () => {
  vi.mocked(consultarContextoParto)
    .mockResolvedValueOnce({ situacao: "GESTANTE", gestacao: { id: "g-a", tentativaId: "t-a", previsaoParto: "2026-12-19" }, lactacaoAnterior: null,
      tentativas: [{ id: "t-a", tipo: "TE", data: "2026-03-01", origemMaterial: "ESTOQUE", geneticaSnapshot: {
        mae: { id: "d", nome: "Doadora", externo: true }, pai: { id: "p", nome: "Touro", externo: true },
        material: { id: "m", tipo: "EMBRIAO", nome: "Embrião A", nomeProduto: "Embriões", produtoId: "prod", partida: { codigo: "L123" } },
      } }] })
    .mockResolvedValueOnce({ situacao: "GESTANTE", gestacao: { id: "g-b", tentativaId: "origem", previsaoParto: "2026-12-19" }, lactacaoAnterior: null,
      tentativas: [], tentativaVinculadaForaDoSitio: true });
  await preencherDuas();
  await revisarPartos(2);
  const a = screen.getByLabelText("A-01 · Aurora", { selector: "summary" }).closest("details")!;
  const b = screen.getByLabelText("B-02 · Brisa", { selector: "summary" }).closest("details")!;
  expect(a.textContent).toContain("Mãe genéticaDoadora");
  expect(a.textContent).toContain("Pai genéticoTouro");
  expect(a.textContent).toContain("ReceptoraA-01 · Aurora");
  expect(a.textContent).toContain("Material do catálogoEmbrião A");
  expect(a.textContent).toContain("Produto utilizadoEmbriões · L123");
  expect(b.textContent).toContain("Tentativa de outro sítio");
  expect(b.textContent).not.toContain("Mãe genética");
  expect(b.textContent).not.toContain("Doadora");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("encontra uma matriz pelo nome sem acento no filtro da planilha", async () => {
  const todas = Array.from({ length: 13 }, (_, i) => ({ animalId: String(i), brinco: "V-" + i, nome: i === 12 ? "Dália" : "Vaca " + i }));
  render(<PlanilhaPartoColetivo animais={todas} propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText("Buscar no grupo"), { target: { value: "DALIA" } });
  expect(await screen.findByRole("rowgroup", { name: "V-12 · Dália" })).toBeTruthy();
  expect(screen.queryByRole("rowgroup", { name: "V-0 · Vaca 0" })).toBeNull();
});


it("ignora o seletor de Bezerreiro das linhas vazias quando o destino precisa ser conferido", async () => {
  vi.mocked(useSugestaoBezerreiro).mockReturnValue({ perfis: [], carregando: false, erro: "Consulta indisponível", tentar: vi.fn() });
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const salvos = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={salvos}/>);
  const a = grupo("A-01 · Aurora");
  await escolherDesfecho(a, "F_VIVA");
  expect(a.getByLabelText("Lote da cria").getAttribute("aria-required")).toBe("true");
  const b = grupo("B-02 · Brisa");
  expect(b.getByLabelText("Lote da cria").getAttribute("aria-required")).toBe("false");
  await alterarControle(a.getByLabelText("Lote da cria"), { target: { value: "sem-lote" } });
  await revisarESalvar(1);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  expect(registrarParto).toHaveBeenCalledTimes(1);
});


it("ignora declaração e lactação anterior das matrizes sem lançamento", async () => {
  vi.mocked(listarPartosDeclarados).mockImplementation(async id => id === "b" ? [{
    id: "d-b", versao: 1, propriedadeId: 1, referencia: "2026-12-19", saldoAnterior: "ADICIONAL",
    nascimentoEstimado: false, criadoEm: "2026-12-19", fonteData: "DECLARADA", crias: [],
  }] : []);
  vi.mocked(consultarContextoParto).mockImplementation(async id => ({
    situacao: "GESTANTE", gestacao: { id: `g-${id}`, tentativaId: `t-${id}`, previsaoParto: "2026-12-19" },
    tentativas: [{ id: `t-${id}`, data: "2026-03-01", tipo: "IA" }],
    lactacaoAnterior: id === "c" ? { id: "l-c", inicio: "2026-04-01", versao: 1, inicioHorario: null } : null,
  }));
  vi.mocked(registrarParto).mockResolvedValue({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const salvos = vi.fn();
  render(<PlanilhaPartoColetivo animais={animais} propriedadeId={1} onFechar={vi.fn()} onSalvo={salvos}/>);
  const a = grupo("A-01 · Aurora"), b = grupo("B-02 · Brisa"), c = grupo("C-03 · Estrela");
  const declaracao = await b.findByLabelText("Declaração do mesmo parto");
  const secagem = await c.findByLabelText("Secagem anterior");
  expect(declaracao.getAttribute("aria-required")).toBe("false");
  expect(secagem.getAttribute("aria-required")).toBe("false");
  await escolherDesfecho(b, "F_VIVA");
  await escolherDesfecho(c, "F_VIVA");
  expect(declaracao.getAttribute("aria-required")).toBe("true");
  expect(secagem.getAttribute("aria-required")).toBe("true");
  fireEvent.click(b.getByRole("button", { name: "Limpar" }));
  fireEvent.click(c.getByRole("button", { name: "Limpar" }));
  await escolherDesfecho(a, "F_VIVA");
  await revisarESalvar(1);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  expect(registrarParto).toHaveBeenCalledTimes(1);
});


it.each([401, 403, 409])("preserva o envio incerto do parto após HTTP %i sem campo no reenvio", async status => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new Error("Sem rede"))
    .mockResolvedValueOnce({ id: "p-b", animalId: "b", data: "2026-12-19" })
    .mockRejectedValueOnce(new RebanhoApiError("Recibo indisponível", status, status === 409 ? "CONFLITO" : undefined))
    .mockResolvedValueOnce({ id: "p-a", animalId: "a", data: "2026-12-19" });
  const fechar = vi.fn();
  const salvos = await preencherDuas(vi.fn(), fechar);
  await revisarESalvar(2);
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["b"]));
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  const a = grupo("A-01 · Aurora");
  await a.findByText("Recibo indisponível");
  expect(a.queryByLabelText("Brinco")).toBeNull();
  expect(a.queryByRole("button", { name: "Retirar A-01 da seleção" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Revisar partos" })).toBeNull();
  expect(fechar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() => expect(salvos).toHaveBeenCalledWith(["a"]));
  const chamadas = vi.mocked(registrarParto).mock.calls;
  expect(chamadas.map(([p]) => p.animalId)).toEqual(["a", "b", "a", "a"]);
  expect(chamadas[2]).toEqual(chamadas[0]);
  expect(chamadas[3]).toEqual(chamadas[0]);
});
