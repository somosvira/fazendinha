import { mascararReferenciasModelo } from "./mascarar-referencias.js";
import { ocultarDataPendenteDiagnostico, referenciaDiagnosticoPendente } from "../reproducao/prazo-tarefa.calc.js";
import { demandaDispensada, projetarAgendaDemanda } from "../reproducao/agenda-demanda.calc.js";
import { produtosUtilizadosTx } from "./produtos-utilizados.js";
import { agruparAgendaEtapas } from "./agenda-etapas.calc.js";
import { agruparCustosEtapas } from "./custos-etapas.calc.js";
import { iaPrevistaNoModelo } from "./historico-participacao.calc.js";
import { sqlDemandaPendenteTarefa } from "../reproducao/acompanhamento.js";
import { nomeEtapaOperacao } from "./operacao.rotulos.js";
import { participacaoNoEscopoOperacao, programacaoNoEscopoOperacao, tarefaNoEscopoOperacao, sqlTarefaNoEscopoOperacao } from "./operacao.escopo.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../db.js";
import { temPermissao } from "../../auth/papeis.js";
import { RebanhoError } from "../rebanho/regras.js";
import { estimarProtocoloTx } from "../custos/estimativa-protocolo.js";
import { consolidarCustos } from "../custos/custos.calc.js";
import { consultarCustosTx } from "../custos/custos.js";
import { podeConsultarCustosPecuaria, podeVerValoresFinanceiros } from "../custos/permissoes.js";
import { consultaOperacaoSchema, type ConsultaOperacao, type ContextoOperacao } from "./operacao.schemas.js";
import type { CabecalhoOperacao, ContagensOperacao, SituacaoOperacional, VinculoAtualOperacao } from "./operacao.dto.js";
import { sqlSituacaoOperacional, sqlAtrasoOperacional, ultimoEventoOperacional, contextoRegularizacaoOperacao, vinculoRegularizacaoSelect, tarefaOperacionalAtrasada } from "./situacao.js";

