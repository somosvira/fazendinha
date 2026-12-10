// Consultas de Estoque do assistente do app do celular: saldo atual, produtos
// abaixo do mínimo, movimentações de um período e previsão de quando acaba. Números vêm só dos serviços
// do estoque; a IA escolhe a consulta, nunca calcula.
import { z } from "zod";
import type { UnidadeMedida } from "@prisma/client";
import { prisma } from "../../db.js";
import { temArea, temPermissao } from "../auth/papeis.js";
import { consumoPorProduto, listarMovimentos, listarSaldos, totaisMovimentosPorProduto } from "../estoque/estoque.js";
import { rotuloUnidade } from "../estoque/unidades.js";
import { ROTULO_ORIGEM_ESTOQUE } from "../notificacoes/mensagens.js";
import { RESPOSTA_ACESSO_NEGADO } from "./ajuda.js";
import { hojeLocal, resolverPeriodo } from "./financeiro.js";
import type { ContextoAssistente, DadosResposta, FerramentaAssistente } from "./tipos.js";

export const VISOES_ESTOQUE = ["saldo", "abaixo_minimo", "movimentos", "previsao"] as const;
export type VisaoEstoque = (typeof VISOES_ESTOQUE)[number];

export const consultaEstoqueSchema = z.object({
  visao: z.enum(VISOES_ESTOQUE),
  produto: z.string().trim().min(1).max(80).nullable(),
  inicio: z.string().date().nullable(),
  fim: z.string().date().nullable(),
}).strict();

const MAX_LINHAS = 15;

/** Mesmo público da tela de Estoque (rota /estoque: Financeiro ou Pecuária). */
export function podeConsultarEstoque(ctx: ContextoAssistente) {
  return temArea(ctx.usuario, "financeiro") || temArea(ctx.usuario, "pecuaria");
}
/** Custos do estoque seguem a regra da tela: Financeiro com permissão de ver valores. */
export function podeVerValores(ctx: ContextoAssistente) {
  return temArea(ctx.usuario, "financeiro") && temPermissao(ctx.usuario, "verValores");
}

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const qtd = (valor: number, unidade: UnidadeMedida) => `${numero.format(valor)} ${rotuloUnidade(unidade)}`;
const moeda = (valor: number) => real.format(valor).replace(/\s/g, " ");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

type Saldo = Awaited<ReturnType<typeof listarSaldos>>[number];

function filtrarPorNome<T extends { nome: string }>(itens: T[], produto: string | null) {
  if (!produto) return itens;
  const termo = semAcento(produto);
  return itens.filter((item) => semAcento(item.nome).includes(termo));
}

