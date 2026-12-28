// @vitest-environment jsdom
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { type Catalogo, type Grafico, type Resultado, type Secao } from "./dados";
import { gerarExcel } from "./excel";

const catalogo: Catalogo = {
  propriedadeId: 7,
  sitios: [{ id: 7, nome: "Fazenda A & B" }],
  podeExportar: true,
  modelos: [],
  salvos: [],
  emissoes: [],
  fontes: [
    {
      id: "leite",
      nome: "Produção [leite] / ordenhas: 'medidas' diárias",
      eixo: "Produção",
      linha: "Uma ordenha por linha",
      porAnimal: true,
      temData: true,
      padrao: [],
      campos: [
        { id: "animal", nome: "Brinco", tipo: "texto" },
        { id: "data", nome: "Dia", tipo: "data" },
        { id: "litros", nome: "Leite", tipo: "numero", unidade: "L" },
        { id: "valor", nome: "Receita", tipo: "numero", unidade: "R$" },
        { id: "ativo", nome: "Ativo", tipo: "booleano" },
        { id: "nota", nome: "Observação", tipo: "texto" },
      ],
    },
  ],
};
const serie: Grafico = {
  tipo: "linha",
  eixo: 1,
  valores: [2, 3],
  calculo: "soma",
  intervalo: "dia",
  titulo: "Volume & receita",
};
function exemplo(): Resultado {
  const s: Secao = {
    fonte: "leite",
    colunas: catalogo.fontes[0].campos.map((k) => ({ fonte: "leite", campo: k.id })),
    filtros: [{ indice: 0, op: "igual", valor: "001" }],
  };
  return {
    id: "teste",
    criadoEm: "2026-10-03T14:23:00Z",
    definicao: {
      versao: 1,
      nome: "Produção & receita",
      descricao: "",
      inicio: "2026-10-01",
      fim: "2026-10-02",
      secoes: [s],
    },
    tabelas: [
      {
        total: 2,
        avisos: ["Nota <origem>"],
        linhas: [
          ["001", "2026-10-01", 45.25, -135.75, true, "=1+2"],
          ["001", "2026-10-03T02:00:00Z", null, 0, false, "@nota </t>\u0001"],
        ],
      },
    ],
  };
}

