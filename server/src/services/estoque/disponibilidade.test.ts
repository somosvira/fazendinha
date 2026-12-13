import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { resumirDisponibilidadeProduto } from "./disponibilidade.js";

const decimal = (n: Prisma.Decimal.Value) => new Prisma.Decimal(n);
const produto = { id: "produto", unidade: "ML", rastrearPartidas: true } as const;
const produtoFrasco = { ...produto, controlePorCaixa: true, conteudoEmbalagem: decimal(100), unidadeConteudoEmbalagem: "ML" } as const;
const data = new Date("2026-10-03");
const escopo = { modo: "POR_SITIO", propriedadeId: null, principal: 1, data } as const;

function movimento(quantidade: number, propriedadeId: number | null = 1, dia = data) {
  return { tipo: "ENTRADA" as const, quantidade: decimal(quantidade), propriedadeId, data: dia };
}

function lote(partidaId: string, saldo: number, validade: Date | null = data, propriedadeId = 1, saldoValorizado = saldo) {
  return { produtoId: produto.id, partidaId, propriedadeId, validade, saldo: decimal(saldo), saldoValorizado: decimal(saldoValorizado) };
}

describe("disponibilidade do estoque", () => {
  it("separa físico, vencido e quantidade que depende da ciência", () => {
    const lotes = [lote("vencido", 400, new Date("2026-10-02")), lote("vence hoje", 100), lote("validade desconhecida", 35, null)];
    const resumo = resumirDisponibilidadeProduto(produto, [movimento(535)], lotes, escopo, decimal(535));
    expect(resumo.saldoFisico.toNumber()).toBe(535);
    expect(resumo).toMatchObject({ saldoDisponivel: 100, saldoVencido: 400, saldoValidadeDesconhecida: 35, saldoComCiencia: 135 });
    expect(resumo.porSitioReposicao).toMatchObject([{ propriedadeId: 1, saldo: 535, saldoDisponivel: 100 }]);
  });

  it.each([false, true])("só conta embalagens inteiras de um lote mesmo com fracionamento %s", permiteFracionamento => {
    const lotes = [lote("A", 60), lote("B", 40, new Date("2026-10-04")), lote("C", 140, null)];
    const resumo = resumirDisponibilidadeProduto({ ...produtoFrasco, permiteFracionamento }, [movimento(240)], lotes, escopo, decimal(240));
    expect(resumo).toMatchObject({
      saldoDisponivel: permiteFracionamento ? 100 : 0,
      saldoComCiencia: permiteFracionamento ? 240 : 100,
      saldoValidadeDesconhecida: 140,
      embalagensDisponiveis: 0, embalagensComCiencia: 1,
    });
  });

  it("separa sítios no consolidado e agrupa a origem legada no principal", () => {
    const lotes = [lote("A", 60), lote("A", 40, data, 2)];
    const resumo = resumirDisponibilidadeProduto(produtoFrasco, [movimento(60, null), movimento(40, 2)], lotes, escopo, decimal(100));
    expect(resumo).toMatchObject({ saldoDisponivel: 0, embalagensDisponiveis: 0, porSitioReposicao: [
      { propriedadeId: 1, saldo: 60, saldoDisponivel: 0 },
      { propriedadeId: 2, saldo: 40, saldoDisponivel: 0 },
    ] });
    const saldoComum = lote("A", 100);
    const compartilhado = resumirDisponibilidadeProduto(produtoFrasco, [movimento(60, 1), movimento(40, 2)], [saldoComum], { ...escopo, modo: "UNICO" }, decimal(100));
    expect(compartilhado).toMatchObject({ saldoDisponivel: 100, embalagensDisponiveis: 1 });
  });

  it("usa o dia civil para contagem e disponibilidade, mesmo com registro futuro legado", () => {
    const resumo = resumirDisponibilidadeProduto({ ...produto, rastrearPartidas: false },
      [movimento(10), movimento(20, 1, new Date("2026-10-04"))], [], escopo, decimal(30));
    expect(resumo.saldoFisico.toNumber()).toBe(10);
    expect(resumo).toMatchObject({ saldoParaContagem: 10, saldoDisponivel: 10, ajustePositivoTemLastro: false,
      porSitioReposicao: [{ propriedadeId: 1, saldoParaContagem: 10, saldo: 10 }],
    });
  });

  it("expõe o lastro por lote sem valores, mesmo se o total aparenta estar conciliado", () => {
    const lotes = [lote("aberto", 10), lote("sem-lastro", 10, null, 1, 0)];
    expect(resumirDisponibilidadeProduto(produto, [movimento(20)], lotes, escopo, decimal(20))).toMatchObject({
      ajustePositivoTemLastro: false, validadesComLastroParaAjuste: ["2026-10-03"],
    });
  });
});
