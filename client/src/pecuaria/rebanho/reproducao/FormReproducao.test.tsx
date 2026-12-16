import { previaImpactosTeste } from "../sanidade/impactos.fixture";
import { listarPartidasNutricionais } from "../nutricao/api";
import { consultarBezerreiro } from "../bezerreiro/api";
import { alterarControle } from "@/lib/controles.fixture";
// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import type { MaterialGeneticoDTO } from "../types";
import { listarAnimais, listarGenitores, listarLotes, listarMaterialGenetico, RebanhoApiError } from "../api";
import { listarServicos, reqSanidade } from "../sanidade/api";
import { executarComGuardaNavegacao } from "../../../navegacaoGuardada";
import { FormReproducao } from "./FormReproducao";
import {
  listarReprodutoresInternos,
  reqV4,
  registrarAvaliacao,
  registrarParto,
  registrarTentativa,
  type PainelReprodutivo,
  type ReprodutorInterno,
} from "./api";
vi.mock("../api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../api")>(),
  listarAnimais: vi.fn().mockResolvedValue({ itens: [] }),
  listarGenitores: vi.fn().mockResolvedValue([]),
  listarLotes: vi.fn().mockResolvedValue([]),
  listarMaterialGenetico: vi.fn().mockResolvedValue([]),
}));
vi.mock("../components/responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [{ id: 3, nome: "Fellipe" }] }) }));
vi.mock("../bezerreiro/api",()=>({consultarBezerreiro:vi.fn()}));
vi.mock("../nutricao/api",()=>({listarPartidasNutricionais:vi.fn().mockResolvedValue([])}));
vi.mock("../sanidade/api", () => ({
  reqSanidade: vi.fn(),
  listarServicos: vi.fn().mockResolvedValue([]),
}));
vi.mock("../../../propriedadeScope", () => ({ getPropriedadeAtiva: vi.fn(() => 1) }));
vi.mock("./api", () => ({
  registrarAvaliacao: vi.fn(),
  registrarParto: vi.fn(),
  registrarTentativa: vi.fn(),
  listarReprodutoresInternos: vi.fn(),
  reqV4: vi.fn(),
}));
const painel: PainelReprodutivo = {
  animais: [
    {
      animalId: "a",
      brinco: "100",
      nome: "Matriz",
      situacao: "GESTANTE",
      partos: 1,
      tentativasCiclo: 1,
      gestacao: { id: "g", status: "VALIDO" },
      restricoes: [],
    },
  ],
  // O sítio atual pode consultar o resumo clínico após transferência, sem histórico externo.
  gestacoes: [],
  tentativas: [],
  avaliacoes: [],
  partos: [],
  restricoes: [],
};
const painelSemGestacao: PainelReprodutivo = {
  ...painel,
  animais: painel.animais.map(animal => ({ ...animal, situacao: "VAZIA", gestacao: null })),
};
const painelDesconhecida: PainelReprodutivo = {
  ...painelSemGestacao,
  animais: painelSemGestacao.animais.map(animal => ({ ...animal, situacao: "DESCONHECIDA" })),
};
function material(id: string, nome: string, produtos: Array<{ id: string; nome: string; unidade: string }>, tipo: MaterialGeneticoDTO["tipo"] = "SEMEN"): MaterialGeneticoDTO {
  const vinculados = produtos.map(p => ({ ...p, saldo: 3, ativo: true, rastrearPartidas: false, categoriaNome: null }));
  return { id, nome, tipo, ativo: true, tipoSemen: null, touro: null, doadora: null, observacao: null, produtos: vinculados, produto: vinculados[0] ?? null, saldo: vinculados[0]?.saldo ?? null };
}
async function escolherCatalogo(rotulo: string, nome: string) {
  fireEvent.click(await screen.findByRole("combobox", { name: rotulo }));
  fireEvent.click(await screen.findByRole("option", { name: nome }));
}
afterEach(() => { cleanup(); localStorage.removeItem("rionovo:usuario"); });
beforeEach(() => { vi.clearAllMocks(); vi.mocked(listarReprodutoresInternos).mockReset().mockResolvedValue([]); vi.mocked(listarGenitores).mockResolvedValue([]); vi.mocked(listarLotes).mockResolvedValue([]); vi.mocked(listarMaterialGenetico).mockResolvedValue([]); vi.mocked(listarServicos).mockResolvedValue([]); vi.mocked(consultarBezerreiro).mockResolvedValue({perfis:[]}); vi.mocked(getPropriedadeAtiva).mockReturnValue(1); vi.mocked(reqV4).mockImplementation(async (path) => path.includes("situacao-sanitaria") ? { animalId:"a", data:"2026-10-13", tipo:"IA", propriedadeId:1, propriedadeNome:"Sítio", cobertura:"INCOMPLETA", avaliacao:"SEM_ALERTAS", revisaoSanitaria:"rev", alertas:[], ocorrencias:[], aplicacoes:[], carencias:null } : [{ id:"tipo", nome:"Exame reprodutivo", padraoReprodutivo:true, tipoResultado:"MULTIPLO", campos:[], ativo:true }]); });
describe("registros reprodutivos", () => {
  it("bloqueia negativo com gestação e preserva os dados/chave no retry de avaliação", async () => {
    vi.mocked(registrarAvaliacao).mockRejectedValueOnce(
      new Error("Período em revisão"),
    );
    const salvo = vi.fn();
    render(
      <FormReproducao
        acao="avaliacao"
        painel={painel}
        animalInicial="a"
        onFechar={vi.fn()}
        onSalvo={salvo}
      />,
    );
    await esperarOpcao("Exame reprodutivo · v1");
    await alterarControle(screen.getByLabelText("Atendimento"), { target: { value: "REALIZADO" } });
    await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"), { target: { value: "NEGATIVO" } });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await screen.findByText(/Registre a perda gestacional/);
    expect(registrarAvaliacao).not.toHaveBeenCalled();
    await alterarControle(screen.getByLabelText("Finalidade do exame"), { target: { value: "RECONFIRMACAO" } });
    await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"), { target: { value: "POSITIVO" } });
    await alterarControle(screen.getByLabelText("Sexo fetal (se observado)"), { target: { value: "F" } });
    await alterarControle(screen.getByLabelText("Motivo / observação"), {
      target: { value: "Reavaliação pelo veterinário" },
    });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await screen.findByText("Período em revisão");
    expect(
      (screen.getByLabelText("Motivo / observação") as HTMLInputElement).value,
    ).toBe("Reavaliação pelo veterinário");
    expect(salvo).not.toHaveBeenCalled();
    const primeira = vi.mocked(registrarAvaliacao).mock.calls[0][0];
    expect(primeira.gestacaoId).toBe("g");
    expect(primeira.sexoFetal).toBe("F");
    expect(primeira.finalidade).toBe("RECONFIRMACAO");
    vi.mocked(registrarAvaliacao).mockResolvedValueOnce({
      id: "e",
      animalId: "a",
      data: "2026-10-13",
    });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(salvo).toHaveBeenCalled());
    expect(vi.mocked(registrarAvaliacao).mock.calls[1][0].chave).toBe(
      primeira.chave,
    );
  });
  it("envia finalidade Reprodução na cria", async () => {
    vi.mocked(registrarParto).mockResolvedValue({ id: "p", animalId: "a", data: "2026-10-13" });
    render(<FormReproducao acao="parto" painel={painel} animalInicial="a" onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await alterarControle(screen.getByLabelText("Finalidade *"), { target: { value: "REPRODUCAO" } });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(1));
    expect(vi.mocked(registrarParto).mock.calls[0][0].crias).toEqual([{ viva: true, sexo: "F", aptidao: "REPRODUCAO" }]);
  });

  it("envia cria viva sem brinco para cadastro provisório e aborto sem cria", async () => {
    vi.mocked(registrarParto).mockResolvedValue({
      id: "p",
      animalId: "a",
      data: "2026-10-13",
    });
    const { unmount } = render(
      <FormReproducao
        acao="parto"
        painel={painel}
        animalInicial="a"
        onFechar={vi.fn()}
        onSalvo={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.queryByText("Consultando sugestão de Bezerreiro…")).toBeNull());
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(1));
    expect(vi.mocked(registrarParto).mock.calls[0][0].gestacaoId).toBe("g");
    expect(vi.mocked(registrarParto).mock.calls[0][0].crias).toEqual([
      { viva: true, sexo: "F", aptidao: "LEITE" },
    ]);
    unmount();
    render(
      <FormReproducao
        acao="parto"
        painel={painel}
        animalInicial="a"
        onFechar={vi.fn()}
        onSalvo={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Aborto" }));
    await alterarControle(screen.getByLabelText(/^Explicação do aborto/), {
      target: { value: "Aborto observado no manejo" },
    });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(registrarParto).toHaveBeenCalledTimes(2));
    expect(vi.mocked(registrarParto).mock.calls[1][0]).toMatchObject({
      desfecho: "ABORTO",
      crias: [],
    });
  });
});

