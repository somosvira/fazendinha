// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { alterarControle } from "@/lib/controles.fixture";
import { FormColetivoSanitario, type AcaoSanitariaColetiva } from "./FormColetivoSanitario";
import { reqSanidade, SanidadeApiError } from "./api";
import { criarRodada, preverRodada } from "./rodadas-api";
import { reciboCompleto, recusaConfirmada } from "./recibo-coletivo";
import { prepararRevisaoCiclo } from "./RevisaoCiclo";
import type { CriarRodadaInput, PreviaRodada } from "./rodadas-api";
import type { AnimalResumo } from "../types";

vi.mock("../api", async original => ({
  ...await original<typeof import("../api")>(),
  obterCatalogos: vi.fn().mockResolvedValue({ propriedades: [{ id: 1, nome: "Sede" }] }),
}));
vi.mock("./api", async original => ({
  ...await original<typeof import("./api")>(),
  reqSanidade: vi.fn(),
  listarServicos: vi.fn().mockResolvedValue([]),
  listarTiposAplicacao: vi.fn().mockResolvedValue([{ id: "tipo", ativo: true, nome: "Procedimento" }]),
  listarComprasDiretas: vi.fn().mockResolvedValue([]),
}));
vi.mock("../components/responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [] }) }));
vi.mock("@/estoque/api", async original => ({
  ...await original<typeof import("@/estoque/api")>(),
  listarProdutos: vi.fn().mockResolvedValue([{ id: "produto", nome: "Produto teste", unidade: "ML", usoSanitario: true,
    rastrearPartidas: false, perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 48 } }]),
}));
vi.mock("../protocolos/api", async original => ({
  ...await original<typeof import("../protocolos/api")>(),
  reqProtocolo: vi.fn().mockResolvedValue({ itens: [{ id: "p", nome: "Protocolo publicado", versao: 2 }], total: 1, pagina: 1, porPagina: 10 }),
}));
vi.mock("./rodadas-api", async original => ({
  ...await original<typeof import("./rodadas-api")>(),
  preverRodada: vi.fn(),
  criarRodada: vi.fn(),
}));

const animais = ["A", "B"].map(brinco => ({ id: brinco, brinco, nome: brinco + "01", situacao: "ATIVO", propriedade: { id: 1, nome: "Sede" } })) as AnimalResumo[];
const registros = animais.map(a => ({ animalId: a.id, id: "fato-" + a.id }));
const exames = [
  { id: "numero", ativo: true, nome: "Numérico", tipoResultado: "NUMERO", unidade: "kg" },
  { id: "composto", ativo: true, nome: "Composto", tipoResultado: "MULTIPLO", campos: [
    { codigo: "APTO", rotulo: "Apto", tipo: "BOOLEANO", obrigatorio: true },
    { codigo: "PESO", rotulo: "Peso", tipo: "NUMERO", obrigatorio: true },
    { codigo: "NOTA", rotulo: "Nota", tipo: "TEXTO" },
  ] },
];
const dupla = (animal: string) => within(screen.getByRole("rowgroup", { name: animal }));
const colar = (alvo: HTMLElement, texto: string) => fireEvent.paste(alvo, { clipboardData: { getData: () => texto } });
const selecionar = (rotulo: string, valor: string) => alterarControle(screen.getByLabelText(rotulo), { target: { value: valor } });
const clicar = (nome: string) => fireEvent.click(screen.getByRole("button", { name: nome }));
const envios = (rota: string) => vi.mocked(reqSanidade).mock.calls.filter(([c]) => c === rota).map(([, init]) => JSON.parse(String(init?.body)));
function abrir(tipo: AcaoSanitariaColetiva, grupo = animais) {
  const onSalvo = vi.fn();
  const onFechar = vi.fn();
  render(<FormColetivoSanitario tipo={tipo} animais={grupo} onFechar={onFechar} onSalvo={onSalvo} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  return { onSalvo, onFechar };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reqSanidade).mockImplementation(async caminho => {
    if (caminho === "/tipos-exame") return exames;
    if (caminho === "/exames/coletivos") return { resultados: registros };
    if (caminho === "/aplicacoes/coletivas") return { aplicacoes: registros };
    return { exigeConfirmacao: false };
  });
});
afterEach(cleanup);

