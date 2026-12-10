import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auditar, exigirPeriodoAberto } from "../financeiro/regras.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { resolverCentroSaida } from "./centro.calc.js";
import { conteudoEmbalagemSchema, quantidadeDaEmbalagem, resolverFatorCaixa, selecionarEmbalagemCatalogo } from "./embalagem.js";
import { filtroMovimentoEstoque } from "./escopo.js";
import { EstoqueError, statusSaldoEstoque } from "./estoque.js";
import { prepararPartidasTx } from "./partidas.js";
import { transacaoEstoque } from "./transacao.js";
import { planejarSaidaTx, registrarSaidaValorizadaTx, travarValorizacaoTx } from "./valorizacao.js";

export const retiradaCaixaSchema = z.object({
  produtoId: z.string().uuid(),
  quantidadeCaixas: z.number().int("Informe uma quantidade inteira de caixas.").positive("Informe ao menos uma caixa.").max(999_999_999),
  fatorCaixaConferido: conteudoEmbalagemSchema,
  chaveIdempotencia: z.string().uuid().transform(chave => chave.toLowerCase()),
  propriedadeId: z.number().int().positive().max(2_147_483_647).optional(),
  partidas: z.array(z.object({
    partidaId: z.string().uuid(),
    quantidade: z.number().finite().positive().max(999_999_999.999).multipleOf(0.001),
    cienciaValidadeDesconhecida: z.boolean().optional(),
  }).strict()).optional(),
}).strict();

type RetiradaInput = z.infer<typeof retiradaCaixaSchema> & { propriedadeId: number };
const MOTIVO = "Retirada de caixas para uso";

function resultadoRetirada(movimentoId: string, quantidadeCaixas: number, quantidade: Prisma.Decimal, saldoAnterior: Prisma.Decimal) {
  return { movimentoId, quantidadeCaixas, quantidadeEstoque: quantidade.toString(), saldoAnterior: saldoAnterior.toString(), saldo: saldoAnterior.minus(quantidade).toString() };
}

