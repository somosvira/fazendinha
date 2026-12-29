import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { carregarFontesCustoTx } from "../custos/custos.js";
import { consultarCustosLeiteTx, consultarCustosLeiteConsolidadoTx } from "./custos.js";
import { consultarPopulacaoPeriodoLeiteTx } from "./populacao-periodo.js";
import { linhasProducaoGeralTx } from "./producao-geral-consulta.js";
import { csvSnapshotLeite } from "./relatoriosleite.calc.js";
import { consultaCustosLeiteSchema } from "./custos.schemas.js";

vi.mock("../../../db.js", () => ({
  prisma: {
    diaProducaoLeite: { findMany: vi.fn() },
    configuracaoOrdenha: { findMany: vi.fn() },
    medicaoLeite: { count: vi.fn() },
    animal: { findMany: vi.fn(async () => []) }, lactacaoAnimal: { findMany: vi.fn(async () => []) },
    baixaAnimal: { findMany: vi.fn(async () => []) },
    finalidadeAnimal: { findMany: vi.fn(async () => [{ id: "finalidade", animalId, aptidao: "LEITE", desde: new Date("2020-01-01"), ate: null }]) },
  },
}));
vi.mock("./populacao-periodo.js", () => ({ consultarPopulacaoPeriodoLeiteTx: vi.fn(async (_tx, _id, inicio: string, fim: string) => {
  const dias = []; for (let t=Date.parse(inicio);t<=Date.parse(fim);t+=86400000) dias.push({data:new Date(t).toISOString().slice(0,10),estado:"ELEGIVEIS",elegiveis:[],pendentes:[],potenciais:[]}); return dias;
}) }));
vi.mock("./producao-geral-consulta.js", () => ({ linhasProducaoGeralTx: vi.fn(async () => []) }));
vi.mock("../custos/custos.js", () => ({ carregarFontesCustoTx: vi.fn() }));
const animalId = "00000000-0000-4000-8000-000000000001";
const periodo = { inicio: "2026-10-01", fim: "2026-10-01" };
function dia(data = periodo.inicio) {
  return {
    id: "dia",
    propriedadeId: 3,
    dataOperacional: new Date(data),
    configuracaoId: "config",
    versao: 1,
    criadoEm: new Date(),
    criadoPorId: null,
    atualizadoEm: new Date(),
    configuracao: {
      id: "config",
      propriedadeId: 3,
      vigenteDesde: new Date("2026-10-01"),
      ordenhas: [
        { posicaoId: "manha", nome: "Manhã", ordem: 1, horario: null },
      ],
    },
    sessoes: [{ id: "sessao", posicaoId: "manha", ordem: 1, versao: 1 }],
    participantes: [
      {
        id: "participante", finalidadeId: "finalidade", finalidadeSnapshot: { finalidadeId: "finalidade", aptidao: "LEITE", regra: "FINALIDADE_LEITE_V1", dataOperacional: data, desde: "2020-01-01", ate: null },
        animalId,
        brinco: "123",
        nome: "Aurora",
        lactacaoId: "lactacao",
        localizacaoId: "local",
        pendencias: [],
        excluidoEm: null,
        motivoExclusao: null,
        medicoes: [
          {
            id: "medicao",
            sessaoId: "sessao",
            estado: "MEDIDO",
            litros: new Prisma.Decimal(600),
            motivo: null,
            versao: 1,
          },
        ],
      },
    ],
  };
}

