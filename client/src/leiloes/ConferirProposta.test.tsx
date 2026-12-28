// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alterarControle } from "../lib/controles.fixture";
import type { OpcoesLeiloes, PropostaDetalhe } from "./api";
import { ConferirProposta } from "./ConferirProposta";

const opcoes: OpcoesLeiloes = {
  parceiros: [{ id: "leil", nome: "Leilões Vale do Cedro", papeis: ["FORNECEDOR"] }, { id: "joao", nome: "João Batista", papeis: ["SOCIO_CONDOMINIO"] }],
  centrosCusto: [{ id: "cc", nome: "Pecuária" }],
  categorias: [],
};
const proposta = (extra: Partial<PropostaDetalhe> = {}): PropostaDetalhe => ({
  id: "prop-1", propriedadeId: 3, situacao: "PARA_CONFERIR", criadoEm: "2026-12-01T10:00:00Z", motivo: null, arremateId: null,
  campos: {
    tipos: ["NOTA_LEILAO"],
    leilao: { nome: "Leilão Elite", data: "2026-11-28", lote: "12", leiloeiraNome: "Leilões Vale do Cedro", leiloeiraDocumento: null, leiloeiraId: "leil", vendedorNome: null, numeroNota: null },
    animal: { nome: "Aurora", registro: "VCED 1287", sexo: "F", nascimento: "2023-03-14" },
    valores: { lanceParcela: 18000, parcelas: 30, comissaoPct: 8 },
    plano: null,
    compradores: [
      { nome: "Nós", documento: "12345678909", percentual: 50, papel: "NOS" },
      { nome: "João Batista", documento: null, percentual: 25, papel: "SOCIO", parceiroId: "joao" },
      { nome: "Serra Azul Ltda", documento: "22333444000155", percentual: 25, papel: "NOVO" },
    ],
    origens: { "leilao.nome": "lido", "animal.registro": "conferir" },
    avisos: ["Os documentos divergem em lote: 12 × 21"],
    chaveDedupe: "x",
  },
  documentos: [{ id: "doc-1", nome: "nota.pdf", tipo: "NOTA_LEILAO", origem: "UPLOAD", mimeType: "application/pdf", erroLeitura: null, criadoEm: "2026-12-01T10:00:00Z" }],
  ...extra,
});

function montar(p = proposta(), extra: Partial<Parameters<typeof ConferirProposta>[0]> = {}) {
  const api = {
    buscar: vi.fn().mockResolvedValue(p),
    link: vi.fn().mockResolvedValue({ url: "https://r2/nota.pdf", mimeType: "application/pdf", nome: "nota.pdf" }),
    descartar: vi.fn().mockResolvedValue({ ok: true }),
    criarParceiro: vi.fn().mockResolvedValue({ id: "serra", nome: "Serra Azul Ltda", papeis: ["SOCIO_CONDOMINIO"] }),
    registrar: vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: "c" }),
  };
  const onConcluir = vi.fn(); const onDescartado = vi.fn();
  render(<ConferirProposta id="prop-1" opcoes={opcoes} sitioNome={id => id === 3 ? "Sítio Boa Vista" : "Sítio Principal"} verValores podeLancar api={api} onConcluir={onConcluir} onDescartado={onDescartado} onVoltar={vi.fn()} {...extra} />);
  return { api, onConcluir, onDescartado };
}
const registrarBotao = () => screen.getByRole("button", { name: "Registrar arremate" }) as HTMLButtonElement;
afterEach(cleanup);

