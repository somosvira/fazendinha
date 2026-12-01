// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alterarControle } from "../lib/controles.fixture"; // ResizeObserver e scrollIntoView para o Radix
import type { OpcoesLeiloes } from "./api";
import { RegistrarArremate, type EstadoInicialArremate } from "./RegistrarArremate";

const opcoes: OpcoesLeiloes = {
  parceiros: [
    { id: "leil", nome: "Leilões Vale do Cedro", papeis: ["FORNECEDOR"] },
    { id: "joao", nome: "João Batista Ferreira", papeis: ["SOCIO_CONDOMINIO"] },
    { id: "serra", nome: "Agropecuária Serra Azul Ltda", papeis: ["SOCIO_CONDOMINIO"] },
  ],
  centrosCusto: [{ id: "cc", nome: "Pecuária" }],
  categorias: [],
};
const inicial: EstadoInicialArremate = {
  leilao: { nome: "Leilão Elite Genética Vale do Cedro", data: "2026-11-28", lote: "12", leiloeiraId: "leil" },
  animal: { nome: "Aurora FIV do Cedro", brinco: "VC1287", sexo: "F", dataNascimento: "2023-03-14", registro: "VCED 1287" },
  lance: { valorParcela: "32000", parcelas: "30", comissaoPct: "5" },
  socios: [{ parceiroId: "joao", percentual: "30" }, { parceiroId: "serra", percentual: "20" }],
  nossaParte: "40",
  centroCustoId: "cc",
};

afterEach(cleanup);
const texto = (id: string) => screen.getByTestId(id).textContent?.replace(/\u00a0/g, " ");
const montar = (registrar = vi.fn()) => render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={inicial} registrar={registrar} onConcluir={vi.fn()} onCancelar={vi.fn()} />);

describe("RegistrarArremate", () => {
  it("soma em 90%: avisa quanto falta e bloqueia o registro", () => {
    montar();
    expect(screen.getByText("Soma 90% · faltam 10%")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Registrar arremate" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("dividir igualmente: cada sócio fica com R$ 336.000,00 e a soma fecha", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Dividir igualmente" }));
    const tabela = screen.getByRole("table", { name: "Sócios do condomínio" });
    expect(within(tabela).getAllByText("R$ 336.000,00")).toHaveLength(3);
    expect(screen.getByText("Soma 100% ✓")).toBeTruthy();
    expect(texto("nossa-parte")).toContain("R$ 336.000,00");
  });

  it("só nós: esconde a tabela de sócios e a nossa parte é a nota inteira", () => {
    montar();
    fireEvent.click(screen.getByRole("radio", { name: /Só nós/ }));
    expect(screen.queryByRole("table", { name: "Sócios do condomínio" })).toBeNull();
    expect(texto("previa-total")).toBe("R$ 1.008.000,00");
  });

  it("envia só a nossa parte calculada no servidor: cotas, lance e destino", async () => {
    const registrar = vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: "c" });
    montar(registrar);
    fireEvent.click(screen.getByRole("button", { name: "Dividir igualmente" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalledOnce());
    const envio = registrar.mock.calls[0][0];
    expect(envio.cotas).toEqual([{ propria: true, percentual: "33.3333333334" }, { parceiroId: "joao", percentual: "33.3333333333" }, { parceiroId: "serra", percentual: "33.3333333333" }]);
    expect(envio.lance).toEqual({ valorParcela: 32000, parcelas: 30, comissaoPct: 5 });
    expect(envio.animal).toMatchObject({ destino: "SITIO", registro: "VCED 1287", dados: { brinco: "VC1287", sexo: "F", aptidao: "REPRODUCAO" } });
    expect(envio.chave).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("3 × 33,3333 digitados fecham 100%: o último sócio absorve o 0,0001%", async () => {
    const registrar = vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: "c" });
    render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={{ ...inicial, nossaParte: "33,3333", socios: [{ parceiroId: "joao", percentual: "33,3333" }, { parceiroId: "serra", percentual: "33,3333" }] }} registrar={registrar} onConcluir={vi.fn()} onCancelar={vi.fn()} />);
    expect(screen.getByText("Soma 100% ✓")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalledOnce());
    expect(registrar.mock.calls[0][0].cotas.at(-1)).toEqual({ parceiroId: "serra", percentual: "33.3334000000" });
  });

  it("voltar para 'Só nós' depois de escolher 'com outro sócio' mostra de novo brinco e nascimento", () => {
    montar();
    fireEvent.click(screen.getByRole("radio", { name: "Com outro sócio ou terceiro" }));
    expect(screen.queryByText(/Brinco/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Só nós/ }));
    expect(screen.getByText(/Brinco/)).toBeTruthy();
    expect(screen.getByText(/1 animal entra no Sítio Boa Vista/)).toBeTruthy();
  });

  it("plano em grupos: o padrão 2+2+2+2+2+20 sai da data do leilão e vai no envio", async () => {
    const registrar = vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: "c" });
    montar(registrar);
    fireEvent.click(screen.getByRole("button", { name: "Dividir igualmente" }));
    fireEvent.click(screen.getByRole("radio", { name: "Plano de leilão em grupos" }));
    fireEvent.click(screen.getByRole("button", { name: /Usar padrão 2\+2\+2\+2\+2/ }));
    expect(screen.getByText("Grupos somam 30 de 30 parcelas ✓")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalledOnce());
    const { grupos, primeiroVencimento } = registrar.mock.calls[0][0].pagamento;
    expect(primeiroVencimento).toBeUndefined();
    expect(grupos).toEqual([
      { quantidade: 2, vencimento: "2026-11-28", mensal: false }, { quantidade: 2, vencimento: "2026-12-28", mensal: false },
      { quantidade: 2, vencimento: "2027-01-27", mensal: false }, { quantidade: 2, vencimento: "2027-02-26", mensal: false },
      { quantidade: 2, vencimento: "2027-03-28", mensal: false }, { quantidade: 20, vencimento: "2027-04-27", mensal: true },
    ]);
  });

  it("grupos que não somam as parcelas bloqueiam o registro", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Dividir igualmente" }));
    fireEvent.click(screen.getByRole("radio", { name: "Plano de leilão em grupos" }));
    fireEvent.click(screen.getByRole("button", { name: /Usar padrão 2\+2\+2\+2\+2/ }));
    fireEvent.change(screen.getByLabelText("Quantidade do grupo 6"), { target: { value: "10" } });
    expect(screen.getByText("Grupos somam 20 de 30 parcelas")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Registrar arremate" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("RegistrarArremate vindo da caixa de arremates", () => {
  const completo: EstadoInicialArremate = { ...inicial, socios: [{ parceiroId: "joao", percentual: "30" }, { parceiroId: "serra", percentual: "30" }] };

  it("mostra de onde veio cada campo", () => {
    render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={completo} origens={{ "leilao.nome": "lido", "animal.registro": "conferir", "animal.nascimento": "faltando" }} registrar={vi.fn()} onConcluir={vi.fn()} onCancelar={vi.fn()} />);
    expect(screen.getByText("lido do documento")).toBeTruthy();
    expect(screen.getByText("conferir")).toBeTruthy();
    expect(screen.getByText("faltando")).toBeTruthy();
  });

  it("com pendência, o registro fica bloqueado e explica o motivo", () => {
    render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={completo} bloqueio="Confira 1 campo marcado antes de registrar." registrar={vi.fn()} onConcluir={vi.fn()} onCancelar={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Registrar arremate" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Confira 1 campo marcado antes de registrar.")).toBeTruthy();
  });

  it("envia a proposta junto para marcá-la como registrada", async () => {
    const registrar = vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: "c" });
    render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={completo} propostaId="prop-1" registrar={registrar} onConcluir={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ propostaId: "prop-1" })));
  });
});

