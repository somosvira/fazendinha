import { encerrarCondominiosDaOperacaoTx, exigirCorrecaoForaDeArremateTx } from "../leiloes/condominios.js";
import { hojeFazenda } from "../pecuaria/rebanho/regras.js";
import { conferirSaldoNegativo, travarContasSaldo, type CienciaSaldo } from "./saldo-negativo.js";
import { aceitaEntradaPorEmbalagem, exigeContagemInteira, quantidadeDaEmbalagem, resolverEmbalagemMovimento } from "../estoque/embalagem.js";
import { transacaoValidada } from "../../lib/transacao-validada.js";
import { Prisma, type ItemOperacao, type DirecaoMovimentoConta, type TipoCompromisso, type TipoTransacaoFinanceira } from "@prisma/client";
import { prisma } from "../../db.js";
import { auditar, dinheiro, exigirContaAtiva, exigirParceiroAtivo, exigirPeriodoAberto, exigirPositivo, FinanceiroError, liquidacaoConfirmada, valorEmCentavos, valoresCompromisso } from "./regras.js";
import { gerarParcelasFinanceiras, totalItensFinanceiros } from "./parcelas.calc.js";
import { modoEstoque } from "../estoque/configuracao.js";
import { EstoqueError, produtosComEstoque, statusSaldoEstoque } from "../estoque/estoque.js";
import { descontarItens } from "../estoque/valorizacao.calc.js";
import { planejarSaidaTx, registrarSaidaValorizadaTx, registrarEntradaValorizadaTx, registrarInversoValorizadoTx, travarValorizacaoTx } from "../estoque/valorizacao.js";
import { exigirEstornoForaDoPredecessorTx } from "../estoque/estorno-embalagem.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { custoEstoqueRepresentavel, mensagemQuantidadeEstoque, quantidadeEstoqueRepresentavel, resolverDataFisica, valorEstoqueRepresentavel } from "../estoque/validacoes.js";
import { rotuloUnidade } from "../estoque/unidades.js";
import { conferirQuantidadesPartidas, conferirSaldoEstornoPartidasTx, prepararPartidasTx } from "../estoque/partidas.js";
import type { z } from "zod";
import type { liquidacaoSchema, operacaoSchema, simulacaoParcelasSchema, transacaoAvulsaSchema, transferenciaSchema } from "./schemas.js";
import { conferirReenvioOperacaoTx, reservarConfirmacaoTx, hashConfirmacao, includeOperacaoConfirmada, versaoComercialLeitePublica } from "./idempotencia.js";
import { procedimentosOperacaoServico } from "../pecuaria/sanidade/servicos.js";
import { tentativaComAtribuicaoServico, aplicacaoComConsumoOuAtribuicao } from "../pecuaria/reproducao/atribuicoes-servico.js";
import { METODO_LEITE, registrarBaixaLeiteTx, valoresMovimentosLeiteTx, type PlanoBaixaLeite } from "../estoque/leite.js";
import { concluirAnimaisTx, contarItensAnimais, estornarAnimaisTx, prepararAnimaisTx, temItensAnimais, type ContextoAnimaisOperacao } from "./compra-animais.js";
import { normalizarComposicao, rotuloComposicao } from "../pecuaria/rebanho/composicao.calc.js";
import { timeoutTransacaoAnimais, transacaoPecuaria } from "../pecuaria/transacao.js";
import { prefixarCampoErro, resolverProdutoIdTx } from "../estoque/produtos-catalogo.js";
import { unidadePorRotulo } from "../estoque/produtos-catalogo.calc.js";
import { exigirModoContas, lerConfiguracaoGastosTx, movimentosContaVisiveis, operacoesBancarias, podeExporVinculoBancario, resolverVinculoFinanceiro } from "./configuracao-gastos.js";

import { apresentarPagamentoFolha, estornarPagamentoFolhaTx } from "./folha-pagamento.js";
import { apresentarPreparacaoFolha } from "./folha.js";
import { operacaoSemFolha, timeoutEscritaFolha, transacaoSemDadosSalariais, travarFinanceiroFolha } from "./folha.regras.js";

type OperacaoInput = z.infer<typeof operacaoSchema> & { propriedadeId: number; usuarioId?: number | null };
type LiquidacaoInput = z.infer<typeof liquidacaoSchema> & { usuarioId?: number | null; propriedadeId?: number };
type TransferenciaInput = z.infer<typeof transferenciaSchema> & { propriedadeId: number; usuarioId?: number | null };
type TransacaoAvulsaInput = z.infer<typeof transacaoAvulsaSchema> & { propriedadeId: number; usuarioId?: number | null };
type ContextoEstorno = { propriedadeId: number; usuarioId?: number | null; verSalarios?: boolean };
type SimulacaoParcelasInput = z.infer<typeof simulacaoParcelasSchema>;

// Prefixo padronizado da descrição do estorno gerado por um cancelamento de
// operação — usado tanto para criar a descrição quanto (no client) para
// detectar que uma reversão no extrato veio de um cancelamento e linkar de volta.
export const PREFIXO_CANCELAMENTO_OPERACAO = "Cancelamento da operação #";

function conferirFaixaComercial(valor: Prisma.Decimal): void {
  if (!valor.isFinite() || valor.isNegative() || valor.gt("999999999999.99"))
    throw new FinanceiroError("VALIDACAO", "O valor líquido somado à logística excede a faixa monetária permitida", "valorTotal");
}

function conferirCentavos(valor: Prisma.Decimal.Value, campo: string) {
  if (!valorEmCentavos(valor)) throw new FinanceiroError("VALIDACAO", "Informe um valor com até duas casas decimais", campo);
}

function converterItemPorEmbalagem(item: OperacaoInput["itens"][number], produto: Parameters<typeof resolverEmbalagemMovimento>[0], indice: number) {
  const campo = `itens.${indice}`;
  const embalagem = resolverEmbalagemMovimento(produto);
  if (item.embalagemConferida && (
    !embalagem || item.embalagemConferida.unidadeEstoque !== embalagem.unidadeEstoque ||
    !embalagem.conteudoEstoque.eq(item.embalagemConferida.conteudoEstoque)
  )) throw new FinanceiroError("CONFLITO", "O conteúdo da embalagem mudou. Confira a quantidade a receber antes de confirmar.", `${campo}.unidade`);
  if (!embalagem) throw new FinanceiroError("VALIDACAO", "Use a unidade de estoque ou cadastre uma apresentação de embalagem com conteúdo compatível.", `${campo}.unidade`);

  const quantidadeEstoque = quantidadeDaEmbalagem(new Prisma.Decimal(item.quantidade), embalagem.conteudoEstoque, `${campo}.quantidade`);
  const partidas = item.partidas?.map((lote, i) => ({
    ...lote,
    quantidade: quantidadeDaEmbalagem(new Prisma.Decimal(lote.quantidade), embalagem.conteudoEstoque, `${campo}.partidas.${i}.quantidade`).toString(),
  }));
  return {
    conteudoEstoque: embalagem.conteudoEstoque,
    quantidadeEstoque,
    partidas,
    snapshot: {
      versao: 1,
      conteudo: embalagem.conteudoEstoque.toString(),
      unidadeEstoque: embalagem.unidadeEstoque,
      quantidadeEstoque: quantidadeEstoque.toString(),
      rotulo: embalagem.rotulo,
      conteudoApresentacao: embalagem.conteudo.toString(),
      unidadeApresentacao: embalagem.unidade,
      origem: embalagem.origem,
    },
  };
}

const incluiEstoque = new Set(["COMPRA_ESTOQUE", "INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"]);
const retiraEstoque = new Set(["VENDA", "DEVOLUCAO"]);
const documentoPublico = { id: true, tipo: true, nome: true, numero: true, mimeType: true, tamanhoBytes: true, createdAt: true } as const;

function tipoCompromisso(tipoOperacao: string): TipoCompromisso {
  return tipoOperacao === "VENDA" || tipoOperacao === "DEVOLUCAO" ? "RECEBER" : "PAGAR";
}

function tipoTransacao(tipoOperacao: string): TipoTransacaoFinanceira {
  if (tipoOperacao === "VENDA" || tipoOperacao === "DEVOLUCAO") return "RECEBIMENTO";
  if (tipoOperacao === "APORTE") return "APORTE";
  if (tipoOperacao === "RETIRADA") return "RETIRADA";
  return "PAGAMENTO";
}

function direcaoTransacao(tipo: TipoTransacaoFinanceira): DirecaoMovimentoConta {
  return tipo === "RECEBIMENTO" || tipo === "APORTE" ? "ENTRADA" : "SAIDA";
}

export async function criarTransacaoFinanceira(
  tx: Prisma.TransactionClient,
  input: {
    tipo: TipoTransacaoFinanceira; data: Date; valor: Prisma.Decimal.Value; descricao?: string; operacaoId?: string;
    parceiroId?: string; propriedadeId: number; formaPagamento?: z.infer<typeof transacaoAvulsaSchema>["formaPagamento"];
    vinculo: ReturnType<typeof resolverVinculoFinanceiro>;
    usuarioId?: number | null;
    conferenciaSaldo?: { intencao: unknown; ciencia: CienciaSaldo };
  },
) {
  conferirCentavos(input.valor, "valor");
  const valor = exigirPositivo(input.valor);
  await exigirPeriodoAberto(tx, input.propriedadeId, input.data);
  const vinculo = input.vinculo;
  if (vinculo.modo === "CONTAS") {
    if (input.conferenciaSaldo) await conferirSaldoNegativo(tx, { propriedadeId: input.propriedadeId, contaId: vinculo.contaId, valor, ...input.conferenciaSaldo });
    else await travarContasSaldo(tx, [vinculo.contaId], input.propriedadeId);
    await exigirContaAtiva(tx, vinculo.contaId, input.propriedadeId);
  }
  return tx.transacaoFinanceira.create({
    data: {
      tipo: input.tipo,
      data: input.data,
      valorTotal: valor,
      descricao: input.descricao,
      operacaoId: input.operacaoId,
      parceiroId: input.parceiroId,
      propriedadeId: input.propriedadeId,
      criadoPorId: input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null,
      formaPagamento: input.formaPagamento,
      ...(vinculo.modo === "CONTAS"
        ? { movimentos: { create: { contaId: vinculo.contaId, direcao: direcaoTransacao(input.tipo), valor } } }
        : { semMovimentoConta: true, bancoReferencia: vinculo.bancoReferencia }),
    },
    include: { movimentos: true },
  });
}

/** Uma consulta para todos os centros usados na operação (cabeçalho + itens).
 * Devolve id → nome só dos ativos; quem chamou decide o campo do erro. */
async function resolverCentros(tx: Prisma.TransactionClient, ids: string[], historicos: string[] = []) {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map<string, string>();
  const centros = await tx.centroCusto.findMany({ where: { id: { in: unicos }, ...(historicos.length ? { OR: [{ ativo: true }, { id: { in: historicos } }] } : { ativo: true }) }, select: { id: true, nome: true } });
  return new Map(centros.map((centro) => [centro.id, centro.nome]));
}

type EfeitoLeite = { modo: "RETIRAR"; produtoId: string; plano: PlanoBaixaLeite } | { modo: "RETIRADA_EXISTENTE"; produtoId: string; retiradaId: string } | { modo: "FECHAMENTO_PERIODO"; comercialId: string };
/**
 * Itens com `produtoCatalogoId` adotam o item do catálogo na mesma transação (docs/produtos.md, Adoção):
 * a unidade da linha ou a da embalagem comprovada e a categoria da própria linha. Os campos
 * sem escolha explícita recorrem ao catálogo. Os itens resolvidos passam a usar `produtoId`.
 */