describe("consulta do custo por litro", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.medicaoLeite.count).mockResolvedValue(1);
    vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValue([dia()]);
    vi.mocked(carregarFontesCustoTx).mockResolvedValue([
      {
        id: "nutricao",
        tipo: "NUTRICAO",
        animalId,
        propriedadeId: 3,
        data: periodo.inicio,
        descricao: "Alimentação",
        estadoFato: "CONFIRMADO",
        participacaoId: null,
        origemMaterial: "ESTOQUE",
        movimentoEstoqueId: "movimento",
        operacaoServicoId: null,
        valorMaterial: new Prisma.Decimal(900),
        valorServico: null,
        classificacao: null,
        componenteId: "alimento",
        periodoConsumo: periodo,
      },
    ]);
  });
  it("usa população das folhas autorizadas e os componentes originais em uma carga", async () => {
    const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
    expect(carregarFontesCustoTx).toHaveBeenCalledWith(prisma, 3, {
      animalIds: [animalId], periodoFatos: periodo, incluirDiariasDoGrupo: true, fechamentosSobrepostos: true,
    });
    expect(r.consolidado.custoPorLitro).toBe("1.50");
    expect(r.coberturaPeriodo.completa).toBe(true);
    expect(prisma.diaProducaoLeite.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ propriedadeId: 3 }),
      }),
    );
  });
  it("conta e carrega só a vaca pedida, mesmo se todo o sítio ultrapassar o limite de 50 mil medições", async () => {
    vi.mocked(prisma.medicaoLeite.count).mockImplementationOnce((async (q: Prisma.MedicaoLeiteCountArgs) =>
      q.where?.participante ? 1 : 50001) as never);
    const r = await consultarCustosLeiteTx(prisma, 3, { ...periodo, animalId }, true);
    expect(r.consolidado.custoPorLitro).toBe("1.50");
    expect(prisma.medicaoLeite.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ participante: expect.objectContaining({ animalId }), sessao: { dia: expect.objectContaining({ propriedadeId: 3 }) } }),
    }));
    expect(prisma.diaProducaoLeite.findMany).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({ participantes: expect.objectContaining({ where: expect.objectContaining({ animalId }) }) }),
    }));
  });
  it("consulta a vaca no consolidado sem exigir participação em todos os sítios", async () => {
    const tx = { ...prisma, propriedade: { findMany: async () => [{ id: 3, nome: "Leite" }, { id: 4, nome: "Recria" }] } };
    vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValueOnce([dia()]).mockResolvedValueOnce([]);
    const r = await consultarCustosLeiteConsolidadoTx(tx as unknown as Prisma.TransactionClient, { ...periodo, animalId }, true);
    expect(r.consolidado.custoPorLitro).toBe("1.50");
    expect(r.porSitio.map(s => s.propriedadeId)).toEqual([3]);
    expect(carregarFontesCustoTx).toHaveBeenCalledTimes(1);
    vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValue([]);
    await expect(consultarCustosLeiteConsolidadoTx(tx as unknown as Prisma.TransactionClient, { ...periodo, animalId }, true))
      .rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
  });
  it("mantém a produção de cada vaca no recorte da natureza escolhida, sem ratear valor", async () => {
    const r = await consultarCustosLeiteTx(prisma, 3, { ...periodo, natureza: "COLOSTRO" }, true);
    expect(r.consolidado.producao.litros).toBeNull();
    expect(r.animais[0]).toMatchObject({ producao: { litros: null, medidas: 0 }, custoPorLitro: null });
    expect(r.animais[0].motivos).toContain("NATUREZA_SEM_VINCULO");
  });
  it("não divide o custo do período apenas pelos dias que têm folha", async () => {
    const r = await consultarCustosLeiteTx(
      prisma,
      3,
      { inicio: "2026-10-01", fim: "2026-10-02" },
      true,
    );
    expect(r.coberturaPeriodo.diasSemFolha).toEqual(["2026-10-02"]);
    expect(r.ritmo).toEqual([
      {
        data: "2026-10-01",
        litros: 600,
        estado: "COMPLETA",
        esperadas: 1,
        resolvidas: 1,
        pendentes: 0,
      },
      {
        data: "2026-10-02",
        litros: null,
        estado: "SEM_FOLHA",
        esperadas: null,
        resolvidas: null,
        pendentes: null,
      },
    ]);
    expect(r.consolidado.custoPorLitro).toBeNull();
    expect(r.animais[0].custoPorLitro).toBeNull();
    expect(r.consolidado.motivos).toContain("DIAS_SEM_FOLHA");
  });
  it.each([
    ["06:00", false], ["14:00", true], ["17:00", true], [null, false],
  ] as const)("confere a cobertura e o custo no dia sem folha da secagem às 14h com turno %s", async (horario, completa) => {
    const fim = "2026-10-02", desde = new Date("2020-01-01");
    const real = await vi.importActual<typeof import("./populacao-periodo.js")>("./populacao-periodo.js");
    vi.mocked(consultarPopulacaoPeriodoLeiteTx).mockImplementationOnce(real.consultarPopulacaoPeriodoLeiteTx);
    vi.mocked(prisma.animal.findMany).mockResolvedValueOnce([{
      id: animalId, sexo: "F", dataNascimento: desde, dataEntrada: desde, baixas: [],
      destinos: [{ id: "finalidade", aptidao: "LEITE", desde, ate: null }],
      localizacoes: [{ id: "local", propriedadeId: 3, desde, ate: null }],
    }] as never);
    vi.mocked(prisma.lactacaoAnimal.findMany).mockResolvedValueOnce([{
      id: "lactacao", animalId, inicio: desde, encerradaEm: new Date(fim), encerramentoHorario: "14:00",
    }] as never);
    vi.mocked(prisma.configuracaoOrdenha.findMany).mockResolvedValueOnce([{
      vigenteDesde: desde, ordenhas: [{ posicaoId: "manha", horario }],
    }] as never);
    const r = await consultarCustosLeiteTx(prisma, 3, { ...periodo, fim }, true);
    expect(r.ritmo[1]).toMatchObject({ estado: completa ? "SEM_ANIMAIS_ELEGIVEIS" : "SEM_FOLHA", litros: null });
    expect(r.coberturaPeriodo).toMatchObject({ completa, diasSemFolha: completa ? [] : [fim] });
    expect(r.consolidado.producao.litros).toBe(600);
    expect(r.consolidado.custoPorLitro).toBe(completa ? "1.50" : null);
    expect(r.animais[0].custoPorLitro).toBe(completa ? "1.50" : null);
    if (!completa) expect(r.consolidado.motivos).toContain("DIAS_SEM_FOLHA");
    const csv = csvSnapshotLeite({
      cobertura: { producao: r.coberturaPeriodo }, dados: { producao: { ritmo: r.ritmo } }, valores: { custos: r },
    });
    expect(csv).toContain(completa ? '"Dias sem folha";""' : '"Dias sem folha";"2026-10-02"');
    expect(csv).toContain(completa ? '"1.50";"APURADO"' : '"";"NAO_APURADO"');
    expect(csv).toContain(completa ? '"2026-10-02";"";"SEM_ANIMAIS_ELEGIVEIS"' : '"2026-10-02";"";"SEM_FOLHA"');
  });
  it("mascara todos os componentes e o indicador sem visibilidade financeira", async () => {
    const r = await consultarCustosLeiteTx(prisma, 3, periodo, false);
    expect(r.consolidado.situacao).toBe("OCULTO");
    expect(r.consolidado.custos.totalConhecido).toBeNull();
    expect(r.consolidado.custoPorLitro).toBeNull();
    expect(
      r.animais[0].custos.componentes.every(
        (c) => c.valor === null && c.origemId === null,
      ),
    ).toBe(true);
  });
  it("recusa animal de fora das folhas do sítio e não carrega seus custos", async () => {
    await expect(
      consultarCustosLeiteTx(
        prisma,
        3,
        { ...periodo, animalId: "00000000-0000-4000-8000-000000000002" },
        true,
      ),
    ).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(carregarFontesCustoTx).not.toHaveBeenCalled();
  });
  it("não consulta custos de outro animal quando não há produção conhecida", async () => {
    vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValue([]);
    const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
    expect(carregarFontesCustoTx).not.toHaveBeenCalled();
    expect(r.animais).toEqual([]);
    expect(r.consolidado.custoPorLitro).toBeNull();
  });
  it("limita o recorte e rejeita datas inválidas", () => {
    expect(
      consultaCustosLeiteSchema.safeParse({
        inicio: "2026-02-30",
        fim: "2026-10-01",
      }).success,
    ).toBe(false);
    expect(
      consultaCustosLeiteSchema.safeParse({
        inicio: "2025-01-01",
        fim: "2026-10-01",
      }).success,
    ).toBe(false);
  });
  it("recusa volume excessivo antes de carregar folhas e custos", async () => {
    vi.mocked(prisma.medicaoLeite.count).mockResolvedValue(50_001);
    await expect(
      consultarCustosLeiteTx(prisma, 3, periodo, true),
    ).rejects.toMatchObject({ code: "VALIDACAO" });
    expect(prisma.diaProducaoLeite.findMany).not.toHaveBeenCalled();
    expect(carregarFontesCustoTx).not.toHaveBeenCalled();
  });
});