it.each(["", "abc", "     "])("novo aborto exige explicação mesmo no submit programático: '%s'", async observacao => {
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  fireEvent.click(screen.getByRole("radio", { name: "Aborto" }));
  const explicacao = screen.getByLabelText(/^Explicação do aborto/);
  expect(explicacao).toHaveProperty("required", true);
  expect(explicacao).toHaveProperty("minLength", 5);
  await alterarControle(explicacao, { target: { value: observacao } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await screen.findByText("Informe a explicação do aborto com pelo menos 5 caracteres.");
  expect(registrarParto).not.toHaveBeenCalled();
});

it("perda no mesmo dia permite negativo, preservando fronteira inclusiva para reconfirmação histórica", async () => {
  const p = {...painel, gestacoes: [{id:"g",animalId:"a",status:"VALIDO",confirmadaEm:"2026-10-01",encerradaEm:"2026-10-13"}], animais: painel.animais.map(a=>({...a,gestacao:null}))};
  vi.mocked(registrarAvaliacao).mockResolvedValue({id:"av",animalId:"a",data:"2026-10-13"});
  render(<FormReproducao acao="avaliacao" painel={p} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await esperarOpcao("Exame reprodutivo · v1");
  await alterarControle(screen.getByLabelText("Atendimento"), { target: { value: "REALIZADO" } });
  await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"),{target:{value:"NEGATIVO"}});
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(()=>expect(registrarAvaliacao).toHaveBeenCalled());
  expect(vi.mocked(registrarAvaliacao).mock.calls[0][0].gestacaoId).toBeUndefined();
});
it("execução usa o tipo e a finalidade planejados e mantém o formato ao confirmar", async () => {
  vi.mocked(reqV4).mockResolvedValue([
    { id: "padrao", nome: "Padrão", ativo: true, padraoReprodutivo: true, tipoResultado: "MULTIPLO", campos: [] },
    { id: "custom", nome: "Ultrassom", ativo: true, versaoFormato: 3, formatoExameHash: "d".repeat(64), tipoResultado: "MULTIPLO", campos: [{ codigo: "MEDIDA", rotulo: "Medida", tipo: "NUMERO", unidade: "mm", obrigatorio: true }] },
  ]);
  const registrar = vi.fn().mockResolvedValue(undefined);
  render(<FormReproducao acao="avaliacao" painel={painel} animalInicial="a" tipoExameInicial="custom" finalidadeInicial="RECONFIRMACAO" onFechar={vi.fn()} onSalvo={vi.fn()} onRegistrar={registrar} />);
  await esperarOpcao("Ultrassom · v3");
  expect(screen.getByLabelText("Tipo de exame").textContent).toContain("Ultrassom · v3");
  await alterarControle(screen.getByLabelText("Atendimento"), { target: { value: "REALIZADO" } });
  expect(screen.getByLabelText("Finalidade do exame").textContent).toContain("Reconfirmação");
  await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"), { target: { value: "POSITIVO" } });
  await alterarControle(screen.getByLabelText(/Medida · mm/), { target: { value: "0" } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrar).toHaveBeenCalled());
  expect(registrar.mock.calls[0][0]).toMatchObject({ tipoExameId: "custom", finalidade: "RECONFIRMACAO", formatoExameHash: "d".repeat(64), resultado: "RECONFIRMACAO", resultados: [{ campo: "MEDIDA", valor: "0" }] });
});

it("preserva desconhecidos e envia complementos reais com chave estável no reenvio", async () => {
  vi.mocked(registrarParto).mockRejectedValueOnce(new Error("Conferir registro"));
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await alterarControle(screen.getByLabelText("Hora"),{target:{value:"05:40"}});
  fireEvent.click(screen.getByLabelText("Horário estimado"));
  fireEvent.click(screen.getByRole("combobox",{name:/Responsável pelo parto/}));
  fireEvent.click(await screen.findByRole("option",{name:"Pessoa de fora da fazenda…"}));
  await alterarControle(screen.getByLabelText("Nome do responsável"),{target:{value:"Maria"}});
  await alterarControle(screen.getByLabelText("Peso ao nascer (kg)"),{target:{value:"39"}});
  fireEvent.click(screen.getByRole("button",{name:"Pós-parto"}));
  fireEvent.click(within(screen.getByRole("group", { name: "Retenção de placenta" })).getByRole("radio", { name: "Não" }));
  fireEvent.click(screen.getByRole("radio", { name: "Registrar pesagem" }));
  await alterarControle(screen.getByLabelText("Data real da pesagem *"),{target:{value:"2026-10-15"}});
  await alterarControle(screen.getByLabelText("Peso da matriz (kg) *"),{target:{value:"520"}});
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await screen.findByText("Conferir registro");
  const primeiro=vi.mocked(registrarParto).mock.calls[0][0];
  expect(primeiro).toMatchObject({desfecho:"NASCIMENTO",induzido:null,dificuldade:null,horarioEstimado:true,responsavel:"Maria",retencaoPlacenta:false,pesoMatriz:{acao:"REGISTRAR",data:"2026-10-15",pesoKg:520},crias:[{pesoKg:39}]});
  expect(primeiro.tipo).toBeUndefined();
  expect(primeiro.ocorridoEm).toBe("2026-10-13T08:40:00.000Z");
  vi.mocked(registrarParto).mockResolvedValueOnce({id:"p",animalId:"a",data:"2026-10-13"});
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(()=>expect(registrarParto).toHaveBeenCalledTimes(2));
  expect(vi.mocked(registrarParto).mock.calls[1][0]).toEqual(primeiro);
});


it.each([null, 99])("prepara avaliação no sítio explícito mesmo com sítio ativo %s", async ativa => {
  vi.mocked(getPropriedadeAtiva).mockReturnValue(ativa);
  const registrar = vi.fn().mockResolvedValue(undefined);
  render(<FormReproducao acao="avaliacao" painel={painel} animalInicial="a" propriedadeId={7}
    onRegistrar={registrar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await esperarOpcao("Exame reprodutivo · v1");
  await alterarControle(screen.getByLabelText("Atendimento"), { target: { value: "NAO_REALIZADO" } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 7, resultado: "NAO_AVALIADO" })));
  expect(reqV4).toHaveBeenCalledWith("/reproducao/tipos-exame?incluirInativos=true", undefined, "GET", 7);
  expect(listarAnimais).toHaveBeenCalledWith({ sexo: "M", pageSize: 200 }, 7);
  expect(listarGenitores).toHaveBeenCalledWith({ sexo: "M" }, 7);
  expect(listarLotes).toHaveBeenCalledWith(undefined, 7);
  expect(listarMaterialGenetico).not.toHaveBeenCalled();
  expect(listarServicos).toHaveBeenCalledWith(7);
});


it("consulta complementos pós-parto no sítio explícito com outro sítio ativo", async () => {
  vi.mocked(getPropriedadeAtiva).mockReturnValue(99);
  vi.mocked(reqV4).mockImplementation(async path => path === "/sanidade/doencas" ? [{ id: "rp", nome: "Retenção de placenta" }]
    : path === "/animais/a" ? { historicoPesagens: [{ id: "peso7", data: "2026-10-13", pesoKg: "450" }] } : []);
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" propriedadeId={7} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Pós-parto" }));
  fireEvent.click(within(screen.getByRole("group", { name: "Retenção de placenta" })).getByRole("radio", { name: "Sim" }));
  await alterarControle(screen.getByLabelText("Ocorrência sanitária de retenção"), { target: { value: "CRIAR" } });
  await esperarOpcao("Retenção de placenta");
  fireEvent.click(screen.getByRole("radio", { name: "Usar existente" }));
  await esperarOpcao("2026-10-13 · 450 kg");
  expect(reqV4).toHaveBeenCalledWith("/sanidade/doencas", undefined, "GET", 7);
  expect(reqV4).toHaveBeenCalledWith("/animais/a", undefined, "GET", 7);
});

it("atribui serviço sem perder centavos junto à origem documentada independente do estoque", async () => {
  localStorage.setItem("rionovo:usuario", JSON.stringify({ dono: true, areas: [], flags: [] }));
  vi.mocked(listarServicos).mockResolvedValue([{ id: "s", numero: 10, descricao: "Veterinário", data: "2026-10-12" }] as never);
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("mater", "Embrião identificado", [], "EMBRIAO")]);
  const registrar = vi.fn().mockResolvedValue(undefined);
  const props = { acao: "tentativa" as const, painel: painelSemGestacao, animalInicial: "a", dataInicial: "2026-10-13", onFechar: vi.fn(), onSalvo: vi.fn(), onRegistrar: registrar };
  const { unmount } = render(<FormReproducao {...props} />);
  expect(screen.getByRole("combobox", { name: "Material genético" }).textContent).toContain("Selecionar sêmen");
  await alterarControle(screen.getByLabelText("Procedimento"), { target: { value: "TE" } });
  expect(screen.getByText("100 · Matriz")).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Material genético" }).textContent).toContain("Selecionar embrião");
  expect(screen.queryByText(/Nenhum aviso de regra sanitária/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Idade documentada do embrião (dias)"), { target: { value: "8" } });
  await escolherCatalogo("Material genético", "Embrião identificado");
  fireEvent.change(screen.getByLabelText("Descreva a origem"), { target: { value: "Nota da central de embriões" } });
  fireEvent.click(screen.getByRole("switch", { name: "Informar serviço contratado" }));
  await esperarOpcao("#10 Veterinário");
  await alterarControle(screen.getByLabelText("Serviço financeiro"), { target: { value: "s" } });
  fireEvent.change(screen.getByLabelText("Valor atribuído ao Serviço (R$)"), { target: { value: "123.45" } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrar).toHaveBeenCalledOnce());
  expect(registrar.mock.calls[0][0]).toMatchObject({ tipo: "TE", idadeEmbriaoDias: 8, origem: "DOCUMENTADA", materialId: "mater",
    justificativaSemOrigem: "Nota da central de embriões", operacaoServicoId: "s", valorServicoAtribuido: "123.45" });
  expect(registrar.mock.calls[0][0]).not.toHaveProperty("produtoId");
  expect(registrar.mock.calls[0][0]).not.toHaveProperty("quantidade");
  unmount();
  localStorage.setItem("rionovo:usuario", JSON.stringify({ dono: false, areas: ["pecuaria"], flags: ["lancar"] }));
  render(<FormReproducao {...props} />);
  fireEvent.click(screen.getByRole("switch", { name: "Informar serviço contratado" }));
  await esperarOpcao("#10 Veterinário");
  await alterarControle(screen.getByLabelText("Serviço financeiro"), { target: { value: "s" } });
  expect(screen.queryByLabelText("Valor atribuído ao Serviço (R$)")).toBeNull();
});

it("registra o produto escolhido entre dois vínculos da mesma identidade com serviço contratado", async () => {
  localStorage.setItem("rionovo:usuario", JSON.stringify({ dono: true, areas: [], flags: [] }));
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("material-1", "Sêmen", [
    { id: "produto-1", nome: "Sêmen comprovado", unidade: "UN" }, { id: "produto-2", nome: "Sêmen de outra central", unidade: "DOSE" },
  ])]);
  vi.mocked(listarServicos).mockResolvedValue([{ id: "servico-1", numero: 20, descricao: "Inseminador" }] as never);
  const registrar = vi.fn().mockResolvedValue(undefined);
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" dataInicial="2026-10-13"
    onFechar={vi.fn()} onSalvo={vi.fn()} onRegistrar={registrar} />);
  await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "ESTOQUE" } });
  await escolherCatalogo("Produto do estoque", "Sêmen de outra central · saldo 3");
  fireEvent.click(screen.getByRole("switch", { name: "Informar serviço contratado" }));
  await esperarOpcao("#20 Inseminador");
  await alterarControle(screen.getByLabelText("Serviço financeiro"), { target: { value: "servico-1" } });
  fireEvent.change(screen.getByLabelText("Valor atribuído ao Serviço (R$)"), { target: { value: "20.00" } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrar).toHaveBeenCalledOnce());
  expect(registrar.mock.calls[0][0]).toMatchObject({ origem: "ESTOQUE", materialId: "material-1", produtoId: "produto-2",
    quantidade: 1, operacaoServicoId: "servico-1", valorServicoAtribuido: "20.00" });
  expect(listarReprodutoresInternos).not.toHaveBeenCalled();
  expect(listarAnimais).not.toHaveBeenCalled();
});

