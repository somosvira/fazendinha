import { zValidator } from "@hono/zod-validator";
import { Hono, type MiddlewareHandler } from "hono";
import { exigePermissao, getUsuario } from "../middleware/permissao.js";
import { configuracaoColunasSchema, listarConfiguracoesColunas, restaurarConfiguracaoColunas, salvarConfiguracaoColunas, tabelaColunasValida } from "../services/colunas/configuracao.js";

const tabelaValida: MiddlewareHandler = async (c, next) => {
  if (!tabelaColunasValida(c.req.param("tabela") ?? "")) return c.json({ error: "Tabela inválida" }, 400);
  return next();
};

/** Colunas visíveis das tabelas da tela, escolhidas para toda a fazenda. */
export const colunasRouter = new Hono()
  .get("/colunas", async c => {
    c.header("Cache-Control", "no-store");
    return c.json(await listarConfiguracoesColunas());
  })
  .put("/colunas/:tabela", exigePermissao("gerenciarAcessos"), tabelaValida, zValidator("json", configuracaoColunasSchema), async c => {
    const usuario = getUsuario(c)!;
    return c.json(await salvarConfiguracaoColunas(c.req.param("tabela"), c.req.valid("json").colunas, { id: usuario.id > 0 ? usuario.id : null, nome: usuario.nome }));
  })
  .delete("/colunas/:tabela", exigePermissao("gerenciarAcessos"), tabelaValida, async c => {
    await restaurarConfiguracaoColunas(c.req.param("tabela"));
    return c.body(null, 204);
  });
