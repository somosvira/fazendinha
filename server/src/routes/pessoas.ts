import { zValidator } from "@hono/zod-validator";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { conflitoTransacaoValidada } from "../lib/transacao-validada.js";
import { exigeAba, exigeArea, exigePermissao, getUsuario } from "../middleware/permissao.js";
import { temPermissao } from "../services/auth/papeis.js";
import { recorrenciaVinculoSchema, salvarRecorrenciaVinculo } from "../services/financeiro/folha-recorrencia-config.js";
import {
  adicionarRemuneracao, adicionarVinculo, buscarPessoa, cadastrarPessoa, editarVinculo, listarParceirosPessoa,
  listarPessoas, PessoasError,
} from "../services/pessoas/cadastro.js";
import { confirmarImportacao, preverImportacao } from "../services/pessoas/importacao.js";
import {
  buscaPessoa, confirmarImportacaoSchema, consultaPessoas, criarPessoaSchema, criarVinculoSchema,
  editarVinculoSchema, idPessoa, LIMITE_BYTES_PLANILHA, remuneracaoSchema,
} from "../services/pessoas/schemas.js";
import { PropriedadeError, resolverEscopoEscrita, resolverEscopoLeitura } from "../services/propriedade.js";

const exigeContaPessoal: MiddlewareHandler = async (c, next) => {
  const usuario = getUsuario(c);
  if (!usuario || usuario.id <= 0 || usuario.status !== "ATIVO") {
    return c.json({ error: "Entre com sua conta para acessar Pessoas." }, 401);
  }
  return next();
};
const exigeEscrita = exigePermissao("lancar");
const exigeValores = exigePermissao("verValores");
const exigeSalarios = exigePermissao("verSalarios");
const paramPessoa = z.object({ id: idPessoa });
const paramVinculo = paramPessoa.extend({ vinculoId: idPessoa });

function permiteSalarios(c: Context) {
  const usuario = getUsuario(c);
  return !!usuario && temPermissao(usuario, "verValores") && temPermissao(usuario, "verSalarios");
}

function permiteRecorrencia(c: Context) {
  const usuario = getUsuario(c);
  return !!usuario && (usuario.dono || usuario.abas.includes("gastos")) && permiteSalarios(c);
}

async function contextoEscrita(c: Context) {
  return { propriedadeId: await resolverEscopoEscrita(c, null, "ATIVO"), autorId: getUsuario(c)!.id };
}

function respostaErro(c: Context, erro: unknown) {
  if (erro instanceof PessoasError) {
    const status = erro.code === "CONFLITO" ? 409 : erro.code === "NAO_ENCONTRADO" ? 404 : 422;
    return c.json({ error: erro.message, code: erro.code, ...(erro.campo ? { campo: erro.campo } : {}) }, status);
  }
  if (erro instanceof PropriedadeError) return c.json({ error: erro.message, code: erro.code }, 422);
  if (conflitoTransacaoValidada(erro)) {
    return c.json({ error: "Os dados mudaram. Confira o cadastro e confirme novamente.", code: "CONFLITO" }, 409);
  }
  throw erro;
}

function validarCampos(resultado: { success: boolean; error?: z.ZodError }, c: Context) {
  if (resultado.success) return;
  const primeiro = resultado.error?.issues[0];
  return c.json({ error: primeiro?.message ?? "Confira os dados informados", code: "VALIDACAO", campo: primeiro?.path.join(".") }, 422);
}

