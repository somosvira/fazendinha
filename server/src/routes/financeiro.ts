import { SaldoNegativoError } from "../services/financeiro/saldo-negativo.js";
import { detalheErroProduto } from "../services/estoque/produtos-catalogo.js";
import { conflitoTransacaoValidada } from "../lib/transacao-validada.js";
import { ValorizacaoError } from "../services/estoque/valorizacao.calc.js";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { escopoInformado, exigirSitioDocumentoFinanceiro, sitioLeituraRascunho, propriedadeAtivaPadraoId, resolverEscopoLeitura, resolverEscopoEscrita, resolverEscopoSidebar } from "../services/propriedade.js";
import * as contas from "../services/financeiro/contas.js";
import { ConfirmacaoContaDesatualizadaError, ContasSemelhantesError } from "../services/financeiro/contas-semelhantes.js";
import * as parceiros from "../services/financeiro/parceiros.js";
import { sugerirCep, sugerirCepLocal } from "../services/financeiro/cep.js";
import * as operacoes from "../services/financeiro/operacoes.js";
import * as documentos from "../services/financeiro/documentos.js";
import * as rascunhos from "../services/financeiro/rascunhos.js";
import { analisarCategorias, analiseCategoriasSchema } from "../services/financeiro/analise-categorias.js";
import { consultarPaginaBalanco, listarLancamentosBalanco, listarRealizadosDoPeriodo, obterDetalheLancamentoBalanco } from "../services/financeiro/lancamentos-realizados.js";
import { obterDashboard, obterResumoDashboard } from "../services/financeiro/dashboard.js";
import { grupoCategoriaSchema, patchGrupoCategoriaSchema, categoriaCadastroSchema, centroCustoSchema, configuracaoGastosSchema, contaSchema, estornoSchema, liquidacaoSchema, operacaoSchema, parceiroSchema, patchCategoriaCadastroSchema, patchCentroCustoSchema, patchContaSchema, patchParceiroSchema, rascunhoOperacaoSchema, simulacaoParcelasSchema, tipoDocumentoFinanceiroSchema, transacaoAvulsaSchema, transferenciaSchema } from "../services/financeiro/schemas.js";
import { alterarConfiguracaoGastos, coberturaComHistorico, listarModosFinanceiros, obterConfiguracaoGastos } from "../services/financeiro/configuracao-gastos.js";
import { patchProdutoSchema, produtoSchema } from "../services/estoque/produtos.schemas.js";
import { FinanceiroError } from "../services/financeiro/regras.js";
import { EstoqueError } from "../services/estoque/estoque.js";
import { getStorage } from "../lib/storage.js";
import * as cadastros from "../services/financeiro/cadastros-gerenciais.js";
import * as produtos from "../services/estoque/produtos.js";
import { exigeAba, exigePermissao, getUsuario } from "../middleware/permissao.js";
import { listarOrigemFinanceira } from "../services/pecuaria/sanidade/origem-financeira.js";
import { pecuariaSomenteLeitura, temArea, temPermissao } from "../services/auth/papeis.js";
import { apresentarValores, podeVerSalarios, podeVerValores, valoresConta, valoresOperacao, valoresTransacao } from "../services/financeiro/visibilidade.js";
import { apresentarGeneticaProduto, exigirPecuariaParaVinculo } from "./produto-genetica.js";

export const filtroPeriodoSchema = z.object({ inicio: z.string().date().optional(), fim: z.string().date().optional() }).refine(p => (!p.inicio && !p.fim) || (!!p.inicio && !!p.fim && p.inicio <= p.fim), { message: "Informe um intervalo válido, com início igual ou anterior ao fim." });
const filtroAvulsosSchema = filtroPeriodoSchema.and(z.object({
  pagina: z.coerce.number().int().min(1).max(100000000).default(1), busca: z.string().trim().max(240).optional(),
  transacao: z.string().uuid().optional(),
}));
const validarAvulsos = zValidator("query", filtroAvulsosSchema, (resultado, c) => { if (!resultado.success) return c.json({ error: resultado.error.issues[0].message }, 422); });
const validarConfiguracao = zValidator("query", z.object({
  produtos: z.enum(["nenhum", "cadastro"]).optional(), visao: z.literal("geral").optional(),
}).refine(filtro => !filtro.visao || filtro.produtos !== "cadastro"),
  (resultado, c) => { if (!resultado.success) return c.json({ error: "Selecione um recorte válido da configuração financeira" }, 422); });
