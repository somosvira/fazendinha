// Área Leilões: arremates (com ou sem condomínio), condomínios e cadastros de apoio.
// Gate próprio (área "leiloes"); escrita exige a flag "lancar". Valores em R$ respeitam "verValores".
import { Prisma } from "@prisma/client";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { exigeArea, exigePermissao, getUsuario } from "../middleware/permissao.js";
import { FinanceiroError } from "../services/financeiro/regras.js";
import { registrarArremate } from "../services/leiloes/arremates.js";
import { contagemAtivos, listarAtivos, receberLoteNoSitio, registrarNascimentoPrenhez, registrarPerdaAtivo, registrarResultadoAspiracao, transferirEmbrioes } from "../services/leiloes/ativos.js";
import { hojeFazenda } from "../services/pecuaria/rebanho/regras.js";
import { descartarProposta, detalheProposta, lerConfiguracao, linkDocumento, listarPropostas, MAX_DOCUMENTO_ARREMATE_BYTES, receberDocumento, salvarConfiguracao } from "../services/leiloes/caixa.js";
import { ajustarComposicao, detalheCondominio, listarArremates, listarCondominios } from "../services/leiloes/condominios.js";
import { criarParceiroLeilao, opcoesLeiloes } from "../services/leiloes/opcoes.js";
import { temPermissao } from "../services/auth/papeis.js";
import { RateioError } from "../services/leiloes/rateio.calc.js";
import { ajustarComposicaoSchema, criarParceiroLeilaoSchema, LeiloesError, registrarArremateSchema } from "../services/leiloes/schemas.js";
import { RebanhoError } from "../services/pecuaria/rebanho/regras.js";
import { conflitoTransacaoPecuaria } from "../services/pecuaria/transacao.js";
import { resolverEscopoEscrita, resolverEscopoLeitura } from "../services/propriedade.js";

const status = (code: string) => (code === "NAO_ENCONTRADO" ? 404 : code === "VALIDACAO" ? 422 : 409);