function prepararTanque(pendencia?: "pendentes" | "potenciais", outraParcela?: { litros: number; animaisOrigem: string[] }, diaSemFolha?: string) {
  prepararCustoNatureza();
  const folha = dia();
  vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValue([{ ...folha, configuracao: { ...folha.configuracao, fonteProducao: "GERAL" } }] as never);
  vi.mocked(consultarPopulacaoPeriodoLeiteTx).mockResolvedValueOnce([{ data: periodo.inicio, estado: "ELEGIVEIS", elegiveis: [animalId], pendentes: [], potenciais: [], ...(pendencia ? { [pendencia]: ["animal-incerto"] } : {}) },
    ...(diaSemFolha ? [{ data: diaSemFolha, estado: "ELEGIVEIS" as const, elegiveis: [animalId], pendentes: [], potenciais: [] }] : []),
  ]);
  const tanque: Awaited<ReturnType<typeof linhasProducaoGeralTx>>[number] = {
    animaisOrigem: [animalId], fonte: "GERAL", tanqueId: "tanque", medicaoGeralId: "medicao-geral",
    recipiente: null, sessaoId: "sessao", data: periodo.inicio, animalId: null, brinco: "Tanque", nome: "Tanque",
    finalidade: null, posicaoId: "manha", ordenha: "Manhã", natureza: "COMERCIAL", estado: "MEDIDO", litros: 1000, confirmada: false,
  };
  vi.mocked(linhasProducaoGeralTx).mockResolvedValueOnce(outraParcela ? [tanque, {
    ...tanque, ...outraParcela, medicaoGeralId: "medicao-separada", natureza: "NAO_COMERCIAL", tanqueId: null, recipiente: "Balde separado",
  }] : [tanque]);
}