const validarDashboard = zValidator("query", filtroPeriodoSchema.and(z.object({ base: z.enum(["0", "1"]).optional() })),
  (resultado, c) => { if (!resultado.success) return c.json({ error: resultado.error.issues[0].message }, 422); });
const validarPeriodo = zValidator("query", filtroPeriodoSchema, (resultado, c) => { if (!resultado.success) return c.json({ error: resultado.error.issues[0].message }, 422); });
const filtroRealizadosSchema = filtroPeriodoSchema.and(z.object({
  visao: z.literal("balanco").optional(),
  pagina: z.coerce.number().int().min(1).max(100000000).optional(),
  busca: z.string().trim().max(240).optional(),
  banco: z.union([z.literal("sem-banco"), z.string().startsWith("banco:").min(7).max(126)]).optional(),
  tipo: z.enum(["PAGAMENTO", "RECEBIMENTO", "REVERSAO"]).optional(),
  ordem: z.enum(["data", "valor", "operacao"]).optional(),
  direcao: z.enum(["asc", "desc"]).optional(),
  linha: z.string().uuid().optional(),
}));
const validarRealizados = zValidator("query", filtroRealizadosSchema, (resultado, c) => {
  if (!resultado.success) return c.json({ error: resultado.error.issues[0].message }, 422);
});
const exigeAbaBalanco = exigeAba("caixinha");
const verificarAbaSeBalanco: MiddlewareHandler = (c, next) => c.req.query("visao") === "balanco" ? exigeAbaBalanco(c, next) : next();

/** Compra e devolução de animais também escrevem no Rebanho: exigem a área da Pecuária. */
function exigirPecuariaParaAnimais(c: Context, comAnimais: boolean) {
  const usuario = getUsuario(c);
  if (comAnimais && usuario && (!temArea(usuario, "pecuaria") || pecuariaSomenteLeitura(usuario))) return c.json({ error: "Compra e devolução de animais exigem acesso à Pecuária" }, 403);
  return null;
}

function apresentarOperacao<T extends {
  tipo?: string;
  valorTotal: unknown;
  movimentosEstoque: { origem: string; custoUnitario: unknown; valorTotal: unknown }[];
  perdas?: { custoUnitario: unknown; valorTotal: unknown }[];
  transferencias?: { custoUnitario: unknown; valorTotal: unknown }[];
  procedimentosServico?: { valor: unknown }[];
}>(c: Context, dados: T) {
  return apresentarValores(c, dados, valoresOperacao);
}

/** Situação, sexo, raça e finalidade do animal são dados do Rebanho: o detalhe só os entrega a quem tem a área Pecuária. */
function ocultarSituacaoSemPecuaria<T extends { itens?: Array<{ animal?: object | null }> }>(c: Context, dados: T): T {
  const usuario = getUsuario(c);
  if (!usuario || temArea(usuario, "pecuaria") || !Array.isArray(dados.itens)) return dados;
  return {
    ...dados,
    itens: dados.itens.map((item) => {
      if (!item.animal) return item;
      const { situacao: _situacao, sexo: _sexo, rotuloComposicao: _rotulo, aptidao: _aptidao, ...animal } = item.animal as { situacao?: unknown; sexo?: unknown; rotuloComposicao?: unknown; aptidao?: unknown };
      return { ...item, animal };
    }),
  };
}

const uploadIntentSchema = z.object({
  tipo: tipoDocumentoFinanceiroSchema,
  nome: z.string().max(180),
  numero: z.string().max(80).nullable().optional(),
  mimeType: z.string().max(120),
  tamanhoBytes: z.number().int().positive(),
  sha256: z.string().length(64),
});
const uploadConfirmacaoSchema = z.object({ uploadToken: z.string().min(20) });

function usuarioId(c: Context): number | null {
  const usuario = c.get("usuario") as { id?: number } | undefined;
  return usuario?.id && usuario.id > 0 ? usuario.id : null;
}

