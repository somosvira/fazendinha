// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alterarControle } from "../lib/controles.fixture";
import type { Condominio } from "./api";
import * as api from "./api";
import { CondominiosModulo } from "./LeiloesModulo";
import { AjustarPercentuaisDialog } from "./AjustarPercentuaisDialog";
import { ListaCondominios } from "./Condominios";
import { CondominioDetalhe } from "./CondominioDetalhe";

afterEach(cleanup);
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

const cond = (id: string, nome: string, onde: "SITIO" | "FORA", extra: Partial<Condominio> = {}): Condominio => ({
  id, propriedadeId: 1, animal: { animalId: onde === "SITIO" ? `a-${id}` : null, nome, brinco: null, sexo: "F", registro: null },
  onde: { tipo: onde, nome: onde === "SITIO" ? "Sítio Boa Vista" : "Haras Três Rios" },
  nossaParte: "50", socios: [{ nome: "Nós", parceiroId: null, percentual: "50", propria: true }, { nome: "Haras Três Rios", parceiroId: "p1", percentual: "50", propria: false }],
  desde: "2026-05-12", vigenteDesde: "2026-05-12", encerradoEm: null, pagas: 9, totalParcelas: 30, origem: null, historico: [],
  ...extra,
});

describe("Navegação entre condomínios", () => {
  const props = { podeLancar: true, verValores: true, podeVerFinanceiro: false, podeVerRebanho: false };
  const rota = "/leiloes/condominios";

  it("bloqueia novos cliques durante a consulta de sócios e libera o ajuste depois de falha", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    window.history.replaceState(null, "", rota + "/" + id);
    vi.spyOn(api, "buscarCondominio").mockResolvedValue(cond(id, "Aurora", "SITIO"));
    let falhar!: (e: Error) => void;
    const opcoes = vi.spyOn(api, "opcoesLeiloes").mockImplementation(() => new Promise((_, erro) => { falhar = erro; }));
    render(<CondominiosModulo {...props} />);
    const ajustar = await screen.findByRole<HTMLButtonElement>("button", { name: "Ajustar percentuais" });
    fireEvent.click(ajustar);
    expect(ajustar.disabled).toBe(true);
    fireEvent.click(ajustar);
    expect(opcoes).toHaveBeenCalledOnce();
    await act(async () => { falhar(new Error("Falha nos cadastros")); });
    expect(screen.getByRole("alert").textContent).toBe("Falha nos cadastros");
    expect(ajustar.disabled).toBe(false);
  });

  it("descarta a resposta antiga ao trocar o filtro", async () => {
    window.history.replaceState(null, "", rota);
    let concluir!: (itens: Condominio[]) => void;
    vi.spyOn(api, "listarCondominios").mockImplementationOnce(() => new Promise((ok) => { concluir = ok; }))
      .mockResolvedValueOnce([cond("2", "Estrela", "FORA", { encerradoEm: "2026-11-01" })]);
    render(<CondominiosModulo {...props} />);
    const situacao = screen.getByRole("combobox", { name: "Situação" });
    expect(situacao.textContent).toBe("Ativos");
    await alterarControle(situacao, { target: { value: "encerrados" } });
    expect(situacao.textContent).toBe("Encerrados");
    expect(api.listarCondominios).toHaveBeenLastCalledWith("encerrados");
    expect(await screen.findByText("Estrela")).toBeTruthy();
    await act(async () => { concluir([cond("1", "Aurora", "SITIO")]); });
    expect(screen.queryByText("Aurora")).toBeNull();
    expect(screen.getByText("Estrela")).toBeTruthy();
  });

  it("alterna as três situações sem dar acesso a lançamentos ou valores", async () => {
    window.history.replaceState(null, "", rota);
    const listar = vi.spyOn(api, "listarCondominios").mockResolvedValue([cond("1", "Aurora", "SITIO")]);
    render(<CondominiosModulo {...props} podeLancar={false} verValores={false} />);
    const campo = screen.getByRole("combobox", { name: "Situação" });
    for (const value of ["todos", "encerrados", "ativos"]) {
      await alterarControle(campo, { target: { value } });
      expect(listar).toHaveBeenLastCalledWith(value);
      expect(screen.queryByRole("button", { name: "Registrar arremate" })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Investido" })).toBeNull();
    }
  });

  it("uma consulta atrasada nunca substitui o animal da nova URL", async () => {
    const a = "10000000-0000-4000-8000-000000000001";
    const b = "10000000-0000-4000-8000-000000000002";
    window.history.replaceState(null, "", rota + "/" + a);
    let concluir!: (animal: Condominio) => void;
    vi.spyOn(api, "buscarCondominio").mockImplementationOnce(() => new Promise((ok) => { concluir = ok; }))
      .mockResolvedValueOnce(cond(b, "Estrela", "FORA"));
    render(<CondominiosModulo {...props} />);
    window.history.replaceState(null, "", rota + "/" + b);
    fireEvent(window, new PopStateEvent("popstate"));
    expect(await screen.findByRole("heading", { name: "Estrela" })).toBeTruthy();
    await act(async () => { concluir(cond(a, "Aurora", "SITIO")); });
    expect(screen.getByRole("heading", { name: "Estrela" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Aurora" })).toBeNull();
  });
});

const estornado = cond("9", "Smoke Aurora", "SITIO", {
  encerradoEm: "2026-12-01", pagas: 0, totalParcelas: 0, aPagar: "0.00", investido: "336000.00", proximasParcelas: [],
  origem: { leilao: "Leilão", data: "2026-12-01", lote: "12", numeroNota: null, leiloeira: "Genética", vendedor: null, parcelas: 30, comissaoPct: "5", operacao: { id: "op", numero: 132, status: "CANCELADA" } },
});

describe("ListaCondominios", () => {
  const itens = [cond("1", "Aurora FIV", "SITIO", { investido: "336000.00", aPagar: "336000.00" }), cond("2", "Imperatriz TE", "FORA", { investido: "210000.00", aPagar: "147000.00" })];

  it("mostra os encerrados no total e distingue um estorno da quitação", () => {
    render(<ListaCondominios condominios={[estornado]} verValores onAbrir={vi.fn()} />);
    expect(screen.getByRole("button", { name: /^1\s*condomínio$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^1\s*no nosso sítio$/ })).toBeTruthy();
    expect(screen.getAllByText("Compra estornada").length).toBeGreaterThan(0);
    expect(screen.queryByText("Quitado")).toBeNull();
    expect(screen.queryByText(/336\.000,00/)).toBeNull();
  });

  it("a busca recalcula os filtros e os valores só com as linhas encontradas", () => {
    render(<ListaCondominios condominios={itens} verValores onAbrir={vi.fn()} />);
    expect(screen.getByRole("button", { name: /^2\s*animais em condomínio$/ })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Imperatriz" } });
    expect(screen.getByRole("button", { name: /^1\s*animal em condomínio$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^0\s*no nosso sítio$/ })).toBeTruthy();
    expect(screen.queryByText(/546\.000,00/)).toBeNull();
    expect(screen.getByText("nossa parte investida").parentElement!.textContent).toContain("210.000,00");
  });

  it("o destaque 'com sócios ou terceiros' filtra a tabela", () => {
    render(<ListaCondominios condominios={itens} verValores onAbrir={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /com sócios ou terceiros/ }));
    const tabela = screen.getByRole("table", { name: "Condomínios" });
    expect(within(tabela).queryByText("Aurora FIV")).toBeNull();
    expect(within(tabela).getByText("Imperatriz TE")).toBeTruthy();
  });

  it("sem verValores não mostra colunas nem destaques em R$", () => {
    render(<ListaCondominios condominios={itens.map(({ investido: _i, aPagar: _a, ...c }) => c)} verValores={false} onAbrir={vi.fn()} />);
    expect(screen.queryByRole("columnheader", { name: "Investido" })).toBeNull();
    expect(screen.queryByText(/nossa parte investida/)).toBeNull();
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
  });
});

describe("AjustarPercentuaisDialog", () => {
  const c = cond("1", "Estrela FIV", "FORA", { nossaParte: "25", socios: [
    { nome: "Nós", parceiroId: null, percentual: "25", propria: true },
    { nome: "Serra Azul", parceiroId: "p1", percentual: "50", propria: false },
    { nome: "Três Rios", parceiroId: "p2", percentual: "25", propria: false },
  ] });
  const parceiros = [{ id: "p1", nome: "Serra Azul", papeis: [] }, { id: "p2", nome: "Três Rios", papeis: [] }, { id: "p3", nome: "Marcos Prado", papeis: [] }];

  it("a nossa parte fica só leitura e salvar exige 100%, mudança e motivo", async () => {
    const ajustar = vi.fn().mockResolvedValue(c);
    render(<AjustarPercentuaisDialog condominio={c} parceiros={parceiros} ajustar={ajustar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    expect((screen.getByLabelText("Nossa participação") as HTMLInputElement).readOnly).toBe(true);
    const salvar = () => screen.getByRole("button", { name: "Salvar nova composição" }) as HTMLButtonElement;
    expect(salvar().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Participação de Serra Azul"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Participação de Três Rios"), { target: { value: "35" } });
    expect(salvar().disabled).toBe(true); // falta o motivo
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Serra Azul vendeu 10% para Três Rios" } });
    expect(salvar().disabled).toBe(false);
    fireEvent.click(salvar());
    await waitFor(() => expect(ajustar).toHaveBeenCalledOnce());
    expect(ajustar.mock.calls[0][1].cotas).toEqual([{ propria: true, percentual: "25" }, { parceiroId: "p1", percentual: "40" }, { parceiroId: "p2", percentual: "35" }]);
    expect(ajustar.mock.calls[0][1].propriedadeId).toBe(1);
  });

  it("não salva a data anterior quando o usuário digita uma data inválida", async () => {
    const ajustar = vi.fn().mockResolvedValue(c);
    render(<AjustarPercentuaisDialog condominio={c} parceiros={parceiros} ajustar={ajustar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Participação de Serra Azul"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Participação de Três Rios"), { target: { value: "35" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Acerto entre os sócios" } });
    const data = screen.getByLabelText("Vale a partir de");
    const salvar = screen.getByRole("button", { name: "Salvar nova composição" });
    for (const value of ["31/02/2026", "01/05/2026", ""]) {
      fireEvent.change(data, { target: { value } });
      fireEvent.click(salvar);
      expect(ajustar).not.toHaveBeenCalled();
    }
    fireEvent.change(data, { target: { value: "15/05/2026" } });
    fireEvent.click(salvar);
    await waitFor(() => expect(ajustar).toHaveBeenCalledWith("1", expect.objectContaining({ vigenteDesde: "2026-05-15" })));
  });

  it("mantém dez casas dos sócios não editados e não cria versão só por arredondamento", async () => {
    const fracionado = cond("1", "Aurora", "SITIO", { nossaParte: "20", socios: [
      { nome: "Nós", parceiroId: null, percentual: "20", propria: true },
      { nome: "Serra Azul", parceiroId: "p1", percentual: "33.3333333333", propria: false },
      { nome: "Três Rios", parceiroId: "p2", percentual: "13.3333333334", propria: false },
      { nome: "Marcos Prado", parceiroId: "p3", percentual: "33.3333333333", propria: false },
    ] });
    const ajustar = vi.fn().mockResolvedValue(fracionado);
    render(<AjustarPercentuaisDialog condominio={fracionado} parceiros={parceiros} ajustar={ajustar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    const salvar = screen.getByRole<HTMLButtonElement>("button", { name: "Salvar nova composição" });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Acerto entre Serra Azul e Três Rios" } });
    expect(salvar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Participação de Serra Azul"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Participação de Três Rios"), { target: { value: "16,6667" } });
    fireEvent.click(salvar);
    await waitFor(() => expect(ajustar).toHaveBeenCalledOnce());
    expect(ajustar.mock.calls[0][1].cotas.slice(-2)).toEqual([
      { parceiroId: "p2", percentual: "16.6666666667" },
      { parceiroId: "p3", percentual: "33.3333333333" },
    ]);
  });

  it("valores digitados com 4 casas fecham 100%: o último sócio absorve o arredondamento", async () => {
    const tercos = cond("1", "Aurora", "SITIO", { nossaParte: "33.3333333334", socios: [
      { nome: "Nós", parceiroId: null, percentual: "33.3333333334", propria: true },
      { nome: "Cooperativa", parceiroId: "p1", percentual: "33.3333333333", propria: false },
      { nome: "Equipamentos", parceiroId: "p2", percentual: "33.3333333333", propria: false },
    ] });
    const ajustar = vi.fn().mockResolvedValue(tercos);
    render(<AjustarPercentuaisDialog condominio={tercos} parceiros={parceiros} ajustar={ajustar} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Participação de Cooperativa"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Participação de Equipamentos"), { target: { value: "26,6667" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Acerto entre os sócios" } });
    expect(screen.getByText("Soma 100% ✓")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar nova composição" }));
    await waitFor(() => expect(ajustar).toHaveBeenCalledOnce());
    expect(ajustar.mock.calls[0][1].cotas.at(-1)).toEqual({ parceiroId: "p2", percentual: "26.6666666666" });
  });
});

describe("CondominioDetalhe", () => {
  it("oferece a ficha do animal apenas para quem pode ver o rebanho", () => {
    const props = { condominio: cond("1", "Aurora", "SITIO"), verValores: false, podeLancar: false, podeVerFinanceiro: false, onAjustar: vi.fn() };
    const { rerender } = render(<CondominioDetalhe {...props} podeVerRebanho={false} />);
    expect(screen.queryByRole("button", { name: "Ficha do animal" })).toBeNull();
    rerender(<CondominioDetalhe {...props} podeVerRebanho />);
    expect(screen.getByRole("button", { name: "Ficha do animal" })).toBeTruthy();
  });

  it("diz que a compra foi estornada em vez de 'Quitado' e chama a composição de última", () => {
    render(<CondominioDetalhe condominio={estornado} verValores podeLancar podeVerRebanho podeVerFinanceiro={false} onAjustar={vi.fn()} />);
    expect(screen.queryByText("Quitado")).toBeNull();
    expect(screen.getByText("Compra estornada no Financeiro. Não há parcelas a pagar.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Última composição/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ajustar percentuais" })).toBeNull();
  });
});
