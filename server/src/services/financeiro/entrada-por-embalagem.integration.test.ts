import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import { coberturaSaldoTx, planejarSaidaTx, registrarSaidaValorizadaTx } from "../estoque/valorizacao.js";
import { confirmarRascunhoOperacao } from "./operacoes.js";
import { operacaoSchema } from "./schemas.js";

const comBanco = process.env.FINANCE_DB_INTEGRATION === "1" ? describe : describe.skip;

comBanco("entrada por embalagem com saldo valorizado", () => {
  it.each([
    { tipo: "COMPRA_ESTOQUE", unidade: "ML", rotulo: "Frasco" },
    { tipo: "INVENTARIO_INICIAL", unidade: "G", rotulo: "Pacote" },
  ] as const)("$tipo conserva o valor de cinco embalagens e permite consumo parcial em $unidade", async ({ tipo, unidade, rotulo }) => {
    exigirBancoIntegracaoPecuaria();
    const encerrarFixture = new Error("Reverter a fixture conferida");
    await expect(prisma.$transaction(async tx => {
      const sufixo = randomUUID();
      const data = new Date("2026-12-07T00:00:00Z");
      const sitio = await tx.propriedade.create({ data: { nome: `Sítio embalagem ${sufixo}` } });
      const produto = await tx.produto.create({ data: {
        nome: `Produto embalagem ${sufixo}`, unidade, rotuloEmbalagem: rotulo,
        conteudoEmbalagem: 500, unidadeConteudoEmbalagem: unidade,
        categoria: { create: { nome: `Categoria embalagem ${sufixo}` } },
      } });
      const compra = tipo === "COMPRA_ESTOQUE";
      const parceiro = compra ? await tx.parceiro.create({ data: {
        nome: `Fornecedor embalagem ${sufixo}`, tipo: "FORNECEDOR", papeis: { create: { papel: "FORNECEDOR" } },
      } }) : null;
      const entrada = operacaoSchema.parse({
        tipo, data, chave: randomUUID(), descricao: "Entrada de cinco embalagens", parceiroId: parceiro?.id,
        itens: [{ produtoId: produto.id, descricao: produto.nome, quantidade: 5, unidade: "embalagem", valorUnitario: 40, estocavel: true,
          embalagemConferida: { conteudoEstoque: "500", unidadeEstoque: unidade } }],
        financeiro: compra ? { condicao: "A_PRAZO", parcelas: [{ dataVencimento: data, valor: 200 }] } : { condicao: "SEM_EFEITO_FINANCEIRO" },
        documentacaoValor: compra ? undefined : { referencia: "Contagem da fixture", evidencia: "Cinco embalagens fechadas conferidas." },
      });
      const operacao = await confirmarRascunhoOperacao(tx, { ...entrada, propriedadeId: sitio.id, usuarioId: null });
      const saldo = await coberturaSaldoTx(tx, produto.id, sitio.id, data);
      expect(saldo.completa).toBe(true);
      expect(saldo.fisico.toString()).toBe("2500");
      expect(saldo.valor.toFixed(2)).toBe("200.00");
      const compromissos = await tx.compromissoFinanceiro.findMany({ where: { operacaoId: operacao.id } });
      expect(compromissos.map(c => c.valorOriginal.toFixed(2))).toEqual(compra ? ["200.00"] : []);
      const retirada = await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId: sitio.id, data, quantidade: 25 });
      expect(retirada.valorTotal.toFixed(2)).toBe("2.00");
      const consumo = await tx.movimentoEstoque.create({ data: {
        produtoId: produto.id, propriedadeId: sitio.id, data, tipo: "SAIDA", origem: "AJUSTE_INVENTARIO",
        quantidade: 25, custoUnitario: retirada.custoUnitario, valorTotal: retirada.valorTotal,
      } });
      await registrarSaidaValorizadaTx(tx, consumo.id, retirada);
      const restante = await coberturaSaldoTx(tx, produto.id, sitio.id, data);
      expect([restante.fisico.toString(), restante.valor.toFixed(2), restante.completa]).toEqual(["2475", "198.00", true]);
      await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`;
      throw encerrarFixture;
    }, { timeout: 30_000 })).rejects.toBe(encerrarFixture);
  });
});
