import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import { criarEntradaValorizadaFixture, limparMovimentosValorizadosFixtureTx } from "../../test/estoque-valorizado.fixture.js";
import { hojeFazenda } from "../pecuaria/rebanho/regras.js";
import { estornarBaixaManual, registrarBaixaManual } from "./baixas.js";
import { modoEstoque } from "./configuracao.js";
import { listarMovimentos } from "./estoque.js";
import { registrarRetiradaCaixa } from "./retiradas-caixa.js";
import { transacaoEstoque } from "./transacao.js";

const comBanco = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;
const produtos: string[] = [];
const sitios: number[] = [];
const autores: number[] = [];

async function prepararSaldo(quantidadeEstoque: string, custo: string, valor: string, unidade: "UN" | "ML" = "UN") {
  exigirBancoIntegracaoPecuaria();
  const produto = await prisma.produto.create({ data: {
    nome: `Retirada por caixa ${randomUUID()}`, unidade, controlePorCaixa: true,
    conteudoEmbalagem: 100, unidadeConteudoEmbalagem: unidade, rotuloEmbalagem: "Caixa",
  } });
  produtos.push(produto.id);
  const sitio = await prisma.propriedade.create({ data: { nome: `Sítio retirada ${randomUUID()}` } });
  sitios.push(sitio.id);
  await criarEntradaValorizadaFixture({ data: { produtoId: produto.id, propriedadeId: sitio.id, tipo: "ENTRADA", origem: "INVENTARIO_INICIAL",
    data: new Date("2026-01-01"), quantidade: quantidadeEstoque, custoUnitario: custo, valorTotal: valor } });
  return { produtoId: produto.id, propriedadeId: sitio.id, quantidadeCaixas: 1, fatorCaixaConferido: "100", chaveIdempotencia: randomUUID() };
}

