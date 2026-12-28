import { unzlibSync } from "fflate";
import type { jsPDF, jsPDFOptions } from "jspdf";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportarCalendarioSanitario } from "./calendario-pdf";
import type { ConsultaProgramacoes, EventoProgramacao } from "./programacoes-api";

// O jsPDF real gera o documento em memória. Interceptar só o download evita
// escrever arquivos e permite testar a exportação sem DOM nem canvas.
const salvar = vi.hoisted(() => vi.fn<(nome: string, pdf: jsPDF) => Promise<void>>());
vi.mock("jspdf", async importar => {
  const { jsPDF } = await importar<typeof import("jspdf")>();
  return {
    jsPDF: function (opcoes: jsPDFOptions) {
      const pdf = new jsPDF(opcoes);
      return Object.assign(pdf, { save: (nome: string) => salvar(nome, pdf) });
    },
  };
});

function dados(qtd = 1): ConsultaProgramacoes {
  const eventos = Array.from({ length: qtd }, (_, i) => ({
    id: `e${i}`, programacaoId: `p${i}`, nome: `Cuidado${i + 1}`,
    publico: { criterioPendente: "Público a conferir" }, mes: 11,
  } as EventoProgramacao));
  return {
    ano: 2026, mes: null,
    meta: { ano: 2026, escopo: "autorizado", sitios: [{ id: 1, nome: "Sítio autorizado" }], completo: true, filtros: null },
    itens: eventos.slice(0, 100),
    meses: Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, eventos: i === 10 ? eventos : [], total: i === 10 ? qtd : 0 })),
    total: qtd, pagina: 1, tamanho: 100,
  };
}

async function paginas(consulta: ConsultaProgramacoes) {
  await exportarCalendarioSanitario(consulta);
  expect(salvar).toHaveBeenCalledOnce();
  const [nome, pdf] = salvar.mock.calls[0];
  expect(nome).toBe("agenda-sanidade-2026.pdf");
  expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(297, 1);
  expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(210, 1);
  const bytes = new Uint8Array(pdf.output("arraybuffer"));
  const leitor = new TextDecoder("latin1");
  const arquivo = leitor.decode(bytes);
  expect(arquivo.startsWith("%PDF-")).toBe(true);
  expect(arquivo).not.toContain("/Subtype /Image");
  const textos = Array.from(arquivo.matchAll(/\/Length (\d+)\n\/Filter \/FlateDecode\n>>\nstream\n/g), m => {
    const inicio = m.index! + m[0].length;
    return leitor.decode(unzlibSync(bytes.slice(inicio, inicio + Number(m[1]))));
  });
  expect(textos).toHaveLength(pdf.getNumberOfPages());
  return textos;
}

beforeEach(() => { salvar.mockReset().mockResolvedValue(undefined); });

describe("PDF anual vetorial da Agenda de Sanidade", () => {
  it("identifica o sítio e mostra cada atividade uma vez, marcando somente os meses previstos", async () => {
    const consulta = dados();
    consulta.meses[0] = { mes: 1, eventos: [{ ...consulta.itens[0], id: "janeiro", mes: 1 }], total: 1 };
    consulta.total++;
    const [pagina] = await paginas(consulta);
    expect(pagina).toContain("Sítio autorizado");
    expect(pagina).toContain("Público a conferir");
    expect(pagina.match(/\(Cuidado1\)/g)).toHaveLength(1);
    expect(pagina.match(/\(X\)/g)).toHaveLength(2);
  });

  it("inclui a matriz além da primeira centena e repete cabeçalhos, legenda e paginação", async () => {
    const textos = await paginas(dados(151));
    expect(textos.length).toBeGreaterThan(1);
    expect(textos.at(-1)).toContain("Cuidado151");
    for (const [i, texto] of textos.entries()) {
      expect(texto).toContain("Atividade / público");
      expect(texto).toContain("(Nov)");
      expect(texto).toContain("X indica mês programado");
      expect(texto).toContain(`(${i + 1} / ${textos.length})`);
    }
  });

  it("continua um público extenso em outra página sem cortar a tabela", async () => {
    const consulta = dados();
    consulta.itens[0].publico.criterioPendente = "Critério de seleção ".repeat(220) + "FIM";
    const textos = await paginas(consulta);
    expect(textos.length).toBeGreaterThan(1);
    expect(textos.at(-1)).toContain("FIM");
    for (const texto of textos) {
      expect(texto).toContain("(X)");
      const caixas = Array.from(texto.matchAll(/([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) re\b/g));
      expect(caixas.length).toBeGreaterThan(0);
      for (const [, , y, , altura] of caixas) {
        // As coordenadas do arquivo PDF crescem de baixo para cima, em pontos.
        expect(Number(y) + Number(altura)).toBeGreaterThan(0);
        expect(Number(y)).toBeLessThan(596);
      }
    }
  });

  it("recusa consulta parcial antes de salvar e propaga falha de gravação", async () => {
    await expect(exportarCalendarioSanitario({ ...dados(), mes: 11 })).rejects.toThrow("anual completa");
    expect(salvar).not.toHaveBeenCalled();
    salvar.mockRejectedValueOnce(new Error("Motor indisponível"));
    await expect(exportarCalendarioSanitario(dados())).rejects.toThrow("Motor indisponível");
    expect(salvar).toHaveBeenCalledOnce();
  });
});
