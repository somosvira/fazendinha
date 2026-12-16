import { createHash } from "node:crypto";
import { Prisma, UnidadeMedida } from "@prisma/client";
import { z } from "zod";
import { auditar, exigirPeriodoAberto } from "../financeiro/regras.js";
import { propriedadePrincipalId } from "../propriedade.js";
import { modoEstoque } from "./configuracao.js";
import { resolverApresentacaoEmbalagem, resolverEmbalagemRetirada } from "./embalagem.js";
import { saldoPartidaTx } from "./partidas.js";
import { transacaoEstoque } from "./transacao.js";
import { converterQuantidade, mesmaBase } from "./unidades.js";
import { travarUsosProduto } from "./usos.js";
import {
  coberturaSaldoTx, planejarSaidaTx, previaRetroatividadeTx, registrarEntradaValorizadaTx,
  registrarSaidaValorizadaTx, saldosBasesTx, travarValorizacaoTx,
} from "./valorizacao.js";

const ENTIDADE = "RegularizacaoEmbalagemProduto";
const ORIGEM = "RECLASSIFICACAO_EMBALAGEM" as const;
const D = (valor: Prisma.Decimal.Value) => new Prisma.Decimal(valor);
const quantidade = z.string().regex(/^\d{1,9}(?:\.\d{1,3})?$/).refine(v => D(v).gt(0));
const dinheiro = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
const id = z.string().trim().min(1).max(80);
const dia = z.string().date();
const linhaSaldo = z.object({
  propriedadeId: z.number().int().positive(),
  quantidade,
  valor: dinheiro,
  lotes: z.array(z.object({ partidaId: id, quantidade }).strict()).default([]),
}).strict();

