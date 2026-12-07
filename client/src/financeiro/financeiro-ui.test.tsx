// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { brl, emDias, hoje, mesAtual, Modal, TabelaFinanceira } from "./financeiro-ui";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("tabela paginada compartilhada", () => {
  it("não insere setas nem rolagem vertical interna e mantém abertura por teclado", () => {
    const abrir = vi.fn();
    const { container } = render(<TabelaFinanceira compacta rotulo="Cadastros" itens={[{ id: "1", nome: "Cooperativa" }]} chaveDe={item => item.id} onAbrir={abrir} colunas={[{ chave: "nome", titulo: "Nome", principal: true, celula: item => item.nome }]} />);
    const linha = container.querySelector('tbody tr')!;
    fireEvent.keyDown(linha, { key: "Enter" });
    expect(abrir).toHaveBeenCalledWith({ id: "1", nome: "Cooperativa" });
    expect(container.querySelector('.lucide-chevron-right')).toBeNull();
    expect(container.innerHTML).not.toContain("overflow-y-auto");
    expect(container.innerHTML).not.toContain("max-h-");
  });
});


describe("datas locais financeiras", () => {
  it("não apresenta valor oculto como zero", () => {
    expect(brl(null)).toBe("—");
    expect(brl(undefined)).toBe("—");
    expect(brl("0")).toContain("0,00");
  });
  it("usa calendário local, inclusive após meia-noite UTC e na virada do mês", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 31, 23, 30));
    expect(hoje()).toBe("2026-10-31");
    expect(mesAtual()).toBe("2026-10");
    expect(emDias(1)).toBe("2026-11-01");
    expect(emDias(-31)).toBe("2026-09-30");
  });
});

describe("Modal compartilhado", () => {
  it("foca o conteúdo, fecha com Escape e restaura o acionador", async () => {
    function Exemplo() {
      const [aberto, setAberto] = useState(false);
      return <><button onClick={() => setAberto(true)}>Abrir exemplo</button>{aberto && <Modal titulo="Exemplo" eyebrow="Teste" onClose={() => setAberto(false)}><label>Motivo<input /></label></Modal>}</>;
    }
    render(<Exemplo />);
    const abrir = screen.getByRole("button", { name: "Abrir exemplo" });
    abrir.focus(); fireEvent.click(abrir);
    const dialogo = screen.getByRole("dialog", { name: "Exemplo" });
    await waitFor(() => expect(dialogo.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(abrir));
  });
});




it("permite focar e rolar as colunas de uma tabela explícita estreita pelo teclado", () => {
  let avisar = () => {};
  const observerOriginal = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback: () => void) { avisar = callback; }
    observe() {} unobserve() {} disconnect() {}
  } as unknown as typeof ResizeObserver;
  try {
    const { container } = render(<TabelaFinanceira rotulo="Volumes" itens={[{ id: "1" }]} chaveDe={item => item.id} colunas={[
      { chave: "dia", titulo: "Dia", larguraMinima: 400, celula: () => "26/10/2026" },
      { chave: "volume", titulo: "Total", larguraMinima: 400, celula: () => "100 L" },
    ]} />);
    const consulta = container.querySelector<HTMLElement>(".fin-consulta-responsiva")!;
    const tabela = container.querySelector<HTMLElement>(".fin-tabela-desktop")!;
    Object.defineProperty(consulta, "clientWidth", { get: () => 320 });
    Object.defineProperty(tabela, "clientWidth", { get: () => 320 });
    Object.defineProperty(tabela, "scrollWidth", { get: () => 800 });
    act(() => avisar());
    const regiao = screen.getByRole("region", { name: "Rolagem horizontal: Volumes" });
    regiao.focus();
    expect(document.activeElement).toBe(regiao);
    fireEvent.keyDown(regiao, { key: "ArrowRight" });
    expect(regiao.scrollLeft).toBe(96);
    fireEvent.keyDown(regiao, { key: "ArrowLeft" });
    expect(regiao.scrollLeft).toBe(0);
    expect(screen.queryByText("Role horizontalmente para ver todas as colunas.")).toBeNull();
    expect(regiao.className).not.toContain("scrollbar-width:none");
    expect(regiao.className).not.toContain("webkit-scrollbar");
  } finally { globalThis.ResizeObserver = observerOriginal; }
});