type Tx = Prisma.TransactionClient;
export type UsuarioOperacao = { dono: boolean; areas: string[]; flags: string[] } | null;
const protocoloSelect = { id:true, nome:true, versao:true, tipo:true } as const;
const protocoloResumoSelect = { ...protocoloSelect, etapas: { select: { tipo: true, configuracao: true } } } as const;
function contagemVinculosTentativa(propriedadeId: number | null) {
  const escopo = propriedadeId == null ? {} : { propriedadeId };
  return { select: { tarefas: { where: { OR: [
    { tentativas: { some: escopo } },
    { vinculos: { some: { tentativa: { is: escopo } } } },
  ] } } } } satisfies Prisma.ParticipacaoProtocoloCountOutputTypeDefaultArgs;
}
const animalSelect = { id:true, brinco:true, nome:true } as const;
const pendentes = ["NAO_ATENDIDO", "SEM_REGISTRO", "ADIADO", "REGULARIZACAO_PENDENTE"];
/** A revisão do passado é uma decisão auditada, nunca uma reescrita do modelo publicado. */
export function revisaoAutomacaoRetroativa(historico: unknown) {
  if (!Array.isArray(historico)) return null;
  for (let indice = historico.length - 1; indice >= 0; indice--) {
    const evento: unknown = historico[indice];
    if (!evento || typeof evento !== "object" || Array.isArray(evento) || !("acao" in evento) || evento.acao !== "REVISAO_AUTOMACAO_RETROATIVA") continue;
    if (!("decisao" in evento) || (evento.decisao !== "REGISTRAR_MANUALMENTE" && evento.decisao !== "DISPENSAR")) return null;
    return { decisao: evento.decisao, motivo: "motivo" in evento && typeof evento.motivo === "string" ? evento.motivo : null,
      usuarioId: "usuarioId" in evento && typeof evento.usuarioId === "number" ? evento.usuarioId : null,
      revisadaEm: "revisadaEm" in evento && typeof evento.revisadaEm === "string" ? evento.revisadaEm : null };
  }
  return null;
}
export function paginaOperacao(total:number,pagina:number,porPagina:number) { return Math.min(pagina,Math.max(1,Math.ceil(total/porPagina))); }
const dataIndividual = z.object({ diagnosticoIndividualEm: z.string().date() });
async function contextoTx(tx:Tx, c:ContextoOperacao, propriedadeId:number|null) {
  if (c.programacaoId) {
    const r = await tx.programacaoProtocolo.findFirst({where:{OR:[{id:c.programacaoId},{legadoIatfId:c.programacaoId}],AND:[programacaoNoEscopoOperacao(propriedadeId)]},include:{protocolo:{select:protocoloSelect}}});
    if(!r) throw new RebanhoError("NAO_ENCONTRADO","Programação não encontrada neste sítio");
    return {id:r.id,modo:"COLETIVO" as const,nome:r.nome,protocolo:r.protocolo,propriedadeId:r.propriedadeId,propriedadeContextoId:propriedadeId??r.propriedadeId,escopoLeituraId:propriedadeId,inicioReferencia:r.inicioReferencia,precisaoTemporal:r.precisaoTemporal,status:r.status,animal:null,where:{rodadaId:r.id,AND:[participacaoNoEscopoOperacao(propriedadeId)]} satisfies Prisma.ParticipacaoProtocoloWhereInput};
  }
  const p=await tx.participacaoProtocolo.findFirst({where:{OR:[{id:c.participacaoId},{legadoIatfId:c.participacaoId}],AND:[participacaoNoEscopoOperacao(propriedadeId)]},include:{protocolo:{select:protocoloSelect},animal:{select:animalSelect},rodada:{select:{status:true}}}});
  if(!p) throw new RebanhoError("NAO_ENCONTRADO","Participação individual não encontrada neste sítio");
  const dg = p.protocolo.tipo === "REPRODUTIVO" && (propriedadeId == null || propriedadeId === p.propriedadeId)
    ? dataIndividual.safeParse(p.acompanhamentoSnapshot) : null;
  return {id:p.id,diagnosticoIndividualEm:dg?.success ? dg.data.diagnosticoIndividualEm : null,bloqueadaEm:p.bloqueadaEm?.toISOString()??null,motivoBloqueio:p.motivoBloqueio,modo:"INDIVIDUAL" as const,nome:p.animal.nome??p.animal.brinco,protocolo:p.protocolo,propriedadeId:p.propriedadeId,propriedadeContextoId:propriedadeId??p.propriedadeId,escopoLeituraId:propriedadeId,inicioReferencia:p.inicio,precisaoTemporal:p.precisaoTemporal,status:p.canceladaEm?"ENCERRADA":p.rodada?.status??"ABERTA",animal:p.animal,where:{id:p.id} satisfies Prisma.ParticipacaoProtocoloWhereInput};
}
type Contexto = Awaited<ReturnType<typeof contextoTx>>;
function baseSql(c:Contexto,f:ConsultaOperacao,agora:Date,aplicarEtapa=true) {
  const escopo=c.modo==="COLETIVO"?Prisma.sql`p."programacaoId"=${c.id}`:Prisma.sql`p.id=${c.id}`;
  const busca=f.busca?Prisma.sql`AND (strpos(lower(a.brinco),lower(${f.busca}))>0 OR strpos(lower(coalesce(a.nome,'')),lower(${f.busca}))>0)`:Prisma.empty;
  const etapa=aplicarEtapa&&f.etapaId?Prisma.sql`AND t."etapaId"=${f.etapaId}`:Prisma.empty;
  return Prisma.sql`WITH tarefas AS (SELECT t.id,p."animalId",t."etapaId",t."previstaEm",t."precisaoTemporal",t."previsaoPendente",${sqlDemandaPendenteTarefa()} AS "acompanhamentoPendente",${sqlSituacaoOperacional(agora)} AS situacao FROM pecuaria."TarefaProtocolo" t JOIN pecuaria."ParticipacaoProtocolo" p ON p.id=t."participacaoId" JOIN pecuaria."Animal" a ON a.id=p."animalId" WHERE ${escopo} AND ${sqlTarefaNoEscopoOperacao(c.escopoLeituraId)} ${busca} ${etapa})`;
}
function filtroSituacao(f:ConsultaOperacao,agora:Date) {
  if(f.situacao==="PENDENTES") return Prisma.sql`(situacao IN (${Prisma.join(pendentes)}) OR "acompanhamentoPendente")`;
  if(f.situacao==="ACOMPANHAMENTO_PENDENTE") return Prisma.sql`"acompanhamentoPendente"`;
  if(f.situacao==="ATRASADAS") return sqlAtrasoOperacional(agora);
  return f.situacao?Prisma.sql`situacao=${f.situacao}`:Prisma.sql`true`;
}
export function contagensOperacao(linhas:Array<{situacao:string;total:bigint|number;atrasadas:bigint|number}>):ContagensOperacao {
  const n=(s:string)=>Number(linhas.find(l=>l.situacao===s)?.total??0);
  return {total:linhas.reduce((s,l)=>s+Number(l.total),0),atendidos:n("ATENDIDO"),pendentes:pendentes.reduce((s,p)=>s+n(p),0),atrasadas:linhas.reduce((s,l)=>s+Number(l.atrasadas),0),naoAtendidos:n("NAO_ATENDIDO"),adiados:n("ADIADO"),semRegistro:n("SEM_REGISTRO"),previstos:n("PREVISTO"),regularizacoes:n("REGULARIZACAO_PENDENTE"),encerradas:n("ENCERRADO")+n("DISPENSADO")+n("RETIRADO")};
}
async function contarTx(tx:Tx,c:Contexto,f:ConsultaOperacao,agora:Date) {
  const linhas=await tx.$queryRaw<Array<{situacao:string;total:bigint;atrasadas:bigint}>>(Prisma.sql`${baseSql(c,f,agora)} SELECT situacao,count(*) AS total,count(*) FILTER(WHERE ${sqlAtrasoOperacional(agora)}) AS atrasadas FROM tarefas GROUP BY situacao`);
  const operacionais=contagensOperacao(linhas);
  const [clinico]=await tx.$queryRaw<Array<{animaisPendentes:bigint;acompanhamentosPendentes:bigint}>>(Prisma.sql`${baseSql(c,f,agora)} SELECT count(DISTINCT "animalId") FILTER(WHERE situacao IN (${Prisma.join(pendentes)}) OR "acompanhamentoPendente") AS "animaisPendentes",count(*) FILTER(WHERE "acompanhamentoPendente") AS "acompanhamentosPendentes" FROM tarefas`);
  const animaisPendentes=Number(clinico?.animaisPendentes??0);
  return {...operacionais,pendentes:animaisPendentes,pendenciasOperacionais:operacionais.pendentes,animaisPendentes,acompanhamentosPendentes:Number(clinico?.acompanhamentosPendentes??0)};
}
const leitura=<T>(fn:(tx:Tx)=>Promise<T>)=>prisma.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
export async function obterCabecalhoOperacao(contexto:ContextoOperacao,propriedadeId:number|null,_usuario?:UsuarioOperacao):Promise<CabecalhoOperacao> {
  return leitura(async tx=>{const c=await contextoTx(tx,contexto,propriedadeId);const {where,escopoLeituraId,...campos}=c;return {...campos,podeEditarValores:podeVerValoresFinanceiros(_usuario??null),participantesTotal:c.modo==="INDIVIDUAL"?1:await tx.participacaoProtocolo.count({where:c.where}),tipo:c.protocolo.tipo,inicioReferencia:c.inicioReferencia.toISOString(),contagens:await contarTx(tx,c,consultaOperacaoSchema.parse({}),new Date())};});
}
export async function listarEtapasOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao,usuario:UsuarioOperacao = null) {
  const f=consultaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{const c=await contextoTx(tx,contexto,propriedadeId);const acompanhamento={OR:["DIAGNOSTICO","RECONFIRMACAO","SEXAGEM"].map(tipo=>({AND:[{configuracao:{path:["tipo"],equals:"AVALIACAO"}},{configuracao:{path:["planoAvaliacao","tipo"],equals:tipo}}]}))} satisfies Prisma.EtapaProtocoloWhereInput;const where={protocoloId:c.protocolo.id,...(c.protocolo.tipo==="REPRODUTIVO"&&f.fase?f.fase==="RESULTADOS"?{AND:[acompanhamento]}:{NOT:acompanhamento}:{}),...(f.momentoId?{momentoId:f.momentoId==="SEM_MOMENTO"?null:f.momentoId}:{})};const total=await tx.etapaProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);const agora=new Date();
    const etapas=await tx.etapaProtocolo.findMany({where,include:{momento:true,produto:{select:{nome:true}},tipoExame:{select:{nome:true}}},orderBy:[{ordem:"asc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    const itens=await Promise.all(etapas.map(async e=>{
      const dependeDaTentativa=referenciaDiagnosticoPendente(e.configuracao,true);
      const previsao=await tx.tarefaProtocolo.findFirst({where:{etapaId:e.id,execucao:c.where,...(dependeDaTentativa?{previsaoPendente:false}:{}),AND:[tarefaNoEscopoOperacao(c.escopoLeituraId)]},select:{previstaPara:true,precisaoTemporal:true,parametros:true},orderBy:[{previstaPara:"asc"},{id:"asc"}]});return {id:e.id,momento:e.momento,configuracao:e.configuracao,nome:nomeEtapaOperacao(e,previsao?.parametros),ordem:e.ordem,tipo:e.tipo,diaRelativo:e.diaRelativo,unidadeIntervalo:e.unidadeIntervalo,previstaPara:previsao?.previstaPara.toISOString()??null,precisaoTemporal:previsao?.precisaoTemporal??null,contagens:await contarTx(tx,c,{...f,etapaId:e.id},agora)};}));
    return {itens:mascararReferenciasModelo(itens,c.protocolo.tipo!=="REPRODUTIVO" || podeVerValoresFinanceiros(usuario)),total,pagina,porPagina:f.porPagina};});
}
const includeTarefa={demandaAcompanhamento:{select:{id:true,estado:true,finalidade:true,previstaPara:true,versao:true,exameResolucaoId:true,decisaoOperacional:true}},execucao:{include:{animal:{select:animalSelect},protocolo:{select:protocoloSelect}}},etapa:true,aplicacoes:{where:{status:"VALIDO"},take:1,orderBy:{id:"asc"},select:{id:true,status:true,data:true,aplicadaEm:true,dose:true,unidadeDose:true,nomeProdutoAplicado:true,propriedadeId:true}},exames:{where:{status:"VALIDO"},take:1,orderBy:{id:"asc"},select:{id:true,status:true,data:true,propriedadeId:true,formatoSnapshot:true,realizacao:true,resultados:{where:{vigente:true,campo:{in:["CONCLUSAO_GESTACIONAL","SEXO_FETAL"]}},select:{campo:true,valor:true}},interpretacao:{select:{id:true,decisaoIatf:true,resultadoAptidao:true,retornoAptidaoEm:true}}}},tentativas:{where:{status:"VALIDO"},take:1,orderBy:{id:"asc"},select:{id:true,status:true,data:true,propriedadeId:true}},manejos:{where:{status:"VALIDO"},take:1,orderBy:{id:"asc"},select:{id:true,status:true,data:true,realizadaEm:true,propriedadeId:true,tipo:true}},vinculos:{where:{estado:"ATUAL"},take:1,include:{aplicacao:{select:{id:true,status:true,data:true,aplicadaEm:true,dose:true,unidadeDose:true,nomeProdutoAplicado:true,propriedadeId:true}},exame:{select:{id:true,status:true,data:true,propriedadeId:true,formatoSnapshot:true,realizacao:true,resultados:{where:{vigente:true,campo:{in:["CONCLUSAO_GESTACIONAL","SEXO_FETAL"]}},select:{campo:true,valor:true}},interpretacao:{select:{id:true,decisaoIatf:true,resultadoAptidao:true,retornoAptidaoEm:true}}}},tentativa:{select:{id:true,status:true,data:true,propriedadeId:true}},manejo:{select:{id:true,status:true,data:true,realizadaEm:true,propriedadeId:true,tipo:true}}}},eventos:{where:{tipo:{not:"RETIFICACAO_JUSTIFICATIVA"}},orderBy:[{registradoEm:"desc"},{id:"desc"}],take:1,include:{retificacoes:{orderBy:[{registradoEm:"desc"},{id:"desc"}],take:1}}}} satisfies Prisma.TarefaProtocoloInclude;
export async function listarTarefasOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao,usuario:UsuarioOperacao) {
  const f=consultaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{const c=await contextoTx(tx,contexto,propriedadeId);if(f.etapaId&&!await tx.etapaProtocolo.findFirst({where:{id:f.etapaId,protocoloId:c.protocolo.id},select:{id:true}}))throw new RebanhoError("NAO_ENCONTRADO","Etapa não pertence à versão deste protocolo");
    const agora=new Date();const base=baseSql(c,f,agora);const predicado=filtroSituacao(f,agora);const [contagem]=await tx.$queryRaw<Array<{total:bigint}>>(Prisma.sql`${base} SELECT count(*) AS total FROM tarefas WHERE ${predicado}`);const total=Number(contagem?.total??0);const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const ids=await tx.$queryRaw<Array<{id:string;situacao:SituacaoOperacional;acompanhamentoPendente:boolean}>>(Prisma.sql`${base} SELECT id,situacao,"acompanhamentoPendente" FROM tarefas WHERE ${predicado} ORDER BY "previstaEm",id OFFSET ${(pagina-1)*f.porPagina} LIMIT ${f.porPagina}`);
    const tarefas=await tx.tarefaProtocolo.findMany({where:{id:{in:ids.map(i=>i.id)}},include:includeTarefa});
    const origensRegularizacao=await tx.tarefaProtocolo.findMany({where:{id:{in:ids.map(i=>i.id)}},select:{id:true,vinculos:vinculoRegularizacaoSelect,execucao:{select:{propriedadeId:true}}}});
    const escrever=!!usuario&&temPermissao(usuario,"lancar");
    const itens=ids.map(i=>{const t=tarefas.find(t=>t.id===i.id)!;const regularizacao=contextoRegularizacaoOperacao(origensRegularizacao.find(o=>o.id===t.id)??{execucao:{propriedadeId:t.execucao.propriedadeId}},propriedadeId);const bruto=t.vinculos[0]??(t.manejos[0]?{manejo:t.manejos[0],manejoId:t.manejos[0].id,aplicacao:null,aplicacaoId:null,exame:null,exameId:null,tentativa:null,tentativaId:null,origem:"EXECUCAO"}:t.aplicacoes[0]?{aplicacao:t.aplicacoes[0],aplicacaoId:t.aplicacoes[0].id,exame:null,exameId:null,tentativa:null,tentativaId:null,origem:"EXECUCAO"}:t.exames[0]?{aplicacao:null,aplicacaoId:null,exame:t.exames[0],exameId:t.exames[0].id,tentativa:null,tentativaId:null,origem:"EXECUCAO"}:t.tentativas[0]?{aplicacao:null,aplicacaoId:null,exame:null,exameId:null,tentativa:t.tentativas[0],tentativaId:t.tentativas[0].id,origem:"EXECUCAO"}:undefined);const v=bruto&&[bruto.aplicacao,bruto.exame,bruto.tentativa,"manejo" in bruto?bruto.manejo:null].some(f=>f&&(propriedadeId==null||f.propriedadeId===propriedadeId))?bruto:undefined;const manejo=v&&"manejo" in v?v.manejo:null;const vinculoAtual:VinculoAtualOperacao|null=manejo?{tipo:"MANEJO",id:manejo.id,origem:v!.origem}:v?.aplicacao?{tipo:"APLICACAO",id:v.aplicacao.id,origem:v.origem}:v?.exame?{tipo:"EXAME",id:v.exame.id,origem:v.origem}:v?.tentativa?{tipo:"TENTATIVA",id:v.tentativa.id,origem:v.origem}:null;const realizadaEm=t.realizadaEm??manejo?.realizadaEm??manejo?.data??v?.aplicacao?.aplicadaEm??v?.aplicacao?.data??v?.exame?.data??v?.tentativa?.data??null;const evento=ultimoEventoOperacional(t.eventos.flatMap(e=>[e,...e.retificacoes]));const config=t.etapa.configuracao&&typeof t.etapa.configuracao==="object"&&!Array.isArray(t.etapa.configuracao)?t.etapa.configuracao:{};const aberto=!demandaDispensada(t.demandaAcompanhamento??{})&&(propriedadeId==null||propriedadeId===t.execucao.propriedadeId)&&["NAO_ATENDIDO","SEM_REGISTRO","ADIADO","PREVISTO"].includes(i.situacao)&&c.status==="ABERTA";
      const revisaoRetroativa=revisaoAutomacaoRetroativa(t.historicoRegularizacao);
      const acompanhamento=t.demandaAcompanhamento?projetarAgendaDemanda(t.demandaAcompanhamento):null;
      const dataPendente=referenciaDiagnosticoPendente(config,t.previsaoPendente);
      const previstaPara=dataPendente?null:t.previstaPara;
      const previsaoOriginal=dataPendente?null:t.previsaoOriginal;
      const parametros=dataPendente?ocultarDataPendenteDiagnostico(t.parametros):t.parametros;
      const tarefaOrigem={revisaoAutomacaoRetroativa:revisaoRetroativa,id:t.id,...regularizacao,etapaId:t.etapaId,execucaoId:t.execucaoId,parametros,previstaPara,previstaEm:previstaPara,previsaoOriginal,precisaoTemporal:t.precisaoTemporal,precisaoRealizacao:t.precisaoRealizacao,previsaoPendente:t.previsaoPendente,realizadaEm,dispensadaEm:t.dispensadaEm,regularizacaoPendente:t.regularizacaoPendente,historicoRegularizacao:Array.isArray(t.historicoRegularizacao)?t.historicoRegularizacao.slice(-1).map(e=>e&&typeof e==="object"&&!Array.isArray(e)?{acao:e.acao,destinoConsumo:e.destinoConsumo}:{}):[],acompanhamento,nome:t.nomeSnapshot??t.etapa.nome,tipo:typeof config.tipo==="string"?config.tipo:t.etapa.tipo,status:i.situacao==="ATENDIDO"?"REALIZADA":i.situacao==="DISPENSADO"?"DISPENSADA":i.situacao==="ENCERRADO"?"ENCERRADA_SEM_SUBSTITUICAO":i.situacao==="REGULARIZACAO_PENDENTE"?i.situacao:"PENDENTE",planejadoSnapshot:parametros,realizadoSnapshot:t.realizadoSnapshot,aplicacaoId:v?.aplicacaoId??null,avaliacaoId:v?.exame?.interpretacao?.id??null,tentativaId:v?.tentativaId??null,fatoId:vinculoAtual?.id??null,manejoId:manejo?.id??null,manejos:manejo?[manejo]:[],aplicacoes:v?.aplicacao?[v.aplicacao]:[],exames:v?.exame?[v.exame]:[],execucao:{id:t.execucao.id,animalId:t.execucao.animalId,propriedadeId:t.execucao.propriedadeId,canceladaEm:t.execucao.canceladaEm,origemCalendario:t.execucao.origemCalendario,inicioEfetivo:t.execucao.inicioEfetivo,animal:t.execucao.animal,protocolo:t.execucao.protocolo}};
      return {revisaoAutomacaoRetroativa:revisaoRetroativa,id:t.id,...regularizacao,atrasada:tarefaOperacionalAtrasada({...t,vinculos:t.vinculos},agora),tarefaId:t.id,participacaoId:t.execucaoId,etapaId:t.etapaId,animal:t.execucao.animal,propriedadeId:t.execucao.propriedadeId,situacao:i.situacao,previstaPara,previsaoOriginal,previsaoIndividual:!!previstaPara&&!!previsaoOriginal&&previsaoOriginal.getTime()!==previstaPara.getTime(),precisaoTemporal:t.precisaoTemporal,realizadaEm,precisaoRealizacao:t.precisaoRealizacao,previsaoPendente:t.previsaoPendente,resultadoProcedimento:v?.exame?{realizacao:v.exame.realizacao,resultados:v.exame.resultados,decisaoIatf:v.exame.interpretacao?.decisaoIatf??null,resultadoAptidao:v.exame.interpretacao?.resultadoAptidao??null,retornoAptidaoEm:v.exame.interpretacao?.retornoAptidaoEm??null}:null,acompanhamento,acompanhamentoPendente:i.acompanhamentoPendente&&!demandaDispensada(t.demandaAcompanhamento??{}),ultimoEvento:evento?{id:evento.id,tipo:evento.tipo,motivo:evento.motivo,ocorridaEm:evento.ocorridaEm}:null,vinculoAtual,acoes:{reavaliar:escrever&&c.status==="ABERTA"&&!t.execucao.canceladaEm&&(propriedadeId==null||propriedadeId===t.execucao.propriedadeId)&&config.tipo==="AVALIACAO"&&acompanhamento?.estado==="PENDENTE"&&i.situacao==="ATENDIDO",atender:escrever&&aberto&&!dataPendente,justificar:escrever&&aberto,adiar:escrever&&aberto&&!dataPendente,retificar:escrever&&(propriedadeId==null||propriedadeId===t.execucao.propriedadeId)&&!!evento,regularizar:escrever&&regularizacao.propriedadeRegularizacaoId!=null&&i.situacao==="REGULARIZACAO_PENDENTE"},tarefaOrigem};});
    return {itens:mascararReferenciasModelo(itens,c.protocolo.tipo!=="REPRODUTIVO" || podeVerValoresFinanceiros(usuario)),total,pagina,porPagina:f.porPagina,resumo:await contarTx(tx,c,f,agora)};});
}
export async function listarEventosTarefaOperacao(tarefaId:string,propriedadeId:number|null,consulta:ConsultaOperacao) {
  const f=consultaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{const tarefa=await tx.tarefaProtocolo.findFirst({where:{id:tarefaId,AND:[tarefaNoEscopoOperacao(propriedadeId)]},select:{id:true}});if(!tarefa)throw new RebanhoError("NAO_ENCONTRADO","Tarefa não encontrada neste sítio");
    const where={tarefaId};const total=await tx.eventoTarefaProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);const itens=await tx.eventoTarefaProtocolo.findMany({where,orderBy:[{registradoEm:"desc"},{id:"desc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});return {itens,total,pagina,porPagina:f.porPagina};});
}
async function custosIntegraisOperacaoTx(tx:Tx,c:Contexto,propriedadeId:number|null,usuario:UsuarioOperacao) {
    // O serviço existente já calcula o conjunto integral. Este limite é interno;
    // ordenamos e recortamos antes de construir o único DTO público, limitado a dez.
    const filtro={...(c.modo==="COLETIVO"?{programacaoId:c.id}:{participacaoId:c.id}),pagina:1,limite:Number.MAX_SAFE_INTEGER};
    const sitios=propriedadeId!=null?[propriedadeId]:(await tx.$queryRaw<Array<{id:number}>>(Prisma.sql`${baseSql(c,consultaOperacaoSchema.parse({}),new Date())}
      SELECT DISTINCT id FROM (
        SELECT p."propriedadeId" AS id FROM pecuaria."ParticipacaoProtocolo" p JOIN pecuaria."TarefaProtocolo" t ON t."participacaoId"=p.id JOIN tarefas s ON s.id=t.id
        UNION SELECT f."propriedadeId" FROM pecuaria."AplicacaoProduto" f JOIN tarefas s ON s.id=f."tarefaId"
        UNION SELECT f."propriedadeId" FROM pecuaria."ExameAnimal" f JOIN tarefas s ON s.id=f."tarefaId"
        UNION SELECT f."propriedadeId" FROM pecuaria."TentativaReprodutiva" f JOIN tarefas s ON s.id=f."tarefaId"
        UNION SELECT f."propriedadeId" FROM pecuaria."ManejoAnimal" f JOIN tarefas s ON s.id=f."tarefaId"
        UNION SELECT f."propriedadeId" FROM pecuaria."AplicacaoProduto" f JOIN pecuaria."VinculoTarefaProtocolo" v ON v."aplicacaoId"=f.id JOIN tarefas s ON s.id=v."tarefaId"
        UNION SELECT f."propriedadeId" FROM pecuaria."ExameAnimal" f JOIN pecuaria."VinculoTarefaProtocolo" v ON v."exameId"=f.id JOIN tarefas s ON s.id=v."tarefaId"
        UNION SELECT f."propriedadeId" FROM pecuaria."TentativaReprodutiva" f JOIN pecuaria."VinculoTarefaProtocolo" v ON v."tentativaId"=f.id JOIN tarefas s ON s.id=v."tarefaId"
      ) sitios WHERE id IS NOT NULL ORDER BY id`)).map(s=>s.id);
    if(!sitios.length&&c.propriedadeId!=null)sitios.push(c.propriedadeId);
    const porSitio=await Promise.all(sitios.map(sitio=>consultarCustosTx(tx,sitio,filtro,true,podeVerValoresFinanceiros(usuario))));
    return consolidarCustos(porSitio.flatMap(r=>r.componentes.map(componente=>({...componente,valor:componente.valor==null?null:new Prisma.Decimal(componente.valor)}))),podeVerValoresFinanceiros(usuario));
}
export async function listarProcedimentosOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao,usuario:UsuarioOperacao) {
  const f=consultaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{const c=await contextoTx(tx,contexto,propriedadeId);if(!podeConsultarCustosPecuaria(usuario))throw new RebanhoError("NAO_ENCONTRADO","Custos não disponíveis neste sítio");
    if(f.situacao||f.etapaId)throw new RebanhoError("VALIDACAO","Filtro de tarefa não se aplica aos procedimentos");
    const custos=await custosIntegraisOperacaoTx(tx,c,propriedadeId,usuario);
    const grupos=new Map<string,typeof custos.componentes>();
    for(const componente of custos.componentes){const chave=`${componente.tipoFonte}:${componente.fonteId}`;const itens=grupos.get(chave)??[];itens.push(componente);grupos.set(chave,itens);}
    const procedimentos=[...grupos.entries()].map(([chave,componentes])=>{
      const resumo=consolidarCustos(componentes.map(c=>({...c,valor:c.valor==null?null:new Prisma.Decimal(c.valor)})),podeVerValoresFinanceiros(usuario));
      const {origemId:_origem,natureza:_natureza,...base}=componentes[0];
      return {...base,chave,valor:resumo.totalConhecido,situacao:resumo.situacao,componentesPendentes:resumo.componentesPendentes,componentes:componentes.map(({origemId,...c})=>({...c,origemId:podeVerValoresFinanceiros(usuario)?origemId:null}))};
    }).filter(c=>!f.busca||c.descricao.toLocaleLowerCase("pt-BR").includes(f.busca.toLocaleLowerCase("pt-BR"))).sort((a,b)=>b.data.localeCompare(a.data)||a.chave.localeCompare(b.chave));
    const total=procedimentos.length;const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const produtos=await produtosUtilizadosTx(tx,custos.componentes,podeVerValoresFinanceiros(usuario));
    const produtosPagina=paginaOperacao(produtos.length,f.produtosPagina ?? 1,f.porPagina);
    return {produtosUtilizados:{itens:produtos.slice((produtosPagina-1)*f.porPagina,produtosPagina*f.porPagina),pagina:produtosPagina,porPagina:f.porPagina,total:produtos.length},itens:procedimentos.slice((pagina-1)*f.porPagina,pagina*f.porPagina),total,pagina,porPagina:f.porPagina,resumo:{rotulo:custos.rotulo,cobertura:custos.cobertura,situacao:custos.situacao,totalConhecido:custos.totalConhecido,componentesPendentes:custos.componentesPendentes,limitacoes:custos.limitacoes},estimativa:podeVerValoresFinanceiros(usuario)&&c.propriedadeContextoId!=null?await estimarProtocoloTx(tx,c.propriedadeContextoId,c.where,tarefaNoEscopoOperacao(c.escopoLeituraId),f.referenciasPagina??1):{situacao:"NAO_APURADO",total:null,totalConhecido:null,componentesConhecidos:0,componentesPendentes:0,referencia:podeVerValoresFinanceiros(usuario)?"Sítio de referência não informado":"Valores não disponíveis para este acesso",limitacoes:[]}};});
}

/** Agenda do contexto agrupada no servidor; nunca agrega somente a página de animais. */
export async function listarAgendaEtapasOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao) {
  const f=consultaOperacaoSchema.parse(consulta);
  if(f.situacao==="ATRASADAS"||f.situacao==="ACOMPANHAMENTO_PENDENTE")throw new RebanhoError("VALIDACAO","Use a consulta de tarefas para filtrar atraso ou acompanhamento clínico");
  return leitura(async tx=>{
    const c=await contextoTx(tx,contexto,propriedadeId);
    const linhas=await tx.$queryRaw<Array<{id:string;animalId:string;situacao:string}>>(Prisma.sql`${baseSql(c,f,new Date())} SELECT id,"animalId",situacao FROM tarefas`);
    const situacoes=new Map(linhas.map(t=>[t.id,t.situacao]));
    const tarefas=await tx.tarefaProtocolo.findMany({where:{id:{in:linhas.map(t=>t.id)}},select:{id:true,etapaId:true,previstaPara:true,previsaoPendente:true,precisaoTemporal:true,execucao:{select:{animalId:true}},etapa:{select:{nome:true,ordem:true,momento:true,configuracao:true}}}});
    const noCalendario=tarefas.filter(t=>!referenciaDiagnosticoPendente(t.etapa.configuracao,t.previsaoPendente));
    const grupos=agruparAgendaEtapas(noCalendario.map(t=>({id:t.id,etapaId:t.etapaId,momentoId:t.etapa.momento?.id??null,nome:t.etapa.momento?.nome??t.etapa.nome,ordem:t.etapa.momento?.ordem??t.etapa.ordem,animalId:t.execucao.animalId,previstaPara:t.previstaPara,precisaoTemporal:t.precisaoTemporal,fusoHorario:t.etapa.momento?.fusoHorario??null,situacao:situacoes.get(t.id)!})))
      .filter(g=>(!f.momentoId||(f.momentoId==="SEM_MOMENTO"?g.momentoId==null:g.momentoId===f.momentoId))&&(!f.situacao||(f.situacao==="PENDENTES"?g.pendentes>0:(g.contagens[f.situacao]??0)>0)));
    const total=grupos.length;const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    return {itens:grupos.slice((pagina-1)*f.porPagina,pagina*f.porPagina),total,pagina,porPagina:f.porPagina};
  });
}

/** Custos por etapa visível, calculados integralmente antes da paginação. */
export async function listarCustosEtapasOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao,usuario:UsuarioOperacao) {
  const f=consultaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{
    const c=await contextoTx(tx,contexto,propriedadeId);
    if(!podeConsultarCustosPecuaria(usuario))throw new RebanhoError("NAO_ENCONTRADO","Custos não disponíveis neste sítio");
    if(f.situacao)throw new RebanhoError("VALIDACAO","Filtro de situação não se aplica aos custos por etapa");
    const custos=await custosIntegraisOperacaoTx(tx,c,propriedadeId,usuario);
    const tarefas=await tx.tarefaProtocolo.findMany({where:{execucao:c.where,AND:[tarefaNoEscopoOperacao(c.escopoLeituraId)]},select:{
      id:true,etapaId:true,execucao:{select:{animalId:true}},etapa:{select:{nome:true,ordem:true,momento:true}},
      aplicacoes:{select:{id:true}},tentativas:{select:{id:true}},exames:{select:{id:true}},manejos:{select:{id:true}},
      vinculos:{select:{aplicacaoId:true,tentativaId:true,exameId:true,manejoId:true}},
    }});
    const situacoes=await tx.$queryRaw<Array<{id:string;situacao:string}>>(Prisma.sql`${baseSql(c,consultaOperacaoSchema.parse({}),new Date())} SELECT id,situacao FROM tarefas`);
    const atendidas=new Set(situacoes.filter(t=>t.situacao==="ATENDIDO").map(t=>t.id));
    const grupos=agruparCustosEtapas(tarefas.map(t=>({etapaId:t.etapaId,momentoId:t.etapa.momento?.id??null,nome:t.etapa.momento?.nome??t.etapa.nome,ordem:t.etapa.momento?.ordem??t.etapa.ordem,animalId:t.execucao.animalId,atendida:atendidas.has(t.id),fontes:[
      ...t.aplicacoes.map(f=>`APLICACAO:${f.id}`),...t.tentativas.map(f=>`TENTATIVA:${f.id}`),...t.exames.map(f=>`EXAME:${f.id}`),...t.manejos.map(f=>`MANEJO:${f.id}`),
      ...t.vinculos.flatMap(v=>[v.aplicacaoId?`APLICACAO:${v.aplicacaoId}`:null,v.tentativaId?`TENTATIVA:${v.tentativaId}`:null,v.exameId?`EXAME:${v.exameId}`:null,v.manejoId?`MANEJO:${v.manejoId}`:null].filter((id):id is string=>id!=null)),
    ]})),custos.componentes.map(c=>({...c,valor:c.valor==null?null:new Prisma.Decimal(c.valor)})),podeVerValoresFinanceiros(usuario));
    const filtrados=grupos.filter(g=>(!f.busca||g.nome.toLocaleLowerCase("pt-BR").includes(f.busca.toLocaleLowerCase("pt-BR")))&&(!f.etapaId||g.etapaIds.includes(f.etapaId))&&(!f.momentoId||(f.momentoId==="SEM_MOMENTO"?g.momentoId==null:g.momentoId===f.momentoId)));
    const total=filtrados.length;const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const {componentes:_componentes,...resumo}=custos;
    return {itens:filtrados.slice((pagina-1)*f.porPagina,pagina*f.porPagina),total,pagina,porPagina:f.porPagina,resumo};
  });
}