function exigirUsuarioId(c: Context): number {
  const id = usuarioId(c);
  if (!id) throw new FinanceiroError("VALIDACAO", "É necessário estar autenticado para salvar um rascunho");
  return id;
}

function falha(c: Context, erro: unknown) {
  if (erro instanceof Error && "code" in erro && erro.code === "ESCOPO_INVALIDO") return c.json({ error: erro.message, code: erro.code }, 422);
  if (erro instanceof SaldoNegativoError) return c.json({ error: erro.message, code: erro.code, campo: erro.campo, saldoNegativo: erro.saldoNegativo }, 409);
  if (erro instanceof ContasSemelhantesError) {
    const usuario = getUsuario(c);
    if (!usuario || !podeVerValores(c) || !temPermissao(usuario, "lancar")) return c.json({ error: "sem permissão" }, 403);
    return c.json({ error: erro.message, code: erro.code, contasSemelhantes: erro.contasSemelhantes }, 409);
  }
  if (erro instanceof ConfirmacaoContaDesatualizadaError) return c.json({ error: erro.message, code: erro.code }, 409);
  if (conflitoTransacaoValidada(erro)) return c.json({ error: "Os dados mudaram. Recarregue e confirme novamente.", code: "CONFLITO" }, 409);
  if (erro instanceof ValorizacaoError) return c.json({ error: erro.message, code: erro.code }, erro.code === "VALIDACAO" ? 422 : 409);
  if (erro instanceof EstoqueError) {
    const status = erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "VALIDACAO" ? 422 : 409;
    return c.json({ error: erro.message, code: erro.code }, status);
  }
  if (erro instanceof FinanceiroError) {
    const status = erro.code === "NAO_ENCONTRADO" ? 404 : erro.code === "VALIDACAO" ? 422 : 409;
    return c.json({ error: erro.message, code: erro.code, ...(erro.campo ? { campo: erro.campo } : {}), ...detalheErroProduto(erro) }, status);
  }
  console.error("[financeiro]", erro);
  return c.json({ error: "Erro inesperado ao processar a solicitação" }, 500);
}

function validarCadastro<T extends z.ZodTypeAny>(schema: T) {
  return zValidator("json", schema, (resultado, c) => {
    if (!resultado.success) {
      const erro = resultado.error.issues[0];
      return c.json({ error: erro.message, code: "VALIDACAO", campo: erro.path.join(".") }, 422);
    }
  });
}

function resolverDestinoOperacao(c: Context, propriedadeId?: number) {
  return resolverEscopoEscrita(c, propriedadeId, "ATIVO");
}