async function resolverProdutosItensTx(tx: Prisma.TransactionClient, { itens, tipo, usuarioId }: OperacaoInput) {
  const resolvidos: OperacaoInput["itens"] = [];
  for (const [indice, item] of itens.entries()) {
    const { produtoCatalogoId, ...resto } = item;
    if (!produtoCatalogoId) { resolvidos.push(resto); continue; }
    try {
      const produtoId = await resolverProdutoIdTx(tx, {
        produtoId: item.produtoId, produtoCatalogoId, unidade: unidadePorRotulo(item.unidade), categoriaId: item.categoriaId,
        porEmbalagem: item.unidade === "embalagem" && aceitaEntradaPorEmbalagem(tipo),
      }, usuarioId);
      resolvidos.push({ ...resto, produtoId });
    } catch (erro) { throw prefixarCampoErro(erro, `itens.${indice}.`); }
  }
  return resolvidos;
}

/** A compra para consumo direto também permite adotar referências de serviço. */
const TIPOS_QUE_ACEITAM_CATALOGO: readonly string[] = ["COMPRA_ESTOQUE", "INVENTARIO_INICIAL", "BONIFICACAO", "COMPRA_CONSUMO_DIRETO"];
function exigirCatalogoPermitido(entrada: OperacaoInput) {
  if (TIPOS_QUE_ACEITAM_CATALOGO.includes(entrada.tipo)) return;
  const indice = entrada.itens.findIndex((item) => item.produtoCatalogoId);
  if (indice >= 0) throw new FinanceiroError("VALIDACAO", "Selecione um produto já cadastrado na fazenda para este tipo de operação", `itens.${indice}.produtoCatalogoId`);
}

