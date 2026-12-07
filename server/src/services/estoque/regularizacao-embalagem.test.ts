import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import { transacaoEstoque } from "./transacao.js";
import {
  converterEmbalagemConferida, entradaRegularizacaoEmbalagem, regularizarEmbalagemTx, unidadeRegularizacaoEmbalagem,
} from "./regularizacao-embalagem.js";
import { coberturaSaldoTx, planejarSaidaTx, registrarEntradaValorizadaTx, travarValorizacaoTx } from "./valorizacao.js";

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const dadosTecnicos = {
  referencia: "Conferência da nota e do lote",
  evidencia: "Nota e contagem confirmam o conteúdo de todas as unidades presentes.",
  usuarioId: null,
  autorTecnico: { execucao: "Teste de reclassificação", origem: "Fixture do Estoque" },
};

describe("regularização de embalagem", () => {
  it("preserva a unidade de estoque já física e preserva os produtos em doses", () => {
    expect(unidadeRegularizacaoEmbalagem("KG", "G")).toBe("KG");
    expect(unidadeRegularizacaoEmbalagem("L", "ML")).toBe("L");
    expect(unidadeRegularizacaoEmbalagem("DOSE", "DOSE")).toBe("DOSE");
    expect(unidadeRegularizacaoEmbalagem("DOSE", "ML")).toBeNull();
    expect(unidadeRegularizacaoEmbalagem("UN", "DOSE")).toBeNull();
    expect(unidadeRegularizacaoEmbalagem("UN", "L")).toBe("ML");
    expect(unidadeRegularizacaoEmbalagem("SC", "KG")).toBe("G");
  });

  it("converte sem arredondar a quantidade nem perder a precisão da base", () => {
    expect(converterEmbalagemConferida(D(4), D(100)).toString()).toBe("400");
    expect(() => converterEmbalagemConferida(D("0.001"), D("0.01"))).toThrow(/precisão/);
    expect(() => converterEmbalagemConferida(D("999999999.999"), D(100))).toThrow(/limite/);
  });

  it("exige autoria técnica identificável ao registrar sem atribuir a pessoa", () => {
    const entrada = { produtoId: "fixture", unidadeAnterior: "UN", conteudo: "100", unidadeConteudo: "ML", data: "2026-12-07", ...dadosTecnicos };
    expect(entradaRegularizacaoEmbalagem.safeParse(entrada).success).toBe(true);
    expect(entradaRegularizacaoEmbalagem.safeParse({ ...entrada, autorTecnico: undefined }).success).toBe(false);
    expect(entradaRegularizacaoEmbalagem.safeParse({ ...entrada, usuarioId: 42 }).success).toBe(false);
  });
});

