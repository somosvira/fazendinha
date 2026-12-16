import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { conflitoTransacaoValidada } from "../lib/transacao-validada.js";
import { exigeAba, exigeArea, exigePermissao, getUsuario } from "../middleware/permissao.js";
import {
  configuracaoRecorrenciaSchema, consultarConfiguracaoRecorrencia, salvarConfiguracaoRecorrencia,
} from "../services/financeiro/folha-recorrencia-config.js";
import { PessoasError } from "../services/pessoas/entrada.js";
import { PropriedadeError, resolverEscopoEscrita, resolverEscopoLeitura } from "../services/propriedade.js";

const caminho = "/financeiro/folha/recorrencia";
export const folhaRecorrenciaRouter = new Hono()
  .use(caminho, async (c, next) => {
    const usuario = getUsuario(c);
    if (!usuario || usuario.id <= 0 || usuario.status !== "ATIVO") return c.json({ error: "Entre com sua conta para acessar a folha." }, 401);
    c.header("Cache-Control", "private, no-store");
    return next();
  }, exigeArea("financeiro"), exigeAba("gastos"), exigePermissao("verValores"), exigePermissao("verSalarios"))
  .onError((erro, c) => {
    if (erro instanceof PropriedadeError) return c.json({ error: erro.message, code: erro.code }, 422);
    if (erro instanceof PessoasError) return c.json({ error: erro.message, code: erro.code }, erro.code === "CONFLITO" ? 409 : 422);
    if (conflitoTransacaoValidada(erro)) {
      return c.json({ error: "A configuração mudou. Confira os dados atuais e tente novamente.", code: "CONFLITO" }, 409);
    }
    throw erro;
  })
  .get(caminho, async c => {
    const propriedadeId = await resolverEscopoLeitura(c);
    if (propriedadeId == null) return c.json({ error: "Selecione um sítio para consultar a configuração.", code: "ESCOPO_INVALIDO" }, 422);
    return c.json(await consultarConfiguracaoRecorrencia(propriedadeId));
  })
  .patch(caminho, exigePermissao("lancar"), zValidator("json", configuracaoRecorrenciaSchema, (resultado, c) => {
    if (!resultado.success) return c.json({ error: "Informe um dia de vencimento entre 1 e 31 e uma antecedência de até 30 dias.", code: "VALIDACAO" }, 422);
  }), async c => {
    const propriedadeId = await resolverEscopoEscrita(c, null, "ATIVO");
    return c.json(await salvarConfiguracaoRecorrencia({ propriedadeId, autorId: getUsuario(c)!.id }, c.req.valid("json")));
  });