async function criarOperacaoTx(tx: Prisma.TransactionClient, entrada: OperacaoInput, leite?: EfeitoLeite, ciencia?: CienciaSaldo) {
    let input = entrada;
    if (input.tipo === "AJUSTE_ESTOQUE") throw new FinanceiroError("VALIDACAO", "Use a conferência de ajuste do Estoque para preservar a base de valor", "tipo");
    if (["INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"].includes(input.tipo) && !input.documentacaoValor) throw new FinanceiroError("VALIDACAO", "Informe referência e evidência do valor disponibilizado, inclusive quando for zero", "documentacaoValor");
    exigirCatalogoPermitido(input);
    const reenvio = await conferirReenvioOperacaoTx(tx, input);
    if (reenvio) return reenvio;
    const hoje = hojeFazendaDate();
    const dataFisicaValida = Number.isFinite(input.data.getTime())
      && resolverDataFisica(input.data.toISOString().slice(0, 10), hoje.toISOString().slice(0, 10)) != null;
    if (incluiEstoque.has(input.tipo) && !dataFisicaValida) {
      throw new FinanceiroError("VALIDACAO", "A data da entrada no estoque deve ser válida e até hoje", "data");
    }
    await exigirPeriodoAberto(tx, input.propriedadeId, input.data);
    if (input.itens.some((item) => item.produtoCatalogoId)) input = { ...input, itens: await resolverProdutosItensTx(tx, input) };
    if (input.parceiroId && input.tipo !== "COMPRA_CONSUMO_DIRETO") await exigirParceiroAtivo(tx, input.parceiroId, input.tipo);
    let animaisOriginais: string[] = [];
    if (input.corrigeOperacaoId) {
      const original = await tx.operacao.findFirst({ where: { id: input.corrigeOperacaoId, propriedadeId: input.propriedadeId }, include: { versaoComercialLeite: true, fechamentoComercialLeite: true, itens: { where: { animalId: { not: null } }, select: { animalId: true } } } });
      if (!original || original.tipo === "PAGAMENTO_FOLHA_SALARIAL" || original.tipo === "FOLHA_SALARIAL") {
        throw new FinanceiroError("NAO_ENCONTRADO", "Operação original da correção não encontrada");
      }
      if (original.status !== "CANCELADA") throw new FinanceiroError("CONFLITO", "Somente uma operação cancelada pode receber uma correção");
      if (original.fechamentoComercialLeite && leite?.modo !== "FECHAMENTO_PERIODO") throw new FinanceiroError("CONFLITO", "Corrija o fechamento pelo fluxo de leite, preservando todas as retiradas");
      if (original.versaoComercialLeite && leite?.modo !== "RETIRADA_EXISTENTE") throw new FinanceiroError("CONFLITO", "Corrija esta venda pelo fluxo de leite, preservando a retirada original");
      if ((original.tipo === "COMPRA_ANIMAIS") !== (input.tipo === "COMPRA_ANIMAIS")) throw new FinanceiroError("CONFLITO", "A correção de uma compra de animais continua sendo compra de animais", "tipo");
      if (original.tipo === "COMPRA_ANIMAIS") await exigirCorrecaoForaDeArremateTx(tx, original.id);
      animaisOriginais = (original.itens ?? []).flatMap((item) => item.animalId ? [item.animalId] : []);
    }
    if (leite?.modo === "FECHAMENTO_PERIODO") {
      const comercial = await tx.operacaoComercialLeite.findFirst({ where: { id: leite.comercialId, propriedadeId: input.propriedadeId }, include: { retiradas: true } });
      if (!comercial || !comercial.retiradas.length || input.tipo !== "VENDA" || input.parceiroId !== comercial.parceiroId || input.itens.length !== 1 || input.itens.some(i => i.produtoId || i.estocavel) || !input.centroCustoId)
        throw new FinanceiroError("CONFLITO", "O fechamento deve preservar sítio, comprador e retiradas existentes, com centro de custo explícito");
      if (input.corrigeOperacaoId && !await tx.fechamentoOperacaoLeite.findFirst({ where: { comercialId: comercial.id, operacaoId: input.corrigeOperacaoId } }))
        throw new FinanceiroError("CONFLITO", "A correção deve substituir o fechamento desta operação de leite");
    }
    let historicoComercial: { centroCustoId: string | null; item: ItemOperacao } | null = null;
    if (leite?.modo === "RETIRADA_EXISTENTE") {
      const anterior = input.corrigeOperacaoId ? await tx.versaoComercialVendaLeite.findFirst({ where: { operacaoId: input.corrigeOperacaoId, retiradaId: leite.retiradaId, operacao: { propriedadeId: input.propriedadeId, status: "CANCELADA" } }, include: { retirada: true, operacao: { include: { itens: true } } } }) : null;
      const item = input.itens[0];
      if (!anterior || input.tipo !== "VENDA" || input.itens.length !== 1 || item.produtoId !== leite.produtoId || item.produtoId !== anterior.retirada.produtoId || !anterior.retirada.quantidade.eq(item.quantidade) || anterior.retirada.propriedadeId !== input.propriedadeId || anterior.retirada.status !== "CONFIRMADO" || anterior.retirada.reversaoDeId || input.data.getTime() !== anterior.operacao.data.getTime())
        throw new FinanceiroError("CONFLITO", "A correção comercial precisa conservar produto, litros, data e retirada confirmada");
      if (anterior.operacao.itens.length !== 1) throw new FinanceiroError("CONFLITO", "Venda original sem item único comprovado");
      historicoComercial = { centroCustoId: anterior.operacao.centroCustoId, item: anterior.operacao.itens[0] };
    }
    const produtosIds = input.itens.flatMap((item) => item.produtoId ? [item.produtoId] : []);
    await travarValorizacaoTx(tx, produtosIds);
    const produtos = produtosIds.length
      ? await tx.produto.findMany({ where: { id: { in: produtosIds }, ...(historicoComercial ? {} : { ativo: true }) }, include: { centrosCusto: { select: { centroCustoId: true } }, produtoCatalogo: true } })
      : [];
    const produtosPorId = new Map(produtos.map((produto) => [produto.id, produto]));
    for (const [indice, item] of input.itens.entries()) {
      const produto = item.produtoId ? produtosPorId.get(item.produtoId) : undefined;
      if (entrada.tipo === "COMPRA_CONSUMO_DIRETO" && entrada.itens[indice].produtoCatalogoId && !produto?.servico)
        throw new FinanceiroError("VALIDACAO", "Para consumo direto, escolha um produto da fazenda ou um serviço do catálogo.", `itens.${indice}.produtoCatalogoId`);
      if (produto?.servico && incluiEstoque.has(input.tipo))
        throw new FinanceiroError("VALIDACAO", "Para lançar um serviço, use compra para consumo direto.", `itens.${indice}.produtoId`);
    }
    if (input.parceiroId && input.tipo === "COMPRA_CONSUMO_DIRETO") {
      const apenasServicos = input.itens.length > 0 && input.itens.every(item => item.produtoId && produtosPorId.get(item.produtoId)?.servico);
      await exigirParceiroAtivo(tx, input.parceiroId, apenasServicos ? "SERVICO" : input.tipo);
    }
    // Produto com exatamente um centro cadastrado o transmite ao item; com vários
    // (ou nenhum) o item fica sem centro próprio e herda o da operação.
    const centroUnicoDoProduto = (produto: (typeof produtos)[number] | undefined) =>
      produto && produto.centrosCusto.length === 1 ? produto.centrosCusto[0].centroCustoId : null;
    const centrosItens = input.itens.map((item) => item.centroCustoId === undefined ? centroUnicoDoProduto(produtosPorId.get(item.produtoId ?? "")) : item.centroCustoId);
    // Quem decide se o item entra/sai do estoque é o TIPO da operação, não o
    // produto: nos tipos que põem no estoque (compra para estoque, inventário,
    // bonificação, produção) e no ajuste, todo item com produto (ou marcado
    // estocável pelo cliente) é estocável; nos demais tipos nenhum é. O snapshot
    // ItemOperacao.estocavel grava essa decisão.
    // Venda e devolução movimentam produtos com entrada no estoque físico aplicável.
    const temEfeitoEstoque = incluiEstoque.has(input.tipo) || retiraEstoque.has(input.tipo);
    const produtosEmLitros = produtos.filter(p => p.unidade === "L").map(p => p.id);
    if (temEfeitoEstoque && !leite && produtosEmLitros.length && await modoEstoque(tx) === "UNICO") {
      const producaoLeite = await tx.movimentoEstoque.findFirst({
        where: { produtoId: { in: produtosEmLitros }, metodoValorizacao: METODO_LEITE },
        select: { produtoId: true },
      });
      if (producaoLeite) {
        const indice = input.itens.findIndex(item => item.produtoId === producaoLeite.produtoId);
        throw new FinanceiroError("CONFLITO", "Este produto tem origens de produção de leite. Registre a operação no fluxo de leite do sítio da origem.", `itens.${indice}.produtoId`);
      }
    }
    const comEstoque = retiraEstoque.has(input.tipo) ? await produtosComEstoque(tx, produtosIds, input.propriedadeId) : null;
    const estocavelItens = input.itens.map((item) => {
      if (!temEfeitoEstoque) return false;
      if (comEstoque && item.produtoId != null) return comEstoque.has(item.produtoId);
      return item.estocavel || item.produtoId != null;
    });
    if (retiraEstoque.has(input.tipo) && estocavelItens.some(Boolean) && !dataFisicaValida) {
      throw new FinanceiroError("VALIDACAO", "A data da saída do estoque deve ser válida e até hoje", "data");
    }
    const centros = await resolverCentros(tx, [input.centroCustoId ?? null, ...centrosItens].flatMap((id) => id ? [id] : []),
      historicoComercial ? [historicoComercial.centroCustoId, historicoComercial.item.centroCustoId].flatMap(id => id ? [id] : []) : []);
    if (input.centroCustoId && !centros.has(input.centroCustoId)) throw new FinanceiroError("VALIDACAO", "Selecione um centro de custo ativo", "centroCustoId");
    centrosItens.forEach((id, indice) => {
      if (id && !centros.has(id)) throw new FinanceiroError("VALIDACAO", "Selecione um centro de custo ativo", `itens.${indice}.centroCustoId`);
      // Item não estocável sem centro efetivo (próprio ou da operação) não tem
      // onde parar nos relatórios; estocável pode ficar sem centro (o consumo
      // futuro decide).
      if (!estocavelItens[indice] && !(id ?? input.centroCustoId)) {
        throw new FinanceiroError("VALIDACAO", "Informe o centro de custo deste item ou um centro padrão para a operação", `itens.${indice}.centroCustoId`);
      }
    });
    const conversoes = input.itens.map((item, indice) => {
      const produto = item.produtoId ? produtosPorId.get(item.produtoId) : undefined;
      if (estocavelItens[indice] && !produto) {
        throw new FinanceiroError("VALIDACAO", `O item “${item.descricao}” movimenta estoque e precisa apontar para um produto ativo`);
      }
      if (!estocavelItens[indice] && item.partidas?.length) throw new FinanceiroError("VALIDACAO", "Lotes só podem ser informados para item que movimenta estoque");
      if (item.unidade === "embalagem" && aceitaEntradaPorEmbalagem(input.tipo)) {
        if (!produto || !estocavelItens[indice]) throw new FinanceiroError("VALIDACAO", "Selecione um produto para informar embalagens.", `itens.${indice}.produtoId`);
        return converterItemPorEmbalagem(item, produto, indice);
      }
      if (estocavelItens[indice] && produto) {
        if (item.unidade.trim().toLocaleLowerCase() !== rotuloUnidade(produto.unidade).toLocaleLowerCase()) {
          throw new FinanceiroError("VALIDACAO", `Informe a quantidade na unidade do produto (${rotuloUnidade(produto.unidade)}).`, `itens.${indice}.unidade`);
        }
        const quantidade = new Prisma.Decimal(item.quantidade);
        const campo = `itens.${indice}.quantidade`;
        if (!quantidadeEstoqueRepresentavel(quantidade)) throw new FinanceiroError("VALIDACAO", mensagemQuantidadeEstoque, campo);
        if (exigeContagemInteira(produto) && !quantidade.isInteger()) {
          throw new FinanceiroError("VALIDACAO", "Informe uma quantidade inteira para este produto", campo);
        }
      }
      return null;
    });

    for (const [indice, item] of input.itens.entries()) {
      if (!estocavelItens[indice] || !item.partidas?.length) continue;
      const conversao = conversoes[indice];
      const produto = produtosPorId.get(item.produtoId!)!;
      try {
        conferirQuantidadesPartidas(conversao?.partidas ?? item.partidas, conversao?.quantidadeEstoque ?? new Prisma.Decimal(item.quantidade), {
          contagemInteira: exigeContagemInteira(produto),
        });
      } catch (erro) {
        if (erro instanceof EstoqueError) throw new FinanceiroError("VALIDACAO", erro.message, `itens.${indice}.partidas`);
        throw erro;
      }
    }

    const categorizar = async (categoriaId: string | null | undefined) => {
      if (historicoComercial && categoriaId === historicoComercial.item.categoriaId) {
        const anterior = historicoComercial.item;
        return { categoriaId: anterior.categoriaId, categoriaNome: anterior.categoriaNome };
      }
      const categoria = categoriaId ? await tx.categoria.findFirst({ where: { id: categoriaId, ativo: true } }) : null;
      if (categoriaId && !categoria) throw new FinanceiroError("VALIDACAO", "Selecione uma categoria ativa", "categoriaId");
      return { categoriaId: categoria?.id ?? null, categoriaNome: categoria?.nome ?? null };
    };
    // Animais entram (ou são conferidos) depois das validações dos itens e antes de gravar a
    // operação, na mesma transação: uma recusa do Rebanho desfaz tudo.
    const contextoAnimais: ContextoAnimaisOperacao = { tipo: input.tipo, data: input.data, propriedadeId: input.propriedadeId, parceiroId: input.parceiroId,
      corrigeOperacaoId: input.corrigeOperacaoId, animaisOriginais, usuarioId: input.usuarioId, itens: input.itens };
    const animalIds = input.tipo === "COMPRA_ANIMAIS" || temItensAnimais(input) || animaisOriginais.length ? await prepararAnimaisTx(tx, contextoAnimais) : input.itens.map(() => null);
    const itens = await Promise.all(input.itens.map(async (item, indice) => ({
      ordem: indice + 1,
      produtoId: item.produtoId,
      ...(animalIds[indice] ? { animalId: animalIds[indice]! } : {}),
      centroCustoId: centrosItens[indice],
      centroCustoNome: historicoComercial && centrosItens[indice] === historicoComercial.item.centroCustoId ? historicoComercial.item.centroCustoNome
        : centrosItens[indice] ? centros.get(centrosItens[indice]!) ?? null : null,
      descricao: item.descricao,
      quantidade: new Prisma.Decimal(item.quantidade),
      ...(conversoes[indice] ? { embalagemSnapshot: conversoes[indice].snapshot } : {}),
      unidade: item.unidade,
      // Quando o item vem por valor total, `valorTotal` é o campo autoritativo
      // (é ele que soma para o total da operação, nunca a reconstrução
      // quantidade × unitário). `valorUnitario` aqui é só um derivado para
      // exibição/relatório e é arredondado explicitamente às 4 casas da
      // coluna — sem isso, quocientes não exatos (ex.: 100 ÷ 3) dependeriam
      // do arredondamento implícito do driver do Postgres ao gravar.
      valorUnitario: item.valorTotal === undefined
        ? new Prisma.Decimal(item.valorUnitario ?? 0)
        : dinheiro(item.valorTotal).div(item.quantidade).toDecimalPlaces(4),
      valorTotal: item.valorTotal === undefined
        ? dinheiro(new Prisma.Decimal(item.quantidade).mul(item.valorUnitario ?? 0))
        : dinheiro(item.valorTotal),
      estocavel: estocavelItens[indice],
      ...(item.partidas?.length ? { partidasSnapshot: item.partidas as Prisma.InputJsonValue } : {}),
      ...await categorizar(item.categoriaId === undefined ? produtosPorId.get(item.produtoId ?? "")?.categoriaId : item.categoriaId),
    })));
    if ((input.descontoComercial || input.logistica) && !["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS"].includes(input.tipo))
      throw new FinanceiroError("VALIDACAO", "Desconto comercial e logística próprios deste fluxo são informados nas compras");
    const composicao = descontarItens(itens.map((item,i) => ({ valor: item.valorTotal, elegivel: input.itens[i].elegivelDesconto !== false })), input.descontoComercial ?? 0, input.distribuicaoDesconto);
    for (const [i, parte] of composicao.entries()) if (!parte.desconto.isZero()) {
      itens[i].valorTotal = parte.valorLiquido;
      itens[i].valorUnitario = parte.valorLiquido.div(itens[i].quantidade).toDecimalPlaces(4);
    }
    for (const [indice, item] of itens.entries()) {
      if (!item.estocavel) continue;
      if (!valorEstoqueRepresentavel(item.valorTotal)) {
        throw new FinanceiroError("VALIDACAO", "O valor total do item excede a faixa monetária permitida", `itens.${indice}.valorTotal`);
      }
      if (!custoEstoqueRepresentavel(item.valorUnitario.toDecimalPlaces(4))) {
        throw new FinanceiroError("VALIDACAO", "O valor unitário do item excede a faixa monetária permitida", `itens.${indice}.valorUnitario`);
      }
    }
    if (input.logistica) {
      const centroLogistica = input.logistica.centroCustoId ?? input.centroCustoId;
      if (!centroLogistica) throw new FinanceiroError("VALIDACAO", "Informe centro de custo para a logística", "logistica.centroCustoId");
      const centro = await tx.centroCusto.findFirst({ where: { id: centroLogistica, ativo: true } });
      if (!centro) throw new FinanceiroError("VALIDACAO", "Centro de custo da logística inválido", "logistica.centroCustoId");
      const valor = dinheiro(input.logistica.valor);
      itens.push({ ordem: itens.length+1, produtoId: undefined, centroCustoId: centro.id, centroCustoNome: centro.nome, descricao: input.logistica.descricao,
        quantidade: new Prisma.Decimal(1), unidade: "un", valorUnitario: valor, valorTotal: valor, estocavel: false,
        ...await categorizar(input.logistica.categoriaId) });
    }
    const categoriaOperacao = await categorizar(itens.length ? null : input.categoriaId);
    const totalItens = totalItensFinanceiros(itens);
    const valorTotal = input.valorTotal === undefined ? totalItens : dinheiro(input.valorTotal);
    if (itens.length > 0 && input.valorTotal !== undefined && !totalItens.equals(valorTotal)) {
      throw new FinanceiroError("VALIDACAO", "O valor total informado deve corresponder à soma dos itens");
    }
    conferirFaixaComercial(valorTotal);
    if (valorTotal.isNegative()) throw new FinanceiroError("VALIDACAO", "O valor total da operação não pode ser negativo");

    const financeiro = input.financeiro;
    const imediato = financeiro.condicao === "A_VISTA" || financeiro.condicao === "PARCIAL" ? financeiro : null;
    const parcelas = financeiro.condicao === "A_PRAZO" || financeiro.condicao === "PARCIAL" ? financeiro.parcelas : [];
    if (financeiro.condicao === "PARCIAL") conferirCentavos(financeiro.valorPago, "financeiro.valorPago");
    if (financeiro.condicao === "PARCIAL" || financeiro.condicao === "A_PRAZO") {
      const futuro = parcelas.reduce((soma, parcela, indice) => {
        conferirCentavos(parcela.valor, `financeiro.parcelas.${indice}.valor`);
        return soma.plus(parcela.valor);
      }, new Prisma.Decimal(0));
      const pago = financeiro.condicao === "PARCIAL" ? financeiro.valorPago : 0;
      if (!futuro.plus(pago).equals(valorTotal)) {
        const mensagem = financeiro.condicao === "PARCIAL" ? "O valor pago somado às parcelas deve ser igual ao total da operação" : "A soma das parcelas deve ser igual ao total da operação";
        throw new FinanceiroError("VALIDACAO", mensagem);
      }
    }
    const bancario = operacoesBancarias.has(input.tipo);
    const configuracao = financeiro.condicao !== "SEM_EFEITO_FINANCEIRO" || bancario ? await lerConfiguracaoGastosTx(tx, input.propriedadeId) : null;
    if (bancario && configuracao) exigirModoContas(configuracao);
    const vinculo = imediato && configuracao ? resolverVinculoFinanceiro(configuracao, imediato, "financeiro.") : null;

    const operacao = await tx.operacao.create({
      data: {
        tipo: input.tipo,
        status: "CONFIRMADA",
        data: input.data,
        descricao: input.descricao,
        valorTotal,
        ...(input.descontoComercial != null || input.logistica ? { composicaoComercial: { versao: 1,
          itens: composicao.map((p,i) => ({ ordem: i+1, bruto: p.valorBruto.toFixed(2), desconto: p.desconto.toFixed(2), liquido: p.valorLiquido.toFixed(2), elegivel: input.itens[i].elegivelDesconto !== false })),
          logistica: input.logistica ? { valor: dinheiro(input.logistica.valor).toFixed(2), descricao: input.logistica.descricao, categoriaId: input.logistica.categoriaId, centroCustoId: input.logistica.centroCustoId ?? input.centroCustoId ?? null, obrigacao: "MESMO_FORNECEDOR" } : null,
          descontoComercial: dinheiro(input.descontoComercial ?? 0).toFixed(2) } } : {}),
        propriedadeId: input.propriedadeId,
        parceiroId: input.parceiroId,
        ...categoriaOperacao,
        centroCustoId: input.centroCustoId,
        corrigeOperacaoId: input.corrigeOperacaoId,
        precoAnimais: input.tipo === "COMPRA_ANIMAIS" ? input.precoAnimais ?? null : null,
        criadoPorId: input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null,
        itens: { create: itens },
      },
      include: { itens: true },
    });

    if (temEfeitoEstoque && leite?.modo !== "RETIRADA_EXISTENTE" && leite?.modo !== "FECHAMENTO_PERIODO") {
      const tipoMovimento = retiraEstoque.has(input.tipo) ? "SAIDA" : "ENTRADA";
      const origem = input.tipo === "COMPRA_ESTOQUE" ? "COMPRA" : input.tipo === "INVENTARIO_INICIAL" ? "INVENTARIO_INICIAL"
        : input.tipo === "BONIFICACAO" ? "BONIFICACAO" : input.tipo === "PRODUCAO" ? "PRODUCAO"
          : input.tipo === "DEVOLUCAO" ? "DEVOLUCAO" : "AJUSTE_INVENTARIO";
      const itensEstoque = operacao.itens.filter((item) => item.estocavel && item.produtoId);
      // A saída usa a valorização do estoque físico; a entrada usa o valor do próprio item.
      for (const item of itensEstoque) {
        const indice = item.ordem - 1;
        const entrada = input.itens[indice];
        const conversao = conversoes[indice];
        const produto = produtosPorId.get(item.produtoId!)!;
        const quantidadeEstoque = conversao?.quantidadeEstoque ?? item.quantidade;
        const distribuicao = await prepararPartidasTx(tx, {
          produtoId: produto.id, rastrearPartidas: produto.rastrearPartidas, propriedadeId: input.propriedadeId,
          tipo: tipoMovimento, data: input.data, quantidade: quantidadeEstoque,
          partidas: conversao?.partidas ?? entrada.partidas,
          usuarioId: input.usuarioId,
          ...(exigeContagemInteira(produto) ? { contagemInteira: true } : {}),
        }).catch((erro: unknown) => {
          if (erro instanceof EstoqueError && (erro.code === "VALIDACAO" || erro.code === "CONFLITO")) {
            throw new FinanceiroError(erro.code, erro.message, `itens.${item.ordem - 1}.partidas`);
          }
          throw erro;
        });
        const planoLeite = leite?.modo === "RETIRAR" && leite.produtoId === produto.id ? leite.plano : null;
        const plano = tipoMovimento === "SAIDA" && !planoLeite ? await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId: input.propriedadeId, data: input.data, quantidade: quantidadeEstoque, partidas: distribuicao, hoje }) : null;
        const valores = planoLeite ? { custoUnitario: planoLeite.valorTotal?.div(item.quantidade).toDecimalPlaces(4) ?? null, valorTotal: planoLeite.valorTotal }
          : plano ? { custoUnitario: plano.custoUnitario, valorTotal: plano.valorTotal } : { custoUnitario: conversao ? item.valorTotal.div(quantidadeEstoque).toDecimalPlaces(4) : item.valorUnitario, valorTotal: item.valorTotal };
        if (valores.custoUnitario != null && !custoEstoqueRepresentavel(valores.custoUnitario.toDecimalPlaces(4)))
          throw new FinanceiroError("VALIDACAO", "O custo por unidade de estoque excede a faixa permitida.", `itens.${indice}.valorUnitario`);
        if (valores.valorTotal != null && !valorEstoqueRepresentavel(valores.valorTotal)) {
          throw new FinanceiroError("VALIDACAO", "O valor total do movimento excede a faixa monetária permitida.", `itens.${indice}.valorTotal`);
        }
        const movimento = await tx.movimentoEstoque.create({ data: {
          produtoId: item.produtoId!, tipo: tipoMovimento, origem, data: input.data, quantidade: quantidadeEstoque,
          ...valores, ...(planoLeite ? { metodoValorizacao: METODO_LEITE } : {}), ...(input.documentacaoValor ? { evidenciaValor: { ...input.documentacaoValor, usuarioId: input.usuarioId ?? null, valorTotal: valores.valorTotal?.toFixed(2) ?? null } } : {}), operacaoId: operacao.id, itemOperacaoId: item.id,
          centroCustoId: item.centroCustoId ?? input.centroCustoId ?? null,
          propriedadeId: input.propriedadeId, criadoPorId: input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null,
          observacao: input.descricao,
          ...(distribuicao.length ? { alocacaoPartidaEstoques: { create: distribuicao.map((p) => ({ partidaId: p.partidaId, quantidade: p.quantidade })) } } : {}),
        } });
        if (planoLeite) await registrarBaixaLeiteTx(tx, movimento.id, planoLeite);
        else if (plano) await registrarSaidaValorizadaTx(tx, movimento.id, plano);
        else await registrarEntradaValorizadaTx(tx, movimento, distribuicao, undefined, hoje);
        if (distribuicao.length) await tx.itemOperacao.update({ where: { id: item.id }, data: {
          partidasSnapshot: distribuicao.map((p) => ({
            partidaId: p.partidaId, codigo: p.codigo, nome: p.nome, validade: p.validade?.toISOString().slice(0, 10) ?? null,
            quantidade: (conversao ? p.quantidade.div(conversao.conteudoEstoque) : p.quantidade).toString(),
            ...(conversao ? { quantidadeEstoque: p.quantidade.toString() } : {}),
            cienciaValidadeDesconhecida: p.cienciaValidadeDesconhecida,
          })),
        } });
      }
    }

    if (animalIds.some(Boolean)) await concluirAnimaisTx(tx, contextoAnimais, operacao, animalIds);

    const tipoParcela = tipoCompromisso(input.tipo);
    const incluiParcelaImediata = vinculo?.modo === "GASTOS";
    const totalParcelas = parcelas.length + Number(incluiParcelaImediata);
    if (imediato && vinculo) {
      const valor = imediato.condicao === "A_VISTA" ? valorTotal : dinheiro(imediato.valorPago);
      const transacao = await criarTransacaoFinanceira(tx, {
        tipo: tipoTransacao(input.tipo), data: input.data, valor, descricao: input.descricao, operacaoId: operacao.id,
        parceiroId: input.parceiroId, propriedadeId: input.propriedadeId, vinculo,
        formaPagamento: imediato.formaPagamento, usuarioId: input.usuarioId,
        ...(ciencia && ["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "SERVICO"].includes(input.tipo) ? { conferenciaSaldo: { intencao: entrada, ciencia } } : {}),
      });
      if (incluiParcelaImediata) {
        await tx.compromissoFinanceiro.create({ data: {
          operacaoId: operacao.id, parceiroId: input.parceiroId, tipo: tipoParcela,
          valorOriginal: valor, dataVencimento: input.data, status: "LIQUIDADO",
          parcelaImediata: true, numeroParcela: 1, totalParcelas,
          liquidacoes: { create: { transacaoId: transacao.id, valor } },
        } });
      }
    }
    for (const [indice, parcela] of parcelas.entries()) {
      await tx.compromissoFinanceiro.create({ data: {
        operacaoId: operacao.id, tipo: tipoParcela, valorOriginal: dinheiro(parcela.valor),
        dataVencimento: parcela.dataVencimento, numeroParcela: indice + 1 + Number(incluiParcelaImediata), totalParcelas,
        parceiroId: input.parceiroId,
      } });
    }

    await auditar(tx, { entidade: "Operacao", entidadeId: operacao.id, acao: "CONFIRMADA", usuarioId: input.usuarioId, depois: operacao });
    if (input.chave) await auditar(tx, { entidade: "Operacao", entidadeId: operacao.id, acao: "CONFIRMACAO_OPERACAO_IDEMPOTENTE", usuarioId: input.usuarioId,
      depois: { chave: input.chave, hash: hashConfirmacao(entrada), propriedadeId: input.propriedadeId } });
    return tx.operacao.findUniqueOrThrow({
      where: { id: operacao.id },
      include: includeOperacaoConfirmada,
    });
}

export function simularParcelas(input: SimulacaoParcelasInput) {
  const composicao = descontarItens(input.itens.map(item => ({ valor: totalItensFinanceiros([item]), elegivel: item.elegivelDesconto !== false })), input.descontoComercial ?? 0, input.distribuicaoDesconto);
  const totalOperacao = (input.itens.length ? composicao.reduce((v,p) => v.plus(p.valorLiquido), new Prisma.Decimal(0)) : dinheiro(input.valorTotal ?? 0)).plus(input.logistica?.valor ?? 0);
  conferirFaixaComercial(totalOperacao);
  const valorPagoAgora = dinheiro(input.valorPagoAgora ?? 0);
  const saldoAPrazo = dinheiro(totalOperacao.minus(valorPagoAgora));
  // `isPositive()` do decimal.js considera zero positivo (sinal +1) — usar
  // lessThanOrEqualTo(0) para realmente exigir saldo > 0 aqui.
  if (saldoAPrazo.lessThanOrEqualTo(0)) throw new FinanceiroError("VALIDACAO", "O saldo a prazo deve ser maior que zero", "valorPagoAgora");
  return {
    totalOperacao,
    composicaoComercial: composicao,
    valorPagoAgora,
    saldoAPrazo,
    parcelas: gerarParcelasFinanceiras(saldoAPrazo, input.quantidadeParcelas, input.frequencia, input.primeiroVencimento),
  };
}

export function confirmarRascunhoOperacao(tx: Prisma.TransactionClient, input: OperacaoInput, ciencia?: CienciaSaldo) {
  return criarOperacaoTx(tx, input, undefined, ciencia);
}

export async function criarOperacao(input: OperacaoInput, ciencia?: CienciaSaldo) {
  // Com animais, a escrita também é do Rebanho: mesma isolação serializável e repetição dele.
  if (envolveAnimais(input)) {
    try {
      return await transacaoPecuaria((tx) => criarOperacaoTx(tx, input, undefined, ciencia), { timeout: timeoutTransacaoAnimais(contarItensAnimais(input)) });
    } catch (erro) {
      // Um snapshot Serializable pode anteceder o commit de um reenvio idêntico;
      // após rollback, só um recibo completo e compatível autoriza recuperá-lo.
      if (input.chave) {
        const anterior = await transacaoValidada(tx => conferirReenvioOperacaoTx(tx, input));
        if (anterior) return anterior;
      }
      throw erro;
    }
  }
  return transacaoValidada((tx) => criarOperacaoTx(tx, input, undefined, ciencia));
}

/** Quantidade de animais ligados à operação (0 = não toca o Rebanho). */
export async function contarAnimaisOperacao(id: string, propriedadeId?: number): Promise<number> {
  return prisma.itemOperacao.count({ where: { operacaoId: id, animalId: { not: null }, ...(propriedadeId != null ? { operacao: { propriedadeId } } : {}) } });
}

export function envolveAnimais(input: { tipo: string; itens: Array<{ animal?: unknown; animalId?: string }> }): boolean {
  return input.tipo === "COMPRA_ANIMAIS" || temItensAnimais(input);
}

/** Somente a orquestração leiteira pode fornecer o plano conferido sob trava. */
export async function criarVendaLeiteTx(tx: Prisma.TransactionClient, input: OperacaoInput, plano: PlanoBaixaLeite) {
  const item = input.itens[0];
  if (input.tipo !== "VENDA" || plano.finalidade !== "VENDA" || input.itens.length !== 1 || !item?.produtoId || !plano.quantidade.eq(item.quantidade))
    throw new FinanceiroError("VALIDACAO", "Venda de leite exige um produto e a quantidade conferida no estoque");
  if (!input.chave) throw new FinanceiroError("VALIDACAO", "Venda leiteira exige uma chave de confirmação");
  const operacao = await criarOperacaoTx(tx, input, { modo: "RETIRAR", produtoId: item.produtoId, plano });
  if (operacao.versaoComercialLeite) return operacao;
  const retirada = operacao.movimentosEstoque.find(m => m.metodoValorizacao === METODO_LEITE && m.tipo === "SAIDA" && !m.reversaoDeId);
  if (!retirada) throw new FinanceiroError("CONFLITO", "A venda não possui retirada leiteira confirmada");
  const vinculo = await tx.versaoComercialVendaLeite.create({ data: { operacaoId: operacao.id, retiradaId: retirada.id, versao: 1,
    chave: input.chave, hash: hashConfirmacao(input), motivo: "Venda original com retirada física confirmada", criadoPorId: input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null }, select: versaoComercialLeitePublica });
  return { ...operacao, versaoComercialLeite: vinculo };
}

/** Fechamento de retiradas prévias: o executor conserva compromissos, pagamentos e auditoria. */
export function criarFechamentoPeriodoLeiteTx(tx: Prisma.TransactionClient, input: OperacaoInput, comercialId: string) {
  return criarOperacaoTx(tx, input, { modo: "FECHAMENTO_PERIODO", comercialId });
}

export type CorrecaoVendaLeiteInput = {
  operacaoId: string; versaoEsperada: number; chave: string; motivo: string; parceiroId: string; valorTotal: number;
  financeiro: OperacaoInput["financeiro"]; categoriaId?: string | null; centroCustoId?: string;
};

export async function corrigirVendaLeiteTx(tx: Prisma.TransactionClient, input: CorrecaoVendaLeiteInput, contexto: ContextoEstorno) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fin-confirmacao:${input.chave}`}))`;
  const hash = hashConfirmacao({ ...input, propriedadeId: contexto.propriedadeId });
  const reenvio = await tx.versaoComercialVendaLeite.findUnique({ where: { chave: input.chave } });
  if (reenvio) {
    if (reenvio.hash !== hash || reenvio.criadoPorId !== (contexto.usuarioId && contexto.usuarioId > 0 ? contexto.usuarioId : null))
      throw new FinanceiroError("CONFLITO", "Chave de correção usada com outros dados ou autor");
    return tx.operacao.findUniqueOrThrow({ where: { id: reenvio.operacaoId }, include: includeOperacaoConfirmada });
  }
  const include = { retirada: true, operacao: { include: { itens: true, transacoes: true, compromissos: { include: { liquidacoes: { include: { transacao: true } } } } } } } as const;
  const referencia = await tx.versaoComercialVendaLeite.findFirst({ where: { operacaoId: input.operacaoId, operacao: { propriedadeId: contexto.propriedadeId } }, include });
  if (!referencia) throw new FinanceiroError("NAO_ENCONTRADO", "Venda de leite não encontrada neste sítio");
  await travarValorizacaoTx(tx, [referencia.retirada.produtoId]);
  if (!await bloquearOperacao(tx, input.operacaoId, contexto.propriedadeId)) throw new FinanceiroError("NAO_ENCONTRADO", "Venda não encontrada");
  const versao = await tx.versaoComercialVendaLeite.findFirst({ where: { operacaoId: input.operacaoId, operacao: { propriedadeId: contexto.propriedadeId } }, include });
  if (!versao || versao.versao !== input.versaoEsperada || versao.operacao.status !== "CONFIRMADA") throw new FinanceiroError("CONFLITO", "A venda já foi substituída ou mudou; atualize antes de corrigir");
  const original = versao.operacao;
  if (await tx.alocacaoDemonstrativoLeite.findFirst({ where: { versaoVendaId: versao.id, ativo: true }, select: { id: true } }))
    throw new FinanceiroError("CONFLITO", "Anule explicitamente os demonstrativos ativos antes de corrigir esta venda");
  if (original.transacoes.some(t => t.status === "CONFIRMADA" && t.tipo !== "REVERSAO") || original.compromissos.some(c => c.liquidacoes.some(l => l.transacao.status === "CONFIRMADA")))
    throw new FinanceiroError("CONFLITO", "Há recebimento confirmado. Faça o estorno financeiro explícito pelo fluxo existente antes de corrigir a venda");
  await exigirPeriodoAberto(tx, contexto.propriedadeId, original.data);
  await exigirPeriodoAberto(tx, contexto.propriedadeId, versao.retirada.data);
  await exigirPeriodoAberto(tx, contexto.propriedadeId, new Date());
  if (original.itens.length !== 1 || original.itens[0].produtoId !== versao.retirada.produtoId || !original.itens[0].quantidade.eq(versao.retirada.quantidade))
    throw new FinanceiroError("CONFLITO", "Itens da venda divergem da retirada; reconcilie antes da correção");
  const item = original.itens[0];
  const dados: OperacaoInput = { tipo: "VENDA", chave: input.chave, data: original.data, descricao: original.descricao ?? "Venda de leite",
    propriedadeId: contexto.propriedadeId, usuarioId: contexto.usuarioId, corrigeOperacaoId: original.id, parceiroId: input.parceiroId,
    centroCustoId: input.centroCustoId ?? original.centroCustoId ?? undefined, financeiro: input.financeiro,
    itens: [{ produtoId: versao.retirada.produtoId, quantidade: Number(versao.retirada.quantidade), unidade: item.unidade, descricao: item.descricao,
      valorTotal: input.valorTotal, categoriaId: input.categoriaId === undefined ? item.categoriaId : input.categoriaId,
      centroCustoId: input.centroCustoId ?? item.centroCustoId, estocavel: true }] };
  await tx.compromissoFinanceiro.updateMany({ where: { operacaoId: original.id, status: { not: "CANCELADO" } }, data: { status: "CANCELADO" } });
  await tx.operacao.update({ where: { id: original.id }, data: { status: "CANCELADA" } });
  const substituta = await criarOperacaoTx(tx, dados, { modo: "RETIRADA_EXISTENTE", produtoId: versao.retirada.produtoId, retiradaId: versao.retiradaId });
  const vinculo = await tx.versaoComercialVendaLeite.create({ data: { operacaoId: substituta.id, retiradaId: versao.retiradaId, versao: versao.versao + 1,
    chave: input.chave, hash, motivo: input.motivo, criadoPorId: contexto.usuarioId && contexto.usuarioId > 0 ? contexto.usuarioId : null }, select: versaoComercialLeitePublica });
  await auditar(tx, { entidade: "Operacao", entidadeId: original.id, acao: "SUBSTITUIDA_COMERCIALMENTE", motivo: input.motivo, usuarioId: contexto.usuarioId,
    antes: original, depois: { operacaoSubstitutaId: substituta.id, retiradaId: versao.retiradaId, versao: vinculo.versao } });
  return { ...substituta, versaoComercialLeite: vinculo };
}

