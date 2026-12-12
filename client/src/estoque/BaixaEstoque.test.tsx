// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { alterarControle } from "../lib/controles.fixture";
import { uid } from "../lib/uid.fixture";
import { listarPropriedades, type PropriedadeDTO } from "../api/propriedades";
import { BaixaEstoque } from "./BaixaEstoque";
import { ApiError, listarCentrosCusto, listarPartidasProduto, obterProdutoEstoque, registrarBaixaEstoque, type ProdutoEstoqueDTO } from "./api";

vi.mock("../api/propriedades", () => ({ listarPropriedades: vi.fn() }));
vi.mock("../lib/auth", async original => ({ ...(await original<typeof import("../lib/auth")>()), getUsuario: () => ({ id: 4, nome: "Ana Souza" }) }));
vi.mock("./api", async original => ({
  ...(await original<typeof import("./api")>()), obterProdutoEstoque: vi.fn(), listarPartidasProduto: vi.fn(), listarCentrosCusto: vi.fn(), registrarBaixaEstoque: vi.fn(),
}));

const centro = { id: uid(3), nome: "Produção leiteira", ativo: true } as Awaited<ReturnType<typeof listarCentrosCusto>>[number];
const ficha = {
  id: uid(10), nome: "Soro fisiológico", unidade: "ML", saldo: "4000", custoMedio: null, valor: null,
  propriedadeId: null, totalLotes: 0, lotesComSaldo: 0, ativo: true, centroCustoIds: [centro.id],
  conteudoEmbalagem: "1000", embalagem: { conteudo: "1", unidadeConteudo: "L", rotulo: "frasco" },
} satisfies ProdutoEstoqueDTO;
const lote = (id: number, nome: string, saldo = "3000") => ({ id: uid(id), nome, saldo, codigo: nome, validade: "2099-07-01", origemRastreio: "INFORMADO" });
const confirmar = () => screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar baixa" });
const preencher = (rotulo: string, value: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });
const pronto = () => waitFor(() => expect(confirmar().disabled).toBe(false));

beforeEach(() => {
  vi.mocked(listarPropriedades).mockResolvedValue([{ id: 3, nome: "Rio Novo" }, { id: 4, nome: "Serra" }] as PropriedadeDTO[]);
  vi.mocked(obterProdutoEstoque).mockResolvedValue(ficha);
  vi.mocked(listarCentrosCusto).mockResolvedValue([centro]);
  vi.mocked(listarPartidasProduto).mockResolvedValue([]);
  vi.mocked(registrarBaixaEstoque).mockResolvedValue({ id: uid(20), quantidade: "1000", saldoApos: "3000" });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("em estoque único, converte a embalagem e usa o único lote com justificativa e pessoa independente da autoria", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...ficha, rastrearPartidas: true });
  vi.mocked(listarPartidasProduto).mockResolvedValue([lote(7, "Armário A")]);
  const onSalvo = vi.fn();
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} sitioInicial={3} onFechar={vi.fn()} onSalvo={onSalvo} />);
  expect(await screen.findByText("Único lote disponível")).toBeTruthy();
  expect(screen.queryByLabelText("Sítio de origem")).toBeNull();
  expect(screen.getByText("4.000 mL → 3.000 mL")).toBeTruthy();
  expect(screen.getByText("Ana Souza")).toBeTruthy();
  fireEvent.click(confirmar());
  expect(screen.getByRole("alert").textContent).toMatch(/pelo menos 5 caracteres/);
  expect(registrarBaixaEstoque).not.toHaveBeenCalled();
  preencher("Justificativa", "  Uso no bezerreiro  ");
  fireEvent.click(screen.getByRole("switch", { name: /Vincular pessoa/ }));
  preencher("Pessoa vinculada", " Maria Lima ");
  fireEvent.click(confirmar());
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  const enviado = vi.mocked(registrarBaixaEstoque).mock.calls[0][0];
  expect(enviado).toMatchObject({
    modo: "UNICO", tipo: "CONSUMO_INTERNO", quantidade: "1", unidadeInformada: "EMBALAGEM",
    embalagemConferida: { conteudoEstoque: "1000", unidadeEstoque: "ML" }, centroCustoId: centro.id,
    justificativa: "Uso no bezerreiro", pessoaVinculada: "Maria Lima", partidas: [{ partidaId: uid(7), quantidade: "1000" }],
  });
  expect(enviado).not.toHaveProperty("origemId");
  expect(enviado).not.toHaveProperty("registradoPor");
  expect(listarPartidasProduto).toHaveBeenCalledWith(ficha.id, null);
});

