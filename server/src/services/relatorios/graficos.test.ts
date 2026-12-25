import { describe, expect, it, vi } from "vitest";
import { abrirEscopo, consultar, emitir, lerEmissao, salvar } from "./central.js";
import {
  acessivel,
  criarCatalogo,
  criarOrcamento,
  definicaoSchema,
  executar,
  type Definicao,
} from "./consulta.js";
import type { Grafico } from "./graficos.js";
import { provedorPecuaria } from "./pecuaria.js";
import type { Contexto, Fonte, Linha, Provedor } from "./tipos.js";

const banco = vi.hoisted(() => ({
  propriedade: { findMany: vi.fn() },
  modeloRelatorioCentral: { create: vi.fn() },
  emissaoRelatorioCentral: { findUnique: vi.fn(), upsert: vi.fn(), findFirst: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: banco }));
vi.mock("./pecuaria.js", () => ({ provedorPecuaria: vi.fn() }));
vi.mock("./modulos.js", () => ({ provedorModulos: () => ({ fontes: [], modelos: [] }) }));

const ctx: Contexto = {
  usuario: {
    id: 7,
    nome: "Ana",
    email: "",
    papel: "personalizado",
    status: "ATIVO",
    dono: false,
    areas: ["pecuaria"],
    abas: ["pec-relatorios"],
    flags: ["exportar"],
  },
  propriedadeId: 1,
  inicio: "2025-01-01",
  fim: "2026-12-31",
  limite: 100_000,
};
const fonte: Fonte = {
  id: "controle",
  eixo: "Produção",
  nome: "Controles",
  linha: "Uma linha por controle",
  padrao: ["data", "litros"],
  chaveAnimal: "animalId",
  dataEvento: "data",
  campos: [
    { id: "data", nome: "Data", tipo: "data" },
    { id: "litros", nome: "Litros", tipo: "numero" },
    { id: "animal", nome: "Brinco" },
    { id: "valido", nome: "Válido", tipo: "booleano" },
    { id: "vendido", nome: "Vendido", tipo: "numero" },
  ],
};
const diario: Grafico = { tipo: "linha", titulo: "Leite produzido", eixo: 0, valores: [1], calculo: "soma" };
function caso(linhas: Linha[], graficos?: Grafico[], historico: Linha[] = []) {
  const ler = vi.fn<Provedor["consultar"]>(async (id) => ({ linhas: id === fonte.id ? linhas : historico }));
  const provedor = { fontes: [fonte, { ...fonte, id: "custos" }], modelos: [], consultar: ler };
  const catalogo = criarCatalogo([provedor]);
  const def: Definicao = {
    versao: 1,
    nome: "Produção",
    descricao: "",
    inicio: ctx.inicio,
    fim: ctx.fim,
    secoes: [
      {
        fonte: fonte.id,
        filtros: [],
        colunas: fonte.campos.map((c) => ({ fonte: fonte.id, campo: c.id })),
        ...(graficos ? { graficos } : {}),
      },
    ],
  };
  return { catalogo, def, ler, secao: def.secoes[0], provedor };
}

describe("Gráficos do construtor de relatórios", () => {
  it("agrega o recorte filtrado de todas as páginas antes do corte e preserva lacunas e zeros", async () => {
    const { def, catalogo, secao } = caso(
      [
        { data: "2026-01-02", litros: "0,1", vendido: 0, valido: true },
        { data: "2026-01-02", litros: 0.2, vendido: 2, valido: true },
        { data: "2026-01-01", litros: null, vendido: 0, valido: true },
        { data: "2026-01-03", litros: 0, vendido: null, valido: true },
        { data: "2026-01-02", litros: 17, vendido: 1, valido: false },
        { data: null, litros: 21, valido: true },
      ],
      [{ ...diario, valores: [4, 1] }],
    );
    secao.filtros = [{ indice: 3, op: "igual", valor: "Sim" }];
    secao.ordem = { indice: 0, direcao: "desc" };
    const [previa] = await executar(def, catalogo, ctx, [2], 1);
    const [inteiro] = await executar(def, catalogo, ctx);
    expect(previa.total).toBe(5);
    expect(previa.linhas).toHaveLength(1);
    expect(previa.graficos).toEqual(inteiro.graficos);
    expect(previa.graficos).toEqual([
      {
        semEixo: 1,
        pontos: [
          { rotulo: "01/01/2026", valores: [0, null] },
          { rotulo: "02/01/2026", valores: [2, 0.3] },
          { rotulo: "03/01/2026", valores: [null, 0] },
        ],
      },
    ]);
  });

  it("usa o dia de São Paulo, reúne meses e anos em ordem cronológica e faz cálculos independentes", async () => {
    const { def, catalogo, ler } = caso(
      [
        { data: "2026-01-01", litros: 20 },
        { data: "2026-01-01T02:59:59Z", litros: 8 },
        { data: "2026-01-01T03:00:00Z", litros: 10 },
        { data: "2026-01-21", litros: null },
        { data: "2026-02-01", litros: 0 },
      ],
      [
        { ...diario, intervalo: "dia" },
        { ...diario, tipo: "coluna", intervalo: "mes", calculo: "media" },
        { ...diario, tipo: "area", intervalo: "ano", calculo: "minimo" },
        { ...diario, intervalo: "ano", calculo: "maximo" },
      ],
    );
    const [r] = await executar(def, catalogo, ctx);
    expect(r.graficos?.map((g) => g.pontos.map((p) => [p.rotulo, p.valores[0]]))).toEqual([
      [
        ["31/12/2025", 8],
        ["01/01/2026", 30],
        ["21/01/2026", null],
        ["01/02/2026", 0],
      ],
      [
        ["12/2025", 8],
        ["01/2026", 15],
        ["02/2026", 0],
      ],
      [
        ["2025", 8],
        ["2026", 0],
      ],
      [
        ["2025", 8],
        ["2026", 20],
      ],
    ]);
    expect(ler).toHaveBeenCalledTimes(1);
  });

  it("preserva códigos, ordena números e conta somente campos informados, inclusive falso e zero", async () => {
    const { def, catalogo } = caso(
      [
        { animal: "10", litros: 20, valido: false },
        { animal: "001", litros: 2, valido: true },
        { animal: "1", litros: 0, valido: "Não" },
        { animal: "1", litros: 2, valido: null },
        { animal: "2", litros: null, valido: null },
        { animal: "  ", litros: null, valido: null },
      ],
      [
        { ...diario, eixo: 2, valores: [2, 1, 3], calculo: "contagem" },
        { ...diario, eixo: 3 },
        { ...diario, eixo: 1, valores: [2], calculo: "contagem" },
      ],
    );
    const [r] = await executar(def, catalogo, ctx);
    expect(r.graficos).toEqual([
      {
        semEixo: 1,
        pontos: [
          { rotulo: "001", valores: [1, 1, 1] },
          { rotulo: "1", valores: [2, 2, 1] },
          { rotulo: "2", valores: [1, 0, 0] },
          { rotulo: "10", valores: [1, 1, 1] },
        ],
      },
      {
        semEixo: 3,
        pontos: [
          { rotulo: "Não", valores: [20] },
          { rotulo: "Sim", valores: [2] },
        ],
      },
      {
        semEixo: 2,
        pontos: [
          { rotulo: "0", valores: [1] },
          { rotulo: "2", valores: [2] },
          { rotulo: "20", valores: [1] },
        ],
      },
    ]);
  });

  it("um histórico contribui uma vez por animal por grupo, mantendo as medidas de cada evento", async () => {
    const { def, catalogo, secao } = caso(
      [
        { data: "2026-01-01", animalId: "a", litros: 1 },
        { data: "2026-01-01", animalId: "a", litros: 2 },
        { data: "2026-01-01", animalId: "b", litros: 1 },
        { data: "2026-01-02", animalId: "a", litros: 3 },
      ],
      [
        { ...diario, valores: [1, 5, 6] },
        { ...diario, valores: [5], calculo: "media" },
        { ...diario, valores: [5], calculo: "contagem" },
      ],
      [
        { animalId: "a", litros: 10 },
        { animalId: "a", litros: 20 },
        { animalId: "b", litros: 6 },
      ],
    );
    secao.colunas.push(
      { fonte: "custos", campo: "litros", agregacao: "soma" },
      { fonte: "custos", campo: "litros", agregacao: "contagem" },
    );
    const [t] = await executar(def, catalogo, ctx, [1], 1);
    expect(t.graficos?.map((g) => g.pontos.map((p) => p.valores))).toEqual([
      [
        [4, 36, 3],
        [3, 30, 2],
      ],
      [[18], [30]],
      [[2], [1]],
    ]);
    expect(t.graficos?.[0].aviso).toContain("uma vez por animal");
    expect(t.somas).toEqual([{ indice: 5, valor: 36 }]);
  });

  it("mantém o contrato de modelos antigos e representa uma série sem registros", async () => {
    const { def, catalogo, secao } = caso([]);
    expect(definicaoSchema.parse(def)).toEqual(def);
    expect((await executar(def, catalogo, ctx))[0]).toEqual({ linhas: [], total: 0, avisos: [] });
    secao.graficos = [diario];
    expect((await executar(def, catalogo, ctx))[0].graficos).toEqual([{ semEixo: 0, pontos: [] }]);
  });

  it("recusa índices, intervalos e tipos inválidos e ignora modelos sem acesso antes de consultar", async () => {
    const { def, catalogo, ler, secao } = caso([]);
    for (const erro of [
      { eixo: 8 },
      { valores: [-1] },
      { valores: [0] },
      { eixo: 1 },
      { valores: [3] },
      { eixo: 2, intervalo: "ano" as const },
    ]) {
      secao.graficos = [{ ...diario, ...erro }];
      expect(acessivel(def, catalogo)).toBe(false);
      await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 422 });
    }
    secao.graficos = [diario];
    secao.colunas[1] = { fonte: "controle", campo: "restrito" };
    expect(acessivel(def, catalogo)).toBe(false);
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 403 });
    expect(ler).not.toHaveBeenCalled();
  });

  it("rejeita gráficos fora do contrato e pontos injetados pelo cliente", () => {
    const { def, secao } = caso([]);
    for (const erro of [
      { titulo: "  " },
      { titulo: "X".repeat(101) },
      { tipo: "outro" },
      { eixo: 1.2 },
      { intervalo: "hora" },
      { valores: [] },
      { valores: [1, 1] },
      { valores: [1, 2, 3, 4, 5] },
      { pontos: [] },
    ]) {
      expect(
        definicaoSchema.safeParse({ ...def, secoes: [{ ...secao, graficos: [{ ...diario, ...erro }] }] }).success,
      ).toBe(false);
    }
    secao.graficos = Array(5).fill(diario);
    expect(definicaoSchema.safeParse(def).success).toBe(false);
  });

  it("recusa excesso de grupos sem truncar nem apresentar apenas os primeiros da página", async () => {
    const linhas = Array.from({ length: 500 }, (_, i) => ({ animal: String(i), litros: i }));
    const { def, catalogo } = caso(linhas, [{ ...diario, eixo: 2 }]);
    expect((await executar(def, catalogo, ctx, [1], 1))[0].graficos?.[0].pontos).toHaveLength(500);
    linhas.push({ animal: "501", litros: 1 });
    await expect(executar(def, catalogo, ctx, [1], 1)).rejects.toMatchObject({
      status: 413,
      message: expect.stringMatching(/500 grupos/),
    });
  });

  it("inclui o processamento e os pontos no orçamento mesmo na prévia de uma linha", async () => {
    const { def, catalogo } = caso(
      [
        { animal: 'Açúcar\t"\n', litros: 10 },
        { animal: "B", litros: null },
      ],
      [{ ...diario, eixo: 2 }],
    );
    const orcamento = criarOrcamento();
    const resultado = await executar(def, catalogo, ctx, [1], 1, orcamento);
    orcamento.bytes(8_000_000 - Buffer.byteLength(JSON.stringify(resultado)));
    expect(() => orcamento.bytes(1)).toThrow(/8 MB/);
    const limitado = criarOrcamento();
    limitado.trabalho(10_000_000 - 5);
    await expect(executar(def, catalogo, ctx, [1], 1, limitado)).rejects.toMatchObject({ status: 413 });
  });

  it("reserva uma célula de eixo e uma por série mesmo fora da página", async () => {
    const { def, catalogo } = caso([{ data: "2026-01-15", litros: 3 }], [{ ...diario, valores: [1, 4] }]);
    const orcamento = criarOrcamento();
    orcamento.linha(Array(999_998).fill(null), 0);
    await expect(executar(def, catalogo, ctx, [2], 1, orcamento)).rejects.toThrow(/milhão de células/);
  });

  it("mede rótulos escapados antes de acumular os demais grupos, sem separar pares UTF-16", async () => {
    const grande = "a".repeat(16_383) + "🐄\n";
    const ultimo = vi.fn(() => "C");
    const { def, catalogo } = caso(
      [
        { animal: grande },
        { animal: "B" },
        {
          get animal() {
            return ultimo();
          },
        },
      ],
      [{ ...diario, eixo: 2 }],
    );
    const orcamento = criarOrcamento();
    orcamento.bytes(8_000_000 - Buffer.byteLength(JSON.stringify(grande)));
    const reserva = vi.spyOn(orcamento, "reservarPonto");
    await expect(executar(def, catalogo, ctx, [4], 1, orcamento)).rejects.toThrow(/8 MB/);
    expect(reserva).toHaveBeenCalledTimes(2);
    expect(ultimo).not.toHaveBeenCalled();
  });

  it("mantém as séries dos sítios separadas no consolidado", async () => {
    const { def, provedor, ler } = caso([], [diario]);
    ler.mockImplementation(async (_, q) => ({ linhas: [{ data: "2026-01-15", litros: 50 * q.propriedadeId }] }));
    vi.mocked(provedorPecuaria).mockReturnValue(provedor);
    banco.propriedade.findMany.mockResolvedValue([
      { id: 1, nome: "Sul", modoFinanceiro: "CONTAS" },
      { id: 2, nome: "Norte", modoFinanceiro: "CONTAS" },
    ]);
    const escopo = await abrirEscopo(ctx.usuario, null);
    const tabelas = await consultar(escopo, def, [1, 1], 1);
    expect(tabelas.map((t) => t.graficos?.[0].pontos[0].valores)).toEqual([[50], [100]]);
  });

  it("guarda a configuração no modelo, congela a série na emissão e revalida a leitura", async () => {
    const dados = [{ data: "2026-01-15", litros: 21 }];
    const { def, provedor, ler } = caso(dados, [diario]);
    vi.mocked(provedorPecuaria).mockReturnValue(provedor);
    banco.propriedade.findMany.mockResolvedValue([{ id: 1, nome: "Sul", modoFinanceiro: "CONTAS" }]);
    const escopo = await abrirEscopo(ctx.usuario, 1);
    banco.modeloRelatorioCentral.create.mockResolvedValue({ id: "modelo", versao: 1 });
    await salvar(escopo, def, false);
    expect(banco.modeloRelatorioCentral.create.mock.calls[0][0].data.definicao.secoes[0].graficos).toEqual([
      diario,
    ]);
    expect(ler).not.toHaveBeenCalled();
    const emissao = banco.emissaoRelatorioCentral;
    emissao.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ id: "original" });
    emissao.upsert.mockImplementation(({ create }) => {
      emissao.findFirst.mockResolvedValue({ ...structuredClone(create), id: "original", criadoEm: new Date() });
      return { id: "original" };
    });
    const inicial = await emitir(escopo, def, "pedido");
    expect(inicial.tabelas).toMatchObject([{ graficos: [{ pontos: [{ rotulo: "15/01/2026", valores: [21] }] }] }]);
    dados[0].litros = 90;
    expect(await lerEmissao(escopo, "original")).toEqual(inicial);
    expect(await emitir(escopo, def, "pedido")).toEqual(inicial);
    const outro = structuredClone(def);
    outro.secoes[0].graficos![0].tipo = "area";
    await expect(emitir(escopo, outro, "pedido")).rejects.toMatchObject({ status: 409 });
    await expect(lerEmissao({ ...escopo, podeExportar: false }, "original")).rejects.toMatchObject({
      status: 403,
    });
    await expect(lerEmissao({ ...escopo, catalogo: new Map() }, "original")).rejects.toMatchObject({
      status: 404,
    });
    expect(ler).toHaveBeenCalledTimes(1);
  });
});
