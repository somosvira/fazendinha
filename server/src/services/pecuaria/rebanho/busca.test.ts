import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  animais: vi.fn(),
  categorias: vi.fn(),
  carregarFatos: vi.fn(),
}));
vi.mock("../../../db.js", () => ({
  prisma: {
    animal: { findMany: mocks.animais },
    categoriaAnimal: { findMany: mocks.categorias },
  },
}));
vi.mock("./busca-fatos.js", () => ({ carregarFatos: mocks.carregarFatos }));

import { consultarBusca, escopoBusca } from "./busca.js";
import { consultaBuscaSchema } from "./busca.calc.js";

const inicio = new Date("2023-01-01");
const data = new Date("2026-12-21");

const local = (sitio: number, loteId: string) => ({
  desde: inicio,
  propriedade: { id: sitio, nome: "Sítio " + sitio },
  lote: { id: loteId, nome: "Lote A" },
});
const animal = (
  id: string,
  brinco: string,
  sitio: number,
  loteId: string,
  sexo: "F" | "M" = "F",
) => ({
  id,
  brinco,
  sexo,
  nome: "Animal " + id,
  identificacaoProvisoria: false,
  dataNascimento: inicio,
  dataEntrada: inicio,
  origem: "NASCIDO",
  partosAntesDaEntrada: 0,
  nascimentoEstimado: false,
  brincoEletronico: null,
  sisbov: null,
  registrosGenealogicos: [],
  localizacoes: [local(sitio, loteId)],
  destinos: [{ aptidao: "LEITE" }],
  papeisReprodutivos: [],
  baixas: [],
  composicao: [],
  pesagens: [],
  categoriasManuais: [{ desde: inicio, ate: null as Date | null, categoria: { id: "cat-" + id, nome: "Categoria A" } }],
  partos: [],
  partosDeclarados: [],
});
const base = {
  versao: 1,
  data: "2026-12-21",
  filtros: {},
  colunas: [],
  page: 1,
  pageSize: 10,
};
const q = (params: Record<string, unknown> = {}) =>
  consultaBuscaSchema.parse({ ...base, ...params });