comBanco("retirada por caixa no razão", () => {
  afterEach(async () => {
    if (!produtos.length && !sitios.length && !autores.length) return;
    await transacaoEstoque(async tx => {
      await tx.retiradaCaixaEstoque.deleteMany({ where: { movimento: { produtoId: { in: produtos } } } });
      await tx.baixaManualEstoque.deleteMany({ where: { movimento: { produtoId: { in: produtos } } } });
      await limparMovimentosValorizadosFixtureTx(tx, produtos);
      await tx.produto.deleteMany({ where: { id: { in: produtos } } });
      await tx.usuario.deleteMany({ where: { id: { in: autores } } });
      await tx.propriedade.deleteMany({ where: { id: { in: sitios } } });
    });
    produtos.length = 0;
    sitios.length = 0;
    autores.length = 0;
  });

  it("confirma uma saída para reenvios concorrentes e mantém o recibo após alteração do fator", async () => {
    const comando = await prepararSaldo("250.5", "2", "501");
    const [a, b] = await Promise.all([registrarRetiradaCaixa(comando, null), registrarRetiradaCaixa(comando, null)]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ quantidadeCaixas: 1, quantidadeEstoque: "100", saldoAnterior: "250.5", saldo: "150.5" });
    const movimento = await prisma.movimentoEstoque.findUniqueOrThrow({ where: { id: a.movimentoId }, include: { parcelasValorizacao: true } });
    expect(movimento).toMatchObject({ tipo: "SAIDA", origem: "RETIRADA_CAIXA", metodoValorizacao: "FIFO_AQUISICAO_V1", operacaoId: null });
    expect(movimento.quantidade.toString()).toBe("100");
    expect(movimento.valorTotal?.toString()).toBe("200");
    expect(movimento.parcelasValorizacao[0].quantidade.toString()).toBe("-100");
    expect(await prisma.auditoriaFinanceira.count({ where: { entidade: "MovimentoEstoque", entidadeId: movimento.id, acao: "RETIRADA_CAIXA" } })).toBe(1);

    await prisma.produto.update({ where: { id: comando.produtoId }, data: { conteudoEmbalagem: 50 } });
    await expect(registrarRetiradaCaixa(comando, null)).resolves.toEqual(a);
    const { itens } = await listarMovimentos({ movimentoId: movimento.id, propriedadeId: comando.propriedadeId });
    expect(itens[0].retiradaCaixa).toEqual({
      quantidadeCaixas: 1, quantidadeBase: null, fatorCaixa: "100", rotuloEmbalagem: "Caixa", saldoAnterior: "250.5", saldo: "150.5",
    });
  });

  it("serializa chaves diferentes quando sobra somente uma caixa e não deixa gravações parciais", async () => {
    const comando = await prepararSaldo("100", "2", "200");
    const outro = { ...comando, chaveIdempotencia: randomUUID() };
    const resultados = await Promise.allSettled([registrarRetiradaCaixa(comando, null), registrarRetiradaCaixa(outro, null)]);
    expect(resultados).toEqual(expect.arrayContaining([
      { status: "fulfilled", value: expect.objectContaining({ saldo: "0" }) },
      { status: "rejected", reason: expect.objectContaining({ code: "CONFLITO", campo: "quantidadeCaixas" }) },
    ]));
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: comando.produtoId, tipo: "SAIDA" } })).toBe(1);
    expect(await prisma.retiradaCaixaEstoque.count({ where: { movimento: { produtoId: comando.produtoId } } })).toBe(1);
  });

  it("usa o mesmo saldo na retirada por caixa, na baixa manual e no estorno da baixa", async () => {
    const comando = await prepararSaldo("800", "2", "1600");
    const autor = await prisma.usuario.create({
      data: { nome: "Operador da fixture", email: `${randomUUID()}@teste.invalid`, papel: "OPERADOR", abas: [], flags: ["lancar"] },
      select: { id: true, nome: true },
    });
    autores.push(autor.id);
    const modo = await modoEstoque(prisma);
    const retirada = await registrarRetiradaCaixa({ ...comando, quantidadeCaixas: 2 }, autor.id);
    expect(retirada.saldo).toBe("600");
    const baixa = await registrarBaixaManual({
      chave: randomUUID(), produtoId: comando.produtoId, modo,
      ...(modo === "POR_SITIO" ? { origemId: comando.propriedadeId } : {}),
      tipo: "PERDA", motivoPerda: "AVARIA", data: hojeFazenda(), quantidade: "50", unidadeInformada: "BASE",
      justificativa: "Material avulso avariado",
    }, autor);

    expect(baixa.saldoApos).toBe("550");
    const { itens } = await listarMovimentos({ produtoId: comando.produtoId, propriedadeId: comando.propriedadeId, incluirBaixasDaFazenda: true });
    expect(itens).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: retirada.movimentoId, origem: "RETIRADA_CAIXA", quantidade: 200, baixaManual: null }),
      expect.objectContaining({ id: baixa.id, origem: "PERDA", quantidade: 50, retiradaCaixa: null, baixaManual: expect.objectContaining({ saldoApos: "550" }) }),
    ]));

    await expect(registrarRetiradaCaixa({ ...comando, quantidadeCaixas: 6, chaveIdempotencia: randomUUID() }, autor.id))
      .rejects.toMatchObject({ code: "CONFLITO", campo: "quantidadeCaixas" });
    await estornarBaixaManual(baixa.id, "Recontagem confirmou material intacto", comando.propriedadeId, autor.id);
    const ultima = await registrarRetiradaCaixa({ ...comando, quantidadeCaixas: 6, chaveIdempotencia: randomUUID() }, autor.id);
    expect(ultima).toMatchObject({ saldoAnterior: "600", saldo: "0" });
  });

  it("reverte uma retirada na unidade de estoque sem perder o recibo ou a valorização original", async () => {
    const comando = await prepararSaldo("100", "2", "200", "ML");
    const autor = await prisma.usuario.create({
      data: { nome: "Operador da fixture", email: `${randomUUID()}@teste.invalid`, papel: "OPERADOR", abas: [], flags: ["lancar"] },
      select: { id: true },
    });
    autores.push(autor.id);
    await prisma.produto.update({ where: { id: comando.produtoId }, data: { permiteFracionamento: true } });
    const pedido = { ...comando, quantidadeCaixas: undefined, quantidadeBase: "25.125" };
    const retirada = await registrarRetiradaCaixa(pedido, autor.id);
    const motivo = "Lançamento duplicado na retirada";
    const [estorno, repetido] = await Promise.all([
      estornarBaixaManual(retirada.movimentoId, motivo, comando.propriedadeId, autor.id),
      estornarBaixaManual(retirada.movimentoId, motivo, comando.propriedadeId, autor.id),
    ]);
    expect(repetido).toEqual(estorno);
    const { itens } = await listarMovimentos({ produtoId: comando.produtoId, propriedadeId: comando.propriedadeId });
    expect(itens).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: retirada.movimentoId, status: "REVERTIDO", estorno, valorTotal: 50.25,
        retiradaCaixa: { quantidadeCaixas: null, quantidadeBase: "25.125", fatorCaixa: "100", rotuloEmbalagem: "Caixa",
          saldoAnterior: "100", saldo: "74.875" } }),
      expect.objectContaining({ id: estorno.id, tipo: "ENTRADA", quantidade: 25.125, valorTotal: 50.25, reversaoDeId: retirada.movimentoId }),
    ]));
    await expect(registrarRetiradaCaixa(pedido, autor.id)).resolves.toEqual(retirada);
    await expect(registrarRetiradaCaixa({ ...comando, chaveIdempotencia: randomUUID() }, autor.id)).resolves.toMatchObject({ saldo: "0" });
  });

  it("rejeita uma saída com origem de retirada por caixa e sem recibo conciliado", async () => {
    const comando = await prepararSaldo("100", "2", "200");
    await expect(transacaoEstoque(tx => tx.movimentoEstoque.create({ data: {
      produtoId: comando.produtoId, propriedadeId: comando.propriedadeId, tipo: "SAIDA", origem: "RETIRADA_CAIXA",
      data: new Date("2026-01-01"), quantidade: 100, custoUnitario: 2, valorTotal: 200,
    } }))).rejects.toThrow(/retirada exige saída valorizada/);
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: comando.produtoId, tipo: "SAIDA" } })).toBe(0);
  });
});