it.each([false, true])("custo geral com a posição filtrada ainda configurada na segunda folha: %s", async (mantida) => {
  prepararCustoNatureza();
  const fim = "2026-10-02", posicaoId = "00000000-0000-4000-8000-000000000011";
  const segunda = mantida ? posicaoId : "00000000-0000-4000-8000-000000000012";
  const folhas = [periodo.inicio, fim].map((data, i) => {
    const f = dia(data);
    const ordenha = { ...f.configuracao.ordenhas[0], posicaoId: i ? segunda : posicaoId };
    return { ...f, id: data, participantes: [], configuracao: { ...f.configuracao, fonteProducao: "GERAL", ordenhas: [ordenha] },
      sessoes: [{ ...f.sessoes[0], ...ordenha, id: data }] };
  });
  vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValueOnce(folhas as never);
  vi.mocked(consultarPopulacaoPeriodoLeiteTx).mockResolvedValueOnce([
    { data: periodo.inicio, estado: "ELEGIVEIS", elegiveis: [animalId], pendentes: [], potenciais: [] },
    { data: fim, estado: mantida ? "ELEGIVEIS" : "SEM_ANIMAIS_ELEGIVEIS", elegiveis: mantida ? [animalId] : [], pendentes: [], potenciais: [] },
  ]);
  const tanque: Awaited<ReturnType<typeof linhasProducaoGeralTx>>[number] = {
    animaisOrigem: [animalId], fonte: "GERAL", tanqueId: "tanque", medicaoGeralId: "medicao", recipiente: null,
    sessaoId: periodo.inicio, data: periodo.inicio, animalId: null, brinco: "Tanque", nome: "Tanque",
    finalidade: null, posicaoId, ordenha: "Manhã", natureza: "COMERCIAL", estado: "MEDIDO", litros: 20, confirmada: false,
  };
  vi.mocked(linhasProducaoGeralTx).mockResolvedValueOnce([tanque, {
    ...tanque, data: fim, sessaoId: fim, posicaoId: segunda, medicaoGeralId: null, animaisOrigem: [], estado: "PENDENTE", litros: null,
  }]);
  const r = await consultarCustosLeiteTx(prisma, 3, { ...periodo, fim, posicaoId }, true);
  expect(r.ritmo[1]).toMatchObject({ estado: mantida ? "PARCIAL" : "SEM_ANIMAIS_ELEGIVEIS", litros: null, pendentes: mantida ? 1 : 0 });
  expect(r.coberturaPeriodo.completa).toBe(!mantida);
  expect(r.consolidado.producao.litros).toBe(20);
  expect(r.consolidado.custoPorLitro).toBeNull();
  expect(r.consolidado.motivos).toContain("ORDENHA_SEM_RATEIO");
  if (!mantida) expect(r.consolidado.motivos).not.toContain("POPULACAO_GERAL_NAO_CONCILIADA");
});