function consultaSaldo(saldos: Saldo[], produto: string | null, ctx: ContextoAssistente, valores: boolean) {
  const hoje = dataBR(hojeLocal(ctx.agora));
  const achados = produto ? filtrarPorNome(saldos, produto) : saldos.filter((s) => s.saldo !== 0);
  const linhas = achados.slice(0, MAX_LINHAS);
  const abaixo = achados.filter((s) => s.abaixoMinimo).length;
  const fonte = { titulo: "Estoque · saldos atuais", url: "/estoque" };
  if (!achados.length) {
    const leitura = produto ? `Nenhum produto com “${produto}” no nome tem movimento no estoque de ${ctx.nomeEscopo}.` : `Nenhum produto com saldo no estoque de ${ctx.nomeEscopo}.`;
    return { modo: "dados" as const, dados: { titulo: produto ? `Estoque de ${produto}` : "Estoque atual", contexto: `${ctx.nomeEscopo} · ${hoje} · saldo atual`, numeros: [], leitura }, resposta: leitura, fontes: [fonte] };
  }
  const total = valores ? achados.reduce((s, p) => s + (p.valor ?? 0), 0) : null;
  const unico = achados.length === 1 ? achados[0] : null;
  const dados: DadosResposta = {
    titulo: unico ? unico.nome : produto ? `Estoque de ${produto}` : "Estoque atual",
    contexto: `${ctx.nomeEscopo} · ${hoje} · saldo atual`,
    numeros: unico
      ? [
          { rotulo: "Saldo", valor: qtd(unico.saldo, unico.unidade), detalhe: unico.minimoEstoque != null ? `mínimo ${qtd(unico.minimoEstoque, unico.unidade)}${unico.abaixoMinimo ? " · abaixo do mínimo" : ""}` : "sem mínimo definido", destaque: true },
          ...(valores && unico.valor != null ? [{ rotulo: "Valor em estoque", valor: moeda(unico.valor) }] : []),
        ]
      : [
          { rotulo: "Produtos com saldo", valor: String(achados.length), detalhe: abaixo ? plural(abaixo, "abaixo do mínimo", "abaixo do mínimo") : "nenhum abaixo do mínimo", destaque: true },
          ...(total != null ? [{ rotulo: "Valor em estoque", valor: moeda(total) }] : []),
        ],
    ...(unico?.abaixoMinimo ? { leitura: "Está abaixo do mínimo: vale programar a reposição." } : {}),
    ...(unico ? {} : {
      tabela: {
        colunas: [{ titulo: "Produto" }, { titulo: "Saldo", valor: true }, ...(valores ? [{ titulo: "Valor", valor: true }] : [])],
        linhas: linhas.map((s) => ({ celulas: [s.abaixoMinimo ? `${s.nome} · abaixo do mínimo` : s.nome, qtd(s.saldo, s.unidade), ...(valores ? [s.valor == null ? "—" : moeda(s.valor)] : [])], ...(s.abaixoMinimo ? { atraso: true } : {}) })),
        ...(achados.length > MAX_LINHAS ? { nota: `Exibindo ${MAX_LINHAS} de ${achados.length} produtos, em ordem alfabética.` } : {}),
      },
    }),
  };
  const resposta = [
    `Estoque atual em ${hoje} · ${ctx.nomeEscopo}.`,
    ...linhas.map((s) => `${s.nome}: ${qtd(s.saldo, s.unidade)}${s.abaixoMinimo ? " (abaixo do mínimo)" : ""}${valores && s.valor != null ? ` · ${moeda(s.valor)}` : ""}`),
    ...(achados.length > MAX_LINHAS ? [`Exibindo ${MAX_LINHAS} de ${achados.length} produtos.`] : []),
  ].join("\n");
  return { modo: "dados" as const, dados, resposta, fontes: [fonte] };
}

function consultaMinimo(saldos: Saldo[], produto: string | null, ctx: ContextoAssistente) {
  const hoje = dataBR(hojeLocal(ctx.agora));
  // Os mais críticos primeiro: menor fração do mínimo.
  const abaixo = filtrarPorNome(saldos, produto).filter((s) => s.abaixoMinimo)
    .sort((a, b) => a.saldo / (a.minimoEstoque || 1) - b.saldo / (b.minimoEstoque || 1));
  const fonte = { titulo: "Estoque · produtos abaixo do mínimo", url: "/estoque" };
  const dados: DadosResposta = {
    titulo: "Abaixo do mínimo",
    contexto: `${ctx.nomeEscopo} · ${hoje} · saldo atual`,
    numeros: [{ rotulo: "Produtos abaixo do mínimo", valor: String(abaixo.length), destaque: abaixo.length > 0 }],
    ...(abaixo.length
      ? {
          tabela: {
            colunas: [{ titulo: "Produto" }, { titulo: "Saldo", valor: true }, { titulo: "Mínimo", valor: true }],
            linhas: abaixo.slice(0, MAX_LINHAS).map((s) => ({ celulas: [s.nome, qtd(s.saldo, s.unidade), qtd(s.minimoEstoque ?? 0, s.unidade)], atraso: true })),
            ...(abaixo.length > MAX_LINHAS ? { nota: `Exibindo os ${MAX_LINHAS} mais críticos de ${abaixo.length}.` } : {}),
          },
        }
      : { leitura: "Nenhum produto com mínimo definido está abaixo dele." }),
  };
  const resposta = abaixo.length
    ? [`${plural(abaixo.length, "produto abaixo", "produtos abaixo")} do mínimo em ${ctx.nomeEscopo}:`, ...abaixo.slice(0, MAX_LINHAS).map((s) => `${s.nome}: ${qtd(s.saldo, s.unidade)} de mínimo ${qtd(s.minimoEstoque ?? 0, s.unidade)}`)].join("\n")
    : `Nenhum produto abaixo do mínimo em ${ctx.nomeEscopo}.`;
  return { modo: "dados" as const, dados, resposta, fontes: [fonte] };
}

