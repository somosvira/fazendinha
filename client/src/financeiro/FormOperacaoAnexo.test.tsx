import { alterarControle } from "../lib/controles.fixture";
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { limparRascunhoAtivo, prepararPublicacaoRascunho, useRascunhoAtivo } from "./rascunhoAtivo";
import { FormOperacao } from "./FormOperacao";
import type { ConfiguracoesFinanceiras, DocumentoFinanceiro, Operacao } from "./novo-api";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { uid } from "../lib/uid.fixture";

const { anexarDocumentoOperacao, anexarDocumentoRascunho, confirmarRascunhoOperacao, criarOperacao, obterConfiguracaoGastos, salvarRascunhoOperacao } = vi.hoisted(() => ({
  anexarDocumentoOperacao: vi.fn(),
  anexarDocumentoRascunho: vi.fn(),
  confirmarRascunhoOperacao: vi.fn(),
  criarOperacao: vi.fn(),
  obterConfiguracaoGastos: vi.fn(),
  salvarRascunhoOperacao: vi.fn(),
}));

vi.mock("./novo-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./novo-api")>()),
  anexarDocumentoOperacao,
  anexarDocumentoRascunho,
  confirmarRascunhoOperacao,
  criarOperacao,
  obterConfiguracaoGastos,
  salvarRascunhoOperacao,
}));

afterEach(() => { limparRascunhoAtivo(); cleanup(); setPropriedadeAtiva(null); vi.clearAllMocks(); });

const config: ConfiguracoesFinanceiras = { contas: [], parceiros: [], categorias: [], centrosCusto: [], produtos: [] };
const documento = { id: 7, nome: "nota.pdf", tipo: "NOTA_FISCAL", numero: null } as unknown as DocumentoFinanceiro;
const fornecedor = { id: uid(2), nome: "Cooperativa", documento: null, tipo: "FORNECEDOR" as const, telefone: null, email: null, ativo: true, referencias: 0 };
const produto = { id: uid(3), nome: "Ração", unidade: "KG" as const };
const configConsolidado: ConfiguracoesFinanceiras = { ...config, propriedadeIdDestino: 2, modosPorPropriedade: { 2: "CONTAS", 8: "GASTOS" }, parceiros: [fornecedor], produtos: [produto] };
const compra: Operacao = {
  id: uid(5), numero: 5, tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", data: "2026-09-01", descricao: "Compra de ração", propriedadeId: 8, parceiro: fornecedor, valorTotal: "12",
  itens: [{ id: uid(4), ordem: 1, produtoId: produto.id, descricao: produto.nome, quantidade: "1", unidade: "kg", valorUnitario: "12", valorTotal: "12", estocavel: true }],
  documentos: [], transacoes: [], compromissos: [], movimentosEstoque: [],
};

async function anexar(arquivo: File) {
  await alterarControle(screen.getByLabelText("Anexar documentos"), { target: { files: [arquivo] } });
}