describe("RegistrarArremate: prenhez", () => {
  it("troca o animal pelos campos da prenhez e envia o ativo com a receptora com terceiros", async () => {
    const registrar = vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: null });
    render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={{ ...inicial, socios: undefined, nossaParte: undefined }} registrar={registrar} onConcluir={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Prenhez"));
    expect(screen.queryByLabelText("Brinco")).toBeNull();
    fireEvent.change(screen.getByLabelText("Doadora (mãe genética) *"), { target: { value: "Piorra FIV Sausalito" } });
    fireEvent.change(screen.getByLabelText("Registro da doadora"), { target: { value: "SAUS 410" } });
    fireEvent.change(screen.getByLabelText("Touro *"), { target: { value: "Havenger FIV Brun" } });
    fireEvent.change(screen.getByLabelText("Previsão de parto"), { target: { value: "06/08/2027" } });
    fireEvent.blur(screen.getByLabelText("Previsão de parto"));
    await alterarControle(screen.getByRole("combobox", { name: "Com quem está a receptora" }), { target: { value: "joao" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalled());
    const envio = registrar.mock.calls[0][0];
    expect(envio.animal).toBeUndefined();
    expect(envio.ativo).toEqual({
      tipo: "PRENHEZ", doadora: { novo: { nome: "Piorra FIV Sausalito", registro: "SAUS 410" } }, touro: { novo: { nome: "Havenger FIV Brun", registro: null } },
      previsaoParto: "2027-08-06", sexoPrevisto: null, receptora: { onde: "FORA", custodianteId: "joao" },
    });
  });
});

describe("RegistrarArremate: aspiração e embriões", () => {
  const montarObjeto = () => {
    const registrar = vi.fn().mockResolvedValue({ arremateId: "a", operacaoId: "o", condominioId: null });
    render(<RegistrarArremate opcoes={opcoes} sitioNome="Sítio Boa Vista" inicial={{ ...inicial, socios: undefined, nossaParte: undefined }} registrar={registrar} onConcluir={vi.fn()} onCancelar={vi.fn()} />);
    return registrar;
  };

  it("aspiração com touro em branco vai como livre acasalamento", async () => {
    const registrar = montarObjeto();
    fireEvent.click(screen.getByLabelText("Aspiração"));
    fireEvent.change(screen.getByLabelText("Doadora (mãe genética) *"), { target: { value: "Tiffany FIV" } });
    fireEvent.change(screen.getByLabelText("Laboratório"), { target: { value: "In Vitro Brasil" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalled());
    expect(registrar.mock.calls[0][0].ativo).toEqual({ tipo: "ASPIRACAO", doadora: { novo: { nome: "Tiffany FIV", registro: null } }, touro: null, dataPrevista: null, local: "In Vitro Brasil" });
  });

  it("lote de embriões com quantidade e estado", async () => {
    const registrar = montarObjeto();
    fireEvent.click(screen.getByLabelText("Embriões"));
    fireEvent.change(screen.getByLabelText("Doadora (mãe genética) *"), { target: { value: "Greta FIV" } });
    fireEvent.change(screen.getByLabelText("Touro *"), { target: { value: "Landau" } });
    fireEvent.change(screen.getByLabelText("Quantidade de embriões *"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar arremate" }));
    await waitFor(() => expect(registrar).toHaveBeenCalled());
    expect(registrar.mock.calls[0][0].ativo).toEqual({ tipo: "EMBRIOES", doadora: { novo: { nome: "Greta FIV", registro: null } }, touro: { novo: { nome: "Landau", registro: null } }, quantidade: 20, estado: "VITRIFICADO", local: null });
  });
});
