// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { setPropriedadeAtiva } from "./propriedadeScope";
import { setSessao, type UsuarioSessao } from "./lib/auth";

const mocks = vi.hoisted(() => ({ visitaPronta: vi.fn(), guarda: vi.fn<() => Promise<boolean>>() }));
vi.mock("./components/AppSidebar", () => ({ AppSidebar: (props: { propAtiva: number | null; onTrocarProp: (id: number) => void; onNav: (tab: "estoque" | "avisos" | "pec-avisos") => void }) => <div>
  <span>Sítio ativo: {props.propAtiva ?? "consolidado"}</span>
  <button onClick={() => props.onTrocarProp(2)}>Trocar para sítio 2</button>
  <button onClick={() => props.onNav("estoque")}>Abrir estoque</button>
  <button onClick={() => props.onNav("avisos")}>Abrir avisos gerais</button>
  <button onClick={() => props.onNav("pec-avisos")}>Abrir avisos da pecuária</button>
</div> }));
vi.mock("./avisos/Avisos", () => ({ Avisos: ({ eixo }: { eixo: string }) => <p>Avisos de {eixo}</p> }));
vi.mock("./pecuaria/rebanho/reproducao/Visitas", async () => {
  const React = await import("react");
  const { registrarGuardaNavegacao } = await import("./navegacaoGuardada");
  return { Visitas: () => { React.useEffect(() => {
    const remover = registrarGuardaNavegacao(mocks.guarda);
    mocks.visitaPronta();
    return remover;
  }, []); return <p>Tela da visita aberta</p>; } };
});
vi.mock("./pecuaria/rebanho/protocolos/PaginaCadastroProtocolo", async () => {
  const React = await import("react");
  const { registrarGuardaNavegacao } = await import("./navegacaoGuardada");
  return { PaginaCadastroProtocolo: () => {
    const [dose, setDose] = React.useState("");
    React.useEffect(() => registrarGuardaNavegacao(intencao => intencao === "troca-sitio" ? Promise.resolve(true) : mocks.guarda()), []);
    return <label>Dose do rascunho<input value={dose} onChange={e => setDose(e.target.value)} /></label>;
  } };
});
vi.mock("./pecuaria/rebanho/RebanhoContent", () => ({ RebanhoContent: () => <p>Lista de animais · página {new URLSearchParams(window.location.search).get("page") ?? "1"}</p> }));
vi.mock("./api/auth", () => ({ fetchMe: vi.fn(() => new Promise(() => {})), logout: vi.fn() }));
vi.mock("./financeiro/rascunhoAtivo", async original => ({ ...await original<typeof import("./financeiro/rascunhoAtivo")>(), limparRascunhoAtivo: vi.fn(), useRascunhoAtivo: () => ({ rascunho: null, conhecido: true, editando: false, recuperacao: null }) }));
vi.mock("./financeiro/rascunhoRelatorioAtivo", async original => ({ ...await original<typeof import("./financeiro/rascunhoRelatorioAtivo")>(), limparRascunhoRelatorioAtivo: vi.fn(), useRascunhoRelatorioAtivo: () => ({ rascunho: null, conhecido: true, editando: false, recuperacao: null }) }));
vi.mock("./financeiro/novo-api", async original => ({ ...await original<typeof import("./financeiro/novo-api")>(), obterRascunhoOperacao: vi.fn().mockResolvedValue(null), obterRascunhoRelatorioFinanceiro: vi.fn().mockResolvedValue(null) }));
vi.mock("./components/CommandPalette", () => ({ CommandPalette: (props: { onNav: (t: "pec-rebanho", id: string, caminho: string) => void }) => <><button onClick={() => props.onNav("pec-rebanho", "a1", "/pecuaria/rebanho/animais/00000000-0000-4000-8000-000000000184?propriedadeId=2&sitio=2")}>Selecionar animal pela busca</button><button onClick={() => props.onNav("pec-rebanho", "", "/pecuaria/rebanho/animais/novo")}>Novo animal pela busca</button></> }));

