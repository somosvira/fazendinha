// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { reorganizar, type Catalogo, type Secao, type Tabela } from "./dados";
import { graficosDaTabela } from "./graficos";
const c: Catalogo = {
  sitios: [{ id: 1, nome: "Fazenda teste" }],
  propriedadeId: 1,
  podeExportar: true,
  modelos: [],
  salvos: [],
  emissoes: [],
  fontes: [
    {
      id: "leite",
      nome: "Ordenhas",
      eixo: "Produção",
      linha: "Uma ordenha",
      padrao: ["data", "litros"],
      temData: true,
      porAnimal: false,
      campos: [
        { id: "data", nome: "Data", tipo: "data" },
        { id: "litros", nome: "Volume", tipo: "numero", unidade: "L" },
        { id: "destino", nome: "Destino" },
        { id: "venda", nome: "Venda", tipo: "numero", unidade: "L" },
      ],
    },
  ],
};
const s: Secao = {
  fonte: "leite",
  colunas: ["data", "litros", "destino", "venda"].map((campo) => ({ fonte: "leite", campo })),
  filtros: [],
  graficos: [
    { eixo: 0, valores: [1, 3], calculo: "soma", tipo: "linha", intervalo: "mes", titulo: "Produção e venda" },
    { eixo: 2, valores: [2], calculo: "contagem", tipo: "coluna" },
  ],
};
const t: Tabela = {
  linhas: [],
  total: 0,
  avisos: [],
  graficos: [
    { pontos: [{ rotulo: "12/2026", valores: [0, null] }], semEixo: 1, aviso: "Dados parciais" },
    { pontos: [{ rotulo: "Silo", valores: [1] }], semEixo: 0 },
  ],
};
describe("Gráficos vinculados às colunas do relatório", () => {
  it("preserva a ordem das séries, lacunas, notas e o cálculo da emissão", () => {
    const [total, destino] = graficosDaTabela(c, s, t);
    expect(total).toMatchObject({
      titulo: "Produção e venda",
      eixo: "Data",
      series: ["Volume (L)", "Venda (L)"],
      resumo: "Soma por mês",
      pontos: [{ rotulo: "12/2026", valores: [0, null] }],
    });
    expect(total.notas).toEqual(["1 registro sem Data.", "Dados parciais"]);
    expect(destino.series).toEqual(["Contagem · Destino"]);
    expect(destino.tipo).toBe("coluna");
    expect(graficosDaTabela(c, { ...s, graficos: undefined }, { ...t, graficos: undefined })).toEqual([]);
    expect(() => graficosDaTabela(c, s, { ...t, graficos: [] })).toThrow(/nova emissão/);
  });
  it("apresenta o texto do IDEAGRI como na tabela e identifica séries homônimas", () => {
    const [volumes, destinos] = graficosDaTabela(
      c,
      { ...s, colunas: s.colunas.map((x, i) => (i === 1 || i === 3 ? { ...x, titulo: "Leite" } : x)) },
      {
        ...t,
        graficos: [
          t.graficos![0],
          { semEixo: 0, pontos: [{ rotulo: '{"CDLACTACAO":1,"OBSFIM":"Secagem"}', valores: [1] }] },
        ],
      },
    );
    expect(destinos.pontos[0].rotulo).toBe("Secagem");
    expect(volumes.series).toEqual(["Leite (L) · Ordenhas (2)", "Leite (L) · Ordenhas (4)"]);
  });
  it("ao mover colunas, mantém os vínculos e a ordem das séries de todos os gráficos", () => {
    const movida = reorganizar(s, 0, 3);
    expect(movida.graficos).toMatchObject([
      { eixo: 3, valores: [0, 2] },
      { eixo: 1, valores: [1] },
    ]);
    expect(graficosDaTabela(c, movida, t)).toEqual(graficosDaTabela(c, s, t));
    expect(s.graficos?.[0].eixo).toBe(0);
  });
  it("nunca usa uma coluna vizinha se o eixo ou uma série foi removida", () => {
    expect(reorganizar(s, 0).graficos).toMatchObject([{ eixo: 1, valores: [1] }]);
    expect(reorganizar(s, 1).graficos).toMatchObject([
      { eixo: 0, valores: [2] },
      { eixo: 1, valores: [1] },
    ]);
    expect(reorganizar(s, 2).graficos).toMatchObject([{ eixo: 0, valores: [1, 2] }]);
  });
});