async function consultaMovimentos(input: z.infer<typeof consultaEstoqueSchema>, ctx: ContextoAssistente, valores: boolean) {
  const p = resolverPeriodo(input.inicio, input.fim, ctx.agora);
  const { itens, total } = await listarMovimentos({
    q: input.produto ?? undefined, de: p.inicio, ate: p.fim, pagina: 1, porPagina: MAX_LINHAS,
    propriedadeId: ctx.propriedadeId, vinculosVisiveis: { pecuaria: temArea(ctx.usuario, "pecuaria") },
  });
  const totais = await totaisMovimentosPorProduto({ propriedadeId: ctx.propriedadeId, q: input.produto ?? undefined, de: p.inicio, ate: p.fim });
  const produtos = new Map((await prisma.produto.findMany({ where: { id: { in: [...new Set([...itens.map((m) => m.produtoId), ...totais.map((t) => t.produtoId)])] } }, select: { id: true, nome: true, unidade: true } })).map((p) => [p.id, p]));
  const unidades = new Map([...produtos].map(([id, p]) => [id, p.unidade]));
  const descrever = (m: (typeof itens)[number]) => {
    const unidade = unidades.get(m.produtoId);
    const quantidade = unidade ? qtd(m.quantidade, unidade) : numero.format(m.quantidade);
    const sentido = m.reversaoDeId ? "Estorno" : m.tipo === "ENTRADA" ? "Entrada" : "Saída";
    const origem = ROTULO_ORIGEM_ESTOQUE[m.origem] ?? m.origem.toLowerCase();
    return { sentido, quantidade, origem };
  };
  const periodo = { inicio: p.inicio, fim: p.fim };
  const fonte = { titulo: "Estoque · movimentações do período", url: "/estoque", periodo };
  const contexto = `${ctx.nomeEscopo} · ${dataBR(p.inicio)} a ${dataBR(p.fim)}${input.produto ? ` · ${input.produto}` : ""}`;
  const entradas = itens.filter((m) => m.tipo === "ENTRADA" && !m.reversaoDeId).length;
  const dados: DadosResposta = {
    titulo: input.produto ? `Movimentações de ${input.produto}` : "Movimentações do estoque",
    contexto,
    numeros: [{ rotulo: "Movimentações", valor: String(total), detalhe: total > MAX_LINHAS ? `exibindo as ${MAX_LINHAS} mais recentes` : `${plural(entradas, "entrada", "entradas")} · ${plural(itens.length - entradas, "saída ou estorno", "saídas ou estornos")}`, destaque: true }],
    ...(itens.length
      ? {
          tabela: {
            colunas: [{ titulo: "Data" }, { titulo: "Produto" }, { titulo: "Quantidade", valor: true }, ...(valores ? [{ titulo: "Valor", valor: true }] : [])],
            linhas: itens.map((m) => {
              const d = descrever(m);
              return { celulas: [dataBR(m.data).slice(0, 5), `${m.produto} · ${d.sentido.toLowerCase()} (${d.origem})`, `${m.tipo === "SAIDA" ? "−" : "+"}${d.quantidade}`, ...(valores ? [m.valorTotal == null ? "—" : moeda(Math.abs(m.valorTotal))] : [])] };
            }),
            ...(total > MAX_LINHAS ? { nota: `Exibindo as ${MAX_LINHAS} mais recentes de ${total}.` } : {}),
          },
        }
      : { leitura: "Nenhuma movimentação no período." }),
  };
  const resposta = [
    `Movimentações do estoque de ${dataBR(p.inicio)} a ${dataBR(p.fim)}${input.produto ? ` com “${input.produto}”` : ""}: ${total}.`,
    ...itens.map((m) => { const d = descrever(m); return `${dataBR(m.data)} · ${m.produto} · ${d.sentido} de ${d.quantidade} (${d.origem})`; }),
    ...(total > MAX_LINHAS ? [`Exibindo as ${MAX_LINHAS} mais recentes.`] : []),
    ...resumoTotais(totais, produtos),
  ].join("\n");
  return { modo: "dados" as const, dados, resposta, fontes: [fonte] };
}

