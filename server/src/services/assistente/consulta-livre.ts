/* Consulta livre da IA do app: SQL de leitura sobre a camada "ia" do banco.
 *
 * As ferramentas prontas (financeiro, estoque, pecuária) respondem às perguntas
 * comuns. Para qualquer outro cruzamento a IA escreve um SELECT sobre as visões do
 * schema "ia" (migration 20261208150000_ia_camada_leitura). A segurança não depende
 * do texto do SQL:
 *   * a consulta roda numa conexão própria, com o papel terrano_ia, que só lê as
 *     visões "ia" (sem acesso às tabelas, a usuários e sessões);
 *   * a transação é só de leitura e tem limite de tempo;
 *   * o sítio e as permissões do usuário entram numa linha de ia_interno.escopo,
 *     gravada aqui com um token aleatório; as visões só devolvem o que essa linha
 *     libera, e a linha é apagada ao fim da consulta.
 * Sem DATABASE_IA_URL a ferramenta não existe. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { z } from "zod";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { temArea } from "../auth/papeis.js";
import { podeVerDadosSalariais } from "../financeiro/visibilidade.js";
import { propriedadePrincipalId } from "../propriedade.js";
import { podeConsultarEstoque, podeVerValores } from "./estoque.js";
import type { ContextoAssistente, ConteudoAssistente, FerramentaAssistente } from "./tipos.js";

const MAX_LINHAS = 200;
const MAX_CARACTERES = 14_000;
const TEMPO_MS = 6_000;

let pool: pg.Pool | null = null;
function conexao() {
  if (!env.DATABASE_IA_URL) return null;
  pool ??= new pg.Pool({
    connectionString: env.DATABASE_IA_URL, max: 3, idleTimeoutMillis: 30_000, statement_timeout: TEMPO_MS + 1_000,
    // Datas e horários como o banco escreve: sem conversão para o fuso do servidor.
    // Números sem zeros à direita: "20.000" (vinte litros) não pode ser lido como vinte mil.
    types: { getTypeParser: ((oid: number, formato?: "text" | "binary") => [1082, 1114, 1184].includes(oid) ? (v: string) => v
      : oid === 1700 ? (v: string) => v.includes(".") ? v.replace(/\.?0+$/, "") : v
      : pg.types.getTypeParser(oid, formato)) as typeof pg.types.getTypeParser },
  });
  return pool;
}

/** O que cada visão traz, para a IA escolher. As colunas vêm do próprio banco. */
const VISOES: Record<string, { area: "pecuaria" | "estoque" | "financeiro" | "geral"; sobre: string }> = {
  sitios: { area: "geral", sobre: "sítios da fazenda (no_escopo = dentro do sítio escolhido)" },
  animais: { area: "pecuaria", sobre: "um por animal, inclusive os que saíram (ativo=false com data/tipo/motivo da baixa): idade, raça, partos, lactação atual (del = dias em lactação), prenhez (dias_gestacao, previsao_parto), último peso, mãe e pai, lote" },
  pesagens: { area: "pecuaria", sobre: "todas as pesagens" },
  leite_por_vaca: { area: "pecuaria", sobre: "litros de cada vaca em cada ordenha (controle leiteiro); some as ordenhas do dia para o litros/dia; média por dia = sum(litros) / count(DISTINCT data), só com estado MEDIDO; dias sem medição não contam como zero" },
  leite_tanque: { area: "pecuaria", sobre: "litros medidos no tanque por ordenha (produção total do dia)" },
  coberturas: { area: "pecuaria", sobre: "inseminações, montas e transferências de embrião, com touro ou sêmen (tipo: IA, MONTA, TE…)" },
  gestacoes: { area: "pecuaria", sobre: "prenhezes confirmadas; encerrada_em vazio = em curso" },
  partos: { area: "pecuaria", sobre: "partos com número e sexo das crias" },
  lactacoes: { area: "pecuaria", sobre: "lactações; encerrada_em vazio = em lactação (dias até hoje)" },
  doencas: { area: "pecuaria", sobre: "ocorrências de doença (mastite, pneumonia, etc.)" },
  tratamentos: { area: "pecuaria", sobre: "remédios e vacinas aplicados, com carência de leite e carne e o custo (cada linha é uma aplicação num animal)" },
  exames: { area: "pecuaria", sobre: "exames e diagnósticos (gestação, CMT, CCS, etc.)" },
  alertas: { area: "pecuaria", sobre: "pendências abertas de sanidade e reprodução, com prazo" },
  produtos: { area: "estoque", sobre: "produtos do estoque com saldo atual, mínimo e valor em estoque" },
  movimentos_estoque: { area: "estoque", sobre: "entradas e saídas do estoque (tipo ENTRADA, SAIDA, AJUSTE; saída com quantidade e valor negativos; origem COMPRA, CONSUMO_DIRETO, CONSUMO_INTERNO, APLICACAO, SANIDADE, NUTRICAO, REPRODUCAO, PERDA, PRODUCAO, RETIRADA_LEITE…)" },
  parceiros: { area: "geral", sobre: "fornecedores, clientes e funcionários (contato só para quem tem o Financeiro; tipo CLIENTE, FORNECEDOR, AMBOS, FUNCIONARIO, PROPRIETARIO, OUTRO)" },
  lancamentos: { area: "financeiro", sobre: "lançamentos confirmados (compra, venda, serviço, preparação da folha), por categoria e centro de custo; tipo COMPRA_ESTOQUE, COMPRA_CONSUMO_DIRETO, SERVICO, COMPRA_ANIMAIS = gastos; VENDA = receita; APORTE, RETIRADA, TRANSFERENCIA_FINANCEIRA, AJUSTE_ESTOQUE, TRANSFERENCIA_ESTOQUE, INVENTARIO_INICIAL, BONIFICACAO, DEVOLUCAO, PRODUCAO não são gasto nem receita; pagamentos da folha entram em pagamentos_recebimentos" },
  itens_lancamento: { area: "financeiro", sobre: "itens de cada lançamento (produto, quantidade, preço, animal)" },
  contas_pagar_receber: { area: "financeiro", sobre: "parcelas a pagar e a receber (tipo PAGAR ou RECEBER; status PENDENTE, PARCIAL, LIQUIDADO), com vencimento, pago e em aberto" },
  pagamentos_recebimentos: { area: "financeiro", sobre: "dinheiro que efetivamente saiu ou entrou, com data e conta (tipo PAGAMENTO = pago a fornecedor/funcionário; RECEBIMENTO; TRANSFERENCIA, APORTE, RETIRADA e AJUSTE não são gasto nem receita) — use para \"quanto paguei\"" },
  contas_bancarias: { area: "financeiro", sobre: "contas e caixas com saldo atual" },
  vendas_leite: { area: "financeiro", sobre: "demonstrativos do laticínio: litros, preço base e valor" },
};

