import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FonteCusto } from "../custos/custos.calc.js";
import { consultarCustosLeiteTx } from "./custos.js";
const fontes = vi.hoisted(() => vi.fn());
vi.mock("../../../env.js", async (original) => ({
  env: { ...(await original<typeof import("../../../env.js")>()).env, NUTRICAO_MENSAL_ENABLED: true },
}));
vi.mock("./nutricao.js", () => ({ consultarFornecimentosNutricionaisTx: async () => new Map() }));
vi.mock("../../../db.js", () => ({ prisma: {} }));
vi.mock("../custos/custos.js", () => ({ carregarFontesCustoTx: fontes }));
const data = "2026-10-01", periodo = { inicio: data, fim: data }, d = (s: string) => new Date(s);
const animal = (id: string) => ({ id, sexo: "F", brinco: id, nome: null, dataEntrada: d("2026-01-01"), dataNascimento: d("2025-01-01"), baixas: [],
  destinos: [{ id: `f-${id}`, animalId: id, aptidao: "LEITE", desde: d("2026-01-01"), ate: null }],
  localizacoes: [{ id: `loc-${id}`, propriedadeId: 3, desde: d("2026-01-01"), ate: null }] });
const vaca = animal("vaca"), bezerra = animal("bezerra");
const participante = (id: string, litros: number) => ({ id: `p-${id}`, animalId: id, brinco: id, nome: null, lactacaoId: id === "vaca" ? "l" : null, localizacaoId: `loc-${id}`, pendencias: id === "vaca" ? [] : ["LACTACAO_NAO_INFORMADA"], excluidoEm: null, motivoExclusao: null,
  finalidadeId: `f-${id}`, finalidadeSnapshot: { finalidadeId: `f-${id}`, aptidao: "LEITE", regra: "FINALIDADE_LEITE_V1", dataOperacional: data, desde: "2026-01-01", ate: null },
  medicoes: [{ id: `m-${id}`, sessaoId: "s", estado: "MEDIDO", litros: new Prisma.Decimal(litros), motivo: null, versao: 1 }] });
const fonte = (id: string, valor: number): FonteCusto => ({ id: `custo-${id}`, tipo: "NUTRICAO", animalId: id, propriedadeId: 3, data, descricao: "Alimentação", estadoFato: "CONFIRMADO", participacaoId: null, origemMaterial: "ESTOQUE", movimentoEstoqueId: `mov-${id}`, operacaoServicoId: null, valorMaterial: new Prisma.Decimal(valor), valorServico: null, classificacao: null, componenteId: `alimento-${id}`, periodoConsumo: periodo });
function banco(incluirBezerra = false) {
  const dia = { id: "dia", propriedadeId: 3, dataOperacional: d(data), configuracaoId: "c", versao: 1,
    configuracao: { id: "c", propriedadeId: 3, vigenteDesde: d(data), ordenhas: [{ posicaoId: "manha", nome: "Manhã", ordem: 1, horario: null }] },
    sessoes: [{ id: "s", posicaoId: "manha", ordem: 1, versao: 1 }], participantes: [participante("vaca", 10), ...(incluirBezerra ? [participante("bezerra", 2)] : [])] };
  const db = { medicaoLeite: { count: async () => 1 }, diaProducaoLeite: { findMany: async () => [dia] },
    animal: { findMany: async () => [vaca, bezerra] }, lactacaoAnimal: { findMany: async () => [{ id: "l", animalId: "vaca", inicio: d("2026-01-01"), encerradaEm: null }] },
    finalidadeAnimal: { findMany: async () => [...vaca.destinos, ...bezerra.destinos] }, baixaAnimal: { findMany: async () => [] } };
  return { db, tx: db as unknown as Prisma.TransactionClient };
}
beforeEach(() => {
  fontes.mockReset();
  fontes.mockImplementation(async (_tx: unknown, _sitio: number, filtro: { animalIds: string[] }) => [fonte("vaca", 20), fonte("bezerra", 200)].filter(f => filtro.animalIds.includes(f.animalId)));
});
describe("população efetiva de custo usa a mesma folha e a lactação histórica", () => {
  it("bezerra Leite sem lactação nem inclusão explícita não contamina o custo da vaca", async () => {
    const { tx } = banco();
    const r = await consultarCustosLeiteTx(tx, 3, periodo, true);
    expect(r.animais.map(a => a.animalId)).toEqual(["vaca"]);
    expect(r.coberturaPeriodo.completa).toBe(true);
    expect(r.consolidado).toMatchObject({ custos: { totalConhecido: "20.00" }, custoPorLitro: "2.00", motivos: [] });
    expect(fontes).toHaveBeenCalledWith(tx, 3, { animalIds: ["vaca"], periodoFatos: periodo, fechamentosSobrepostos: true, incluirDiariasDoGrupo: true });
  });
  it("preserva a inclusão explícita sem lactação como produtor conciliado", async () => {
    const r = await consultarCustosLeiteTx(banco(true).tx, 3, periodo, true);
    expect(r.animais.map(a => a.animalId)).toEqual(["vaca", "bezerra"]);
    expect(r.consolidado).toMatchObject({ custos: { totalConhecido: "220.00" }, producao: { litros: 12 }, custoPorLitro: "18.33" });
  });
});


