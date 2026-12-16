import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { auditar } from "../financeiro/regras.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { propriedadeAtivaPadraoId } from "../propriedade.js";
import type { BaixaManualInput } from "./baixas.schemas.js";
import { modoEstoque } from "./configuracao.js";
import { exigeContagemInteira, quantidadeDaEmbalagem, resolverEmbalagemMovimento } from "./embalagem.js";
import { filtroMovimentoEstoque } from "./escopo.js";
import { EstoqueError, estornarMovimentoTx, statusSaldoEstoque } from "./estoque.js";
import { prepararPartidasTx } from "./partidas.js";
import { mensagemQuantidadeEstoque, quantidadeEstoqueRepresentavel, resolverDataFisica } from "./validacoes.js";
import { transacaoEstoque } from "./transacao.js";
import { travarUsosProduto } from "./usos.js";
import { planejarSaidaTx, registrarSaidaValorizadaTx, travarValorizacaoTx } from "./valorizacao.js";

type AutorBaixa = { id: number; nome: string };

const reciboBaixaSelect = {
  movimentoId: true, revisao: true, saldoApos: true,
  movimento: { select: { criadoPorId: true, quantidade: true } },
} satisfies Prisma.BaixaManualEstoqueSelect;
type ReciboBaixa = Prisma.BaixaManualEstoqueGetPayload<{ select: typeof reciboBaixaSelect }>;

function reapresentarBaixa(anterior: ReciboBaixa, revisao: string, autorId: number) {
  if (anterior.revisao !== revisao || anterior.movimento.criadoPorId !== autorId) {
    throw new EstoqueError("CONFLITO", "Chave de reenvio utilizada com outros dados");
  }
  return { id: anterior.movimentoId, quantidade: anterior.movimento.quantidade.toString(), saldoApos: anterior.saldoApos.toString() };
}

function revisaoDaBaixa(input: BaixaManualInput) {
  const { quantidade, partidas, embalagemConferida } = input;
  const lotesConferidos = (partidas ?? []).map(p => JSON.stringify([
    p.partidaId, new Prisma.Decimal(p.quantidade).toString(), !!p.cienciaValidadeDesconhecida,
  ])).sort();
  return createHash("sha256").update(JSON.stringify({
    produtoId: input.produtoId, origemId: input.origemId, modo: input.modo, tipo: input.tipo, data: input.data,
    unidadeInformada: input.unidadeInformada, justificativa: input.justificativa, pessoaVinculada: input.pessoaVinculada,
    centroCustoId: input.centroCustoId, motivoPerda: input.motivoPerda,
    quantidade: new Prisma.Decimal(quantidade).toString(), partidas: lotesConferidos,
    embalagemConferida: embalagemConferida && {
      conteudoEstoque: new Prisma.Decimal(embalagemConferida.conteudoEstoque).toString(), unidadeEstoque: embalagemConferida.unidadeEstoque,
    },
  })).digest("hex");
}

async function sitioDaBaixaTx(tx: Prisma.TransactionClient, input: BaixaManualInput) {
  if (input.modo !== await modoEstoque(tx)) throw new EstoqueError("CONFLITO", "O modo de estoque mudou. Atualize a consulta antes de registrar a baixa.");
  // O sítio ativo padrão é uma âncora do razão compartilhado. Ele não representa
  // uma origem escolhida pela pessoa e não sai como sítio da baixa.
  if (input.modo === "UNICO") {
    const id = await propriedadeAtivaPadraoId(tx);
    if (id == null) throw new EstoqueError("CONFLITO", "Ative um sítio para registrar no estoque da fazenda.");
    return id;
  }
  const sitio = input.origemId != null && await tx.propriedade.findFirst({ where: { id: input.origemId, ativo: true }, select: { id: true } });
  if (!sitio) throw new EstoqueError("VALIDACAO", "Selecione um sítio de origem ativo", "origemId");
  return sitio.id;
}