/** Totais do período por produto, para a IA fazer contas com tudo e não só com as linhas listadas. */
function resumoTotais(totais: Awaited<ReturnType<typeof totaisMovimentosPorProduto>>, produtos: Map<string, { nome: string; unidade: UnidadeMedida }>) {
  const porProduto = new Map<string, Record<"ENTRADA" | "SAIDA" | "AJUSTE", { qtd: number; n: number }>>();
  for (const t of totais) {
    const atual = porProduto.get(t.produtoId) ?? { ENTRADA: { qtd: 0, n: 0 }, SAIDA: { qtd: 0, n: 0 }, AJUSTE: { qtd: 0, n: 0 } };
    atual[t.tipo] = { qtd: t._sum.quantidade?.toNumber() ?? 0, n: t._count._all };
    porProduto.set(t.produtoId, atual);
  }
  const linhas = [...porProduto].filter(([id]) => produtos.has(id)).sort((a, b) => b[1].SAIDA.qtd - a[1].SAIDA.qtd).slice(0, 20).map(([id, t]) => {
    const { nome, unidade } = produtos.get(id)!;
    const partes = [`entradas ${qtd(t.ENTRADA.qtd, unidade)} (${t.ENTRADA.n})`, `saídas ${qtd(t.SAIDA.qtd, unidade)} (${t.SAIDA.n})`, ...(t.AJUSTE.n ? [`ajustes ${qtd(t.AJUSTE.qtd, unidade)} (${t.AJUSTE.n})`] : [])];
    return `${nome}: ${partes.join(", ")}`;
  });
  return linhas.length ? ["Totais do período por produto, sem estornos (quantidade e número de movimentos):", ...linhas] : [];
}