describe("linha compacta no celular", () => {
  function simularLargura(celular: boolean) {
    vi.stubGlobal("matchMedia", (consulta: string) => ({ matches: celular, media: consulta, addEventListener: () => {}, removeEventListener: () => {} }));
  }
  afterEach(() => vi.unstubAllGlobals());
  const props = (abrir: (item: { id: string; nome: string; valor: string }) => void, pagar: () => void) => ({
    rotulo: "Compromissos",
    itens: [{ id: "1", nome: "Compra de feno", valor: "R$ 3.000,00" }],
    chaveDe: (item: { id: string }) => item.id,
    onAbrir: abrir,
    colunas: [{ chave: "nome", titulo: "Nome", principal: true, celula: (item: { nome: string }) => item.nome }],
    movel: { titulo: (item: { nome: string }) => item.nome, valor: (item: { valor: string }) => item.valor, estado: () => "Vencido em 04/11", acao: () => <button onClick={pagar}>Pagar</button> },
  });

  it("troca a tabela por lista; o corpo abre o item e a ação não", () => {
    simularLargura(true);
    const abrir = vi.fn(); const pagar = vi.fn();
    const { container } = render(<TabelaFinanceira {...props(abrir, pagar)} />);
    expect(container.querySelector("table")).toBeNull();
    const lista = screen.getByRole("list", { name: "Compromissos" });
    expect(lista.textContent).toContain("R$ 3.000,00");
    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    expect(pagar).toHaveBeenCalledTimes(1);
    expect(abrir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Compra de feno/ }));
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  });

  it("sem configuração, monta a linha das colunas: rótulos, ação fora da área que abre e totais", () => {
    simularLargura(true);
    const abrir = vi.fn(); const ver = vi.fn();
    const { container } = render(<TabelaFinanceira rotulo="Cuidados" itens={[{ id: "1", nome: "Diagnóstico", origem: "Reprodução", qtd: "3" }]} chaveDe={i => i.id} onAbrir={abrir} rodape={{ qtd: "3" }} colunas={[
      { chave: "nome", titulo: "Cuidado", principal: true, celula: i => i.nome },
      { chave: "origem", titulo: "Origem", celula: i => i.origem },
      { chave: "qtd", titulo: "Público", alinhamento: "direita", celula: i => `${i.qtd} animais` },
      { chave: "acao", titulo: "", acoes: true, celula: () => <button onClick={e => { e.stopPropagation(); ver(); }}>Ver animais</button> },
    ]} />);
    expect(container.querySelector("table")).toBeNull();
    const item = screen.getByRole("list", { name: "Cuidados" }).querySelector("li")!;
    expect(item.querySelector(".fin-lista-movel-valor")!.textContent).toBe("3 animais");
    expect(item.querySelector("dt")!.textContent).toBe("Origem");
    expect(container.querySelector("button button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver animais" }));
    expect(ver).toHaveBeenCalled(); expect(abrir).not.toHaveBeenCalled();
    fireEvent.keyDown(item.querySelector(".fin-lista-movel-corpo")!, { key: "Enter" });
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".fin-lista-movel-rodape")!.textContent).toContain("Público3");
  });

  it("com movel={false} mantém a tabela no celular", () => {
    simularLargura(true);
    const { container } = render(<TabelaFinanceira {...props(vi.fn(), vi.fn())} movel={false} />);
    expect(container.querySelector("table")).not.toBeNull();
  });

  it("mantém a tabela em telas largas", () => {
    simularLargura(false);
    const { container } = render(<TabelaFinanceira {...props(vi.fn(), vi.fn())} />);
    expect(container.querySelector("table")).not.toBeNull();
    expect(container.querySelector(".fin-lista-movel")).toBeNull();
  });
});
