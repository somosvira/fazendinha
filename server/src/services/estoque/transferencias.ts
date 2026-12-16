import crypto from "node:crypto";
import { transacaoEstoque } from "./transacao.js";
import { Prisma } from "@prisma/client";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { EstoqueError, statusSaldoEstoque } from "./estoque.js";
import { prepararPartidasTx, type SelecaoPartida } from "./partidas.js";
import { auditar, exigirPeriodoAberto } from "../financeiro/regras.js";
import { planejarSaidaTx, registrarSaidaValorizadaTx, registrarEntradaValorizadaTx, travarValorizacaoTx } from "./valorizacao.js";
import { modoEstoque } from "./configuracao.js";
import { filtroMovimentoEstoque } from "./escopo.js";
import { exigeContagemInteira, selecionarEmbalagemCatalogo } from "./embalagem.js";
import { mensagemQuantidadeEstoque, quantidadeEstoqueRepresentavel, resolverDataFisica } from "./validacoes.js";
import { motivoPerdaSchema } from "./transferencias.schemas.js";
export async function transferirEstoque(input: { chave: string; produtoId: string; origemId: number; destinoId: number; quantidade: string; data: string; motivo: string; partidas?: SelecaoPartida[]; modo?: "PERDA" }, usuarioId: number | null) {
  if (input.modo === "PERDA") {
    const motivo = motivoPerdaSchema.safeParse(input.motivo);
    if (!motivo.success) throw new EstoqueError("VALIDACAO", motivo.error.issues[0].message, "motivo");
    input = { ...input, motivo: motivo.data };
  }
  if (!input.modo && input.origemId === input.destinoId) throw new EstoqueError("VALIDACAO", "Origem e destino devem ser diferentes");
  const hoje = hojeFazendaDate();
  const data = resolverDataFisica(input.data, hoje.toISOString().slice(0, 10));
  const hash = crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return transacaoEstoque(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`estoque-transferencia:${input.chave}`}))`;
    const anterior = await tx.auditoriaFinanceira.findFirst({ where: { entidade: "TransferenciaEstoque", estadoPosterior: { path: ["chave"], equals: input.chave } } });
    if (anterior) {
      const d = anterior.estadoPosterior as { hash: string; operacaoId: string };
      if (d.hash !== hash || anterior.usuarioId !== usuarioId) throw new EstoqueError("CONFLITO", "Chave de reenvio utilizada com outros dados");
      return { operacaoId: d.operacaoId };
    }
    if (!data) throw new EstoqueError("VALIDACAO", "Informe uma data válida para o movimento, até hoje", "data");
    await travarValorizacaoTx(tx, [input.produtoId]);
    const modo = await modoEstoque(tx);
    if (!input.modo && modo === "UNICO") throw new EstoqueError("CONFLITO", "O modo Único compartilha o saldo e dispensa transferências entre sítios.");
    const idsSitios = input.modo ? [input.origemId] : [input.origemId, input.destinoId];
    const sitios = await tx.propriedade.count({ where: { id: { in: idsSitios }, ativo: true } });
    if (sitios !== idsSitios.length) throw new EstoqueError("VALIDACAO", "Selecione sítios ativos");
    for (const sitio of idsSitios.sort((a, b) => a - b)) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pec-produto:${sitio}:${input.produtoId}`}))`;
    const produto = await tx.produto.findFirst({ where: { id: input.produtoId, ativo: true }, include: { produtoCatalogo: { select: selecionarEmbalagemCatalogo } } });
    if (produto?.servico) throw new EstoqueError("VALIDACAO", "Serviço não movimenta estoque físico.");
    if (!produto) throw new EstoqueError("VALIDACAO", "Selecione um produto ativo", "produtoId");
    const quantidade = new Prisma.Decimal(input.quantidade);
    if (!quantidadeEstoqueRepresentavel(quantidade)) throw new EstoqueError("VALIDACAO", mensagemQuantidadeEstoque, "quantidade");
    const contagemInteira = exigeContagemInteira(produto);
    if (contagemInteira && !quantidade.isInteger()) throw new EstoqueError("VALIDACAO", "Informe uma quantidade inteira para este produto", "quantidade");
    for (const sitio of idsSitios) await exigirPeriodoAberto(tx, sitio, data);
    const movimentos = await tx.movimentoEstoque.findMany({ where: { produtoId: produto.id, status: statusSaldoEstoque, data: { lte: data }, ...await filtroMovimentoEstoque(tx, input.origemId, modo) }, select: { tipo: true, quantidade: true } });
    const saldo = movimentos.reduce((s, m) => m.tipo === "SAIDA" ? s.minus(m.quantidade) : s.plus(m.quantidade), new Prisma.Decimal(0));
    if (saldo.lt(quantidade)) throw new EstoqueError("CONFLITO", "Saldo insuficiente no estoque de origem");
    const partidas = await prepararPartidasTx(tx, { produtoId: produto.id, rastrearPartidas: produto.rastrearPartidas, propriedadeId: input.origemId, tipo: "SAIDA", quantidade, data, partidas: input.partidas, descarte: input.modo === "PERDA", contagemInteira, usuarioId });
    const plano = await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId: input.origemId, data, quantidade, partidas, hoje });
    const valores = { custoUnitario: plano.custoUnitario, valorTotal: plano.valorTotal };
    const operacao = await tx.operacao.create({ data: { tipo: input.modo ? "AJUSTE_ESTOQUE" : "TRANSFERENCIA_ESTOQUE", status: "CONFIRMADA", propriedadeId: input.origemId, data, descricao: input.modo ? `Perda: ${input.motivo}` : input.motivo, valorTotal: valores.valorTotal, criadoPorId: usuarioId } });
    const destinos: Array<["SAIDA" | "ENTRADA", number]> = input.modo ? [["SAIDA", input.origemId]] : [["SAIDA", input.origemId], ["ENTRADA", input.destinoId]];
    for (const [tipo, propriedadeId] of destinos) {
      const movimento = await tx.movimentoEstoque.create({ data: { produtoId: produto.id, propriedadeId, tipo, origem: input.modo ? "PERDA" : "TRANSFERENCIA", data, quantidade, custoUnitario: valores.custoUnitario, valorTotal: valores.valorTotal, criadoPorId: usuarioId, operacaoId: operacao.id, observacao: input.motivo, ...(partidas.length ? { alocacaoPartidaEstoques: { create: partidas.map((p) => ({ partidaId: p.partidaId, quantidade: p.quantidade })) } } : {}) } });
      if (tipo === "SAIDA") await registrarSaidaValorizadaTx(tx, movimento.id, plano);
      else await registrarEntradaValorizadaTx(tx, movimento, partidas, plano);
    }
    await auditar(tx, { entidade: "TransferenciaEstoque", entidadeId: operacao.id, acao: "CONFIRMADA", usuarioId, motivo: input.motivo, depois: { modo: input.modo ?? "TRANSFERENCIA", chave: input.chave, hash, operacaoId: operacao.id, produtoId: produto.id, origemId: input.origemId, destinoId: input.destinoId, quantidade: quantidade.toString(), partidas: partidas.map((p) => p.partidaId) } });
    return { operacaoId: operacao.id };
  });
}