/** O que o usuário pode ver. Só restringe: o recorte é o mesmo das ferramentas prontas. */
export function escopoDoUsuario(ctx: ContextoAssistente) {
  const u = ctx.usuario;
  // Mesma regra das telas e da consulta pronta: valores exigem o Financeiro e ver valores.
  const valores = podeVerValores(ctx);
  return {
    pecuaria: temArea(u, "pecuaria"),
    estoque: podeConsultarEstoque(ctx),
    financeiro: podeVerDadosSalariais(u) && (u.dono || u.abas.includes("dashboard")),
    valores,
  };
}

let colunasEmCache: { em: number; porVisao: Map<string, string[]> } | null = null;
async function colunas(): Promise<Map<string, string[]>> {
  if (colunasEmCache && Date.now() - colunasEmCache.em < 10 * 60_000) return colunasEmCache.porVisao;
  const db = conexao();
  if (!db) return new Map();
  const r = await db.query<{ tabela: string; coluna: string }>(
    "SELECT table_name AS tabela, column_name AS coluna FROM information_schema.columns WHERE table_schema = 'ia' ORDER BY table_name, ordinal_position");
  const porVisao = new Map<string, string[]>();
  for (const { tabela, coluna } of r.rows) porVisao.set(tabela, [...(porVisao.get(tabela) ?? []), coluna]);
  colunasEmCache = { em: Date.now(), porVisao };
  return porVisao;
}

/** Catálogo para as instruções: só as visões que este usuário enxerga com dados. */
export async function catalogoConsultaLivre(ctx: ContextoAssistente): Promise<string> {
  const e = escopoDoUsuario(ctx);
  const porVisao = await colunas().catch(() => new Map<string, string[]>());
  const linhas = Object.entries(VISOES)
    .filter(([, v]) => v.area === "geral" || e[v.area])
    .filter(([nome]) => porVisao.has(nome))
    .map(([nome, v]) => `ia.${nome} — ${v.sobre}: ${porVisao.get(nome)!.join(", ")}`);
  return linhas.join("\n");
}

const entradaSchema = z.object({ sql: z.string().trim().min(1).max(4_000) });

/** Só um SELECT (ou WITH ... SELECT). O resto é garantido pelo papel e pela transação. */
export function prepararSql(texto: string): { sql: string } | { erro: string } {
  const sql = texto.trim().replace(/;\s*$/, "").trim();
  if (sql.includes(";")) return { erro: "Mande uma consulta só, sem ponto e vírgula." };
  if (!/^(select|with)\b/i.test(sql)) return { erro: "Só consultas SELECT (ou WITH ... SELECT)." };
  return { sql };
}

