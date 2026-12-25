// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../lib/controles.fixture";
import type { PropostaResumo } from "./api";
import * as api from "./api";
import { ArrematesModulo } from "./LeiloesModulo";
import { EnviarDocumento, NossosDocumentosDialog, ParaConferir } from "./CaixaArremates";

afterEach(cleanup);
const resumo = (extra: Partial<PropostaResumo> = {}): PropostaResumo => ({
  id: "p1", situacao: "PARA_CONFERIR", criadoEm: "2026-12-01T11:14:00Z", motivo: null, arremateId: null,
  leilao: { nome: "Leilão Elite", data: "2026-11-28", lote: "12", leiloeiraNome: "Leilões Vale do Cedro" },
  animal: { nome: "Aurora FIV do Cedro", registro: "VCED 1287" },
  valores: { lanceParcela: 18000, parcelas: 30, comissaoPct: 8 },
  compradores: 3, pendencias: 0, avisos: 0,
  documentos: [{ id: "d1", nome: "nota.pdf", tipo: "NOTA_LEILAO", origem: "UPLOAD" }],
  ...extra,
});

vi.mock("../api/propriedades", () => ({ usePropriedades: () => ({ data: [{ id: 1, nome: "Sede" }] }) }));

describe("Carregamento dos arremates", () => {
  const props = { podeLancar: true, verValores: true, podeVerFinanceiro: false };
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("aguarda a caixa antes de exibir a lista vazia", async () => {
    window.history.replaceState(null, "", "/leiloes/arremates");
    vi.spyOn(api, "listarArremates").mockResolvedValue([]);
    let concluir!: (propostas: PropostaResumo[]) => void;
    vi.spyOn(api, "listarPropostas").mockImplementation(() => new Promise(ok => { concluir = ok; }));
    render(<ArrematesModulo {...props} />);
    expect(await screen.findByRole("status", { name: "Carregando propostas" })).toBeTruthy();
    expect(screen.queryByText(/Nenhum arremate/)).toBeNull();
    await act(async () => { concluir([resumo()]); });
    expect(screen.getByRole("heading", { name: "Para conferir" })).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Carregando propostas" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Registrar arremate" })).toHaveLength(1);
  });

  it("mantém a tabela visível sem abrir outra página de espera enquanto consulta propostas", async () => {
    window.history.replaceState(null, "", "/leiloes/arremates");
    vi.spyOn(api, "listarArremates").mockResolvedValue([{
      id: "a", leilao: "Campo", lote: "12", data: "2026-12-01", leiloeira: "Vale",
      animal: { animalId: null, nome: "Aurora" }, condominioId: null, nossaParte: null,
      operacao: { id: "op", numero: 2, status: "CONFIRMADA" },
    }]);
    let concluir!: (propostas: PropostaResumo[]) => void;
    vi.spyOn(api, "listarPropostas").mockImplementation(() => new Promise(ok => { concluir = ok; }));
    const { container } = render(<ArrematesModulo {...props} />);
    await screen.findByRole("status", { name: "Carregando propostas" });
    const tabela = screen.getByRole("table", { name: "Arremates" });
    expect(container.querySelectorAll(".pagina-financeira")).toHaveLength(1);
    await act(async () => { concluir([]); });
    expect(screen.queryByRole("status", { name: "Carregando propostas" })).toBeNull();
    expect(screen.getByRole("table", { name: "Arremates" })).toBe(tabela);
  });

  it("mantém as propostas ao falhar a lista de registrados e permite repetir", async () => {
    window.history.replaceState(null, "", "/leiloes/arremates");
    vi.spyOn(api, "listarArremates").mockRejectedValueOnce(new Error("Falha")).mockResolvedValueOnce([]);
    vi.spyOn(api, "listarPropostas").mockResolvedValue([resumo()]);
    render(<ArrematesModulo {...props} />);
    expect((await screen.findByRole("alert")).textContent).toContain("carregar os arremates");
    expect(screen.getByRole("heading", { name: "Para conferir" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nenhum arremate registrado.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("carrega a proposta e os cadastros em paralelo", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    window.history.replaceState(null, "", "/leiloes/arremates/conferir/" + id);
    const cadastros = vi.spyOn(api, "opcoesLeiloes").mockImplementation(() => new Promise(() => {}));
    const proposta = vi.spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ error: "Proposta indisponível" }, { status: 404 }));
    render(<ArrematesModulo {...props} />);
    expect(cadastros).toHaveBeenCalledOnce();
    expect(proposta).toHaveBeenCalledWith("/api/leiloes/propostas/" + id, expect.anything());
    expect((await screen.findByRole("alert")).textContent).toBe("Proposta indisponível");
  });

  it("não consulta cadastros pelo link de lançamento sem permissão", () => {
    window.history.replaceState(null, "", "/leiloes/arremates/novo");
    const cadastros = vi.spyOn(api, "opcoesLeiloes");
    render(<ArrematesModulo {...props} podeLancar={false} />);
    expect(screen.getByText(/Seu acesso não permite/)).toBeTruthy();
    expect(cadastros).not.toHaveBeenCalled();
  });
});
const limpo = (t: string | null | undefined) => t?.replace(/ /g, " ");