export const financeiroRouter = new Hono()
  // Rascunhos são JSON de edição, não DTO de leitura: não devolver valores
  // ocultos como null para um autosave sobrescrever o original silenciosamente.
  .use("/financeiro/operacoes/rascunho", exigePermissao("verValores"))
  .use("/financeiro/operacoes/rascunho/*", exigePermissao("verValores"))
  .get("/financeiro/configuracao-gastos", async (c) => {
    try {
      const propriedadeId = await resolverEscopoLeitura(c);
      if (propriedadeId == null) throw new FinanceiroError("VALIDACAO", "Selecione um sítio para consultar sua configuração financeira");
      return c.json(await obterConfiguracaoGastos(propriedadeId));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/configuracao-gastos/cobertura", async (c) => {
    try {
      const usuario = getUsuario(c);
      const escopo = escopoInformado(c);
      if (podeVerValores(c) && (usuario?.dono || usuario?.abas.includes("relatorio"))) {
        return c.json(await coberturaComHistorico(escopo, podeVerSalarios(c)));
      }
      return c.json({ modosPorPropriedade: await listarModosFinanceiros(escopo) });
    } catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/configuracao-gastos", exigePermissao("gerenciarAcessos"), validarCadastro(configuracaoGastosSchema), async (c) => {
    try {
      const propriedadeId = await resolverEscopoLeitura(c);
      if (propriedadeId == null) throw new FinanceiroError("VALIDACAO", "Selecione um sítio para editar sua configuração financeira");
      return c.json(await alterarConfiguracaoGastos(propriedadeId, c.req.valid("json"), usuarioId(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/configuracoes", validarConfiguracao, async (c) => {
    const { produtos: recorteProdutos, visao } = c.req.valid("query");
    const propriedadeId = await resolverEscopoLeitura(c);
    if (visao === "geral") {
      const [categorias, modosPorPropriedade] = await Promise.all([
        cadastros.listarCategoriasVisaoGeral(), listarModosFinanceiros(propriedadeId),
      ]);
      return c.json({ categorias, modosPorPropriedade });
    }
    const [contasFinanceiras, parceirosLista, gerenciais, produtosCadastro, modosPorPropriedade] = await Promise.all([
      contas.listarContas(propriedadeId, true, podeVerSalarios(c)), parceiros.listarParceiros(true),
      cadastros.listarCadastrosGerenciais(),
      recorteProdutos === "nenhum" ? [] : produtos.listarProdutosCadastro(), listarModosFinanceiros(propriedadeId),
    ]);
    const produtosVisiveis = produtosCadastro.map((p) => apresentarGeneticaProduto(c, p));
    return c.json({
      contas: apresentarValores(c, contasFinanceiras, valoresConta), parceiros: parceirosLista, ...gerenciais,
      ...(recorteProdutos !== "nenhum" && { produtosCadastro: produtosVisiveis }),
      ...(recorteProdutos === undefined && { produtos: produtosVisiveis.filter((p) => p.ativo) }),
      modosPorPropriedade,
      propriedadeIdDestino: propriedadeId == null ? await propriedadeAtivaPadraoId() : modosPorPropriedade[propriedadeId] ? propriedadeId : null,
    });
  })
  .post("/financeiro/produtos", exigePermissao("lancar"), validarCadastro(produtoSchema), async (c) => {
    const input = c.req.valid("json");
    const negado = exigirPecuariaParaVinculo(c, input.materialGeneticoId ?? undefined);
    if (negado) return negado;
    try { return c.json(apresentarGeneticaProduto(c, await produtos.criarProduto(input, usuarioId(c))), 201); }
    catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/produtos/:id", exigePermissao("lancar"), validarCadastro(patchProdutoSchema), async (c) => {
    const input = c.req.valid("json");
    const negado = exigirPecuariaParaVinculo(c, input.materialGeneticoId);
    if (negado) return negado;
    try { return c.json(apresentarGeneticaProduto(c, await produtos.atualizarProduto(c.req.param("id"), input, usuarioId(c)))); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/grupos-categorias", exigePermissao("lancar"), validarCadastro(grupoCategoriaSchema), async (c) => {
    try { return c.json(await cadastros.criarGrupoCategoria(c.req.valid("json"), usuarioId(c)), 201); }
    catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/grupos-categorias/:id", exigePermissao("lancar"), validarCadastro(patchGrupoCategoriaSchema), async (c) => {
    try { return c.json(await cadastros.atualizarGrupoCategoria(c.req.param("id"), c.req.valid("json"), usuarioId(c))); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/categorias", exigePermissao("lancar"), validarCadastro(categoriaCadastroSchema), async (c) => {
    try { return c.json(await cadastros.criarCategoria(c.req.valid("json"), usuarioId(c)), 201); }
    catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/categorias/:id", exigePermissao("lancar"), validarCadastro(patchCategoriaCadastroSchema), async (c) => {
    try { return c.json(await cadastros.atualizarCategoria(c.req.param("id"), c.req.valid("json"), usuarioId(c))); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/centros-custo", exigePermissao("lancar"), validarCadastro(centroCustoSchema), async (c) => {
    try { return c.json(await cadastros.criarCentroCusto(c.req.valid("json"), usuarioId(c)), 201); }
    catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/centros-custo/:id", exigePermissao("lancar"), validarCadastro(patchCentroCustoSchema), async (c) => {
    try { return c.json(await cadastros.atualizarCentroCusto(c.req.param("id"), c.req.valid("json"), usuarioId(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/analise-categorias", exigePermissao("verValores"), zValidator("query", analiseCategoriasSchema, (resultado, c) => {
    if (!resultado.success) return c.json({ error: resultado.error.issues[0].message }, 422);
  }), async (c) => {
    try { return c.json(await analisarCategorias(c.req.valid("query"), await resolverEscopoLeitura(c), podeVerValores(c), podeVerSalarios(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/lancamentos-realizados", exigePermissao("verValores"), validarRealizados, verificarAbaSeBalanco, async (c) => {
    const { inicio, fim, visao, pagina, ...filtros } = c.req.valid("query");
    if (!inicio || !fim) return c.json({ error: "Informe o período da consulta." }, 422);
    try {
      const de = new Date(`${inicio}T00:00:00Z`);
      const ate = new Date(`${fim}T23:59:59.999Z`);
      if (visao === "balanco") {
        c.header("Cache-Control", "private, no-store");
        const sitio = resolverEscopoSidebar(c);
        if (pagina !== undefined) return c.json(await consultarPaginaBalanco(sitio, de, ate, { ...filtros, pagina }, podeVerSalarios(c)));
        return c.json(await listarLancamentosBalanco(sitio, de, ate, podeVerSalarios(c)));
      }
      return c.json(await listarRealizadosDoPeriodo(await resolverEscopoLeitura(c), de, ate, podeVerValores(c), podeVerSalarios(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/lancamentos-realizados/:id", exigePermissao("verValores"), exigeAbaBalanco,
    zValidator("param", z.object({ id: z.string().uuid() }), (resultado, c) => {
      if (!resultado.success) return c.json({ error: "Informe um lançamento válido." }, 422);
    }), async (c) => {
    c.header("Cache-Control", "private, no-store");
    try {
      return c.json(await obterDetalheLancamentoBalanco(resolverEscopoSidebar(c), c.req.valid("param").id, podeVerSalarios(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/dashboard", exigePermissao("verValores"), validarDashboard, async (c) => {
    const agora = new Date();
    const periodo = c.req.valid("query");
    const inicio = periodo.inicio ? new Date(`${periodo.inicio}T00:00:00Z`) : new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1));
    const fim = periodo.fim ? new Date(`${periodo.fim}T23:59:59.999Z`) : new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    const consultar = periodo.base === "0" ? obterResumoDashboard : obterDashboard;
    try { return c.json(await consultar(await resolverEscopoLeitura(c), inicio, fim, podeVerSalarios(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/contas", exigePermissao("verValores"), async (c) => c.json(await contas.listarContas(await resolverEscopoLeitura(c), c.req.query("inativas") === "true", podeVerSalarios(c))))
  .post("/financeiro/contas", exigePermissao("lancar"), exigePermissao("verValores"), validarCadastro(contaSchema), async (c) => {
    try {
      const input = c.req.valid("json");
      const propriedadeId = await resolverEscopoEscrita(c, input.propriedadeId ?? null);
      return c.json(apresentarValores(c, await contas.criarConta({ ...input, propriedadeId, usuarioId: usuarioId(c) }), valoresConta), 201);
    } catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/contas/:id", exigePermissao("lancar"), exigePermissao("verValores"), validarCadastro(patchContaSchema), async (c) => {
    try { return c.json(apresentarValores(c, await contas.atualizarConta(c.req.param("id"), await resolverEscopoEscrita(c), c.req.valid("json"), usuarioId(c)), valoresConta)); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/extrato-geral", exigePermissao("verValores"), async (c) => {
    try { return c.json(await contas.listarExtratoGeral(await resolverEscopoLeitura(c), podeVerSalarios(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/contas/:id/extrato", exigePermissao("verValores"), async (c) => {
    try {
      const inicio = c.req.query("inicio") ? new Date(c.req.query("inicio")!) : undefined;
      const fim = c.req.query("fim") ? new Date(c.req.query("fim")!) : undefined;
      return c.json(await contas.listarExtrato(c.req.param("id"), await resolverEscopoLeitura(c), inicio, fim, podeVerSalarios(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/ceps", exigePermissao("lancar"), zValidator("query", z.object({ q: z.string().regex(/^\d{1,8}$/) })), async (c) => {
    try {
      const termo = c.req.valid("query").q;
      if (termo.length < 5) return c.json({ origem: "local", sugestoes: [] });
      return c.json(termo.length < 8 ? { origem: "local", sugestoes: await sugerirCepLocal(termo) } : { origem: "viacep", sugestoes: await sugerirCep(termo) });
    }
    catch { return c.json({ error: "Não foi possível consultar o CEP. Preencha o endereço manualmente." }, 502); }
  })
  .get("/financeiro/parceiros", async (c) => c.json(await parceiros.listarParceiros(c.req.query("inativos") === "true")))
  .post("/financeiro/parceiros", exigePermissao("lancar"), validarCadastro(parceiroSchema), async (c) => {
    try { return c.json(await parceiros.criarParceiro({ ...c.req.valid("json"), usuarioId: usuarioId(c) }), 201); }
    catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/parceiros/:id", exigePermissao("lancar"), validarCadastro(patchParceiroSchema), async (c) => {
    try { return c.json(await parceiros.atualizarParceiro(c.req.param("id"), c.req.valid("json"), usuarioId(c))); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/operacoes", async (c) => {
    const inicio = c.req.query("inicio") ? new Date(`${c.req.query("inicio")}T00:00:00`) : undefined;
    const fim = c.req.query("fim") ? new Date(`${c.req.query("fim")}T00:00:00`) : undefined;
    const dados = await operacoes.listarOperacoes(await resolverEscopoLeitura(c), inicio, fim, podeVerValores(c), podeVerSalarios(c));
    return c.json(dados.map((operacao) => apresentarOperacao(c, operacao)));
  })
  .get("/financeiro/operacoes/rascunho", async (c) => {
    try {
      const usuarioId = exigirUsuarioId(c);
      const sitio = await sitioLeituraRascunho(c);
      return c.json(sitio == null ? null : await rascunhos.obterRascunho(sitio, usuarioId));
    } catch (e) { return falha(c, e); }
  })
  .put("/financeiro/operacoes/rascunho", exigePermissao("lancar"), validarCadastro(rascunhoOperacaoSchema), async (c) => {
    try {
      return c.json(await rascunhos.salvarRascunho({
        ...c.req.valid("json"), propriedadeId: await resolverDestinoOperacao(c), usuarioId: exigirUsuarioId(c),
      }));
    } catch (e) { return falha(c, e); }
  })
  .delete("/financeiro/operacoes/rascunho", exigePermissao("lancar"), async (c) => {
    try { await rascunhos.descartarRascunho(await exigirSitioDocumentoFinanceiro(c), exigirUsuarioId(c)); return c.body(null, 204); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/rascunho/confirmacao", exigePermissao("lancar"), validarCadastro(z.object({ versao: z.number().int().positive().optional(), chave: z.string().uuid().optional(), cienciaSaldoNegativo: z.string().max(128).optional() })), async (c) => {
    try {
      const body = c.req.valid("json"); const propriedadeId = await resolverDestinoOperacao(c); const uid = exigirUsuarioId(c);
      const previa = await rascunhos.lerPreviaRascunho(propriedadeId, uid);
      const semAcesso = exigirPecuariaParaAnimais(c, previa.envolveAnimais);
      if (semAcesso) return semAcesso;
      const usuario = getUsuario(c);
      return c.json(apresentarOperacao(c, await rascunhos.confirmarRascunho(propriedadeId, uid, body.versao, body.chave, { permitirAnimais: !usuario || (temArea(usuario, "pecuaria") && !pecuariaSomenteLeitura(usuario)), previa, conferirSaldo: podeVerValores(c), cienciaSaldoNegativo: body.cienciaSaldoNegativo })), 201);
    }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/simulacao-parcelas", exigePermissao("lancar"), validarCadastro(simulacaoParcelasSchema), async (c) => {
    try { return c.json(operacoes.simularParcelas(c.req.valid("json"))); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/rascunho/documentos/intencao", exigePermissao("lancar"), validarCadastro(uploadIntentSchema), async (c) => {
    try {
      const propriedadeId = await resolverDestinoOperacao(c); const uid = exigirUsuarioId(c);
      const rascunho = await rascunhos.obterRascunho(propriedadeId, uid);
      if (!rascunho) return c.json({ error: "Salve o rascunho antes de anexar documentos" }, 409);
      return c.json(await documentos.solicitarUploadRascunho(rascunho.id, propriedadeId, uid, c.req.valid("json")), 201);
    } catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/rascunho/documentos/confirmacao-upload", exigePermissao("lancar"), validarCadastro(uploadConfirmacaoSchema), async (c) => {
    try { return c.json(await documentos.confirmarUpload(c.req.valid("json").uploadToken, await resolverDestinoOperacao(c), exigirUsuarioId(c)), 201); }
    catch (e) { return falha(c, e); }
  })
  .delete("/financeiro/operacoes/rascunho/documentos/:id", exigePermissao("lancar"), async (c) => {
    try {
      const propriedadeId = await exigirSitioDocumentoFinanceiro(c); const uid = exigirUsuarioId(c);
      const rascunho = await rascunhos.obterRascunho(propriedadeId, uid);
      if (!rascunho) throw new FinanceiroError("NAO_ENCONTRADO", "Rascunho não encontrado");
      await documentos.removerDocumentoRascunho(c.req.param("id"), rascunho.id, propriedadeId, uid);
      return c.body(null, 204);
    } catch (e) { return falha(c, e); }
  })
  .patch("/financeiro/operacoes/rascunho/documentos/:id", exigePermissao("lancar"), validarCadastro(z.object({ tipo: tipoDocumentoFinanceiroSchema.optional(), numero: z.string().max(80).nullable().optional() })), async (c) => {
    try {
      const propriedadeId = await resolverDestinoOperacao(c); const uid = exigirUsuarioId(c);
      const rascunho = await rascunhos.obterRascunho(propriedadeId, uid);
      if (!rascunho) throw new FinanceiroError("NAO_ENCONTRADO", "Rascunho não encontrado");
      return c.json(await documentos.atualizarDocumentoRascunho(c.req.param("id"), rascunho.id, propriedadeId, uid, c.req.valid("json")));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/operacoes/:id", async (c) => {
    try {
      const dados = await operacoes.obterOperacao(c.req.param("id"), await resolverEscopoLeitura(c), podeVerValores(c), podeVerSalarios(c));
      return c.json(apresentarOperacao(c, ocultarSituacaoSemPecuaria(c, dados)));
    }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/operacoes/:id/vinculos-pecuaria", async (c) => {
    const usuario = getUsuario(c);
    if (usuario && !temArea(usuario, "pecuaria")) return c.json({ error: "Sem acesso à Pecuária" }, 403);
    try {
      const dados = await listarOrigemFinanceira(c.req.param("id"), await resolverEscopoLeitura(c));
      return c.json(usuario && !temPermissao(usuario, "verValores") ? { ...dados, fatos: dados.fatos.map((f) => ({ ...f, custoProduto: null, rateioServico: null })) } : dados);
    }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes", exigePermissao("lancar"), validarCadastro(operacaoSchema.and(z.object({ cienciaSaldoNegativo: z.string().max(128).optional() }))), async (c) => {
    try {
      const { cienciaSaldoNegativo, ...input } = c.req.valid("json");
      if (input.corrigeOperacaoId && !podeVerValores(c)) return c.json({ error: "É necessário poder ver valores para corrigir uma operação." }, 403);
      const semAcesso = exigirPecuariaParaAnimais(c, operacoes.envolveAnimais(input));
      if (semAcesso) return semAcesso;
      const propriedadeId = await resolverDestinoOperacao(c, input.propriedadeId);
      return c.json(apresentarValores(c, await operacoes.criarOperacao({ ...input, propriedadeId, usuarioId: usuarioId(c) }, podeVerValores(c) ? { origem: "direta", token: cienciaSaldoNegativo } : undefined), valoresOperacao), 201);
    } catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/:id/estorno", exigePermissao("lancar"), exigePermissao("verValores"), validarCadastro(estornoSchema), async (c) => {
    try {
      const propriedadeId = await resolverEscopoEscrita(c);
      const animais = await operacoes.contarAnimaisOperacao(c.req.param("id"), propriedadeId);
      const semAcesso = exigirPecuariaParaAnimais(c, animais > 0);
      if (semAcesso) return semAcesso;
      const cancelada = await operacoes.estornarOperacao(c.req.param("id"), c.req.valid("json").motivo, { propriedadeId, usuarioId: usuarioId(c) }, { animais, verSalarios: podeVerSalarios(c) });
      const dados = await operacoes.obterOperacao(cancelada.id, propriedadeId, podeVerValores(c), podeVerSalarios(c));
      return c.json(apresentarOperacao(c, dados), 201);
    }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/:id/documentos/intencao", exigePermissao("lancar"), validarCadastro(uploadIntentSchema), async (c) => {
    try { return c.json(await documentos.solicitarUploadOperacao(c.req.param("id"), await resolverEscopoEscrita(c), usuarioId(c), c.req.valid("json"), podeVerSalarios(c)), 201); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/operacoes/:id/documentos/confirmacao-upload", exigePermissao("lancar"), validarCadastro(uploadConfirmacaoSchema), async (c) => {
    try { return c.json(await documentos.confirmarUpload(c.req.valid("json").uploadToken, await resolverEscopoEscrita(c), usuarioId(c), podeVerSalarios(c)), 201); }
    catch (e) { return falha(c, e); }
  })
  .get("/financeiro/documentos/:id/download", exigePermissao("verValores"), async (c) => {
    try {
      const documento = await documentos.obterDocumento(c.req.param("id"), await resolverEscopoEscrita(c), podeVerSalarios(c));
      const storage = await getStorage();
      return c.redirect(await storage.getSignedDownloadUrl({ key: documento.storageKey!, filename: documento.nome }));
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/compromissos", exigePermissao("verValores"), validarPeriodo, async (c) => {
    const periodo = c.req.valid("query");
    return c.json(await operacoes.listarCompromissos(await resolverEscopoLeitura(c), periodo.inicio && periodo.fim ? { inicio: new Date(`${periodo.inicio}T00:00:00Z`), fim: new Date(`${periodo.fim}T23:59:59.999Z`) } : undefined, podeVerSalarios(c)));
  })
  .post("/financeiro/compromissos/:id/liquidacoes", exigePermissao("lancar"), exigePermissao("verValores"), validarCadastro(liquidacaoSchema), async (c) => {
    try { return c.json(await operacoes.liquidarCompromisso(c.req.param("id"), { ...c.req.valid("json"), propriedadeId: await resolverEscopoEscrita(c), usuarioId: usuarioId(c) }), 201); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/transferencias", exigePermissao("lancar"), validarCadastro(transferenciaSchema), async (c) => {
    try {
      const input = c.req.valid("json");
      const propriedadeId = await resolverEscopoEscrita(c, input.propriedadeId ?? null);
      return c.json(apresentarValores(c, await operacoes.transferir({ ...input, propriedadeId, usuarioId: usuarioId(c) }), valoresTransacao), 201);
    } catch (e) { return falha(c, e); }
  })
  .get("/financeiro/transacoes", exigePermissao("verValores"), validarAvulsos, async (c) => {
    try { return c.json(await operacoes.listarTransacoesAvulsasGastos(await resolverEscopoLeitura(c), c.req.valid("query"), podeVerSalarios(c))); }
    catch (e) { return falha(c, e); }
  })
  .post("/financeiro/transacoes", exigePermissao("lancar"), validarCadastro(transacaoAvulsaSchema), async (c) => {
    try {
      const input = c.req.valid("json");
      const escopo = input.contaId ? await resolverEscopoEscrita(c, input.propriedadeId) : await resolverEscopoLeitura(c);
      if (!input.contaId && escopo != null && input.propriedadeId != null && escopo !== input.propriedadeId) {
        throw new FinanceiroError("VALIDACAO", "O sítio do lançamento difere do sítio selecionado", "propriedadeId");
      }
      const propriedadeId = input.propriedadeId ?? escopo;
      if (propriedadeId == null) throw new FinanceiroError("VALIDACAO", "Selecione o sítio da transação avulsa", "propriedadeId");
      return c.json(apresentarValores(c, await operacoes.criarTransacaoAvulsa({ ...input, propriedadeId, usuarioId: usuarioId(c) }), valoresTransacao), 201);
    } catch (e) { return falha(c, e); }
  })
  .post("/financeiro/transacoes/:id/estorno", exigePermissao("lancar"), exigePermissao("verValores"), validarCadastro(estornoSchema), async (c) => {
    try {
      const propriedadeId = await resolverEscopoEscrita(c);
      return c.json(apresentarValores(c, await operacoes.estornarTransacao(c.req.param("id"), c.req.valid("json").motivo, { propriedadeId, usuarioId: usuarioId(c), verSalarios: podeVerSalarios(c) }), valoresTransacao), 201);
    }
    catch (e) { return falha(c, e); }
  });
