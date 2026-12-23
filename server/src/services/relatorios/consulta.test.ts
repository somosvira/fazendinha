import { describe, expect, it, vi } from "vitest";
import { acessivel, criarCatalogo, definicaoSchema, executar, validar, type Definicao } from "./consulta.js";
import type { Contexto, Fonte, Linha, Provedor } from "./tipos.js";

const ctx: Contexto = {
  usuario: { id: 7 } as Contexto["usuario"],
  propriedadeId: 4,
  inicio: "2026-01-01",
  fim: "2026-01-31",
  limite: 50,
};
function fonte(id: string, animal = true): Fonte {
  return {
    id,
    nome: id,
    eixo: id,
    linha: id,
    padrao: ["nome"],
    chaveAnimal: animal ? "animalId" : undefined,
    dataEvento: animal ? "data" : undefined,
    campos: [
      { id: "nome", nome: "Nome" },
      { id: "data", nome: "Dia", tipo: "data" },
      { id: "valor", tipo: "numero", nome: "Valor" },
      { id: "ativo", tipo: "booleano", nome: "Ativo" },
    ],
  };
}
function base() {
  const fontes = [fonte("animais"), fonte("leite"), fonte("tentativas"), fonte("folha", false)];
  const dados: Record<string, Linha[]> = {
    animais: [
      { animalId: "a", nome: "Ágata 10", ativo: true },
      { animalId: "b", nome: "Ágata 2", ativo: false },
      { animalId: null, nome: "Sem registro", ativo: null },
    ],
    tentativas: [
      { animalId: "a", nome: "IA" },
      { animalId: "a", nome: "TE" },
    ],
    leite: [
      { animalId: "a", data: "2026-01-20", valor: 10 },
      { animalId: "a", data: "2026-01-01", valor: 12 },
      { animalId: "a", data: "2026-01-08", valor: 8 },
      { animalId: null, valor: 99 },
      { animalId: "a", data: "2026-01-21", valor: null },
    ],
    folha: [
      { nome: "Férias", valor: 3200 },
      { nome: "Décimo terceiro", valor: 3320.01 },
    ],
  };
  const consultar = vi.fn<Provedor["consultar"]>(async (id) => ({ linhas: dados[id], avisos: ["Nota"] }));
  const catalogo = criarCatalogo([{ fontes, modelos: [], consultar }]);
  const def: Definicao = {
    versao: 1,
    nome: "Relatório",
    descricao: "",
    inicio: ctx.inicio,
    fim: ctx.fim,
    secoes: [
      {
        fonte: "animais",
        colunas: [
          { fonte: "animais", campo: "nome" },
          { fonte: "tentativas", campo: "nome", agregacao: "contagem" },
          { fonte: "leite", campo: "valor", agregacao: "soma" },
        ],
        filtros: [],
      },
    ],
  };
  return { catalogo, def, consultar, dados, s: def.secoes[0] };
}
describe("Consulta do builder", () => {
  it("resume duas tentativas e três medições por animal sem multiplicação ou vínculo por valor vazio", async () => {
    const { catalogo, def, consultar, s } = base();
    for (const agregacao of ["media", "minimo", "maximo", "ultimo"] as const)
      s.colunas.push({ fonte: "leite", campo: "valor", agregacao });
    const [t] = await executar(def, catalogo, ctx);
    expect(t.linhas).toEqual([
      ["Ágata 10", 2, 30, 10, 8, 12, 10],
      ["Ágata 2", 0, null, null, null, null, null],
      ["Sem registro", null, null, null, null, null, null],
    ]);
    expect(t.avisos).toEqual(["Nota"]);
    expect(t.somas).toEqual([{ indice: 2, valor: 30 }]);
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(consultar).toHaveBeenCalledWith("leite", ctx, ["valor", "animalId", "data"]);
  });
  it("preserva decimais e os registros de cada tentativa quando a origem de uma linha muda", async () => {
    const { catalogo, def, dados, s } = base();
    dados.leite = [
      { animalId: "a", valor: 0.1 },
      { animalId: "a", valor: 0.2 },
    ];
    s.fonte = "tentativas";
    delete s.colunas[1].agregacao;
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([
      ["Ágata 10", "IA", 0.3],
      ["Ágata 10", "TE", 0.3],
    ]);
  });
  it("totaliza uma vez por animal considerando todas as páginas e apenas os que passam nos filtros", async () => {
    const { def, catalogo, dados, s } = base();
    dados.leite.push({ animalId: "b", valor: 0.3 });
    dados.tentativas.push({ animalId: "b", nome: "IA" });
    s.fonte = "tentativas";
    delete s.colunas[1].agregacao;
    const [pagina] = await executar(def, catalogo, ctx, [2], 1);
    expect(pagina.linhas).toHaveLength(1);
    expect(pagina.somas).toEqual([{ indice: 2, valor: 30.3 }]);
    s.filtros = [{ indice: 1, op: "igual", valor: "TE" }];
    expect((await executar(def, catalogo, ctx))[0].somas).toEqual([{ indice: 2, valor: 30 }]);
  });
  it("filtra, ordena e só então recorta cada seção", async () => {
    const { catalogo, def, s } = base();
    s.filtros = [{ indice: 0, op: "contem", valor: "agata" }];
    s.ordem = { indice: 0, direcao: "asc" };
    def.secoes.push({
      fonte: "folha",
      colunas: [{ fonte: "folha", campo: "valor" }],
      filtros: [{ indice: 0, op: "maior", valor: "3.320,00" }],
    });
    const [a, b] = await executar(def, catalogo, ctx, [2, 1], 1);
    expect(a).toMatchObject({ total: 2, linhas: [["Ágata 10", 2, 30]] });
    expect(b).toMatchObject({ total: 1, linhas: [[3320.01]] });
  });
  it("compara datas e respostas em português e preserva o zero", async () => {
    const { catalogo, def, s } = base();
    s.colunas.push({ fonte: "leite", campo: "data" }, { fonte: "animais", campo: "ativo" });
    s.filtros = [
      { indice: 3, op: "maior", valor: "30/12/2025" },
      { indice: 4, op: "igual", valor: "sim" },
    ];
    expect((await executar(def, catalogo, ctx))[0].total).toBe(1);
    s.filtros = [
      { indice: 1, op: "igual", valor: "0" },
      { indice: 4, op: "igual", valor: "Não" },
    ];
    expect((await executar(def, catalogo, ctx))[0].linhas[0][0]).toBe("Ágata 2");
  });
  it("impede fonte, coluna e filtro sem autorização antes de qualquer leitura", async () => {
    const { catalogo, def, s, consultar } = base();
    s.colunas.push({ fonte: "folha", campo: "salario" });
    s.ordem = { indice: 3, direcao: "desc" };
    s.filtros = [{ indice: 3, op: "informado", valor: "" }];
    expect(acessivel(def, catalogo)).toBe(false);
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 403 });
    catalogo.delete("folha");
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 403 });
    expect(consultar).not.toHaveBeenCalled();
  });
  it("recusa vínculos sem chave, agregação textual, índices inexistentes e recortes incompatíveis", () => {
    const { catalogo, def, s } = base();
    s.colunas.push({ fonte: "folha", campo: "valor" });
    expect(() => validar(def, catalogo)).toThrow(/separadas/);
    s.colunas.pop();
    s.colunas[1].agregacao = "soma";
    expect(() => validar(def, catalogo)).toThrow(/incompatível/);
    s.colunas.pop();
    s.colunas.pop();
    s.filtros.push({ indice: 3, op: "vazio", valor: "" });
    expect(() => validar(def, catalogo)).toThrow(/filtro/);
    s.filtros = [];
    s.ordem = { indice: 2, direcao: "asc" };
    expect(() => validar(def, catalogo)).toThrow(/ordenação/);
    delete s.ordem;
    expect(acessivel({ ...def, loteId: "190ed035-307d-43c1-9994-160b912c35f2" }, catalogo)).toBe(false);
    expect(definicaoSchema.safeParse({ ...def, fim: "2025-12-01" }).success).toBe(false);
    expect(definicaoSchema.safeParse({ ...def, propriedadeId: 7 }).success).toBe(false);
  });
  it("recusa relatórios incompletos, inclusive na prévia paginada", async () => {
    const { catalogo, def, consultar } = base();
    await expect(executar(def, catalogo, { ...ctx, limite: 2 }, [1], 1)).rejects.toMatchObject({ status: 413 });
    consultar.mockResolvedValueOnce({ linhas: [{}], total: 2 });
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 413 });
  });
});
