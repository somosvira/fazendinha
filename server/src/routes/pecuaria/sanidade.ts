import { regularizacaoAvulsaSchema, regularizarAvulsa, substitutasAvulsas } from "../../services/pecuaria/sanidade/regularizacao-avulsa.js";
import * as tablet from "../../services/pecuaria/sanidade/tablet.js";
import type { Flag } from "../../services/auth/papeis.js";
import { detalheErroProduto } from "../../services/estoque/produtos-catalogo.js";
import { registrarRetiradaDispositivo, retiradaDispositivoAvulsaSchema, corrigirRetiradaDispositivo, corrigirRetiradaDispositivoSchema } from "../../services/pecuaria/reproducao/retirada-dispositivo.js";
import { preverImpactos, revisarImpactoParticipacao } from "../../services/pecuaria/reproducao/impactos.js";
import { previaImpactoSchema, confirmacaoImpactoSchema, revisarImpactoSchema } from "../../services/pecuaria/reproducao/impactos.schemas.js";
import { AlertaError } from "../../services/alertas/erros.js";
import { paginaSubstitutosTarefa } from "../../services/pecuaria/protocolos/substitutos.js";
import { referenciasCustoSchema } from "../../services/pecuaria/custos/referencias-planejadas.js";
import { ValorizacaoError } from "../../services/estoque/valorizacao.calc.js";
import { regularizacaoSchema } from "../../services/pecuaria/reproducao/schemas.js";
import { regularizarTarefaSanitaria, substitutosTarefaComum } from "../../services/pecuaria/protocolos/regularizacao.js";
import { camposExameSchema, observacoesExameSchema } from "../../services/pecuaria/exames/formatos.js";
import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { EstoqueError } from "../../services/estoque/estoque.js";
import { Prisma, UnidadeMedida } from "@prisma/client";
import { prisma } from "../../db.js";
import { resolverEscopoEscrita, resolverEscopoLeitura } from "../../services/propriedade.js";
import { getUsuario } from "../../middleware/permissao.js";
import { temArea, temPermissao } from "../../services/auth/papeis.js";
import { podeConsultarCustosPecuaria, podeVerValoresFinanceiros } from "../../services/pecuaria/custos/permissoes.js";
import { RebanhoError } from "../../services/pecuaria/rebanho/regras.js";
import { FinanceiroError } from "../../services/financeiro/regras.js";
import * as aplicacoes from "../../services/pecuaria/sanidade/aplicacoes.js";
import * as ocorrencias from "../../services/pecuaria/sanidade/ocorrencias.js";
import * as protocolos from "../../services/pecuaria/sanidade/protocolos.js";
import * as exames from "../../services/pecuaria/sanidade/exames.js";
import * as tipos from "../../services/pecuaria/sanidade/tiposAplicacao.js";
import { consultaSanitariaSchema } from "../../services/pecuaria/sanidade/consulta.js";
import * as rateios from "../../services/pecuaria/sanidade/rateios.js";
import * as servicos from "../../services/pecuaria/sanidade/servicos.js";
import { consultaProcedimentosServicoSchema, confirmarProcedimentosServicoSchema } from "../../services/pecuaria/sanidade/servicos.schemas.js";
import * as detalhes from "../../services/pecuaria/sanidade/detalhes.js";
import { conflitoTransacaoPecuaria } from "../../services/pecuaria/transacao.js";
import { rodadasRouter } from "./rodadas.js";
import { execucaoEtapasRouter } from "./execucao-etapas.js";

const uuid = z.string().uuid();
const data = z.string().date();
const formatoExameHash = z.string().regex(/^[a-f0-9]{64}$/).optional();
const vinculoAlertaExame = { alertaId: uuid.optional(), alertaRevisao: z.number().int().positive().optional(), confirmarCuidadoAlerta: z.boolean().optional() };
const desvio = z.object({ motivo: z.string().trim().min(5, "Explique o desvio com pelo menos 5 caracteres").max(500, "Use até 500 caracteres no motivo do desvio") }).strict().optional();
import { aplicacaoSchema, aplicacaoCamposSchema } from "../../services/pecuaria/sanidade/aplicacoes.schemas.js";