describe("Sanidade coletiva em página", () => {
  it.each(["exame", "aplicacao", "protocolo"] as const)("impede %s em sítios misturados antes de carregar cadastros", tipo => {
    abrir(tipo, [animais[0], { ...animais[1], propriedade: { id: 2, nome: "Outra" } }]);
    expect(screen.getByRole("alert").textContent).toContain("mesmo sítio");
    expect(reqSanidade).not.toHaveBeenCalled();
  });

  it("mantém a quarta casa decimal do exame na revisão e no envio das coletas", async () => {
    const { onSalvo } = abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "numero");
    colar(dupla("A").getByLabelText("Resultado (kg)"), "7,1253\n7,1254");
    clicar("Revisar coletas");
    const [a, b] = document.querySelectorAll("details");
    expect(a.textContent).toContain("7,1253 kg");
    expect(b.textContent).toContain("7,1254 kg");
    clicar("Confirmar coletas");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    expect(envios("/exames/coletivos")[0].itens).toMatchObject([
      { animalId: "A", resultadoNumero: 7.1253 },
      { animalId: "B", resultadoNumero: 7.1254 },
    ]);
  });

  it("conserva datas e número zero, deixa uma coleta aguardando e valida o recibo por animal", async () => {
    const { onSalvo } = abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "numero");
    colar(dupla("A").getByLabelText("Data da coleta"), "01/01/2020\t0\n02/01/2020");
    clicar("Revisar coletas");
    expect(envios("/exames/coletivos")).toHaveLength(0);
    expect(screen.queryByRole("table")).toBeNull();
    const secoes = Array.from(document.querySelectorAll("details"));
    expect(secoes.map(s => s.open)).toEqual([false, false]);
    fireEvent.click(secoes[0].querySelector("summary")!);
    expect(secoes[0].open).toBe(true);
    expect(secoes[0].textContent).toContain("01/01/2020");
    expect(secoes[0].textContent).toContain("0 kg");
    clicar("Voltar à planilha");
    expect(dupla("A").getByLabelText("Resultado (kg)")).toHaveProperty("value", "0");
    clicar("Revisar coletas");
    vi.mocked(reqSanidade).mockResolvedValueOnce({ resultados: [registros[0]] });
    clicar("Confirmar coletas");
    await screen.findByText(/Não foi possível confirmar o recebimento/);
    expect(onSalvo).not.toHaveBeenCalled();
    clicar("Tentar novamente");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    const [primeiro, segundo] = envios("/exames/coletivos");
    expect(segundo).toEqual(primeiro);
    expect(segundo.itens).toEqual([
      { animalId: "A", propriedadeId: 1, tipoExameId: "numero", data: "2020-01-01", resultadoNumero: 0 },
      { animalId: "B", propriedadeId: 1, tipoExameId: "numero", data: "2020-01-02" },
    ]);
  });

  it.each([429, 504])("mantém a revisão e a chave da coleta após HTTP %i e reenvios recusados por acesso", async status => {
    const { onSalvo } = abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "numero");
    clicar("Revisar coletas");
    vi.mocked(reqSanidade).mockRejectedValueOnce(new SanidadeApiError("Tempo esgotado", undefined, undefined, undefined, status));
    clicar("Confirmar coletas");
    await screen.findByText(/Não foi possível confirmar o recebimento/);
    expect(screen.queryByRole("button", { name: "Voltar à planilha" })).toBeNull();
    for (const status of [401, 403]) {
      vi.mocked(reqSanidade).mockRejectedValueOnce(new SanidadeApiError("Acesso recusado", undefined, undefined, undefined, status));
      clicar("Tentar novamente");
      await screen.findByText(/Não foi possível confirmar o recebimento/);
      expect(screen.queryByRole("button", { name: "Voltar à planilha" })).toBeNull();
      expect(onSalvo).not.toHaveBeenCalled();
    }
    clicar("Tentar novamente");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    const [primeiro, ...reenvios] = envios("/exames/coletivos");
    expect(reenvios).toEqual([primeiro, primeiro, primeiro]);
  });

  it("exige os campos dependentes apenas quando o resultado é iniciado e preserva o falso", async () => {
    abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "composto");
    colar(dupla("A").getByLabelText("Apto"), "Não");
    clicar("Revisar coletas");
    expect(dupla("A").getByRole("button", { name: /Pendência/, description: /Peso/ })).toBeTruthy();
    expect(dupla("B").queryByRole("button", { name: /Pendência/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirmar coletas" })).toBeNull();
    colar(dupla("A").getByLabelText("Peso"), "15,8");
    clicar("Revisar coletas");
    clicar("Confirmar coletas");
    await waitFor(() => expect(envios("/exames/coletivos")).toHaveLength(1));
    const [corpo] = envios("/exames/coletivos");
    expect(corpo.itens[0].resultados).toEqual([{ campo: "APTO", valor: false }, { campo: "PESO", valor: "15.8" }]);
    expect(corpo.itens[1]).not.toHaveProperty("resultados");
  });

  it("preserva edição e indica a linha recusada pela API", async () => {
    abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "numero");
    colar(dupla("A").getByLabelText("Resultado (kg)"), "2,5\n3");
    clicar("Revisar coletas");
    vi.mocked(reqSanidade).mockRejectedValueOnce(new SanidadeApiError("Data sem localização", "VALIDACAO", "itens.1.data"));
    clicar("Confirmar coletas");
    await waitFor(() => expect(dupla("B").getByRole("button", { name: /Pendência/, description: /Data sem localização/ })).toBeTruthy());
    expect(dupla("A").getByLabelText("Resultado (kg)")).toHaveProperty("value", "2,5");
    expect(dupla("B").getByLabelText("Resultado (kg)")).toHaveProperty("disabled", false);
  });

  it("reconfere uma coleta recusada mesmo sem alterar os dados quando a pendência é resolvida fora da planilha", async () => {
    const { onSalvo } = abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "numero");
    clicar("Revisar coletas");
    vi.mocked(reqSanidade).mockRejectedValueOnce(new SanidadeApiError("Data sem localização", "VALIDACAO", "itens.1.data"));
    clicar("Confirmar coletas");
    await waitFor(() => expect(dupla("B").getByRole("button", { name: /Pendência/, description: /Data sem localização/ })).toBeTruthy());
    clicar("Revisar coletas");
    clicar("Confirmar coletas");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    const [primeiro, segundo] = envios("/exames/coletivos");
    expect(segundo.itens).toEqual(primeiro.itens);
  });

  it("avisa antes de descartar e desfaz uma colagem em duas linhas", async () => {
    const { onFechar } = abrir("exame");
    await screen.findByLabelText("Tipo de exame");
    await selecionar("Tipo de exame", "numero");
    colar(dupla("A").getByLabelText("Resultado (kg)"), "10\n20");
    clicar("Desfazer");
    expect(dupla("B").getByLabelText("Resultado (kg)")).toHaveProperty("value", "");
    clicar("Voltar aos animais");
    clicar("Continuar editando");
    expect(onFechar).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Continuar editando")).toBeNull());
    clicar("Voltar aos animais");
    clicar("Descartar");
    await waitFor(() => expect(onFechar).toHaveBeenCalledTimes(1));
  });

  it("confere dose, via e carências e mantém a aplicação após resposta incompleta e reenvios recusados por acesso", async () => {
    const { onSalvo } = abrir("aplicacao");
    const comuns = within(document.querySelector<HTMLElement>(".san-aplicacao-comum")!);
    await comuns.findByRole("option", { name: "Procedimento", hidden: true });
    await alterarControle(comuns.getByLabelText("Tipo de aplicação"), { target: { value: "tipo" } });
    fireEvent.click(screen.getByRole("button", { name: /Medicamento do estoque/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /Produto teste/ }));
    clicar("Confirmar seleção");
    await alterarControle(comuns.getByLabelText("Hora"), { target: { value: "10:00" } });
    await selecionar("Quantidade comum", "2");
    colar(dupla("A").getByLabelText(/^Quantidade/), "1,5\tA\n3\tB");
    clicar("Revisar aplicações");
    expect(envios("/aplicacoes/coletivas")).toHaveLength(0);
    expect(screen.queryByRole("table")).toBeNull();
    const resumos = Array.from(document.querySelectorAll("details"));
    expect(resumos.map(s => s.open)).toEqual([false, false]);
    fireEvent.click(resumos[0].querySelector("summary")!);
    expect(resumos[0].textContent).toContain("Produto teste");
    expect(resumos[0].textContent).toContain("1,5");
    clicar("Voltar à planilha");
    expect(dupla("B").getByLabelText("Via de aplicação")).toHaveProperty("value", "B");
    clicar("Revisar aplicações");
    vi.mocked(reqSanidade).mockImplementationOnce(async () => ({ exigeConfirmacao: false }))
      .mockImplementationOnce(async () => ({ exigeConfirmacao: false }))
      .mockResolvedValueOnce({ aplicacoes: [] });
    clicar("Salvar 2 aplicações");
    await screen.findByText(/Não foi possível confirmar o recebimento/);
    expect(onSalvo).not.toHaveBeenCalled();
    for (const status of [401, 403]) {
      vi.mocked(reqSanidade).mockRejectedValueOnce(new SanidadeApiError("Acesso recusado", undefined, undefined, undefined, status));
      clicar("Tentar novamente");
      await screen.findByText(/Não foi possível confirmar o recebimento/);
      expect(screen.queryByRole("button", { name: "Voltar à planilha" })).toBeNull();
      expect(onSalvo).not.toHaveBeenCalled();
    }
    clicar("Tentar novamente");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    expect(envios("/impactos-protocolares/previa")).toHaveLength(2);
    const [a, ...reenvios] = envios("/aplicacoes/coletivas");
    expect(reenvios).toEqual([a, a, a]);
    expect(a.itens).toMatchObject([
      { animalId: "A", dose: "1.5", via: "A", carenciaLeiteHoras: 0, carenciaCarneHoras: 48 },
      { animalId: "B", dose: "3", via: "B", carenciaLeiteHoras: 0, carenciaCarneHoras: 48 },
    ]);
  });

  it("descarta quantidades e vias do produto anterior ao trocar a origem", async () => {
    abrir("aplicacao");
    await screen.findByRole("option", { name: "Procedimento", hidden: true });
    fireEvent.click(screen.getByRole("button", { name: /Medicamento do estoque/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /Produto teste/ }));
    clicar("Confirmar seleção");
    await selecionar("Quantidade comum", "2");
    colar(dupla("A").getByLabelText(/^Quantidade/), "1,5\tA");
    await selecionar("Origem do medicamento", "SEM_ORIGEM_JUSTIFICADA");
    expect(dupla("A").getByLabelText(/^Quantidade/)).toHaveProperty("value", "");
    expect(dupla("A").getByLabelText("Via de aplicação")).toHaveProperty("value", "");
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("identifica o participante com início padrão como pronto, mesmo sem ajustes individuais", () => {
    abrir("protocolo");
    expect(dupla("A").getByRole("button", { name: "A · Pronto" })).toBeTruthy();
    expect(dupla("A").queryByRole("button", { name: "Limpar A" })).toBeNull();
  });

  it("cola a data e a justificativa dependente em um único bloco e desfaz a alteração", () => {
    abrir("protocolo");
    const inicio = dupla("B").getByLabelText("Início") as HTMLInputElement;
    const original = inicio.value;
    colar(inicio, "01/01/2020\tOutra data");
    expect(dupla("B").getByLabelText("Motivo da data diferente")).toHaveProperty("value", "Outra data");
    clicar("Desfazer");
    expect(dupla("B").getByLabelText("Início")).toHaveProperty("value", original);
    expect(dupla("B").getByLabelText("Motivo da data diferente")).toHaveProperty("disabled", true);
  });

  it("invalida a prévia ao editar e preserva o ciclo após reenvios recusados por acesso", async () => {
    vi.mocked(preverRodada).mockImplementation(async b => ({
      itens: b.itens.map(i => ({ animalId: i.animalId, inicio: i.inicio ?? b.inicioReferencia, tarefas: [{ etapaId: "e", previstaPara: i.inicio ?? b.inicioReferencia, parametros: { tipo: "MANEJO" as const } }] })),
    }));
    vi.mocked(criarRodada).mockResolvedValue({ id: "ciclo", nome: "Campanha", propriedadeId: 1, protocoloId: "p", protocolo: { id: "p", nome: "Protocolo publicado", versao: 2 }, inicioReferencia: "2020-01-01" });
    const { onSalvo } = abrir("protocolo");
    await selecionar("Nome do ciclo", "Campanha");
    fireEvent.click(screen.getByRole("combobox", { name: "Protocolo publicado" }));
    fireEvent.click(await screen.findByRole("option", { name: "Protocolo publicado · v2" }));
    colar(dupla("B").getByLabelText("Início"), "01/01/2020");
    clicar("Revisar ciclo");
    expect(preverRodada).not.toHaveBeenCalled();
    fireEvent.change(dupla("B").getByLabelText("Motivo da data diferente"), { target: { value: "Justificativa inicial" } });
    colar(dupla("B").getByLabelText("Início"), "01/01/2020");
    expect(dupla("B").getByLabelText("Motivo da data diferente")).toHaveProperty("value", "Justificativa inicial");
    clicar("Revisar ciclo");
    await screen.findByRole("heading", { name: "Revisar ciclo" });
    expect(criarRodada).not.toHaveBeenCalled();
    const resumo = screen.getByLabelText("B · B01", { selector: "summary" });
    fireEvent.click(resumo);
    expect(resumo.closest("details")?.textContent).toContain("Justificativa inicial");
    clicar("Voltar à planilha");
    fireEvent.change(dupla("B").getByLabelText("Motivo da data diferente"), { target: { value: "Justificativa revista" } });
    expect(screen.queryByRole("heading", { name: "Revisar ciclo" })).toBeNull();
    clicar("Revisar ciclo");
    await screen.findByRole("heading", { name: "Revisar ciclo" });
    vi.mocked(criarRodada).mockResolvedValueOnce({ id: "incompleto" } as Awaited<ReturnType<typeof criarRodada>>);
    clicar("Confirmar ciclo");
    await screen.findByText(/Não foi possível confirmar o recebimento/);
    expect(onSalvo).not.toHaveBeenCalled();
    for (const status of [401, 403]) {
      vi.mocked(criarRodada).mockRejectedValueOnce(new SanidadeApiError("Acesso recusado", undefined, undefined, undefined, status));
      clicar("Tentar novamente");
      await screen.findByText(/Não foi possível confirmar o recebimento/);
      expect(screen.queryByRole("button", { name: "Voltar à planilha" })).toBeNull();
      expect(onSalvo).not.toHaveBeenCalled();
    }
    clicar("Tentar novamente");
    await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
    const [primeiro, ...reenvios] = vi.mocked(criarRodada).mock.calls;
    expect(reenvios).toEqual([primeiro, primeiro, primeiro]);
    expect(criarRodada).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 1, itens: [
      { animalId: "A" }, { animalId: "B", inicio: "2020-01-01", justificativaInicio: "Justificativa revista" },
    ] }));
  });
});