async function bloquearOperacao(tx: Prisma.TransactionClient, id: string, propriedadeId?: number) {
  // Serializa liquidações e estornos sem bloquear as referências por chave estrangeira.
  const linhas = propriedadeId == null
    ? await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Operacao" WHERE "id" = ${id} FOR NO KEY UPDATE`
    : await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Operacao" WHERE "id" = ${id} AND "propriedadeId" = ${propriedadeId} FOR NO KEY UPDATE`;
  return linhas.length > 0;
}

async function compromissoParaLiquidar(tx: Prisma.TransactionClient, id: string, valor: Prisma.Decimal, propriedadeId?: number) {
  const compromisso = await tx.compromissoFinanceiro.findUnique({
    where: { id }, include: { operacao: true, itensFolha: { select: { id: true }, take: 1 }, liquidacoes: { include: { transacao: true } } },
  });
  if (!compromisso || (propriedadeId != null && compromisso.operacao.propriedadeId !== propriedadeId)) throw new FinanceiroError("NAO_ENCONTRADO", "Compromisso não encontrado neste sítio");
  if (compromisso.folhaAgrupadaId || compromisso.itensFolha.length) throw new FinanceiroError("CONFLITO", "Registre esta baixa pelo pagamento de folha salarial");
  if (compromisso.operacao.status === "CANCELADA" || compromisso.status === "CANCELADO" || compromisso.status === "LIQUIDADO") {
    throw new FinanceiroError("CONFLITO", "Este compromisso não aceita nova liquidação");
  }
  const liquidado = compromisso.liquidacoes.filter(liquidacaoConfirmada)
    .reduce((soma, item) => soma.plus(item.valor), new Prisma.Decimal(0));
  const restante = compromisso.valorOriginal.minus(liquidado);
  if (valor.greaterThan(restante)) throw new FinanceiroError("VALIDACAO", `A liquidação excede o saldo restante de R$ ${restante.toFixed(2)}`);
  return { compromisso, restante };
}

