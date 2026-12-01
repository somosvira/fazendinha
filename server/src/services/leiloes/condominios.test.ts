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
    ativoGenetico: { updateMany: vi.fn(async () => ({ count: 1 })) },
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

  it("cancela a prenhez (ou outro ativo de genética) comprada pela operação estornada", async () => {
    const tx = txEstorno();
    await encerrarCondominiosDaOperacaoTx(tx as never, "op-1", "2026-12-01", 7);
    expect(tx.ativoGenetico.updateMany).toHaveBeenCalledWith({
      where: { situacao: "PENDENTE", itensOperacao: { some: { operacaoId: "op-1" } } },
      data: { situacao: "CANCELADO", encerradoEm: new Date("2026-12-01T00:00:00Z"), motivoEncerramento: "Compra estornada no Financeiro" },
    });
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
  criadoEm: dia("2026-11-28"), criadoPorId: 7, ativoGeneticoId: null, ativoGenetico: null,
  animal: null,
  genitorExterno: { id: "gen-1", nome: "Imperatriz TE da Serra", sexo: "F", codigo: "IMS 2290" },
  custodiante: { id: "p-joao", nome: "João Batista Ferreira" },
  propriedade: { id: 1, nome: "Sítio Boa Vista" },
  arremate: {
    id: "arr-1", leilao: "Leilão Nelore Seleção", data: dia("2026-05-12"), lote: "31", numeroNota: null,
    lanceParcela: D("14000.00"), parcelas: 30, comissaoPct: D("0.00"), notaCheia: D("420000.00"),
    leiloeira: { id: "p-leil", nome: "Três Rios Leilões" }, vendedor: null,
    operacao: {
      id: "op-1", numero: 98, status: "CONFIRMADA", valorTotal: D("210000.00"),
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
      arremate: { ...base.arremate!, comissaoPct: D("5.00"), operacao: { ...base.arremate!.operacao, compromissos: base.arremate!.operacao.compromissos.map((c) => ({ ...c, status: "PENDENTE", liquidacoes: [] })) } },
    } as Partial<CondominioCompleto>);
    const dto = montarCondominioDTO(comComissao, true) as { animal: { registro: string | null }; proximasParcelas: { descricao: string }[] };
    expect(dto.animal.registro).toBe("VCED 1287");
    expect(dto.proximasParcelas.map((p) => p.descricao)).toEqual(["Comissão do leiloeiro", "Parcela 1 de 30", "Parcela 2 de 30"]);
  });

  it("animal: o alvo é o animal", () => {
    expect(montarCondominioDTO(registro(), false).alvo).toEqual({ tipo: "ANIMAL", nome: "Imperatriz TE da Serra" });
  });

  it("prenhez com a receptora com terceiros: alvo é a prenhez, fora do rebanho", () => {
    const dto = montarCondominioDTO(registro({
      genitorExternoId: null, genitorExterno: null, custodianteId: null, custodiante: null, ativoGeneticoId: "at-1",
      ativoGenetico: { id: "at-1", tipo: "PRENHEZ", descricao: "Prenhez Piorra × Havenger", situacao: "PENDENTE", receptora: null, custodiante: { nome: "Fazenda Montana" } },
    } as Partial<CondominioCompleto>), false);
    expect(dto).toMatchObject({ alvo: { tipo: "PRENHEZ", nome: "Prenhez Piorra × Havenger", ativoId: "at-1" }, animal: { nome: "Prenhez Piorra × Havenger", animalId: null }, onde: { tipo: "FORA", nome: "Fazenda Montana" } });
  });

  it("prenhez com a receptora no sítio", () => {
    const dto = montarCondominioDTO(registro({
      genitorExternoId: null, genitorExterno: null, custodianteId: null, custodiante: null, ativoGeneticoId: "at-1",
      ativoGenetico: { id: "at-1", tipo: "PRENHEZ", descricao: "Prenhez A × B", situacao: "PENDENTE", receptora: { brinco: "R-231" }, custodiante: null },
    } as Partial<CondominioCompleto>), false);
    expect(dto.onde).toEqual({ tipo: "SITIO", nome: "Receptora R-231 · Sítio Boa Vista" });
  });

  it("sem verValores não entrega nenhum valor em R$, mas mantém os percentuais", () => {
    const dto = montarCondominioDTO(registro(), false) as Record<string, unknown>;
    for (const chave of ["investido", "aPagar", "proximasParcelas"]) expect(dto).not.toHaveProperty(chave);
    expect(dto.origem).not.toHaveProperty("notaCheia");
    expect(dto.origem).not.toHaveProperty("lanceParcela");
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