/** Janela do consumo médio da previsão. */
const JANELA_PREVISAO = 30;
const somarDias = (data: string, dias: number) => {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
const media = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
/** Prazo legível: dias até 2 meses; depois meses e, acima de 2 anos, anos. */
function emDias(dias: number) {
  if (dias === 0) return "hoje";
  if (dias === 1) return "amanhã";
  if (dias <= 60) return `em ${dias} dias`;
  if (dias <= 730) return `em cerca de ${Math.round(dias / 30)} meses`;
  return `em mais de ${Math.floor(dias / 365)} anos`;
}

type Previsao = { saldo: Saldo; mediaDia: number; diasJanela: number; diasRestantes: number | null; data: string | null };

/** Quando acaba: saldo atual ÷ consumo médio por dia das saídas dos últimos 30 dias
 * (ou desde o primeiro movimento, se o produto é mais novo). Conta do servidor. */
async function consultaPrevisao(saldos: Saldo[], produto: string | null, ctx: ContextoAssistente) {
  const hoje = hojeLocal(ctx.agora);
  const inicio = somarDias(hoje, -(JANELA_PREVISAO - 1));
  const achados = filtrarPorNome(saldos, produto).filter((s) => produto || s.saldo > 0);
  const consumo = await consumoPorProduto({ propriedadeId: ctx.propriedadeId, produtoIds: achados.map((s) => s.produtoId), de: inicio });
  const previsoes: Previsao[] = achados.map((s) => {
    const c = consumo.get(s.produtoId);
    const de = c?.primeiroMovimento && c.primeiroMovimento > inicio ? c.primeiroMovimento : inicio;
    const diasJanela = Math.max(1, diasEntre(de, hoje) + 1);
    const mediaDia = (c?.consumo ?? 0) / diasJanela;
    const diasRestantes = s.saldo <= 0 ? 0 : mediaDia > 0 ? Math.floor(s.saldo / mediaDia) : null;
    return { saldo: s, mediaDia, diasJanela, diasRestantes, data: diasRestantes == null ? null : somarDias(hoje, diasRestantes) };
  });
  const fonte = { titulo: "Estoque · saldos atuais", url: "/estoque" };
  const contexto = `${ctx.nomeEscopo} · ${dataBR(hoje)} · consumo dos últimos ${JANELA_PREVISAO} dias`;
  const titulo = produto ? `Quando acaba: ${produto}` : "Quando o estoque acaba";
  if (!previsoes.length) {
    const leitura = produto ? `Nenhum produto com “${produto}” no nome tem movimento no estoque de ${ctx.nomeEscopo}.` : `Nenhum produto com saldo no estoque de ${ctx.nomeEscopo}.`;
    return { modo: "dados" as const, dados: { titulo, contexto, numeros: [], leitura }, resposta: leitura, fontes: [fonte] };
  }
  if (previsoes.length === 1) {
    const p = previsoes[0];
    const s = p.saldo;
    const saldoAtual = { rotulo: "Saldo atual", valor: qtd(s.saldo, s.unidade), ...(s.abaixoMinimo ? { detalhe: "abaixo do mínimo" } : {}) };
    const leitura = s.saldo <= 0
      ? "O saldo já está zerado."
      : p.diasRestantes == null
        ? `Não houve saída nos últimos ${JANELA_PREVISAO} dias, então não dá para prever quando acaba.`
        : `Estimativa pelo consumo médio dos últimos ${p.diasJanela} dias. Se o consumo mudar, a data muda.`;
    const dados: DadosResposta = {
      titulo: s.nome,
      contexto,
      numeros: p.diasRestantes == null || s.saldo <= 0
        ? [{ ...saldoAtual, destaque: true }]
        : [
            { rotulo: "Deve acabar", valor: emDias(p.diasRestantes), detalhe: `por volta de ${dataBR(p.data!)}`, destaque: true },
            saldoAtual,
            { rotulo: "Consumo médio", valor: `${media.format(p.mediaDia)} ${rotuloUnidade(s.unidade)} por dia` },
          ],
      leitura,
    };
    const resposta = p.diasRestantes == null || s.saldo <= 0
      ? `${s.nome}: saldo de ${qtd(s.saldo, s.unidade)}. ${leitura}`
      : `${s.nome} deve acabar ${emDias(p.diasRestantes)}, por volta de ${dataBR(p.data!)}. Saldo de ${qtd(s.saldo, s.unidade)} e consumo médio de ${media.format(p.mediaDia)} ${rotuloUnidade(s.unidade)} por dia. ${leitura}`;
    return { modo: "dados" as const, dados, resposta, fontes: [fonte] };
  }
  // Vários: os que acabam primeiro no topo; sem consumo recente no fim (ou de fora, na lista geral).
  const comPrevisao = previsoes.filter((p) => p.diasRestantes != null).sort((a, b) => a.diasRestantes! - b.diasRestantes!);
  const semConsumo = previsoes.filter((p) => p.diasRestantes == null);
  const lista = (produto ? [...comPrevisao, ...semConsumo] : comPrevisao).slice(0, MAX_LINHAS);
  const ate30 = comPrevisao.filter((p) => p.diasRestantes! <= JANELA_PREVISAO).length;
  const notas = [
    ...(!produto && semConsumo.length ? [`${plural(semConsumo.length, "produto sem saída", "produtos sem saída")} nos últimos ${JANELA_PREVISAO} dias ficaram de fora.`] : []),
    ...((produto ? previsoes.length : comPrevisao.length) > MAX_LINHAS ? [`Exibindo os ${MAX_LINHAS} que acabam primeiro.`] : []),
  ];
  const dados: DadosResposta = {
    titulo,
    contexto,
    numeros: [{ rotulo: `Acabam em até ${JANELA_PREVISAO} dias`, valor: String(ate30), destaque: ate30 > 0 }],
    leitura: "Estimativa pelo consumo médio de cada produto. Se o consumo mudar, a data muda.",
    ...(lista.length
      ? {
          tabela: {
            colunas: [{ titulo: "Produto" }, { titulo: "Acaba", valor: true }, { titulo: "Saldo", valor: true }],
            linhas: lista.map((p) => ({
              celulas: [p.saldo.nome, p.diasRestantes == null ? "sem consumo recente" : `${emDias(p.diasRestantes)} · ${dataBR(p.data!).slice(0, 5)}`, qtd(p.saldo.saldo, p.saldo.unidade)],
              ...(p.diasRestantes != null && p.diasRestantes <= 7 ? { atraso: true } : {}),
            })),
            ...(notas.length ? { nota: notas.join(" ") } : {}),
          },
        }
      : {}),
  };
  const resposta = [
    `Previsão de quando o estoque acaba em ${ctx.nomeEscopo}, pelo consumo dos últimos ${JANELA_PREVISAO} dias:`,
    ...lista.map((p) => `${p.saldo.nome}: ${p.diasRestantes == null ? "sem consumo recente" : `acaba ${emDias(p.diasRestantes)} (${dataBR(p.data!)})`} · saldo ${qtd(p.saldo.saldo, p.saldo.unidade)}`),
    ...notas,
  ].join("\n");
  return { modo: "dados" as const, dados, resposta, fontes: [fonte] };
}

export const ferramentaEstoque: FerramentaAssistente = {
  dominio: "estoque",
  canais: ["app"],
  permitida: podeConsultarEstoque,
  spec: {
    type: "function", name: "consultar_estoque", strict: true,
    description: "Consulta o Estoque: saldo ATUAL dos produtos (todos ou os que contêm um nome), produtos abaixo do mínimo, movimentações (entradas e saídas) de um período de até 366 dias, ou previsão de quando o estoque acaba pelo consumo médio dos últimos 30 dias. Sem saldo numa data passada e sem comparações; nesses casos use consulta_indisponivel.",
    parameters: {
      type: "object",
      properties: {
        visao: { type: "string", enum: [...VISOES_ESTOQUE] },
        produto: { type: ["string", "null"], description: "Parte do nome do produto como o usuário escreveu (ex.: \"ração\", \"ivermectina\"); null para todos." },
        inicio: { type: ["string", "null"], description: "Só para movimentos: YYYY-MM-DD inclusivo; null para o mês atual. Nas outras visões, null." },
        fim: { type: ["string", "null"], description: "Só para movimentos: YYYY-MM-DD inclusivo; null para o mês atual. Nas outras visões, null." },
      },
      required: ["visao", "produto", "inicio", "fim"],
      additionalProperties: false,
    },
  },
  executar: async (args, ctx) => {
    const input = consultaEstoqueSchema.parse(args);
    if (!podeConsultarEstoque(ctx)) return RESPOSTA_ACESSO_NEGADO;
    const valores = podeVerValores(ctx);
    if (input.visao === "movimentos") return consultaMovimentos(input, ctx, valores);
    const saldos = await listarSaldos({ propriedadeId: ctx.propriedadeId, materialGeneticoVisivel: temArea(ctx.usuario, "pecuaria") });
    if (input.visao === "previsao") return consultaPrevisao(saldos, input.produto, ctx);
    return input.visao === "abaixo_minimo" ? consultaMinimo(saldos, input.produto, ctx) : consultaSaldo(saldos, input.produto, ctx, valores);
  },
};
