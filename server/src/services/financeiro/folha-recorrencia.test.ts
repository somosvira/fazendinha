import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { avaliarVinculoRecorrente, datasRecorrenciaFolha, diaRecorrenciaFolha } from "./folha-recorrencia.regras.js";
import { processarRecorrenciaFolha } from "./folha-recorrencia.js";

const mock = vi.hoisted(() => ({
  sitios: vi.fn(), configuracao: vi.fn(), atualizar: vi.fn(), folha: vi.fn(), vinculos: vi.fn(),
  periodo: vi.fn(), obrigacoes: vi.fn(), excluirPendencias: vi.fn(), criarPendencias: vi.fn(),
  travar: vi.fn(), registrar: vi.fn(), transacao: vi.fn(), consulta: vi.fn(),
}));
vi.mock("../../db.js", () => ({ prisma: { configuracaoRecorrenciaFolha: { findMany: mock.sitios } } }));
vi.mock("../../lib/transacao-validada.js", async original => ({
  ...await original<typeof import("../../lib/transacao-validada.js")>(),
  transacaoValidada: mock.transacao,
}));
vi.mock("./folha.js", () => ({ registrarItensFolhaTx: mock.registrar }));
vi.mock("./folha.regras.js", async original => ({
  ...await original<typeof import("./folha.regras.js")>(),
  travarFinanceiroFolha: mock.travar,
}));

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const salario = new Prisma.Decimal("2300.15");
const dezembro = dia("2026-12-01");
const janeiro = dia("2027-01-01");
const meioDia = new Date("2026-12-01T12:00:00Z");
const vinculo = {
  id: "vinculo", admissao: dia("2026-01-01"), saida: null, funcionario: { parceiroId: "parceiro" },
  recorrenciasFolha: [{ habilitada: true, valorLiquido: salario, vigencia: dia("2026-11-01") }],
  remuneracoes: [{ inicio: dia("2026-01-01") }],
};

const tx = {
  $queryRaw: mock.consulta,
  configuracaoRecorrenciaFolha: { findUnique: mock.configuracao, update: mock.atualizar },
  folhaSalarial: { findUnique: mock.folha },
  vinculoFuncionario: { findMany: mock.vinculos },
  periodoFinanceiro: { findUnique: mock.periodo },
  compromissoFinanceiro: { findMany: mock.obrigacoes },
  pendenciaRecorrenciaFolha: { deleteMany: mock.excluirPendencias, createMany: mock.criarPendencias },
};

beforeEach(() => {
  vi.resetAllMocks();
  let proximaCompetencia = dezembro;
  mock.sitios.mockResolvedValue([{ propriedadeId: 7 }]);
  mock.configuracao.mockImplementation(() => ({ habilitada: true, proximaCompetencia, diaVencimento: 5 }));
  mock.atualizar.mockImplementation(input => { proximaCompetencia = input.data.proximaCompetencia; });
  mock.consulta.mockResolvedValue([{ id: 7 }]);
  mock.transacao.mockImplementation(fn => fn(tx));
  mock.folha.mockResolvedValue(null);
  mock.vinculos.mockResolvedValue([vinculo]);
  mock.obrigacoes.mockResolvedValue([]);
  mock.periodo.mockResolvedValue(null);
});