it("em produção geral, usa só os litros do tanque conciliado e mantém o controle individual sem custo por litro", async () => {
  prepararTanque();
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.consolidado).toMatchObject({
    custos: { totalConhecido: "900.00", cobertura: "COMPLETO" }, producao: { litros: 1000 },
    situacao: "APURADO", custoPorLitro: "0.90", motivos: [],
  });
  expect(r.animais[0]).toMatchObject({
    animalId, producao: { litros: 600 }, custoPorLitro: null, situacao: "NAO_APURADO",
    motivos: ["PRODUCAO_INDIVIDUAL_PERIODICA"],
  });
  const individual = await consultarCustosLeiteTx(prisma, 3, { ...periodo, animalId }, true);
  expect(individual.consolidado).toMatchObject({
    custos: { totalConhecido: "900.00", cobertura: "COMPLETO" }, producao: { litros: 600 },
    situacao: "NAO_APURADO", custoPorLitro: null, motivos: ["PRODUCAO_INDIVIDUAL_PERIODICA"],
  });
});

it("não exige células individuais quando a rotina do dia é geral e o tanque tem origem conciliada", async () => {
  prepararTanque();
  const folha = dia();
  vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValueOnce([{
    ...folha, participantes: [], configuracao: { ...folha.configuracao, fonteProducao: "GERAL" },
  }] as never);
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.coberturaPeriodo.completa).toBe(true);
  expect(r.consolidado).toMatchObject({
    producao: { litros: 1000, esperadas: 1, pendentes: 0 }, custoPorLitro: "0.90", motivos: [],
  });
});

it("uma parcela identificada não comprova a origem de outro recipiente da mesma ordenha", async () => {
  prepararTanque(undefined, { litros: 200, animaisOrigem: [] });
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.consolidado).toMatchObject({
    custos: { totalConhecido: "900.00" }, producao: { litros: 1200, medidas: 2, completa: true },
    situacao: "NAO_APURADO", custoPorLitro: null, motivos: ["POPULACAO_GERAL_NAO_CONCILIADA"],
  });
  expect(r.porNatureza.find(n => n.natureza === "NAO_COMERCIAL")?.producao.litros).toBe(200);
});

it("soma os dois recipientes identificados da mesma matriz sem repetir o custo", async () => {
  prepararTanque(undefined, { litros: 200, animaisOrigem: [animalId] });
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.consolidado).toMatchObject({
    custos: { totalConhecido: "900.00" }, producao: { litros: 1200 },
    situacao: "APURADO", custoPorLitro: "0.75", motivos: [],
  });
});

it("a medição de zero sem origem não acrescenta litros à população já comprovada", async () => {
  prepararTanque(undefined, { litros: 0, animaisOrigem: [] });
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.consolidado).toMatchObject({ producao: { litros: 1000, medidas: 2 }, custoPorLitro: "0.90", motivos: [] });
});

it.each(["pendentes", "potenciais"] as const)("não apura custo/L geral se há animais %s apesar de tanque completo", async (pendencia) => {
  prepararTanque(pendencia);
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.consolidado.producao.litros).toBe(1000);
  expect(r.consolidado.custoPorLitro).toBeNull();
  expect(r.consolidado.motivos).toContain("POPULACAO_GERAL_NAO_CONCILIADA");
});


it("não rateia custos reais pelas naturezas e o filtro mantém valores sem vínculo a apurar", async () => {
  prepararCustoNatureza();
  const r = await consultarCustosLeiteTx(prisma, 3, { ...periodo, natureza: "A_CLASSIFICAR" }, true);
  expect(r.porNatureza).toHaveLength(1);
  expect(r.porNatureza[0]).toMatchObject({ natureza: "A_CLASSIFICAR", producao: { litros: 600 }, custoTotal: null, custoPorLitro: null, motivos: ["NATUREZA_SEM_VINCULO"] });
  expect(r.consolidado.custoPorLitro).toBeNull();
  expect(r.consolidado.custos.totalConhecido).toBeNull();
  expect(r.consolidado.motivos).toContain("NATUREZA_SEM_VINCULO");
  expect(r.porClassificacao).toEqual([]);
});

