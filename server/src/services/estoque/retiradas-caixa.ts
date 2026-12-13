import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auditar, exigirPeriodoAberto } from "../financeiro/regras.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { quantidadeBaixaSchema } from "./baixas.schemas.js";
import { resolverCentroSaida } from "./centro.calc.js";
import { conteudoEmbalagemSchema, quantidadeDaEmbalagem, resolverEmbalagemRetirada, selecionarEmbalagemCatalogo } from "./embalagem.js";
import { filtroMovimentoEstoque } from "./escopo.js";
import { EstoqueError, statusSaldoEstoque } from "./estoque.js";
import { prepararPartidasTx } from "./partidas.js";
import { transacaoEstoque } from "./transacao.js";
import { travarUsosProduto } from "./usos.js";
import { mensagemQuantidadeEstoque, quantidadeEstoqueNumeroSchema, quantidadeEstoqueRepresentavel } from "./validacoes.js";
import { planejarSaidaTx, registrarSaidaValorizadaTx, travarValorizacaoTx } from "./valorizacao.js";

export const retiradaCaixaSchema = z.object({
  produtoId: z.string().uuid(),
  quantidadeCaixas: z.number().int("Informe uma quantidade inteira de embalagens.").positive("Informe ao menos uma embalagem.").max(999_999_999).optional(),
  quantidadeBase: quantidadeBaixaSchema.optional(),
  fatorCaixaConferido: conteudoEmbalagemSchema,
  chaveIdempotencia: z.string().uuid().transform(chave => chave.toLowerCase()),
  propriedadeId: z.number().int().positive().max(2_147_483_647).optional(),
  partidas: z.array(z.object({
    partidaId: z.string().uuid(),
    quantidade: quantidadeEstoqueNumeroSchema,
    cienciaValidadeDesconhecida: z.boolean().optional(),
  }).strict()).optional(),
}).strict().refine(({ quantidadeCaixas, quantidadeBase }) => (quantidadeCaixas == null) !== (quantidadeBase == null), {
  path: ["quantidadeCaixas"],
  message: "Informe a quantidade em embalagens inteiras ou na unidade do estoque.",
});

type RetiradaInput = z.infer<typeof retiradaCaixaSchema> & { propriedadeId: number };
const MOTIVO = "Retirada de estoque para uso";

function resultadoRetirada(
  movimentoId: string, quantidadeCaixas: number | null, quantidade: Prisma.Decimal, saldoAnterior: Prisma.Decimal,
) {
  const quantidadeEstoque = quantidade.toString();
  return {
    movimentoId, quantidadeCaixas, quantidadeEstoque, saldoAnterior: saldoAnterior.toString(), saldo: saldoAnterior.minus(quantidade).toString(),
    ...(quantidadeCaixas == null ? { quantidadeBase: quantidadeEstoque } : {}),
  };
}