export async function registrarRetiradaCaixa(input: RetiradaInput, usuarioId: number | null) {
  const { produtoId, propriedadeId, quantidadeCaixas, chaveIdempotencia } = input;
  const autorId = usuarioId && usuarioId > 0 ? usuarioId : null;
  const fatorConferido = new Prisma.Decimal(input.fatorCaixaConferido);
  const lotes = (input.partidas ?? []).map(p => ({ ...p, cienciaValidadeDesconhecida: p.cienciaValidadeDesconhecida === true }));
  lotes.sort((a, b) => a.partidaId.localeCompare(b.partidaId) || a.quantidade - b.quantidade || Number(a.cienciaValidadeDesconhecida) - Number(b.cienciaValidadeDesconhecida));
  const hashIntencao = createHash("sha256").update(JSON.stringify({ produtoId, propriedadeId, quantidadeCaixas, fatorCaixa: fatorConferido.toString(), lotes })).digest("hex");

  // Depois de esperar pelas travas, leia o estado confirmado pelo último escritor.
  return transacaoEstoque(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`retirada-caixa:${chaveIdempotencia}`}))`;
    const anterior = await tx.retiradaCaixaEstoque.findUnique({
      where: { chaveIdempotencia },
      include: { movimento: { select: { criadoPorId: true, quantidade: true } } },
    });
    if (anterior) {
      if (anterior.movimento.criadoPorId !== autorId || anterior.hashIntencao !== hashIntencao) {
        throw new EstoqueError("CONFLITO", "Esta chave de reenvio já foi usada com outros dados.", "chaveIdempotencia");
      }
      return resultadoRetirada(anterior.movimentoId, anterior.quantidadeCaixas, anterior.movimento.quantidade, anterior.saldoAnterior);
    }

    await travarValorizacaoTx(tx, [produtoId]);
    if (!await tx.propriedade.findFirst({ where: { id: propriedadeId, ativo: true }, select: { id: true } })) {
      throw new EstoqueError("VALIDACAO", "Selecione um sítio ativo para registrar a retirada.", "propriedadeId");
    }
    const produto = await tx.produto.findFirst({ where: { id: produtoId, ativo: true }, include: {
      produtoCatalogo: { select: selecionarEmbalagemCatalogo }, centrosCusto: { select: { centroCustoId: true } },
    } });
    if (!produto) throw new EstoqueError("NAO_ENCONTRADO", "Produto ativo não encontrado.", "produtoId");
    const fator = produto.controlePorCaixa ? resolverFatorCaixa(produto) : null;
    if (!fator?.eq(fatorConferido)) {
      throw new EstoqueError("CONFLITO", "O controle por caixa ou o conteúdo da caixa mudou. Atualize a ficha e confira novamente.", "fatorCaixaConferido");
    }
    const quantidade = quantidadeDaEmbalagem(new Prisma.Decimal(quantidadeCaixas), fator, "quantidadeCaixas");
    const data = hojeFazendaDate();
    await exigirPeriodoAberto(tx, propriedadeId, data);
    const movimentos = await tx.movimentoEstoque.groupBy({
      by: ["tipo"], _sum: { quantidade: true },
      where: { produtoId, status: statusSaldoEstoque, ...await filtroMovimentoEstoque(tx, propriedadeId) },
    });
    const saldoAnterior = movimentos.reduce((saldo, m) => m.tipo === "SAIDA" ? saldo.minus(m._sum.quantidade ?? 0) : saldo.plus(m._sum.quantidade ?? 0), new Prisma.Decimal(0));
    if (!movimentos.length) throw new EstoqueError("VALIDACAO", "Registre a compra ou o inventário inicial antes de retirar caixas.", "produtoId");
    if (saldoAnterior.lt(quantidade)) throw new EstoqueError("CONFLITO", "O saldo disponível é insuficiente para retirar essa quantidade de caixas.", "quantidadeCaixas");
    if (lotes.some(lote => !new Prisma.Decimal(lote.quantidade).mod(fator).isZero())) {
      throw new EstoqueError("VALIDACAO", "Cada lote deve conter somente caixas inteiras.", "partidas");
    }
    const partidas = await prepararPartidasTx(tx, { produtoId, propriedadeId, tipo: "SAIDA", quantidade, data, partidas: lotes, rastrearPartidas: produto.rastrearPartidas, usuarioId: autorId });
    const plano = await planejarSaidaTx(tx, { produtoId, propriedadeId, quantidade, data, partidas });
    const movimento = await tx.movimentoEstoque.create({ data: {
      produtoId, propriedadeId, tipo: "SAIDA", origem: "RETIRADA_CAIXA", data, quantidade,
      custoUnitario: plano.custoUnitario, valorTotal: plano.valorTotal, criadoPorId: autorId,
      centroCustoId: resolverCentroSaida({ produtoCentroIds: produto.centrosCusto.map(cc => cc.centroCustoId), contextoCentroId: null }),
      observacao: MOTIVO,
      alocacaoPartidaEstoques: { create: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade })) },
      retiradaCaixa: { create: { chaveIdempotencia, hashIntencao, quantidadeCaixas, fatorCaixa: fator, saldoAnterior } },
    }, select: { id: true } });
    await registrarSaidaValorizadaTx(tx, movimento.id, plano);

    const resultado = resultadoRetirada(movimento.id, quantidadeCaixas, quantidade, saldoAnterior);
    await auditar(tx, { entidade: "MovimentoEstoque", entidadeId: movimento.id, acao: "RETIRADA_CAIXA", motivo: MOTIVO, usuarioId: autorId,
      antes: { saldo: resultado.saldoAnterior }, depois: { ...resultado, produtoId, propriedadeId, fatorCaixa: fator.toString(), unidade: produto.unidade,
        partidas: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade.toString() })) } });
    return resultado;
  }, Prisma.TransactionIsolationLevel.ReadCommitted);
}