function falha(c: Context, e: unknown) {
  if (e instanceof ValorizacaoError) return c.json({ error: e.message, code: e.code }, e.code === "VALIDACAO" ? 422 : 409);
  if (e instanceof EstoqueError) return c.json({ error: e.message, code: e.code, ...(e.campo ? { campo: e.campo } : {}) }, e.code === "NAO_ENCONTRADO" ? 404 : e.code === "VALIDACAO" ? 422 : 409);
  if (e instanceof z.ZodError) return c.json({ error: e.issues[0].message, code: "VALIDACAO", campo: e.issues[0].path.join(".") }, 422);
  if (e instanceof RebanhoError || e instanceof AlertaError || e instanceof FinanceiroError) {
    const status = e.code === "NAO_ENCONTRADO" ? 404 : e.code === "VALIDACAO" ? 422 : 409;
    return c.json({ error: e.message, code: e.code, ...(e.campo ? { campo: e.campo } : {}), ...detalheErroProduto(e) }, status);
  }
  if (conflitoTransacaoPecuaria(e) || (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) {
    return c.json({ error: "Os dados mudaram durante a confirmação. Recarregue e tente novamente.", code: "CONFLITO" }, 409);
  }
  console.error("[pecuaria/sanidade]", e);
  return c.json({ error: "Erro inesperado ao processar sanidade" }, 500);
}

const validar = <T extends z.ZodTypeAny>(schema: T) => zValidator("json", schema, (r, c) => {
  if (!r.success) return c.json({ error: r.error.issues[0].message, code: "VALIDACAO", campo: r.error.issues[0].path.join(".") }, 422);
});
const podeVerCustos = (c: Context) => podeVerValoresFinanceiros(getUsuario(c));
const podeConsultarCustos = (c: Context) => podeConsultarCustosPecuaria(getUsuario(c));
const escopoDetalhe = async (c: Context) => {
  const solicitado = c.req.query("propriedadeId");
  if (!solicitado) return resolverEscopoLeitura(c);
  const id = Number(solicitado);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new RebanhoError("VALIDACAO", "Sítio inválido", "propriedadeId");
  return resolverEscopoEscrita(c, id);
};
const ocultarCustos = <T extends { valorProdutoAtribuido: unknown; valorServicoAtribuido: unknown }>(item: T, c: Context): T =>
  podeConsultarCustos(c) ? item : { ...item, valorProdutoAtribuido: null, valorServicoAtribuido: null, ...("resumoCusto" in item ? { resumoCusto: null } : {}) };


function rotaTablet(c: Context, flags: Flag[], executar: (usuario: NonNullable<ReturnType<typeof getUsuario>>) => Promise<Response>) {
  const usuario = getUsuario(c);
  if (!usuario || usuario.id < 1) return c.json({ error: "Entre com sua conta para usar o tablet" }, 401);
  if (!temArea(usuario, "pecuaria") || !flags.some(flag => temPermissao(usuario, flag))) return c.json({ error: "Sem permissão para esta ação" }, 403);
  return executar(usuario).catch(e => falha(c, e));
}
const flagsTablet: Flag[] = ["enviarAplicacoesTablet", "revisarAplicacoesTablet", "gerenciarTemplatesTablet"];
const consultaTablet = z.object({ propriedadeId: z.coerce.number().int().positive() });

export const sanidadeRouter = new Hono()
  .get("/tablet/animais", zValidator("query", consultaTablet.extend({ modo: z.enum(["numero", "nome"]), termo: z.string().trim().min(1).max(100) })), c =>
    rotaTablet(c, ["enviarAplicacoesTablet"], async () => {
      const { propriedadeId, modo, termo } = c.req.valid("query");
      return c.json(await tablet.buscarVacas(await resolverEscopoEscrita(c, propriedadeId), modo, termo));
    }))
  .get("/tablet/medicamentos/:id", zValidator("query", consultaTablet), c =>
    rotaTablet(c, flagsTablet, async () => {
      await resolverEscopoEscrita(c, c.req.valid("query").propriedadeId);
      return c.json(await tablet.dadosMedicamento(uuid.parse(c.req.param("id"))));
    }))
  .get("/tablet/opcoes", zValidator("query", consultaTablet), c =>
    rotaTablet(c, flagsTablet, async usuario => {
      const sitio = await resolverEscopoEscrita(c, c.req.valid("query").propriedadeId);
      return c.json(await tablet.opcoesTablet(sitio, temPermissao(usuario, "revisarAplicacoesTablet")));
    }))
  .post("/tablet/templates", validar(tablet.templateSchema), c =>
    rotaTablet(c, ["gerenciarTemplatesTablet"], async usuario => {
      const body = c.req.valid("json");
      return c.json(await tablet.salvarTemplate({ ...body, propriedadeId: await resolverEscopoEscrita(c, body.propriedadeId) }, usuario.id));
    }))
  .get("/tablet/devolvidos", zValidator("query", consultaTablet), c =>
    rotaTablet(c, ["enviarAplicacoesTablet"], async usuario =>
      c.json(await tablet.listarDevolvidos(await resolverEscopoEscrita(c, c.req.valid("query").propriedadeId), usuario.id))))
  .get("/tablet/envios", zValidator("query", consultaTablet.extend({ id: uuid.optional() })), c =>
    rotaTablet(c, ["revisarAplicacoesTablet"], async () => {
      const { propriedadeId, id } = c.req.valid("query");
      return c.json(await tablet.listarEnvios(await resolverEscopoEscrita(c, propriedadeId), id));
    }))
  .post("/tablet/envios", validar(tablet.envioSchema), c =>
    rotaTablet(c, ["enviarAplicacoesTablet"], async usuario => {
      const body = c.req.valid("json");
      return c.json(await tablet.enviarAplicacoes({ ...body, propriedadeId: await resolverEscopoEscrita(c, body.propriedadeId) }, usuario), 201);
    }))
  .get("/tablet/envios/:id/previa", zValidator("query", consultaTablet), c =>
    rotaTablet(c, ["revisarAplicacoesTablet"], async () =>
      c.json(await tablet.preverRevisaoEnvio(uuid.parse(c.req.param("id")), await resolverEscopoEscrita(c, c.req.valid("query").propriedadeId)))))
  .post("/tablet/envios/:id/revisao", validar(tablet.decisaoSchema), c =>
    rotaTablet(c, ["revisarAplicacoesTablet"], async usuario => {
      const body = c.req.valid("json");
      return c.json(await tablet.revisarEnvio(uuid.parse(c.req.param("id")), { ...body, propriedadeId: await resolverEscopoEscrita(c, body.propriedadeId) }, usuario));
    }))
  .route("/", rodadasRouter)
  .route("/", execucaoEtapasRouter)
  .post("/manejos/:id/correcao-retirada", validar(corrigirRetiradaDispositivoSchema), async c=>{
    try{const u=getUsuario(c);if(!u||u.id<1)return c.json({error:"Correção física exige sessão real"},401);if(!temArea(u,"pecuaria")||!temPermissao(u,"lancar"))return c.json({error:"Sem permissão para lançar"},403);const body=c.req.valid("json");const propriedadeId=await resolverEscopoEscrita(c,body.propriedadeId);return c.json(await corrigirRetiradaDispositivo(uuid.parse(c.req.param("id")),{...body,propriedadeId},u.id));}catch(e){return falha(c,e);}
  })
  .post("/dispositivos/:id/retirada", validar(retiradaDispositivoAvulsaSchema), async c=>{
    try{const u=getUsuario(c);if(!u||u.id<1)return c.json({error:"Retirada física exige sessão real"},401);if(!temArea(u,"pecuaria")||!temPermissao(u,"lancar"))return c.json({error:"Sem permissão para lançar"},403);const body=c.req.valid("json");const propriedadeId=await resolverEscopoEscrita(c,body.propriedadeId);return c.json(await registrarRetiradaDispositivo(uuid.parse(c.req.param("id")),{...body,propriedadeId},u.id),201);}catch(e){return falha(c,e);}
  })
  .post("/impactos-protocolares/previa", validar(previaImpactoSchema), async c=>{
    try{const u=getUsuario(c);if(!u||u.id<1)return c.json({error:"Prévia de impactos exige sessão real"},401);if(!temArea(u,"pecuaria")||!temPermissao(u,"lancar"))return c.json({error:"Sem permissão para lançar"},403);const body=c.req.valid("json");const propriedadeId=await resolverEscopoEscrita(c,body.propriedadeId);return c.json(await preverImpactos({...body,propriedadeId}));}catch(e){return falha(c,e);}
  })
  .post("/participacoes/:id/revisao-impacto", validar(revisarImpactoSchema), async c=>{
    try{const u=getUsuario(c);if(!u||u.id<1)return c.json({error:"Revisão de impacto exige sessão real"},401);if(!temArea(u,"pecuaria")||!temPermissao(u,"lancar"))return c.json({error:"Sem permissão para lançar"},403);const body=c.req.valid("json");const propriedadeId=await resolverEscopoEscrita(c,body.propriedadeId);return c.json(await revisarImpactoParticipacao(uuid.parse(c.req.param("id")),{...body,propriedadeId},u.id));}catch(e){return falha(c,e);}
  })
  .get("/servicos/:id/procedimentos", async (c) => {
    try {
      const usuario = getUsuario(c);
      if (!usuario || !temArea(usuario, "pecuaria") || !temArea(usuario, "financeiro")) return c.json({ error: "Consultar procedimentos do Serviço exige acesso a Pecuária e Financeiro" }, 403);
      const id = uuid.parse(c.req.param("id"));
      const sitio = await escopoDetalhe(c);
      if (sitio == null) return c.json({ error: "Informe o sítio do Serviço", code: "VALIDACAO", campo: "propriedadeId" }, 422);
      const { propriedadeId: _sitio, ...query } = c.req.query();
      const filtro = consultaProcedimentosServicoSchema.parse(query);
      return c.json(await servicos.listarProcedimentosServico(id, sitio, filtro, podeVerCustos(c)));
    } catch (e) { return falha(c, e); }
  })
  .post("/servicos/:id/procedimentos", validar(confirmarProcedimentosServicoSchema), async (c) => {
    try {
      const usuario = getUsuario(c);
      if (!usuario || !temArea(usuario, "pecuaria") || !temArea(usuario, "financeiro") || !temPermissao(usuario, "lancar")) return c.json({ error: "Vincular procedimentos exige acesso a Pecuária, Financeiro e permissão para lançar" }, 403);
      const id = uuid.parse(c.req.param("id"));
      const body = c.req.valid("json");
      if (body.servicoId != null && body.servicoId !== id) return c.json({ error: "O Serviço informado não corresponde ao atendimento aberto", code: "VALIDACAO", campo: "servicoId" }, 422);
      if (!podeVerCustos(c) && body.itens.some((item) => item.valor !== undefined)) return c.json({ error: "Atribuir ou retirar valores exige permissão financeira para ver valores", code: "SEM_PERMISSAO", campo: "itens" }, 403);
      const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await servicos.confirmarProcedimentosServico({ ...body, servicoId: id, propriedadeId }, usuario.id, podeVerCustos(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/exames/:id/historico", zValidator("query", z.object({ propriedadeId: z.coerce.number().int().positive().optional(), pagina: z.coerce.number().int().min(1).default(1), tamanho: z.coerce.number().int().min(1).max(100).default(20) })), async (c) => {
    try {
      const id = uuid.parse(c.req.param("id"));
      const { pagina, tamanho } = c.req.valid("query");
      const sitio = await escopoDetalhe(c);
      const historico = await exames.obterHistoricoExame(id, sitio == null ? undefined : [sitio], pagina, tamanho);
      return c.json(podeVerCustos(c) ? historico : detalhes.ocultarCustosDetalhe(historico, podeConsultarCustos(c)));
    } catch (e) { return falha(c, e); }
  })
  .get("/ocorrencias/:id", async (c) => {
    try { const id = uuid.parse(c.req.param("id")); const fato = await detalhes.obterOcorrencia(id, await escopoDetalhe(c)); return c.json(podeVerCustos(c) ? fato : detalhes.ocultarCustosDetalhe(fato, podeConsultarCustos(c))); } catch (e) { return falha(c, e); }
  })
  .get("/aplicacoes/:id", async (c) => {
    try { const id = uuid.parse(c.req.param("id")); const fato = await detalhes.obterAplicacao(id, await escopoDetalhe(c)); return c.json(podeVerCustos(c) ? fato : detalhes.ocultarCustosDetalhe(fato, podeConsultarCustos(c))); } catch (e) { return falha(c, e); }
  })
  .get("/exames/:id", async (c) => {
    try { const id = uuid.parse(c.req.param("id")); const fato = await detalhes.obterExame(id, await escopoDetalhe(c)); return c.json(podeVerCustos(c) ? fato : detalhes.ocultarCustosDetalhe(fato, podeConsultarCustos(c))); } catch (e) { return falha(c, e); }
  })
  .get("/execucoes/:id", async (c) => {
    try { const id = uuid.parse(c.req.param("id")); const fato = await detalhes.obterExecucao(id, await escopoDetalhe(c)); return c.json(podeVerCustos(c) ? fato : detalhes.ocultarCustosDetalhe(fato, podeConsultarCustos(c))); } catch (e) { return falha(c, e); }
  })
  .patch("/doencas/:id", validar(z.object({ nome: z.string().trim().min(2).max(120).optional(), ativo: z.boolean().optional(), motivoBaixaSugeridoId: uuid.nullish() }).strict().refine((v) => Object.keys(v).length > 0, "Informe a alteração")), async (c) => {
    try { return c.json(await ocorrencias.editarDoenca(uuid.parse(c.req.param("id")), c.req.valid("json"), getUsuario(c)?.id ?? null)); } catch (e) { return falha(c, e); }
  })
  .patch("/tipos-exame/:id", validar(z.object({ nome: z.string().trim().min(2).max(120).optional(), ativo: z.boolean().optional(), campos: camposExameSchema.nullish(), tipoResultado: z.enum(["TEXTO", "NUMERO", "OPCAO", "MULTIPLO"]).optional(), unidade: z.string().trim().max(30).nullish(), opcoes: z.array(z.string().trim().min(1).max(100)).max(30).nullish() }).strict().refine((v) => Object.keys(v).length > 0, "Informe a alteração")), async (c) => {
    try { return c.json(await exames.editarTipoExame(uuid.parse(c.req.param("id")), c.req.valid("json"), getUsuario(c)?.id ?? null)); } catch (e) { return falha(c, e); }
  })
  .post("/protocolos/:id/inativacao", validar(z.object({}).strict()), async (c) => {
    try { return c.json(await protocolos.inativarProtocolo(uuid.parse(c.req.param("id")), getUsuario(c)?.id ?? null)); } catch (e) { return falha(c, e); }
  })
  .get("/tarefas/:id/substitutos", async c => {
    try { const propriedadeId = await resolverEscopoEscrita(c, Number(c.req.query("propriedadeId")) || undefined); const {propriedadeId:_sitio,paginado,...consulta}=c.req.query(); return c.json(paginado==="true"?await paginaSubstitutosTarefa(uuid.parse(c.req.param("id")),propriedadeId,consulta,"SANITARIO"):await substitutosTarefaComum(uuid.parse(c.req.param("id")), propriedadeId, "SANITARIO")); }
    catch (e) { return falha(c,e); }
  })
  .post("/tarefas/:id/regularizacao", validar(regularizacaoSchema), async c => {
    try { const body=c.req.valid("json");const propriedadeId=await resolverEscopoEscrita(c,body.propriedadeId);const salvo=await regularizarTarefaSanitaria(uuid.parse(c.req.param("id")),{...body,propriedadeId},getUsuario(c)?.id??null);return c.json(podeVerCustos(c)?salvo:detalhes.ocultarCustosDetalhe(salvo, podeConsultarCustos(c))); }
    catch(e){return falha(c,e);}
  })
  .post("/tarefas/:id/adiamento", validar(z.object({ previstaPara: data, motivo: z.string().trim().min(5).max(500) }).strict()), async (c) => {
    try { const propriedadeId = await resolverEscopoEscrita(c); return c.json(await protocolos.adiarTarefa(uuid.parse(c.req.param("id")), c.req.valid("json"), getUsuario(c)?.id ?? null, propriedadeId)); } catch (e) { return falha(c, e); }
  })
  .post("/execucoes/coletivas", validar(z.object({ chave: uuid, propriedadeId: z.number().int().positive(), itens: z.array(z.object({ protocoloId: uuid, alertaId: uuid.optional(), alertaRevisao: z.number().int().positive().optional(), confirmarCuidadoAlerta: z.literal(true).optional(), animalId: uuid, propriedadeId: z.number().int().positive(), inicio: data, ocorrenciaId: uuid.nullish(), operacaoServicoId: uuid.nullish(), confirmarSobreposicao: z.boolean().optional(), justificativaSobreposicao: z.string().trim().min(5).max(500).nullish() }).strict()).min(1).max(100) }).strict()), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await protocolos.iniciarExecucaoColetivo({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); } catch (e) { return falha(c, e); }
  })
  .post("/exames/coletivos", validar(z.object({ chave: uuid, propriedadeId: z.number().int().positive(), itens: z.array(z.object({ animalId: uuid, propriedadeId: z.number().int().positive(), tipoExameId: uuid, data, formatoExameHash, ...vinculoAlertaExame, resultados: observacoesExameSchema.optional(), resultadoTexto: z.string().trim().max(1000).nullish(), resultadoNumero: z.number().finite().nullish(), resultadoOpcao: z.string().trim().max(100).nullish(), ocorrenciaId: uuid.nullish(), tarefaId: uuid.nullish(), responsavel: z.string().trim().max(160).nullish(), responsavelUsuarioId: z.number().int().positive().nullish(), operacaoServicoId: uuid.nullish(), desvio }).strict()).min(1).max(100) }).strict()), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await exames.registrarExameColetivo({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); } catch (e) { return falha(c, e); }
  })
  .get("/rateios", zValidator("query", z.object({ servicoId: uuid, propriedadeId: z.coerce.number().int().positive() })), async (c) => {
    try { if (!podeVerCustos(c)) return c.json({ error: "Consultar rateios exige Financeiro e permissão para ver valores" }, 403);
      const body = c.req.valid("query"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId); return c.json(await rateios.listarRateios(body.servicoId, propriedadeId)); } catch (e) { return falha(c, e); }
  })
  .post("/rateios", validar(z.object({ servicoId: uuid, propriedadeId: z.number().int().positive(), tipo: z.enum(["APLICACAO", "EXAME", "PROTOCOLO"]), id: uuid, valor: z.string().regex(/^\d+(\.\d{1,2})?$/).nullable(), motivo: z.string().trim().min(5).max(500) }).strict()), async (c) => {
    try { if (!podeVerCustos(c)) return c.json({ error: "Ratear exige Financeiro e permissão para ver valores" }, 403);
      const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId); return c.json(await rateios.salvarRateio({ ...body, propriedadeId }, getUsuario(c)?.id ?? null)); } catch (e) { return falha(c, e); }
  })
  .post("/aplicacoes/coletivas", validar(z.object({ chave: uuid, propriedadeId: z.number().int().positive(), itens: z.array(aplicacaoSchema).min(1).max(100) }).strict()), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      if (body.itens.some((i) => i.propriedadeId !== propriedadeId)) return c.json({ error: "Todos os animais devem pertencer ao sítio da operação" }, 422);
      return c.json(await aplicacoes.criarAplicacoesColetivas({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); } catch (e) { return falha(c, e); }
  })
  .post("/aplicacoes/:id/origem", validar(aplicacaoCamposSchema.pick({ origemInsumo: true, produtoId: true, operacaoServicoId: true, itemCompraDiretaId: true, partidaId: true, partidaCodigo: true, partidaValidade: true, cienciaValidadeDesconhecida: true }).extend({ propriedadeId: z.number().int().positive(), motivo: z.string({ required_error: "Explique como a origem foi conferida", invalid_type_error: "Explique como a origem foi conferida" }).trim().min(5, "Explique como a origem foi conferida").max(500, "Use até 500 caracteres no motivo"), confirmarEquivalencia: z.boolean({ invalid_type_error: "Confirme que o Produto corresponde ao medicamento aplicado" }).optional() }).strict()), async (c) => {
    try { const { propriedadeId: solicitado, ...input } = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, solicitado);
      return c.json(ocultarCustos(await aplicacoes.reconciliarOrigem(c.req.param("id"), propriedadeId, input, getUsuario(c)?.id ?? null), c)); } catch (e) { return falha(c, e); }
  })
  .post("/exames/:id/correcao", validar(z.object({ propriedadeId: z.number().int().positive(), motivo: z.string().trim().min(5).max(500), anular: z.boolean().optional(), resultados: observacoesExameSchema.optional(), resultadoTexto: z.string().trim().max(1000).nullish(), resultadoNumero: z.number().finite().nullish(), resultadoOpcao: z.string().trim().max(100).nullish() }).strict()), async (c) => {
    try { const { propriedadeId: solicitado, ...input } = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, solicitado); const salvo = await exames.corrigirExame(c.req.param("id"), propriedadeId, input, getUsuario(c)?.id ?? null); return c.json({ ...salvo, valorServicoAtribuido: podeConsultarCustos(c) ? salvo.valorServicoAtribuido : null }); } catch (e) { return falha(c, e); }
  })
  .post("/aplicacoes/:id/carencia", validar(aplicacaoCamposSchema.pick({ estadoCarenciaLeite: true, estadoCarenciaCarne: true, carenciaLeiteHoras: true, carenciaCarneHoras: true, justificativaCarenciaLeite: true, justificativaCarenciaCarne: true }).extend({ propriedadeId: z.number().int().positive(), motivo: z.string().trim().min(5).max(500) }).strict()), async (c) => {
    try { const { propriedadeId: solicitado, ...input } = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, solicitado); return c.json(ocultarCustos(await aplicacoes.corrigirCarencia(c.req.param("id"), propriedadeId, input, getUsuario(c)?.id ?? null), c)); } catch (e) { return falha(c, e); }
  })
  .patch("/protocolos/:id", validar(protocolos.protocoloCadastroSchema), async (c) => {
    try { return c.json(await protocolos.criarProtocolo(c.req.valid("json"), getUsuario(c)?.id ?? null, c.req.param("id"))); } catch (e) { return falha(c, e); }
  })
  .get("/compras-diretas", async (c) => {
    try {
      const solicitado = c.req.query("propriedadeId");
      if (solicitado && (!Number.isInteger(Number(solicitado)) || Number(solicitado) < 1 || Number(solicitado) > 2147483647)) return c.json({ error: "Sítio inválido", code: "VALIDACAO" }, 422);
      const propriedadeId = solicitado ? await resolverEscopoEscrita(c, Number(solicitado)) : await resolverEscopoLeitura(c);
      const itens = await prisma.itemOperacao.findMany({ where: { estocavel: false, produtoId: { not: null }, operacao: { tipo: "COMPRA_CONSUMO_DIRETO", status: "CONFIRMADA", ...(propriedadeId == null ? {} : { propriedadeId }) } },
        select: { id: true, produtoId: true, quantidade: true, unidade: true, produto: { select: { nome: true } }, operacao: { select: { numero: true, data: true } } }, take: 100 });
      const resposta = await Promise.all(itens.map(async (item) => {
        const soma = await prisma.aplicacaoProduto.aggregate({ where: { itemCompraDiretaId: item.id, status: "VALIDO" }, _sum: { quantidadeCompraDireta: true } });
        return { ...item, disponivel: item.quantidade.minus(soma._sum.quantidadeCompraDireta ?? 0).toString() };
      }));
      return c.json(resposta.filter((i) => new Prisma.Decimal(i.disponivel).gt(0)));
    } catch (e) { return falha(c, e); }
  })
  .get("/tipos-aplicacao", async (c) => { try { return c.json(await tipos.listarTiposAplicacao()); } catch (e) { return falha(c, e); } })
  .post("/tipos-aplicacao", validar(z.object({ nome: z.string().trim().min(2).max(120) })), async (c) => {
    try { return c.json(await tipos.salvarTipoAplicacao(c.req.valid("json"), getUsuario(c)?.id ?? null), 201); } catch (e) { return falha(c, e); }
  })
  .patch("/tipos-aplicacao/:id", validar(z.object({ nome: z.string().trim().min(2).max(120).optional(), ativo: z.boolean().optional() })), async (c) => {
    try { if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Tipo inválido" }, 422);
      return c.json(await tipos.salvarTipoAplicacao(c.req.valid("json"), getUsuario(c)?.id ?? null, c.req.param("id"))); } catch (e) { return falha(c, e); }
  })
  .get("/doencas", async (c) => { try { return c.json(await ocorrencias.listarDoencas(c.req.query("incluirInativos") === "true")); } catch (e) { return falha(c, e); } })
  .post("/doencas", validar(z.object({ nome: z.string().trim().min(2).max(120), motivoBaixaSugeridoId: uuid.nullish() })), async (c) => {
    try { const body = c.req.valid("json"); return c.json(await ocorrencias.criarDoenca(body.nome, body.motivoBaixaSugeridoId ?? null, getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .get("/ocorrencias", async (c) => {
    try {
      const animalId = c.req.query("animalId");
      if (animalId && !uuid.safeParse(animalId).success) return c.json({ error: "Animal inválido", code: "VALIDACAO" }, 422);
      const filtro = consultaSanitariaSchema.parse(c.req.query());
      const sitio = await escopoDetalhe(c);
      return c.json(filtro.paginado === "true" ? await ocorrencias.listarOcorrenciasPaginadas(animalId, sitio, filtro) : await ocorrencias.listarOcorrencias(animalId, sitio, filtro));
    } catch (e) { return falha(c, e); }
  })
  .post("/ocorrencias", validar(z.object({ chave:uuid.optional(), impacto:confirmacaoImpactoSchema.optional(), animalId: uuid, propriedadeId: z.number().int().positive(), doencaId: uuid,
    inicio: data, observacao: z.string().trim().max(500).nullish() })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      if(body.impacto&&(!getUsuario(c)||getUsuario(c)!.id<1))return c.json({error:"Impactos exigem sessão real"},401);
      return c.json(await ocorrencias.criarOcorrencia({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .post("/ocorrencias/:id/encerramento", validar(z.object({ propriedadeId: z.number().int().positive(), fim: data,
    desfecho: z.string().trim().min(2).max(500) })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await ocorrencias.encerrarOcorrencia(c.req.param("id"), propriedadeId, body, getUsuario(c)?.id ?? null)); }
    catch (e) { return falha(c, e); }
  })
  .post("/ocorrencias/:id/anulacao", validar(z.object({ propriedadeId: z.number().int().positive(), motivo: z.string().trim().min(5).max(500) })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await ocorrencias.anularOcorrencia(c.req.param("id"), propriedadeId, body.motivo, getUsuario(c)?.id ?? null)); }
    catch (e) { return falha(c, e); }
  })
  .get("/protocolos", async (c) => { try { return c.json(await protocolos.listarProtocolos()); } catch (e) { return falha(c, e); } })
  .post("/protocolos", validar(protocolos.protocoloCadastroSchema), async (c) => {
    try { return c.json(await protocolos.criarProtocolo(c.req.valid("json"), getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .post("/protocolos/:id/publicacao", async (c) => {
    try { return c.json(await protocolos.publicarProtocolo(c.req.param("id"), getUsuario(c)?.id ?? null)); }
    catch (e) { return falha(c, e); }
  })
  .post("/execucoes", validar(z.object({ chave: uuid.optional(), protocoloId: uuid, alertaId: uuid.optional(), alertaRevisao: z.number().int().positive().optional(), confirmarCuidadoAlerta: z.literal(true).optional(), animalId: uuid, propriedadeId: z.number().int().positive(),
    inicio: data, ocorrenciaId: uuid.nullish(), operacaoServicoId: uuid.nullish(), confirmarSobreposicao: z.boolean().optional(), justificativaSobreposicao: z.string().trim().min(5).max(500).nullish() })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      const salva = await protocolos.iniciarExecucao({ ...body, propriedadeId }, getUsuario(c)?.id ?? null);
      return c.json({ ...salva, valorServicoAtribuido: podeConsultarCustos(c) ? salva.valorServicoAtribuido : null }, 201); }
    catch (e) { return falha(c, e); }
  })
  .get("/tarefas", async (c) => {
    try { const animalId = c.req.query("animalId"); if (animalId && !uuid.safeParse(animalId).success) return c.json({ error: "Animal inválido", code: "VALIDACAO" }, 422);
      const filtro = consultaSanitariaSchema.parse(c.req.query());
      const propriedadeId = await resolverEscopoLeitura(c);
      const tarefas = filtro.paginado === "true" ? await protocolos.listarTarefasPaginadas(propriedadeId, animalId, filtro) : await protocolos.listarTarefas(propriedadeId, animalId, filtro);
      return c.json(podeVerCustos(c) ? tarefas : detalhes.ocultarCustosDetalhe(tarefas, podeConsultarCustos(c))); }
    catch (e) { return falha(c, e); }
  })
  .post("/tarefas/:id/dispensa", validar(z.object({ motivo: z.string().trim().min(5).max(500) })), async (c) => {
    try { const propriedadeId = await resolverEscopoEscrita(c); return c.json(await protocolos.dispensarTarefa(c.req.param("id"), c.req.valid("json").motivo, getUsuario(c)?.id ?? null, propriedadeId)); }
    catch (e) { return falha(c, e); }
  })
  .post("/execucoes/:id/cancelamento", validar(z.object({ propriedadeId: z.number().int().positive(), motivo: z.string().trim().min(5).max(500) })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      const salvo = await protocolos.cancelarExecucao(c.req.param("id"), propriedadeId, body.motivo, getUsuario(c)?.id ?? null); return c.json({ ...salvo, valorServicoAtribuido: podeConsultarCustos(c) ? salvo.valorServicoAtribuido : null }); } catch (e) { return falha(c, e); }
  })
  .get("/tipos-exame", async (c) => { try { return c.json(await exames.listarTiposExame(c.req.query("incluirInativos") === "true", "SANITARIO")); } catch (e) { return falha(c, e); } })
  .post("/tipos-exame", validar(z.object({ versaoAnteriorId: uuid.optional(), nome: z.string().trim().min(2).max(120), campos: camposExameSchema.nullish(), tipoResultado: z.enum(["TEXTO", "NUMERO", "OPCAO", "MULTIPLO"]),
    unidade: z.string().trim().max(30).nullish(), opcoes: z.array(z.string().trim().min(1).max(100)).max(30).nullish() })), async (c) => {
    try { return c.json(await exames.criarTipoExame(c.req.valid("json"), getUsuario(c)?.id ?? null), 201); }
    catch (e) { return falha(c, e); }
  })
  .get("/exames", async (c) => {
    try { const animalId = c.req.query("animalId"); if (animalId && !uuid.safeParse(animalId).success) return c.json({ error: "Animal inválido", code: "VALIDACAO" }, 422);
      const lista = await exames.listarExames(animalId, await escopoDetalhe(c), consultaSanitariaSchema.parse(c.req.query()));
      return c.json(lista.map((e) => ({ ...e, valorServicoAtribuido: podeConsultarCustos(c) ? e.valorServicoAtribuido : null }))); }
    catch (e) { return falha(c, e); }
  })
  .post("/exames", validar(z.object({ chave: uuid.optional(), animalId: uuid, propriedadeId: z.number().int().positive(), tipoExameId: uuid, data, formatoExameHash, ...vinculoAlertaExame,
    resultados: observacoesExameSchema.optional(), resultadoTexto: z.string().trim().max(1000).nullish(), resultadoNumero: z.number().finite().nullish(), resultadoOpcao: z.string().trim().max(100).nullish(),
    responsavel: z.string().trim().max(160).nullish(), responsavelUsuarioId: z.number().int().positive().nullish(), ocorrenciaId: uuid.nullish(), tarefaId: uuid.nullish(), operacaoServicoId: uuid.nullish(), desvio })), async (c) => {
    try { const body = c.req.valid("json"); const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      const salvo = await exames.registrarExame({ ...body, propriedadeId }, getUsuario(c)?.id ?? null);
      return c.json({ ...salvo, valorServicoAtribuido: podeConsultarCustos(c) ? salvo.valorServicoAtribuido : null }, 201); }
    catch (e) { return falha(c, e); }
  })
  .get("/aplicacoes", async (c) => {
    try {
      const animalId = c.req.query("animalId");
      if (animalId && !uuid.safeParse(animalId).success) return c.json({ error: "Animal inválido", code: "VALIDACAO" }, 422);
      const filtro = consultaSanitariaSchema.parse(c.req.query());
      const propriedadeId = await resolverEscopoLeitura(c);
      if (c.req.query("paginado") === "true") {
        const pagina = await aplicacoes.listarAplicacoesPaginadas(animalId, propriedadeId, filtro);
        return c.json({ ...pagina, itens: pagina.itens.map((a) => ocultarCustos(a, c)) });
      }
      return c.json((await aplicacoes.listarAplicacoes(animalId, propriedadeId, filtro)).map((a) => ocultarCustos(a, c)));
    } catch (e) { return falha(c, e); }
  })
  .post("/aplicacoes", validar(aplicacaoSchema), async (c) => {
    try {
      const body = c.req.valid("json");
      const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(ocultarCustos(await aplicacoes.criarAplicacao({ ...body, propriedadeId }, getUsuario(c)?.id ?? null), c), 201);
    } catch (e) { return falha(c, e); }
  })
  .get("/carencias", zValidator("query", consultaSanitariaSchema), async (c) => {
    try { return c.json(await aplicacoes.listarCarencias(await resolverEscopoLeitura(c), c.req.valid("query"))); }
    catch (e) { return falha(c, e); }
  })
  .get("/animais/:id/carencia", zValidator("query", z.object({ dataReferencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })), async (c) => {
    try {
      if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Animal inválido", code: "VALIDACAO" }, 422);
      return c.json(await aplicacoes.carenciaAnimal(c.req.param("id"), await resolverEscopoLeitura(c), c.req.valid("query").dataReferencia));
    } catch (e) { return falha(c, e); }
  })
  .get("/aplicacoes/:id/substitutos", async c => {
    try {
      const usuario = getUsuario(c);
      if (!usuario || usuario.id < 1) return c.json({ error: "Entre com sua conta para regularizar a administração" }, 401);
      if (!temArea(usuario, "pecuaria") || !temPermissao(usuario, "lancar")) return c.json({ error: "Sem permissão para lançar" }, 403);
      const { propriedadeId: solicitado, paginado: _paginado, ...consulta } = c.req.query();
      const propriedadeId = await resolverEscopoEscrita(c, z.coerce.number().int().positive().parse(solicitado));
      return c.json(await substitutasAvulsas(uuid.parse(c.req.param("id")), propriedadeId, consulta));
    } catch (e) { return falha(c, e); }
  })
  .post("/aplicacoes/:id/regularizacao", validar(regularizacaoAvulsaSchema), async c => {
    try {
      const usuario = getUsuario(c);
      if (!usuario || usuario.id < 1) return c.json({ error: "Entre com sua conta para regularizar a administração" }, 401);
      if (!temArea(usuario, "pecuaria") || !temPermissao(usuario, "lancar")) return c.json({ error: "Sem permissão para lançar" }, 403);
      const body = c.req.valid("json");
      const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(await regularizarAvulsa(uuid.parse(c.req.param("id")), { ...body, propriedadeId }, usuario.id));
    } catch (e) { return falha(c, e); }
  })
  .post("/aplicacoes/:id/anulacao", validar(z.object({ motivo: z.string().trim().min(5).max(500), propriedadeId: z.number().int().positive(), destinoConsumo: z.enum(["DEVOLVER_ESTOQUE", "MANTER_CONSUMO", "SOMENTE_EVIDENCIA"]), administracaoMantida: z.boolean().nullable().optional() })), async (c) => {
    try {
      if (!uuid.safeParse(c.req.param("id")).success) return c.json({ error: "Aplicação inválida", code: "VALIDACAO" }, 422);
      const body = c.req.valid("json");
      const propriedadeId = await resolverEscopoEscrita(c, body.propriedadeId);
      return c.json(ocultarCustos(await aplicacoes.anularAplicacao(c.req.param("id"), propriedadeId, body.motivo, getUsuario(c)?.id ?? null, body.destinoConsumo, body.administracaoMantida), c));
    } catch (e) { return falha(c, e); }
  })
  .get("/servicos", async (c) => {
    try {
      const solicitado = c.req.query("propriedadeId");
      if (solicitado && !/^\d+$/.test(solicitado)) return c.json({ error: "Sítio inválido", code: "VALIDACAO" }, 422);
      const propriedadeId = solicitado ? await resolverEscopoEscrita(c, Number(solicitado)) : await resolverEscopoLeitura(c);
      const servicos = await prisma.operacao.findMany({ where: { tipo: "SERVICO", status: "CONFIRMADA", ...(propriedadeId == null ? {} : { propriedadeId }) },
        select: { id: true, numero: true, data: true, descricao: true, propriedadeId: true, propriedade: { select: { id: true, nome: true } }, valorTotal: true, parceiro: { select: { nome: true } } },
        orderBy: { data: "desc" }, take: 100 });
      return c.json(podeVerCustos(c) ? servicos : servicos.map(({ valorTotal: _valorTotal, ...servico }) => servico));
    } catch (e) { return falha(c, e); }
  });