export const entradaRegularizacaoEmbalagem = z.object({
  produtoId: id,
  unidadeAnterior: z.nativeEnum(UnidadeMedida),
  conteudo: quantidade,
  unidadeConteudo: z.enum(["ML", "L", "G", "KG", "DOSE"]),
  rotulo: z.string().trim().min(1).max(80).optional(),
  referencia: z.string().trim().min(3).max(200),
  evidencia: z.string().trim().min(10).max(2000),
  data: dia,
  usuarioId: z.number().int().positive().nullable(),
  autorTecnico: z.object({ execucao: z.string().trim().min(3).max(160), origem: z.string().trim().min(3).max(160) }).strict().optional(),
  nomeSucessor: z.string().trim().min(2).max(200).optional(),
  saldos: z.array(linhaSaldo).default([]),
  revisaoEsperada: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict().refine(v => (v.usuarioId === null) === (v.autorTecnico != null), "Informe um usuário dono ou identifique a execução e a origem técnica.");

type Entrada = z.infer<typeof entradaRegularizacaoEmbalagem>;
type Db = Prisma.TransactionClient;
const incluirProduto = {
  produtoCatalogo: true,
  sucessorEmbalagem: { select: { id: true } },
  materialGeneticoLegado: { select: { id: true } },
  perfilSanitarioProduto: true, perfilNutricionalProduto: true,
  fornecedores: { select: { fornecedorId: true }, orderBy: { fornecedorId: "asc" } },
  centrosCusto: { select: { centroCustoId: true }, orderBy: { centroCustoId: "asc" } },
  _count: { select: {
    movimentos: true, itensOperacao: true, basesValorizacao: true, partidaProdutos: true,
    aplicacaoProdutos: true, etapaProtocolos: true, itemDietas: true, itemFechamentoConsumos: true,
    conferenciasSaldoLeite: true, programacoesRetiradaLeite: true, insumosPreparoColostro: true, itensConsumoDiario: true,
  } },
} satisfies Prisma.ProdutoInclude;
type ProdutoConferido = Prisma.ProdutoGetPayload<{ include: typeof incluirProduto }>;
type Lote = Awaited<ReturnType<Db["partidaProduto"]["findMany"]>>[number];

function exigir(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem);
}

function produtoExcluido(produto: ProdutoConferido) {
  if (produto.servico) return "Serviço";
  if (produto.usoGenetico || produto.materialGeneticoId || produto.materialGeneticoLegado) return "Material genético";
  if (produto.sucessorEmbalagem) return "Já tem sucessor";
  if (/^\s*(seringas?|agulhas?)\b/i.test(produto.nome)) return "Capacidade do insumo vazio";
  return null;
}

function temHistorico(produto: ProdutoConferido) {
  return Object.values(produto._count).some(n => n > 0);
}

export function unidadeRegularizacaoEmbalagem(anterior: UnidadeMedida, conteudo: UnidadeMedida) {
  if (mesmaBase(anterior, conteudo)) return anterior;
  if (!["UN", "CX", "SC"].includes(anterior)) return null;
  if (conteudo === "ML" || conteudo === "L") return "ML";
  if (conteudo === "G" || conteudo === "KG") return "G";
  return null;
}

export function converterEmbalagemConferida(quantidadeAnterior: Prisma.Decimal, fator: Prisma.Decimal) {
  const convertida = quantidadeAnterior.mul(fator);
  exigir(convertida.gt(0) && convertida.lte("999999999.999") && convertida.decimalPlaces() <= 3,
    "A conversão excede a precisão ou o limite do estoque.");
  return convertida;
}

export async function diagnosticarEmbalagensTx(tx: Db) {
  const produtos = await tx.produto.findMany({ include: incluirProduto, orderBy: [{ nome: "asc" }, { id: "asc" }] });
  return produtos.map(produto => {
    const embalagem = resolverApresentacaoEmbalagem(produto);
    const exclusao = produtoExcluido(produto);
    const unidade = embalagem && unidadeRegularizacaoEmbalagem(produto.unidade, embalagem.unidade);
    const historico = temHistorico(produto);
    const situacao = exclusao ? "PRESERVAR" : !embalagem ? "SEM_EVIDENCIA" : !unidade ? "UNIDADE_INCOMPATIVEL"
      : unidade === produto.unidade ? "UNIDADE_COMPATIVEL" : historico ? "CONCILIAR_HISTORICO" : "CANDIDATO_MESMO_ID";
    return { id: produto.id, nome: produto.nome, ativo: produto.ativo, unidadeAnterior: produto.unidade, unidadeSugerida: unidade,
      produtoCatalogoId: produto.produtoCatalogoId, situacao, exclusao, historico: produto._count, embalagem };
  });
}

async function dependenciasAtivas(tx: Db, produto: ProdutoConferido) {
  const { id: produtoId } = produto;
  const ids = [produtoId, ...(produto.produtoCatalogoId ? [produto.produtoCatalogoId] : [])];
  const pesquisas = await Promise.all([
    tx.itemDieta.count({ where: { produtoId, dieta: { ativo: true } } }),
    tx.etapaProtocolo.count({ where: { produtoId, protocolo: { ativo: true } } }),
    tx.protocoloIatf.count({ where: { publicado: true, etapas: { array_contains: [{ planoAplicacao: { produtoId } }] } } }),
    tx.tarefaProtocolo.count({ where: { realizadaEm: null, dispensadaEm: null, OR: [
      { etapa: { produtoId } }, { parametros: { path: ["produtoId"], equals: produtoId } },
    ] } }),
    tx.programacaoSanitaria.count({ where: { produtoId, ativo: true } }),
    tx.regraAlertaSanitario.count({ where: { produtoId, ativo: true } }),
    tx.templateAplicacoesTablet.count({ where: { produtoIds: { hasSome: ids } } }),
    tx.envioAplicacoesTablet.count({ where: { revisadoEm: null, OR: ids.flatMap(id => [
      { itens: { array_contains: [{ produtoId: id }] } }, { itens: { array_contains: [{ produtoCatalogoId: id }] } },
    ]) } }),
    tx.$queryRaw<{ total: number }[]>`
      SELECT COUNT(*)::int AS total FROM public."RascunhoOperacao" r
      WHERE EXISTS (SELECT 1 FROM unnest(${ids}::text[]) s(id)
        WHERE jsonb_path_exists(r.dados, '$.** ? (@ == $id)', jsonb_build_object('id', s.id)))`,
  ]);
  const descricoes = ["receitas ativas", "protocolos ativos", "planos IATF publicados", "tarefas pendentes",
    "programações sanitárias", "regras de alerta sanitário", "templates do tablet", "envios pendentes do tablet", "rascunhos financeiros"];
  return pesquisas.flatMap((resultado, i) => {
    const total = typeof resultado === "number" ? resultado : resultado[0]?.total ?? 0;
    return total ? [`${total} em ${descricoes[i]}`] : [];
  });
}

type SaldoConferido = {
  propriedadeId: number;
  quantidadeAnterior: Prisma.Decimal;
  quantidadeNova: Prisma.Decimal;
  valor: Prisma.Decimal;
  plano: Awaited<ReturnType<typeof planejarSaidaTx>>;
  camadas: {
    baseId: string;
    origemMovimentoId: string | null;
    lote: Lote | null;
    quantidadeAnterior: Prisma.Decimal;
    quantidadeNova: Prisma.Decimal;
    valor: Prisma.Decimal;
  }[];
};

async function conferirSaldos(tx: Db, produto: ProdutoConferido, entrada: Entrada, data: Date, fator: Prisma.Decimal) {
  const modo = await modoEstoque(tx);
  const principal = await propriedadePrincipalId(tx);
  const unificado = modo === "UNICO";
  const saldosInformados = new Map(entrada.saldos.map(s => [s.propriedadeId, s]));
  exigir(saldosInformados.size === entrada.saldos.length, "Cada sítio deve aparecer uma só vez.");
  exigir(!unificado || saldosInformados.size <= 1, "No estoque único, informe o saldo uma só vez, com o sítio do fato novo.");
  const [sitios, lotes] = await Promise.all([
    tx.propriedade.findMany({ orderBy: { id: "asc" }, select: { id: true, ativo: true } }),
    tx.partidaProduto.findMany({ where: { produtoId: produto.id, lotePrincipalId: null }, orderBy: { id: "asc" } }),
  ]);
  const idUnificado = entrada.saldos[0]?.propriedadeId ?? principal;
  exigir(entrada.saldos.every(s => sitios.some(p => p.id === s.propriedadeId && p.ativo)), "Informe sítios ativos e existentes.");
  const escopos = unificado ? [idUnificado] : sitios.map(p => p.id);
  const conferidos: SaldoConferido[] = [];
  for (const propriedadeId of escopos) {
    const saldo = await coberturaSaldoTx(tx, produto.id, propriedadeId, data);
    const informado = saldosInformados.get(propriedadeId);
    const rotulo = unificado ? "estoque único" : `sítio ${propriedadeId}`;
    const retroatividade = await previaRetroatividadeTx(tx, produto.id, propriedadeId, data);
    exigir(retroatividade.permitido, `Há histórico posterior ao corte no ${rotulo}.`);
    exigir(saldo.fisico.gte(0), `Saldo negativo no ${rotulo}.`);
    exigir(saldo.completa, `Reconcilie o saldo físico e a abertura de valor no ${rotulo} antes de converter.`);
    if (saldo.fisico.isZero()) {
      exigir(saldo.valor.isZero() && !informado, `O ${rotulo} tem saldo físico zero. Confira o valor residual e retire o saldo do manifesto.`);
      continue;
    }
    exigir(informado && saldo.fisico.eq(informado.quantidade) && saldo.valor.eq(informado.valor),
      `Confirme a contagem e o saldo valorizado do ${rotulo} (quantidade ${saldo.fisico}, valor ${saldo.valor.toFixed(2)}).`);
    await exigirPeriodoAberto(tx, propriedadeId, data);
    const lotesInformados = new Map(informado.lotes.map(l => [l.partidaId, l]));
    exigir(lotesInformados.size === informado.lotes.length, "Cada lote deve aparecer uma só vez por sítio.");
    exigir(produto.rastrearPartidas ? informado.lotes.length > 0 : informado.lotes.length === 0, "Informe lotes apenas para um produto rastreado, com a distribuição completa.");
    for (const loteInformado of informado.lotes) {
      exigir(lotes.some(lote => lote.id === loteInformado.partidaId), "Informe o lote raiz pertencente ao produto.");
      const atual = await saldoPartidaTx(tx, loteInformado.partidaId, propriedadeId);
      exigir(atual.eq(loteInformado.quantidade), `O saldo conferido do lote ${loteInformado.partidaId} diverge do estoque (${atual}).`);
    }
    const plano = await planejarSaidaTx(tx, { produtoId: produto.id, propriedadeId, data, quantidade: saldo.fisico, partidas: informado.lotes });
    exigir(plano.valorTotal.eq(saldo.valor), "O saldo valorizado diverge das parcelas da saída.");
    const bases = await saldosBasesTx(tx, produto.id, propriedadeId, data);
    const camadas = plano.parcelas.map(parcela => {
      const base = bases.find(b => b.id === parcela.baseId);
      exigir(base, "Base de valor da saída ausente.");
      return { baseId: base.id, origemMovimentoId: base.origemMovimentoId, lote: lotes.find(l => l.id === base.partidaId) ?? null,
        quantidadeAnterior: parcela.quantidade, quantidadeNova: converterEmbalagemConferida(parcela.quantidade, fator), valor: parcela.valorTotal };
    });
    conferidos.push({ propriedadeId, quantidadeAnterior: saldo.fisico, quantidadeNova: converterEmbalagemConferida(saldo.fisico, fator), valor: saldo.valor, plano, camadas });
  }
  return { modo, saldos: conferidos };
}

async function registrarMovimentos(tx: Db, entrada: Entrada, produtoId: string, sucessorId: string, data: Date, saldos: SaldoConferido[]) {
  const lotesNovos = new Map<string, string>();
  const evidenciaValor = { referencia: entrada.referencia, evidencia: entrada.evidencia, produtoId, sucessorId };
  const observacao = "Reclassificação de embalagem";
  const movimentos = [];
  for (const saldo of saldos) {
    const { propriedadeId } = saldo;
    const porLote = new Map<string, Prisma.Decimal>();
    for (const camada of saldo.camadas) if (camada.lote) {
      const { id } = camada.lote;
      porLote.set(id, (porLote.get(id) ?? D(0)).plus(camada.quantidadeAnterior));
    }
    const saida = await tx.movimentoEstoque.create({ data: {
      produtoId, propriedadeId, tipo: "SAIDA", origem: ORIGEM, quantidade: saldo.quantidadeAnterior, data,
      custoUnitario: saldo.plano.custoUnitario, valorTotal: saldo.valor, criadoPorId: entrada.usuarioId, evidenciaValor, observacao,
      alocacaoPartidaEstoques: { create: [...porLote].map(([partidaId, quantidade]) => ({ partidaId, quantidade })) },
    } });
    await registrarSaidaValorizadaTx(tx, saida.id, saldo.plano);
    const recebimentos = [];
    for (const camada of saldo.camadas) {
      const lote = camada.lote;
      if (lote && !lotesNovos.has(lote.id)) {
        const novo = await tx.partidaProduto.create({ data: { produtoId: sucessorId, codigo: lote.codigo, nome: lote.nome,
          validade: lote.validade, fabricante: lote.fabricante, origemRastreio: lote.origemRastreio } });
        lotesNovos.set(lote.id, novo.id);
      }
      const partidaId = lote && lotesNovos.get(lote.id);
      const distribuicao = partidaId ? [{ partidaId, quantidade: camada.quantidadeNova }] : [];
      const movimento = await tx.movimentoEstoque.create({ data: {
        produtoId: sucessorId, propriedadeId, tipo: "ENTRADA", origem: ORIGEM, quantidade: camada.quantidadeNova, data,
        valorTotal: camada.valor, custoUnitario: camada.valor.div(camada.quantidadeNova).toDecimalPlaces(4), criadoPorId: entrada.usuarioId,
        evidenciaValor: { ...evidenciaValor, baseOrigemId: camada.baseId, movimentoOrigemId: camada.origemMovimentoId, saidaId: saida.id },
        observacao, alocacaoPartidaEstoques: { create: distribuicao },
      } });
      await registrarEntradaValorizadaTx(tx, movimento, distribuicao);
      recebimentos.push({ movimentoId: movimento.id, seq: movimento.seq, baseOrigemId: camada.baseId, loteAnteriorId: lote?.id ?? null, loteNovoId: partidaId ?? null,
        quantidade: camada.quantidadeNova.toString(), valor: camada.valor.toFixed(2) });
    }
    movimentos.push({ propriedadeId, saidaId: saida.id, saidaSeq: saida.seq, recebimentos });
  }
  return movimentos;
}

export async function regularizarEmbalagemTx(tx: Db, entrada: Entrada, aplicar: boolean, destino: string) {
  const { produtoId, revisaoEsperada, ...manifesto } = entrada;
  const solicitacaoHash = createHash("sha256").update(JSON.stringify({ produtoId, manifesto, destino })).digest("hex");
  await travarValorizacaoTx(tx, [produtoId]);
  const anterior = await tx.produto.findUniqueOrThrow({ where: { id: produtoId }, select: { produtoCatalogoId: true } });
  await travarUsosProduto(tx, anterior.produtoCatalogoId ? [produtoId, anterior.produtoCatalogoId] : [produtoId]);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pec-produto:${produtoId}`}))`;
  const auditoria = await tx.auditoriaFinanceira.findFirst({ where: { entidade: ENTIDADE, entidadeId: produtoId }, orderBy: { createdAt: "desc" } });
  const estadoAnterior = auditoria?.estadoPosterior as { revisao?: string; solicitacaoHash?: string } | null;
  if (aplicar && revisaoEsperada && estadoAnterior?.revisao === revisaoEsperada) {
    exigir(estadoAnterior.solicitacaoHash === solicitacaoHash, "A revisão já foi usada com outros dados ou em outro banco.");
    return { reenvio: true, ...estadoAnterior };
  }
  const produto = await tx.produto.findUniqueOrThrow({ where: { id: produtoId }, include: incluirProduto });
  exigir(!produtoExcluido(produto), produtoExcluido(produto) ?? "Produto indisponível para regularização.");
  exigir(produto.unidade === entrada.unidadeAnterior, "A unidade atual não corresponde à conferência.");
  const unidade = unidadeRegularizacaoEmbalagem(produto.unidade, entrada.unidadeConteudo);
  exigir(unidade, "A unidade conferida não corresponde a uma embalagem de massa ou volume para este produto.");
  const data = new Date(`${entrada.data}T00:00:00.000Z`);
  exigir(data <= new Date(), "O corte não pode ser futuro.");
  if (entrada.usuarioId !== null) {
    const autor = await tx.usuario.findFirst({ where: { id: entrada.usuarioId, status: "ATIVO" }, select: { dono: true } });
    exigir(autor?.dono, "Atribua a conciliação a um usuário dono ativo.");
  }
  const conferida = D(entrada.conteudo);
  const fator = converterEmbalagemConferida(converterQuantidade(conferida, entrada.unidadeConteudo, unidade), D(1));
  const mudanca = unidade !== produto.unidade;
  const criarSucessor = mudanca && temHistorico(produto);
  const nomeSucessor = entrada.nomeSucessor;
  if (mudanca) {
    const dependencias = await dependenciasAtivas(tx, produto);
    exigir(!dependencias.length, `Resolva as referências operacionais antes de trocar a unidade: ${dependencias.join(", ")}.`);
  }
  if (criarSucessor) {
    exigir(nomeSucessor && nomeSucessor !== produto.nome, "Informe um nome distinto para o produto sucessor.");
    exigir(!await tx.produto.findUnique({ where: { nome: nomeSucessor }, select: { id: true } }), "O nome do sucessor já está em uso.");
  }
  if (mudanca) exigir(!produto._count.conferenciasSaldoLeite && !produto._count.programacoesRetiradaLeite && !produto._count.insumosPreparoColostro && !produto._count.itensConsumoDiario,
    "Este histórico envolve fluxos de leite, colostro ou consumo diário. Faça uma conciliação própria antes de decidir sobre a unidade.");
  if (!criarSucessor) exigir(!entrada.saldos.length, "Remova os saldos do manifesto quando não houver reclassificação física.");
  const saldoMinimo = mudanca && produto.minimoEstoque ? produto.minimoEstoque.mul(fator) : produto.minimoEstoque;
  exigir(!saldoMinimo || saldoMinimo.decimalPlaces() <= 2 && saldoMinimo.abs().lte("9999999999.99"),
    "O estoque mínimo convertido excede a precisão. Confira o mínimo do cadastro antes de continuar.");
  const avisoReposicao = mudanca && produto.avisoReposicao ? produto.avisoReposicao.mul(fator) : produto.avisoReposicao;
  exigir(!avisoReposicao || avisoReposicao.decimalPlaces() <= 2 && avisoReposicao.lte("9999999999.99"),
    "O aviso de reposição convertido excede a precisão. Confira o aviso no cadastro antes de continuar.");
  const embalagem = {
    conteudoEmbalagem: conferida, unidadeConteudoEmbalagem: entrada.unidadeConteudo, rotuloEmbalagem: entrada.rotulo ?? null,
  };
  exigir(!produto.controlePorCaixa || resolverEmbalagemRetirada({ unidade, ...embalagem }),
    "Confira o conteúdo da nova embalagem na unidade de estoque.");
  const conciliacao = criarSucessor ? await conferirSaldos(tx, produto, entrada, data, fator) : null;
  const acao = criarSucessor ? "SUCESSOR_EMBALAGEM" : mudanca ? "UNIDADE_CONVERTIDA" : "EMBALAGEM_CONFIGURADA";
  const resultado = {
    produtoId, acao, nome: produto.nome, unidade, fator: fator.toString(), modo: conciliacao?.modo ?? null, saldos: conciliacao?.saldos ?? [],
  };
  const revisao = createHash("sha256").update(JSON.stringify({ solicitacaoHash, produto, resultado })).digest("hex");
  if (!aplicar) return { ...resultado, revisao };
  exigir(revisaoEsperada === revisao, "A revisão mudou. Confira uma nova prévia antes de aplicar.");
  let sucessorId: string | null = null;
  let movimentos: Awaited<ReturnType<typeof registrarMovimentos>> = [];
  if (criarSucessor) {
    const catalogo = produto.produtoCatalogo;
    const herdados = { apresentacao: produto.apresentacao ?? catalogo?.apresentacao ?? null,
      fabricanteId: produto.fabricanteId ?? catalogo?.fabricanteId ?? null,
      classificacaoTecnicaId: produto.classificacaoTecnicaId ?? catalogo?.classificacaoTecnicaId ?? null };
    await tx.produto.update({ where: { id: produtoId }, data: { ativo: false, produtoCatalogoId: null, catalogoOriginalEmbalagemId: produto.produtoCatalogoId, ...herdados } });
    const ps = produto.perfilSanitarioProduto;
    const pn = produto.perfilNutricionalProduto;
    const sucessor = await tx.produto.create({ data: {
      nome: nomeSucessor!, produtoAnteriorEmbalagemId: produtoId, produtoCatalogoId: produto.produtoCatalogoId,
      nomeAlterado: !!produto.produtoCatalogoId, unidade, ativo: produto.ativo, minimoEstoque: saldoMinimo,
      avisoReposicao, controlePorCaixa: produto.controlePorCaixa,
      unidadePrincipal: produto.unidadePrincipal, permiteFracionamento: produto.permiteFracionamento,
      categoriaId: produto.categoriaId, codigoReferencia: produto.codigoReferencia, apresentacao: produto.apresentacao,
      observacao: produto.observacao, conservacao: produto.conservacao, fabricanteId: produto.fabricanteId, classificacaoTecnicaId: produto.classificacaoTecnicaId,
      usoSanitario: produto.usoSanitario, usoNutricional: produto.usoNutricional, rastrearPartidas: produto.rastrearPartidas,
      ...embalagem,
      fornecedores: { createMany: { data: produto.fornecedores } }, centrosCusto: { createMany: { data: produto.centrosCusto } },
      ...(ps && { perfilSanitarioProduto: { create: { carenciaLeiteHoras: ps.carenciaLeiteHoras, carenciaCarneHoras: ps.carenciaCarneHoras,
        viaPadrao: ps.viaPadrao, referenciaTecnica: ps.referenciaTecnica, orientacaoUso: ps.orientacaoUso, tipoAplicacaoId: ps.tipoAplicacaoId } } }),
      ...(pn && { perfilNutricionalProduto: { create: { materiaSecaPercentual: pn.materiaSecaPercentual } } }),
    } });
    sucessorId = sucessor.id;
    movimentos = await registrarMovimentos(tx, entrada, produtoId, sucessorId, data, conciliacao!.saldos);
  } else {
    await tx.produto.update({ where: { id: produtoId }, data: { unidade, minimoEstoque: saldoMinimo, avisoReposicao, unidadeContagem: null, ...embalagem } });
  }
  const depois = { ...resultado, revisao, solicitacaoHash, sucesso: true, sucessorId, movimentos, manifesto };
  await auditar(tx, { entidade: ENTIDADE, entidadeId: produtoId, acao, motivo: entrada.referencia, usuarioId: entrada.usuarioId, antes: produto, depois });
  return depois;
}

export function regularizarEmbalagem(entrada: Entrada, aplicar: boolean, destino: string) {
  // A conferência lê o estado confirmado pelos escritores que terminaram
  // enquanto esta transação aguardava as travas de estoque e de uso.
  return transacaoEstoque(tx => regularizarEmbalagemTx(tx, entrada, aplicar, destino), Prisma.TransactionIsolationLevel.ReadCommitted);
}