it("confronta identificadores dos fatos e conjunto de animais independentemente da ordem", () => {
  expect(reciboCompleto([...registros].reverse(), registros)).toBe(true);
  expect(reciboCompleto([registros[0], registros[0]], registros)).toBe(false);
  expect(reciboCompleto([registros[0], { ...registros[1], id: registros[0].id }], registros)).toBe(false);
  expect(reciboCompleto([registros[0], { ...registros[1], animalId: "C" }], registros)).toBe(false);
});

const dadosCiclo: CriarRodadaInput = {
  chave: "chave", propriedadeId: 1, nome: "Campanha", protocoloId: "p", inicioReferencia: "2020-01-01",
  itens: animais.map(a => ({ animalId: a.id })),
};
const tarefasCiclo = [
  { etapaId: "a", previstaPara: "2020-01-01", parametros: { tipo: "MANEJO" as const } },
  { etapaId: "b", previstaPara: "2020-01-03", parametros: { tipo: "RETIRADA" as const } },
];

it("rejeita uma prévia de ciclo sem etapas, com repetição ou com etapas divergentes por animal", () => {
  for (const tarefas of [[], [tarefasCiclo[0], tarefasCiclo[0]], [tarefasCiclo[0], { ...tarefasCiclo[1], etapaId: "c" }]]) {
    const previa: PreviaRodada = { itens: animais.map((a, i) => ({
      animalId: a.id, inicio: dadosCiclo.inicioReferencia, tarefas: i === 0 ? tarefasCiclo : tarefas,
    })) };
    expect(() => prepararRevisaoCiclo(previa, dadosCiclo, animais, "Protocolo")).toThrow("Não foi possível conferir o calendário");
  }
});

it("revisa manejo e retirada de dispositivo como etapas distintas do ciclo", () => {
  const previa: PreviaRodada = { itens: animais.map(a => ({ animalId: a.id, inicio: dadosCiclo.inicioReferencia, tarefas: tarefasCiclo })) };
  const revisao = prepararRevisaoCiclo(previa, dadosCiclo, animais, "Protocolo");
  render(<>{revisao[0].detalhes}</>);
  expect(screen.getByText(/Manejo/)).toBeTruthy();
  expect(screen.getByText(/Retirada de dispositivo/)).toBeTruthy();
  expect(screen.queryByText(/Aplicação/)).toBeNull();
});

it.each([401, 403])("classifica HTTP %i como recusa definitiva somente na primeira tentativa", status => {
  const erro = new SanidadeApiError("Acesso recusado", undefined, undefined, undefined, status);
  expect(recusaConfirmada(erro, false)).toBe(true);
  expect(recusaConfirmada(erro, true)).toBe(false);
});