it("mostra a unidade fixa no rótulo da quantidade antes de escolher o sítio", async () => {
  const luva = { ...ficha, nome: "Luvas", unidade: "UN" as const, conteudoEmbalagem: null, embalagem: null };
  render(<BaixaEstoque modo="POR_SITIO" produtoInicial={luva} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  expect(screen.getByRole("spinbutton", { name: "Quantidade (un)" })).toBeTruthy();
  expect(screen.queryByLabelText("Unidade")).toBeNull();
  expect(screen.getByRole("status", { name: "Saldo após a baixa" }).textContent).toBe("Selecione o sítio");
  await waitFor(() => expect(listarPropriedades).toHaveBeenCalledOnce());
});

it.each([["ML", "mL", "frasco"], ["G", "g", "sachê"]] as const)(
  "permite baixar 20 na unidade %s de uma embalagem de 100",
  async (unidade, rotuloUnidade, rotulo) => {
    const produto = {
      ...ficha, unidade, saldo: "100", conteudoEmbalagem: "100",
      embalagem: { conteudo: "100", unidadeConteudo: unidade, rotulo },
    };
    vi.mocked(obterProdutoEstoque).mockResolvedValue(produto);
    render(<BaixaEstoque modo="UNICO" produtoInicial={produto} onFechar={vi.fn()} onSalvo={vi.fn()} />);
    await pronto();
    await alterarControle(screen.getByLabelText("Unidade"), { target: { value: "BASE" } });
    preencher("Quantidade", "20");
    expect(screen.getByRole("status", { name: "Saldo da fazenda após a baixa" }).textContent)
      .toBe(`100 ${rotuloUnidade} → 80 ${rotuloUnidade}`);
    preencher("Justificativa", "Uso de parte da embalagem");
    fireEvent.click(confirmar());
    await waitFor(() => expect(registrarBaixaEstoque).toHaveBeenCalledOnce());
    const enviado = vi.mocked(registrarBaixaEstoque).mock.calls[0][0];
    expect(enviado).toMatchObject({ quantidade: "20", unidadeInformada: "BASE" });
    expect(enviado).not.toHaveProperty("embalagemConferida");
    expect(enviado).not.toHaveProperty("origemId");
  },
);

it("repete o primeiro erro no rodapé e atualiza o aviso quando o campo é corrigido", async () => {
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} tipoInicial="PERDA" onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await pronto();
  fireEvent.click(confirmar());

  const rodape = confirmar().closest('[data-slot="dialog-footer"]');
  expect(screen.getAllByRole("alert").map(alerta => alerta.textContent)).toContain("Selecione o motivo da perda.");
  expect(rodape?.textContent).toContain("Selecione o motivo da perda.");
  fireEvent.click(screen.getByLabelText("Motivo da perda"));
  fireEvent.click(await screen.findByRole("option", { name: "Avaria" }));
  expect(rodape?.textContent).not.toContain("Selecione o motivo da perda.");
  expect(rodape?.textContent).toContain("Escreva uma justificativa");
  preencher("Justificativa", "Frasco quebrado no transporte");
  expect(rodape?.textContent).not.toContain("Escreva uma justificativa");
});

it("em perda por sítio, aceita lotes vencidos, distribui quantidade em base e envia o motivo e a origem explícita", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...ficha, rastrearPartidas: true });
  vi.mocked(listarPartidasProduto).mockResolvedValue([lote(7, "Armário A"), { ...lote(8, "Armário B"), validade: "2000-01-01" }]);
  const onSalvo = vi.fn();
  render(<BaixaEstoque modo="POR_SITIO" produtoInicial={ficha} tipoInicial="PERDA" onFechar={vi.fn()} onSalvo={onSalvo} />);
  fireEvent.click(screen.getByLabelText("Sítio de origem"));
  fireEvent.click(await screen.findByRole("option", { name: "Serra" }));
  const primeiroLote = await screen.findByRole("combobox", { name: "Lote do produto" });
  await alterarControle(primeiroLote, { target: { value: uid(7) } });
  fireEvent.click(screen.getByRole("button", { name: "Dividir entre lotes" }));
  await alterarControle(screen.getByLabelText("Lote 2"), { target: { value: uid(8) } });
  preencher("Quantidade do lote 1 (mL)", "600");
  preencher("Quantidade do lote 2 (mL)", "400");
  await alterarControle(screen.getByLabelText("Motivo da perda"), { target: { value: "AVARIA" } });
  expect(screen.queryByLabelText("Centro de custo")).toBeNull();
  preencher("Justificativa", "Frascos quebrados no manuseio");
  fireEvent.click(confirmar());
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(registrarBaixaEstoque).toHaveBeenCalledWith(expect.objectContaining({
    tipo: "PERDA", motivoPerda: "AVARIA", modo: "POR_SITIO", origemId: 4,
    partidas: [{ partidaId: uid(7), quantidade: "600" }, { partidaId: uid(8), quantidade: "400" }],
  }));
  expect(obterProdutoEstoque).toHaveBeenCalledWith(ficha.id, 4);
  expect(vi.mocked(registrarBaixaEstoque).mock.calls[0][0]).not.toHaveProperty("centroCustoId");
}, 12000);

