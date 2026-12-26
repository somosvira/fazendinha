import { describe, expect, it, vi } from "vitest";
import {
  acessivel,
  criarCatalogo,
  criarOrcamento,
  definicaoSchema,
  executar,
  validar,
  type Definicao,
} from "./consulta.js";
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
  it("não converte uma soma fora da faixa numérica em célula vazia no JSON", async () => {
    const { catalogo, def, dados } = base();
    dados.leite = [
      { animalId: "a", valor: Number.MAX_VALUE },
      { animalId: "a", valor: Number.MAX_VALUE },
    ];
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 422 });
    dados.leite[1].animalId = "b";
    await expect(executar(def, catalogo, ctx, [1], 1)).rejects.toMatchObject({ status: 422 });
  });

  it("aceita pares Unicode e recusa texto incompatível com o armazenamento do modelo", () => {
    const { def, s } = base();
    def.nome = "Produção 🐄";
    expect(definicaoSchema.safeParse(def).success).toBe(true);
    s.filtros = [{ indice: 0, op: "igual", valor: "nome\0" }];
    expect(definicaoSchema.safeParse(def).success).toBe(false);
    s.filtros = [];
    s.graficos = [{ titulo: "título\ud801", tipo: "linha", eixo: 0, valores: [1], calculo: "soma" }];
    expect(definicaoSchema.safeParse(def).success).toBe(false);
  });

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
  it("distingue brincos com zeros à esquerda e mantém a busca sem acentos", async () => {
    const { dados, s, def, catalogo } = base();
    dados.animais = [{ nome: "Ágata 001" }, { nome: "Ágata 1" }, { nome: "  " }];
    s.colunas = [s.colunas[0]];
    s.filtros = [{ indice: 0, op: "igual", valor: "agata 1" }];
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([["Ágata 1"]]);
    s.filtros[0].op = "diferente";
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([["Ágata 001"]]);
    s.filtros = [{ indice: 0, op: "vazio", valor: "" }];
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([["  "]]);
  });
  it("filtra pelo dia exibido em São Paulo e ordena pelo instante real, com vazios no fim", async () => {
    const { dados, s, def, catalogo } = base();
    dados.animais = [
      { nome: "sem hora", data: "2026-01-10" },
      { nome: "vazio", data: "  " },
      { nome: "22h", data: "2026-01-11T01:00:00Z" },
      { nome: "23h", data: "2026-01-10T23:00:00-03:00" },
      { nome: "posterior", data: "2026-01-11T03:00:00Z" },
    ];
    s.colunas = [s.colunas[0], { fonte: "animais", campo: "data" }];
    s.ordem = { indice: 1, direcao: "desc" };
    const nomes = async () => (await executar(def, catalogo, ctx))[0].linhas.map(([n]) => n);
    expect(await nomes()).toEqual(["posterior", "23h", "22h", "sem hora", "vazio"]);
    for (const valor of ["10/01/2026", "2026-01-10"]) {
      s.filtros = [{ indice: 1, op: "igual", valor }];
      expect(await nomes()).toEqual(["23h", "22h", "sem hora"]);
      s.filtros[0].op = "maior";
      expect(await nomes()).toEqual(["posterior"]);
      s.filtros[0].op = "contem";
      expect(await nomes()).toEqual(["23h", "22h", "sem hora"]);
    }
  });
  it("ordena números como números mesmo em texto e aceita vírgula decimal em contém", async () => {
    const { dados, s, def, catalogo } = base();
    dados.animais = [{ valor: "10" }, { valor: -3 }, { valor: 2.9 }, { valor: "2,12" }, { valor: null }];
    s.colunas = [{ fonte: "animais", campo: "valor" }];
    s.ordem = { indice: 0, direcao: "asc" };
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([[-3], ["2,12"], [2.9], ["10"], [null]]);
    s.filtros = [{ indice: 0, op: "contem", valor: "2,9" }];
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([[2.9]]);
  });
  it("usa o último valor informado por campo sem vincular históricos por chaves em branco", async () => {
    const { dados, s, def, catalogo } = base();
    dados.animais.push({ animalId: "  ", nome: "Sem vínculo" });
    dados.leite = [
      { animalId: "a", data: "2026-01-11T01:00:00Z", valor: 3, ativo: true },
      { animalId: "a", data: "2026-01-10T23:00:00-03:00", valor: 0, ativo: false },
      { animalId: "a", data: "2026-01-11", valor: null, ativo: "  " },
      { animalId: "  ", data: "2026-01-12", valor: 18, ativo: true },
    ];
    s.colunas = [
      { fonte: "leite", campo: "valor" },
      { fonte: "leite", campo: "ativo" },
      { fonte: "leite", campo: "ativo", agregacao: "contagem" },
    ];
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([
      [0, false, 2],
      [null, null, 0],
      [null, null, null],
      [null, null, null],
    ]);
    s.filtros = [{ indice: 2, op: "maior", valor: "1" }];
    expect((await executar(def, catalogo, ctx))[0].linhas).toEqual([[0, false, 2]]);
  });
  it.each([
    ["ativo", "talvez", "Sim ou Não"],
    ["data", "31/02/2026", "data válida"],
    ["valor", "3.2,10", "número válido"],
    ["valor", "0x10", "número válido"],
  ])("recusa filtro %s = %s antes de buscar dados", async (campo, valor, erro) => {
    const { s, def, catalogo, consultar } = base();
    s.colunas = [{ fonte: "animais", campo }];
    s.filtros = [{ indice: 0, op: "igual", valor }];
    await expect(executar(def, catalogo, ctx)).rejects.toThrow(erro);
    expect(consultar).not.toHaveBeenCalled();
  });
  it("na prévia só calcula históricos sem filtro, ordem ou total para animais da página", async () => {
    const { dados, s, def, catalogo } = base();
    const ler = vi.fn(() => 14);
    dados.leite.push({
      animalId: "b",
      get valor() {
        return ler();
      },
    });
    s.colunas = [{ fonte: "leite", campo: "valor", agregacao: "media" }];
    expect((await executar(def, catalogo, ctx, [1], 1))[0]).toMatchObject({ linhas: [[10]], total: 3 });
    expect(ler).not.toHaveBeenCalled();
    expect((await executar(def, catalogo, ctx, [2], 1))[0].linhas).toEqual([[14]]);
    expect(ler).toHaveBeenCalledTimes(1);
  });
  it("reutiliza resumos entre seções, preservando os filtros, totais e a separação dos sítios", async () => {
    const { dados, s, def, catalogo, consultar } = base();
    const ler = vi.fn(() => 0.1);
    dados.leite = [
      {
        animalId: "a",
        get valor() {
          return ler();
        },
      },
      { animalId: "a", valor: 0.2 },
      { animalId: "b", valor: 2 },
    ];
    s.colunas = [s.colunas[0], s.colunas[2]];
    def.secoes.push(
      { ...s, filtros: [{ indice: 0, op: "igual", valor: "Ágata 2" }] },
      { ...s, fonte: "tentativas" },
    );
    const orcamento = criarOrcamento();
    const [todos, filtrado, tentativas] = await executar(def, catalogo, ctx, [1, 1, 2], 1, orcamento);
    expect(todos).toMatchObject({ linhas: [["Ágata 10", 0.3]], somas: [{ indice: 1, valor: 2.3 }] });
    expect(filtrado).toMatchObject({ linhas: [["Ágata 2", 2]], somas: [{ indice: 1, valor: 2 }] });
    expect(tentativas).toMatchObject({ linhas: [["Ágata 10", 0.3]], somas: [{ indice: 1, valor: 0.3 }] });
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(ler).toHaveBeenCalledTimes(1);
    dados.leite = [{ animalId: "a", valor: 31 }];
    const [outro] = await executar(def, catalogo, { ...ctx, propriedadeId: 5 }, [1], 1, orcamento);
    expect(outro).toMatchObject({ linhas: [["Ágata 10", 31]], somas: [{ indice: 1, valor: 31 }] });
  });
  it("limita filtros de várias seções sobre uma única leitura antes de processar a prévia", async () => {
    const { dados, s, def, catalogo, consultar } = base();
    const ler = vi.fn(() => "Ágata");
    dados.animais = new Array(100_000).fill({
      get nome() {
        return ler();
      },
    });
    s.filtros = Array.from({ length: 50 }, (_, i) => ({ indice: 0, op: "diferente", valor: String(i) }));
    def.secoes.push({ ...s });
    await expect(executar(def, catalogo, { ...ctx, limite: 100_000 }, [1, 1], 1)).rejects.toThrow(/cálculos/);
    expect(ler).not.toHaveBeenCalled();
    expect(consultar).toHaveBeenCalledTimes(1);
  });
  it("inclui no orçamento os totais de soma, inclusive com apenas uma linha visível", async () => {
    const { s, def, catalogo } = base();
    s.colunas = [s.colunas[2]];
    const orcamento = criarOrcamento();
    // Três visitas à base, três somas e quatro registros do histórico de A.
    orcamento.trabalho(10_000_000 - 10);
    expect((await executar(def, catalogo, ctx, [1], 1, orcamento))[0].linhas).toEqual([[30]]);
    expect(() => orcamento.trabalho(1)).toThrow(/cálculos/);
  });
  it("debita os históricos uma vez por resumo calculado e compartilha o limite entre sítios", async () => {
    const { s, def, catalogo } = base();
    s.colunas = [{ fonte: "leite", campo: "valor", agregacao: "media" }];
    def.secoes.push({ ...s });
    const orcamento = criarOrcamento();
    // Duas seções de três linhas, mais quatro registros de A. Sem o cache seriam 14.
    orcamento.trabalho(10_000_000 - 10);
    const tabelas = await executar(def, catalogo, ctx, [1, 1], 1, orcamento);
    expect(tabelas.map((t) => t.linhas)).toEqual([[[10]], [[10]]]);
    await expect(
      executar(def, catalogo, { ...ctx, propriedadeId: 5 }, [1, 1], 1, orcamento),
    ).rejects.toMatchObject({ status: 413 });
  });
  it("cobra a ordenação proporcionalmente às linhas que passaram nos filtros", async () => {
    const { s, def, catalogo } = base();
    s.colunas = [s.colunas[0]];
    s.ordem = { indice: 0, direcao: "asc" };
    s.filtros = [{ indice: 0, op: "contem", valor: "Ágata" }];
    const orcamento = criarOrcamento();
    // Três visitas, três filtros e duas comparações estimadas para as duas linhas filtradas.
    orcamento.trabalho(10_000_000 - 8);
    expect((await executar(def, catalogo, ctx, undefined, 25, orcamento))[0].linhas).toEqual([
      ["Ágata 2"],
      ["Ágata 10"],
    ]);
    expect(() => orcamento.trabalho(1)).toThrow(/cálculos/);
  });
  it("passa ao provedor o limite de linhas compatível com a largura projetada", async () => {
    const { s, def, catalogo, consultar } = base();
    const campos = Array.from({ length: 38 }, (_, i) => ({ id: "campo" + i, nome: "Campo " + i }));
    catalogo.get("animais")!.fonte.campos.push(...campos);
    s.colunas = campos.map(({ id: campo }) => ({ fonte: "animais", campo }));
    consultar.mockResolvedValueOnce({ linhas: [], total: 50001 });
    await expect(executar(def, catalogo, { ...ctx, limite: 100000 }, [1])).rejects.toMatchObject({ status: 413 });
    // 38 colunas visíveis, a identidade e a data do evento.
    expect(consultar.mock.calls[0][1].limite).toBe(50000);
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
  it.each(["prévia", "emissão"])("interrompe a %s assim que o consolidado excede 8 MB em UTF-8", async (modo) => {
    const { s, def, catalogo, dados } = base();
    s.colunas = [s.colunas[0]];
    const texto = "á".repeat(100_000);
    const ler = vi.fn(() => texto);
    dados.animais = Array.from({ length: 25 }, () => ({
      get nome() {
        return ler();
      },
    }));
    const orcamento = criarOrcamento();
    const paginas = modo === "prévia" ? [1] : undefined;
    expect((await executar(def, catalogo, ctx, paginas, 25, orcamento))[0].linhas).toHaveLength(25);
    await expect(
      executar(def, catalogo, { ...ctx, propriedadeId: 5 }, paginas, 25, orcamento),
    ).rejects.toMatchObject({ status: 413 });
    expect(ler).toHaveBeenCalledTimes(40);
  });
  it("mede metadados, separadores, multibyte e escapes como no JSON final", () => {
    const orcamento = criarOrcamento();
    const tabelas = [
      { linhas: [["ç\\\n", null, 0, true], ["x"]], total: 2, avisos: ["Atenção"] },
      { linhas: [], total: 0, avisos: [], fazenda: true },
    ];
    for (const t of tabelas) {
      t.linhas.forEach(orcamento.linha);
      orcamento.tabela(t);
    }
    orcamento.bytes(8_000_000 - Buffer.byteLength(JSON.stringify(tabelas)));
    expect(() => orcamento.bytes(1)).toThrow(/8 MB/);
  });
  it("interrompe a saída com mais de um milhão de células antes da serialização", () => {
    const orcamento = criarOrcamento();
    expect(() => orcamento.linha(new Array(1_000_001), 0)).toThrow(/milhão/);
  });
  it("recusa relatórios incompletos, inclusive na prévia paginada", async () => {
    const { catalogo, def, consultar } = base();
    await expect(executar(def, catalogo, { ...ctx, limite: 2 }, [1], 1)).rejects.toMatchObject({ status: 413 });
    consultar.mockResolvedValueOnce({ linhas: [{}], total: 2 });
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 413 });
    consultar.mockResolvedValueOnce({ linhas: [{}, {}], total: 1 });
    await expect(executar(def, catalogo, ctx)).rejects.toMatchObject({ status: 409 });
  });
});
