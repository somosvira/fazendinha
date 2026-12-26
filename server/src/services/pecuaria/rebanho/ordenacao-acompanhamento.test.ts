import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  animais: vi.fn(), total: vi.fn(), categorias: vi.fn(),
  programacoes: vi.fn(), participantes: vi.fn(),
  contextos: vi.fn(), estados: vi.fn(),
}));
vi.mock("../../../db.js", () => ({ prisma: {
  animal: { findMany: mocks.animais, count: mocks.total },
  categoriaAnimal: { findMany: mocks.categorias },
  programacaoIatf: { findMany: mocks.programacoes },
  participanteIatf: { findMany: mocks.participantes },
} }));
vi.mock("../reproducao/contexto-animal.js", () => ({ obterContextosAnimaisNaDataTx: mocks.contextos }));
vi.mock("../reproducao/registros.js", async original => ({
  ...await original<typeof import("../reproducao/registros.js")>(),
  obterEstadosReprodutivosTx: mocks.estados,
}));

import { listar } from "./animais.js";
import { listarFiltrosSchema } from "./schemas.js";

const dataEntrada = new Date("2023-01-01");
const animal = (id: string, brinco: string, propriedadeId: number, lote: string | null) => ({
  id, brinco, sexo: "F", dataNascimento: dataEntrada, dataEntrada,
  origem: "NASCIDO", nome: null, partosAntesDaEntrada: 0, nascimentoEstimado: false,
  localizacoes: [{
    desde: dataEntrada, ate: null,
    propriedade: { id: propriedadeId, nome: propriedadeId === 2 ? "Sítio B" : "Sítio A" },
    lote: lote ? { id: lote, nome: lote } : null,
  }],
  destinos: [], papeisReprodutivos: [], baixas: [], composicao: [],
  pesagens: [], categoriasManuais: [], partos: [], partosDeclarados: [],
});
const animais = [
  animal("a", "20", 2, "Zulu"),
  animal("b", "10", 1, "Alfa"),
  animal("c", "10", 2, null),
  animal("d", "30", 2, "Alfa"),
];
const tentativa = (data: string) => ({ data: new Date(data) });
const gestacao = (previsao: string, encerrada: string | null = null) => ({
  previsaoParto: new Date(previsao), status: "VALIDO", encerradaEm: encerrada ? new Date(encerrada) : null,
});
const estados = new Map([
  ["a", { ultimaTentativa: tentativa("2026-01-02"), gestacao: null }],
  ["b", { ultimaTentativa: tentativa("2025-12-30"), gestacao: gestacao("2027-02-01") }],
  ["c", { ultimaTentativa: null, gestacao: gestacao("2027-01-29") }],
  ["d", { ultimaTentativa: tentativa("2026-01-02"), gestacao: gestacao("2026-12-01", "2026-11-30") }],
]);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.categorias.mockResolvedValue([]);
  mocks.total.mockResolvedValue(animais.length);
  mocks.animais.mockImplementation(async ({ include, where }) => {
    if (include) {
      const ids = where.AND[1].id.in as string[];
      return animais.filter(a => ids.includes(a.id)); // entrega na ordem original, não na ordenada
    }
    return animais;
  });
  mocks.estados.mockResolvedValue(estados);
  mocks.contextos.mockResolvedValue(new Map([
    ["a", { situacaoReprodutiva: "VAZIA" }],
    ["b", { situacaoReprodutiva: "GESTANTE" }],
    ["c", { situacaoReprodutiva: "AGUARDANDO_DIAGNOSTICO" }],
    ["d", { situacaoReprodutiva: "DESCONHECIDA" }],
  ]));
  mocks.programacoes.mockResolvedValue([{ id: "aberta" }]);
  mocks.participantes.mockResolvedValue([{ animalId: "a" }, { animalId: "d" }]);
});

describe("ordenação global da lista de animais e acompanhamentos", () => {
  it.each([
    ["previsaoParto", ["c", "b", "a", "d"], ["b", "c", "a", "d"]],
    ["ultimaTentativa", ["b", "a", "d", "c"], ["a", "d", "b", "c"]],
    ["situacaoReprodutiva", ["c", "d", "b", "a"], ["a", "b", "d", "c"]],
    ["emProtocolo", ["b", "c", "a", "d"], ["a", "d", "b", "c"]],
    ["lote", ["b", "d", "a", "c"], ["a", "b", "d", "c"]],
    ["propriedade", ["b", "c", "a", "d"], ["c", "a", "d", "b"]],
  ] as const)("%s em ambas as direções, com desempate e nulos ao final", async (ordenar, asc, desc) => {
    for (const direcao of ["asc", "desc"] as const) {
      const esperado = direcao === "asc" ? asc : desc;
      const f = listarFiltrosSchema.parse({ sexo: "F", ordenar, direcao, pageSize: 2 });
      const primeira = await listar(f, null);
      const segunda = await listar({ ...f, page: 2 }, null);
      expect(primeira.itens.map(a => a.id)).toEqual(esperado.slice(0, 2));
      expect(segunda.itens.map(a => a.id)).toEqual(esperado.slice(2));
      expect(primeira.total).toBe(4);
      expect(segunda.painel.totalAtivos).toBe(4);
    }
  });

  it("carrega a ordenação somente dos candidatos filtrados, com programação aberta no sítio", async () => {
    mocks.animais.mockImplementation(async ({ include, where }) => {
      if (include) return animais.filter(a => (where.AND[1].id.in as string[]).includes(a.id));
      return [animais[0], animais[2], animais[3]];
    });
    mocks.total.mockResolvedValue(3);
    const f = listarFiltrosSchema.parse({ sexo: "F", busca: "0", ordenar: "emProtocolo", pageSize: 1, direcao: "desc" });
    const resultado = await listar(f, 2);
    expect(resultado.itens.map(a => a.id)).toEqual(["a"]);
    expect(mocks.animais).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: expect.arrayContaining([
        expect.objectContaining({ localizacoes: { some: { ate: null, propriedadeId: 2 } } }),
        { sexo: "F" },
        { OR: [{ brinco: { contains: "0", mode: "insensitive" } }, { nome: { contains: "0", mode: "insensitive" } }] },
      ]) },
    }));
    expect(mocks.programacoes).toHaveBeenCalledWith({
      where: { propriedadeId: 2, status: "ABERTA" }, select: { id: true },
    });
    expect(mocks.participantes).toHaveBeenCalledWith({
      where: { programacaoId: { in: ["aberta"] }, encerradoEm: null, animalId: { in: ["a", "c", "d"] } },
      select: { animalId: true },
    });
  });

  it("não executa consultas nem obtém estados se o filtro pedir outro sítio", async () => {
    const resultado = await listar(listarFiltrosSchema.parse({ propriedadeId: 2, ordenar: "previsaoParto" }), 1);
    expect(resultado.itens).toEqual([]);
    expect(resultado.total).toBe(0);
    expect(mocks.animais).not.toHaveBeenCalled();
    expect(mocks.estados).not.toHaveBeenCalled();
  });
});