const formatar = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v).replace(/[\t\n]+/g, " ");
};

async function executar(args: unknown, ctx: ContextoAssistente): Promise<ConteudoAssistente> {
  const { sql: bruto } = entradaSchema.parse(args);
  const preparado = prepararSql(bruto);
  const texto = (resposta: string): ConteudoAssistente => ({ modo: "dados", resposta, fontes: [] });
  if ("erro" in preparado) return texto(`Erro: ${preparado.erro}`);
  const db = conexao();
  if (!db) return texto("Erro: a consulta livre não está configurada neste ambiente.");

  const e = escopoDoUsuario(ctx);
  const principal = ctx.propriedadeId != null && ctx.propriedadeId === await propriedadePrincipalId();
  const token = randomUUID();
  await prisma.$executeRaw`DELETE FROM ia_interno.escopo WHERE criado_em < now() - interval '10 minutes'`;
  await prisma.$executeRaw`INSERT INTO ia_interno.escopo (token, propriedade_id, principal, pecuaria, estoque, financeiro, valores)
    VALUES (${token}::uuid, ${ctx.propriedadeId}, ${principal}, ${e.pecuaria}, ${e.estoque}, ${e.financeiro}, ${e.valores})`;
  const cliente = await db.connect();
  try {
    await cliente.query("BEGIN READ ONLY");
    await cliente.query(`SET LOCAL statement_timeout = ${TEMPO_MS}`);
    await cliente.query("SELECT set_config('ia.token', $1, true)", [token]);
    // A quebra de linha antes do ")" impede que um comentário "--" no fim engula o fechamento.
    if (process.env.IA_SQL_LOG === "1") console.info("[consulta_livre]", preparado.sql.replace(/\s+/g, " "));
    const r = await cliente.query({ text: `SELECT * FROM (\n${preparado.sql}\n) AS consulta LIMIT ${MAX_LINHAS + 1}`, rowMode: "array" });
    await cliente.query("COMMIT");
    const nomes = r.fields.map((f) => f.name);
    const linhas = r.rows.slice(0, MAX_LINHAS) as unknown[][];
    if (!linhas.length) return texto("Nenhuma linha. (Confira os filtros; lembre que as visões já estão no sítio escolhido e só mostram o que o usuário pode ver.)");
    let saida = ["(números com ponto decimal: 2.5 = dois e meio)", nomes.join("\t"), ...linhas.map((l) => l.map(formatar).join("\t"))].join("\n");
    if (saida.length > MAX_CARACTERES) saida = `${saida.slice(0, MAX_CARACTERES)}\n(resultado cortado: agregue ou filtre mais)`;
    if (r.rows.length > MAX_LINHAS) saida += `\n(há mais de ${MAX_LINHAS} linhas: agregue ou filtre)`;
    return texto(saida);
  } catch (erro) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    // O erro do Postgres volta para a IA corrigir a consulta (ela só enxerga as visões "ia").
    const pgErro = erro as { message?: string; code?: string };
    if (pgErro.code === "57014") return texto("Erro: a consulta demorou demais. Filtre por período ou agregue antes.");
    return texto(`Erro do banco: ${pgErro.message ?? "consulta inválida"}`);
  } finally {
    cliente.release();
    await prisma.$executeRaw`DELETE FROM ia_interno.escopo WHERE token = ${token}::uuid`.catch(() => undefined);
  }
}

export const ferramentaConsultaLivre: FerramentaAssistente = {
  dominio: "sistema",
  canais: ["app"],
  permitida: (ctx) => !!env.DATABASE_IA_URL && Object.values(escopoDoUsuario(ctx)).some(Boolean),
  spec: {
    type: "function",
    name: "consulta_livre",
    strict: true,
    description: "Consulta SQL de leitura (PostgreSQL) nas visões ia.* listadas nas instruções, para qualquer pergunta sobre os dados da fazenda que as outras ferramentas não respondem direto: cruzamentos, rankings, filtros, históricos, comparações. As visões já saem no sítio escolhido e só com o que o usuário pode ver. Uma consulta SELECT por chamada; agregue no SQL (sum, avg, count, group by) em vez de trazer linhas demais; até 200 linhas.",
    parameters: {
      type: "object",
      properties: { sql: { type: "string", description: "Um SELECT ou WITH ... SELECT usando só as visões ia.*." } },
      required: ["sql"],
      additionalProperties: false,
    },
  },
  executar,
};
