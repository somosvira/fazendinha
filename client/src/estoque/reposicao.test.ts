import { describe, expect, it } from "vitest";
import type { SaldoDTO } from "./api";
import {
  hrefFichaDaReposicaoEstoque, hrefReposicaoEstoque, lerOrigemReposicaoEstoque, lerSitioFichaReposicao,
} from "./navegacao";
import { avaliarReposicaoEstoque, filtrarReposicao, listarReposicao } from "./reposicao";
import { gerarPdfReposicao } from "./reposicao-pdf";

const saldo = (alteracoes: Partial<SaldoDTO> = {}): SaldoDTO => ({
  produtoId: "luvas", nome: "Luvas de proteção", apresentacao: "Caixa de 100 unidades",
  materialGeneticoId: null, categoria: null, unidade: "UN", centrosCusto: [],
  saldo: 50, custoMedio: null, valor: null, abaixoMinimo: false,
  minimoEstoque: 100, avisoReposicao: 200, controlePorCaixa: true, fatorCaixa: "100", temMovimentacao: true,
  ...alteracoes,
});

describe("Reposição de estoque", () => {
  it("distingue caixa parcial, saldo negativo e zero com histórico", () => {
    const produto = saldo({ minimoEstoque: null, avisoReposicao: null });
    expect(avaliarReposicaoEstoque(produto, { saldo: 40 }, true)).toMatchObject({
      rotulo: "Sem caixa inteira", disponivel: "40 un", motivo: "A quantidade disponível por lote não completa uma embalagem.",
    });
    expect(avaliarReposicaoEstoque(produto, { saldo: -20 }, true)).toMatchObject({ situacao: "negativo", disponivel: "-20 un" });
    expect(avaliarReposicaoEstoque(produto, { saldo: 0 }, true)).toMatchObject({ rotulo: "Sem caixas disponíveis", disponivel: "0 caixas", minimo: "Sem mínimo" });
    expect(avaliarReposicaoEstoque(produto, { saldo: 0 }, false)).toBeNull();
    expect(avaliarReposicaoEstoque(saldo({ fatorCaixa: "3" }), { saldo: 4 }, true)?.disponivel).toBe("1 caixa + 1 un");
    expect(listarReposicao([saldo({ saldo: 0, temMovimentacao: undefined })], undefined, String)).toHaveLength(0);
  });

  it("usa os inteiros por lote e preserva o físico, o vencido e a disponibilidade mediante ciência", () => {
    const linhas = listarReposicao([saldo({
      saldo: 300, saldoDisponivel: 0, saldoVencido: 100, saldoValidadeDesconhecida: 100, saldoComCiencia: 100,
      minimoEstoque: null, avisoReposicao: null,
    })], undefined, String);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      disponivel: "0 caixas",
      situacao: "semCaixaInteira",
      detalhesDisponibilidade: [
        "Saldo físico: 300 un", "Vencido: 100 un", "Validade desconhecida: 100 un", "Disponível com ciência: 1 caixa",
      ],
    });
    expect(listarReposicao([saldo({
      saldo: 500, saldoDisponivel: 0, saldoVencido: 500, controlePorCaixa: true, permiteFracionamento: true,
      unidade: "ML", unidadePrincipal: "BASE", minimoEstoque: null, avisoReposicao: null,
    })], undefined, String)[0]).toMatchObject({
      disponivel: "0 mL", situacao: "zerado", detalhesDisponibilidade: ["Saldo físico: 500 mL", "Vencido: 500 mL"],
    });
  });

  it("mantém o saldo fracionável utilizável abaixo de uma embalagem", () => {
    const produto = saldo({ unidade: "ML", unidadePrincipal: "BASE", permiteFracionamento: true, rotuloRetirada: "frasco", minimoEstoque: 20, avisoReposicao: 40 });
    expect(avaliarReposicaoEstoque(produto, { saldo: 80 }, true)).toBeNull();
    expect(avaliarReposicaoEstoque(produto, { saldo: 15 }, true)).toMatchObject({ situacao: "abaixo", disponivel: "15 mL" });
  });

  it("considera mínimo e limite do aviso em caixas ou na unidade física", () => {
    expect(avaliarReposicaoEstoque(saldo(), { saldo: 100 }, true)).toMatchObject({ situacao: "minimo", disponivel: "1 caixa" });
    expect(avaliarReposicaoEstoque(saldo(), { saldo: 200 }, true)).toMatchObject({ situacao: "proximo", disponivel: "2 caixas" });
    expect(avaliarReposicaoEstoque(saldo(), { saldo: 201 }, true)).toBeNull();
    const ordinario = saldo({ controlePorCaixa: false, unidade: "KG", minimoEstoque: 50, avisoReposicao: 60 });
    expect(avaliarReposicaoEstoque(ordinario, { saldo: 49 }, true)).toMatchObject({ situacao: "abaixo", motivo: "1 kg abaixo do mínimo definido." });
    expect(avaliarReposicaoEstoque(ordinario, { saldo: 60 }, true)).toMatchObject({ situacao: "proximo", disponivel: "60 kg" });
    expect(avaliarReposicaoEstoque({ ...ordinario, minimoEstoque: null }, { saldo: 60 }, true)).toMatchObject({ rotulo: "Na faixa de aviso", minimo: "Sem mínimo" });
  });

  it("usa o saldo de cada sítio e seleciona somente linhas que atendem ao filtro", () => {
    const linhas = listarReposicao([saldo({
      saldo: 1020, saldoDisponivel: 920, porSitioReposicao: [
        { propriedadeId: 1, saldo: 100, saldoDisponivel: 0, saldoVencido: 100 },
        { propriedadeId: 2, saldo: 800 },
        { propriedadeId: 3, saldo: 120 },
      ],
    })], undefined, id => ({ 1: "Sede", 2: "Pasto", 3: "Lagoa" } as Record<number, string>)[id] ?? "");
    expect(linhas.map(linha => linha.sitio)).toEqual(["Sede", "Lagoa"]);
    expect(filtrarReposicao(linhas, "agora").map(linha => linha.propriedadeId)).toEqual([1]);
    expect(filtrarReposicao(linhas, "proximos").map(linha => linha.propriedadeId)).toEqual([3]);
    expect(listarReposicao([saldo({ porSitioReposicao: [], saldo: 0, temMovimentacao: false })], undefined, String)).toEqual([]);
  });

  it("preserva filtro, sítio, produto e página no retorno da ficha", () => {
    const recorte = { filtro: "proximos" as const, produtoId: "A&B", propriedadeId: 15, pagina: 2 };
    const url = new URL(hrefFichaDaReposicaoEstoque("A&B", 15, recorte), "http://localhost");
    expect(url.pathname).toBe("/estoque/produtos/A%26B");
    expect(lerOrigemReposicaoEstoque(url.search)).toBe(hrefReposicaoEstoque(recorte));
    expect(lerSitioFichaReposicao(url.search)).toBe(15);
    expect(lerSitioFichaReposicao("?origem=reposicao&sitioProduto=2147483648")).toBeUndefined();
    expect(lerOrigemReposicaoEstoque("?origem=reposicao&filtro=foo")).toBe("/estoque?aba=reposicao");
  });

  it("gera um PDF vetorial em mais de uma página", () => {
    const linhas = listarReposicao(Array.from({ length: 45 }, (_, i) => saldo({
      produtoId: String(i), nome: `Ração ${i + 1}`, apresentacao: "Embalagem para proteção e aplicação",
      custoMedio: 999.99, valor: 999.99,
    })), 1, String);
    const pdf = gerarPdfReposicao({ itens: linhas, escopo: "Sítio São João", recorte: "Repor agora", data: "2026-12-09" });
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(pdf.output().startsWith("%PDF-")).toBe(true);
  });
});