it("inicia o fato no dia local mesmo depois da virada UTC", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 22h de 17/out no fuso do usuário, já 18/out em UTC.
  vi.setSystemTime(new Date("2026-10-18T01:00:00Z"));
  const local = new Date();
  const esperado = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
  try {
    render(<FormReproducao acao="tentativa" painel={painel} animalInicial="a" onFechar={() => {}} onSalvo={() => {}} />);
    expect((screen.getByLabelText("Data do fato") as HTMLInputElement).value).toBe(esperado.split("-").reverse().join("/"));
  } finally { cleanup(); vi.useRealTimers(); }
});

async function esperarOpcao(nome: string | RegExp) {
  await waitFor(() => expect(Array.from(document.querySelectorAll("option")).some(o => typeof nome === "string" ? o.textContent === nome : nome.test(o.textContent ?? ""))).toBe(true));
}

describe("classe comprovada no histórico inicial", () => {
  function abrir() {
    render(<FormReproducao acao="situacao" painel={painelDesconhecida} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  }
  it("oferece apenas matrizes com situação desconhecida no seletor geral", async () => {
    const dados = { ...painelDesconhecida, animais: [
      ...painelDesconhecida.animais,
      ...["VAZIA", "GESTANTE", "AGUARDANDO_DIAGNOSTICO"].map(situacao => ({
        ...painel.animais[0], animalId: situacao, brinco: situacao, situacao,
      })),
    ] };
    render(<FormReproducao acao="situacao" painel={dados} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Animal"));
    expect(await screen.findByRole("option", { name: "100 Matriz" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /VAZIA|GESTANTE|AGUARDANDO_DIAGNOSTICO/ })).toBeNull();
  });

  it("inicia não determinada apesar do contador de partos e não envia classe presumida", async () => {
    abrir();
    expect(screen.getByLabelText("Classe na data do registro").textContent).toContain("Não determinada");
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/situacoes-iniciais", expect.not.objectContaining({ classeReprodutiva: expect.anything() }), "POST", 1));
  });
  it("exige evidência para a classe e envia a declaração explícita sem liberar o animal", async () => {
    abrir();
    await alterarControle(screen.getByLabelText("Classe na data do registro"), { target: { value: "NOVILHA" } });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await screen.findByText("Descreva a evidência da classe reprodutiva com pelo menos 5 caracteres.");
    expect(reqV4).not.toHaveBeenCalled();
    await alterarControle(screen.getByLabelText("Evidência ou referência"), { target: { value: "Nuliparidade conferida na origem" } });
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(reqV4).toHaveBeenCalledWith("/reproducao/situacoes-iniciais", expect.objectContaining({ classeReprodutiva: "NOVILHA", observacao: "Nuliparidade conferida na origem", situacao: "VAZIA" }), "POST", 1));
  });
  it("preserva evidência e classe no erro e reutiliza chave somente para o mesmo conteúdo", async () => {
    abrir();
    await alterarControle(screen.getByLabelText("Classe na data do registro"), { target: { value: "VACA" } });
    await alterarControle(screen.getByLabelText("Evidência ou referência"), { target: { value: "Parto confirmado no cadastro original" } });
    vi.mocked(reqV4).mockRejectedValueOnce(new Error("Conflito de histórico"));
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await screen.findByText("Conflito de histórico");
    const primeira = vi.mocked(reqV4).mock.calls[0][1];
    fireEvent.submit(document.getElementById("form-reproducao")!);
    await waitFor(() => expect(reqV4).toHaveBeenCalledTimes(2));
    expect(vi.mocked(reqV4).mock.calls[1][1]).toEqual(primeira);
  });
});

 it("aguarda catálogo de lotes antes de salvar a sugestão já recebida do Bezerreiro",async()=>{
  const lote={id:"bez",nome:"Bezerreiro",propriedadeId:7,propriedade:{id:7,nome:"Sede"},ativo:true,observacao:null,animaisAtivos:0};
  let liberar!:(lotes:typeof lote[])=>void;
  vi.mocked(listarLotes).mockReturnValue(new Promise(r=>{liberar=r;}));
  vi.mocked(consultarBezerreiro).mockResolvedValue({perfis:[{id:"perfil",ativo:true,loteId:"bez",lote}]});
  vi.mocked(registrarParto).mockResolvedValue({id:"p",animalId:"a",data:"2026-10-13"});
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" propriedadeId={7} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  await waitFor(()=>expect(consultarBezerreiro).toHaveBeenCalledWith("/configuracoes",7));
  fireEvent.submit(document.getElementById("form-reproducao")!);expect(registrarParto).not.toHaveBeenCalled();
  await act(async()=>liberar([lote]));
  await waitFor(()=>expect(screen.getByLabelText("Lote da cria").textContent).toContain("Bezerreiro"));
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(()=>expect(registrarParto).toHaveBeenCalledTimes(1));
  expect(vi.mocked(registrarParto).mock.calls[0][0].crias).toEqual([expect.objectContaining({loteId:"bez"})]);
 });

it.each([null,"INDICAR","NAO_INDICAR"] as const)("DG individual preserva decisão %s sem iniciar outro protocolo",async decisao=>{
 const p={...painel,animais:painel.animais.map(a=>({...a,situacao:"VAZIA",gestacao:null}))};
 vi.mocked(registrarAvaliacao).mockResolvedValue({id:"dg",animalId:"a",data:"2026-10-13"});
 render(<FormReproducao acao="avaliacao" painel={p} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()}/>);
 await esperarOpcao("Exame reprodutivo · v1");
 await alterarControle(screen.getByLabelText("Atendimento"),{target:{value:"REALIZADO"}});
 await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"),{target:{value:"NEGATIVO"}});
 if(decisao)await alterarControle(screen.getByLabelText("Indicação para nova IATF"),{target:{value:decisao}});
 fireEvent.submit(document.getElementById("form-reproducao")!);
 await waitFor(()=>expect(registrarAvaliacao).toHaveBeenCalledTimes(1));
 expect(vi.mocked(registrarAvaliacao).mock.calls[0][0].decisaoIatf).toBe(decisao??undefined);
 expect(vi.mocked(registrarAvaliacao).mock.calls[0][0].conduta).toBe(decisao==="INDICAR"?"IATF":undefined);
 expect(vi.mocked(reqV4).mock.calls.some(([path,body])=>path.includes("programacoes")&&!!body)).toBe(false);
});

it("tentativa individual mantém quantidade planejada visível no controle de exceção", async () => {
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("material", "Sêmen", [{ id: "p", nome: "Produto", unidade: "DOSE" }])]);
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" tentativaInicial={{ tipo: "IA", materialId: "material", quantidade: 2 }} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  expect(await screen.findByLabelText("Quantidade utilizada (doses)")).toHaveProperty("value", "2");
  expect(screen.getByRole("switch", { name: "Informar quantidade excepcional" })).toHaveProperty("checked", true);
});

