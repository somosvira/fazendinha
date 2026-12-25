import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { carregarFontesCustoTx } from "../pecuaria/custos/custos.js";
import { componentesDaFonte, consolidarCustos } from "../pecuaria/custos/custos.calc.js";
import { custos } from "./pecuaria-sanidade.js";
import type { Contexto } from "./tipos.js";

const banco = vi.hoisted(() => ({ $transaction: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: banco }));
vi.mock("../../env.js", async (original) => ({
  env: { ...(await original<typeof import("../../env.js")>()).env, NUTRICAO_MENSAL_ENABLED: true },
}));
vi.mock("../pecuaria/leite/nutricao.js", () => ({
  consultarFornecimentosNutricionaisTx: async () => new Map(),
}));

const inicio = "2026-01-10",
  fim = "2026-01-12";
const datas = ["2026-01-09", inicio, fim, "2026-01-13"];
const periodo = { gte: new Date(inicio), lt: new Date("2026-01-13") };
type Faixa = { gte: Date; lt: Date };
type Onde = { inicio?: Faixa; data?: Faixa; fim?: Faixa; id?: { in: string[] } };

function tabela(campo: "inicio" | "data" | "fim", registro: (data: string) => object) {
  return {
    findMany: vi.fn(async ({ where }: { where: Onde }) => {
      const filtro = where[campo];
      return datas.flatMap((dia) => {
        const instante = new Date(dia + (campo === "inicio" ? "T23:59:59Z" : "T00:00:00Z"));
        if (where.id?.in.length === 0 || (filtro && (instante < filtro.gte || instante >= filtro.lt))) return [];
        return [{ ...registro(dia), [campo]: instante }];
      });
    }),
  };
}

function montarBanco() {
  const fato = (tipo: string) => (dia: string) => ({
    id: tipo + dia,
    animalId: "a",
    status: "VALIDO",
    tarefa: null,
    classificacaoCusto: null,
    vinculosProtocolo: [],
    vinculosTarefa: [],
    protocolo: { nome: "IATF" },
    operacaoServicoId: "s" + tipo + dia,
    valorServicoAtribuido: "1.00",
    valorProdutoAtribuido: "2.00",
  });
  const participantes = (dia: string, tipo: string) => [
    { id: tipo + "a" + dia, animalId: "a", dias: 1, classificacaoCusto: null },
    { id: tipo + "b" + dia, animalId: "b", dias: 2, classificacaoCusto: null },
  ];
  return {
    animal: { findMany: async () => [{ id: "a", brinco: "01" }] },
    tentativaReprodutiva: tabela("data", fato("IA")),
    aplicacaoProduto: tabela("data", fato("AP")),
    exameAnimal: tabela("data", fato("EX")),
    manejoAnimal: tabela("data", fato("MA")),
    participacaoProtocolo: tabela("inicio", fato("PR")),
    fechamentoConsumo: tabela("fim", (dia) => ({
      id: "f" + dia,
      inicio: new Date("2026-01-01"),
      status: "CONFIRMADO",
      animalDias: 3,
      participacoes: participantes(dia, "f"),
      itens: [
        {
          id: "if" + dia,
          produtoId: "p",
          produto: { nome: "Ração" },
          unidade: "kg",
          quantidadeConfirmada: new Prisma.Decimal(3),
          situacaoCusto: "CONHECIDO",
          movimentoEstoque: { valorTotal: "10.01" },
        },
      ],
    })),
    consumoDiario: tabela("data", (dia) => ({
      participantes: participantes(dia, "d"),
      situacao: "EFETIVADO",
      itens: [
        {
          id: "id" + dia,
          produtoId: "p",
          nome: "Ração",
          unidade: "kg",
          confirmada: "1",
          custoLiquido: "7.01",
          movimentos: [],
        },
      ],
    })),
  };
}

describe("Recorte dos custos na central", () => {
  it("equivale ao histórico filtrado depois da leitura, incluindo o último dia e o rateio com animais de fora do recorte", async () => {
    const db = montarBanco(),
      tx = db as unknown as Prisma.TransactionClient;
    const anteriores = await carregarFontesCustoTx(tx, 1, { animalIds: ["a"] });
    expect(db.consumoDiario.findMany).not.toHaveBeenCalled();
    anteriores.push(...(await carregarFontesCustoTx(tx, 1, { ids: { NUTRICAO: ["da" + inicio, "da" + fim] } })));
    const originais = anteriores.filter((f) => f.animalId === "a" && f.data >= inicio && f.data <= fim);
    const atuais = await carregarFontesCustoTx(tx, 1, {
      animalIds: ["a"],
      periodoFatos: { inicio, fim },
      incluirDiariasDoGrupo: true,
    });
    const resumir = (fontes: typeof atuais) => consolidarCustos(fontes.flatMap(componentesDaFonte));
    const resultado = resumir(atuais);
    expect(resultado.totalConhecido).toBe("31.70");
    expect(resultado.componentes).toHaveLength(18);
    expect(resultado.componentes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ data: fim, tipoFonte: "PARTICIPACAO", valor: "1.00" }),
        expect.objectContaining({ data: fim, tipoFonte: "NUTRICAO", valor: "3.34" }),
        expect.objectContaining({ data: fim, tipoFonte: "NUTRICAO", valor: "3.51" }),
      ]),
    );
    expect(resultado).toEqual(resumir(originais));

    banco.$transaction.mockImplementation((ler) => ler(tx));
    const r = await custos({ propriedadeId: 1, inicio, fim } as Contexto, true);
    expect(r.linhas).toHaveLength(18);
    for (const fonte of [
      db.tentativaReprodutiva,
      db.aplicacaoProduto,
      db.exameAnimal,
      db.manejoAnimal,
      db.consumoDiario,
    ])
      expect(fonte.findMany.mock.calls.at(-1)?.[0].where.data).toEqual(periodo);
    expect(db.participacaoProtocolo.findMany.mock.calls.at(-1)?.[0].where.inicio).toEqual(periodo);
    expect(db.fechamentoConsumo.findMany.mock.calls.at(-1)?.[0].where.fim).toEqual(periodo);
  });
});
