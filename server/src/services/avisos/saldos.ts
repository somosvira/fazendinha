import { Prisma, type ModoEstoque } from "@prisma/client";
import { prisma } from "../../db.js";
import { modoEstoque } from "../estoque/configuracao.js";
import { consultarSaldosLotes, resumirDisponibilidadeProduto } from "../estoque/disponibilidade.js";
import { controleEmbalagemDTO, selecionarEmbalagemCatalogo } from "../estoque/embalagem.js";
import { filtroMovimentoEstoque } from "../estoque/escopo.js";
import { statusSaldoEstoque } from "../estoque/estoque.js";
import { propriedadePrincipalId } from "../propriedade.js";
import type { ContextoAvisos } from "./tipos.js";
import { chaveSaldo, type SaldoAvisos, type PartidaAvisos } from "./saldos.calc.js";

export type Posicao = { modo: ModoEstoque; saldos: Map<string, SaldoAvisos> };

// A mesma requisição pode consultar Estoque e Nutrição em paralelo. A identidade
// do contexto é exclusiva daquela consulta, inclusive o escopo e o dia civil.
const leituras = new WeakMap<ContextoAvisos, Promise<Posicao>>();

export function consultarPosicao(ctx: ContextoAvisos): Promise<Posicao> {
  const existente = leituras.get(ctx);
  if (existente) return existente;
  const leitura = prisma.$transaction(tx => lerPosicao(tx, ctx), {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  });
  leituras.set(ctx, leitura);
  return leitura;
}

async function lerPosicao(tx: Prisma.TransactionClient, ctx: ContextoAvisos): Promise<Posicao> {
  const modo = await modoEstoque(tx);
  const propriedadeId = modo === "UNICO" ? null : ctx.propriedadeId;
  const data = new Date(ctx.hoje);
  const estoque = await filtroMovimentoEstoque(tx, ctx.propriedadeId, modo);
  // Só a quantidade entra na leitura. Agrupar por tipo conserva a diferença
  // entre nenhuma movimentação e um produto cujo saldo voltou a zero.
  const grupos = await tx.movimentoEstoque.groupBy({
    by: ["produtoId", "propriedadeId", "tipo"],
    where: { ...estoque, status: statusSaldoEstoque, data: { lte: data }, produto: { ativo: true, servico: false } },
    _sum: { quantidade: true },
  });
  const movimentos = new Map<string, Parameters<typeof resumirDisponibilidadeProduto>[1]>();
  for (const grupo of grupos) {
    const lista = movimentos.get(grupo.produtoId) ?? [];
    lista.push({ propriedadeId: grupo.propriedadeId, tipo: grupo.tipo, data, quantidade: grupo._sum.quantidade! });
    movimentos.set(grupo.produtoId, lista);
  }
  const saldos = new Map<string, SaldoAvisos>();
  if (!movimentos.size) return { modo, saldos };
  const produtos = await tx.produto.findMany({
    where: { id: { in: [...movimentos.keys()] } },
    select: {
      id: true, nome: true, unidade: true, minimoEstoque: true, avisoReposicao: true, rastrearPartidas: true,
      controlePorCaixa: true, permiteFracionamento: true, unidadePrincipal: true, unidadeContagem: true,
      apresentacao: true, conteudoEmbalagem: true, unidadeConteudoEmbalagem: true, rotuloEmbalagem: true,
      produtoCatalogo: { select: selecionarEmbalagemCatalogo },
    },
  });
  const principal = modo === "POR_SITIO" && grupos.some(g => g.propriedadeId == null)
    ? await propriedadePrincipalId(tx) : null;
  const escopo = { modo, propriedadeId, principal, data };
  const lotes = await consultarSaldosLotes(tx, produtos.filter(p => p.rastrearPartidas).map(p => p.id), escopo);
  for (const produto of produtos) {
    const partidas = lotes.get(produto.id) ?? [];
    const porOrigem = new Map<number | null, PartidaAvisos[]>();
    for (const lote of partidas) {
      if (!lote.saldo.gt(0)) continue;
      const lista = porOrigem.get(lote.propriedadeId) ?? [];
      lista.push({ id: lote.partidaId, validade: lote.validade, saldo: lote.saldo.toNumber() });
      porOrigem.set(lote.propriedadeId, lista);
    }
    const total = resumirDisponibilidadeProduto(produto, movimentos.get(produto.id)!, partidas, escopo, undefined);
    const embalagem = controleEmbalagemDTO(produto);
    for (const origem of total.porSitioReposicao ?? [{ ...total, propriedadeId }]) {
      const sitio = origem.propriedadeId;
      saldos.set(chaveSaldo(sitio, produto.id), {
        produtoId: produto.id, propriedadeId: sitio, nome: produto.nome, unidade: produto.unidade,
        minimo: produto.minimoEstoque?.toNumber() ?? null, aviso: produto.avisoReposicao?.toNumber() ?? null,
        fator: embalagem.controlePorCaixa ? Number(embalagem.fatorCaixa) : 0,
        rotulo: embalagem.rotuloRetirada, fracionavel: embalagem.permiteFracionamento,
        fisico: origem.saldoParaContagem, disponivel: origem.saldoDisponivel,
        vencido: origem.saldoVencido, semValidade: origem.saldoValidadeDesconhecida,
        comCiencia: origem.saldoComCiencia, partidas: porOrigem.get(sitio) ?? [],
      });
    }
  }
  return { modo, saldos };
}