describe("ConferirProposta", () => {
  it("abre o documento ao lado e o formulário preenchido com os avisos da leitura", async () => {
    const { api } = montar();
    expect(await screen.findByDisplayValue("Leilão Elite")).toBeTruthy();
    expect(screen.getByText("Os documentos divergem em lote: 12 × 21")).toBeTruthy();
    await waitFor(() => expect(api.link).toHaveBeenCalledWith("doc-1"));
    expect((await screen.findByTitle("nota.pdf")).getAttribute("src")).toBe("https://r2/nota.pdf");
  });

  it("mantém o arquivo selecionado se um documento anterior falhar depois", async () => {
    const p = proposta();
    p.documentos.push({ ...p.documentos[0], id: "doc-2", nome: "contrato.pdf", tipo: "CONTRATO" });
    const { api } = montar(p);
    let recusar!: (erro: Error) => void;
    api.link.mockImplementationOnce(() => new Promise((_ok, erro) => { recusar = erro; }))
      .mockResolvedValueOnce({ url: "https://r2/contrato.pdf", mimeType: "application/pdf", nome: "contrato.pdf" });
    fireEvent.click(await screen.findByRole("button", { name: "Contrato" }));
    expect(await screen.findByTitle("contrato.pdf")).toBeTruthy();
    await act(async () => { recusar(new Error("A nota não está disponível")); });
    expect(screen.getByTitle("contrato.pdf")).toBeTruthy();
    expect(screen.queryByText(/Não foi possível abrir o documento/)).toBeNull();
  });

  it("encerra a espera se a proposta não tiver um documento para abrir", async () => {
    const { api } = montar(proposta({ documentos: [] }));
    expect(await screen.findByText("Nenhum documento disponível para esta proposta.")).toBeTruthy();
    expect(api.link).not.toHaveBeenCalled();
    expect(screen.queryByText(/Abrindo o documento/)).toBeNull();
  });

  it("campo para conferir bloqueia o registro até ser marcado como revisado", async () => {
    montar();
    await screen.findByDisplayValue("Leilão Elite");
    expect(registrarBotao().disabled).toBe(true);
    expect(screen.getByText("Revise 1 campo marcado antes de registrar.")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Revisei: Registro (ABCZ)" }));
    expect(screen.queryByText("Revise 1 campo marcado antes de registrar.")).toBeNull();
  });

  it("sócio novo do documento é cadastrado com o CPF/CNPJ lido e entra no condomínio", async () => {
    const { api } = montar();
    await screen.findByDisplayValue("Leilão Elite");
    fireEvent.change(screen.getByRole("textbox", { name: /^Brinco/ }), { target: { value: "VC1" } });
    fireEvent.click(screen.getByRole("button", { name: /Cadastrar Serra Azul Ltda/ }));
    await waitFor(() => expect(api.criarParceiro).toHaveBeenCalledWith({ nome: "Serra Azul Ltda", papel: "SOCIO_CONDOMINIO", documento: "22333444000155" }));
    expect(await screen.findByText("Serra Azul Ltda cadastrado.")).toBeTruthy();
    await waitFor(() => expect((screen.getByLabelText("Sócio 2") as HTMLSelectElement).value).toBe("serra"));
    expect(screen.getByDisplayValue("VC1")).toBeTruthy();
  });

  it("descartar pede o motivo e avisa quem chamou", async () => {
    const { api, onDescartado } = montar();
    await screen.findByDisplayValue("Leilão Elite");
    fireEvent.click(screen.getByRole("button", { name: "Descartar…" }));
    const confirmar = screen.getByRole("button", { name: "Descartar proposta" }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lote de outro comprador" } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(api.descartar).toHaveBeenCalledWith("prop-1", "Lote de outro comprador", 3));
    expect(onDescartado).toHaveBeenCalled();
  });

  it("registra no sítio da proposta, não no escopo da sessão (visão consolidada)", async () => {
    const p = proposta({ campos: { ...proposta().campos, leilao: { ...proposta().campos.leilao, numeroNota: "004812" }, compradores: [], origens: {}, avisos: [] } });
    const { api } = montar(p);
    await screen.findByDisplayValue("Leilão Elite");
    expect(screen.getByText("1 animal entra no Sítio Boa Vista")).toBeTruthy();
    expect(screen.getByDisplayValue("004812")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: /^Brinco/ }), { target: { value: "VC1" } });
    await alterarControle(screen.getByRole("combobox", { name: "Centro de custo" }), { target: { value: "cc" } });
    fireEvent.click(registrarBotao());
    await waitFor(() => expect(api.registrar).toHaveBeenCalledWith(expect.objectContaining({ propostaId: "prop-1", propriedadeId: 3, leilao: expect.objectContaining({ numeroNota: "004812" }) })));
  });

  it("documento ilegível: explica e deixa registrar à mão", async () => {
    montar(proposta({ situacao: "ILEGIVEL", motivo: "Leitura automática indisponível: configure a chave da OpenAI.", campos: { ...proposta().campos, leilao: { nome: null, data: null, lote: null, leiloeiraNome: null, leiloeiraDocumento: null, vendedorNome: null, numeroNota: null }, compradores: [], origens: {}, avisos: [] } }));
    expect(await screen.findByText(/Não foi possível ler este documento/)).toBeTruthy();
    expect(screen.getByText(/Leitura automática indisponível/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Registrar arremate" })).toBeTruthy();
  });

  it("proposta já registrada não reabre o formulário", async () => {
    montar(proposta({ situacao: "REGISTRADA", arremateId: "a" }));
    expect(await screen.findByText("Esta proposta já foi registrada.")).toBeTruthy();
    expect(screen.getByText(/Sítio Boa Vista · Recebido em/)).toBeTruthy();
    expect(screen.queryByText(/Nada foi registrado ainda/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar arremate" })).toBeNull();
  });

  it("sem verValores o documento não é aberto", async () => {
    const { api } = montar(proposta(), { verValores: false });
    await screen.findByDisplayValue("Leilão Elite");
    expect(screen.getByText("Seu acesso não mostra valores, por isso o documento fica oculto.")).toBeTruthy();
    expect(api.link).not.toHaveBeenCalled();
  });
});
