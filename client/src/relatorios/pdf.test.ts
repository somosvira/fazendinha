import { unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { textoCSV, type Catalogo, type Grafico, type Resultado, type Valor } from "./dados";
import { gerarPdf } from "./pdf";

const c: Catalogo = {
  propriedadeId: 3,
  sitios: [{ id: 3, nome: "Sítio das Flores" }],
  podeExportar: true,
  salvos: [],
  emissoes: [],
  modelos: [],
  fontes: [
    {
      id: "producao",
      nome: "Produção por dia",
      linha: "Um dia por linha",
      eixo: "Leite",
      temData: true,
      porAnimal: false,
      padrao: ["data", "litros"],
      campos: [
        { id: "data", nome: "Data", tipo: "data" },
        { id: "litros", nome: "Volume", tipo: "numero", unidade: "L" },
        { id: "lote", nome: "Lote" },
        { id: "preco", nome: "Preço", tipo: "numero", unidade: "R$" },
      ],
    },
  ],
};
function resultado(linhas: Valor[][]): Resultado {
  return {
    id: "a",
    criadoEm: "2026-12-24T01:10:00Z",
    definicao: {
      versao: 1,
      nome: "Relatório de produção",
      descricao: "",
      inicio: "2026-10-20",
      fim: "2026-11-30",
      secoes: [
        {
          fonte: "producao",
          colunas: c.fontes[0].campos.map(({ id }) => ({ fonte: "producao", campo: id })),
          filtros: [{ indice: 1, op: "maiorIgual", valor: "0" }],
        },
      ],
    },
    tabelas: [{ total: linhas.length, linhas, avisos: ["Observação sobre o registro."] }],
  };
}

// Os textos são objetos PDF pesquisáveis. Descomprimir as páginas geradas pelo
// jsPDF permite inspecionar a saída real do módulo sem executar um navegador.
function paginas(r: Resultado, catalogo = c) {
  const bytes = gerarPdf(catalogo, r);
  const decodificador = new TextDecoder("latin1");
  const pdf = decodificador.decode(bytes);
  expect(pdf.startsWith("%PDF-")).toBe(true);
  expect(pdf).not.toContain("/Subtype /Image");
  const texto: string[] = [];
  for (const m of pdf.matchAll(/\/Length (\d+)\n\/Filter \/FlateDecode\n>>\nstream\n/g)) {
    const inicio = m.index! + m[0].length;
    texto.push(
      decodificador.decode(unzlibSync(bytes.slice(inicio, inicio + Number(m[1])))).replace(/\\([()])/g, "$1"),
    );
  }
  expect(texto.length).toBeGreaterThan(0);
  return texto;
}
describe("Relatório em PDF", () => {
  it("preserva as quatro casas dos resultados e do custo unitário no PDF e no CSV", () => {
    const catalogo = structuredClone(c);
    catalogo.fontes[0].campos = [
      { id: "resultado", nome: "Resultado", tipo: "texto" },
      { id: "unitario", nome: "Custo unitário", tipo: "numero", unidade: "R$" },
      { id: "medio", nome: "Custo médio", tipo: "numero", unidade: "R$" },
      { id: "valor", nome: "Total", tipo: "numero", unidade: "R$" },
    ];
    const r = resultado([[7.1253, 0.0005, 1.1234, 10], [7.1254, 0, 0, 0]]);
    r.definicao.secoes[0].colunas = catalogo.fontes[0].campos.map(({ id }) => ({ fonte: "producao", campo: id }));
    r.definicao.secoes[0].filtros = [];
    const [doc] = paginas(r, catalogo);
    for (const texto of ["7,1253", "7,1254", "R$ 0,0005", "R$ 1,1234", "R$ 0,00", "R$ 10,00"])
      expect(doc).toContain(texto);
    expect(textoCSV(catalogo, r)).toContain('"7,1253";"0,0005";"1,1234";"10"');
  });

  it("inclui o recorte, a emissão no horário da fazenda, unidades e totais do resultado inteiro", () => {
    const r = resultado([
      ["2026-11-08", 100.25, "001", 1220.5],
      ["2026-11-09", 0, "002", null],
    ]);
    r.tabelas[0].somas = [{ indice: 1, valor: 100.25 }];
    r.definicao.secoes[0].colunas[3].titulo = "Valor";
    const csv = textoCSV(c, r);
    expect(csv).toContain("23/12/2026, 22:10:00");
    expect(csv).toContain('"Valor (R$)"');
    const [doc] = paginas(r);
    for (const s of [
      "Relatório de produção",
      "Sítio das Flores",
      "20/10/2026 a 30/11/2026",
      "23/12/2026, 22:10",
      "Volume (L) · maior ou igual 0",
      "08/11/2026",
      "Valor (R$)",
      "001",
      "R$ 1.220,50",
      "Total sem repetir animais · Volume (L) · 100,25",
      "Observação sobre o registro.",
      "Página 1 de 1",
    ])
      expect(doc).toContain(s);
  });
  it("recusa a prévia quando há mais linhas na emissão", () => {
    const r = resultado([]);
    r.tabelas[0].total = 25;
    expect(() => gerarPdf(c, r)).toThrow(/incompleto/);
  });
  it.each([
    [100_000, 4],
    [500, 200],
  ])("impede um PDF grande demais antes de ler a primeira célula (%i linhas e %i colunas)", (linhas, colunas) => {
    const linha = Array<Valor>(colunas);
    Object.defineProperty(linha, 0, {
      get() {
        throw new Error("Tentou formatar a primeira célula.");
      },
    });
    const r = resultado(Array<Valor[]>(linhas).fill(linha));
    const s = r.definicao.secoes[0];
    s.colunas = Array.from({ length: colunas }, (_, i) => s.colunas[i % s.colunas.length]);
    expect(() => gerarPdf(c, r)).toThrow(/500 páginas.*Excel/);
  });
  it("interrompe a geração sem devolver páginas parciais quando as quebras excedem o limite", () => {
    const linha: Valor[] = ["2026-11-01", 12, "Começo" + "\n".repeat(360) + "Fim", 4];
    expect(() => gerarPdf(c, resultado(Array<Valor[]>(85).fill(linha)))).toThrow(/500 páginas.*Excel/);
  });
  it("preserva o fim de uma anotação maior que o bloco usado para medir texto", () => {
    const r = resultado([["2026-11-01", 12, "Começo " + "mês ".repeat(4300) + "Encerramento", 4]]);
    const doc = paginas(r).join("");
    expect(doc).toContain("Começo");
    expect(doc).toContain("Encerramento");
  });
  it("distingue uma seção da fazenda sem registros de outra com dados do sítio", () => {
    const r = resultado([]);
    r.tabelas[0].fazenda = true;
    r.definicao.secoes.push({ ...r.definicao.secoes[0] });
    r.tabelas.push({ linhas: [["2026-11-09", 82, "Recanto", 14.2]], total: 1, avisos: [] });
    const [primeira, segunda] = paginas(r);
    expect(primeira).toContain("Toda a fazenda");
    expect(primeira).not.toContain("Sítio das Flores");
    expect(primeira).toContain("Nenhum registro");
    expect(segunda).toContain("Sítio das Flores");
    expect(segunda).toContain("Seção 2 de 2");
    expect(segunda).toContain("Recanto");
  });
  it("repete a identificação das linhas e os cabeçalhos ao dividir tabelas largas e observações extensas", () => {
    const linha: Valor[] = ["2026-11-19", 40, "Sentinela " + "Texto longo. ".repeat(350) + "Finalizado", 14.5];
    const r = resultado([
      [...linha, ...linha, ...linha],
      ["2026-11-20", 2, "Segunda", 18, 0, 0, "", 0, 0, 0, "", 8066.05],
    ]);
    const s = r.definicao.secoes[0];
    s.colunas = [...s.colunas, ...s.colunas, ...s.colunas];
    const folhas = paginas(r);
    expect(folhas.length).toBeGreaterThan(3);
    expect(folhas[0]).toContain("Parte 1 de 2");
    expect(folhas.filter((l) => l.includes("Parte 2 de 2")).join("")).toContain("19/11/2026");
    expect(folhas.join("")).toContain("R$ 8.066,05");
    expect(folhas.join("").match(/Finalizado/g)).toHaveLength(3);
    folhas.forEach((p, i) => expect(p).toContain(`Página ${i + 1} de ${folhas.length}`));
  });
  it.each(["linha", "coluna", "area"] as Grafico["tipo"][])(
    "gera gráfico vetorial de %s com valores negativos, ausências e legendas",
    (tipo) => {
      const r = resultado([["2026-11-05", 0, "Lote A", 32]]);
      r.definicao.secoes[0].graficos = [
        { tipo, eixo: 0, valores: [1], titulo: "Leite por turno", calculo: "media", intervalo: "mes" },
      ];
      r.tabelas[0].graficos = [
        {
          semEixo: 1,
          pontos: [-60, -30, 0, null, 90, 60].map((v, i) => ({ rotulo: `MÊS ${i + 1}`, valores: [v] })),
        },
      ];
      const doc = paginas(r).join("");
      expect(doc).toContain("Leite por turno");
      expect(doc).toContain("MÊS 1");
      expect(doc).toContain("MÊS 6");
      expect(doc).toContain("1 registro sem Data.");
      expect(doc).not.toMatch(/Infinity|NaN/);
    },
  );
  it("divide séries longas em partes com a mesma escala, sem perder as extremidades", () => {
    const r = resultado([]);
    r.definicao.secoes[0].graficos = [
      { tipo: "coluna", eixo: 2, valores: [1], calculo: "soma", titulo: "Produção por setor" },
    ];
    const pontos = Array.from({ length: 100 }, (_, i) => ({
      rotulo: "Setor " + (i + 1),
      valores: [i === 0 ? 500 : 0],
    }));
    r.tabelas[0].graficos = [{ pontos, semEixo: 0 }];
    const doc = paginas(r).join("");
    expect(doc).toContain("Setor 1)");
    expect(doc).toContain("Setor 100)");
    expect(doc.match(/Produção por setor · Parte/g)).toHaveLength(3);
    expect(doc.match(/\(600\)/g)).toHaveLength(3);
    expect(doc).not.toMatch(/Infinity|NaN/);
  });
  it("usa escala inteira nas contagens pequenas e mantém decimais para medidas", () => {
    const r = resultado([]);
    const g: Grafico = { tipo: "linha", eixo: 2, valores: [1], calculo: "contagem" };
    r.definicao.secoes[0].graficos = [g];
    r.tabelas[0].graficos = [
      {
        pontos: [
          { rotulo: "A", valores: [0] },
          { rotulo: "B", valores: [1] },
        ],
        semEixo: 0,
      },
    ];
    const doc = paginas(r)[0];
    expect(doc).toContain("(0)");
    expect(doc).toContain("(1)");
    expect(doc).not.toMatch(/\(0,\d+\)/);
    g.calculo = "media";
    expect(paginas(r)[0]).toContain("(0,25)");
  });
  it("avisa quando nenhum ponto tem valores e não inventa uma curva em zero", () => {
    const r = resultado([]);
    r.definicao.secoes[0].graficos = [{ tipo: "linha", eixo: 0, valores: [1], calculo: "soma" }];
    r.tabelas[0].graficos = [{ pontos: [{ rotulo: "julho", valores: [null] }], semEixo: 0 }];
    expect(paginas(r)[0]).toContain("Sem valores para representar neste gráfico.");
  });
});
