import { Hono, type Context } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { exigeAba, exigePermissao, getUsuario } from "../middleware/permissao.js";
import { escopoHistoricoRelatorios, exigirSitioDocumentoFinanceiro, PropriedadeError, sitioLeituraRascunho } from "../services/propriedade.js";
import * as relatorios from "../services/financeiro/relatorios.js";
import { configuracaoRelatorioFinanceiroSchema, rascunhoRelatorioFinanceiroSchema } from "../services/financeiro/relatorios.schemas.js";
import { podeVerSalarios } from "../services/financeiro/visibilidade.js";
import { FinanceiroError } from "../services/financeiro/regras.js";

function falha(c: Context, erro: unknown) {
  if (erro instanceof PropriedadeError && erro.code === "ESCOPO_INVALIDO") {
    return c.json({ error: erro.message, code: erro.code }, 422);
  }
  if (erro instanceof FinanceiroError) {
    const status = erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "VALIDACAO" ? 422 : 409;
    return c.json({ error: erro.message, code: erro.code, ...(erro.campo ? { campo: erro.campo } : {}) }, status);
  }
  console.error("[relatorios-financeiros]", erro);
  return c.json({ error: "Erro inesperado ao processar o relatório. Tente novamente." }, 500);
}

function validar<T extends z.ZodTypeAny>(alvo: "json", schema: T) {
  return zValidator(alvo, schema, (resultado, c) => {
    if (!resultado.success) {
      const erro = resultado.error.issues[0];
      return c.json({ error: erro.message, code: "VALIDACAO", campo: String(erro.path[0] ?? "") }, 422);
    }
  });
}

// O autor vem sempre da sessão; o cliente não informa nem falsifica. O dono
// sintético da ponte de acesso (id 0) assina pelo nome, sem vínculo de usuário.
function autor(c: Context) {
  const usuario = getUsuario(c);
  return { id: usuario?.id && usuario.id > 0 ? usuario.id : null, nome: usuario?.nome ?? "Proprietário" };
}

function exigirUsuarioId(c: Context) {
  const { id } = autor(c);
  if (!id) throw new FinanceiroError("VALIDACAO", "É necessário estar autenticado para salvar um rascunho");
  return id;
}

const gerarRelatorioSchema = z.object({ configuracao: configuracaoRelatorioFinanceiroSchema, versaoRascunho: z.number().int().positive().optional() });

/** Ver o histórico exige a aba de relatórios; montar, gerar e baixar PDF
 * exigem também a permissão de exportar. */
const aba = exigeAba("relatorio");
const exportar = exigePermissao("exportar");

async function escopoDoRelatorio(c: Context) {
  const escopo = await escopoHistoricoRelatorios(c);
  if (escopo === "SEM_CADASTRO") throw new FinanceiroError("NAO_ENCONTRADO", "Relatório não encontrado");
  return escopo;
}

export const relatoriosFinanceirosRouter = new Hono()
  .use("/financeiro/relatorios", exigePermissao("verValores"))
  .use("/financeiro/relatorios/*", exigePermissao("verValores"))
  .get("/financeiro/relatorios", aba, async (c) => {
    try {
      const escopo = await escopoHistoricoRelatorios(c);
      return c.json(escopo === "SEM_CADASTRO" ? [] : await relatorios.listarRelatorios(escopo, podeVerSalarios(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/relatorios/rascunho", aba, exportar, async (c) => {
    try {
      // O dono sintético da ponte de acesso não guarda rascunho, mas vê a central.
      const { id } = autor(c);
      if (!id) return c.json(null);
      const sitio = await sitioLeituraRascunho(c);
      return c.json(sitio == null ? null : await relatorios.obterRascunho(sitio, id));
    } catch (e) { return falha(c, e); }
  })
  .put("/financeiro/relatorios/rascunho", aba, exportar, validar("json", z.object({ configuracao: rascunhoRelatorioFinanceiroSchema, versao: z.number().int().positive().optional() })), async (c) => {
    try {
      const { configuracao, versao } = c.req.valid("json");
      return c.json(await relatorios.salvarRascunho(await exigirSitioDocumentoFinanceiro(c), exigirUsuarioId(c), configuracao, versao));
    } catch (e) { return falha(c, e); }
  })
  .delete("/financeiro/relatorios/rascunho", aba, exportar, async (c) => {
    try { await relatorios.descartarRascunho(await exigirSitioDocumentoFinanceiro(c), exigirUsuarioId(c)); return c.body(null, 204); } catch (e) { return falha(c, e); }
  })
  .post("/financeiro/relatorios", aba, exportar, validar("json", gerarRelatorioSchema), async (c) => {
    try {
      const { configuracao, versaoRascunho } = c.req.valid("json");
      return c.json(await relatorios.gerarRelatorio(await exigirSitioDocumentoFinanceiro(c), autor(c), configuracao, versaoRascunho, undefined, podeVerSalarios(c)), 201);
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/relatorios/:id", aba, async (c) => {
    try { return c.json(await relatorios.obterRelatorio(c.req.param("id"), await escopoDoRelatorio(c), podeVerSalarios(c))); } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/relatorios/:id/download", aba, exportar, async (c) => {
    try {
      const arquivo = await relatorios.baixarRelatorio(c.req.param("id"), await escopoDoRelatorio(c), podeVerSalarios(c));
      c.header("Content-Type", "application/pdf");
      c.header("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}`);
      return c.body(new Uint8Array(arquivo.buffer));
    } catch (e) { return falha(c, e); }
  });
