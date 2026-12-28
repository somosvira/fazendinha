import { describe, expect, it, vi } from "vitest";
import { encerrarCondominiosDaOperacaoTx, exigirCorrecaoForaDeArremateTx } from "./condominios.js";

function txEstorno(vigenteDesde = "2026-11-28") {
  const tx = {
    condominioAnimal: {
      findMany: vi.fn(async () => [{ id: "cond-1", animalId: "animal-1", propriedadeId: 1, composicoes: [{ id: "comp-1", vigenteDesde: new Date(`${vigenteDesde}T00:00:00Z`) }] }]),
      update: vi.fn(async () => ({})),
    },
    composicaoCondominio: { update: vi.fn(async () => ({})) },
    auditoriaPecuaria: { create: vi.fn(async () => ({})) },
  };
  return tx;
}

describe("encerrarCondominiosDaOperacaoTx", () => {
  it("encerra o condomínio da compra estornada e fecha a composição vigente, sem apagar nada", async () => {
    const tx = txEstorno();
    const n = await encerrarCondominiosDaOperacaoTx(tx as never, "op-1", "2026-12-01", 7);
    expect(n).toBe(1);
    expect(tx.condominioAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { encerradoEm: null, itensOperacao: { some: { operacaoId: "op-1" } } } }));
    expect(tx.composicaoCondominio.update).toHaveBeenCalledWith({ where: { id: "comp-1" }, data: { vigenteAte: new Date("2026-12-01T00:00:00Z") } });
    expect(tx.condominioAnimal.update).toHaveBeenCalledWith({ where: { id: "cond-1" }, data: { encerradoEm: new Date("2026-12-01T00:00:00Z") } });
    expect(tx.auditoriaPecuaria.create).toHaveBeenCalledOnce();
  });

  it("nunca encerra antes do início da composição vigente", async () => {
    const tx = txEstorno("2026-12-10");
    await encerrarCondominiosDaOperacaoTx(tx as never, "op-1", "2026-12-01", 7);
    expect(tx.composicaoCondominio.update).toHaveBeenCalledWith({ where: { id: "comp-1" }, data: { vigenteAte: new Date("2026-12-10T00:00:00Z") } });
  });
});

describe("exigirCorrecaoForaDeArremateTx", () => {
  it("recusa corrigir pelo Financeiro uma compra registrada em Leilões", async () => {
    const tx = { arremateLeilao: { findUnique: vi.fn(async () => ({ id: "arr-1" })) } };
    await expect(exigirCorrecaoForaDeArremateTx(tx as never, "op-1")).rejects.toMatchObject({
      code: "CONFLITO", message: "Este arremate foi registrado em Leilões. Estorne a compra e registre o arremate de novo.",
    });
  });

  it("deixa passar compra comum", async () => {
    const tx = { arremateLeilao: { findUnique: vi.fn(async () => null) } };
    await expect(exigirCorrecaoForaDeArremateTx(tx as never, "op-1")).resolves.toBeUndefined();
  });
});

// ---------- leitura e ajuste ----------
import { Prisma } from "@prisma/client";
import { montarCondominioDTO, validarAjusteComposicao, type CondominioCompleto } from "./condominios.js";

const D = (v: string) => new Prisma.Decimal(v);
const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const registro = (extra: Partial<CondominioCompleto> = {}): CondominioCompleto => ({
  id: "cond-1", propriedadeId: 1, animalId: null, genitorExternoId: "gen-1", custodianteId: "p-joao", arremateId: "arr-1", encerradoEm: null,
  criadoEm: dia("2026-11-28"), criadoPorId: 7,
  animal: null,
  genitorExterno: { id: "gen-1", nome: "Imperatriz TE da Serra", sexo: "F", codigo: "IMS 2290" },
  custodiante: { id: "p-joao", nome: "João Batista Ferreira" },
  propriedade: { id: 1, nome: "Sítio Boa Vista" },
  arremate: {
    id: "arr-1", leilao: "Leilão Nelore Seleção", data: dia("2026-05-12"), lote: "31", numeroNota: null,
    lanceParcela: D("14000.00"), parcelas: 30, comissaoPct: D("0.00"), notaCheia: D("420000.00"),
    leiloeira: { id: "p-leil", nome: "Três Rios Leilões" }, vendedor: null,
    operacao: {
      id: "op-1", numero: 98, status: "CONFIRMADA", valorTotal: D("210000.00"), _count: { itens: 0 },
      compromissos: [
        { id: "c1", valorOriginal: D("7000.00"), status: "LIQUIDADO", dataVencimento: dia("2026-06-12"), numeroParcela: 1, liquidacoes: [] },
        { id: "c2", valorOriginal: D("7000.00"), status: "PARCIAL", dataVencimento: dia("2026-07-12"), numeroParcela: 2, liquidacoes: [{ valor: D("2000.00") }] },
        { id: "c3", valorOriginal: D("7000.00"), status: "PENDENTE", dataVencimento: dia("2026-08-12"), numeroParcela: 3, liquidacoes: [] },
      ],
    },
  },
  composicoes: [
    { id: "k2", vigenteDesde: dia("2026-06-20"), vigenteAte: null, origem: "AJUSTE", motivo: "Acerto entre sócios", criadoEm: dia("2026-06-20"), criadoPorId: 7,
      cotas: [{ id: "q1", propria: true, parceiroId: null, percentual: D("50.0000000000"), ordem: 1, parceiro: null }, { id: "q2", propria: false, parceiroId: "p-tres", percentual: D("50.0000000000"), ordem: 2, parceiro: { id: "p-tres", nome: "Haras Três Rios" } }] },
    { id: "k1", vigenteDesde: dia("2026-05-12"), vigenteAte: dia("2026-06-20"), origem: "COMPRA_LEILAO", motivo: null, criadoEm: dia("2026-05-12"), criadoPorId: 7,
      cotas: [{ id: "q3", propria: true, parceiroId: null, percentual: D("50.0000000000"), ordem: 1, parceiro: null }, { id: "q4", propria: false, parceiroId: "p-joao", percentual: D("50.0000000000"), ordem: 2, parceiro: { id: "p-joao", nome: "João Batista Ferreira" } }] },
  ],
  ...extra,
} as CondominioCompleto);