export async function liquidarCompromisso(compromissoId: string, input: LiquidacaoInput) {
  return transacaoValidada(async (tx) => {
    const chave = input.chave;
    const hash = chave ? hashConfirmacao(input) : undefined;
    if (chave) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fin-liquidacao:${chave}`}))`;
      const anterior = await tx.auditoriaFinanceira.findFirst({ where: { entidade: "CompromissoFinanceiro", acao: "LIQUIDADO", estadoPosterior: { path: ["chave"], equals: chave } } });
      if (anterior) {
        const resultado = anterior.estadoPosterior as { hash: string; transacaoId: string };
        if (anterior.entidadeId !== compromissoId || resultado.hash !== hash || anterior.usuarioId !== (input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null)) {
          throw new FinanceiroError("CONFLITO", "Chave de reenvio usada com outros dados. Confira a liquidação antes de confirmar novamente.");
        }
        return tx.transacaoFinanceira.findUniqueOrThrow({ where: { id: resultado.transacaoId }, include: { movimentos: movimentosContaVisiveis } });
      }
    }
    conferirCentavos(input.valor, "valor");
    const valor = exigirPositivo(input.valor);
    const { compromisso } = await compromissoParaLiquidar(tx, compromissoId, valor, input.propriedadeId);
    await bloquearOperacao(tx, compromisso.operacaoId);
    const { restante } = await compromissoParaLiquidar(tx, compromissoId, valor, input.propriedadeId);
    const tipo = compromisso.tipo === "PAGAR" ? "PAGAMENTO" : "RECEBIMENTO";
    const configuracao = await lerConfiguracaoGastosTx(tx, compromisso.operacao.propriedadeId);
    if (operacoesBancarias.has(compromisso.operacao.tipo)) exigirModoContas(configuracao);
    const vinculo = resolverVinculoFinanceiro(configuracao, input);
    const transacao = await criarTransacaoFinanceira(tx, {
      tipo, data: input.data, valor, descricao: input.descricao ?? `Liquidação do compromisso #${compromisso.seq}`,
      operacaoId: compromisso.operacaoId, parceiroId: compromisso.parceiroId ?? undefined,
      propriedadeId: compromisso.operacao.propriedadeId, vinculo,
      formaPagamento: input.formaPagamento, usuarioId: input.usuarioId,
    });
    await tx.liquidacao.create({ data: { compromissoId, transacaoId: transacao.id, valor } });
    const novoRestante = restante.minus(valor);
    await tx.compromissoFinanceiro.update({ where: { id: compromissoId }, data: { status: novoRestante.isZero() ? "LIQUIDADO" : "PARCIAL" } });
    await auditar(tx, { entidade: "CompromissoFinanceiro", entidadeId: compromissoId, acao: "LIQUIDADO", usuarioId: input.usuarioId, depois: { transacaoId: transacao.id, valor, chave, hash } });
    return transacao;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function transferir(input: TransferenciaInput) {
  if (input.contaOrigemId === input.contaDestinoId) throw new FinanceiroError("VALIDACAO", "As contas de origem e destino devem ser diferentes");
  return transacaoValidada(async (tx) => {
    const confirmacao = await reservarConfirmacaoTx(tx, "TRANSFERENCIA_CONFIRMADA", input,
      () => new FinanceiroError("CONFLITO", "Chave de reenvio usada com outros dados. Confira a transferência antes de confirmar novamente."));
    exigirModoContas(await lerConfiguracaoGastosTx(tx, input.propriedadeId));
    if (confirmacao?.anterior) {
      return tx.transacaoFinanceira.findUniqueOrThrow({
        where: { id: confirmacao.anterior.entidadeId, propriedadeId: input.propriedadeId },
        include: { movimentos: movimentosContaVisiveis },
      });
    }
    await exigirPeriodoAberto(tx, input.propriedadeId, input.data);
    await travarContasSaldo(tx, [input.contaOrigemId, input.contaDestinoId], input.propriedadeId);
    await exigirContaAtiva(tx, input.contaOrigemId, input.propriedadeId);
    await exigirContaAtiva(tx, input.contaDestinoId, input.propriedadeId);
    const valor = exigirPositivo(input.valor);
    const operacao = await tx.operacao.create({ data: {
      tipo: "TRANSFERENCIA_FINANCEIRA", status: "CONFIRMADA", data: input.data, valorTotal: valor,
      descricao: input.descricao ?? "Transferência entre contas", propriedadeId: input.propriedadeId,
      criadoPorId: input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null,
    } });
    const transacao = await tx.transacaoFinanceira.create({ data: {
      tipo: "TRANSFERENCIA", data: input.data, valorTotal: valor, descricao: operacao.descricao,
      propriedadeId: input.propriedadeId, operacaoId: operacao.id,
      criadoPorId: input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null,
      movimentos: { create: [
        { contaId: input.contaOrigemId, direcao: "SAIDA", valor },
        { contaId: input.contaDestinoId, direcao: "ENTRADA", valor },
      ] },
    }, include: { movimentos: true } });
    await auditar(tx, { entidade: "TransacaoFinanceira", entidadeId: transacao.id, acao: "TRANSFERENCIA_CONFIRMADA", usuarioId: input.usuarioId,
      depois: { ...transacao, ...confirmacao?.identidade } });
    return transacao;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function criarTransacaoAvulsa(input: TransacaoAvulsaInput) {
  return transacaoValidada(async (tx) => {
    const { chave } = input;
    const hash = chave ? hashConfirmacao(input) : undefined;
    if (chave) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fin-avulsa:${chave}`}))`;
      const anterior = await tx.auditoriaFinanceira.findFirst({ where: {
        entidade: "TransacaoFinanceira", acao: "CONFIRMADA", estadoPosterior: { path: ["chaveAvulsa"], equals: chave },
      } });
      if (anterior) {
        if ((anterior.estadoPosterior as { hashAvulsa: string }).hashAvulsa !== hash || anterior.usuarioId !== (input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null)) {
          throw new FinanceiroError("CONFLITO", "Chave de reenvio usada com outros dados. Confira o lançamento antes de confirmar novamente.");
        }
        return tx.transacaoFinanceira.findUniqueOrThrow({ where: { id: anterior.entidadeId, propriedadeId: input.propriedadeId }, include: { movimentos: movimentosContaVisiveis } });
      }
    }
    const configuracao = await lerConfiguracaoGastosTx(tx, input.propriedadeId);
    if (input.tipo !== "PAGAMENTO" && input.tipo !== "RECEBIMENTO") exigirModoContas(configuracao);
    if (input.parceiroId) await exigirParceiroAtivo(tx, input.parceiroId);
    const transacao = await criarTransacaoFinanceira(tx, { ...input, vinculo: resolverVinculoFinanceiro(configuracao, input) });
    await auditar(tx, { entidade: "TransacaoFinanceira", entidadeId: transacao.id, acao: "CONFIRMADA", usuarioId: input.usuarioId, depois: chave ? { ...transacao, chaveAvulsa: chave, hashAvulsa: hash } : transacao });
    return transacao;
  }, input.chave ? { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted } : undefined);
}

export async function listarTransacoesAvulsasGastos(
  propriedadeId: number | null, { pagina, busca, transacao, inicio, fim }: { pagina: number; busca?: string; transacao?: string; inicio?: string; fim?: string }, verSalarios = true,
) {
  const seq = busca && /^\d+$/.test(busca) ? Number(busca) : null;
  const where: Prisma.TransacaoFinanceiraWhereInput = {
    operacaoId: null, semMovimentoConta: true,
    ...(!verSalarios ? transacaoSemDadosSalariais : {}),
    ...(propriedadeId != null ? { propriedadeId } : {}),
    ...(transacao ? { id: transacao } : {}),
    ...(inicio && fim ? { data: { gte: new Date(inicio), lte: new Date(fim) } } : {}),
    ...(busca ? { OR: [
      { descricao: { contains: busca, mode: "insensitive" } }, { bancoReferencia: { contains: busca, mode: "insensitive" } },
      { parceiro: { nome: { contains: busca, mode: "insensitive" } } }, ...(seq !== null && seq <= 2147483647 ? [{ seq }] : []),
    ] } : {}),
  };
  const [itens, total] = await prisma.$transaction([
    prisma.transacaoFinanceira.findMany({ where,
      include: { parceiro: { select: { id: true, nome: true } }, revertidaPor: { select: { id: true } } },
      orderBy: [{ data: "desc" }, { seq: "desc" }], take: 15, skip: (pagina - 1) * 15,
    }), prisma.transacaoFinanceira.count({ where }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return { itens, total };
}

export async function estornarTransacaoTx(tx: Prisma.TransactionClient, id: string, motivo: string, contexto: ContextoEstorno, data = hojeFazendaDate(), pelaFolha = false) {
    const referencia = await tx.transacaoFinanceira.findFirst({ where: { id, propriedadeId: contexto.propriedadeId, ...(contexto.verSalarios === false ? transacaoSemDadosSalariais : {}) }, select: { operacaoId: true } });
    if (!referencia) throw new FinanceiroError("NAO_ENCONTRADO", "Transação não encontrada");
    if (referencia.operacaoId != null) await bloquearOperacao(tx, referencia.operacaoId, contexto.propriedadeId);
    else await tx.$queryRaw`SELECT "id" FROM "TransacaoFinanceira" WHERE "id" = ${id} AND "propriedadeId" = ${contexto.propriedadeId} FOR NO KEY UPDATE`;
    const original = await tx.transacaoFinanceira.findFirst({ where: { id, propriedadeId: contexto.propriedadeId }, include: { movimentos: { orderBy: { seq: "asc" } }, liquidacoes: true, revertidaPor: true, debitosFolha: { where: { revogadoEm: null }, select: { id: true } } } });
    if (!original) throw new FinanceiroError("NAO_ENCONTRADO", "Transação não encontrada");
    if (!pelaFolha && original.debitosFolha?.length) {
      throw new FinanceiroError("CONFLITO", "Cancele o pagamento de folha vinculado antes de estornar a transação");
    }
    if (original.tipo === "REVERSAO") throw new FinanceiroError("VALIDACAO", "Um estorno não pode ser estornado");
    if (original.status === "REVERTIDA" || original.revertidaPor) throw new FinanceiroError("JA_REVERTIDO", "A transação já foi estornada");
    await exigirPeriodoAberto(tx, original.propriedadeId, data);
    await travarContasSaldo(tx, original.movimentos.map(m => m.contaId));
    const estorno = await tx.transacaoFinanceira.create({ data: {
      tipo: "REVERSAO", data, valorTotal: original.valorTotal, descricao: `Estorno #${original.seq}: ${motivo}`,
      propriedadeId: original.propriedadeId, operacaoId: original.operacaoId, parceiroId: original.parceiroId,
      semMovimentoConta: original.semMovimentoConta, bancoReferencia: original.bancoReferencia,
      criadoPorId: contexto.usuarioId && contexto.usuarioId > 0 ? contexto.usuarioId : null, reversaoDeId: original.id,
      ...(original.movimentos.length ? { movimentos: { create: original.movimentos.map((movimento) => ({
        contaId: movimento.contaId, direcao: movimento.direcao === "ENTRADA" ? "SAIDA" : "ENTRADA", valor: movimento.valor,
      })) } } : {}),
    }, include: { movimentos: movimentosContaVisiveis } });
    await tx.transacaoFinanceira.update({ where: { id }, data: { status: "REVERTIDA" } });
    const compromissoIds = pelaFolha ? [] : [...new Set(original.liquidacoes.map((item) => item.compromissoId))];
    for (const compromissoId of compromissoIds) {
      const compromisso = await tx.compromissoFinanceiro.findUniqueOrThrow({ where: { id: compromissoId }, include: { liquidacoes: { include: { transacao: true } } } });
      const pago = compromisso.liquidacoes.filter(liquidacaoConfirmada).reduce((soma, item) => soma.plus(item.valor), new Prisma.Decimal(0));
      if (compromisso.status !== "CANCELADO") {
        await tx.compromissoFinanceiro.update({ where: { id: compromissoId }, data: { status: pago.isZero() ? "PENDENTE" : pago.lessThan(compromisso.valorOriginal) ? "PARCIAL" : "LIQUIDADO" } });
      }
    }
    await auditar(tx, { entidade: "TransacaoFinanceira", entidadeId: id, acao: "ESTORNADA", motivo, usuarioId: contexto.usuarioId, antes: original, depois: estorno });
    return estorno;
}

export async function estornarTransacao(id: string, motivo: string, contexto: ContextoEstorno) {
  return transacaoValidada(async tx => {
    await travarFinanceiroFolha(tx, contexto.propriedadeId);
    return estornarTransacaoTx(tx, id, motivo, contexto);
  });
}

/**
 * `opcoes.animais`: quantidade de animais da operação, quando quem chama já a leu (a rota confere a
 * permissão da Pecuária com ela). Sem ela, o serviço consulta.
 */
export async function estornarOperacao(id: string, motivo: string, contexto: ContextoEstorno, opcoes: { animais?: number; verSalarios?: boolean } = {}) {
  const data = hojeFazendaDate();
  const animais = opcoes.animais ?? await contarAnimaisOperacao(id, contexto.propriedadeId);
  const comAnimais = animais > 0;
  const executarTransacao: typeof transacaoValidada = comAnimais ? (executar) => transacaoPecuaria(executar, { timeout: timeoutTransacaoAnimais(animais) })
    : (executar) => transacaoValidada(executar, { timeout: timeoutEscritaFolha });
  return executarTransacao(async (tx) => {
    const produtos = await tx.movimentoEstoque.findMany({ where: { operacaoId: id }, select: { produtoId: true } });
    await travarValorizacaoTx(tx, produtos.map(p => p.produtoId));
    await travarFinanceiroFolha(tx, contexto.propriedadeId);
    if (!await bloquearOperacao(tx, id, contexto.propriedadeId)) throw new FinanceiroError("NAO_ENCONTRADO", "Operação não encontrada");
    const operacao = await tx.operacao.findFirst({
      where: { id, propriedadeId: contexto.propriedadeId, ...(opcoes.verSalarios === false ? operacaoSemFolha : {}) },
      include: { versaoComercialLeite: true, fechamentoComercialLeite: true, transacoes: true, compromissos: { include: { liquidacoes: true, itensFolha: { select: { id: true }, take: 1 } } }, movimentosEstoque: { include: { revertidoPor: true, alocacaoPartidaEstoques: true } } },
    });
    if (!operacao) throw new FinanceiroError("NAO_ENCONTRADO", "Operação não encontrada");
    if (operacao.status === "CANCELADA") throw new FinanceiroError("JA_REVERTIDO", "A operação já foi cancelada");
    if (operacao.tipo === "PAGAMENTO_FOLHA_SALARIAL") return estornarPagamentoFolhaTx(tx, operacao, motivo, contexto, data);
    if (operacao.tipo === "FOLHA_SALARIAL" || operacao.compromissos.some(c => c.itensFolha.length)) {
      throw new FinanceiroError("CONFLITO", "Corrija pela folha salarial as obrigações vinculadas a esta operação");
    }
    if (operacao.fechamentoComercialLeite || operacao.versaoComercialLeite || operacao.movimentosEstoque.some(m => m.metodoValorizacao === METODO_LEITE))
      throw new FinanceiroError("CONFLITO", "Esta venda possui retirada de leite. Regularize a retirada e o financeiro pelo fluxo de leite; cancelar preço não devolve litros ao tanque.");
    const [aplicacaoVinculada, exameVinculado, protocoloVinculado] = await Promise.all([
      tx.aplicacaoProduto.findFirst({ where: { AND: [aplicacaoComConsumoOuAtribuicao, { OR: [{ operacaoServicoId: id }, { itemCompraDireta: { operacaoId: id } }] }] }, select: { id: true } }),
      tx.exameAnimal.findFirst({ where: { status: "VALIDO", operacaoServicoId: id }, select: { id: true } }),
      tx.participacaoProtocolo.findFirst({ where: { operacaoServicoId: id }, select: { id: true } }),
    ]);
    if (aplicacaoVinculada || exameVinculado || protocoloVinculado) throw new FinanceiroError("CONFLITO", "Esta operação financia aplicações, exames ou protocolos com atribuições preservadas. Revise os vínculos antes de cancelá-la.");
    if (operacao.tipo === "SERVICO" && await tx.tentativaReprodutiva.findFirst({ where: { ...tentativaComAtribuicaoServico, operacaoServicoId: id }, select: { id: true } })) {
      throw new FinanceiroError("CONFLITO", "Esta operação financia uma tentativa reprodutiva válida ou com consumo mantido. Revise o vínculo na reprodução antes de cancelar o Serviço.");
    }
    await exigirPeriodoAberto(tx, operacao.propriedadeId, data);
    const movimentosEstornaveis = operacao.movimentosEstoque.filter(item => item.status === "CONFIRMADO" && !item.reversaoDeId && !item.revertidoPor);
    for (const movimento of movimentosEstornaveis) {
      if (movimento.data > data) await exigirPeriodoAberto(tx, movimento.propriedadeId ?? operacao.propriedadeId, movimento.data);
    }
    const produtosComEstorno = new Set(movimentosEstornaveis.map(movimento => movimento.produtoId));
    for (const produtoId of produtosComEstorno) await exigirEstornoForaDoPredecessorTx(tx, produtoId);
    if (comAnimais) await estornarAnimaisTx(tx, operacao, motivo, contexto.usuarioId);
    // Arremate em condomínio (inclusive animal que ficou fora do rebanho): o condomínio é encerrado, não apagado.
    if (operacao.tipo === "COMPRA_ANIMAIS") await encerrarCondominiosDaOperacaoTx(tx, operacao.id, hojeFazenda(), contexto.usuarioId);

    const contasEstorno = await tx.movimentoConta.findMany({ where: { transacaoId: { in: operacao.transacoes.filter(t => t.status === "CONFIRMADA" && t.tipo !== "REVERSAO").map(t => t.id) } }, select: { contaId: true } });
    await travarContasSaldo(tx, contasEstorno.map(m => m.contaId));
    for (const transacao of operacao.transacoes.filter((item) => item.status === "CONFIRMADA" && item.tipo !== "REVERSAO")) {
      await estornarTransacaoTx(tx, transacao.id, `${PREFIXO_CANCELAMENTO_OPERACAO}${operacao.numero}: ${motivo}`, contexto, data);
    }
    for (const movimento of movimentosEstornaveis) {
      if (operacao.tipo === "TRANSFERENCIA_ESTOQUE" && movimento.propriedadeId != null) await exigirPeriodoAberto(tx, movimento.propriedadeId, data);
      if (operacao.tipo === "TRANSFERENCIA_ESTOQUE" && movimento.tipo === "ENTRADA") {
        // Transferências históricas permanecem vinculadas ao estoque do destino original.
        const saldoMovimentos = await tx.movimentoEstoque.findMany({ where: { produtoId: movimento.produtoId, propriedadeId: movimento.propriedadeId, status: statusSaldoEstoque }, select: { tipo: true, quantidade: true } });
        const saldo = saldoMovimentos.reduce((s, m) => m.tipo === "SAIDA" ? s.minus(m.quantidade) : s.plus(m.quantidade), new Prisma.Decimal(0));
        if (saldo.lt(movimento.quantidade)) throw new FinanceiroError("CONFLITO", "O estoque transferido já foi consumido no destino; reconcilie antes de cancelar.");
      }
      if (movimento.tipo === "ENTRADA" || (movimento.tipo === "AJUSTE" && movimento.quantidade.gt(0))) {
        await conferirSaldoEstornoPartidasTx(tx, movimento.alocacaoPartidaEstoques, movimento.propriedadeId ?? operacao.propriedadeId);
      }
      const inversoEstoque = await tx.movimentoEstoque.create({ data: {
        produtoId: movimento.produtoId,
        tipo: movimento.tipo === "ENTRADA" ? "SAIDA" : movimento.tipo === "SAIDA" ? "ENTRADA" : "AJUSTE",
        origem: "AJUSTE_INVENTARIO", data: movimento.data > data ? movimento.data : data,
        quantidade: movimento.tipo === "AJUSTE" ? movimento.quantidade.negated() : movimento.quantidade,
        custoUnitario: movimento.custoUnitario, valorTotal: movimento.tipo === "AJUSTE" ? movimento.valorTotal?.negated() ?? null : movimento.valorTotal,
        propriedadeId: movimento.propriedadeId, operacaoId: operacao.id, centroCustoId: movimento.centroCustoId,
        reversaoDeId: movimento.id, observacao: `${PREFIXO_CANCELAMENTO_OPERACAO}${operacao.numero}: ${motivo}`,
        ...(movimento.alocacaoPartidaEstoques.length ? { alocacaoPartidaEstoques: { create: movimento.alocacaoPartidaEstoques.map((a) => ({ partidaId: a.partidaId, quantidade: movimento.tipo === "AJUSTE" ? a.quantidade.negated() : a.quantidade })) } } : {}),
      } });
      await registrarInversoValorizadoTx(tx, movimento.id, inversoEstoque.id, data);
      await tx.movimentoEstoque.update({ where: { id: movimento.id }, data: { status: "REVERTIDO" } });
    }
    await tx.compromissoFinanceiro.updateMany({ where: { operacaoId: id, status: { not: "CANCELADO" } }, data: { status: "CANCELADO" } });
    const cancelada = await tx.operacao.update({ where: { id }, data: { status: "CANCELADA" } });
    await auditar(tx, { entidade: "Operacao", entidadeId: id, acao: "CANCELADA", motivo, usuarioId: contexto.usuarioId, antes: operacao, depois: cancelada });
    return cancelada;
  });
}

const incluirTransacaoOperacao = {
  propriedade: { select: { modoFinanceiro: true } },
  movimentos: { include: { conta: { select: { id: true, nome: true, propriedadeId: true, propriedade: { select: { modoFinanceiro: true } } } } } },
  reversaoDe: { select: { id: true, tipo: true, status: true, data: true, descricao: true } },
  revertidaPor: { select: { id: true, tipo: true, status: true, data: true, descricao: true } },
} as const satisfies Prisma.TransacaoFinanceiraInclude;

type TransacaoOperacao = Prisma.TransacaoFinanceiraGetPayload<{ include: typeof incluirTransacaoOperacao }>;

function apresentarTransacaoOperacao(transacao: TransacaoOperacao, autorizado: boolean) {
  const { propriedade, movimentos, ...dados } = transacao;
  return { ...dados, movimentos: movimentos.flatMap(({ conta, ...movimento }) =>
    podeExporVinculoBancario(autorizado, propriedade.modoFinanceiro, conta.propriedade.modoFinanceiro)
      ? [{ ...movimento, conta: { id: conta.id, nome: conta.nome, propriedadeId: conta.propriedadeId } }] : []) };
}

function apresentarTransacoesOperacao(operacao: Prisma.OperacaoGetPayload<{ include: typeof includeOperacao }>, autorizado: boolean, verSalarios: boolean) {
  return {
    transacoes: operacao.transacoes.map(transacao => apresentarTransacaoOperacao(transacao, autorizado)),
    compromissos: operacao.compromissos.map(compromisso => ({
      ...resumirParcelaFolha(compromisso, verSalarios),
      liquidacoes: compromisso.liquidacoes.filter(l => verSalarios || !l.itemFolhaId).map(liquidacao => ({
        ...liquidacao, transacao: apresentarTransacaoOperacao(liquidacao.transacao, autorizado),
      })),
    })),
  };
}

const vinculoFolhaCompromisso = {
  select: { id: true, folhaId: true, valorDevido: true, folha: { select: { competencia: true, propriedadeId: true } } },
} as const;

type ItemResumoFolha = Prisma.ItemFolhaSalarialGetPayload<typeof vinculoFolhaCompromisso>;

// A lista só expõe contagens e totais. Nomes e remunerações ficam no detalhe autorizado.
function resumirParcelaFolha<T extends {
  itensFolha: ItemResumoFolha[];
  liquidacoes: { valor: Prisma.Decimal; itemFolhaId: string | null; revogadoEm: Date | null; transacao: { status: string } }[];
}>(compromisso: T, verSalarios: boolean) {
  const { itensFolha, ...dados } = compromisso;
  const primeiro = verSalarios ? itensFolha[0] : undefined;
  if (!primeiro) return { ...dados, itemFolha: null, folhaParcela: null };
  const pagos = new Map<string, Prisma.Decimal>();
  let pago = new Prisma.Decimal(0);
  for (const l of compromisso.liquidacoes) {
    if (!liquidacaoConfirmada(l)) continue;
    pago = pago.plus(l.valor);
    // Uma obrigação individual vinculada pode ter sido paga antes de entrar na folha.
    const id = l.itemFolhaId ?? (itensFolha.length === 1 ? primeiro.id : null);
    if (id) pagos.set(id, (pagos.get(id) ?? new Prisma.Decimal(0)).plus(l.valor));
  }
  return {
    ...dados,
    itemFolha: { folha: primeiro.folha },
    folhaParcela: {
      folhaId: primeiro.folhaId, competencia: primeiro.folha.competencia.toISOString().slice(0, 7),
      pessoas: itensFolha.length, pago: pago.toFixed(2),
      pendentes: itensFolha.filter(i => !pagos.get(i.id)?.gte(i.valorDevido)).length,
    },
  };
}

const includeOperacao = Prisma.validator<Prisma.OperacaoInclude>()({
  propriedade: { select: { modoFinanceiro: true } },
  versaoComercialLeite: { select: versaoComercialLeitePublica },
  parceiro: true,
  centroCusto: { select: { id: true, nome: true } },
  itens: { orderBy: { ordem: "asc" }, include: { animal: { select: { id: true, brinco: true, nome: true } } } },
  compromissos: {
    orderBy: [{ numeroParcela: "asc" }, { seq: "asc" }],
    include: {
      itensFolha: vinculoFolhaCompromisso,
      liquidacoes: {
        include: {
          transacao: { include: incluirTransacaoOperacao },
        },
        orderBy: [{ transacao: { data: "asc" } }, { transacao: { seq: "asc" } }],
      },
    },
  },
  transacoes: {
    include: incluirTransacaoOperacao,
    orderBy: [{ data: "asc" }, { seq: "asc" }],
  },
  movimentosEstoque: { include: { revertidoPor: { select: { id: true } }, produto: { select: { id: true, nome: true, unidade: true } } } },
  documentos: { select: documentoPublico },
  corrigeOperacao: { select: { id: true, numero: true, descricao: true } },
  correcoes: { select: { id: true, numero: true, descricao: true, status: true } },
});

const includeOperacaoDetalhe = Prisma.validator<Prisma.OperacaoInclude>()({
  ...includeOperacao,
  // Situação de cada animal da compra/devolução, na mesma consulta: baixa ativa e devolução confirmada que o contém.
  itens: { orderBy: { ordem: "asc" }, include: { animal: { select: {
    id: true, brinco: true, nome: true, sexo: true,
    composicao: { select: { fracao64: true, raca: { select: { sigla: true } } } },
    destinos: { where: { ate: null }, orderBy: { desde: "desc" }, take: 1, select: { aptidao: true } },
    baixas: { where: { estornadaEm: null }, select: { tipo: true, data: true }, take: 1 },
    itensOperacao: { where: { operacao: { tipo: "DEVOLUCAO", status: "CONFIRMADA" } }, select: { operacao: { select: { id: true, numero: true } } }, take: 1 },
  } } } },
  movimentosEstoque: { include: {
    ...includeOperacao.movimentosEstoque.include,
    propriedade: { select: { id: true, nome: true } },
    alocacaoPartidaEstoques: { include: { partida: { select: { id: true, codigo: true, nome: true, validade: true, lotePrincipal: { select: { id: true, codigo: true, nome: true, validade: true } } } } } },
  }, orderBy: { seq: "asc" } },
});

type MovimentoDetalhe = Prisma.OperacaoGetPayload<{ include: typeof includeOperacaoDetalhe }>['movimentosEstoque'][number];

function lotesMovimento(movimento: MovimentoDetalhe) {
  return movimento.alocacaoPartidaEstoques.map((alocacao) => {
    const lote = alocacao.partida.lotePrincipal ?? alocacao.partida;
    return { id: lote.id, codigo: lote.codigo, nome: lote.nome, validade: lote.validade, partidaId: alocacao.partidaId, quantidade: alocacao.quantidade };
  });
}

function detalheTransferencias(movimentos: MovimentoDetalhe[]) {
  const originais = movimentos.filter((m) => m.origem === "TRANSFERENCIA" && !m.reversaoDeId);
  const entradas = originais.filter((m) => m.tipo === "ENTRADA");
  const chave = (m: MovimentoDetalhe) => JSON.stringify([m.produtoId, m.quantidade.toString(), m.custoUnitario?.toString() ?? null, m.valorTotal?.toString() ?? null, m.data.toISOString(), lotesMovimento(m).map((l) => [l.partidaId, l.quantidade.toString()]).sort()]);
  const referencia = (m: MovimentoDetalhe) => ({ id: m.id, seq: m.seq, tipo: m.tipo, status: m.status, data: m.data, reversaoDeId: m.reversaoDeId });
  const ponta = (m: MovimentoDetalhe) => {
    const reversao = movimentos.find((r) => r.reversaoDeId === m.id);
    return { ...referencia(m), sitio: m.propriedade, lotes: lotesMovimento(m), reversao: reversao ? referencia(reversao) : null };
  };
  return originais.filter((m) => m.tipo === "SAIDA").map((saida) => {
    // A transferência atual cria uma saída e uma entrada; em histórico ambíguo não inventamos um vínculo.
    const candidatas = entradas.filter((entrada) => chave(entrada) === chave(saida) && entrada.propriedadeId !== saida.propriedadeId);
    const saidasCompativeis = originais.filter((m) => m.tipo === "SAIDA" && chave(m) === chave(saida));
    const entrada = candidatas.length === 1 && saidasCompativeis.length === 1 ? candidatas[0] : null;
    return {
      produtoId: saida.produtoId, produtoNome: saida.produto.nome, quantidade: saida.quantidade,
      unidade: rotuloUnidade(saida.produto.unidade), motivo: saida.observacao?.trim() || null,
      custoUnitario: saida.custoUnitario, valorTotal: saida.valorTotal,
      origem: ponta(saida), destino: entrada ? ponta(entrada) : null,
    };
  });
}

function resumoCancelamento(operacao: Pick<Prisma.OperacaoGetPayload<{ include: typeof includeOperacao }>, "movimentosEstoque" | "documentos">
  & ReturnType<typeof apresentarTransacoesOperacao>) {
  const compromissos = operacao.compromissos
    .filter((compromisso) => compromisso.status !== "CANCELADO")
    .map(valoresCompromisso)
    .map((compromisso) => ({ id: compromisso.id, numeroParcela: compromisso.numeroParcela, parcelaImediata: compromisso.parcelaImediata, status: compromisso.status, valorOriginal: compromisso.valorOriginal, valorLiquidado: compromisso.valorLiquidado, saldoExigivel: compromisso.saldoExigivel }));
  const transacoes = operacao.transacoes
    .filter((transacao) => transacao.tipo !== "REVERSAO" && transacao.status === "CONFIRMADA" && !transacao.revertidaPor)
    .map((transacao) => ({
      id: transacao.id, propriedadeId: transacao.propriedadeId, tipo: transacao.tipo, data: transacao.data, valorTotal: transacao.valorTotal,
      bancoReferencia: transacao.bancoReferencia, semMovimentoConta: transacao.semMovimentoConta,
      movimentos: transacao.movimentos.map((movimento) => ({ id: movimento.id, contaId: movimento.contaId, conta: movimento.conta, valor: movimento.valor, direcaoInversa: movimento.direcao === "ENTRADA" ? "SAIDA" : "ENTRADA" })),
    }));
  const estoque = operacao.movimentosEstoque
    .filter((movimento) => movimento.status === "CONFIRMADO" && !movimento.reversaoDeId && !movimento.revertidoPor)
    .map((movimento) => ({ id: movimento.id, produtoId: movimento.produtoId, produtoNome: movimento.produto.nome, quantidade: movimento.quantidade, unidade: rotuloUnidade(movimento.produto.unidade), tipo: movimento.tipo }));
  const impactosPorConta = new Map<string, { conta: { id: string; nome: string; propriedadeId: number }; entrada: Prisma.Decimal; saida: Prisma.Decimal }>();
  for (const transacao of transacoes) for (const movimento of transacao.movimentos) {
    const atual = impactosPorConta.get(movimento.contaId) ?? { conta: movimento.conta, entrada: new Prisma.Decimal(0), saida: new Prisma.Decimal(0) };
    if (movimento.direcaoInversa === "ENTRADA") atual.entrada = atual.entrada.plus(movimento.valor); else atual.saida = atual.saida.plus(movimento.valor);
    impactosPorConta.set(movimento.contaId, atual);
  }
  return {
    compromissos,
    transacoes,
    estoque,
    impactosPorConta: [...impactosPorConta.values()],
    documentosPreservados: operacao.documentos.length,
  };
}

export async function obterOperacao(id: string, propriedadeId?: number | null, autorizado = false, verSalarios = autorizado) {
  const { operacao, valoresLeite, pagamentoFolha, preparacaoFolha } = await prisma.$transaction(async tx => {
    const operacao = await tx.operacao.findFirst({ where: {
      id, ...(propriedadeId ? { propriedadeId } : {}), ...(!verSalarios ? operacaoSemFolha : {}),
    }, include: includeOperacaoDetalhe });
    if (!operacao) throw new FinanceiroError("NAO_ENCONTRADO", "Operação não encontrada");
    const valoresLeite = await valoresMovimentosLeiteTx(tx, operacao.movimentosEstoque.filter(m => m.metodoValorizacao === METODO_LEITE).map(m => m.id));
    const pagamentoFolha = verSalarios && operacao.tipo === "PAGAMENTO_FOLHA_SALARIAL" ? await apresentarPagamentoFolha(tx, operacao.id) : null;
    const preparacaoFolha = verSalarios && operacao.tipo === "FOLHA_SALARIAL" ? await apresentarPreparacaoFolha(tx, operacao.id) : null;
    return { operacao, valoresLeite, pagamentoFolha, preparacaoFolha };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  operacao.movimentosEstoque = operacao.movimentosEstoque.map(m => valoresLeite.has(m.id) ? { ...m, ...valoresLeite.get(m.id)! } : m);
  const perdas = operacao.movimentosEstoque.filter((m) => m.origem === "PERDA" && !m.reversaoDeId).map((m) => ({
    movimentoId: m.id, produtoId: m.produtoId, produtoNome: m.produto.nome,
    quantidade: m.quantidade, unidade: rotuloUnidade(m.produto.unidade), sitio: m.propriedade,
    motivo: m.observacao?.trim() || null, custoUnitario: m.custoUnitario, valorTotal: m.valorTotal,
    lotes: m.alocacaoPartidaEstoques.map((alocacao) => ({
      ...(alocacao.partida.lotePrincipal ?? { id: alocacao.partida.id, codigo: alocacao.partida.codigo, nome: alocacao.partida.nome, validade: alocacao.partida.validade }),
      quantidade: alocacao.quantidade,
    })),
  }));
  const procedimentosServico = operacao.tipo === "SERVICO" ? await procedimentosOperacaoServico(operacao.id, operacao.propriedadeId) : [];
  // `animal`: resumo para a ficha e a correção (sexo, raça, finalidade atual) e `situacao`, que o detalhe
  // usa para devolver cabeças e mostrar onde cada animal está (a rota a omite sem a área Pecuária).
  const itens = operacao.itens.map(({ animal, ...item }) => ({
    ...item,
    animal: animal ? {
      id: animal.id, brinco: animal.brinco, nome: animal.nome, sexo: animal.sexo,
      rotuloComposicao: rotuloComposicao(normalizarComposicao(animal.composicao.map((c) => ({ sigla: c.raca.sigla, fracao64: c.fracao64 })))),
      aptidao: animal.destinos[0]?.aptidao ?? null,
      situacao: { baixa: animal.baixas[0] ? { tipo: animal.baixas[0].tipo, data: animal.baixas[0].data } : null, devolucao: animal.itensOperacao[0]?.operacao ?? null },
    } : null,
  }));
  const { propriedade, ...dados } = operacao;
  const financeiro = apresentarTransacoesOperacao(operacao, autorizado, verSalarios);
  return { ...dados, ...financeiro, pagamentoFolha, preparacaoFolha, modoFinanceiro: propriedade.modoFinanceiro, itens, perdas, procedimentosServico, transferencias: detalheTransferencias(operacao.movimentosEstoque), compromissos: financeiro.compromissos.map(valoresCompromisso), resumoCancelamento: resumoCancelamento({ ...operacao, ...financeiro }) };
}

export async function listarOperacoes(propriedadeId?: number | null, inicio?: Date, fim?: Date, autorizado = false, verSalarios = autorizado) {
  const operacoes = await prisma.operacao.findMany({
    where: { ...(!verSalarios ? operacaoSemFolha : {}), ...(propriedadeId ? { propriedadeId } : {}), ...(inicio || fim ? { data: { ...(inicio ? { gte: inicio } : {}), ...(fim ? { lte: fim } : {}) } } : {}) },
    include: includeOperacao,
    orderBy: [{ data: "desc" }, { numero: "desc" }],
  });
  const valores = await valoresMovimentosLeiteTx(prisma, operacoes.flatMap(o => o.movimentosEstoque.filter(m => m.metodoValorizacao === METODO_LEITE).map(m => m.id)));
  return operacoes.map(operacao => {
    const { propriedade, ...dados } = operacao;
    return { ...dados, ...apresentarTransacoesOperacao(operacao, autorizado, verSalarios), modoFinanceiro: propriedade.modoFinanceiro,
      movimentosEstoque: operacao.movimentosEstoque.map(m => valores.has(m.id) ? { ...m, ...valores.get(m.id)! } : m) };
  });
}

export async function listarCompromissos(propriedadeId?: number | null, periodo?: { inicio: Date; fim: Date }, verSalarios = true, apenasPendentes = false) {
  const pendentes = { status: { in: ["PENDENTE", "PARCIAL"] } } satisfies Prisma.CompromissoFinanceiroWhereInput;
  const compromissos = await prisma.compromissoFinanceiro.findMany({
    where: {
      ...(apenasPendentes ? pendentes : {}),
      ...(!verSalarios ? { itensFolha: { none: {} }, operacao: { ...operacaoSemFolha, ...(propriedadeId ? { propriedadeId } : {}) } }
        : propriedadeId ? { operacao: { propriedadeId } } : {}), ...(periodo ? { dataVencimento: { gte: periodo.inicio, lte: periodo.fim } } : {}) },
    include: { itensFolha: vinculoFolhaCompromisso, parceiro: true, operacao: { include: { propriedade: { select: { modoFinanceiro: true } } } }, liquidacoes: { ...(!verSalarios ? { where: { itemFolhaId: null } } : {}), include: { transacao: true } } },
    orderBy: [{ dataVencimento: "asc" }, { seq: "asc" }],
  });
  const hoje = hojeFazendaDate();
  return compromissos.map((compromisso) => {
    const { propriedade, ...operacao } = compromisso.operacao;
    return {
      ...valoresCompromisso(resumirParcelaFolha(compromisso, verSalarios)), operacao, propriedadeId: operacao.propriedadeId, modoFinanceiro: propriedade.modoFinanceiro,
      vencido: compromisso.status !== "LIQUIDADO" && compromisso.status !== "CANCELADO" && compromisso.dataVencimento < hoje,
    };
  });
}
