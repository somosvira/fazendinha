import { describe, expect, it, vi } from "vitest";
import { consultarOrdenhasPeriodo } from "../pecuaria/leite/consultas-ordenhas.js";
import { criarCatalogo, executar, type Definicao } from "./consulta.js";
import { provedorPecuaria } from "./pecuaria.js";
import type { Contexto } from "./tipos.js";

const db = vi.hoisted(() => ({
  medicaoLeite: { count: vi.fn().mockResolvedValue(101) },
  diaProducaoLeite: { findMany: vi.fn() },
  retiradaOperacaoLeite: { count: vi.fn().mockResolvedValue(101), findMany: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: { $transaction: (fn: (tx: typeof db) => unknown) => fn(db) } }));
vi.mock("../pecuaria/leite/producao-geral-consulta.js", () => ({ linhasProducaoGeralTx: async () => [] }));
vi.mock("../pecuaria/leite/producao.js", () => ({
  folhaLeiteDTO: (dia: { id: string; dataOperacional: Date }) => ({
    dataOperacional: dia.dataOperacional.toISOString().slice(0, 10),
    sessoes: [{ id: dia.id, posicaoId: "manha", nome: "Manhã", ordem: 1 }],
    animais: [{ medicoes: [{ posicaoId: "manha", litros: 10, confirmacaoEstoque: null }] }],
  }),
}));

const periodo = { inicio: "2026-01-01", fim: "2026-12-31" };
const q: Contexto = {
  ...periodo,
  limite: 500,
  propriedadeId: 3,
  usuario: {
    id: 1,
    nome: "Leitura",
    email: "leitura@example.org",
    papel: "gestor",
    dono: false,
    areas: ["pecuaria"],
    abas: ["relatorio"],
    status: "ATIVO",
    flags: [],
  },
};
const provedor = provedorPecuaria(q.usuario);
const dias = Array.from({ length: 101 }, (_, i) => ({
  id: String(i),
  propriedadeId: 3,
  dataOperacional: new Date(Date.UTC(2026, 0, 101 - i)),
  configuracao: { fonteProducao: "INDIVIDUAL" },
}));

describe("Leite na Central de Relatórios", () => {
  it("calcula o gráfico completo e a última página sem repetir a leitura das ordenhas", async () => {
    db.diaProducaoLeite.findMany.mockResolvedValue(dias);
    const def: Definicao = {
      versao: 1,
      nome: "Produção",
      descricao: "",
      ...periodo,
      secoes: [
        {
          fonte: "ordenhas",
          colunas: [
            { fonte: "ordenhas", campo: "data" },
            { fonte: "ordenhas", campo: "total" },
          ],
          filtros: [],
          graficos: [{ tipo: "linha", eixo: 0, valores: [1], intervalo: "ano", calculo: "soma" }],
        },
      ],
    };
    const [t] = await executar(def, criarCatalogo([provedor]), q, [11], 10);
    expect(t).toMatchObject({
      linhas: [["2026-01-01", 10]],
      total: 101,
      graficos: [{ pontos: [{ rotulo: "2026", valores: [1010] }] }],
    });
    expect(db.diaProducaoLeite.findMany).toHaveBeenCalledTimes(1);
  });

  it("explica a falta de medição geral sem substituir o volume pelo controle individual ou por zero", async () => {
    db.diaProducaoLeite.findMany.mockResolvedValueOnce([{ ...dias[0], configuracao: { fonteProducao: "GERAL" } }]);
    const [t] = await executar(
      {
        versao: 1,
        nome: "Produção geral",
        descricao: "",
        ...periodo,
        secoes: [
          {
            fonte: "ordenhas",
            colunas: [
              { fonte: "ordenhas", campo: "data" },
              { fonte: "ordenhas", campo: "total" },
            ],
            filtros: [],
            graficos: [{ tipo: "linha", eixo: 0, valores: [1], intervalo: "dia", calculo: "soma" }],
          },
        ],
      },
      criarCatalogo([provedor]),
      q,
    );
    expect(t.linhas).toEqual([["2026-04-11", null]]);
    expect(t.graficos?.[0].pontos[0].valores).toEqual([null]);
    expect(t.avisos).toContainEqual(expect.stringContaining("Leite por dia medido"));
  });

  it("preserva o limite da consulta operacional de ordenhas e mantém o modo interno fora da entrada", async () => {
    db.diaProducaoLeite.findMany.mockResolvedValue(dias);
    const filtro = { ...periodo, pagina: 2, porPagina: 100 };
    const r = await consultarOrdenhasPeriodo(3, filtro);
    expect(r.total).toBe(101);
    expect(r.itens).toHaveLength(1);
    const adulterado = { ...filtro, modo: "relatorio" };
    await expect(consultarOrdenhasPeriodo(3, adulterado)).rejects.toThrow();
  });

  it("rejeita uma coleta repetida na virada da página mesmo quando o total permanece igual", async () => {
    const coleta = (id: number) => ({
      id: String(id),
      movimento: { data: new Date(periodo.inicio), quantidade: 1, produto: { nome: "Leite" } },
      comercial: { inicio: new Date(periodo.inicio), fim: new Date(periodo.fim), parceiro: { nome: "Laticínio" } },
    });
    db.retiradaOperacaoLeite.findMany
      .mockResolvedValueOnce(Array.from({ length: 100 }, (_, i) => coleta(i)))
      .mockResolvedValueOnce([coleta(99)]);
    await expect(provedor.consultar("coletas", q, ["litros"])).rejects.toMatchObject({ status: 409 });
  });
});