export const pessoasRouter = new Hono()
  .use("/pessoas/*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    await next();
  })
  .use("/pessoas/*", exigeContaPessoal, exigeArea("financeiro"), exigeAba("pessoas"))
  .onError((erro, c) => respostaErro(c, erro))
  .get("/pessoas", zValidator("query", consultaPessoas, validarCampos), async c => {
    const podeVerSalarios = permiteSalarios(c);
    const podeVerRecorrencia = permiteRecorrencia(c);
    const consulta = c.req.valid("query");
    if (consulta.participacao && !podeVerRecorrencia) return c.json({ error: "Sem permissão para consultar participação na folha" }, 403);
    const pessoas = await listarPessoas(consulta, await resolverEscopoLeitura(c), podeVerSalarios, podeVerRecorrencia);
    return c.json({ ...pessoas, podeVerSalarios, podeLancar: temPermissao(getUsuario(c)!, "lancar") });
  })
  .get("/pessoas/parceiros", exigeEscrita, zValidator("query", z.object({ q: buscaPessoa }), validarCampos),
    async c => c.json(await listarParceirosPessoa(c.req.valid("query").q)))
  .get("/pessoas/:id", zValidator("param", paramPessoa, validarCampos), async c =>
    c.json(await buscarPessoa(c.req.valid("param").id, await resolverEscopoLeitura(c), permiteSalarios(c), permiteRecorrencia(c), temPermissao(getUsuario(c)!, "lancar"))))
  .post("/pessoas", exigeEscrita, zValidator("json", criarPessoaSchema, validarCampos), async c => {
    const entrada = c.req.valid("json");
    const podeVerSalarios = permiteSalarios(c);
    if (entrada.valor && !podeVerSalarios) return c.json({ error: "Sem permissão para registrar remuneração" }, 403);
    return c.json(await cadastrarPessoa(await contextoEscrita(c), entrada, podeVerSalarios, permiteRecorrencia(c)), 201);
  })
  .post("/pessoas/:id/vinculos", exigeEscrita, zValidator("param", paramPessoa, validarCampos), zValidator("json", criarVinculoSchema, validarCampos), async c => {
    const entrada = c.req.valid("json");
    const podeVerSalarios = permiteSalarios(c);
    if (entrada.valor && !podeVerSalarios) return c.json({ error: "Sem permissão para registrar remuneração" }, 403);
    return c.json(await adicionarVinculo(await contextoEscrita(c), c.req.valid("param").id, entrada, podeVerSalarios, permiteRecorrencia(c)), 201);
  })
  .patch("/pessoas/:id/vinculos/:vinculoId", exigeEscrita, zValidator("param", paramVinculo, validarCampos), zValidator("json", editarVinculoSchema, validarCampos), async c => {
    const { id, vinculoId } = c.req.valid("param");
    return c.json(await editarVinculo(await contextoEscrita(c), id, vinculoId, c.req.valid("json"), permiteSalarios(c), permiteRecorrencia(c)));
  })
  .post("/pessoas/:id/vinculos/:vinculoId/remuneracoes", exigeEscrita, exigeValores, exigeSalarios,
    zValidator("param", paramVinculo, validarCampos), zValidator("json", remuneracaoSchema, validarCampos), async c => {
      const { id, vinculoId } = c.req.valid("param");
      return c.json(await adicionarRemuneracao(await contextoEscrita(c), id, vinculoId, c.req.valid("json"), permiteRecorrencia(c)), 201);
    })
  .post("/pessoas/:id/vinculos/:vinculoId/recorrencia-folha", exigeAba("gastos"), exigeEscrita, exigeValores, exigeSalarios,
    zValidator("param", paramVinculo, validarCampos), zValidator("json", recorrenciaVinculoSchema, validarCampos),
    async c => {
      const { id, vinculoId } = c.req.valid("param");
      return c.json(await salvarRecorrenciaVinculo(await contextoEscrita(c), id, vinculoId, c.req.valid("json")), 201);
    })
  .post("/pessoas/importacao/previa", exigeEscrita, exigeValores, exigeSalarios,
    bodyLimit({ maxSize: LIMITE_BYTES_PLANILHA + 16 * 1024, onError: c => c.json({ error: "Envie uma planilha de até 2 MB" }, 413) }),
    async c => {
      const contexto = await contextoEscrita(c);
      let dados: FormData;
      try {
        dados = await c.req.formData();
      } catch {
        return c.json({ error: "Envie um arquivo XLSX no campo arquivo" }, 422);
      }
      const arquivos = dados.getAll("arquivo");
      const arquivo = arquivos[0];
      if (arquivos.length !== 1 || typeof arquivo === "string" || !arquivo.name.toLowerCase().endsWith(".xlsx")) {
        return c.json({ error: "Selecione um arquivo XLSX" }, 422);
      }
      if (arquivo.size > LIMITE_BYTES_PLANILHA) return c.json({ error: "Envie uma planilha de até 2 MB" }, 413);
      return c.json(await preverImportacao(contexto, new Uint8Array(await arquivo.arrayBuffer())));
    })
  .post("/pessoas/importacao/confirmacao", exigeEscrita, exigeValores, exigeSalarios,
    bodyLimit({ maxSize: 256 * 1024, onError: c => c.json({ error: "O conteúdo da confirmação é grande demais" }, 413) }),
    zValidator("json", confirmarImportacaoSchema, validarCampos), async c =>
      c.json(await confirmarImportacao(await contextoEscrita(c), c.req.valid("json")), 201));
