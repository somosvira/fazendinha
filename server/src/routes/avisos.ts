import { Hono } from "hono";
import { prisma } from "../db.js";
import { getUsuario } from "../middleware/permissao.js";
import { temArea, temPermissao } from "../services/auth/papeis.js";
import { podeVerDadosSalariais, podeVerValores } from "../services/financeiro/visibilidade.js";
import { resolverEscopoLeitura } from "../services/propriedade.js";
import { avisosEstoque } from "../services/avisos/estoque.js";
import { avisosFinanceiro } from "../services/avisos/financeiro.js";
import { avisosPecuaria } from "../services/avisos/pecuaria.js";
import { avisosNutricao } from "../services/avisos/nutricao.js";
import { consultaAvisos, montarPainel, periodo } from "../services/avisos/painel.js";
import type { Aviso, ContextoAvisos, Eixo } from "../services/avisos/tipos.js";

export const avisosRouter = new Hono();
avisosRouter.get("/avisos/:chave?", async c => {
  c.header("Cache-Control", "private, no-store");
  const u = getUsuario(c);
  if (!u || u.id < 1 || u.status !== "ATIVO") return c.json({ error: "É necessário entrar com uma conta ativa." }, 401);
  const consulta = consultaAvisos.safeParse(c.req.query());
  if (!consulta.success) return c.json({ error: "Verifique os filtros dos avisos." }, 422);
  const q = consulta.data;
  const fin = temArea(u, "financeiro"), pec = temArea(u, "pecuaria");
  const verValores = podeVerValores(c);
  const autorizados: Eixo[] = [];
  if (fin || pec) autorizados.push("estoque");
  if (fin && verValores && (u.dono || u.abas.includes("gastos"))) autorizados.push("financeiro");
  if (pec && !q.app) autorizados.push("pecuaria");
  const eixos = autorizados.filter(e => q.eixo === "geral" || e === q.eixo);
  if (!eixos.length || (q.filtro && !eixos.includes(q.filtro))) return c.json({ error: "Sem acesso a estes avisos." }, 403);

  let busca: string;
  try {
    busca = decodeURIComponent(c.req.header("X-Busca-Avisos") ?? "");
  } catch { return c.json({ error: "Busca inválida." }, 422); }
  if (busca.length > 160) return c.json({ error: "Busca muito longa." }, 422);
  const propriedadeId = await resolverEscopoLeitura(c);
  const sitios = await prisma.propriedade.findMany({ where: { ativo: true, id: propriedadeId ?? undefined }, select: { id: true, nome: true, apelido: true } });
  const nomes = new Map(sitios.map(s => [s.id, s.apelido || s.nome]));
  if (propriedadeId !== null && !nomes.has(propriedadeId)) return c.json({ error: "Sítio indisponível." }, 404);
  const agora = new Date();
  const cal = periodo(q, agora);
  const ctx: ContextoAvisos = {
    propriedadeId, agora, hoje: cal.hoje, ate: cal.ate, verValores, verSalarios: podeVerDadosSalariais(u),
    revisarAplicacoesTablet: temPermissao(u, "revisarAplicacoesTablet"),
  };
  const fontes = [
    { eixo: "estoque", nome: "Estoque", ler: avisosEstoque },
    { eixo: "financeiro", nome: "Financeiro", ler: avisosFinanceiro },
    { eixo: "pecuaria", nome: "Pecuária", ler: avisosPecuaria },
    { eixo: "pecuaria", nome: "Nutrição", ler: avisosNutricao },
  ] as const;
  const selecionadas = fontes.filter(f => eixos.includes(f.eixo));
  const lotes = await Promise.allSettled(selecionadas.map(f => f.ler(ctx)));
  const falhas: string[] = [];
  const itens: Aviso[] = [];
  for (const [i, lote] of lotes.entries()) {
    const fonte = selecionadas[i];
    if (lote.status === "rejected") {
      console.error("[avisos]", fonte.nome, lote.reason instanceof Error ? lote.reason.name : "falha");
      falhas.push(fonte.nome);
      continue;
    }
    for (const a of lote.value) {
      if (a.eixo !== fonte.eixo || (a.subeixo === "Folha salarial" && !ctx.verSalarios)) continue;
      if (a.propriedadeId == null ? !a.produtoSaldo && a.eixo !== "estoque" : !nomes.has(a.propriedadeId)) continue;
      itens.push(a);
    }
  }
  const painel = montarPainel(itens, q, cal, nomes, busca);
  const chave = c.req.param("chave");
  if (chave) {
    const detalhe = painel.detalhe(chave);
    if (!detalhe) return c.json({ error: falhas.length ? "Fonte indisponível." : "Aviso indisponível. Atualize a lista." }, falhas.length ? 503 : 404);
    return c.json(detalhe);
  }
  return c.json({ ...painel.resposta, eixos, falhas, folha: ctx.verSalarios && eixos.includes("financeiro"),
    consolidado: propriedadeId == null, consultadoEm: agora.toISOString() });
});
