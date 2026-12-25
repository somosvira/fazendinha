import { consultarManejoAptidao, type ElegibilidadeNaData } from "./elegibilidade-api";
// @vitest-environment jsdom
import { abrirFiltrosConsulta, aplicarFiltrosConsulta, alterarControle } from "@/lib/controles.fixture";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ManejoReprodutivo } from "./ManejoReprodutivo";
import { consultarMatrizesManejo, type AnimalReprodutivo, type PainelReprodutivo } from "./api";
import { consultarIndicadores, type FiltrosIndicadores, type SnapshotIndicadoresReprodutivos } from "./indicadores-api";
import { listarAnimais, listarCategorias } from "../api";
import type { AnimalResumo, ListarResultado } from "../types";
import type { AcompanhamentoIndicadores } from "./IndicadoresAcompanhamento";
import { navegarConsultaComSitio } from "./contexto-consulta";
import { ColunasProvider } from "../../../components/colunas/ColunasProvider";
import { listarColunas } from "../../../components/colunas/api";
vi.mock("./elegibilidade-api", async original => ({ ...await original<typeof import("./elegibilidade-api")>(), consultarManejoAptidao: vi.fn() }));
vi.mock("./api", () => ({ consultarMatrizesManejo: vi.fn() }));
vi.mock("../../../api/propriedades", () => ({ listarPropriedades: vi.fn().mockResolvedValue([{ id: 7, nome: "Sede", apelido: null, ordem: 1, ativo: true }, { id: 8, nome: "Retiro", apelido: null, ordem: 2, ativo: true }]) }));
vi.mock("../api", () => ({ listarAnimais: vi.fn(), listarCategorias: vi.fn() }));
vi.mock("./indicadores-api", () => ({ consultarIndicadores: vi.fn() }));
vi.mock("../../../components/colunas/api", () => ({ listarColunas: vi.fn(), salvarColunas: vi.fn(), restaurarColunas: vi.fn() }));
vi.mock("./contexto-consulta", async original => ({ ...await original<typeof import("./contexto-consulta")>(), navegarConsultaComSitio: vi.fn() }));
vi.mock("../../../lib/hoje", async original => ({ ...await original<typeof import("../../../lib/hoje")>(), getHojeISO: () => "2026-10-17" }));
const hoje = "2026-10-17";
function animal(id: string, lote = "l1"): AnimalResumo {
  return { id, brinco: `V4-${id}`, nome: `Animal ${id}`, sexo: "F", categoria: null, categoriaOrigem: "SEM_CATEGORIA", categoriaCalculada: null, idadeMeses: 36, idadeNaBaixa: false, dataNascimento: "2023-01-01", dataEntrada: "2024-01-01", origem: "NASCIDO", propriedade: { id: 7, nome: "Escola" }, lote: { id: lote, nome: lote === "l1" ? "Matrizes" : "Novilhas" }, aptidao: "LEITE", papelReprodutivo: null, composicaoRotulo: "", ultimoPeso: null, situacao: "ATIVO", gmdRecente: null, noLocalDesde: null, baixa: null };
}
function estado(id: string, situacao = "VAZIA"): AnimalReprodutivo {
  return { animalId: id, brinco: `V4-${id}`, nome: `Animal ${id}`, situacao, partos: 1, tentativasCiclo: 0, gestacao: null, restricoes: [], ...(situacao === "AGUARDANDO_DIAGNOSTICO" ? { ultimaTentativa: { id: `t-${id}`, animalId: id, data: "2026-10-10", tipo: "TE" } } : {}) };
}
function espera(id: string, data = "2026-10-01"): AcompanhamentoIndicadores["espera"]["filaAtual"][number] {
  return { animalId: id, cicloId: `c-${id}`, inicio: "2026-08-01", primeiraLiberacao: { data }, primeiroServico: null, diasPartoServico: null, diasFimPevServico: null, diasLiberacaoServico: null, diasEsperaObservada: 16, esperaObservadaAte: hoje, repeticoes: 0, restricoesIntermediarias: [], pendencias: [], saidaEm: null, antecipacoes: [] };
}
function acompanhamento(): AcompanhamentoIndicadores {
  return { versao: 2, versaoMetodologia: "v2", pendenciasOrigemCiclo: [{ animalId: "9", motivo: "CICLO_DESCONHECIDO" }], espera: { coorte: [], filaAtual: [espera("1"), espera("2", "2026-10-17"), espera("3", "2026-11-01")], pendenciasFila: [{ motivo: "LIBERACAO_NAO_COMPROVADA", linha: espera("9") }], resumoCoorte: { ciclos: 0, comServico: 0, semServico: 0, saidas: 0, repeticoes: 0, mediaDiasLiberacaoServico: null } }, perdas: { janelaDias: null, numerador: null, denominador: null, percentual: null, contagens: { gestacoes: 0, perdasAteCorte: 0, perdasRegistradas: 0, abortos: 0, incompletos: 0, semPrimeiroDg: 0, encerramentosNaoIdentificados: 0 }, composicaoNumerador: { perdasRegistradas: 0, abortos: 0 }, coorte: [] }, iep: { modo: "VIVOS_NATIMORTOS", mediaDias: null, pares: [], abortos: [], pendencias: [], semAnterior: [] }, tentativasPorConcepcao: { estado: "CALCULADO" } };
}
function snapshot(filtros: FiltrosIndicadores): SnapshotIndicadoresReprodutivos {
  return { versao: 2, versaoMetodologia: "v2", acompanhamento: acompanhamento(), filtros, metodologia: { rotulo: "Metodologia", fontes: [], regras: [], deslocamentoTeDias: 7, concepcaoEstimada: null }, sobraInicial: null, periodos: [], totais: { contagens: { vaziasAptasInicio: 0, negativasAnteriores: 0, anterioresSemDiagnostico: 0, estimativaVaziasAnteriores: null, saidasPev: 0, contribuicaoPev: 0, elegiveisConhecidas: 0, elegiveis: null, matrizesServidas: 0, tentativas: 0, positivas: 0, negativas: 0, abertas: 0, naoClassificaveis: 0, denominadorConcepcao: 0, animaisComPendenciaElegibilidade: 0 }, taxas: { servico: null, concepcao: null, prenhez: null }, animaisUnicos: 0, participacoesAnimalPeriodo: 0 }, pendencias: [] };
}
function resultado(itens: AnimalResumo[], total = itens.length): ListarResultado {
  return { itens, total, painel: { totalAtivos: total, porCategoria: [], porSitio: [], femeasAtivas: total, receptorasAtivas: 0 } };
}
function elegibilidade(id: string, patch: Partial<ElegibilidadeNaData> = {}): ElegibilidadeNaData {
  return { animalId: id, propriedadeId: 7, dataReferencia: hoje, estado: ["3", "4", "9"].includes(id) ? "PENDENTE" : "ELEGIVEL", baseElegivel: ["3", "4", "9"].includes(id) ? null : true, elegivel: ["3", "4", "9"].includes(id) ? null : true, aptaDesde: id === "2" ? hoje : "2026-10-01", ciclo: null, vinculoCicloId: null, politicaId: null, politicaVersao: null, metodologia: "IDEAGRI_IILB_BASE_V1", decisaoId: null, motivos: id === "9" ? ["CICLO_DESCONHECIDO"] : [], alertas: [], restricaoIds: [], ...patch };
}
let painel: PainelReprodutivo;
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=ciclos&sitio=7");
  painel = { animais: [estado("1"), estado("2"), estado("3"), estado("4", "AGUARDANDO_DIAGNOSTICO"), estado("9", "DESCONHECIDA")], tentativas: [], avaliacoes: [], partos: [], restricoes: [] };
  vi.mocked(consultarManejoAptidao).mockResolvedValue({ propriedadeId: 7, dataReferencia: hoje, itens: Array.from({length:9}, (_,i)=>elegibilidade(String(i+1))) });
  vi.mocked(listarCategorias).mockResolvedValue({ itens: [], semCategoria: 0 });
  vi.mocked(consultarMatrizesManejo).mockResolvedValue(painel);
  vi.mocked(consultarIndicadores).mockImplementation(async f => snapshot(f));
  vi.mocked(listarAnimais).mockResolvedValue(resultado([animal("1"), animal("2", "l2"), animal("3"), animal("4"), animal("9")]));
});
afterEach(cleanup);
it("separa liberação comprovada de diagnóstico e pendências, sem projetar data futura ou exigir lançamento", async () => {
  const historico = vi.fn(); const registrar = vi.fn();
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false} onConsultarHistorico={historico} onRegistrarEvento={registrar}/>);
  await screen.findAllByText("V4-1");
  expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  expect(screen.queryByText("V4-9")).toBeNull();
  expect(screen.getByText(/animais com pendências de dados/)).toBeTruthy();
  expect(screen.queryByText("V4-3")).toBeNull(); expect(screen.getAllByText("V4-4")[0]).toBeTruthy();
  expect(screen.getAllByText("0 dias sem serviço")[0]).toBeTruthy(); expect(screen.queryByText("Registrar evento")).toBeNull();
  expect(consultarIndicadores).toHaveBeenCalledWith({ propriedadeId: 7, inicio: hoje, fim: hoje, corte: hoje, deslocamentoTeDias: 7 });
  fireEvent.click(screen.getAllByRole("link", { name: "Abrir ficha" })[0]);
  expect(navegarConsultaComSitio).toHaveBeenCalledWith("/pecuaria/rebanho/animais/1#reproducao", 7);
  await abrirFiltrosConsulta();
  await alterarControle(screen.getByLabelText("Filtrar situação do manejo"), { target: { value: "diagnostico" } });
  await aplicarFiltrosConsulta();
  expect(screen.getAllByText("V4-4")[0]).toBeTruthy(); expect(screen.getAllByText("7 dias desde a tentativa")[0]).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Revisar pendências" }));
  expect(screen.getAllByText("V4-9")[0]).toBeTruthy(); expect(screen.getAllByText("Não há parto ou situação inicial que comprove o início do acompanhamento.")[0]).toBeTruthy();
  expect(screen.queryByText("V4-1")).toBeNull();
  expect(screen.queryByText("Consultar todos os animais e ciclos")).toBeNull(); expect(historico).not.toHaveBeenCalled();
});
it("filtra contagens globais antes de paginar, muda ordem e preserva URL e tamanho da página", async () => {
  const ids = ["1", "2", "5", "6", "7", "8"];
  vi.mocked(consultarManejoAptidao).mockResolvedValue({ propriedadeId: 7, dataReferencia: hoje, itens: ids.map((id, i) => elegibilidade(id, { aptaDesde: `2026-10-${String(i + 1).padStart(2, "0")}` })) });
  vi.mocked(listarAnimais).mockResolvedValue(resultado(ids.map(id => animal(id, id === "2" ? "l2" : "l1"))));
  vi.mocked(consultarIndicadores).mockImplementation(async f => { const s = snapshot(f); s.acompanhamento!.espera.filaAtual = ids.map((id,i) => espera(id, `2026-10-${String(i + 1).padStart(2,"0")}`)); return s; });
  window.history.replaceState(null, "", "/pecuaria/reproducao?rotina=ciclos&sitio=7&porPagina=4");
  render(<ManejoReprodutivo propriedadeId={7} podeLancar/>);
  await screen.findByText("1–4 de 6 animais");
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  expect(screen.getByText("5–6 de 6 animais")).toBeTruthy();
  await abrirFiltrosConsulta();
  await alterarControle(screen.getByLabelText("Filtrar lote"), { target: { value: "l2" } });
  await aplicarFiltrosConsulta();
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull(); expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  expect(screen.queryByText("V4-1")).toBeNull(); expect(screen.getAllByText("V4-2")[0]).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("pagina")).toBe("1");
  await abrirFiltrosConsulta();
  await alterarControle(screen.getByLabelText("Filtrar lote"), { target: { value: "" } });
  await alterarControle(screen.getByLabelText("Ordenar animais"), { target: { value: "menor-espera" } });
  await aplicarFiltrosConsulta();
  const tabela = screen.getByRole("table", { name: "Animais e acompanhamentos" });
  expect(within(tabela).getAllByRole("row")[1].textContent).toContain("V4-8");
  await alterarControle(screen.getByLabelText("Animais por página"), { target: { value: "10" } });
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Buscar animal"), { target: { value: "Animal 5" } });
  expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  expect(window.location.search).toContain("sitio=7"); expect(window.location.search).toContain("porPagina=10");
});
it("percorre todas as páginas da lista autorizada e restaura filtros ao voltar", async () => {
  vi.mocked(listarAnimais).mockResolvedValueOnce(resultado([animal("1")], 2)).mockResolvedValueOnce(resultado([animal("2", "l2")], 2));
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findAllByText("V4-2");
  expect(listarAnimais).toHaveBeenNthCalledWith(2, expect.objectContaining({ propriedadeId: 7, page: 2, pageSize: 100 }), 7);
  window.history.pushState(null, "", "/pecuaria/reproducao?rotina=ciclos&fila=liberadas&lote=l2&pagina=999&porPagina=10");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.queryByText("V4-1")).toBeNull(); expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
});
it("ignora respostas do sítio anterior e permite repetir leitura após falha", async () => {
  let resolver!: (p: PainelReprodutivo) => void;
  vi.mocked(consultarMatrizesManejo).mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; })).mockRejectedValueOnce(new Error("Falha de conexão"));
  const { rerender } = render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await waitFor(() => expect(resolver).toBeTypeOf("function"));
  rerender(<ManejoReprodutivo propriedadeId={8} podeLancar={false}/>);
  await screen.findByText("Falha de conexão");
  resolver(painel);
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findAllByText("V4-1");
  expect(consultarMatrizesManejo).toHaveBeenLastCalledWith(8);
  expect(consultarIndicadores).toHaveBeenLastCalledWith(expect.objectContaining({ propriedadeId: 8, corte: hoje }));
});
it("Todos os sítios consulta cada sítio, mostra o sítio e não oferece registro; no sítio mantém a ação", async () => {
  const registrar = vi.fn();
  const { rerender } = render(<ManejoReprodutivo propriedadeId={null} podeLancar onRegistrarEvento={registrar}/>);
  await waitFor(() => expect(consultarMatrizesManejo).toHaveBeenCalledWith(8));
  expect(consultarMatrizesManejo).toHaveBeenCalledWith(7);
  expect((await screen.findAllByRole("columnheader", { name: "Sítio" })).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Registrar evento" })).toBeNull();
  expect(screen.queryByText("Selecione um sítio para consultar as filas de manejo.")).toBeNull();
  rerender(<ManejoReprodutivo propriedadeId={7} podeLancar onRegistrarEvento={registrar}/>);
  await screen.findAllByText("V4-1");
  fireEvent.click(screen.getByRole("button", { name: "Registrar evento" })); expect(registrar).toHaveBeenCalledOnce();
});
it("exclui baixadas, servidas e gestantes e mantém pendências de escopo da fila fora das liberadas", async () => {
  vi.mocked(consultarManejoAptidao).mockResolvedValue({ propriedadeId: 7, dataReferencia: hoje, itens: [elegibilidade("1"), elegibilidade("2", { elegivel: false, estado: "NAO_ELEGIVEL" }), elegibilidade("3"), elegibilidade("4"), elegibilidade("9")] });
  painel.animais = [estado("1"), estado("2", "GESTANTE"), estado("3"), estado("4"), estado("9")];
  vi.mocked(listarAnimais).mockResolvedValue(resultado([animal("1"), animal("2"), { ...animal("3"), situacao: "BAIXADO" }, animal("4"), animal("9")]));
  vi.mocked(consultarIndicadores).mockImplementation(async f => {
    const s = snapshot(f); const a = s.acompanhamento!;
    a.espera.filaAtual = [espera("1"), espera("1"), espera("2"), espera("3"), { ...espera("4"), primeiroServico: { id: "t4", data: "2026-10-12", tipo: "IA" } }];
    a.exclusoesEscopo = [{ animalId: "9", populacao: "FILA_ATUAL", referenciaId: "c9", motivos: ["PAPEL_DESCONHECIDO"] }];
    return s;
  });
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findAllByText("V4-1");
  expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  for (const id of ["2","3","4"]) expect(screen.queryByText(`V4-${id}`)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Revisar pendências" }));
  expect(screen.getAllByText("Papel reprodutivo não informado.").length).toBeGreaterThan(0);
});


function configurarCrescimento() {
  vi.mocked(listarCategorias).mockResolvedValue({ semCategoria: 0, itens: [{
    id: "crescimento", nome: "Bezerras da fazenda", sexo: "F", automatica: true, ativo: true,
    ordem: 20, idadeMinMeses: null, idadeMaxMeses: 12, partos: "SEM", ideagriId: 5,
    padrao: true, regra: "Regra configurada", animaisAtivos: 1, manuaisAbertas: 0,
  }] });
  painel.animais = [estado("4", "AGUARDANDO_DIAGNOSTICO"), {
    ...estado("9", "DESCONHECIDA"), partos: 0, temHistoricoReprodutivo: false,
  }];
  vi.mocked(listarAnimais).mockResolvedValue(resultado([{ ...animal("4"), categoria: { id: "crescimento", nome: "Bezerras da fazenda" } }, {
    ...animal("9"), categoria: { id: "crescimento", nome: "Bezerras da fazenda" },
    categoriaOrigem: "MANUAL", idadeMeses: 20,
  }]));
}
it("retira crescimento sem histórico das pendências usando a categoria vigente, mesmo renomeada ou manual", async () => {
  configurarCrescimento();
  window.history.replaceState(null, "", "/pecuaria/reproducao?fila=todas");
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findAllByText("V4-4");
  expect(screen.queryByText("V4-9")).toBeNull();
  expect(screen.queryByRole("button", { name: "Revisar pendências" })).toBeNull();
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
});
it.each(["historico", "desconhecido", "receptora", "conflito", "categoriaPersonalizada", "escopo"])("preserva conferência de crescimento com %s", async caso => {
  configurarCrescimento();
  if (caso === "historico") painel.animais[1].temHistoricoReprodutivo = true;
  if (caso === "desconhecido") delete painel.animais[1].temHistoricoReprodutivo;
  if (caso === "receptora" || caso === "conflito") {
    vi.mocked(listarAnimais).mockResolvedValue(resultado([animal("4"), {
      ...animal("9"), categoria: { id: "crescimento", nome: "Bezerras da fazenda" },
      papelReprodutivo: caso === "receptora" ? "RECEPTORA" : null,
      papelReprodutivoEstado: caso === "conflito" ? "CONFLITO" : "CONHECIDO",
    }]));
  }
  if (caso === "categoriaPersonalizada") vi.mocked(listarCategorias).mockResolvedValue({ itens: [], semCategoria: 0 });
  if (caso === "escopo") vi.mocked(consultarIndicadores).mockImplementation(async f => {
    const s = snapshot(f);
    s.acompanhamento!.exclusoesEscopo = [{ animalId: "9", populacao: "FILA_ATUAL", referenciaId: "c9", motivos: ["PAPEL_DESCONHECIDO"] }];
    return s;
  });
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findAllByText("V4-4");
  expect(screen.queryByText("V4-9")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Revisar pendências" }));
  expect(screen.getAllByText("V4-9").length).toBeGreaterThan(0);
  expect(screen.queryByText("V4-4")).toBeNull();
});
it("conserva a URL Todas como consulta explícita das filas, sem misturar as pendências na abertura padrão", async () => {
  window.history.replaceState(null, "", "/pecuaria/reproducao?fila=todas&porPagina=10");
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findAllByText("V4-9");
  expect(screen.getAllByText("V4-4").length).toBeGreaterThan(0);
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
});
it("usa as novas filas sem contar crescimento como pendência e reúne animais únicos", async () => {
  const necessidade = (id: string, estado: "AVALIACAO_DEVIDA" | "CRITERIOS_NAO_ATINGIDOS") => ({ necessidadeId: `APTIDAO:${id}:INICIAL`, estado, devidaDesde: estado === "AVALIACAO_DEVIDA" ? "2026-10-15" : null, pendencias: [], criteriosNaoAtingidos: estado === "CRITERIOS_NAO_ATINGIDOS" ? ["IDADE_MINIMA"] : [], evidenciaIds: [] });
  vi.mocked(consultarManejoAptidao).mockResolvedValue({ propriedadeId: 7, dataReferencia: hoje, itens: [
    elegibilidade("1", { elegivel: false, necessidadeAptidao: necessidade("1", "AVALIACAO_DEVIDA"), acompanhamentoAptidao: { necessidadeId: "APTIDAO:1:INICIAL", fila: "AVALIACAO_DEVIDA", visitasAbertas: [] } }),
    elegibilidade("2", { elegivel: false, necessidadeAptidao: necessidade("2", "AVALIACAO_DEVIDA"), acompanhamentoAptidao: { necessidadeId: "APTIDAO:2:INICIAL", fila: "AGENDAMENTO", visitasAbertas: [{ id: "visita", nome: "Visita de reprodução", data: "2026-10-20" }] } }),
    elegibilidade("4", { elegivel: null }),
    elegibilidade("9", { elegivel: null, necessidadeAptidao: necessidade("9", "CRITERIOS_NAO_ATINGIDOS") }),
  ] });
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findByText("V4-1");
  expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Revisar pendências" })).toBeNull();
  await alterarControle(screen.getByRole("combobox", { name: "Fila de manejo" }), { target: { value: "agendamento" } });
  expect(screen.getByText("20/10/2026")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Visita de reprodução" })).toBeTruthy();
  expect(window.location.search).toContain("fila=agendamento");
  expect(screen.queryByText("V4-1")).toBeNull();
});
it("mantém aptidão clínica e liberação como eixos, sem duplicar animal em todas", async () => {
  vi.mocked(listarAnimais).mockResolvedValue(resultado([animal("1")]));
  vi.mocked(consultarManejoAptidao).mockResolvedValue({ propriedadeId: 7, dataReferencia: hoje, itens: [elegibilidade("1", {
    aptidaoClinica: { estado: "APTA", exameId: "exame", data: "2026-10-10", retornoEm: null, resultado: "APTO" },
    acompanhamentoAptidao: { necessidadeId: "APTIDAO:1:INICIAL", fila: "APTIDAO", visitasAbertas: [] },
  })] });
  window.history.replaceState(null, "", "/pecuaria/reproducao?fila=todas");
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findByText("Apta");
  expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Fila de manejo" })).toBeTruthy();
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
  expect(screen.getByText("01/10/2026")).toBeTruthy();
  expect(screen.getByText("16 dias sem serviço")).toBeTruthy();
});
it("falha de aptidão não mostra filas antigas como se estivessem atualizadas", async () => {
  vi.mocked(consultarManejoAptidao).mockRejectedValueOnce(new Error("Não foi possível conferir a aptidão"));
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findByText("Não foi possível conferir a aptidão");
  expect(screen.queryByText("V4-1")).toBeNull();
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
});

it("mostra reconfirmação pendente de gestante sem perder identidade ou inventar prazo", async () => {
  painel.animais = [estado("1", "GESTANTE")];
  vi.mocked(listarAnimais).mockResolvedValue(resultado([animal("1")]));
  vi.mocked(consultarManejoAptidao).mockResolvedValue({ propriedadeId: 7, dataReferencia: hoje, itens: [elegibilidade("1", { elegivel: false, demandasAcompanhamento: [
    { id: "reconfirmacao-1", finalidade: "RECONFIRMACAO", ocorrencia: 1, tentativaId: "tentativa-1", gestacaoId: "gestacao-1", dataReferencia: "2026-09-01", previstaPara: "2026-10-15", pendencias: [] },
    { id: "reconfirmacao-2", finalidade: "RECONFIRMACAO", ocorrencia: 2, tentativaId: "tentativa-1", gestacaoId: "gestacao-1", dataReferencia: "2026-09-01", previstaPara: null, pendencias: [] },
  ] })] });
  render(<ManejoReprodutivo propriedadeId={7} podeLancar={false}/>);
  await screen.findByText("V4-1");
  expect(screen.queryByText(/\d de \d+ animais/)).toBeNull();
  expect(screen.getAllByText("15/10/2026").length).toBeGreaterThan(0);
  expect(screen.getByText("2 dias desde a previsão")).toBeTruthy();
});

it("filas de manejo seguem as colunas escolhidas pela fazenda", async () => {
  vi.mocked(listarColunas).mockResolvedValue([{ tabela: "reproducao.manejo", colunas: ["animal", "motivo"], alteradoPorNome: "Rafael", alteradoEm: "2026-12-21T13:42:00.000Z" }]);
  render(<ColunasProvider><ManejoReprodutivo propriedadeId={7} podeLancar={false} onConsultarHistorico={vi.fn()} onRegistrarEvento={vi.fn()}/></ColunasProvider>);
  await screen.findAllByText("V4-1");
  await waitFor(() => expect(screen.queryByRole("columnheader", { name: "Lote" })).toBeNull());
  expect(screen.getAllByRole("columnheader").map(th => th.textContent?.trim())).toEqual(["Animal", "Acompanhamento e pendências", "Ação"]);
  expect(screen.getByText("Colunas definidas por Rafael · 21/12/2026")).toBeTruthy();
});

it("sem escolha salva, filas de manejo mantêm as colunas atuais", async () => {
  vi.mocked(listarColunas).mockResolvedValue([]);
  render(<ColunasProvider><ManejoReprodutivo propriedadeId={7} podeLancar={false} onConsultarHistorico={vi.fn()} onRegistrarEvento={vi.fn()}/></ColunasProvider>);
  await screen.findAllByText("V4-1");
  await waitFor(() => expect(listarColunas).toHaveBeenCalled());
  expect(screen.getAllByRole("columnheader").map(th => th.textContent?.trim())).toEqual(["Animal", "Lote", "Data de referência", "Fila de manejo", "Situação reprodutiva", "Aptidão", "Acompanhamento e pendências", "Ação"]);
});