describe("montarCondominioDTO", () => {
  it("com valores: investido, a pagar (pendente + saldo do parcial), parcelas e nota cheia", () => {
    const dto = montarCondominioDTO(registro(), true);
    expect(dto).toMatchObject({
      animal: { nome: "Imperatriz TE da Serra", registro: "IMS 2290", animalId: null },
      onde: { tipo: "FORA", nome: "João Batista Ferreira" },
      nossaParte: "50", desde: "2026-05-12", vigenteDesde: "2026-06-20", encerradoEm: null,
      socios: [{ nome: "Nós", percentual: "50", propria: true }, { nome: "Haras Três Rios", percentual: "50", propria: false }],
      investido: "210000.00", aPagar: "12000.00", pagas: 1, totalParcelas: 3,
    });
    expect(dto.origem).toMatchObject({ leilao: "Leilão Nelore Seleção", lote: "31", notaCheia: "420000.00", operacao: { id: "op-1", numero: 98 } });
    expect(dto.historico.map((h) => h.origem)).toEqual(["AJUSTE", "COMPRA_LEILAO"]);
    expect((dto as { proximasParcelas: { descricao: string }[] }).proximasParcelas.map((p) => p.descricao)).toEqual(["Parcela 2 de 30", "Parcela 3 de 30"]);
  });

  it("com comissão, a primeira parcela é a comissão e as do lance são numeradas sem ela; registro do animal do sítio vem da observação", () => {
    const base = registro();
    const comComissao = registro({
      animalId: "an-1", genitorExternoId: null, genitorExterno: null,
      animal: { id: "an-1", nome: "Aurora", brinco: "VC1", sexo: "F", observacao: "Registro informado no arremate: VCED 1287" },
      arremate: { ...base.arremate!, comissaoPct: D("5.00"), operacao: { ...base.arremate!.operacao, _count: { itens: 1 }, compromissos: base.arremate!.operacao.compromissos.map((c) => ({ ...c, status: "PENDENTE", liquidacoes: [] })) } },
    } as Partial<CondominioCompleto>);
    const dto = montarCondominioDTO(comComissao, true) as { animal: { registro: string | null }; proximasParcelas: { descricao: string }[] };
    expect(dto.animal.registro).toBe("VCED 1287");
    expect(dto.proximasParcelas.map((p) => p.descricao)).toEqual(["Comissão do leiloeiro", "Parcela 1 de 30", "Parcela 2 de 30"]);
  });

  it("não chama o primeiro lance de comissão quando a cota de comissão arredondou a zero", () => {
    const base = registro();
    const arremate = base.arremate!;
    arremate.comissaoPct = D("1");
    arremate.lanceParcela = D("1");
    arremate.notaCheia = D("1.01");
    arremate.parcelas = 1;
    arremate.operacao.compromissos = [{
      ...arremate.operacao.compromissos[0], status: "PENDENTE", valorOriginal: D("0.25"),
    }];
    expect(montarCondominioDTO(base, true)).toMatchObject({
      proximasParcelas: [{ descricao: "Parcela 1 de 1", valor: "0.25" }],
    });
  });

  it("sem verValores oculta a comissão e os valores em R$, preservando a participação dos sócios", () => {
    const dto = montarCondominioDTO(registro(), false) as Record<string, unknown>;
    for (const chave of ["investido", "aPagar", "proximasParcelas"]) expect(dto).not.toHaveProperty(chave);
    expect(dto.origem).not.toHaveProperty("notaCheia");
    expect(dto.origem).not.toHaveProperty("lanceParcela");
    expect(dto.origem).not.toHaveProperty("comissaoPct");
    expect(montarCondominioDTO(registro(), true).origem).toHaveProperty("comissaoPct", "0");
    expect(dto).toMatchObject({ nossaParte: "50", pagas: 1, totalParcelas: 3 });
  });
});

describe("validarAjusteComposicao", () => {
  const vigente = [{ propria: true, parceiroId: null, percentual: D("25") }, { propria: false, parceiroId: "a", percentual: D("50") }, { propria: false, parceiroId: "b", percentual: D("25") }];
  it("recusa mudar a nossa parte", () => {
    expect(() => validarAjusteComposicao(vigente, [{ propria: true, percentual: "30" }, { parceiroId: "a", percentual: "45" }, { parceiroId: "b", percentual: "25" }]))
      .toThrow("A nossa parte não muda neste ajuste. Use a venda ou a compra de cota.");
  });
  it("recusa ajuste sem mudança", () => {
    expect(() => validarAjusteComposicao(vigente, [{ propria: true, percentual: "25" }, { parceiroId: "a", percentual: "50" }, { parceiroId: "b", percentual: "25,0" }]))
      .toThrow("Nada mudou nos percentuais");
  });
  it("aceita troca entre os outros sócios", () => {
    expect(() => validarAjusteComposicao(vigente, [{ propria: true, percentual: "25" }, { parceiroId: "a", percentual: "40" }, { parceiroId: "b", percentual: "25" }, { parceiroId: "c", percentual: "10" }])).not.toThrow();
  });
});