function ler(r: Resultado, c = catalogo) {
  const zip = unzipSync(gerarExcel(c, r));
  return (caminho = "xl/worksheets/sheet1.xml") => {
    const doc = new DOMParser().parseFromString(strFromU8(zip[caminho]), "application/xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    return doc;
  };
}
const celula = (doc: Document, ref: string) => doc.querySelector(`c[r="${ref}"]`);

describe("Exportação .xlsx da central", () => {
  it("exibe frações de centavo nos custos unitários e médios sem mudar a escala do total", () => {
    const c = structuredClone(catalogo);
    const r = exemplo();
    for (const [i, id] of [[2, "unitario"], [4, "medio"]] as const) {
      c.fontes[0].campos[i] = { id, nome: id, tipo: "numero", unidade: "R$" };
      r.definicao.secoes[0].colunas[i].campo = id;
      r.tabelas[0].linhas[0][i] = 0.0005;
      r.tabelas[0].linhas[1][i] = 0;
    }
    const pasta = ler(r, c);
    const folha = pasta();
    const estilos = pasta("xl/styles.xml");
    function formato(ref: string) {
      const xf = estilos.querySelectorAll("cellXfs xf")[Number(celula(folha, ref)?.getAttribute("s"))];
      return estilos.querySelector(`numFmt[numFmtId="${xf.getAttribute("numFmtId")}"]`)?.getAttribute("formatCode");
    }
    for (const coluna of ["C", "E"]) {
      expect(celula(folha, coluna + "5")?.textContent).toBe("0.0005");
      expect(celula(folha, coluna + "6")?.textContent).toBe("0");
      expect(formato(coluna + "5")).toContain("0.00##");
    }
    expect(formato("D5")).toContain("0.00;");
  });

  it("preserva tipos editáveis, unidades, ausências e datas civis sem executar texto da origem", () => {
    const r = exemplo();
    r.definicao.secoes[0].colunas[5].titulo = '=HYPERLINK("URL")';
    const pasta = ler(r),
      folha = pasta();
    expect(folha.querySelector("pane")?.getAttribute("topLeftCell")).toBe("A5");
    expect(folha.querySelector("autoFilter")?.getAttribute("ref")).toBe("A4:F6");
    expect(folha.querySelector("sheetProtection, f, hyperlink")).toBeNull();
    expect(pasta("xl/workbook.xml").querySelector("workbookProtection")).toBeNull();
    expect(celula(folha, "A1")?.textContent).toBe("Produção & receita");
    expect(celula(folha, "A2")?.textContent).toContain("Fazenda A & B");
    expect(celula(folha, "A5")?.textContent).toBe("001");
    expect(celula(folha, "A5")?.getAttribute("t")).toBe("inlineStr");
    expect(celula(folha, "C5")?.querySelector("v")?.textContent).toBe("45.25");
    expect(celula(folha, "C6")).toBeNull();
    expect(celula(folha, "D5")?.textContent).toBe("-135.75");
    expect(celula(folha, "D6")?.textContent).toBe("0");
    expect(celula(folha, "E5")?.getAttribute("t")).toBe("b");
    expect(celula(folha, "E6")?.textContent).toBe("0");
    expect(celula(folha, "F4")?.getAttribute("t")).toBe("inlineStr");
    expect(celula(folha, "F5")?.textContent).toBe("=1+2");
    expect(celula(folha, "F6")?.textContent).toBe("@nota </t>�");
    const formato = (ref: string) => {
      const estilos = pasta("xl/styles.xml");
      const xf = estilos.querySelectorAll("cellXfs xf")[Number(celula(folha, ref)?.getAttribute("s"))];
      return estilos
        .querySelector(`numFmt[numFmtId="${xf.getAttribute("numFmtId")}"]`)
        ?.getAttribute("formatCode");
    };
    expect(formato("D5")).toContain("R$");
    expect(formato("B5")).toBe("dd/mm/yyyy");
    expect(formato("B6")).toBe("dd/mm/yyyy hh:mm:ss");
    const dataBase = Date.UTC(2026, 9, 1) / 86400000 + 25569;
    expect(Number(celula(folha, "B5")?.textContent)).toBe(dataBase);
    expect(Number(celula(folha, "B6")?.textContent)).toBeCloseTo(dataBase + 1 + 23 / 24, 8);
    expect(folha.documentElement.textContent).toContain("Brinco · é igual a 001");
    expect(folha.documentElement.textContent).toContain("Nota <origem>");
  });
  it("não desloca uma data inválida nem converte identificadores semelhantes a datas", () => {
    const r = exemplo();
    r.tabelas[0].linhas[0].splice(0, 2, "2026-02-01", "31/04/2026");
    r.tabelas[0].linhas[1][1] = "2024-02-29";
    const folha = ler(r)();
    expect(celula(folha, "A5")?.textContent).toBe("2026-02-01");
    expect(celula(folha, "B5")?.textContent).toBe("31/04/2026");
    expect(Number(celula(folha, "B6")?.textContent)).toBe(Date.UTC(2024, 1, 29) / 86400000 + 25569);
  });
  it("mantém as seções em abas distintas e os totais calculados na emissão", () => {
    const r = exemplo();
    r.definicao.secoes.push(r.definicao.secoes[0]);
    r.tabelas.push({ ...r.tabelas[0], fazenda: true, somas: [{ indice: 2, valor: 1234.56 }] });
    const pasta = ler(r);
    const abas = [...pasta("xl/workbook.xml").querySelectorAll("sheet")].map((s) => s.getAttribute("name")!);
    expect(new Set(abas).size).toBe(2);
    expect(abas.every((n) => n.length <= 31 && !/[\\/*?:\[\]']/.test(n))).toBe(true);
    const segunda = pasta("xl/worksheets/sheet2.xml");
    expect(celula(segunda, "A2")?.textContent).toContain("Toda a fazenda");
    expect(segunda.documentElement.textContent).not.toContain("Fazenda A & B");
    expect(segunda.documentElement.textContent).toContain("1234.56");
  });
  it("produz gráficos nativos com referências somente aos resumos e lacunas sem zeros inventados", () => {
    const r = exemplo();
    r.definicao.secoes[0].graficos = [serie, { ...serie, tipo: "coluna" }, { ...serie, tipo: "area" }];
    r.tabelas[0].graficos = r.definicao.secoes[0].graficos.map(() => ({
      semEixo: 0,
      pontos: [
        { rotulo: "01/10/2026", valores: [45.25, -135.75] },
        { rotulo: "02/10/2026", valores: [null, 0] },
      ],
    }));
    const pasta = ler(r);
    const resumo = pasta("xl/worksheets/sheet2.xml");
    expect(resumo.querySelector("drawing")).toBeTruthy();
    expect(pasta("xl/drawings/drawing1.xml").getElementsByTagName("xdr:oneCellAnchor")).toHaveLength(3);
    for (const [i, tipo] of ["lineChart", "barChart", "areaChart"].entries()) {
      const grafico = pasta(`xl/charts/chart${i + 1}.xml`);
      expect(grafico.getElementsByTagName("c:" + tipo)).toHaveLength(1);
      const series = grafico.getElementsByTagName("c:ser");
      expect(series).toHaveLength(2);
      expect(series[0].getElementsByTagName("c:numCache")[0].getElementsByTagName("c:pt")).toHaveLength(1);
      expect(series[1].getElementsByTagName("c:numCache")[0].getElementsByTagName("c:pt")).toHaveLength(2);
      const campos = series[0].getElementsByTagName("c:f");
      expect(campos[2].textContent).toMatch(/^'Gráficos'!\$B\$\d+:\$B\$\d+$/);
      const ref = campos[2].textContent!.split("!")[1].split(":")[0].replaceAll("$", "");
      expect(celula(resumo, ref)?.textContent).toBe("45.25");
    }
  });
  it("sinaliza um ponto entre lacunas em linhas e áreas longas", () => {
    const r = exemplo();
    r.definicao.secoes[0].graficos = [serie, { ...serie, tipo: "area" }];
    r.tabelas[0].graficos = r.definicao.secoes[0].graficos.map(() => ({
      semEixo: 0,
      pontos: Array.from({ length: 41 }, (_, i) => ({ rotulo: String(i), valores: [i === 20 ? 42 : null, i] })),
    }));
    const pasta = ler(r);
    const simbolos = pasta("xl/charts/chart1.xml").getElementsByTagName("c:symbol");
    expect([...simbolos].map((s) => s.getAttribute("val"))).toEqual(["circle", "none"]);
    const pontos = pasta("xl/charts/chart2.xml").getElementsByTagName("c:dLbl");
    expect(pontos).toHaveLength(1);
    expect(pontos[0].getElementsByTagName("c:idx")[0].getAttribute("val")).toBe("20");
  });
  it("mantém o aviso quando todos os valores do eixo estão ausentes", () => {
    const r = exemplo();
    r.definicao.secoes[0].graficos = [serie];
    r.tabelas[0].graficos = [{ semEixo: 2, pontos: [] }];
    const pasta = ler(r);
    const resumo = pasta("xl/worksheets/sheet2.xml");
    expect(resumo.documentElement.textContent).toContain("2 registros sem Dia");
    expect(resumo.querySelector("drawing")).toBeNull();
    expect(pasta("[Content_Types].xml").querySelector('Override[PartName*="/drawings/"]')).toBeNull();
  });
  it("compacta em blocos sem perder células após Z", () => {
    const r = exemplo(),
      s = r.definicao.secoes[0],
      t = r.tabelas[0];
    s.colunas = Array.from({ length: 28 }, () => s.colunas[2]);
    t.total = 150;
    t.linhas = Array.from({ length: t.total }, (_, i) => s.colunas.map((_, j) => i + j));
    const folha = ler(r)();
    expect(celula(folha, "AB154")?.textContent).toBe("176");
    expect(folha.querySelector("autoFilter")?.getAttribute("ref")).toBe("A4:AB154");
  });
  it("recusa páginas parciais e textos maiores do que o limite de uma célula", () => {
    const r = exemplo();
    r.tabelas[0].total = 10;
    expect(() => gerarExcel(catalogo, r)).toThrow("incompleta");
    r.tabelas[0].total = 2;
    r.tabelas[0].linhas[0][5] = "x".repeat(32768);
    expect(() => gerarExcel(catalogo, r)).toThrow("32.767");
  });
});