it("DG individual oferece preparação somente depois de salvar e mantém recibo ao falhar navegação", async () => {
 const p={...painel,animais:painel.animais.map(a=>({...a,situacao:"VAZIA",gestacao:null}))};
 const preparar=vi.fn().mockImplementationOnce(()=>{throw new Error("Falha ao abrir");});
 vi.mocked(registrarAvaliacao).mockResolvedValue({id:"dg",animalId:"a",data:"2026-10-13"});
 render(<FormReproducao acao="avaliacao" painel={p} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} onPrepararIatf={preparar}/>);
 await esperarOpcao("Exame reprodutivo · v1");
 await alterarControle(screen.getByLabelText("Atendimento"),{target:{value:"REALIZADO"}});
 await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"),{target:{value:"NEGATIVO"}});
 await alterarControle(screen.getByLabelText("Indicação para nova IATF"),{target:{value:"INDICAR"}});
 expect(screen.queryByRole("button",{name:"Preparar próxima IATF"})).toBeNull();
 fireEvent.submit(document.getElementById("form-reproducao")!);
 fireEvent.click(await screen.findByRole("button",{name:"Preparar próxima IATF"}));
 expect(preparar).toHaveBeenCalledWith(["a"]);
 expect(screen.getByText(/Diagnóstico já salvo/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Preparar próxima IATF"}));
 expect(registrarAvaliacao).toHaveBeenCalledTimes(1);
});

it("avaliação contextual parcial confere efeitos antes de gravar e preserva chave, revisão e cuidado não selecionado", async () => {
  const salvo = vi.fn();
  const previa = {
    exame: {
      tipoExameId: "tipo",
      data: "2026-10-13",
      resultado: "NAO_AVALIADO",
      gestacaoCriada: false,
    },
    itens: [
      {
        codigo: "UTERO",
        rotulo: "Útero",
        tipo: "UTERO",
        campo: "OBS_UTERO",
        contextos: ["NOVILHA"],
        estado: "CONCLUSIVO",
      },
    ],
    condutas: [],
    necessidades: [
      {
        id: "d",
        finalidade: "DIAGNOSTICO",
        previstaPara: null,
        conclusaoCompativel: null,
        acao: "PRESERVAR",
      },
    ],
    necessidadesGeradas: [],
    revisao: "f".repeat(64),
  };
  vi.mocked(reqV4).mockImplementation(async (path) => {
    if (path.startsWith("/reproducao/tipos-exame"))
      return [
        {
          id: "tipo",
          nome: "Exame reprodutivo",
          padraoReprodutivo: true,
          tipoResultado: "MULTIPLO",
          formatoExameHash: "a".repeat(64),
          campos: [
            { codigo: "OBS_UTERO", rotulo: "Achado uterino", tipo: "TEXTO" },
          ],
          ativo: true,
        },
      ];
    if (path.startsWith("/reproducao/avaliacoes/contexto/catalogo"))
      return {
        catalogo: {
          id: "catalogo",
          versao: 1,
          tipoExameId: "tipo",
          itens: [
            {
              codigo: "UTERO",
              rotulo: "Útero",
              tipo: "UTERO",
              campo: "OBS_UTERO",
              contextos: ["NOVILHA"],
            },
          ],
          condutas: [],
        },
        sugeridos: ["UTERO"],
      };
    if (path.startsWith("/reproducao/acompanhamento?"))
      return {
        itens: [
          {
            id: "d",
            finalidade: "DIAGNOSTICO",
            tentativaId: null,
            gestacaoId: "g",
            previstaPara: null,
          },
        ],
        total: 1,
        pagina: 1,
        porPagina: 10,
      };
    if (path === "/reproducao/avaliacoes/contexto/previa") return previa;
    return [];
  });
  vi.mocked(registrarAvaliacao).mockResolvedValue({
    id: "avaliacao-contextual",
    animalId: "a",
    data: "2026-10-13",
  });
  render(
    <FormReproducao
      acao="avaliacao"
      painel={painel}
      animalInicial="a"
      dataInicial="2026-10-13"
      demandaInicial={{ id: "d", tentativaId: null, gestacaoId: "g" }}
      onFechar={vi.fn()}
      onSalvo={salvo}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /Usar catálogo do sítio/ }),
  );
  await alterarControle(
    screen.getByRole("combobox", { name: "Estado de Útero" }),
    { target: { value: "CONCLUSIVO" } },
  );
  fireEvent.change(screen.getByLabelText(/Achado uterino/), {
    target: { value: "Observação estruturada" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Conferir efeitos" }));
  await screen.findByRole("button", { name: "Confirmar avaliação conferida" });
  expect(registrarAvaliacao).not.toHaveBeenCalled();
  expect(screen.getByText(/Permanece pendente/)).toBeTruthy();
  const entrada = vi
    .mocked(reqV4)
    .mock.calls.find(
      ([path]) => path === "/reproducao/avaliacoes/contexto/previa",
    )?.[1];
  expect(entrada).toEqual(
    expect.objectContaining({
      resultado: "NAO_AVALIADO",
      realizadoSemDG: true,
      resultados: [{ campo: "OBS_UTERO", valor: "Observação estruturada" }],
      avaliacaoContextual: {
        catalogoId: "catalogo",
        itens: [{ codigo: "UTERO", estado: "CONCLUSIVO" }],
        condutas: [],
      },
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Confirmar avaliação conferida" }),
  );
  await waitFor(() => expect(registrarAvaliacao).toHaveBeenCalledTimes(1));
  expect(vi.mocked(registrarAvaliacao).mock.calls[0][0]).toEqual({
    ...entrada,
    revisaoContextual: previa.revisao,
  });
  expect(salvo).toHaveBeenCalledTimes(1);
});

it("parto com ocorrência nova de RP confere os impactos e envia a confirmação na mesma ação CRIAR", async () => {
  vi.mocked(reqV4).mockImplementation(async path => path === "/sanidade/doencas" ? [{ id: "rp", nome: "Retenção de placenta" }] : []);
  vi.mocked(reqSanidade).mockImplementation(async (_path, init) => previaImpactosTeste(JSON.parse(String(init?.body))));
  vi.mocked(registrarParto).mockResolvedValue({ id: "p", animalId: "a", data: "2026-10-13" });
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" propriedadeId={7} dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Pós-parto" }));
  fireEvent.click(within(screen.getByRole("group", { name: "Retenção de placenta" })).getByRole("radio", { name: "Sim" }));
  await alterarControle(screen.getByLabelText("Ocorrência sanitária de retenção"), { target: { value: "CRIAR" } }); await esperarOpcao("Retenção de placenta");
  await alterarControle(screen.getByLabelText("Doença da ocorrência *"), { target: { value: "rp" } });
  await alterarControle(screen.getByLabelText("Início real da ocorrência *"), { target: { value: "2026-10-14" } });
  fireEvent.submit(document.getElementById("form-reproducao")!); await screen.findByText("Preparo autorizado · v2"); expect(registrarParto).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Motivo da confirmação"), { target: { value: "Impacto da RP conferido" } }); fireEvent.click(screen.getByLabelText(/Conferi as participações/)); fireEvent.click(screen.getByRole("button", { name: "Confirmar dados e impactos" }));
  await waitFor(() => expect(registrarParto).toHaveBeenCalledWith(expect.objectContaining({ propriedadeId: 7, ocorrenciaRetencao: { acao: "CRIAR", doencaId: "rp", inicio: "2026-10-14", impacto: { revisao: "a".repeat(64), motivo: "Impacto da RP conferido" } } })));
  expect(reqSanidade).toHaveBeenCalledWith("/impactos-protocolares/previa", expect.objectContaining({ body: JSON.stringify({ origem: "OCORRENCIA", animalId: "a", propriedadeId: 7, data: "2026-10-14", doencaId: "rp" }) }), 7);
});

it("confere a previsão da TE antes de gravar o DG com a mesma revisão", async () => {
  const registrar = vi.fn().mockResolvedValue({ id: "dg" });
  render(<FormReproducao acao="avaliacao" painel={{ ...painelSemGestacao,
    tentativas: [{ id: "te", tipo: "TE", data: "2026-03-08", animalId: "a", status: "VALIDO" }],
  }} animalInicial="a" dataInicial="2026-04-08" onFechar={vi.fn()} onSalvo={vi.fn()} onRegistrar={registrar}/>);
  await esperarOpcao("Exame reprodutivo · v1");
  await alterarControle(screen.getByLabelText("Atendimento"), { target: { value: "REALIZADO" } });
  await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"), { target: { value: "POSITIVO" } });
  await alterarControle(screen.getByLabelText("Tentativa relacionada"), { target: { value: "te" } });
  vi.mocked(reqV4).mockResolvedValueOnce({
    previsaoParto: "2026-12-09", previsaoPartoOrigem: "CALCULADA", previsaoPartoDataBase: "2026-03-08",
    previsaoPartoDuracaoDias: 283, previsaoPartoIdadeEmbriaoDias: 7, previsaoPartoFonteIdadeEmbriao: "SITIO", revisaoPrevisao: "calculada",
  });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  expect(await screen.findByText("09/12/2026")).toBeTruthy();
  expect(screen.getByText(/embrião D7 \(padrão do sítio\)/)).toBeTruthy();
  expect(registrar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar avaliação conferida" }));
  await waitFor(() => expect(registrar).toHaveBeenCalledWith(expect.objectContaining({
    animalId: "a", tentativaId: "te", revisaoPrevisao: "calculada",
  })));
});

it("a página de avaliação conserva o exame completo e exige conferência antes de gravar", async () => {
  const registrar = vi.fn().mockResolvedValue({ id: "exame" });
  const salvo = vi.fn();
  render(<FormReproducao pagina acao="avaliacao" painel={painel} animalInicial="a" onFechar={vi.fn()} onSalvo={salvo} onRegistrar={registrar} />);
  await esperarOpcao("Exame reprodutivo · v1");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await screen.findByText("Informe o tipo de exame, a conclusão e o sexo fetal quando houver sexagem.");
  expect(registrar).not.toHaveBeenCalled();
  await alterarControle(screen.getByLabelText("Atendimento"), {target:{value:"REALIZADO"}});
  await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"), {target:{value:"INCONCLUSIVO"}});
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await screen.findByRole("region", {name:"Conferência da avaliação"});
  expect(registrar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name:"Voltar à avaliação"}));
  expect(screen.getByLabelText("Conclusão sobre a gestação").textContent).toContain("Inconclusivo");
  fireEvent.submit(document.getElementById("form-reproducao")!);
  fireEvent.click(await screen.findByRole("button", {name:"Confirmar avaliação conferida"}));
  await waitFor(() => expect(salvo).toHaveBeenCalledTimes(1));
  expect(registrar).toHaveBeenCalledWith(expect.objectContaining({animalId:"a", resultado:"INCONCLUSIVO", tipoExameId:"tipo", gestacaoId:"g"}));
});

it("a avaliação em página protege o rascunho ao cancelar, trocar de rota ou fechar a janela", async () => {
  const fechar = vi.fn();
  render(<FormReproducao pagina acao="avaliacao" painel={painel} animalInicial="a" onFechar={fechar} onSalvo={vi.fn()} />);
  await esperarOpcao("Exame reprodutivo · v1");
  fireEvent.change(screen.getByLabelText("Motivo / observação"), {target:{value:"Exame em preenchimento"}});
  const antesDeSair = new Event("beforeunload", {cancelable:true});
  window.dispatchEvent(antesDeSair);
  expect(antesDeSair.defaultPrevented).toBe(true);
  const navegar = vi.fn();
  let saida: void | Promise<boolean> = undefined;
  act(() => { saida = executarComGuardaNavegacao(navegar); });
  fireEvent.click(await screen.findByRole("button", {name:"Continuar editando"}));
  await act(async () => { await saida; });
  expect(navegar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name:"Cancelar"}));
  expect(fechar).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", {name:"Descartar alterações"}));
  expect(fechar).toHaveBeenCalledOnce();
});

it("a avaliação salva libera a navegação para preparar IATF sem descartar o fato confirmado", async () => {
  const p = {...painel, animais:painel.animais.map(a => ({...a,situacao:"VAZIA",gestacao:null}))};
  vi.mocked(registrarAvaliacao).mockResolvedValue({id:"dg",animalId:"a",data:"2026-10-13"});
  const navegar = vi.fn();
  const preparar = vi.fn(() => { void executarComGuardaNavegacao(navegar); });
  render(<FormReproducao pagina acao="avaliacao" painel={p} animalInicial="a" onFechar={vi.fn()} onSalvo={vi.fn()} onPrepararIatf={preparar}/>);
  await esperarOpcao("Exame reprodutivo · v1");
  await alterarControle(screen.getByLabelText("Atendimento"),{target:{value:"REALIZADO"}});
  await alterarControle(screen.getByLabelText("Conclusão sobre a gestação"),{target:{value:"NEGATIVO"}});
  await alterarControle(screen.getByLabelText("Indicação para nova IATF"),{target:{value:"INDICAR"}});
  fireEvent.submit(document.getElementById("form-reproducao")!);
  fireEvent.click(await screen.findByRole("button",{name:"Confirmar avaliação conferida"}));
  fireEvent.click(await screen.findByRole("button",{name:"Preparar próxima IATF"}));
  await waitFor(() => expect(navegar).toHaveBeenCalledOnce());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(registrarAvaliacao).toHaveBeenCalledTimes(1);
});