describe("consulta dos animais", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.categorias.mockResolvedValue([]);
    mocks.animais.mockResolvedValue([
      animal("a", "10", 1, "lote-a"),
      animal("b", "2", 1, "lote-b"),
      animal("c", "3", 1, "lote-a"),
      animal("d", "1", 1, "lote-a", "M"),
      animal("s", "0", 2, "lote-s"),
    ]);
    const delPorId: Record<string, number> = { a: 0, b: 1, c: 90, d: 0 };
    mocks.carregarFatos.mockImplementation(
      async (ids: string[], campos: Set<string>) =>
        new Map(
          ids.map((id) => [
            id,
            Object.fromEntries(
              [...campos].map((c) => [
                c,
                c === "del" ? (delPorId[id] ?? null) : c === "dpp" ? 1 : null,
              ]),
            ),
          ]),
        ),
    );
  });

  it("cruza sexo com DEL antes de ordenar, calcular total, painel e paginar", async () => {
    const params = {
      filtros: { sex: ["Fêmea"], del: { op: "range", a: 0, b: 1 } },
      colunas: ["dpp"],
      pageSize: 1,
    };
    const primeira = await consultarBusca(q(params), 1);
    const segunda = await consultarBusca(q({ ...params, page: 2 }), 1);
    expect(primeira.total).toBe(2);
    expect(segunda.total).toBe(2);
    expect(primeira.painel.totalAtivos).toBe(2);
    expect(primeira.itens.map((a) => a.id)).toEqual(["b"]);
    expect(segunda.itens.map((a) => a.id)).toEqual(["a"]);
    expect(segunda.itens[0].valores.del).toBe(0);
    expect(mocks.carregarFatos).toHaveBeenNthCalledWith(
      1,
      ["a", "b", "c"],
      new Set(["del"]),
      data,
      1,
    );
    expect(mocks.carregarFatos).toHaveBeenNthCalledWith(
      2,
      ["b"],
      new Set(["dpp"]),
      data,
      1,
    );
  });

  it("distingue categorias e lotes homônimos pelo identificador das opções", async () => {
    const categorias = await consultarBusca(q({ opcoes: "cat" }), 1);
    const lotes = await consultarBusca(q({ opcoes: "lot" }), 1);
    const catB = categorias.opcoes.cat.find((o) => o.endsWith("\u001fcat-b"));
    const loteB = lotes.opcoes.lot.find((o) => o.endsWith("\u001flote-b"));
    expect(catB).toBeDefined();
    expect(loteB).toBeDefined();
    expect(categorias.opcoes.cat.some((o) => o.endsWith("\u001fcat-a"))).toBe(
      true,
    );
    expect(lotes.opcoes.lot.some((o) => o.endsWith("\u001flote-a"))).toBe(true);
    expect(
      (await consultarBusca(q({ filtros: { cat: [catB!] } }), 1)).itens.map(
        (a) => a.id,
      ),
    ).toEqual(["b"]);
    expect(
      (await consultarBusca(q({ filtros: { lot: [loteB!] } }), 1)).itens.map(
        (a) => a.id,
      ),
    ).toEqual(["b"]);
  });

  it("não carrega fatos quando nenhum animal elegível permanece", async () => {
    const resultado = await consultarBusca(
      q({
        filtros: {
          sex: ["Fêmea"],
          id: { op: "list", a: "001; A1" },
          del: { op: "eq", a: 0 },
        },
        colunas: ["dpp"],
      }),
      1,
    );
    expect(resultado.total).toBe(0);
    expect(resultado.itens).toEqual([]);
    expect(resultado.painel.totalAtivos).toBe(0);
    expect(mocks.carregarFatos).not.toHaveBeenCalled();
  });

  it("respeita escopo explícito divergente e não abre consulta ao banco", async () => {
    const resultado = await consultarBusca(q({ propriedadeId: 2 }), 1);
    expect(resultado.total).toBe(0);
    expect(resultado.itens).toEqual([]);
    expect(mocks.animais).not.toHaveBeenCalled();
    expect(mocks.categorias).not.toHaveBeenCalled();
    expect(mocks.carregarFatos).not.toHaveBeenCalled();
  });

  it("exclui animal e lote usando a data de referência, inclusive transferência posterior", () => {
    const filtro = escopoBusca(
      q({ somenteAtivos: true, excluirAnimalId: "a", excluirLoteId: "lote-a" }),
      1,
      data,
    );
    expect(filtro).toEqual({
      AND: [
        {
          localizacoes: {
            some: {
              desde: { lte: data },
              OR: [{ ate: null }, { ate: { gt: data } }],
              propriedadeId: 1,
            },
          },
          baixas: { none: { estornadaEm: null, data: { lte: data } } },
        },
        { sexo: undefined, dataEntrada: { lte: data } },
        { id: { not: "a" } },
        {
          NOT: {
            localizacoes: {
              some: {
                desde: { lte: data },
                OR: [{ ate: null }, { ate: { gt: data } }],
                loteId: "lote-a",
              },
            },
          },
        },
      ],
    });
  });

  it("considera a baixa até a referência e o sítio da localização fechada por ela", async () => {
    const baixado = {
      ...animal("a", "1", 2, "lote-atual"),
      baixas: [
        {
          data: new Date("2026-01-01"),
          tipo: "VENDA",
          motivo: { nome: "Venda" },
          localizacaoFechada: local(1, "lote-a"),
          destinoFechado: { aptidao: "LEITE" },
        },
      ],
    };
    mocks.animais.mockResolvedValue([baixado]);
    const filtro = escopoBusca(q(), 1, data);
    expect(filtro).toMatchObject({
      AND: [
        {
          OR: [
            expect.objectContaining({
              baixas: { none: { estornadaEm: null, data: { lte: data } } },
            }),
            {
              baixas: {
                some: {
                  estornadaEm: null,
                  data: { lte: data },
                  localizacaoFechada: { propriedadeId: 1 },
                },
              },
            },
          ],
        },
        { dataEntrada: { lte: data } },
      ],
    });
    const resultado = await consultarBusca(q(), 1);
    expect(resultado.itens[0]).toMatchObject({
      situacao: "BAIXADO",
      propriedade: { id: 1 },
      idadeNaBaixa: true,
      lote: { id: "lote-a" },
    });
    expect(resultado.painel.totalAtivos).toBe(0);
  });

  it.each([
    ["rfid", { op: "exact", a: "01001" }],
    ["reg", { op: "starts", a: "AB-" }],
    ["exit", ["Venda"]],
    ["exitDate", { op: "eq", a: "2026-12-20" }],
    ["reason", ["Comercialização"]],
    ["gain", { op: "eq", a: -0.5 }],
    ["interval", { op: "range", a: 380, b: 400 }],
    ["protein", { op: "min", a: 3.4 }],
    ["issue", ["Mastite"]],
    ["issueDate", { op: "eq", a: "2026-11-01" }],
    ["vaccine", ["Vacina A", "Vacina B"]],
    ["vaccDate", { op: "max", b: "2026-10-01" }],
    ["moved", { op: "eq", a: "2026-09-02" }],
    ["diet", ["Dieta inicial"]],
    ["score", { op: "eq", a: 3.25 }],
    ["weanDate", { op: "min", a: "2024-02-01" }],
    ["weanWt", { op: "range", a: 95, b: 100 }],
  ] as const)("filtra %s antes de paginar, mesmo com valores ausentes nos demais animais", async (chave, filtro) => {
    const baixa = new Date("2026-12-20");
    const comDados = {
      ...animal("a", "3", 1, "lote-a"),
      brincoEletronico: "01001",
      sisbov: "00003",
      registrosGenealogicos: [{ registro: "AB-456" }],
      baixas: [{
        data: baixa, tipo: "VENDA", motivo: { nome: "Comercialização" },
        localizacaoFechada: local(1, "lote-a"), destinoFechado: { aptidao: "LEITE" },
      }],
    };
    const pesos = [{ data: baixa, pesoKg: 495 }, { data: new Date("2026-12-10"), pesoKg: 500 }];
    mocks.animais.mockResolvedValueOnce([animal("b", "1", 1, "lote-b"), { ...comDados, pesagens: pesos }]);
    const fatos = {
      interval: 380, protein: 3.4, issue: "Mastite", issueDate: "2026-11-01", vaccine: "Vacina B",
      vaccDate: "2026-10-01", moved: "2026-09-02", diet: "Dieta inicial", score: 3.25,
      weanDate: "2024-02-01", weanWt: 100,
    };
    mocks.carregarFatos.mockImplementation(async (ids: string[]) =>
      new Map(ids.map((id) => [id, id === "a" ? fatos : {}])),
    );
    const resultado = await consultarBusca(q({ filtros: { [chave]: filtro }, pageSize: 1 }), 1);
    expect(resultado.total).toBe(1);
    expect(resultado.itens.map((a) => a.id)).toEqual(["a"]);
  });

  it("congela categoria e pesos do animal na data da baixa", async () => {
    const dataBaixa = new Date("2026-01-01");
    const baixado = {
      ...animal("a", "1", 1, "lote-a"),
      baixas: [{ data: dataBaixa, tipo: "VENDA", motivo: null, localizacaoFechada: local(1, "lote-a"), destinoFechado: { aptidao: "LEITE" } }],
      categoriasManuais: [
        { desde: new Date("2026-12-01"), ate: null, categoria: { id: "nova", nome: "Nova" } },
        { desde: inicio, ate: new Date("2026-12-01"), categoria: { id: "anterior", nome: "Anterior" } },
      ],
      pesagens: [{ data: new Date("2026-02-01"), pesoKg: 600 }, { data: new Date("2026-01-02"), pesoKg: 550 }],
    };
    mocks.animais.mockResolvedValueOnce([baixado]).mockResolvedValueOnce([
      { id: "a", pesagens: [{ data: dataBaixa, pesoKg: 500 }, { data: new Date("2025-12-22"), pesoKg: 480 }] },
    ]);
    const resultado = await consultarBusca(q({ filtros: { cat: ["Anterior\u001fanterior"], weight: { op: "eq", a: 500 } } }), 1);
    expect(resultado.itens).toHaveLength(1);
    expect(resultado.itens[0].valores).toMatchObject({ cat: "Anterior", weight: 500, weighed: "2026-01-01", weightDays: 0, gain: 2 });
    expect(mocks.animais).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { id: { in: ["a"] } }, select: { id: true, pesagens: expect.objectContaining({ where: expect.objectContaining({ data: { lte: dataBaixa } }) }) },
    }));
  });


  it("calcula opções avançadas somente nos candidatos dos filtros básicos e respeita paginação", async () => {
    const resultado = await consultarBusca(q({ filtros: { status: ["Ativo"], sex: ["Fêmea"] }, opcoes: "rep", pageSize: 1 }), 1);
    expect(resultado.total).toBe(3);
    expect(mocks.carregarFatos).toHaveBeenCalledWith(["a", "b", "c"], new Set(["rep"]), data, 1);
    expect(mocks.animais).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [
      { localizacoes: { some: { desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }], propriedadeId: 1 } }, baixas: { none: { estornadaEm: null, data: { lte: data } } } },
      { sexo: undefined, dataEntrada: { lte: data } },
    ] } }));
  });

});