describe("ParaConferir", () => {
  it("mostra animal, lote, nota cheia e o estado de cada proposta", () => {
    const onAbrir = vi.fn();
    render(<ParaConferir verValores onAbrir={onAbrir} propostas={[
      resumo(),
      resumo({ id: "p2", pendencias: 2, animal: { nome: "Imperatriz", registro: null }, leilao: { nome: "Três Rios", data: "2026-11-26", lote: "31", leiloeiraNome: null } }),
      resumo({ id: "p3", situacao: "ILEGIVEL", motivo: "Leitura automática indisponível: configure a chave da OpenAI.", animal: { nome: null, registro: null }, leilao: { nome: null, data: null, lote: null, leiloeiraNome: null }, valores: null, documentos: [{ id: "d3", nome: "Contrato_lote_07.jpg", tipo: null, origem: "UPLOAD" }] }),
    ]} />);
    expect(screen.getByText("Aurora FIV do Cedro · lote 12")).toBeTruthy();
    expect(limpo(screen.getAllByText(/583\.200,00/)[0].textContent)).toContain("R$ 583.200,00");
    expect(screen.getByText("Pronta para registrar")).toBeTruthy();
    expect(screen.getByText("2 campos para revisar")).toBeTruthy();
    expect(screen.getByText("Documento recebido, não foi possível ler")).toBeTruthy();
    expect(screen.getByText("Registrar à mão")).toBeTruthy();
    expect(screen.getByText("JPG")).toBeTruthy();
    fireEvent.click(screen.getByText("Aurora FIV do Cedro · lote 12"));
    expect(onAbrir).toHaveBeenCalledWith("p1");
  });

  it("sem verValores não mostra a nota cheia", () => {
    render(<ParaConferir verValores={false} onAbrir={vi.fn()} propostas={[resumo({ valores: null })]} />);
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});

describe("EnviarDocumento", () => {
  it("envia o arquivo escolhido e devolve a proposta", async () => {
    const enviar = vi.fn().mockResolvedValue({ propostaId: "p9", situacao: "PARA_CONFERIR", duplicado: false });
    const onEnviado = vi.fn();
    render(<EnviarDocumento enviar={enviar} onEnviado={onEnviado} />);
    const arquivo = new File(["%PDF-1.7"], "nota.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Arquivo do documento"), { target: { files: [arquivo] } });
    await waitFor(() => expect(onEnviado).toHaveBeenCalledWith({ propostaId: "p9", situacao: "PARA_CONFERIR", duplicado: false }));
    expect(enviar).toHaveBeenCalledWith(arquivo);
  });

  it("recusa arquivo acima de 10 MB sem enviar", async () => {
    const enviar = vi.fn();
    render(<EnviarDocumento enviar={enviar} onEnviado={vi.fn()} />);
    const grande = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "grande.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Arquivo do documento"), { target: { files: [grande] } });
    expect(await screen.findByText("O arquivo passa de 10 MB.")).toBeTruthy();
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe("NossosDocumentosDialog", () => {
  it("não deixa substituir a lista salva quando não foi possível carregá-la", async () => {
    const salvar = vi.fn();
    render(<NossosDocumentosDialog ler={vi.fn().mockRejectedValue(new Error("Sem conexão"))} salvar={salvar} onFechar={vi.fn()} />);
    expect(await screen.findByText("Não foi possível carregar a configuração.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar CPF ou CNPJ" }));
    expect(screen.queryByLabelText("CPF ou CNPJ 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(salvar).not.toHaveBeenCalled();
  });

  it("carrega, edita e salva os CPF/CNPJ que identificam nós nos documentos", async () => {
    const ler = vi.fn().mockResolvedValue({ documentosComprador: ["12345678909"] });
    const salvar = vi.fn().mockResolvedValue({ documentosComprador: ["12345678909", "22333444000155"] });
    const onFechar = vi.fn();
    render(<NossosDocumentosDialog ler={ler} salvar={salvar} onFechar={onFechar} />);
    expect(await screen.findByDisplayValue("123.456.789-09")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar CPF ou CNPJ" }));
    fireEvent.change(screen.getByLabelText("CPF ou CNPJ 2"), { target: { value: "22.333.444/0001-55" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(["12345678909", "22333444000155"]));
    expect(onFechar).toHaveBeenCalled();
  });

  it.each(["123", "...", "texto", "123.456.789-09abc"])("entrada inválida %s bloqueia o salvar", async (value) => {
    render(<NossosDocumentosDialog ler={vi.fn().mockResolvedValue({ documentosComprador: [] })} salvar={vi.fn()} onFechar={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText("CPF ou CNPJ 1"), { target: { value } });
    expect((screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Use CPF (11 dígitos) ou CNPJ (14 dígitos).")).toBeTruthy();
  });
});