it("preserva no consolidado o custo real e a classificação sem percentuais por volume", async () => {
  prepararCustoNatureza();
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, true);
  expect(r.consolidado.custos.totalConhecido).toBe("900.00");
  expect(r.porNatureza.every(n => n.custoTotal === null && n.custoPorLitro === null)).toBe(true);
  expect(r.porClassificacao).toMatchObject([{ finalidade: null, custos: { totalConhecido: "900.00" } }]);
});

function prepararCustoNatureza() {
  vi.mocked(prisma.medicaoLeite.count).mockResolvedValue(1);
  vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValue([dia()]);
  vi.mocked(linhasProducaoGeralTx).mockResolvedValue([]);
  vi.mocked(carregarFontesCustoTx).mockResolvedValue([{ id: "nutricao", tipo: "NUTRICAO", animalId, propriedadeId: 3, data: periodo.inicio, descricao: "Alimentação", estadoFato: "CONFIRMADO", participacaoId: null, origemMaterial: "ESTOQUE", movimentoEstoqueId: "movimento", operacaoServicoId: null, valorMaterial: new Prisma.Decimal(900), valorServico: null, classificacao: null, componenteId: "alimento", periodoConsumo: periodo }]);
}

it("reproduz o volume e a cobertura operacionais sem consultar fontes de dinheiro", async () => {
  prepararTanque();
  vi.mocked(carregarFontesCustoTx).mockClear();
  const r = await consultarCustosLeiteTx(prisma, 3, periodo, false, "SOMENTE_PRODUCAO");
  expect(r.consolidado.producao).toMatchObject({ litros: 1000, completa: true });
  expect(r.animais[0].producao.litros).toBe(600);
  expect(r.coberturaPeriodo.completa).toBe(true);
  expect(carregarFontesCustoTx).not.toHaveBeenCalled();
  expect(linhasProducaoGeralTx).toHaveBeenLastCalledWith(prisma, expect.anything(), true);
});

it("preserva os motivos e os totais da produção geral no resumo, inclusive dias ausentes", async () => {
  const intervalo = { ...periodo, fim: "2026-10-02" };
  prepararTanque(undefined, undefined, intervalo.fim);
  const completo = await consultarCustosLeiteTx(prisma, 3, intervalo, true);
  prepararTanque(undefined, undefined, intervalo.fim);
  const resumo = await consultarCustosLeiteTx(prisma, 3, { ...intervalo, formato: "resumo" }, true);
  expect(resumo.consolidado.motivos).toContain("DIAS_SEM_FOLHA");
  expect(resumo.consolidado.motivos).toEqual(completo.consolidado.motivos);
  expect(resumo.consolidado.custos.totalConhecido).toEqual(completo.consolidado.custos.totalConhecido);
  expect(resumo.consolidado.custoPorLitro).toBeNull();
  expect(carregarFontesCustoTx).toHaveBeenLastCalledWith(prisma, 3, expect.objectContaining({ omitirVinculosProtocolo: true }));
});

it("conserva os dias sem animais e com finalidade pendente mesmo ao filtrar a natureza", async () => {
  vi.mocked(prisma.diaProducaoLeite.findMany).mockResolvedValue([]);
  vi.mocked(consultarPopulacaoPeriodoLeiteTx).mockResolvedValueOnce([
    { data: periodo.inicio, estado: "SEM_ANIMAIS_ELEGIVEIS", elegiveis: [], pendentes: [], potenciais: [] },
    { data: "2026-10-02", estado: "FINALIDADE_PENDENTE", elegiveis: [], pendentes: [animalId], potenciais: [] },
  ]);
  const r = await consultarCustosLeiteTx(prisma, 3, { ...periodo, fim: "2026-10-02", natureza: "COLOSTRO" }, true);
  expect(r.ritmo.map(d => d.estado)).toEqual(["SEM_ANIMAIS_ELEGIVEIS", "FINALIDADE_PENDENTE"]);
  expect(r.consolidado.custoPorLitro).toBeNull();
});