const usuario: UsuarioSessao = { id: 5, nome: "Pessoa", email: "pessoa@example.test", papel: "proprietario", abas: ["dashboard", "lancar", "gastos", "caixinha", "cadastros", "relatorio"], areas: ["pecuaria", "financeiro", "estoque"], flags: ["lancar", "exportar", "gerenciarAcessos"], status: "ATIVO", dono: true };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.guarda.mockResolvedValue(false);
  sessionStorage.clear();
  setSessao("token-teste", usuario);
  setPropriedadeAtiva(1);
  window.history.replaceState({}, "", "/pecuaria/visitas/v1?etapa=atendimento&atividade=a1");
});
afterEach(() => { cleanup(); localStorage.clear(); setPropriedadeAtiva(null); });

describe("guarda de navegação ligada ao App", () => {
  it("mantém o sítio e a tela de visita quando o salvamento recusa a troca", async () => {
    render(<App/>);
    await screen.findByText("Tela da visita aberta");
    await waitFor(() => expect(mocks.visitaPronta).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Trocar para sítio 2" }));
    await waitFor(() => expect(mocks.guarda).toHaveBeenCalledOnce());
    expect(screen.getByText("Sítio ativo: 1")).toBeTruthy();
    expect(screen.getByText("Tela da visita aberta")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir estoque" }));
    await waitFor(() => expect(mocks.guarda).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Sítio ativo: 1")).toBeTruthy();
    expect(screen.getByText("Tela da visita aberta")).toBeTruthy();
  });

  it("espera a gravação antes de mudar sítio e desmontar a tela", async () => {
    let concluir!: (ok: boolean) => void;
    mocks.guarda.mockReturnValue(new Promise<boolean>(resolve => { concluir = resolve; }));
    render(<App/>);
    await screen.findByText("Tela da visita aberta");
    await waitFor(() => expect(mocks.visitaPronta).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Trocar para sítio 2" }));
    await waitFor(() => expect(mocks.guarda).toHaveBeenCalledOnce());
    expect(screen.getByText("Sítio ativo: 1")).toBeTruthy();
    expect(screen.getByText("Tela da visita aberta")).toBeTruthy();
    concluir(true);
    await screen.findByText("Sítio ativo: 2");
    await waitFor(() => expect(screen.getByText("Tela da visita aberta")).toBeTruthy());
  });
});

it("reinicia a página dos animais ao trocar o sítio global sem perder outros filtros", async () => {
  window.history.replaceState({}, "", "/pecuaria/rebanho/animais?page=2&sexos=F#lista");
  render(<App/>);
  await screen.findByText("Lista de animais · página 2");
  fireEvent.click(screen.getByRole("button", {name:"Trocar para sítio 2"}));
  await screen.findByText("Sítio ativo: 2");
  expect(new URLSearchParams(window.location.search).get("page")).toBeNull();
  expect(new URLSearchParams(window.location.search).getAll("sexos")).toEqual(["F"]);
  expect(window.location.hash).toBe("#lista");
});

it("não duplica o histórico ao restaurar fragmentos dentro do Rebanho", async () => {
  window.history.replaceState({}, "", "/pecuaria/rebanho/animais#resumo");
  const publicar = vi.spyOn(window.history, "pushState");
  try {
    render(<App />);
    await screen.findByText("Lista de animais · página 1");
    window.history.pushState({}, "", "/pecuaria/rebanho/animais#historico");
    publicar.mockClear();
    fireEvent.popState(window);
    await waitFor(() => expect(window.location.hash).toBe("#historico"));
    expect(publicar).not.toHaveBeenCalled();
  } finally { publicar.mockRestore(); }
});

it("busca mantém destino e sítio anteriores se a guarda recusar", async () => {
  render(<App />); await screen.findByText("Tela da visita aberta");
    await waitFor(() => expect(mocks.visitaPronta).toHaveBeenCalled());
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  fireEvent.click(await screen.findByRole("button", { name: "Selecionar animal pela busca" }));
  await waitFor(() => expect(mocks.guarda).toHaveBeenCalledOnce());
  expect(location.pathname).toBe("/pecuaria/visitas/v1"); expect(screen.getByText("Sítio ativo: 1")).toBeTruthy();
});
it("busca abre caminho completo e sítio do registro após a guarda aceitar", async () => {
  mocks.guarda.mockResolvedValue(true); render(<App />); await screen.findByText("Tela da visita aberta");
    await waitFor(() => expect(mocks.visitaPronta).toHaveBeenCalled());
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  fireEvent.click(await screen.findByRole("button", { name: "Selecionar animal pela busca" }));
  await screen.findByText("Lista de animais · página 1");
  expect(location.pathname).toBe("/pecuaria/rebanho/animais/00000000-0000-4000-8000-000000000184"); expect(location.search).toBe("?propriedadeId=2&sitio=2");
  expect(screen.getByText("Sítio ativo: 2")).toBeTruthy(); expect(mocks.guarda).toHaveBeenCalledOnce();
});

it("mantém o builder e a URL exata ao recusar o retorno à lista no mesmo tab", async () => {
  await import("./components/ConfiguracoesHub");
  const lista = "/configuracoes/pecuaria/reproducao/protocolos?busca=IATF";
  const builder = "/configuracoes/pecuaria/reproducao/protocolos/novo?base=p1";
  window.history.replaceState({}, "", builder);
  let concluir!: (ok: boolean) => void;
  mocks.guarda.mockReturnValue(new Promise<boolean>(resolve => { concluir = resolve; }));
  render(<App />);
  const dose = await screen.findByRole("textbox", { name: "Dose do rascunho" }, { timeout: 3500 });
  fireEvent.change(dose, { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Trocar para sítio 2" }));
  await screen.findByText("Sítio ativo: 2");
  expect(screen.getByRole("textbox", { name: "Dose do rascunho" })).toBe(dose);
  window.history.replaceState({}, "", lista);
  fireEvent.popState(window);
  await waitFor(() => expect(mocks.guarda).toHaveBeenCalledOnce());
  expect(screen.getByRole("textbox", { name: "Dose do rascunho" })).toBe(dose);
  concluir(false);
  await waitFor(() => expect(location.pathname + location.search).toBe(builder));
  expect(screen.getByRole("textbox", { name: "Dose do rascunho" })).toHaveProperty("value", "7");
}, 10000);

it("ação Novo animal da busca conserva o retorno filtrado do Rebanho", async () => {
  const retorno = "/pecuaria/rebanho/animais?busca=Aurora";
  window.history.replaceState(null, "", retorno);
  render(<App />);
  await screen.findByText("Lista de animais · página 1");
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  fireEvent.click(await screen.findByRole("button", { name: "Novo animal pela busca" }));
  await waitFor(() => expect(location.pathname).toBe("/pecuaria/rebanho/animais/novo"));
  expect(new URLSearchParams(location.search).get("retorno")).toBe(retorno);
  expect(history.state.cadastroAnimalOrigem).toBe(retorno);
});

describe("navegação entre consultas de avisos", () => {
  it("respeita a saída de uma visita em edição", async () => {
    render(<App />);
    await screen.findByText("Tela da visita aberta");
    await waitFor(() => expect(mocks.visitaPronta).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Abrir avisos gerais" }));
    await waitFor(() => expect(mocks.guarda).toHaveBeenCalledOnce());
    expect(window.location.pathname).toBe("/pecuaria/visitas/v1");
    expect(screen.queryByText("Avisos de geral")).toBeNull();
  });

  it("troca o eixo mantendo data, visão e sítio e recupera os filtros ao voltar", async () => {
    const busca = "?visao=agenda&data=2026-12-24&filtro=estoque";
    window.history.replaceState({}, "", "/avisos" + busca);
    render(<App />);
    await screen.findByText("Avisos de geral");
    fireEvent.click(screen.getByRole("button", { name: "Abrir avisos da pecuária" }));
    await screen.findByText("Avisos de pecuaria");
    expect(window.location.pathname + window.location.search).toBe("/pecuaria/avisos?visao=agenda&data=2026-12-24");
    expect(screen.getByText("Sítio ativo: 1")).toBeTruthy();
    window.history.back();
    await screen.findByText("Avisos de geral");
    expect(window.location.search).toBe(busca);
    window.history.forward();
    await screen.findByText("Avisos de pecuaria");
    expect(window.location.search).toBe("?visao=agenda&data=2026-12-24");
  });
});