it("mudar somente a data pelo calendário protege a avaliação ao sair", async () => {
  const fechar = vi.fn();
  render(<FormReproducao pagina acao="avaliacao" painel={painel} animalInicial="a" dataInicial="2026-11-07" onFechar={fechar} onSalvo={vi.fn()}/>);
  await esperarOpcao("Exame reprodutivo · v1");
  const campoData = screen.getByLabelText("Data do fato").closest("div")!;
  fireEvent.click(within(campoData).getByRole("button", {name:"Abrir calendário"}));
  const dias = screen.getAllByRole("button", {name:"8 de novembro de 2026"});
  fireEvent.click(dias[0]);
  fireEvent.click(screen.getByRole("button", {name:"Cancelar"}));
  await screen.findByRole("dialog", {name:"Descartar alterações?"});
  expect(fechar).not.toHaveBeenCalled();
});

it("apresenta observação e brinco opcionais e exige explicação para aborto", async () => {
  vi.mocked(registrarParto).mockResolvedValue({id:"p",animalId:"a",data:"2026-10-13"});
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()}/>);
  expect(screen.getByLabelText("Observações do parto")).toBeTruthy();
  expect(screen.getByLabelText("Brinco")).toBeTruthy();
  expect(screen.queryByText(/Pessoa que realizou o manejo/)).toBeNull();
  await waitFor(() => expect(screen.queryByText("Consultando sugestão de Bezerreiro…")).toBeNull());
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrarParto).toHaveBeenCalled());
  expect(vi.mocked(registrarParto).mock.calls[0][0]).toMatchObject({ observacao: null, crias: [expect.not.objectContaining({ brinco: expect.any(String) })] });
  fireEvent.click(screen.getByRole("radio", { name: "Aborto" }));
  const explicacao = screen.getByLabelText(/^Explicação do aborto/);
  fireEvent.click(screen.getByRole("button", { name: "Pós-parto" }));
  fireEvent.invalid(explicacao);
  await waitFor(() => expect(screen.getByRole("button", { name: "Parto e crias" }).getAttribute("aria-expanded")).toBe("true"));
});

it("preserva o rascunho entre seções e revela campo nativamente inválido", async () => {
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  const peso = screen.getByLabelText("Peso ao nascer (kg)") as HTMLInputElement;
  fireEvent.change(peso, { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Pós-parto" }));
  expect(screen.getByRole("button", { name: "Parto e crias" }).getAttribute("aria-expanded")).toBe("false");
  const relatar = vi.spyOn(peso, "reportValidity");
  fireEvent.invalid(peso);
  await waitFor(() => expect(document.activeElement).toBe(peso));
  expect(relatar).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Parto e crias" }).getAttribute("aria-expanded")).toBe("true");
  expect(peso.value).toBe("0");
});

it("reabre e foca a data de peso mesmo após preencher ocorrência de retenção", async () => {
  vi.mocked(reqV4).mockImplementation(async path => path === "/sanidade/doencas" ? [{ id: "rp", nome: "Retenção de placenta" }] : []);
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" propriedadeId={7} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Pós-parto" }));
  fireEvent.click(within(screen.getByRole("group", { name: "Retenção de placenta" })).getByRole("radio", { name: "Sim" }));
  await alterarControle(screen.getByLabelText("Ocorrência sanitária de retenção"), { target: { value: "CRIAR" } });
  await esperarOpcao("Retenção de placenta");
  await alterarControle(screen.getByLabelText("Doença da ocorrência *"), { target: { value: "rp" } });
  await alterarControle(screen.getByLabelText("Início real da ocorrência *"), { target: { value: "2026-10-14" } });
  fireEvent.click(screen.getByRole("radio", { name: "Registrar pesagem" }));
  const data = screen.getByLabelText("Data real da pesagem *");
  fireEvent.click(screen.getByRole("button", { name: "Parto e crias" }));
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(document.activeElement).toBe(data));
  expect(screen.getByRole("button", { name: "Pós-parto" }).getAttribute("aria-expanded")).toBe("true");
});

it("mantém o primeiro erro visível quando outro campo inválido está recolhido", () => {
  render(<FormReproducao acao="parto" painel={painel} animalInicial="a" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Pós-parto" }));
  fireEvent.click(screen.getByRole("radio", { name: "Registrar pesagem" }));
  const data = screen.getByLabelText("Data real da pesagem *");
  fireEvent.change(data, { target: { value: "12/" } });
  fireEvent.click(screen.getByRole("button", { name: "Parto e crias" }));
  const peso = screen.getByLabelText("Peso ao nascer (kg)");
  fireEvent.change(peso, { target: { value: "0" } });
  fireEvent.invalid(peso);
  fireEvent.invalid(data);
  expect(screen.getByRole("button", { name: "Parto e crias" }).getAttribute("aria-expanded")).toBe("true");
});

it("IA avulsa exige justificativa para duas doses e envia o produto e a revisão sanitária", async () => {
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("m", "Touro", [{ id: "p", nome: "Sêmen A", unidade: "DOSE" }])]);
  vi.mocked(registrarTentativa).mockResolvedValue({} as never);
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "ESTOQUE" } });
  await escolherCatalogo("Produto do estoque", "Sêmen A · saldo 3");
  expect(screen.queryByLabelText("Touro")).toBeNull();
  expect(screen.queryByLabelText("Quantidade utilizada (doses)")).toBeNull();
  fireEvent.click(screen.getByRole("switch", { name: "Informar quantidade excepcional" }));
  fireEvent.change(screen.getByLabelText("Quantidade utilizada (doses)"), { target: { value: "2" } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  expect(await screen.findByText(/Informe o motivo da quantidade excepcional/)).toBeTruthy();
  expect(registrarTentativa).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Motivo da quantidade excepcional"), { target: { value: "Duas doses conforme atendimento" } });
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrarTentativa).toHaveBeenCalledOnce());
  expect(vi.mocked(registrarTentativa).mock.calls[0][0]).toMatchObject({ tipo: "IA", origem: "ESTOQUE", materialId: "m",
    produtoId: "p", quantidade: 2, motivoQuantidadeExcepcional: "Duas doses conforme atendimento", revisaoSanitaria: "rev" });
  expect(vi.mocked(registrarTentativa).mock.calls[0][0]).not.toHaveProperty("touroExternoId");
  expect(vi.mocked(registrarTentativa).mock.calls[0][0]).not.toHaveProperty("idadeEmbriaoDias");
});

it("exige quantidade explícita para produto em outra unidade", async () => {
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("m", "Touro", [
    { id: "p1", nome: "Dose", unidade: "DOSE" }, { id: "p2", nome: "Líquido", unidade: "ML" },
  ])]);
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "ESTOQUE" } });
  await escolherCatalogo("Produto do estoque", "Dose · saldo 3");
  expect(screen.queryByLabelText("Quantidade utilizada (doses)")).toBeNull();
  await escolherCatalogo("Produto do estoque", "Líquido · saldo 3");
  expect(screen.getByLabelText("Quantidade utilizada (ML)")).toHaveProperty("value", "");
  fireEvent.submit(document.getElementById("form-reproducao")!);
  expect(await screen.findByText("Informe a quantidade utilizada.")).toBeTruthy();
});

it("limpa produto e exceção ao trocar de origem", async () => {
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("m", "Touro", [{ id: "p", nome: "Sêmen", unidade: "DOSE" }])]);
  vi.mocked(registrarTentativa).mockResolvedValue({} as never);
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "ESTOQUE" } });
  await escolherCatalogo("Produto do estoque", "Sêmen · saldo 3");
  fireEvent.click(screen.getByRole("switch", { name: "Informar quantidade excepcional" }));
  fireEvent.change(screen.getByLabelText("Quantidade utilizada (doses)"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Motivo da quantidade excepcional"), { target: { value: "Motivo anterior válido" } });
  await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "DOCUMENTADA" } });
  expect(screen.queryByRole("combobox", { name: "Produto do estoque" })).toBeNull();
  expect(screen.queryByRole("switch", { name: "Informar quantidade excepcional" })).toBeNull();
  await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "ESTOQUE" } });
  expect((await screen.findByRole("combobox", { name: "Produto do estoque" })).textContent).toContain("Selecionar sêmen");
  await escolherCatalogo("Produto do estoque", "Sêmen · saldo 3");
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrarTentativa).toHaveBeenCalledOnce());
  expect(vi.mocked(registrarTentativa).mock.calls[0][0]).toHaveProperty("quantidade", 1);
  expect(vi.mocked(registrarTentativa).mock.calls[0][0]).not.toHaveProperty("motivoQuantidadeExcepcional");
});

it("revalida aviso e preserva rascunho quando a situação muda antes de salvar", async () => {
  let revisao = "rev-1";
  vi.mocked(listarMaterialGenetico).mockResolvedValue([material("m", "Catálogo", [])]);
  vi.mocked(reqV4).mockImplementation(async () => ({ animalId:"a", data:"2026-10-13", tipo:"IA", propriedadeId:2, propriedadeNome:"Sítio antigo", cobertura:"INCOMPLETA", avaliacao:"AVISO", revisaoSanitaria:revisao, alertas:[{ id:revisao, efeito:"ALERTAR", motivo:"Acompanhamento", origem:"REGRA_ATUAL_SITIO" }], ocorrencias:[], aplicacoes:[], carencias:null }));
  vi.mocked(registrarTentativa).mockImplementationOnce(async () => { revisao = "rev-2"; throw new RebanhoApiError("Mudou", 409, "REVISAO_SANITARIA_ALTERADA", "cienciaSanitaria"); });
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await screen.findByText("Acompanhamento");
  await waitFor(() => expect(listarServicos).toHaveBeenCalledWith(2));
  await escolherCatalogo("Material genético", "Catálogo");
  expect(listarMaterialGenetico).toHaveBeenCalledWith(expect.objectContaining({ tipo: "SEMEN" }), 2);
  expect(listarReprodutoresInternos).not.toHaveBeenCalled();
  expect(listarAnimais).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Descreva a origem"), { target: { value:"Registro histórico" } });
  fireEvent.click(screen.getByRole("switch", { name: /Estou ciente dos avisos/ }));
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await waitFor(() => expect(registrarTentativa).toHaveBeenCalledTimes(1));
  expect(vi.mocked(registrarTentativa).mock.calls[0][0]).toMatchObject({ propriedadeId: 2, revisaoSanitaria: "rev-1", cienciaSanitaria: true });
  await screen.findByText(/conferência sanitária mudou/);
  await waitFor(() => expect((screen.getByRole("switch", { name: /Estou ciente dos avisos/ }) as HTMLInputElement).checked).toBe(false));
  expect((screen.getByLabelText("Descreva a origem") as HTMLInputElement).value).toBe("Registro histórico");
  fireEvent.submit(document.getElementById("form-reproducao")!);
  await screen.findByText("Confirme a ciência dos avisos sanitários.");
  expect(registrarTentativa).toHaveBeenCalledTimes(1);
});

