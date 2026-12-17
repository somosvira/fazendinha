import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { exigeArea, exigePermissao, getUsuario } from "../../middleware/permissao.js";
import { temPermissao } from "../../services/auth/papeis.js";
import { resolverEscopoEscrita, resolverEscopoLeitura, PropriedadeError } from "../../services/propriedade.js";
import { RebanhoError } from "../../services/pecuaria/rebanho/regras.js";
import { consultarHistoricoProdutivo } from "../../services/pecuaria/leite/historico.js";
import { consultarHistoricoProdutivoSchema } from "../../services/pecuaria/leite/historico.schemas.js";
import { consultarControlesColetivosSchema } from "../../services/pecuaria/leite/historico.schemas.js";
import { consultarControlesColetivosLeite } from "../../services/pecuaria/leite/controle-historico.js";
import { alterarAfericaoAnimal, consultarAfericoesAnimal, registrarAfericaoAnimal } from "../../services/pecuaria/leite/afericoes.js";
import { AfericaoLeiteError } from "../../services/pecuaria/leite/afericoes.calc.js";
import { anularAfericaoSchema, consultarAfericoesSchema, corrigirAfericaoSchema, registrarAfericaoSchema } from "../../services/pecuaria/leite/afericoes.schemas.js";
import { conflitoTransacaoPecuaria } from "../../services/pecuaria/transacao.js";

function falhaAfericao(c: Context, erro: unknown) {
  if (erro instanceof AfericaoLeiteError) return c.json({ error: erro.message, code: erro.code }, 409);
  if (erro instanceof RebanhoError)
    return c.json({ error: erro.message, code: erro.code, campo: erro.campo },
      erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "VALIDACAO" ? 422 : 409);
  if (erro instanceof PropriedadeError)
    return c.json({ error: erro.message, code: erro.code }, erro.code === "NAO_ENCONTRADO" ? 404 : 422);
  if (erro instanceof z.ZodError) return c.json({ error: erro.issues[0].message, code: "VALIDACAO" }, 422);
  if (conflitoTransacaoPecuaria(erro))
    return c.json({ error: "Os registros mudaram. Atualize e tente novamente.", code: "CONFLITO" }, 409);
  console.error("[pecuaria/leite/afericoes]", erro);
  return c.json({ error: "Não foi possível processar a aferição de leite" }, 500);
}

const idAnimal = z.object({ id: z.string().uuid() });
const idsAfericao = idAnimal.extend({ afericaoId: z.string().uuid() });
const erroValidacao = (resultado: { success: boolean; error?: z.ZodError }, c: Context) =>
  resultado.error && c.json({ error: resultado.error.issues[0].message, code: "VALIDACAO" }, 422);
const autor = (c: Context) => {
  const id = getUsuario(c)?.id;
  return id && id > 0 ? id : null;
};

export const leiteHistoricoRouter = new Hono().use("*", exigeArea("pecuaria"))
  .get("/animais/:id/afericoes", zValidator("param", idAnimal, erroValidacao),
    zValidator("query", consultarAfericoesSchema, erroValidacao), async c => {
      try {
        const propriedadeId = await resolverEscopoLeitura(c);
        const usuario = getUsuario(c);
        return c.json(await consultarAfericoesAnimal({ animalId: c.req.valid("param").id, propriedadeId },
          c.req.valid("query"), Boolean(usuario && temPermissao(usuario, "lancar"))));
      } catch (erro) { return falhaAfericao(c, erro); }
    })
  .post("/animais/:id/afericoes", exigePermissao("lancar"), zValidator("param", idAnimal, erroValidacao),
    zValidator("json", registrarAfericaoSchema, erroValidacao), async c => {
      try {
        const propriedadeId = await resolverEscopoEscrita(c);
        return c.json(await registrarAfericaoAnimal({ animalId: c.req.valid("param").id, propriedadeId, usuarioId: autor(c) },
          c.req.valid("json")), 201);
      } catch (erro) { return falhaAfericao(c, erro); }
    })
  .patch("/animais/:id/afericoes/:afericaoId", exigePermissao("lancar"), zValidator("param", idsAfericao, erroValidacao),
    zValidator("json", corrigirAfericaoSchema, erroValidacao), async c => {
      try {
        const propriedadeId = await resolverEscopoEscrita(c);
        const { id: animalId, afericaoId } = c.req.valid("param");
        return c.json(await alterarAfericaoAnimal({ animalId, propriedadeId, usuarioId: autor(c) },
          afericaoId, c.req.valid("json"), "CORRECAO"));
      } catch (erro) { return falhaAfericao(c, erro); }
    })
  .delete("/animais/:id/afericoes/:afericaoId", exigePermissao("lancar"), zValidator("param", idsAfericao, erroValidacao),
    zValidator("json", anularAfericaoSchema, erroValidacao), async c => {
      try {
        const propriedadeId = await resolverEscopoEscrita(c);
        const { id: animalId, afericaoId } = c.req.valid("param");
        return c.json(await alterarAfericaoAnimal({ animalId, propriedadeId, usuarioId: autor(c) },
          afericaoId, c.req.valid("json"), "ANULACAO"));
      } catch (erro) { return falhaAfericao(c, erro); }
    })
  .get("/controles-historicos/coletivos", zValidator("query", consultarControlesColetivosSchema, (r,c)=>!r.success?c.json({error:r.error.issues[0].message,code:"VALIDACAO"},422):undefined), async c=>{
    try {
      const propriedadeId=await resolverEscopoLeitura(c);
      // Consolidado (null): agregados de todos os sítios ativos.
      return c.json(await consultarControlesColetivosLeite(propriedadeId,c.req.valid("query")));
    } catch(erro) {
      if(erro instanceof RebanhoError || erro instanceof PropriedadeError) return c.json({error:erro.message,code:erro.code},erro.code==="NAO_ENCONTRADO"?404:erro.code==="VALIDACAO"?422:409);
      if(erro instanceof z.ZodError) return c.json({error:erro.issues[0].message,code:"VALIDACAO"},422);
      console.error("[pecuaria/leite/documentos]",erro);return c.json({error:"Não foi possível consultar os agregados históricos"},500);
    }
  })
  .get("/animais/:id", zValidator("param", z.object({ id: z.string().uuid() })), zValidator("query", consultarHistoricoProdutivoSchema, (r, c) => !r.success ? c.json({ error: r.error.issues[0].message, code: "VALIDACAO" }, 422) : undefined), async c => {
    try {
      const propriedadeId = await resolverEscopoLeitura(c);
      if (propriedadeId === null) throw new RebanhoError("VALIDACAO", "Selecione um sítio para consultar o histórico produtivo");
      return c.json(await consultarHistoricoProdutivo(propriedadeId, c.req.valid("param").id, c.req.valid("query")));
    } catch (erro) {
      if (erro instanceof RebanhoError || erro instanceof PropriedadeError) return c.json({ error: erro.message, code: erro.code }, erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "VALIDACAO" ? 422 : 409);
      if (erro instanceof z.ZodError) return c.json({ error: erro.issues[0].message, code: "VALIDACAO" }, 422);
      console.error("[pecuaria/leite/historico]", erro); return c.json({ error: "Não foi possível consultar o histórico produtivo" }, 500);
    }
  });