export async function preverParticipacaoIndividual(entrada:unknown) {
  const {previaParticipacaoIndividualSchema}=await import("./operacao.schemas.js");
  const {deslocarCalendario}=await import("./calendario.calc.js");
  const input=previaParticipacaoIndividualSchema.parse(entrada);
  return leitura(async tx=>{
    const protocolo=await tx.protocolo.findFirst({where:{id:input.protocoloId,tipo:input.tipo,ativo:true,publicadoEm:{not:null}},select:protocoloSelect});
    if(!protocolo)throw new RebanhoError("NAO_ENCONTRADO","Versão publicada não encontrada");
    const animal=await tx.animal.findFirst({where:{id:input.animalId,localizacoes:{some:{propriedadeId:input.propriedadeId,ate:null}},baixas:{none:{estornadaEm:null}}},select:animalSelect});
    if(!animal)throw new RebanhoError("NAO_ENCONTRADO","Animal não encontrado neste sítio");
    const total=await tx.etapaProtocolo.count({where:{protocoloId:protocolo.id}});const pagina=paginaOperacao(total,input.pagina,input.porPagina);const etapas=await tx.etapaProtocolo.findMany({where:{protocoloId:protocolo.id},orderBy:[{ordem:"asc"},{id:"asc"}],skip:(pagina-1)*input.porPagina,take:input.porPagina});
    const inicio=new Date(input.inicioReferencia);const precisao=input.inicioReferencia.length===10?"DIA" as const:"HORA" as const;
    return {tipo:input.tipo,modo:"INDIVIDUAL" as const,protocolo,animal,propriedadeId:input.propriedadeId,inicioReferencia:input.inicioReferencia,precisaoTemporal:precisao,itens:etapas.map(e=>{const config=e.configuracao as Record<string,unknown>;const referenciaPrazo = config?.referenciaPrazoDiagnostico === true ? "TENTATIVA" as const
      : config?.referenciaPrazoReconfirmacao === true ? "GESTACAO" as const : null;
      const dependente = referenciaPrazo != null;const previsaoPendente=dependente||precisao==="DIA"&&(e.unidadeIntervalo==="HORAS"||!Number.isInteger(e.diaRelativo));return{id:e.id,nome:e.nome,tipo:e.tipo,ordem:e.ordem,previstaPara:previsaoPendente?null:deslocarCalendario(inicio,e.diaRelativo,e.unidadeIntervalo==="HORAS"?"HORAS":"DIAS",precisao).toISOString(),precisaoTemporal:dependente?"DIA" as const:precisao,referenciaPrazo,previsaoPendente};}),total,pagina,porPagina:input.porPagina,avisos:["A prévia não inscreve o animal. Elegibilidade e disponibilidade serão conferidas ao confirmar."]};
  });
}