it("descarta resposta anterior ao trocar procedimento e exige nova ciência", async () => {
  let concluirPrimeira!: (value: unknown) => void;
  const primeira = new Promise(resolve => { concluirPrimeira = resolve; });
  const aviso = (tipo: string, motivo: string) => ({ animalId:"a", data:"2026-10-13", tipo, propriedadeId:1, propriedadeNome:"Sítio", cobertura:"INCOMPLETA", avaliacao:"AVISO", revisaoSanitaria:tipo, alertas:[{id:tipo, efeito:"ALERTAR", motivo, origem:"REGRA_ATUAL_SITIO"}], ocorrencias:[], aplicacoes:[], carencias:null });
  vi.mocked(reqV4).mockImplementation(async path => path.includes("tipo=IA") ? primeira : aviso("TE", "Aviso de TE"));
  render(<FormReproducao acao="tentativa" painel={painel} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await alterarControle(screen.getByLabelText("Procedimento"), { target: { value:"TE" } });
  await screen.findByText("Aviso de TE");
  await act(async () => { concluirPrimeira(aviso("IA", "Aviso antigo")); });
  expect(screen.queryByText("Aviso antigo")).toBeNull();
  expect((screen.getByRole("switch", { name:/Estou ciente dos avisos/ }) as HTMLInputElement).checked).toBe(false);
});

it("bloqueia pela gestação na data e oferece o destino exato da etapa ativa", async () => {
  vi.mocked(reqV4).mockResolvedValue({ animalId: "a", data: "2026-10-13", tipo: "IA", propriedadeId: 1, propriedadeNome: "Sítio",
    cobertura: "INCOMPLETA", avaliacao: "SEM_ALERTAS", revisaoSanitaria: "rev", alertas: [], ocorrencias: [], aplicacoes: [], carencias: null,
    gestacaoVigente: true, protocoloAtivo: { nome: "IATF setembro", etapaNome: "Diagnóstico", etapaId: "etapa", programacaoId: "grupo", participacaoId: "participacao", tarefaId: "tarefa" } });
  render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  const link = await screen.findByRole("link", { name: "Abrir etapa" });
  const destino = new URL(link.getAttribute("href")!, "http://localhost");
  expect(destino.pathname).toBe("/pecuaria/reproducao/programacoes/grupo");
  expect(destino.searchParams.get("etapaId")).toBe("etapa");
  expect(destino.searchParams.get("protocoloBusca")).toBe("100");
  expect(screen.getByRole("button", { name: "Confirmar registro" })).toHaveProperty("disabled", true);
  expect(screen.getByText(/está gestante na data do fato/)).toBeTruthy();
  fireEvent.submit(document.getElementById("form-reproducao")!);
  expect(registrarTentativa).not.toHaveBeenCalled();
});

describe("touros internos da tentativa individual", () => {
  function abrirCobertura() {
    vi.mocked(reqV4).mockResolvedValue({
      animalId: "a", data: "2026-10-13", tipo: "COBERTURA", propriedadeId: 2, propriedadeNome: "Sítio anterior",
      cobertura: "INCOMPLETA", avaliacao: "SEM_ALERTAS", revisaoSanitaria: "revisao",
      alertas: [], ocorrencias: [], aplicacoes: [], carencias: null,
    });
    const salvo = vi.fn();
    render(<FormReproducao acao="tentativa" painel={painelSemGestacao} animalInicial="a" dataInicial="2026-10-13"
      propriedadeId={7} tentativaInicial={{ tipo: "COBERTURA" }} onFechar={vi.fn()} onSalvo={salvo} />);
    return salvo;
  }

  it("registra cobertura sem Serviço com o touro que estava no sítio na data anterior à transferência", async () => {
    vi.mocked(listarReprodutoresInternos).mockResolvedValue([{ id: "touro-1", brinco: "Touro transferido" }]);
    vi.mocked(listarServicos).mockResolvedValueOnce([]);
    vi.mocked(registrarTentativa).mockResolvedValueOnce({ id: "tentativa", animalId: "a", data: "2026-10-13" });
    const salvo = abrirCobertura();
    await esperarOpcao("Touro transferido");
    expect(listarReprodutoresInternos).toHaveBeenCalledWith("a", "2026-10-13", 2, expect.any(AbortSignal));
    expect(listarAnimais).not.toHaveBeenCalled();
    await alterarControle(screen.getByLabelText("Touro"), { target: { value: "touro-1" } });
    fireEvent.change(screen.getByLabelText("Descreva a origem"), { target: { value: "Cobertura observada" } });
    const formulario = document.querySelector<HTMLFormElement>("#form-reproducao")!;
    expect(formulario.checkValidity()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar registro" }));
    await waitFor(() => expect(salvo).toHaveBeenCalledOnce());
    expect(registrarTentativa).toHaveBeenCalledWith(expect.objectContaining({
      animalId: "a", propriedadeId: 2, data: "2026-10-13", tipo: "COBERTURA", touroId: "touro-1",
    }));
    expect(vi.mocked(registrarTentativa).mock.calls[0][0]).not.toHaveProperty("operacaoServicoId");
  });

  it("revalida a seleção ao mudar a data no mesmo sítio e descarta a resposta atrasada", async () => {
    let concluirAtrasada!: (itens: ReprodutorInterno[]) => void;
    const atrasada = new Promise<ReprodutorInterno[]>(resolver => { concluirAtrasada = resolver; });
    vi.mocked(listarReprodutoresInternos)
      .mockResolvedValueOnce([{ id: "touro-1", brinco: "Touro do dia 13" }])
      .mockReturnValueOnce(atrasada)
      .mockResolvedValueOnce([{ id: "touro-3", brinco: "Touro do dia 15" }]);
    abrirCobertura();
    await esperarOpcao("Touro do dia 13");
    const touro = screen.getByLabelText("Touro");
    await alterarControle(touro, { target: { value: "touro-1" } });

    const data = screen.getByLabelText("Data do fato");
    fireEvent.change(data, { target: { value: "14/10/2026" } });
    await waitFor(() => expect(listarReprodutoresInternos).toHaveBeenCalledWith("a", "2026-10-14", 2, expect.any(AbortSignal)));
    await screen.findByText(/Consultando touros internos/);
    expect(touro.textContent).not.toContain("Touro do dia 13");
    fireEvent.submit(document.getElementById("form-reproducao")!);
    expect(registrarTentativa).not.toHaveBeenCalled();

    const sinalAtrasado = vi.mocked(listarReprodutoresInternos).mock.calls[1][3];
    fireEvent.change(data, { target: { value: "15/10/2026" } });
    await esperarOpcao("Touro do dia 15");
    expect(listarReprodutoresInternos).toHaveBeenCalledWith("a", "2026-10-15", 2, expect.any(AbortSignal));
    expect(sinalAtrasado.aborted).toBe(true);
    await act(async () => { concluirAtrasada([{ id: "touro-2", brinco: "Touro do dia 14" }]); });
    expect(Array.from(document.querySelectorAll("option")).map(o => o.textContent)).not.toContain("Touro do dia 14");
    expect(touro.textContent).toContain("Selecione");
  });

  it("permite escolher o touro externo quando o catálogo interno falha e conserva a escolha ao repetir", async () => {
    vi.mocked(listarGenitores).mockResolvedValue([{ id: "externo-1", nome: "Touro outro rebanho" }] as never);
    vi.mocked(listarReprodutoresInternos)
      .mockRejectedValueOnce(new Error("Consulta indisponível"))
      .mockResolvedValueOnce([{ id: "touro-1", brinco: "Touro do sítio" }]);
    abrirCobertura();
    await screen.findByText(/Não foi possível consultar os touros internos/);
    const touro = screen.getByLabelText("Touro");
    await esperarOpcao("Touro outro rebanho · externo");
    await alterarControle(touro, { target: { value: "externo:externo-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Repetir consulta de touros" }));
    await esperarOpcao("Touro do sítio");
    expect(screen.queryByText(/Não foi possível consultar os touros internos/)).toBeNull();
    expect(touro.textContent).toContain("Touro outro rebanho · externo");
  });
});

describe("lançamentos no modal da matriz", () => {
  it("mantém a aptidão avulsa como exame realizado ao trocar o tipo de exame", async () => {
    const consultar = vi.mocked(reqV4);
    const padrao = consultar.getMockImplementation()!;
    consultar.mockImplementation(async (...args) => args[0].includes("/reproducao/tipos-exame") ? [
      { id: "tipo", nome: "Exame reprodutivo", ativo: true, campos: [] },
      { id: "outro", nome: "Outro exame", ativo: true, campos: [] },
    ] : padrao(...args));
    render(<FormReproducao modalMatriz acao="avaliacao" painel={painelSemGestacao} animalInicial="a"
      dataInicial="2026-10-13" onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await esperarOpcao("Outro exame · v1");
    await alterarControle(screen.getByLabelText("Finalidade do exame"), { target: { value: "APTIDAO" } });
    fireEvent.click(screen.getByRole("radio", { name: "Apta" }));
    await alterarControle(screen.getByLabelText("Tipo de exame"), { target: { value: "outro" } });
    expect(screen.queryByLabelText("Motivo do não atendimento")).toBeNull();
    expect(screen.getByRole("radio", { name: "Apta" })).toHaveProperty("checked", true);
    await alterarControle(screen.getByLabelText("Responsável pelo exame"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Conferir avaliação" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar avaliação conferida" }));
    await waitFor(() => expect(registrarAvaliacao).toHaveBeenCalledWith(expect.objectContaining({
      realizadoSemDG: true, resultadoAptidao: "APTO", tipoExameId: "outro", responsavelUsuarioId: 3,
    })));
  });

  it("envia data de reagendamento sem retorno de aptidão inválido no exame não realizado", async () => {
    const registrar = vi.fn().mockResolvedValue(undefined);
    render(<FormReproducao modalMatriz acao="avaliacao" painel={painelSemGestacao} animalInicial="a"
      dataInicial="2026-10-13" finalidadeInicial="DIAGNOSTICO" onRegistrar={registrar}
      onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await esperarOpcao("Exame reprodutivo · v1");
    await alterarControle(screen.getByLabelText("Atendimento"), { target: { value: "NAO_REALIZADO" } });
    fireEvent.change(screen.getByLabelText("Motivo do não atendimento"), { target: { value: "Animal ausente" } });
    fireEvent.change(screen.getByLabelText("Reagendar para"), { target: { value: "20/10/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Revisar diagnóstico" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar avaliação conferida" }));
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({
      resultado: "NAO_AVALIADO", motivo: "Animal ausente", retornoEm: "2026-10-20", retornoAptidaoEm: null,
    }));
  });

  it("bloqueia a revisão por aptidão pendente e reconfere a nova data antes de liberar", async () => {
    vi.mocked(reqV4).mockImplementation(async path => ({
      propriedadeId: 1, propriedadeNome: "Sítio", cobertura: "INCOMPLETA", avaliacao: "SEM_ALERTAS",
      revisaoSanitaria: "rev", alertas: [], ocorrencias: [], aplicacoes: [], carencias: null,
      aptidao: path.includes("2026-10-13") ? "PENDENTE" : "APTA",
    }));
    render(<FormReproducao modalMatriz acao="tentativa" painel={painelSemGestacao} animalInicial="a"
      dataInicial="2026-10-13" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: "Inseminação" }));
    await screen.findByText(/Aptidão pendente na data/);
    const revisar = screen.getByRole("button", { name: "Revisar tentativa" });
    expect(revisar).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Data da tentativa"), { target: { value: "14/10/2026" } });
    await waitFor(() => expect(revisar).toHaveProperty("disabled", false));
    expect(screen.queryByText(/Aptidão pendente na data/)).toBeNull();
  });

  it("identifica a partida por código na escolha e mostra a validade uma única vez na revisão", async () => {
    const item = material("m", "Touro", [{ id: "p", nome: "Sêmen", unidade: "DOSE" }]);
    item.produtos[0].rastrearPartidas = true;
    vi.mocked(listarMaterialGenetico).mockResolvedValue([item]);
    vi.mocked(listarPartidasNutricionais).mockResolvedValueOnce([{
      id: "lote", codigo: "AP-08", nome: "Sêmen — validade 01/01/2027", saldo: "2",
      validade: "2027-01-01", origemRastreio: "ENTRADA",
    }]);
    render(<FormReproducao modalMatriz acao="tentativa" painel={painelSemGestacao} animalInicial="a"
      dataInicial="2026-10-13" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: "Inseminação" }));
    await alterarControle(screen.getByLabelText("Origem do material"), { target: { value: "ESTOQUE" } });
    await escolherCatalogo("Produto do estoque", "Sêmen · saldo 3");
    await escolherCatalogo("Lote de estoque", "AP-08 · saldo 2 · validade 01/01/2027");
    fireEvent.click(screen.getByRole("button", { name: "Revisar tentativa" }));
    const revisao = within(await screen.findByLabelText("Dados a registrar"));
    expect(revisao.getByText("AP-08")).toBeTruthy();
    expect(revisao.getAllByText(/01\/01\/2027/)).toHaveLength(1);
  });

  it.each([["INDICAR", "Indicar para nova IATF"], ["NAO_INDICAR", "Não indicar neste atendimento"]])(
    "confere a decisão de nova IATF no negativo (%s)", async (decisao, rotulo) => {
      render(<FormReproducao modalMatriz acao="avaliacao" painel={painelSemGestacao} animalInicial="a"
        dataInicial="2026-10-13" finalidadeInicial="DIAGNOSTICO" onFechar={vi.fn()} onSalvo={vi.fn()} />);
      await esperarOpcao("Exame reprodutivo · v1");
      fireEvent.click(screen.getByRole("radio", { name: "Negativo" }));
      await alterarControle(screen.getByLabelText("Indicação para nova IATF"), { target: { value: decisao } });
      fireEvent.click(screen.getByRole("button", { name: "Revisar diagnóstico" }));
      const revisao = await screen.findByRole("region", { name: "Conferência da avaliação" });
      expect(within(revisao).getByText(rotulo)).toBeTruthy();
    },
  );

  it("pré-seleciona só tentativa elegível e preserva o diagnóstico ao voltar da revisão", async () => {
    const registrar = vi.fn().mockResolvedValue(undefined);
    const tentativas: PainelReprodutivo["tentativas"] = [
      { id: "anterior", animalId: "a", data: "2026-09-01", tipo: "TE", propriedadeId: 1 },
      { id: "outra-fazenda", animalId: "a", data: "2026-10-11", tipo: "IA", propriedadeId: 2 },
      { id: "futura", animalId: "a", data: "2026-10-14", tipo: "TE", propriedadeId: 1 },
      { id: "mesmo-ciclo", animalId: "a", data: "2026-10-08", tipo: "IA", propriedadeId: 1 },
      { id: "recente", animalId: "a", data: "2026-10-10", tipo: "IA", propriedadeId: 1 },
    ];
    const consultar = vi.mocked(reqV4);
    const respostaPadrao = consultar.getMockImplementation()!;
    consultar.mockImplementation(async (...args) => {
      if (args[0].includes("/reproducao/acompanhamento?")) return { itens: [], total: 0, porPagina: 10 };
      return respostaPadrao(...args);
    });
    render(<FormReproducao modalMatriz acao="avaliacao" painel={{
      ...painelSemGestacao, tentativas, partos: [{ id: "parto", animalId: "a", data: "2026-10-01" }],
    }} animalInicial="a" dataInicial="2026-10-13" finalidadeInicial="DIAGNOSTICO" onRegistrar={registrar}
      onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await esperarOpcao("Exame reprodutivo · v1");
    const dialogo = screen.getByRole("dialog", { name: "Registrar diagnóstico" });
    expect(within(dialogo).getByText("100 · Matriz")).toBeTruthy();
    expect(within(dialogo).getByText("10/10/2026")).toBeTruthy();
    expect(within(dialogo).queryByText("Tentativa relacionada")).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Desvincular" }));
    expect(within(dialogo).getByText("Sem vínculo com tentativa")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Vincular à mais recente" }));
    expect(within(dialogo).getByText("10/10/2026")).toBeTruthy();
    expect(within(dialogo).getAllByRole("radio").every(radio => !(radio as HTMLInputElement).checked)).toBe(true);
    fireEvent.click(within(dialogo).getByRole("radio", { name: "Inconclusivo" }));
    fireEvent.change(within(dialogo).getByLabelText("Observações"), { target: { value: "Retornar na próxima visita" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Revisar diagnóstico" }));
    expect(await screen.findByRole("dialog", { name: "Conferir efeitos da avaliação" })).toBe(dialogo);
    expect(within(screen.getByRole("region", { name: "Conferência da avaliação" })).getByText("Retornar na próxima visita")).toBeTruthy();
    expect(registrar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar à avaliação" }));
    expect((screen.getByRole("radio", { name: "Inconclusivo" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Observações") as HTMLTextAreaElement).value).toBe("Retornar na próxima visita");
    fireEvent.click(screen.getByRole("button", { name: "Revisar diagnóstico" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar avaliação conferida" }));
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ tentativaId: "recente", resultado: "INCONCLUSIVO" }));
  });

  it("protege o rascunho no Cancelar, no botão de fechar e no Escape", async () => {
    const fechar = vi.fn();
    render(<FormReproducao modalMatriz acao="situacao" painel={painelDesconhecida} animalInicial="a"
      dataInicial="2026-10-13" onFechar={fechar} onSalvo={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("radio", { name: "Vazia" }));
    const evidencia = screen.getByLabelText("Evidência ou referência");
    fireEvent.change(evidencia, { target: { value: "Conferido no caderno de campo" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Descartar alterações?" });
    expect(document.activeElement).toBe(within(dialogo).getByRole("button", { name: "Continuar editando" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Continuar editando" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
    expect((evidencia as HTMLInputElement).value).toBe("Conferido no caderno de campo");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(fechar).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Descartar alterações" }));
    expect(fechar).toHaveBeenCalledOnce();
  });
});

describe("situação inicial no modal da matriz", () => {
  function abrir(dados: PainelReprodutivo = painelDesconhecida) {
    const consultar = vi.mocked(reqV4);
    const padrao = consultar.getMockImplementation()!;
    consultar.mockImplementation(async (...args) => {
      if (args[0].includes("/reproducao/acompanhamento?")) return { itens: [], total: 0, porPagina: 10 };
      if (args[0].includes("/reproducao/previsao-por-tentativa?")) return { revisaoPrevisao: "rev", previsaoParto: "2027-07-12" };
      return padrao(...args);
    });
    const onSalvo = vi.fn();
    const onRetornoRegistrado = vi.fn();
    const props = { modalMatriz: true, acao: "situacao" as const, animalInicial: "a", dataInicial: "2026-10-13",
      onFechar: vi.fn(), onSalvo, onRetornoRegistrado };
    const { rerender } = render(<FormReproducao {...props} painel={dados}/>);
    return { onSalvo, onRetornoRegistrado, atualizar: (novo: PainelReprodutivo) => rerender(<FormReproducao {...props} painel={novo}/>) };
  }
  const escolher = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
  const preencher = (nome: string, value: string) => fireEvent.change(screen.getByLabelText(nome), { target: { value } });
  const botao = (name: string) => screen.getByRole("button", { name });
  const confirmar = async () => fireEvent.click(await screen.findByRole("button", { name: "Confirmar avaliação conferida" }));

  it.each([["Vazia", "VAZIA"], ["Desconhecida", "DESCONHECIDA"]])("pede escolha explícita e revisa %s sem lançar exame", async (nome, situacao) => {
    const { onSalvo } = abrir();
    expect(screen.getByRole("dialog", { name: "Registrar situação inicial" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
    expect(screen.queryByLabelText("Data de referência")).toBeNull();
    expect(botao("Revisar registro")).toHaveProperty("disabled", true);
    escolher(nome);
    await alterarControle(screen.getByLabelText("Classe na data do registro"), { target: { value: "VACA" } });
    preencher("Evidência ou referência", "abc");
    fireEvent.click(botao("Revisar registro"));
    await screen.findByText(/Descreva a evidência da classe/);
    preencher("Evidência ou referência", "Ficha de origem");
    fireEvent.click(botao("Revisar registro"));
    expect(reqV4).not.toHaveBeenCalled();
    await screen.findByRole("dialog", { name: "Conferir situação inicial" });
    fireEvent.click(botao("Confirmar registro"));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    expect(reqV4).toHaveBeenCalledWith("/reproducao/situacoes-iniciais", {
      chave: expect.any(String), animalId: "a", data: "2026-10-13", propriedadeId: 1,
      classeReprodutiva: "VACA", observacao: "Ficha de origem", situacao,
    }, "POST", 1);
    expect(registrarAvaliacao).not.toHaveBeenCalled();
  });

  it("revisa o exame positivo sem tentativa, guarda cada rascunho e informa o retorno só após salvar", async () => {
    vi.mocked(registrarAvaliacao).mockResolvedValueOnce({ id: "exame", animalId: "a", data: "2026-10-13", retornoEm: "2026-11-13" });
    const { onSalvo, onRetornoRegistrado } = abrir();
    escolher("Vazia");
    preencher("Data de referência", "2026-10-01");
    preencher("Evidência ou referência", "Caderno de manejo");
    escolher("Gestante");
    await esperarOpcao("Exame reprodutivo · v1");
    expect(screen.getByText("Positivo")).toBeTruthy();
    expect(screen.queryByLabelText("Atendimento")).toBeNull();
    expect(screen.queryByRole("radio", { name: "Negativo" })).toBeNull();
    expect(screen.getByLabelText("Observações")).toHaveProperty("value", "");
    preencher("Motivo da tentativa não comprovada", "abc");
    fireEvent.click(botao("Revisar diagnóstico"));
    await screen.findByText(/Descreva o motivo da tentativa/);
    preencher("Motivo da tentativa não comprovada", "Histórico ausente");
    preencher("Retorno previsto", "2026-10-12");
    fireEvent.click(botao("Revisar diagnóstico"));
    await screen.findByText(/retorno não pode anteceder/);
    preencher("Retorno previsto", "2026-11-13");
    preencher("Observações", "Ultrassom positivo");
    escolher("Vazia");
    expect(screen.getByLabelText("Evidência ou referência")).toHaveProperty("value", "Caderno de manejo");
    expect(screen.getByLabelText("Data de referência")).toHaveProperty("value", "01/10/2026");
    escolher("Gestante");
    expect(screen.getByLabelText("Observações")).toHaveProperty("value", "Ultrassom positivo");
    fireEvent.click(botao("Revisar diagnóstico"));
    const resumo = within(await screen.findByRole("region", { name: "Conferência da avaliação" }));
    expect(resumo.getByText("Prenhez confirmada")).toBeTruthy();
    expect(resumo.getByText("Histórico ausente")).toBeTruthy();
    expect(resumo.getByText("Ultrassom positivo")).toBeTruthy();
    expect(resumo.getByText("13/11/2026")).toBeTruthy();
    expect(registrarAvaliacao).not.toHaveBeenCalled();
    expect(onRetornoRegistrado).not.toHaveBeenCalled();
    fireEvent.click(botao("Voltar à avaliação"));
    expect(screen.getByRole("radio", { name: "Gestante", checked: true })).toBeTruthy();
    fireEvent.click(botao("Revisar diagnóstico"));
    await confirmar();
    await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
    expect(onRetornoRegistrado).toHaveBeenCalledWith("exame");
    expect(registrarAvaliacao).toHaveBeenCalledOnce();
    const entrada = vi.mocked(registrarAvaliacao).mock.calls[0][0];
    expect(entrada).toMatchObject({ situacaoInicial: true, resultado: "POSITIVO", finalidade: "DIAGNOSTICO", tipoExameId: "tipo", animalId: "a",
      data: "2026-10-13", motivoVinculoDesconhecido: "Histórico ausente", observacao: "Ultrassom positivo", retornoEm: "2026-11-13" });
    expect(entrada).not.toHaveProperty("tentativaId");
    expect(entrada).not.toHaveProperty("situacao");
    expect(entrada).not.toHaveProperty("motivo");
    expect(reqV4).not.toHaveBeenCalledWith("/reproducao/situacoes-iniciais", expect.anything(), "POST", 1);
  });

  it("vincula só a pedido, mantém a tentativa elegível ao alternar e confere a previsão automática", async () => {
    abrir({ ...painelDesconhecida, tentativas: [
      { id: "recente", tipo: "IA", animalId: "a", data: "2026-10-05", propriedadeId: 1 },
      { id: "posterior", tipo: "IA", animalId: "a", data: "2026-10-15", propriedadeId: 1 },
      { id: "de-fora", tipo: "IA", animalId: "a", data: "2026-10-08", propriedadeId: 2 },
    ] });
    escolher("Gestante");
    await esperarOpcao("Exame reprodutivo · v1");
    preencher("Motivo da tentativa não comprovada", "Vínculo incerto");
    fireEvent.click(botao("Vincular à mais recente"));
    expect(screen.getByText("05/10/2026")).toBeTruthy();
    expect(screen.queryByLabelText("Previsão de parto informada")).toBeNull();
    fireEvent.click(botao("Desvincular"));
    expect(screen.getByLabelText("Motivo da tentativa não comprovada")).toHaveProperty("value", "Vínculo incerto");
    fireEvent.click(botao("Vincular à mais recente"));
    escolher("Desconhecida");
    escolher("Gestante");
    fireEvent.click(botao("Revisar diagnóstico"));
    await screen.findByText("12/07/2027");
    await confirmar();
    expect(registrarAvaliacao).toHaveBeenCalledWith(expect.objectContaining({ tentativaId: "recente", revisaoPrevisao: "rev", resultado: "POSITIVO" }));
    expect(vi.mocked(registrarAvaliacao).mock.calls[0][0]).not.toHaveProperty("motivoVinculoDesconhecido");
  });

  it("confere a previsão informada e recusa aptidão incompatível com a gestação", async () => {
    abrir();
    escolher("Gestante");
    await esperarOpcao("Exame reprodutivo · v1");
    preencher("Motivo da tentativa não comprovada", "Histórico ausente");
    preencher("Previsão de parto informada", "2026-09-01");
    fireEvent.click(botao("Revisar diagnóstico"));
    await screen.findByText(/previsão de parto não pode anteceder/);
    preencher("Previsão de parto informada", "2027-06-10");
    fireEvent.click(screen.getByText("Aptidão reprodutiva", { selector: "summary" }));
    await alterarControle(screen.getByLabelText("Responsável pelo exame"), { target: { value: "3" } });
    await alterarControle(screen.getByLabelText("Aptidão reprodutiva"), { target: { value: "APTO" } });
    fireEvent.click(botao("Revisar diagnóstico"));
    await screen.findByText(/não pode ser considerada apta/);
    expect(registrarAvaliacao).not.toHaveBeenCalled();
    await alterarControle(screen.getByLabelText("Aptidão reprodutiva"), { target: { value: "NAO_APTO" } });
    fireEvent.click(botao("Revisar diagnóstico"));
    await confirmar();
    expect(registrarAvaliacao).toHaveBeenCalledWith(expect.objectContaining({
      previsaoParto: "2027-06-10", responsavelUsuarioId: 3, resultadoAptidao: "NAO_APTO",
    }));
  });

  it("preserva o motivo do vínculo mesmo quando o descarte exige motivo próprio", async () => {
    abrir();
    escolher("Gestante");
    await esperarOpcao("Exame reprodutivo · v1");
    preencher("Motivo da tentativa não comprovada", "Histórico ausente");
    await alterarControle(screen.getByLabelText("Conduta"), { target: { value: "DESCARTE" } });
    preencher("Motivo do descarte", "Restrição veterinária");
    fireEvent.click(botao("Revisar diagnóstico"));
    const resumo = within(await screen.findByRole("region", { name: "Conferência da avaliação" }));
    expect(resumo.getByText("Histórico ausente")).toBeTruthy();
    expect(resumo.getByText("Restrição veterinária")).toBeTruthy();
    await confirmar();
    expect(registrarAvaliacao).toHaveBeenCalledWith(expect.objectContaining({
      conduta: "DESCARTE", motivo: "Restrição veterinária", observacao: "Histórico ausente",
      motivoVinculoDesconhecido: "Histórico ausente",
    }));
  });

  it.each(["VAZIA", "GESTANTE", "AGUARDANDO_DIAGNOSTICO"])("bloqueia entrada direta para %s", situacao => {
    abrir({ ...painel, animais: painel.animais.map(a => ({ ...a, situacao })) });
    expect(screen.getByRole("alert").textContent).toContain("situação reprodutiva desconhecida");
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("bloqueia o diagnóstico de entrada quando o painel muda durante a revisão", async () => {
    const { atualizar } = abrir();
    escolher("Gestante");
    atualizar({ ...painelDesconhecida, partos: [{ id: "parto", animalId: "a", data: "2026-10-17" }] });
    expect(botao("Revisar diagnóstico")).toHaveProperty("disabled", true);
    expect(screen.getByText(/Há um parto registrado/)).toBeTruthy();
    atualizar(painelDesconhecida);
    await esperarOpcao("Exame reprodutivo · v1");
    preencher("Motivo da tentativa não comprovada", "Histórico ausente");
    fireEvent.click(botao("Revisar diagnóstico"));
    await screen.findByRole("region", { name: "Conferência da avaliação" });
    atualizar(painel);
    expect(screen.queryByRole("button", { name: "Confirmar avaliação conferida" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("situação reprodutiva desconhecida");
    expect(registrarAvaliacao).not.toHaveBeenCalled();
  });
});