describe("FormOperacao — anexo de documento", () => {
  it("mostra o documento em andamento enquanto o upload não termina e troca pelo salvo ao concluir", async () => {
    salvarRascunhoOperacao.mockResolvedValue({ id: 1, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-21T12:00:00Z" });
    let concluir!: (doc: DocumentoFinanceiro) => void;
    anexarDocumentoRascunho.mockReturnValue(new Promise<DocumentoFinanceiro>((resolve) => { concluir = resolve; }));
    render(<FormOperacao config={config} onSalvo={vi.fn()} />);

    await anexar(new File(["conteudo"], "nota.pdf", { type: "application/pdf" }));

    const pendente = await screen.findByRole("status", { name: "Anexando documento nota.pdf" });
    expect(pendente.getAttribute("aria-busy")).toBe("true");
    expect((screen.getByLabelText("Anexar documentos") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Anexando documento…" }) as HTMLButtonElement).disabled).toBe(true);

    concluir(documento);

    await waitFor(() => expect(screen.queryByRole("status", { name: "Anexando documento nota.pdf" })).toBeNull());
    expect(screen.getByText("Salvo no rascunho")).toBeTruthy();
    expect((screen.getByLabelText("Anexar documentos") as HTMLInputElement).disabled).toBe(false);
  });

  it("exibe a causa de cada recusa no campo e envia o documento válido da seleção", async () => {
    salvarRascunhoOperacao.mockResolvedValue({ id: 1, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-21T12:00:00Z" });
    anexarDocumentoRascunho.mockResolvedValue(documento);
    render(<FormOperacao config={config} onSalvo={vi.fn()} />);

    const campo = screen.getByLabelText("Anexar documentos");
    const valido = new File(["conteúdo"], "nota.pdf", { type: "application/pdf" });
    const formatoInvalido = new File(["conteúdo"], "nota.txt", { type: "text/plain" });
    const tamanhoInvalido = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "grande.pdf");
    await alterarControle(campo, { target: { files: [valido, formatoInvalido, tamanhoInvalido] } });

    const aviso = document.getElementById(campo.getAttribute("aria-describedby") ?? "");
    expect(aviso?.textContent).toContain("nota.txt: formato incompatível");
    expect(aviso?.textContent).toContain("grande.pdf: arquivo acima de 10 MB.");
    expect(await screen.findByText("Salvo no rascunho")).toBeTruthy();
    expect(anexarDocumentoRascunho).toHaveBeenCalledTimes(1);
    expect(anexarDocumentoRascunho.mock.calls[0][0].arquivo).toBe(valido);
  });

  it("remove o estado de carregamento e exibe o erro quando o upload falha", async () => {
    salvarRascunhoOperacao.mockResolvedValue({ id: 1, dados: {}, versao: 1, documentos: [], updatedAt: "2026-09-21T12:00:00Z" });
    anexarDocumentoRascunho.mockRejectedValue(new Error("Falha no armazenamento"));
    render(<FormOperacao config={config} onSalvo={vi.fn()} />);

    await anexar(new File(["conteudo"], "nota.pdf", { type: "application/pdf" }));

    await waitFor(() => expect(screen.queryByRole("status", { name: "Anexando documento nota.pdf" })).toBeNull());
    expect(await screen.findByText("Falha no armazenamento")).toBeTruthy();
    expect(screen.getByText("Nenhum documento anexado.")).toBeTruthy();
  });
});


it("mostra o anexo ao retomar enquanto o envio original ainda estava pendente", async () => {
  let finalizar!: (documento: DocumentoFinanceiro) => void;
  anexarDocumentoRascunho.mockImplementation(() => new Promise(r => { finalizar = r; }));
  salvarRascunhoOperacao.mockImplementation(async (dados) => prepararPublicacaoRascunho("escrita")({ id: "rascunho", dados, versao: 1, updatedAt: "2026-10-11", documentos: [] }));
  function TelaRascunho() {
    const { rascunho } = useRascunhoAtivo();
    return <FormOperacao config={config} rascunho={rascunho} onSalvo={() => undefined} />;
  }
  const tela = render(<TelaRascunho />);
  await anexar(new File(["nota"], "nota.pdf", { type: "application/pdf" }));
  await waitFor(() => expect(anexarDocumentoRascunho).toHaveBeenCalled());
  tela.unmount();
  render(<TelaRascunho />);
  finalizar(documento);
  expect(await screen.findByText("nota.pdf")).toBeTruthy();
  expect(screen.getByLabelText("Número do documento nota.pdf")).toBeTruthy();
});

it("usa o único sítio ativo do Consolidado no catálogo, rascunho, nota e confirmação da compra", async () => {
  setPropriedadeAtiva(null);
  obterConfiguracaoGastos.mockResolvedValue({ modo: "GASTOS", bancos: ["Sicredi"], versao: "v1" });
  const cfg = { ...configConsolidado, propriedadeIdDestino: 8, modosPorPropriedade: { 8: "GASTOS" as const } };
  const rascunho = {
    id: uid(90), propriedadeId: 8, versao: 1, updatedAt: "2026-09-01", documentos: [],
    dados: { formulario: {
      tipo: "COMPRA_ESTOQUE", condicao: "A_VISTA", descricao: compra.descricao, parceiroId: fornecedor.id, bancoReferencia: "Sicredi",
      itens: [{ id: 1, produtoId: produto.id, descricao: produto.nome, quantidade: "1", unidade: "kg", modoValor: "UNITARIO", valorUnitario: "12", centroCustoId: "", categoriaId: "" }],
    } },
  };
  salvarRascunhoOperacao.mockResolvedValue({ ...rascunho, versao: 2 });
  anexarDocumentoRascunho.mockResolvedValue(documento);
  confirmarRascunhoOperacao.mockResolvedValue(compra);
  const onSalvo = vi.fn();
  render(<FormOperacao config={cfg} rascunho={rascunho} onSalvo={onSalvo} />);

  await anexar(new File(["nota"], "nota.pdf", { type: "application/pdf" }));
  await screen.findByText("Salvo no rascunho");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(compra));

  expect(obterConfiguracaoGastos).toHaveBeenCalledWith(8, expect.any(AbortSignal));
  expect(salvarRascunhoOperacao).toHaveBeenCalledWith(expect.objectContaining({ formulario: expect.objectContaining({ bancoReferencia: "Sicredi" }) }), expect.any(Number), 8);
  expect(anexarDocumentoRascunho).toHaveBeenCalledWith({ arquivo: expect.any(File), tipo: "NOTA_FISCAL" }, 8);
  expect(confirmarRascunhoOperacao).toHaveBeenCalledWith(2, expect.any(String), undefined, 8);
});

it("confirma a correção do sítio secundário uma vez e reenvia somente o anexo pendente", async () => {
  setPropriedadeAtiva(null);
  obterConfiguracaoGastos.mockResolvedValue({ modo: "GASTOS", bancos: [], versao: "v1" });
  const original = { ...compra, id: uid(1), status: "CANCELADA" };
  const corrigida = { ...compra, corrigeOperacaoId: original.id };
  criarOperacao.mockResolvedValue(corrigida);
  anexarDocumentoOperacao.mockResolvedValueOnce(documento).mockRejectedValueOnce(new Error("Armazenamento indisponível")).mockResolvedValueOnce(documento);
  const onSalvo = vi.fn();
  render(<FormOperacao config={configConsolidado} operacaoBase={original} onSalvo={onSalvo} />);
  const primeira = new File(["nota A"], "nota-a.pdf", { type: "application/pdf" });
  const segunda = new File(["nota B"], "nota-b.pdf", { type: "application/pdf" });
  await alterarControle(screen.getByLabelText("Anexar documentos"), { target: { files: [primeira, segunda] } });

  fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
  expect(await screen.findByRole("heading", { name: "OP-0005 confirmada" })).toBeTruthy();
  expect(screen.queryByText("nota-a.pdf")).toBeNull();
  expect(screen.getByText("nota-b.pdf")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Confirmar operação" })).toBeNull();
  expect(onSalvo).not.toHaveBeenCalled();

  const reenviar = screen.getByRole("button", { name: "Reenviar documentos pendentes" });
  fireEvent.click(reenviar);
  fireEvent.click(reenviar);
  await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(corrigida));
  expect(onSalvo).toHaveBeenCalledTimes(1);
  expect(criarOperacao).toHaveBeenCalledWith(expect.objectContaining({ corrigeOperacaoId: original.id }), 8);
  expect(criarOperacao).toHaveBeenCalledTimes(1);
  expect(anexarDocumentoOperacao.mock.calls.map(([id, anexo, sitio]) => [id, anexo.arquivo.name, sitio])).toEqual([
    [corrigida.id, primeira.name, 8], [corrigida.id, segunda.name, 8], [corrigida.id, segunda.name, 8],
  ]);
});
