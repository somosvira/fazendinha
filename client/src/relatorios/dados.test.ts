// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  definicaoModelo,
  itens,
  periodo,
  reorganizar,
  textoCSV,
  valor,
  valorDoFiltro,
  titulo,
  type Catalogo,
  type Resultado,
  type Secao,
} from "./dados";

const c: Catalogo = {
  propriedadeId: 9,
  sitios: [{ id: 9, nome: "Sítio de teste" }],
  modelos: [],
  salvos: [],
  emissoes: [],
  podeExportar: true,
  fontes: [
    {
      id: "leite",
      eixo: "Produção",
      nome: "Leite",
      linha: "Controle",
      porAnimal: true,
      temData: true,
      padrao: ["animal", "litros"],
      campos: [
        { id: "animal", nome: "Animal" },
        { id: "litros", nome: "Leite", tipo: "numero", unidade: "L" },
      ],
    },
  ],
};

describe("Definições e arquivos da central", () => {
  it("só converte valores de filtros quando o tipo exige e mantém pesquisas parciais", () => {
    const f = { indice: 0, op: "igual" as const, valor: "0" };
    expect(valorDoFiltro("booleano", f)).toBe("Não");
    expect(valorDoFiltro("booleano", { ...f, valor: "true" })).toBe("Sim");
    expect(valorDoFiltro("numero", f)).toBe("0");
    expect(valorDoFiltro("texto", { ...f, valor: "001" })).toBe("001");
    expect(valorDoFiltro("data", { ...f, valor: "03/07/2026" })).toBe("2026-07-03");
    expect(valorDoFiltro("data", { ...f, op: "contem", valor: "03/07" })).toBe("03/07");
  });

  it("distingue exames por quatro casas, preserva textos e mantém totais monetários em centavos", () => {
    const resultado = { id: "resultado", nome: "Resultado", tipo: "texto" };
    const col = { fonte: "resultadosExames", campo: "resultado" };
    expect([7.1253, 7.1254, 0, 1.123456, "001", "7.1254"].map((v) => valor(v, resultado, col))).toEqual([
      "7,1253", "7,1254", "0", "1,123456", "001", "7.1254",
    ]);
    const moeda = (id: string, v: number) =>
      valor(v, { id, nome: id, tipo: "numero", unidade: "R$" }, { fonte: "est-movimentos", campo: id })
        .replace(/\s/g, " ");
    expect(moeda("medio", 0.0005)).toBe("R$ 0,0005");
    expect(moeda("unitario", 0.0005)).toBe("R$ 0,0005");
    expect(moeda("unitario", 0)).toBe("R$ 0,00");
    expect(moeda("valor", 8.235)).toBe("R$ 8,24");
  });

  it("mantém os filtros e a ordenação na coluna de origem ao mover ou remover outras colunas", () => {
    const s: Secao = {
      fonte: "leite",
      colunas: [
        { fonte: "leite", campo: "animal" },
        { fonte: "leite", campo: "litros" },
      ],
      ordem: { indice: 1, direcao: "desc" },
      filtros: [{ indice: 1, op: "maior", valor: "10" }],
    };
    const movida = reorganizar(s, 1, 0);
    expect(movida.colunas[0].campo).toBe("litros");
    expect(movida.filtros[0].indice).toBe(0);
    expect(movida.ordem?.indice).toBe(0);
    expect(reorganizar(movida, 0)).toMatchObject({ filtros: [], ordem: undefined });
    expect(s.ordem?.indice).toBe(1);
  });
  it("interpreta as variações e inclui a coluna filtrada mesmo quando não estava no padrão", () => {
    const d = definicaoModelo(
      { id: 1, nome: "Consulta", fonte: "leite", descricao: "", campos: ["animal", "leite.litros"] },
      { id: 2, nome: "Variação", filtro: { campo: "situacao", op: "igual", valor: "ATIVO" }, ordenar: "animal" },
    );
    expect(d.modelo).toBe(2);
    expect(d.secoes[0]).toMatchObject({ ordem: { indice: 0 }, filtros: [{ indice: 2, valor: "ATIVO" }] });
    expect(d.secoes[0].colunas[1]).toMatchObject({ fonte: "leite", campo: "litros" });
  });
  it("calcula datas relativas inclusivas mesmo em ano bissexto", () => {
    expect(periodo(2, "2024-03-01").inicio).toBe("2024-02-29");
  });
  it("protege fórmulas e mantém números negativos e o arquivo completo, com cabeçalhos e seções", () => {
    const d = definicaoModelo({
      id: 1,
      nome: "=123",
      fonte: "leite",
      descricao: "",
      campos: ["animal", "litros"],
    });
    d.secoes[0].colunas[0].titulo = '@Coluna "Livre"';
    d.secoes.push({ ...d.secoes[0] });
    const r: Resultado = {
      definicao: d,
      id: "1",
      criadoEm: "2026-02-03T10:00:00Z",
      tabelas: [
        {
          total: 2,
          avisos: [],
          linhas: [
            ["  +2+2", -9.95],
            ["=123", 0],
          ],
        },
        { total: 1, avisos: [], linhas: [["Mimosa", 14.5]], somas: [{ indice: 1, valor: 14.5 }] },
      ],
    };
    const arquivo = textoCSV(c, r);
    expect(arquivo).toContain('"\'=123"');
    expect(arquivo).toContain('"\'@Coluna ""Livre"""');
    expect(arquivo).toContain('"\'  +2+2";"-9,95"');
    expect(arquivo).toContain('"Mimosa";"14,5"');
    expect(arquivo).toContain('"Total sem repetir animais";"Leite (L)";"14,5"');
  });
  it("mantém nomes e identificadores literais e traduz apenas os códigos dos campos conhecidos", () => {
    expect(valor("VENDA", { id: "animal", nome: "Brinco" }, { fonte: "animais", campo: "animal" })).toBe("VENDA");
    expect(valor("2026-04-07", { id: "nome", nome: "Nome" }, { fonte: "leite", campo: "nome" })).toBe(
      "2026-04-07",
    );
    expect(valor("VENDA", { id: "tipo", nome: "Saída" }, { fonte: "baixas", campo: "tipo" })).toBe("Venda");
    expect(valor(false, { id: "ativo", nome: "Ativo" }, { fonte: "leite", campo: "ativo" })).toBe("Não");
  });
  it("a soma dos controles diários é expressa em litros", () => {
    const fonte = { ...c.fontes[0], id: "controles", campos: [{ id: "litros", nome: "Leite", unidade: "L/dia" }] };
    expect(titulo({ ...c, fontes: [fonte] }, { fonte: "controles", campo: "litros", agregacao: "soma" })).toBe(
      "Soma · Leite (L)",
    );
  });
  it("exporta a abrangência da fazenda, os critérios e ressalvas da consulta", () => {
    const d = definicaoModelo({
      id: 1,
      nome: "Leite",
      fonte: "leite",
      descricao: "",
      campos: ["animal"],
      filtros: [{ campo: "animal", op: "igual", valor: "001" }],
    });
    const csv = textoCSV(c, {
      id: "1",
      criadoEm: "2026-05-12",
      definicao: d,
      tabelas: [{ total: 1, fazenda: true, linhas: [["001"]], avisos: ["Coleta parcial"] }],
    });
    expect(csv).toContain("Toda a fazenda");
    expect(csv).not.toContain("Sítio de teste");
    expect(csv).toContain("Animal · é igual a 001");
    expect(csv).toContain("Coleta parcial");
  });
  it("recupera somente modelos legados do titular e do sítio com todas as colunas liberadas", () => {
    const chave = "terrano:relatorios:modelos:v1:11:9";
    localStorage.setItem(
      chave,
      JSON.stringify([
        { nome: " Permitido ", fonte: "leite", campos: ["animal", "animal"] },
        { nome: "  ", fonte: "leite", campos: ["animal"] },
        { nome: "Inacessível", fonte: "leite", campos: ["animal", "preco"] },
      ]),
    );
    try {
      expect(itens(c, 11).map((i) => i.def.nome)).toEqual(["Permitido"]);
      expect(itens(c, 11)[0].def.secoes[0].colunas).toEqual([{ fonte: "leite", campo: "animal" }]);
      expect(itens(c, 12)).toEqual([]);
    } finally {
      localStorage.removeItem(chave);
    }
  });
});