it("inclui o consumo diário efetivado sem transferir à vaca a parcela do restante do lote", async () => {
  const servico = await vi.importActual<typeof import("../custos/custos.js")>("../custos/custos.js");
  fontes.mockImplementationOnce(servico.carregarFontesCustoTx);
  const vazio = () => ({ findMany: vi.fn().mockResolvedValue([]) });
  const db = {
    ...banco().db, tentativaReprodutiva: vazio(), aplicacaoProduto: vazio(), exameAnimal: vazio(),
    participacaoProtocolo: vazio(), manejoAnimal: vazio(), fechamentoConsumo: vazio(),
    consumoDiario: { findMany: vi.fn().mockResolvedValue([{
      data: d(data), situacao: "EFETIVADO",
      participantes: [vaca, bezerra].map(a => ({ animalId: a.id, id: "p-" + a.id, classificacaoCusto: null })),
      itens: [{ id: "i", produtoId: "racao", nome: "Ração", unidade: "kg", confirmada: "8", custoLiquido: "40.00", movimentos: [] }],
    }]) },
  };
  const r = await consultarCustosLeiteTx(db as unknown as Prisma.TransactionClient, 3, periodo, true);
  expect(r.consolidado).toMatchObject({ custos: { totalConhecido: "20.00" }, custoPorLitro: "2.00", motivos: [] });
  expect(r.animais).toMatchObject([{ animalId: "vaca", custoPorLitro: "2.00" }]);
  const ate = d("2026-10-02");
  expect(db.consumoDiario.findMany.mock.calls[0][0].where).toMatchObject({
    mes: { propriedadeId: 3 }, situacao: "EFETIVADO", data: { gte: d(data), lt: ate },
    participantes: { some: { animalId: { in: ["vaca"] } } },
  });
  expect(db.tentativaReprodutiva.findMany.mock.calls[0][0].where).toMatchObject({ propriedadeId: 3, data: { gte: d(data), lt: ate } });
  // Um fechamento que cruza outubro não pode sumir apenas por terminar em novembro.
  expect(db.fechamentoConsumo.findMany.mock.calls[0][0].where).toMatchObject({
    propriedadeId: 3, status: "CONFIRMADO", inicio: { lt: ate }, fim: { gte: d(data) },
  });
});

describe("cobertura diária da folha individual", () => {
  const fim = "2026-10-02";
  function doisDias(inicioLactacao: string, transferencia = false) {
    const { db } = banco();
    const segunda = animal("segunda");
    if (transferencia) segunda.localizacoes[0].desde = d(fim);
    const dias = { ...db,
      animal: { findMany: async () => [vaca, segunda] },
      finalidadeAnimal: { findMany: async () => [...vaca.destinos, ...segunda.destinos] },
      lactacaoAnimal: { findMany: async () => [
        { id: "l", animalId: "vaca", inicio: d("2026-01-01"), encerradaEm: null },
        { id: "outra", animalId: "segunda", inicio: d(inicioLactacao), encerradaEm: null },
      ] },
      diaProducaoLeite: { findMany: async () => {
        const [inicial] = await db.diaProducaoLeite.findMany();
        const configuracao = { ...inicial.configuracao, fonteProducao: "INDIVIDUAL" };
        const final = [participante("vaca", 10), participante("segunda", 10)].map(p => ({
          ...p, lactacaoId: p.animalId === "vaca" ? "l" : "outra", pendencias: [],
          finalidadeSnapshot: { ...p.finalidadeSnapshot, dataOperacional: fim },
        }));
        return [{ ...inicial, configuracao }, { ...inicial, id: "outro-dia", dataOperacional: d(fim), configuracao, participantes: final }];
      } },
    };
    fontes.mockResolvedValueOnce([fonte("vaca", 20), { ...fonte("segunda", 10), data: fim, periodoConsumo: { inicio: fim, fim } }]);
    return consultarCustosLeiteTx(dias as unknown as Prisma.TransactionClient, 3, { inicio: data, fim }, true);
  }
  it("não divide o custo por somente três medições quando faltou uma lactante no primeiro dia", async () => {
    const r = await doisDias(data);
    expect(r.consolidado.custoPorLitro).toBeNull();
    expect(r.consolidado.motivos).toContain("PRODUCAO_PARCIAL");
    expect(r.consolidado.custos.totalConhecido).toBe("30.00");
    expect(r.consolidado.producao).toMatchObject({ litros: 30, medidas: 3, esperadas: 4, pendentes: 1, completa: false });
    expect(r.coberturaPeriodo.diasParciais).toEqual([data]);
    expect(r.ritmo[0]).toMatchObject({ estado: "PARCIAL", esperadas: 2, pendentes: 1, litros: 10 });
    expect(r.animais.find(a => a.animalId === "segunda")?.producao).toMatchObject({ litros: 10, esperadas: 2, pendentes: 1 });
  });
  it.each([
    ["início da lactação", fim, false],
    ["entrada no sítio", data, true],
  ] as const)("não cria pendências antes de %s", async (_caso, inicio, transferencia) => {
    const r = await doisDias(inicio, transferencia);
    expect(r.consolidado.custoPorLitro).toBe("1.00");
    expect(r.consolidado.producao).toMatchObject({ litros: 30, esperadas: 3, pendentes: 0, completa: true });
    expect(r.coberturaPeriodo.completa).toBe(true);
  });
});