it("recarrega saldo após conflito concorrente e mantém a justificativa e a pessoa", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValueOnce(ficha).mockResolvedValueOnce({ ...ficha, saldo: "500" });
  vi.mocked(registrarBaixaEstoque).mockRejectedValueOnce(new ApiError("A quantidade ultrapassa o saldo disponível", 409, "CONFLITO", "quantidade"));
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await pronto();
  preencher("Justificativa", "Uso no bezerreiro");
  fireEvent.click(screen.getByRole("switch", { name: /Vincular pessoa/ }));
  preencher("Pessoa vinculada", "Maria Lima");
  fireEvent.click(confirmar());
  expect(await screen.findByText(/Confira os dados atualizados/)).toBeTruthy();
  expect(await screen.findByText("Saldo insuficiente")).toBeTruthy();
  expect(screen.getByLabelText<HTMLTextAreaElement>("Justificativa").value).toBe("Uso no bezerreiro");
  expect(screen.getByLabelText<HTMLInputElement>("Pessoa vinculada").value).toBe("Maria Lima");
  fireEvent.click(confirmar());
  expect(registrarBaixaEstoque).toHaveBeenCalledOnce();
});

it("exige nova escolha da unidade depois de uma mudança na embalagem", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValueOnce(ficha).mockResolvedValueOnce({
    ...ficha, conteudoEmbalagem: "500", embalagem: { conteudo: "500", unidadeConteudo: "ML", rotulo: "frasco" },
  });
  vi.mocked(registrarBaixaEstoque).mockRejectedValueOnce(new ApiError("A embalagem do produto mudou", 409, "CONFLITO", "embalagemConferida"));
  const onSalvo = vi.fn();
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} onFechar={vi.fn()} onSalvo={onSalvo} />);
  await pronto();
  preencher("Justificativa", "Uso no bezerreiro");
  fireEvent.click(confirmar());
  expect(await screen.findByText(/A embalagem do produto mudou/)).toBeTruthy();
  await pronto();
  fireEvent.click(confirmar());
  expect(registrarBaixaEstoque).toHaveBeenCalledOnce();
  await alterarControle(screen.getByLabelText("Unidade"), { target: { value: "EMBALAGEM" } });
  expect(screen.getByText("4.000 mL → 3.500 mL")).toBeTruthy();
  fireEvent.click(confirmar());
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  const tentativas = vi.mocked(registrarBaixaEstoque).mock.calls;
  expect(tentativas[1][0]).toMatchObject({ embalagemConferida: { conteudoEstoque: "500" }, justificativa: "Uso no bezerreiro" });
  expect(tentativas[1][0].chave).not.toBe(tentativas[0][0].chave);
});

it("não duplica um envio em curso e reusa a chave depois de falha de conexão", async () => {
  const onSalvo = vi.fn();
  let rejeitar!: (erro: Error) => void;
  vi.mocked(registrarBaixaEstoque).mockImplementationOnce(() => new Promise((_, reject) => { rejeitar = reject; }));
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} onFechar={vi.fn()} onSalvo={onSalvo} />);
  await pronto();
  preencher("Justificativa", "Uso no bezerreiro");
  fireEvent.click(confirmar());
  fireEvent.click(confirmar());
  expect(registrarBaixaEstoque).toHaveBeenCalledOnce();
  await act(async () => rejeitar(new Error("Falha de conexão")));
  expect((await screen.findByRole("alert")).textContent).toBe("Falha de conexão");
  fireEvent.click(confirmar());
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  const tentativas = vi.mocked(registrarBaixaEstoque).mock.calls;
  expect(tentativas[1][0]).toEqual(tentativas[0][0]);
});

it("fecha sem confirmação quando apenas os valores padrão foram carregados", async () => {
  vi.mocked(obterProdutoEstoque).mockResolvedValue({ ...ficha, rastrearPartidas: true });
  vi.mocked(listarPartidasProduto).mockResolvedValue([lote(7, "Armário A")]);
  const onFechar = vi.fn();
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} onFechar={onFechar} onSalvo={vi.fn()} />);
  expect(await screen.findByText("Único lote disponível")).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText("Centro de custo").textContent).toContain("Produção leiteira"));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(onFechar).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog", { name: "Descartar alterações?" })).toBeNull();
});

it("pede confirmação de descarte quando o operador edita o formulário", async () => {
  const onFechar = vi.fn();
  render(<BaixaEstoque modo="UNICO" produtoInicial={ficha} onFechar={onFechar} onSalvo={vi.fn()} />);
  await pronto();
  preencher("Justificativa", "Uso no bezerreiro");
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByRole("dialog", { name: "Descartar alterações?" })).toBeTruthy();
  expect(onFechar).not.toHaveBeenCalled();
});
