import { Hono, type Context } from "hono";
import { z } from "zod";
import { bodyLimit } from "hono/body-limit";
import { getUsuario } from "../middleware/permissao.js";
import { resolverEscopoLeitura, PropriedadeError } from "../services/propriedade.js";
import {
  abrirEscopo,
  biblioteca,
  modelosSalvos,
  historico,
  consultar,
  salvar,
  emitir,
  lerEmissao,
  excluir,
} from "../services/relatorios/central.js";
import { definicaoSchema } from "../services/relatorios/consulta.js";
import { ErroRelatorio } from "../services/relatorios/tipos.js";

const versao = z.number().int().positive().max(2147483647);
const gravacao = z.object({ definicao: definicaoSchema, compartilhado: z.boolean().default(false) });
const previa = z
  .object({
    definicao: definicaoSchema,
    paginas: z.array(z.number().int().positive().max(100000)).default([]),
    porPagina: z.number().int().min(1).max(100).default(25),
  })
  .strict();
const emissao = z.object({ definicao: definicaoSchema, solicitacao: z.string().uuid() }).strict();
async function escopo(c: Context) {
  const u = getUsuario(c);
  if (!u || u.id <= 0 || u.status !== "ATIVO")
    throw new ErroRelatorio("Entre com sua conta para acessar os relatórios.", 403);
  const atual = await abrirEscopo(u, await resolverEscopoLeitura(c));
  // A autorização vem da sessão. Estes cabeçalhos apenas detectam uma tela
  // obsoleta antes de atribuir tabelas posicionais a sítios diferentes.
  const usuario = c.req.header("X-Relatorio-Usuario");
  const sitios = c.req.header("X-Relatorio-Sitios");
  if (
    (usuario !== undefined && usuario !== String(u.id)) ||
    (sitios !== undefined && sitios !== atual.selecionados.map((s) => s.id).join(","))
  )
    throw new ErroRelatorio("A conta ou a lista de sítios mudou. Reabra a central antes de continuar.", 409);
  return atual;
}
const id = (c: Context) => z.string().uuid().parse(c.req.param("id"));
const corpo = async (c: Context) =>
  c.req.json().catch(() => {
    throw new ErroRelatorio("Envie uma configuração válida.", 400);
  });
export const relatoriosRouter = new Hono()
  .use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    await next();
  })
  .use("*", bodyLimit({ maxSize: 512 * 1024 }))
  .onError((erro, c) => {
    if (erro instanceof z.ZodError)
      return c.json({ error: "Configuração inválida. Confira os campos e o período." }, 422);
    if (erro instanceof ErroRelatorio) return c.json({ error: erro.message }, erro.status);
    if (erro instanceof PropriedadeError) return c.json({ error: erro.message }, 422);
    console.error("[relatorios]", erro.name);
    return c.json({ error: "Não foi possível consultar os relatórios. Tente novamente." }, 500);
  })
  .get("/catalogo", async (c) =>
    c.json(await biblioteca(await escopo(c), z.string().uuid().optional().parse(c.req.query("incluir")))),
  )
  .get("/modelos", async (c) =>
    c.json(await modelosSalvos(await escopo(c), z.string().uuid().optional().parse(c.req.query("cursor")))),
  )
  .get("/emissoes", async (c) =>
    c.json(await historico(await escopo(c), z.string().uuid().optional().parse(c.req.query("cursor")))),
  )
  .post("/consulta", async (c) => {
    const q = previa.parse(await corpo(c));
    return c.json({ tabelas: await consultar(await escopo(c), q.definicao, q.paginas, q.porPagina) });
  })
  .post("/modelos", async (c) => {
    const q = gravacao
      .extend({ solicitacao: z.string().uuid().optional() })
      .strict()
      .parse(await corpo(c));
    return c.json(
      await salvar(await escopo(c), q.definicao, q.compartilhado, undefined, undefined, q.solicitacao),
      201,
    );
  })
  .put("/modelos/:id", async (c) => {
    const q = gravacao
      .extend({ versao })
      .strict()
      .parse(await corpo(c));
    return c.json(await salvar(await escopo(c), q.definicao, q.compartilhado, id(c), q.versao));
  })
  .delete("/modelos/:id", async (c) =>
    c.json(await excluir(await escopo(c), id(c), z.coerce.number().pipe(versao).parse(c.req.query("versao")))),
  )
  .post("/emissoes", async (c) => {
    const q = emissao.parse(await corpo(c));
    return c.json(await emitir(await escopo(c), q.definicao, q.solicitacao), 201);
  })
  .get("/emissoes/:id", async (c) => c.json(await lerEmissao(await escopo(c), id(c))));