describe("vigência e calendário da folha recorrente", () => {
  it("o mês novo começa à meia-noite de Brasília; o vencimento é no mês seguinte, limitado ao último dia", () => {
    expect(diaRecorrenciaFolha(new Date("2026-12-01T02:59:59Z"))).toBe("2026-11-30");
    expect(diaRecorrenciaFolha(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12-01");
    expect(datasRecorrenciaFolha("2026-12", 5).vencimento).toEqual(dia("2027-01-05"));
    expect(datasRecorrenciaFolha("2028-01", 31).vencimento).toEqual(dia("2028-02-29"));
    expect(datasRecorrenciaFolha("2026-01", 31).vencimento).toEqual(dia("2026-02-28"));
  });

  it("requer participação e líquido com vigência por todo o mês e revê alterações posteriores no salário-base", () => {
    expect(avaliarVinculoRecorrente(vinculo, dezembro, janeiro, dezembro)).toEqual({ devido: 2300.15 });
    const [versao] = vinculo.recorrenciasFolha;
    expect(avaliarVinculoRecorrente({ ...vinculo, recorrenciasFolha: [{ ...versao, habilitada: false }] }, dezembro, janeiro, dezembro)).toBeNull();
    expect(avaliarVinculoRecorrente({ ...vinculo, recorrenciasFolha: [{ ...versao, valorLiquido: null }] }, dezembro, janeiro, dezembro))
      .toEqual({ motivo: "VALOR_NAO_CONFIRMADO" });
    expect(avaliarVinculoRecorrente({ ...vinculo, remuneracoes: [{ inicio: dezembro }] }, dezembro, janeiro, dezembro))
      .toEqual({ motivo: "VALOR_NAO_CONFIRMADO" });
    expect(avaliarVinculoRecorrente({ ...vinculo, recorrenciasFolha: [{ ...versao, vigencia: dia("2026-12-10") }] }, dezembro, janeiro, dezembro))
      .toEqual({ motivo: "VIGENCIA_PARCIAL" });
    expect(avaliarVinculoRecorrente({ ...vinculo, saida: dia("2026-12-19") }, dezembro, janeiro, dezembro))
      .toEqual({ motivo: "VIGENCIA_PARCIAL" });
    expect(avaliarVinculoRecorrente({ ...vinculo, saida: dia("2026-12-31") }, dezembro, janeiro, janeiro))
      .toEqual({ motivo: "VINCULO_ENCERRADO" });
  });
});

describe("processador da folha recorrente", () => {
  it("gera a partir do dia 1 de Brasília, preserva o cursor entre rodadas e não exige interface", async () => {
    expect(await processarRecorrenciaFolha(new Date("2026-12-01T02:59:59Z"))).toMatchObject({ competencias: 0 });
    expect(mock.registrar).not.toHaveBeenCalled();
    expect(await processarRecorrenciaFolha(meioDia)).toEqual({ competencias: 1, itens: 1, pendencias: 0, falhas: 0 });
    expect(mock.registrar).toHaveBeenCalledWith(tx, { propriedadeId: 7, usuarioId: null }, {
      chave: expect.any(String), itens: [{ vinculoId: "vinculo", devido: 2300.15, vencimento: "2027-01-05" }],
    }, { competencia: "2026-12" }, "RECORRENCIA");
    expect(await processarRecorrenciaFolha(meioDia)).toMatchObject({ competencias: 0 });
    expect(mock.registrar).toHaveBeenCalledTimes(1);
  });

  it("complementa a folha existente, e uma ausência de valor gera revisão sem obrigação para o vínculo", async () => {
    mock.folha.mockResolvedValue({ id: "folha existente" });
    mock.vinculos.mockResolvedValue([vinculo, { ...vinculo, id: "sem valor",
      recorrenciasFolha: [{ ...vinculo.recorrenciasFolha[0], valorLiquido: null }] }]);
    expect(await processarRecorrenciaFolha(meioDia)).toMatchObject({ competencias: 1, itens: 1, pendencias: 1 });
    expect(mock.registrar).toHaveBeenCalledWith(tx, expect.any(Object), expect.objectContaining({ itens: [expect.objectContaining({ vinculoId: "vinculo" })] }),
      { folhaId: "folha existente" }, "RECORRENCIA");
    expect(mock.criarPendencias).toHaveBeenCalledWith({ data: [
      { vinculoId: "sem valor", competencia: dezembro, vencimento: dia("2027-01-05"), motivo: "VALOR_NAO_CONFIRMADO" },
    ] });
  });

  it("não duplica uma obrigação salarial preexistente e não escreve em competência fechada", async () => {
    mock.obrigacoes.mockImplementationOnce(consulta => consulta.where.operacao.OR.some(
      (categoria: { itens?: { some: { categoriaNome: string } } }) => categoria.itens?.some.categoriaNome === "Salários",
    ) ? [{ parceiroId: "parceiro" }] : []);
    expect(await processarRecorrenciaFolha(meioDia)).toMatchObject({ itens: 0, pendencias: 1 });
    expect(mock.obrigacoes).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ itensFolha: { none: {} } }),
    }));
    expect(mock.criarPendencias).toHaveBeenLastCalledWith({ data: [expect.objectContaining({ motivo: "OBRIGACAO_EXISTENTE" })] });
    mock.periodo.mockResolvedValue({ status: "FECHADO" });
    expect(await processarRecorrenciaFolha(new Date("2027-01-01T12:00:00Z"))).toMatchObject({ itens: 0, pendencias: 1 });
    expect(mock.criarPendencias).toHaveBeenLastCalledWith({ data: [expect.objectContaining({ motivo: "PERIODO_FECHADO" })] });
    expect(mock.registrar).not.toHaveBeenCalled();
  });

  it("não avança o cursor após falha e retoma competências pendentes em uma nova rodada", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mock.registrar.mockRejectedValueOnce(new Error("indisponível"));
      expect(await processarRecorrenciaFolha(meioDia)).toEqual({ competencias: 0, itens: 0, pendencias: 0, falhas: 1 });
      expect(mock.atualizar).not.toHaveBeenCalled();
      expect(await processarRecorrenciaFolha(new Date("2027-02-02T12:00:00Z"))).toEqual({ competencias: 3, itens: 3, pendencias: 0, falhas: 0 });
      expect(mock.atualizar).toHaveBeenLastCalledWith({ where: { propriedadeId: 7 }, data: { proximaCompetencia: dia("2027-03-01") } });
    } finally {
      erro.mockRestore();
    }
  });
});