export async function listarParticipacoesOperacao(propriedadeId:number|null,consulta:import("./operacao.schemas.js").ListaOperacao) {
  const {listaOperacaoSchema}=await import("./operacao.schemas.js");const f=listaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{const where:Prisma.ParticipacaoProtocoloWhereInput={rodadaId:f.programacaoId??null,AND:[participacaoNoEscopoOperacao(propriedadeId)],...(f.tipo?{protocolo:{tipo:f.tipo}}:{}),...(f.animalId?{animalId:f.animalId}:{}),...(f.busca?{animal:{OR:[{brinco:{contains:f.busca,mode:"insensitive"}},{nome:{contains:f.busca,mode:"insensitive"}}]}}:{})};
    const total=await tx.participacaoProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);const participacoes=await tx.participacaoProtocolo.findMany({where,select:{id:true},orderBy:[{inicio:"desc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    const itens=await Promise.all(participacoes.map(async p=>{const c=await contextoTx(tx,{participacaoId:p.id},propriedadeId);const {where,escopoLeituraId,...campos}=c;return {...campos,participantesTotal:c.modo==="INDIVIDUAL"?1:await tx.participacaoProtocolo.count({where:c.where}),tipo:c.protocolo.tipo,inicioReferencia:c.inicioReferencia.toISOString(),contagens:await contarTx(tx,c,consultaOperacaoSchema.parse({}),new Date())};}));
    return{itens,total,pagina,porPagina:f.porPagina};});
}
/** Reprodutivas abertas sem etapa, correção ou acompanhamento pendente. A conclusão é lida dos fatos:
 *  o status continua ABERTA, para que corrigir ou anular uma etapa devolva o grupo aos ativos. */
async function idsProgramacoesConcluidasTx(tx:Tx,propriedadeId:number|null) {
  const linhas=await tx.$queryRaw<Array<{id:string}>>(Prisma.sql`WITH tarefas AS (SELECT g.id AS "programacaoId",${sqlDemandaPendenteTarefa()} AS "acompanhamentoPendente",${sqlSituacaoOperacional(new Date())} AS situacao FROM pecuaria."TarefaProtocolo" t JOIN pecuaria."ParticipacaoProtocolo" p ON p.id=t."participacaoId" JOIN pecuaria."ProgramacaoProtocolo" g ON g.id=p."programacaoId" JOIN pecuaria."Protocolo" m ON m.id=g."protocoloId" WHERE g.status='ABERTA' AND m.tipo::text='REPRODUTIVO' AND ${sqlTarefaNoEscopoOperacao(propriedadeId)}) SELECT "programacaoId" AS id FROM tarefas GROUP BY "programacaoId" HAVING NOT bool_or(situacao IN (${Prisma.join([...pendentes,"PREVISTO"])}) OR "acompanhamentoPendente")`);
  return linhas.map(l=>l.id);
}
export async function listarProgramacoesOperacao(propriedadeId:number|null,consulta:import("./operacao.schemas.js").ListaOperacao) {
  const {listaOperacaoSchema}=await import("./operacao.schemas.js");const f=listaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{const concluidas=f.status&&f.tipo!=="SANITARIO"?await idsProgramacoesConcluidasTx(tx,propriedadeId):[];
    const situacao:Prisma.ProgramacaoProtocoloWhereInput=f.status==="ABERTA"?{status:"ABERTA",id:{notIn:concluidas}}:f.status==="ENCERRADA"?{OR:[{status:"ENCERRADA"},{id:{in:concluidas}}]}:{};
    const where:Prisma.ProgramacaoProtocoloWhereInput={AND:[programacaoNoEscopoOperacao(propriedadeId),situacao],...(f.tipo?{protocolo:{tipo:f.tipo}}:{}),...(f.animalId?{execucoes:{some:{animalId:f.animalId,AND:[participacaoNoEscopoOperacao(propriedadeId)]}}}:{}),...(f.busca?{OR:[{nome:{contains:f.busca,mode:"insensitive"}},{protocolo:{nome:{contains:f.busca,mode:"insensitive"}}}]}:{})};
    const total=await tx.programacaoProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);const programacoes=await tx.programacaoProtocolo.findMany({where,select:{id:true},orderBy:f.ordem==="NOME"?[{nome:"asc"},{id:"asc"}]:[{inicioReferencia:"desc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    const itens=await Promise.all(programacoes.map(async p=>{const c=await contextoTx(tx,{programacaoId:p.id},propriedadeId);const {where,escopoLeituraId,...campos}=c;return {...campos,participantesTotal:c.modo==="INDIVIDUAL"?1:await tx.participacaoProtocolo.count({where:c.where}),tipo:c.protocolo.tipo,inicioReferencia:c.inicioReferencia.toISOString(),contagens:await contarTx(tx,c,consultaOperacaoSchema.parse({}),new Date())};}));
    return{itens,total,pagina,porPagina:f.porPagina};});
}

/** Seletor operacional: somente versões publicadas e ativas, sem carregar etapas. */
export async function listarVersoesOperacao(consulta:import("./operacao.schemas.js").ConsultaVersoesOperacao) {
  const {consultaVersoesOperacaoSchema}=await import("./operacao.schemas.js");
  const f=consultaVersoesOperacaoSchema.parse(consulta);
  return leitura(async tx=>{
    const where:Prisma.ProtocoloWhereInput={tipo:f.tipo,ativo:true,publicadoEm:{not:null},...(f.busca?{nome:{contains:f.busca,mode:"insensitive"}}:{})};
    const total=await tx.protocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const itens=await tx.protocolo.findMany({where,select:protocoloSelect,orderBy:[{nome:"asc"},{versao:"desc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    return {itens,total,pagina,porPagina:f.porPagina};
  });
}

/** Participantes do coletivo, sem anexar o conjunto de tarefas de cada animal. */
export async function listarParticipantesOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao):Promise<import("./operacao.dto.js").PaginaOperacao<import("./operacao.dto.js").ParticipanteOperacao>> {
  const f=consultaOperacaoSchema.parse(consulta);
  if(f.situacao||f.etapaId)throw new RebanhoError("VALIDACAO","Filtro de tarefa não se aplica aos participantes");
  return leitura(async tx=>{
    const c=await contextoTx(tx,contexto,propriedadeId);
    if(c.modo!=="COLETIVO")throw new RebanhoError("VALIDACAO","Selecione uma programação coletiva");
    const where:Prisma.ParticipacaoProtocoloWhereInput={...c.where,...(f.busca?{animal:{OR:[{brinco:{contains:f.busca,mode:"insensitive"}},{nome:{contains:f.busca,mode:"insensitive"}}]}}:{})};
    const total=await tx.participacaoProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const participacoes=await tx.participacaoProtocolo.findMany({where,select:{id:true,animalId:true,animal:{select:animalSelect},protocolo:{select:protocoloResumoSelect},_count:contagemVinculosTentativa(propriedadeId),canceladaEm:true,motivoCancelamento:true,bloqueadaEm:true,motivoBloqueio:true,inicio:true,inicioEfetivo:true,precisaoTemporal:true,precisaoInicioEfetivo:true},orderBy:[{inicio:"asc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    return {itens:participacoes.map(p=>({id:p.id,animalId:p.animalId,animal:p.animal,encerradoEm:p.canceladaEm?.toISOString()??null,motivoEncerramento:p.motivoCancelamento,bloqueadaEm:p.bloqueadaEm?.toISOString()??null,motivoBloqueio:p.motivoBloqueio,inicioPrevisto:p.inicio.toISOString(),inicioEfetivo:p.inicioEfetivo?.toISOString()??null,precisaoTemporal:p.precisaoTemporal,precisaoInicioEfetivo:p.precisaoInicioEfetivo,...(c.protocolo.tipo==="REPRODUTIVO"?{contextoTentativa:{iaPrevista:iaPrevistaNoModelo(p.protocolo?.etapas??[]),possuiTentativaVinculada:(p._count?.tarefas??0)>0}}:{})})),total,pagina,porPagina:f.porPagina};
  });
}

/** Resumo dos vínculos coletivos da ficha, sem árvore de animais ou tarefas. */
export async function listarVinculosColetivosOperacao(propriedadeId:number|null,consulta:import("./operacao.schemas.js").ConsultaVinculosColetivosOperacao) {
  const {consultaVinculosColetivosOperacaoSchema}=await import("./operacao.schemas.js");
  const f=consultaVinculosColetivosOperacaoSchema.parse(consulta);
  return leitura(async tx=>{
    const where:Prisma.ParticipacaoProtocoloWhereInput={rodadaId:{not:null},animalId:f.animalId,...(f.participacaoId?{id:f.participacaoId}:{}),protocolo:{tipo:f.tipo},AND:[participacaoNoEscopoOperacao(propriedadeId)],...(f.busca?{OR:[{protocolo:{nome:{contains:f.busca,mode:"insensitive"}}},{rodada:{nome:{contains:f.busca,mode:"insensitive"}}}]}:{})};
    const total=await tx.participacaoProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const participacoes=await tx.participacaoProtocolo.findMany({where,select:{id:true,animalId:true,animal:{select:animalSelect},protocolo:{select:protocoloResumoSelect},_count:contagemVinculosTentativa(propriedadeId),rodada:{select:{id:true,nome:true}},inicio:true,inicioEfetivo:true,precisaoTemporal:true,precisaoInicioEfetivo:true,canceladaEm:true,motivoCancelamento:true},orderBy:[{inicio:"desc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    const itens=participacoes.map(p=>{
      if(!p.rodada)throw new RebanhoError("CONFLITO","Vínculo coletivo sem programação; atualize a consulta");
      return {id:p.id,animalId:p.animalId,animal:p.animal,protocolo:{id:p.protocolo.id,nome:p.protocolo.nome,versao:p.protocolo.versao,tipo:p.protocolo.tipo},contextoTentativa:{iaPrevista:iaPrevistaNoModelo(p.protocolo.etapas??[]),possuiTentativaVinculada:(p._count?.tarefas??0)>0},programacao:p.rodada,inicioReferencia:p.inicio.toISOString(),precisaoTemporal:p.precisaoTemporal,precisaoInicioEfetivo:p.precisaoInicioEfetivo,inicioEfetivo:p.inicioEfetivo?.toISOString()??null,encerradoEm:p.canceladaEm?.toISOString()??null,motivoEncerramento:p.motivoCancelamento,modo:"COLETIVO" as const};
    });
    return {itens,total,pagina,porPagina:f.porPagina};
  });
}

/** Vínculos atuais e históricos de um fato autorizado, sem dados clínicos ou financeiros. */
export async function listarOrigensFatoOperacao(propriedadeId:number|null,consulta:import("./operacao.schemas.js").ConsultaOrigensFatoOperacao) {
  const {consultaOrigensFatoOperacaoSchema}=await import("./operacao.schemas.js");
  const f=consultaOrigensFatoOperacaoSchema.parse(consulta);
  return leitura(async tx=>{
    const escopo={animalId:f.animalId,...(propriedadeId==null?{}:{propriedadeId})};
    const [tentativa,interpretacao,exame,aplicacao]=await Promise.all([
      tx.tentativaReprodutiva.findFirst({where:{id:f.fatoId,...escopo},select:{id:true,tarefaId:true}}),
      tx.interpretacaoReprodutiva.findFirst({where:{id:f.fatoId,exame:escopo},select:{exameId:true,exame:{select:{tarefaId:true}}}}),
      tx.exameAnimal.findFirst({where:{id:f.fatoId,...escopo},select:{id:true,tarefaId:true}}),
      tx.aplicacaoProduto.findFirst({where:{id:f.fatoId,...escopo},select:{id:true,tarefaId:true}}),
    ]);
    if(!tentativa&&!interpretacao&&!exame&&!aplicacao)throw new RebanhoError("NAO_ENCONTRADO","Fato não encontrado para este animal e sítio");
    const exameResolvidoId=interpretacao?.exameId??exame?.id;
    if(f.exameId&&f.exameId!==exameResolvidoId)throw new RebanhoError("VALIDACAO","O exame informado não corresponde ao fato consultado");
    const relacoes:Prisma.TarefaProtocoloWhereInput[]=[];
    if(tentativa)relacoes.push({vinculos:{some:{tentativaId:tentativa.id}}},...(tentativa.tarefaId?[{id:tentativa.tarefaId}]:[]));
    const tarefaExameId=interpretacao?.exame.tarefaId??exame?.tarefaId;
    if(exameResolvidoId){relacoes.push({vinculos:{some:{exameId:exameResolvidoId}}});if(tarefaExameId)relacoes.push({id:tarefaExameId});}
    if(aplicacao)relacoes.push({vinculos:{some:{aplicacaoId:aplicacao.id}}},...(aplicacao.tarefaId?[{id:aplicacao.tarefaId}]:[]));
    const where:Prisma.ParticipacaoProtocoloWhereInput={animalId:f.animalId,AND:[participacaoNoEscopoOperacao(propriedadeId),{tarefas:{some:{OR:relacoes}}}]};
    const total=await tx.participacaoProtocolo.count({where});const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const participacoes=await tx.participacaoProtocolo.findMany({where,select:{id:true,protocolo:{select:{id:true,nome:true,versao:true}},rodada:{select:{id:true,nome:true}}},orderBy:[{inicio:"desc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    return {itens:participacoes.map(p=>({protocolo:p.protocolo,programacao:p.rodada,participacaoId:p.id})),total,pagina,porPagina:f.porPagina};
  });
}

/** Momentos são agrupamentos explícitos da versão; legado sem associação não é inferido por data. */
export async function listarMomentosOperacao(contexto:ContextoOperacao,propriedadeId:number|null,consulta:ConsultaOperacao) {
  const f=consultaOperacaoSchema.parse(consulta);
  return leitura(async tx=>{
    const c=await contextoTx(tx,contexto,propriedadeId);
    const where={protocoloId:c.protocolo.id};
    const explicitos=await tx.momentoProtocolo.count({where});
    const semMomento=await tx.etapaProtocolo.count({where:{...where,momentoId:null}})>0;
    const total=explicitos+Number(semMomento);const pagina=paginaOperacao(total,f.pagina,f.porPagina);
    const itens:Array<{id:string;nome:string;ordem:number|null}>=await tx.momentoProtocolo.findMany({where,select:{id:true,nome:true,ordem:true},orderBy:[{ordem:"asc"},{id:"asc"}],skip:(pagina-1)*f.porPagina,take:f.porPagina});
    if(semMomento&&pagina===Math.max(1,Math.ceil(total/f.porPagina)))itens.push({id:"SEM_MOMENTO",nome:"Ações sem momento explícito",ordem:null});
    return{itens,total,pagina,porPagina:f.porPagina};
  });
}

export { contextoTx as obterContextoOperacaoTx };