export async function registrarBaixaManual(input: BaixaManualInput, autor: AutorBaixa) {
  const revisao = revisaoDaBaixa(input);
  const hoje = hojeFazendaDate();
  const data = resolverDataFisica(input.data, hoje.toISOString().slice(0, 10));
  try {
    return await transacaoEstoque(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`baixa-manual-estoque:${input.chave}`}))`;
      const anterior = await tx.baixaManualEstoque.findUnique({ where: { chave: input.chave }, select: reciboBaixaSelect });
      if (anterior) return reapresentarBaixa(anterior, revisao, autor.id);
      if (!data) throw new EstoqueError("VALIDACAO", "Informe uma data válida para a baixa, até hoje", "data");

      await travarValorizacaoTx(tx, [input.produtoId]);
      await travarUsosProduto(tx, [input.produtoId]);
      const propriedadeId = await sitioDaBaixaTx(tx, input);
      const produto = await tx.produto.findFirst({
        where: { id: input.produtoId, ativo: true },
        include: {
          produtoCatalogo: { select: { apresentacao: true, conteudoEmbalagem: true, rotuloEmbalagem: true, unidadeSugerida: true, servico: true } },
          sucessorEmbalagem: { select: { id: true } },
        },
      });
      if (!produto) throw new EstoqueError("NAO_ENCONTRADO", "Produto ativo não encontrado", "produtoId");
      if (produto.servico || produto.sucessorEmbalagem) throw new EstoqueError("VALIDACAO", "Selecione um produto ativo com controle de estoque físico", "produtoId");

      if (produto.controlePorCaixa && input.tipo === "CONSUMO_INTERNO") {
        throw new EstoqueError("VALIDACAO", "Use Registrar retirada na ficha do produto para baixar o consumo.", "produtoId");
      }

      const centro = input.centroCustoId == null ? null : await tx.centroCusto.findFirst({
        where: { id: input.centroCustoId, ativo: true }, select: { id: true, nome: true },
      });
      if (input.tipo === "CONSUMO_INTERNO" && !centro) throw new EstoqueError("VALIDACAO", "Selecione um centro de custo ativo", "centroCustoId");
      const quantidadeInformada = new Prisma.Decimal(input.quantidade);
      const embalagem = input.unidadeInformada === "EMBALAGEM" ? resolverEmbalagemMovimento(produto) : null;
      if (input.unidadeInformada === "EMBALAGEM" && (!embalagem || !input.embalagemConferida
        || embalagem.unidadeEstoque !== input.embalagemConferida.unidadeEstoque
        || !embalagem.conteudoEstoque.eq(input.embalagemConferida.conteudoEstoque))) {
        throw new EstoqueError("CONFLITO", "A embalagem do produto mudou. Confira o conteúdo e a unidade novamente.", "embalagemConferida");
      }
      const quantidade = embalagem ? quantidadeDaEmbalagem(quantidadeInformada, embalagem.conteudoEstoque, "quantidade") : quantidadeInformada;
      if (!quantidadeEstoqueRepresentavel(quantidade)) throw new EstoqueError("VALIDACAO", mensagemQuantidadeEstoque, "quantidade");
      const contagemInteira = exigeContagemInteira(produto);
      if (contagemInteira && !quantidade.isInteger()) throw new EstoqueError("VALIDACAO", "Informe uma quantidade inteira para este produto", "quantidade");
      const totais = await tx.movimentoEstoque.groupBy({
        by: ["tipo"], _sum: { quantidade: true },
        where: { produtoId: produto.id, status: statusSaldoEstoque, data: { lte: data }, ...await filtroMovimentoEstoque(tx, propriedadeId, input.modo) },
      });
      const saldo = totais.reduce((total, { tipo, _sum }) =>
        tipo === "SAIDA" ? total.minus(_sum.quantidade ?? 0) : total.plus(_sum.quantidade ?? 0), new Prisma.Decimal(0));
      if (saldo.lt(quantidade)) throw new EstoqueError("CONFLITO", "A quantidade ultrapassa o saldo disponível", "quantidade");

      const partidas = await prepararPartidasTx(tx, {
        produtoId: produto.id, rastrearPartidas: produto.rastrearPartidas, propriedadeId, tipo: "SAIDA", quantidade,
        partidas: input.partidas, data, contagemInteira, descarte: input.tipo === "PERDA", usuarioId: autor.id,
      }).catch(erro => {
        if (erro instanceof EstoqueError && erro.campo == null) erro.campo = "partidas";
        throw erro;
      });
      const plano = await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId, data, quantidade, partidas, hoje });
      const saldoApos = saldo.minus(quantidade);
      const movimento = await tx.movimentoEstoque.create({
        data: {
          produtoId: produto.id, propriedadeId, data, quantidade, tipo: "SAIDA",
          origem: input.tipo === "PERDA" ? "PERDA" : "CONSUMO_DIRETO",
          criadoPorId: autor.id, centroCustoId: centro?.id, observacao: input.justificativa,
          custoUnitario: plano.custoUnitario, valorTotal: plano.valorTotal,
          alocacaoPartidaEstoques: { create: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade })) },
          baixaManual: { create: {
            chave: input.chave, revisao, quantidadeInformada, unidadeInformada: input.unidadeInformada, unidadeEstoque: produto.unidade,
            conteudoEstoque: embalagem?.conteudoEstoque, rotuloEmbalagem: embalagem?.rotulo,
            pessoaVinculada: input.pessoaVinculada, motivoPerda: input.motivoPerda, registradoPorNome: autor.nome, centroCustoNome: centro?.nome, saldoApos,
          } },
        },
        select: { id: true },
      });
      await registrarSaidaValorizadaTx(tx, movimento.id, plano);
      await auditar(tx, {
        entidade: "MovimentoEstoque", entidadeId: movimento.id, acao: "BAIXA_MANUAL", usuarioId: autor.id, motivo: input.justificativa,
        depois: {
          tipo: input.tipo, data: input.data, produtoId: produto.id, modo: input.modo, origemId: input.origemId ?? null,
          quantidade, centroCustoId: centro?.id ?? null, motivoPerda: input.motivoPerda ?? null,
          partidas: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade })),
        },
      });
      return { id: movimento.id, quantidade: quantidade.toString(), saldoApos: saldoApos.toString() };
    });
  } catch (erro) {
    // A transação perdedora pode ter obtido seu snapshot antes do registro
    // concorrente. O índice garante uma única baixa para essa chave.
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      const anterior = await prisma.baixaManualEstoque.findUnique({ where: { chave: input.chave }, select: reciboBaixaSelect });
      if (anterior) return reapresentarBaixa(anterior, revisao, autor.id);
    }
    throw erro;
  }
}

export function estornarBaixaManual(id: string, motivo: string, propriedadeId: number | null, autorId: number) {
  const data = hojeFazendaDate();
  return transacaoEstoque(async tx => {
    const baixa = await tx.movimentoEstoque.findFirst({
      where: {
        id,
        AND: [
          { OR: [{ baixaManual: { isNot: null } }, { retiradaCaixa: { isNot: null } }] },
          { OR: [{ estoqueUnico: true }, ...(propriedadeId == null ? [] : [{ estoqueUnico: false, propriedadeId }])] },
        ],
      },
      select: { origem: true, propriedadeId: true, revertidoPor: { select: { id: true, criadoPorId: true, observacao: true } } },
    });
    if (!baixa || baixa.propriedadeId == null) throw new EstoqueError("NAO_ENCONTRADO", "Baixa ou retirada não encontrada no estoque selecionado");
    if (baixa.revertidoPor) {
      if (baixa.revertidoPor.criadoPorId === autorId && baixa.revertidoPor.observacao === motivo) return { id: baixa.revertidoPor.id };
      throw new EstoqueError("CONFLITO", "Esta baixa já foi estornada");
    }
    const { inverso } = await estornarMovimentoTx(tx, id, {
      propriedadeId: baixa.propriedadeId, usuarioId: autorId, observacao: motivo, data,
      estornoDeRetirada: baixa.origem === "RETIRADA_CAIXA",
    });
    return { id: inverso.id };
  });
}