const testeComBanco = process.env.PECUARIA_DB_INTEGRATION === "1" ? it : it.skip;
testeComBanco.each([false, true])("reconcilia 4 frascos, 400 mL e R$ 408 no razão do estoque (lote: %s)", async rastrearPartidas => {
  exigirBancoIntegracaoPecuaria();
  const desfazerFixture = new Error("Fim da fixture, reverter a transação.");
  await expect(transacaoEstoque(async tx => {
    const marca = randomUUID();
    const destino = "banco-ci-estoque";
    const data = new Date(new Date().toISOString().slice(0, 10));
    const sitio = await tx.propriedade.create({ data: { nome: `Conversão embalagem ${marca}` } });
    const produto = await tx.produto.create({ data: { nome: `Catosal B12 ${marca}`, unidade: "UN", rastrearPartidas } });
    const lote = rastrearPartidas ? await tx.partidaProduto.create({ data: {
      produtoId: produto.id, codigo: "C-100", nome: "Lote C-100", validade: new Date("2099-01-01"),
    } }) : null;
    await travarValorizacaoTx(tx, [produto.id]);
    const ids = [];
    for (const qtd of [1, 3]) {
      const operacao = await tx.operacao.create({ data: {
        tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", propriedadeId: sitio.id, data, descricao: "Nota da fixture", valorTotal: qtd * 102,
      } });
      const item = await tx.itemOperacao.create({ data: { operacaoId: operacao.id, produtoId: produto.id, ordem: 1, descricao: "Catosal",
        quantidade: qtd, unidade: "un", valorUnitario: 102, valorTotal: qtd * 102, estocavel: true } });
      const alocacoes = lote ? [{ partidaId: lote.id, quantidade: qtd }] : [];
      const movimento = await tx.movimentoEstoque.create({ data: {
        operacaoId: operacao.id, itemOperacaoId: item.id, produtoId: produto.id, propriedadeId: sitio.id, data,
        origem: "COMPRA", tipo: "ENTRADA", quantidade: qtd, valorTotal: qtd * 102, custoUnitario: 102,
        alocacaoPartidaEstoques: { create: alocacoes },
      } });
      await registrarEntradaValorizadaTx(tx, movimento, alocacoes);
      ids.push({ item: item.id, movimento: movimento.id });
    }
    const entrada = entradaRegularizacaoEmbalagem.parse({ ...dadosTecnicos, produtoId: produto.id, unidadeAnterior: "UN",
      data: data.toISOString().slice(0, 10), nomeSucessor: `Catosal B12 ${marca} (Frasco 100 mL)`,
      unidadeConteudo: "ML", conteudo: "100", rotulo: "Frasco",
      saldos: [{ propriedadeId: sitio.id, quantidade: "4", valor: "408.00", lotes: lote ? [{ partidaId: lote.id, quantidade: "4" }] : [] }],
    });
    await expect(regularizarEmbalagemTx(tx, { ...entrada, saldos: entrada.saldos.map(s => ({ ...s, valor: "407.99" })) }, false, destino))
      .rejects.toThrow(/saldo valorizado/);
    const previa = await regularizarEmbalagemTx(tx, entrada, false, destino);
    expect(previa).toMatchObject({ acao: "SUCESSOR_EMBALAGEM", unidade: "ML", fator: "100" });
    const aprovada = { ...entrada, revisaoEsperada: previa.revisao };
    await expect(regularizarEmbalagemTx(tx, aprovada, true, "outro-banco")).rejects.toThrow(/nova prévia/);
    await regularizarEmbalagemTx(tx, aprovada, true, destino);
    const repetida = await regularizarEmbalagemTx(tx, aprovada, true, destino);
    expect(repetida).toMatchObject({ reenvio: true });
    const sucessor = await tx.produto.findUniqueOrThrow({ where: { produtoAnteriorEmbalagemId: produto.id } });
    const atual = await coberturaSaldoTx(tx, sucessor.id, sitio.id, data);
    expect([atual.fisico.toString(), atual.valor.toString(), atual.completa]).toEqual(["400", "408", true]);
    expect((await coberturaSaldoTx(tx, produto.id, sitio.id, data)).fisico.isZero()).toBe(true);
    const legado = await tx.produto.findUniqueOrThrow({ where: { id: produto.id } });
    expect(legado).toMatchObject({ ativo: false, unidade: "UN" });
    for (const [i, ref] of ids.entries()) {
      const item = await tx.itemOperacao.findUniqueOrThrow({ where: { id: ref.item } });
      const movimento = await tx.movimentoEstoque.findUniqueOrThrow({ where: { id: ref.movimento } });
      const original = i === 0 ? "1" : "3";
      expect([item.unidade, item.quantidade.toString(), movimento.quantidade.toString(), movimento.custoUnitario?.toString()])
        .toEqual(["un", original, original, "102"]);
    }
    const loteNovo = lote ? await tx.partidaProduto.findUniqueOrThrow({ where: { produtoId_codigo: { produtoId: sucessor.id, codigo: lote.codigo } } }) : null;
    expect(loteNovo?.validade ?? null).toEqual(lote?.validade ?? null);
    const consumo = await planejarSaidaTx(tx, { produtoId: sucessor.id, propriedadeId: sitio.id, data, quantidade: 15,
      partidas: loteNovo ? [{ partidaId: loteNovo.id, quantidade: 15 }] : [] });
    expect(consumo.valorTotal.toFixed(2)).toBe("15.30");
    const compras = await tx.operacao.count({ where: { propriedadeId: sitio.id, tipo: "COMPRA_ESTOQUE" } });
    expect(compras).toBe(2);
    await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`;
    throw desfazerFixture;
  })).rejects.toBe(desfazerFixture);
}, 30_000);