export async function registrarRetiradaCaixa(input: RetiradaInput, usuarioId: number | null) {
  const { produtoId, propriedadeId, chaveIdempotencia } = input;
  const data = hojeFazendaDate();
  const quantidadeCaixas = input.quantidadeCaixas ?? null;
  const quantidadeBase = input.quantidadeBase == null ? null : new Prisma.Decimal(input.quantidadeBase);
  const campoQuantidade = quantidadeBase ? "quantidadeBase" : "quantidadeCaixas";
  const autorId = usuarioId && usuarioId > 0 ? usuarioId : null;
  const fatorConferido = new Prisma.Decimal(input.fatorCaixaConferido);
  const lotes = (input.partidas ?? []).map(p => ({ ...p, cienciaValidadeDesconhecida: p.cienciaValidadeDesconhecida === true }));
  lotes.sort((a, b) => a.partidaId.localeCompare(b.partidaId) || a.quantidade - b.quantidade || Number(a.cienciaValidadeDesconhecida) - Number(b.cienciaValidadeDesconhecida));
  // Preserve a serialização anterior para reenvios de retiradas inteiras já confirmadas.
  const hashIntencao = createHash("sha256").update(JSON.stringify({
    produtoId, propriedadeId, ...(quantidadeBase ? { quantidadeBase: quantidadeBase.toString() } : { quantidadeCaixas }),
    fatorCaixa: fatorConferido.toString(), lotes,
  })).digest("hex");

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
    await travarUsosProduto(tx, [produtoId]);
    if (!await tx.propriedade.findFirst({ where: { id: propriedadeId, ativo: true }, select: { id: true } })) {
      throw new EstoqueError("VALIDACAO", "Selecione um sítio ativo para registrar a retirada.", "propriedadeId");
    }
    const produto = await tx.produto.findFirst({ where: { id: produtoId, ativo: true }, include: {
      produtoCatalogo: { select: selecionarEmbalagemCatalogo }, centrosCusto: { select: { centroCustoId: true } },
    } });
    if (!produto) throw new EstoqueError("NAO_ENCONTRADO", "Produto ativo não encontrado.", "produtoId");
    const embalagem = produto.controlePorCaixa ? resolverEmbalagemRetirada(produto) : null;
    if (!embalagem || !embalagem.fator.eq(fatorConferido)) {
      throw new EstoqueError("CONFLITO", "O controle de retirada ou o conteúdo da embalagem mudou. Atualize a ficha e confira novamente.", "fatorCaixaConferido");
    }
    const { fator, rotulo } = embalagem;
    if (quantidadeBase && (embalagem.somenteEmbalagem || !produto.permiteFracionamento)) {
      throw new EstoqueError("CONFLITO", "O produto só permite retirar embalagens inteiras. Atualize a ficha e confira novamente.", "quantidadeBase");
    }
    if (produto.unidade === "UN") {
      if (!(quantidadeBase ?? fator).isInteger()) throw new EstoqueError("VALIDACAO", "Informe uma quantidade inteira de unidades.", campoQuantidade);
      if (lotes.some(lote => !Number.isInteger(lote.quantidade))) {
        throw new EstoqueError("VALIDACAO", "Informe uma quantidade inteira de unidades por lote.", "partidas");
      }
    }
    const quantidade = quantidadeCaixas == null ? quantidadeBase
      : quantidadeBase == null ? quantidadeDaEmbalagem(new Prisma.Decimal(quantidadeCaixas), fator, campoQuantidade) : null;
    if (quantidade == null) {
      throw new EstoqueError("VALIDACAO", "Informe a quantidade em embalagens inteiras ou na unidade do estoque.", campoQuantidade);
    }
    if (!quantidadeEstoqueRepresentavel(quantidade)) throw new EstoqueError("VALIDACAO", mensagemQuantidadeEstoque, campoQuantidade);
    await exigirPeriodoAberto(tx, propriedadeId, data);
    const movimentos = await tx.movimentoEstoque.groupBy({
      by: ["tipo"], _sum: { quantidade: true },
      where: { produtoId, status: statusSaldoEstoque, data: { lte: data }, ...await filtroMovimentoEstoque(tx, propriedadeId) },
    });
    const saldoAnterior = movimentos.reduce((saldo, m) => m.tipo === "SAIDA" ? saldo.minus(m._sum.quantidade ?? 0) : saldo.plus(m._sum.quantidade ?? 0), new Prisma.Decimal(0));
    if (!movimentos.length) throw new EstoqueError("VALIDACAO", "Registre a compra ou o inventário inicial antes de fazer a retirada.", "produtoId");
    if (saldoAnterior.lt(quantidade)) throw new EstoqueError("CONFLITO", "O saldo disponível é insuficiente para a quantidade informada.", campoQuantidade);
    if (!quantidadeBase && lotes.some(lote => !new Prisma.Decimal(lote.quantidade).mod(fator).isZero())) {
      throw new EstoqueError("VALIDACAO", "Cada lote deve conter somente embalagens inteiras.", "partidas");
    }
    const partidas = await prepararPartidasTx(tx, { produtoId, propriedadeId, tipo: "SAIDA", quantidade, data, partidas: lotes, rastrearPartidas: produto.rastrearPartidas, usuarioId: autorId });
    const plano = await planejarSaidaTx(tx, { produtoId, propriedadeId, quantidade, data, partidas });
    const movimento = await tx.movimentoEstoque.create({ data: {
      produtoId, propriedadeId, tipo: "SAIDA", origem: "RETIRADA_CAIXA", data, quantidade,
      custoUnitario: plano.custoUnitario, valorTotal: plano.valorTotal, criadoPorId: autorId,
      centroCustoId: resolverCentroSaida({ produtoCentroIds: produto.centrosCusto.map(cc => cc.centroCustoId), contextoCentroId: null }),
      observacao: MOTIVO,
      alocacaoPartidaEstoques: { create: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade })) },
      retiradaCaixa: { create: { chaveIdempotencia, hashIntencao, quantidadeCaixas, quantidadeBase, fatorCaixa: fator, rotuloEmbalagem: rotulo, saldoAnterior } },
    }, select: { id: true } });
    await registrarSaidaValorizadaTx(tx, movimento.id, plano);

    const resultado = resultadoRetirada(movimento.id, quantidadeCaixas, quantidade, saldoAnterior);
    await auditar(tx, { entidade: "MovimentoEstoque", entidadeId: movimento.id, acao: "RETIRADA_CAIXA", motivo: MOTIVO, usuarioId: autorId,
      antes: { saldo: resultado.saldoAnterior }, depois: { ...resultado, produtoId, propriedadeId, fatorCaixa: fator.toString(), rotuloEmbalagem: rotulo, unidade: produto.unidade,
        partidas: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade.toString() })) } });
    return resultado;
  }, Prisma.TransactionIsolationLevel.ReadCommitted);
}
