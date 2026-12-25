// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { AppSidebar, TrabalhoAtivo } from "./AppSidebar";

vi.mock("../api/propriedades", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/propriedades")>()),
  usePropriedades: () => ({ data: [], loading: false, recarregar: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

const resumo = { titulo: "Ração para o gado", tipo: "Compra para estoque", detalhe: "R$ 1.250,00 · Compra para estoque", atualizadoEm: new Date(Date.now() - 5 * 60_000).toISOString() };

function renderSidebar(props: Partial<ComponentProps<typeof AppSidebar>> = {}) {
  const base: ComponentProps<typeof AppSidebar> = {
    current: "dashboard", onNav: vi.fn(), financeiro: [{ id: "dashboard", label: "Visão geral" }, { id: "lancar", label: "Operações" }],
    isAdmin: false, areas: ["financeiro"], mobileOpen: false, onMobileToggle: vi.fn(),
    propAtiva: null, onTrocarProp: vi.fn(), colapsada: false, onToggleColapsar: vi.fn(),
  };
  const final = { ...base, ...props };
  const view = render(<AppSidebar {...final} />);
  return { ...final, rerender: view.rerender };
}

describe("Gestão na sidebar", () => {
  it.each(["relatorios", "pec-relatorios", "relatorio"] as const)("mantém uma entrada de Relatórios ativa em %s", current => {
    const { onNav } = renderSidebar({
      current, areas: ["financeiro", "pecuaria"],
      financeiro: [{ id: "dashboard", label: "Visão geral" }, { id: "relatorio", label: "Relatórios financeiros" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Expandir Financeiro" }));
    fireEvent.click(screen.getByRole("button", { name: "Expandir Pecuária" }));
    const relatorios = screen.getByRole("button", { name: /^Relatórios/ });
    expect(relatorios.getAttribute("aria-current")).toBe("page");
    expect(relatorios.querySelector("svg")?.childElementCount).toBeGreaterThan(0);
    fireEvent.click(relatorios);
    expect(onNav).toHaveBeenCalledWith("relatorios");
  });

  it("preserva os relatórios financeiros no app instalado sem abrir o editor de outros eixos", () => {
    const { onNav } = renderSidebar({
      modoApp: true, financeiro: [{ id: "dashboard", label: "Visão geral" }, { id: "relatorio", label: "Relatórios financeiros" }],
    });
    expect(screen.queryByRole("button", { name: "Relatórios" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Relatórios financeiros" }));
    expect(onNav).toHaveBeenCalledWith("relatorio");
  });

  it("preserva o acesso sem Financeiro e respeita a autorização da central", () => {
    const { rerender, ...props } = renderSidebar({ areas: ["pecuaria"], financeiro: [], podeVer: id => id === "relatorios" });
    expect(screen.getByRole("button", { name: "Relatórios" })).toBeTruthy();
    rerender(<AppSidebar {...props} areas={[]} podeVer={id => id === "relatorios"} />);
    expect(screen.queryByRole("button", { name: "Estoque" })).toBeNull();
    expect(screen.getByRole("button", { name: "Relatórios" })).toBeTruthy();
    rerender(<AppSidebar {...props} podeVer={() => false} />);
    expect(screen.queryByRole("button", { name: "Relatórios" })).toBeNull();
  });

  it("destaca Configurações sem os atalhos de Pessoas e ajustes da folha", () => {
    renderSidebar({
      current: "config", financeiro: [{ id: "pessoas", label: "Pessoas" }, { id: "recorrentes", label: "Folha de pagamento" }],
    });
    expect(screen.getByRole("button", { name: "Configurações" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Expandir Financeiro" }));
    expect(screen.getByRole("button", { name: "Folha de pagamento" }).hasAttribute("aria-current")).toBe(false);
    expect(screen.queryByRole("button", { name: "Configurar folha" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pessoas" })).toBeNull();
  });

  it("mantém a folha operacional para o perfil sem acesso à central", () => {
    const { onNav } = renderSidebar({
      current: "recorrentes", financeiro: [{ id: "pessoas", label: "Pessoas" }, { id: "recorrentes", label: "Folha de pagamento" }],
      podeVer: id => id !== "config",
    });
    expect(screen.queryByRole("button", { name: "Configurar folha" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pessoas" })).toBeTruthy();
    const folha = screen.getByRole("button", { name: "Folha de pagamento" });
    expect(folha.getAttribute("aria-current")).toBe("page");
    fireEvent.click(folha);
    expect(onNav).toHaveBeenCalledWith("recorrentes");
  });
});

describe("AppSidebar — trabalho ativo", () => {
  it("mostra o rascunho acima do Financeiro e abre o formulário ao clicar", () => {
    const onAbrir = vi.fn();
    const props = renderSidebar({ trabalhoAtivo: { resumo, ativo: false, onAbrir } });

    const bloco = screen.getByRole("group", { name: "Trabalhos ativos" });
    const financeiro = screen.getByRole("button", { name: /Financeiro$/ });
    expect(bloco.compareDocumentPosition(financeiro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Item fino: descrição e, abaixo, o tipo; o valor fica no tooltip.
    expect(screen.getByText("Ração para o gado")).toBeTruthy();
    expect(screen.getByText("Compra para estoque")).toBeTruthy();
    expect(screen.queryByText("R$ 1.250,00 · Compra para estoque")).toBeNull();
    expect(screen.getByRole("heading", { name: "Trabalhos ativos" })).toBeTruthy();
    const atalho = screen.getByRole("button", { name: "Continuar rascunho: Ração para o gado" });
    expect(atalho.getAttribute("title")).toContain("R$ 1.250,00 · Compra para estoque");

    fireEvent.click(atalho);
    expect(onAbrir).toHaveBeenCalledOnce();
    // No mobile o clique também fecha o drawer, como os demais itens.
    expect(props.onMobileToggle).toHaveBeenCalledWith(false);
  });

  it("não reserva espaço quando não há rascunho", () => {
    renderSidebar({ trabalhoAtivo: null });
    expect(screen.queryByRole("group", { name: "Trabalhos ativos" })).toBeNull();
  });

  it("agrupa operação e relatório sem divisor entre os cards", () => {
    renderSidebar({
      trabalhoAtivo: { resumo, ativo: false, onAbrir: vi.fn() },
      trabalhoAtivoRelatorio: {
        resumo: { ...resumo, titulo: "Relatório financeiro — setembro/2026", tipo: "Relatório financeiro" },
        ativo: false,
        onAbrir: vi.fn(),
      },
    });

    const bloco = screen.getByRole("group", { name: "Trabalhos ativos" });
    expect(within(bloco).getAllByRole("button")).toHaveLength(2);
    expect(bloco.querySelectorAll(".border-b")).toHaveLength(0);
  });
});

describe("TrabalhoAtivo", () => {
  it("anuncia no nome quando o formulário do rascunho está na tela", () => {
    render(<TrabalhoAtivo resumo={resumo} ativo onAbrir={vi.fn()} />);
    const botao = screen.getByRole("button", { name: "Rascunho em edição: Ração para o gado" });
    // A página atual continua sendo o item "Operações"; o cartão não compete com ele.
    expect(botao.getAttribute("aria-current")).toBeNull();
  });

  it("sem rascunho vira um + que começa uma operação nova", () => {
    const onAbrir = vi.fn();
    render(<TrabalhoAtivo resumo={null} ativo={false} onAbrir={onAbrir} />);
    const botao = screen.getByRole("button", { name: "Nova operação" });
    expect(screen.getByText("Nova operação")).toBeTruthy();
    // Sem rascunho não há tipo: uma linha só, na mesma altura mínima do item com rascunho.
    expect(botao.textContent).toBe("Nova operação");
    expect(botao.className).toContain("min-h-[38px]");
    expect(botao.querySelector(".lucide-plus")).toBeTruthy();
    expect(botao.querySelector(".lucide-file-pen-line")).toBeNull();
    fireEvent.click(botao);
    expect(onAbrir).toHaveBeenCalledOnce();
  });

  it("mostra o tipo da operação abaixo da descrição", () => {
    render(<TrabalhoAtivo resumo={resumo} ativo={false} onAbrir={vi.fn()} />);
    const descricao = screen.getByText("Ração para o gado");
    const tipo = screen.getByText("Compra para estoque");
    expect(descricao.compareDocumentPosition(tipo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(descricao.className).toContain("block");
    expect(tipo.className).toContain("block");
  });

  it("com rascunho mostra o lápis no lugar do +", () => {
    render(<TrabalhoAtivo resumo={resumo} ativo={false} onAbrir={vi.fn()} />);
    const botao = screen.getByRole("button", { name: /Continuar rascunho/ });
    expect(botao.querySelector(".lucide-file-pen-line")).toBeTruthy();
    expect(botao.querySelector(".lucide-plus")).toBeNull();
  });

  it("some com a descrição no trilho recolhido e deixa só o ícone", () => {
    render(<TrabalhoAtivo resumo={resumo} ativo={false} onAbrir={vi.fn()} />);
    const botao = screen.getByRole("button", { name: /Continuar rascunho/ });
    expect(botao.getAttribute("aria-current")).toBeNull();
    // Descrição e tipo ficam no mesmo bloco, escondido inteiro no trilho recolhido.
    const bloco = screen.getByText("Ração para o gado").parentElement!;
    expect(bloco.className).toContain("sidebar-trilho-bloco");
    expect(bloco.contains(screen.getByText("Compra para estoque"))).toBe(true);
  });

  it("atualiza o tempo desde o último salvamento", () => {
    vi.useFakeTimers({ now: new Date(2026, 8, 14, 15, 0) });
    const salvo = { ...resumo, atualizadoEm: new Date(2026, 8, 14, 14, 55).toISOString() };
    render(<TrabalhoAtivo resumo={salvo} ativo={false} onAbrir={vi.fn()} />);
    const tooltip = () => screen.getByRole("button", { name: /Continuar rascunho/ }).getAttribute("title");
    expect(tooltip()).toContain("Rascunho salvo há 5 min");
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(tooltip()).toContain("Rascunho salvo há 6 min");
  });

  it("lê o relógio a cada renderização, não só no tique do minuto", () => {
    vi.useFakeTimers({ now: new Date(2026, 8, 14, 15, 0) });
    const antigo = { ...resumo, atualizadoEm: new Date(2026, 8, 14, 14, 50).toISOString() };
    const { rerender } = render(<TrabalhoAtivo resumo={antigo} ativo={false} onAbrir={vi.fn()} />);
    // Dado novo chega entre dois tiques (ex.: rascunho salvo em outro aparelho).
    vi.setSystemTime(new Date(2026, 8, 14, 15, 0, 50));
    rerender(<TrabalhoAtivo resumo={{ ...antigo, atualizadoEm: new Date(2026, 8, 14, 14, 53, 30).toISOString() }} ativo={false} onAbrir={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Continuar rascunho/ }).getAttribute("title")).toContain("Rascunho salvo há 7 min");
  });
});


describe("AppSidebar — orientação por área", () => {
  it("identifica o Painel administrativo também pelo ícone no trilho", () => {
    const { onNav } = renderSidebar({ colapsada: true });
    const painel = screen.getByRole("button", { name: "Painel administrativo" });
    expect(painel.querySelector("svg")?.childElementCount).toBeGreaterThan(0);
    fireEvent.click(painel);
    expect(onNav).toHaveBeenCalledWith("gerencial");
  });
  it("ao trocar de área abre o grupo atual e recolhe o anterior", () => {
    const { rerender, ...props } = renderSidebar({ areas: ["financeiro", "pecuaria"] });
    expect(screen.getByRole("button", { name: "Recolher Financeiro" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Expandir Pecuária" }));
    expect(screen.getByRole("button", { name: "Recolher Pecuária" })).toBeTruthy();
    rerender(<AppSidebar {...props} current="pec-rebanho" />);
    expect(screen.getByRole("button", { name: "Expandir Financeiro" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: "Rebanho" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Expandir Financeiro" }));
    expect(screen.getByRole("button", { name: "Recolher Financeiro" })).toBeTruthy();
  });
  it("atalho de nova operação sem rascunho não é trabalho ativo", () => {
    renderSidebar({ trabalhoAtivo: { resumo: null, ativo: false, onAbrir: vi.fn() } });
    expect(screen.queryByRole("group", { name: "Trabalhos ativos" })).toBeNull();
  });
});


it("oferece exclusão independente em cada trabalho e só exclui após confirmar", async () => {
  const abrir = vi.fn(); const excluirOperacao = vi.fn().mockResolvedValue(undefined); const excluirRelatorio = vi.fn().mockResolvedValue(undefined);
  renderSidebar({ trabalhoAtivo: { resumo, ativo: false, onAbrir: abrir, onExcluir: excluirOperacao }, trabalhoAtivoRelatorio: { resumo: { ...resumo, titulo: "Relatório de custos" }, ativo: false, onAbrir: abrir, onExcluir: excluirRelatorio } });
  fireEvent.click(screen.getByRole("button", { name: "Excluir trabalho ativo: Ração para o gado" }));
  expect(screen.getByRole("dialog", { name: "Excluir trabalho ativo?" }).textContent).toContain("Ração para o gado");
  expect(abrir).not.toHaveBeenCalled(); expect(excluirOperacao).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Manter trabalho" }));
  fireEvent.click(screen.getByRole("button", { name: "Excluir trabalho ativo: Relatório de custos" }));
  fireEvent.click(screen.getByRole("button", { name: "Excluir trabalho" }));
  await waitFor(() => expect(excluirRelatorio).toHaveBeenCalledOnce());
  expect(excluirOperacao).not.toHaveBeenCalled(); expect(abrir).not.toHaveBeenCalled();
});

it("falha na exclusão mantém o trabalho e permite tentar novamente", async () => {
  const excluir = vi.fn().mockRejectedValueOnce(new Error("Falha ao excluir")).mockResolvedValueOnce(undefined);
  render(<TrabalhoAtivo resumo={resumo} ativo={false} onAbrir={vi.fn()} onExcluir={excluir} />);
  fireEvent.click(screen.getByRole("button", { name: "Excluir trabalho ativo: Ração para o gado" }));
  fireEvent.click(screen.getByRole("button", { name: "Excluir trabalho" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Falha ao excluir");
  expect(screen.getByText("Ração para o gado")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Excluir trabalho" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Excluir trabalho ativo?" })).toBeNull());
  expect(excluir).toHaveBeenCalledTimes(2);
});

it("oculta os atalhos de gestão sem retirar Financeiro e Estoque", () => {
  renderSidebar({ podeVer: tab => !["gerencial", "assistente", "metas", "config"].includes(tab) });
  expect(screen.queryByText(/^(Painel administrativo|IA Terrano|Metas|Configurações)$/)).toBeNull();
  expect(screen.getByText("Financeiro")).toBeTruthy();
  expect(screen.getByText("Estoque")).toBeTruthy();
});

describe("Entradas de Avisos", () => {
  it("mostra o geral sem Painel administrativo e usa somente contagens publicadas", () => {
    const { onNav } = renderSidebar({
      current: "financeiro-avisos", financeiro: [{ id: "financeiro-avisos", label: "Avisos" }],
      podeVer: aba => aba !== "gerencial",
    });
    expect(screen.queryByText("Painel administrativo")).toBeNull();
    const geral = screen.getByRole("button", { name: "Avisos gerais" });
    const financeiro = screen.getByRole("button", { name: "Avisos" });
    expect(financeiro.getAttribute("aria-current")).toBe("page");
    expect(geral.textContent).toBe("Avisos gerais");
    act(() => { window.dispatchEvent(new CustomEvent("avisos:contagens", { detail: { geral: 7, financeiro: 0 } })); });
    expect(geral.textContent).toContain("7");
    expect(financeiro.textContent).toContain("0");
    act(() => { window.dispatchEvent(new CustomEvent("avisos:contagens", { detail: null })); });
    expect(geral.textContent).toBe("Avisos gerais");
    fireEvent.click(geral);
    expect(onNav).toHaveBeenCalledWith("avisos");
  });

  it("preserva Alertas na Pecuária ao lado da consulta de Avisos", () => {
    const { onNav } = renderSidebar({ current: "pec-avisos", areas: ["pecuaria"], financeiro: [] });
    fireEvent.click(screen.getByRole("button", { name: "Avisos" }));
    expect(onNav).toHaveBeenCalledWith("pec-avisos");
    fireEvent.click(screen.getByRole("button", { name: "Alertas" }));
    expect(onNav).toHaveBeenCalledWith("pec-alertas");
  });

  it("omite os acessos negados sem ocultar a central operacional", () => {
    renderSidebar({ current: "pec-alertas", areas: ["pecuaria"], financeiro: [], podeVer: t => !t.includes("avisos") });
    expect(screen.queryByRole("button", { name: /Avisos/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Alertas" })).toBeTruthy();
  });
});