export function falhaLeiloes(c: Context, erro: unknown) {
  if (erro instanceof SyntaxError) return c.json({ error: "JSON inválido", code: "VALIDACAO" }, 422);
  if (erro instanceof z.ZodError) {
    const issue = erro.issues[0];
    return c.json({ error: issue.message, code: "VALIDACAO", campo: issue.path.join(".") }, 422);
  }
  if (erro instanceof RateioError) return c.json({ error: erro.message, code: "VALIDACAO", campo: erro.campo }, 422);
  if (erro instanceof LeiloesError || erro instanceof FinanceiroError || erro instanceof RebanhoError) {
    return c.json({ error: erro.message, code: erro.code, ...(erro.campo ? { campo: erro.campo } : {}) }, status(erro.code) as 404 | 422 | 409);
  }
  if (conflitoTransacaoPecuaria(erro) || (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002")) {
    return c.json({ error: "Os dados mudaram durante a gravação. Confira e tente de novo.", code: "CONFLITO" }, 409);
  }
  console.error("[leiloes]", erro);
  return c.json({ error: "Erro inesperado ao processar a solicitação" }, 500);
}

const autor = (c: Context) => getUsuario(c)?.id ?? null;
/** Em Leilões a área já é o portão: basta a flag verValores (não exige a área Financeiro). */
const veValores = (c: Context) => { const u = getUsuario(c); return !!u && temPermissao(u, "verValores"); };
const situacaoSchema = z.enum(["ativos", "encerrados", "todos"]).catch("ativos");
const filtroAtivosSchema = z.object({
  tipo: z.enum(["PRENHEZ", "ASPIRACAO", "EMBRIOES"]).catch("PRENHEZ"),
  situacao: z.enum(["pendentes", "concluidos", "todos"]).catch("pendentes"),
});
const escopoCorpoSchema = z.object({ propriedadeId: z.number().int().positive().optional() }).passthrough();
const situacaoPropostaSchema = z.enum(["abertas", "todas"]).catch("abertas");
const descartarSchema = z.object({ propriedadeId: z.number().int().positive().optional(), motivo: z.string().max(500) });
const configuracaoSchema = z.object({ documentosComprador: z.array(z.string().max(30)).max(20) });
const idOpcional = (v: FormDataEntryValue | null) => { const n = typeof v === "string" ? Number(v) : NaN; return Number.isInteger(n) && n > 0 ? n : undefined; };

export const leiloesRouter = new Hono()
  .use("/leiloes/*", exigeArea("leiloes"))
  .get("/leiloes/opcoes", async (c) => {
    try { return c.json(await opcoesLeiloes()); } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/parceiros", exigePermissao("lancar"), async (c) => {
    try {
      const input = criarParceiroLeilaoSchema.parse(await c.req.json());
      return c.json(await criarParceiroLeilao(input, autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/arremates", exigePermissao("lancar"), async (c) => {
    try {
      const input = registrarArremateSchema.parse(await c.req.json());
      const propriedadeId = await resolverEscopoEscrita(c, input.propriedadeId);
      return c.json(await registrarArremate({ ...input, propriedadeId }, autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/arremates", async (c) => {
    try { return c.json(await listarArremates(await resolverEscopoLeitura(c), veValores(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/condominios", async (c) => {
    try {
      return c.json(await listarCondominios(await resolverEscopoLeitura(c), situacaoSchema.parse(c.req.query("situacao")), veValores(c)));
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/condominios/:id", async (c) => {
    try { return c.json(await detalheCondominio(c.req.param("id"), await resolverEscopoLeitura(c), veValores(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  // ---------- ativos de genética ----------
  .get("/leiloes/ativos", async (c) => {
    try {
      const escopo = await resolverEscopoLeitura(c);
      const hoje = hojeFazenda();
      const filtro = filtroAtivosSchema.parse({ tipo: c.req.query("tipo"), situacao: c.req.query("situacao") });
      const [itens, contagem] = await Promise.all([listarAtivos(escopo, filtro, veValores(c), hoje), contagemAtivos(escopo, hoje)]);
      return c.json({ itens, contagem });
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/ativos/:id/nascimento", exigePermissao("lancar"), async (c) => {
    try {
      const corpo = escopoCorpoSchema.parse(await c.req.json());
      const propriedadeId = await resolverEscopoEscrita(c, corpo.propriedadeId);
      return c.json(await registrarNascimentoPrenhez(c.req.param("id"), corpo as never, propriedadeId, autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/ativos/:id/resultado", exigePermissao("lancar"), async (c) => {
    try {
      const corpo = escopoCorpoSchema.parse(await c.req.json());
      return c.json(await registrarResultadoAspiracao(c.req.param("id"), corpo as never, await resolverEscopoEscrita(c, corpo.propriedadeId), autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/ativos/:id/transferencia", exigePermissao("lancar"), async (c) => {
    try {
      const corpo = escopoCorpoSchema.parse(await c.req.json());
      return c.json(await transferirEmbrioes(c.req.param("id"), corpo as never, await resolverEscopoEscrita(c, corpo.propriedadeId), autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/ativos/:id/recebimento", exigePermissao("lancar"), async (c) => {
    try {
      const corpo = escopoCorpoSchema.parse(await c.req.json());
      return c.json(await receberLoteNoSitio(c.req.param("id"), corpo as never, await resolverEscopoEscrita(c, corpo.propriedadeId), autor(c)), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/ativos/:id/perda", exigePermissao("lancar"), async (c) => {
    try {
      const corpo = escopoCorpoSchema.parse(await c.req.json());
      await registrarPerdaAtivo(c.req.param("id"), corpo as never, await resolverEscopoEscrita(c, corpo.propriedadeId), autor(c));
      return c.json({ ok: true });
    } catch (e) { return falhaLeiloes(c, e); }
  })
  // ---------- caixa de arremates ----------
  .post(
    "/leiloes/documentos",
    exigePermissao("lancar"),
    bodyLimit({ maxSize: MAX_DOCUMENTO_ARREMATE_BYTES + 64 * 1024, onError: (c) => c.json({ error: "O arquivo passa de 10 MB", code: "VALIDACAO" }, 413) }),
    async (c) => {
      try {
        let form: FormData;
        try { form = await c.req.formData(); } catch { throw new LeiloesError("VALIDACAO", "Envie o PDF ou a foto do documento"); }
        const arquivo = form.get("arquivo");
        if (!(arquivo instanceof File) || !arquivo.size) throw new LeiloesError("VALIDACAO", "Envie o PDF ou a foto do documento");
        const propriedadeId = await resolverEscopoEscrita(c, idOpcional(form.get("propriedadeId")));
        const r = await receberDocumento({ propriedadeId, usuarioId: autor(c), nome: arquivo.name, buffer: Buffer.from(await arquivo.arrayBuffer()), origem: "UPLOAD" });
        return c.json(r, r.duplicado ? 200 : 201);
      } catch (e) { return falhaLeiloes(c, e); }
    },
  )
  .get("/leiloes/propostas", async (c) => {
    try { return c.json(await listarPropostas(await resolverEscopoLeitura(c), situacaoPropostaSchema.parse(c.req.query("situacao")), veValores(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/propostas/:id", async (c) => {
    try { return c.json(await detalheProposta(c.req.param("id"), await resolverEscopoLeitura(c), veValores(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/propostas/:id/descartar", exigePermissao("lancar"), async (c) => {
    try {
      const { propriedadeId: explicito, motivo } = descartarSchema.parse(await c.req.json());
      await descartarProposta(c.req.param("id"), await resolverEscopoEscrita(c, explicito), motivo, autor(c));
      return c.json({ ok: true });
    } catch (e) { return falhaLeiloes(c, e); }
  })
  // A nota mostra valores: o arquivo segue a mesma regra do Financeiro (verValores).
  .get("/leiloes/documentos/:id/arquivo", exigePermissao("verValores"), async (c) => {
    try { return c.json(await linkDocumento(c.req.param("id"), await resolverEscopoLeitura(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .get("/leiloes/configuracao", async (c) => {
    try { return c.json(await lerConfiguracao()); } catch (e) { return falhaLeiloes(c, e); }
  })
  .put("/leiloes/configuracao", exigePermissao("lancar"), async (c) => {
    try { return c.json(await salvarConfiguracao(configuracaoSchema.parse(await c.req.json()), autor(c))); } catch (e) { return falhaLeiloes(c, e); }
  })
  .post("/leiloes/condominios/:id/composicoes", exigePermissao("lancar"), async (c) => {
    try {
      const { propriedadeId: explicito, ...input } = ajustarComposicaoSchema.parse(await c.req.json());
      // Escrita sempre num sítio concreto: o escopo de leitura pode ser o consolidado (null).
      const propriedadeId = await resolverEscopoEscrita(c, explicito);
      const detalhe = await ajustarComposicao(c.req.param("id"), input, autor(c), propriedadeId);
      return c.json(veValores(c) ? detalhe : await detalheCondominio(c.req.param("id"), propriedadeId, false), 201);
    } catch (e) { return falhaLeiloes(c, e); }
  });
