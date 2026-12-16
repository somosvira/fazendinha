import { carregarAgendaRetornosTx } from "./contexto-retorno.js";
import { demandaDispensada, projetarAgendaDemanda } from "./agenda-demanda.calc.js";
import { reconciliarAlertasReprodutivosAnimalTx } from "./alertas/produtor.js";
import { tarefaComPrazoHerdado } from "./prazo-tarefa.calc.js";
import { proporPrazoDaParticipacao, proporReconfirmacoesDaParticipacao } from "./prazos-protocolo.js";
import { Prisma, type DemandaAcompanhamentoReprodutivo } from "@prisma/client";
import { referenciaConclusaoReprodutiva, resultadoConclusivoPorFinalidade } from "./conclusoes-acompanhamento.calc.js";
import { prisma } from "../../../db.js";
import { auditar, RebanhoError, travarAnimais } from "../rebanho/regras.js";
import { conferirAnimalNoFato } from "../fatos.js";
import { transacaoPecuaria } from "../transacao.js";
import { hashDados, operacaoIdempotenteTx } from "./operacoes.js";
import { proporAcompanhamentos, identidadeDemandaAcompanhamento } from "./acompanhamento.calc.js";
import { consultaAcompanhamentoSchema, parametrosAcompanhamentoSchema, type CriarPoliticaAcompanhamentoInput, type PreviaAdocaoAcompanhamentoInput, type AdotarAcompanhamentoInput } from "./acompanhamento.schemas.js";
import { diaIatf } from "./horarios.calc.js";
import { TIPO_EXAME_REPRODUTIVO } from "../exames/evidencia-reprodutiva.js";

const dia=(s:string)=>new Date(`${s}T00:00:00Z`);
const texto=(d:Date)=>d.toISOString().slice(0,10);
const json=(v:unknown):Prisma.InputJsonValue=>JSON.parse(JSON.stringify(v));
function erro(message:string,campo?:string):never{throw new RebanhoError("VALIDACAO",message,campo);}
const registro = (valor: Prisma.JsonValue | undefined) => valor && typeof valor === "object" && !Array.isArray(valor) ? valor : {};

function formatoCompativel(demanda: Pick<DemandaAcompanhamentoReprodutivo, "regraSnapshot">, tipo: string | undefined, versao: Prisma.JsonValue | undefined) {
 const regra = registro(demanda.regraSnapshot);
 return (!regra.tipoExameId || regra.tipoExameId === tipo) && (!regra.tipoExameVersao || regra.tipoExameVersao === versao);
}

type OrigemDemanda = Pick<DemandaAcompanhamentoReprodutivo, "animalId" | "gestacaoId" | "finalidade" | "exameOrigemId" | "dataReferencia" | "origemAdocao">;
type ExameOrigem = {
 id: string; animalId: string; data: Date; status: string; realizacao: string;
 interpretacao: { gestacaoId: string | null } | null;
 resultados: ReadonlyArray<{ valor: Prisma.JsonValue }>;
};
const incluirExameOrigem = { interpretacao: { select: { gestacaoId: true } }, resultados: { where: { vigente: true, campo: "CONCLUSAO_GESTACIONAL" }, select: { valor: true } } } satisfies Prisma.ExameAnimalInclude;
function pendenciasOrigemDemanda(demanda: OrigemDemanda, exame: ExameOrigem | null | undefined): Array<"EXAME_ORIGEM_INVALIDO"> {
 if(demanda.origemAdocao==="PROTOCOLO")return exame?.id===demanda.exameOrigemId&&exame.animalId===demanda.animalId&&exame.status==="VALIDO"&&exame.realizacao==="REALIZADO"&&exame.data.getTime()===demanda.dataReferencia.getTime()?[]:["EXAME_ORIGEM_INVALIDO"];
 if (demanda.finalidade !== "RECONFIRMACAO" || !demanda.exameOrigemId) return [];
 const valida = exame?.id === demanda.exameOrigemId && exame.animalId === demanda.animalId
  && exame.status === "VALIDO" && exame.realizacao === "REALIZADO"
  && exame.interpretacao?.gestacaoId === demanda.gestacaoId
  && exame.data.getTime() === demanda.dataReferencia.getTime()
  && exame.resultados.some(r => r.valor === "POSITIVO");
 return valida ? [] : ["EXAME_ORIGEM_INVALIDO"];
}

export async function vincularExameDemandaTx(tx:Prisma.TransactionClient,demandaId:string,exameId:string){
 const [demanda,exame]=await Promise.all([tx.demandaAcompanhamentoReprodutivo.findUnique({where:{id:demandaId},include:{decisaoOperacional:true,exameOrigem:{include:incluirExameOrigem}}}),tx.exameAnimal.findUnique({where:{id:exameId},include:{interpretacao:true}})]);
 if(!demanda||!exame||demanda.estado!=="PENDENTE"||demandaDispensada(demanda)||demanda.animalId!==exame.animalId)erro("Demanda não está pendente para este animal", "demandaAcompanhamentoId");
 if(pendenciasOrigemDemanda(demanda,demanda.exameOrigem).length)erro("O primeiro DG que fundamentou esta demanda está inválido; regularize a evidência de origem antes de registrar sua resolução", "demandaAcompanhamentoId");
 const regra=demanda.regraSnapshot as Record<string,unknown>;
 const formato=exame.formatoSnapshot as Record<string,unknown>;
 if(!exame.finalidades.includes(demanda.finalidade)||(demanda.tentativaId?exame.interpretacao?.tentativaId!==demanda.tentativaId:demanda.gestacaoId?exame.interpretacao?.gestacaoId!==demanda.gestacaoId:demanda.origemAdocao!=="PROTOCOLO")||exame.data<demanda.dataReferencia)erro("Exame não corresponde à origem e finalidade da demanda", "demandaAcompanhamentoId");
 if(regra.tipoExameId&&(regra.tipoExameId!==exame.tipoExameId||regra.tipoExameVersao!==formato.versao))erro("Tipo ou versão de exame difere da regra congelada", "tipoExameId");
 await tx.exameAnimal.update({where:{id:exameId},data:{demandaAcompanhamentoId:demandaId}});
}

/** Vinculações explícitas usam resultados distintos de uma única realização. */
export async function vincularConclusoesExameTx(tx: Prisma.TransactionClient, exameId: string, vinculos: readonly { demandaId: string; campo: "CONCLUSAO_GESTACIONAL" | "SEXO_FETAL" | "APTIDAO_REPRODUTIVA" }[], usuarioId: number | null) {
 if(new Set(vinculos.map(v=>v.demandaId)).size!==vinculos.length || new Set(vinculos.map(v=>v.campo)).size!==vinculos.length)
  erro("Cada conclusão e cada demanda podem aparecer uma única vez", "vinculosConclusao");
 const exame=await tx.exameAnimal.findUniqueOrThrow({where:{id:exameId},include:{resultados:{where:{vigente:true}},interpretacao:true}});
 for(const v of vinculos){
  const demanda=await tx.demandaAcompanhamentoReprodutivo.findUnique({where:{id:v.demandaId},include:{decisaoOperacional:true}});
  if(!demanda||demanda.estado!=="PENDENTE"||demandaDispensada(demanda)||demanda.animalId!==exame.animalId||demanda.propriedadeOrigemId!==exame.propriedadeId)
   erro("Demanda pendente não pertence ao animal e ao sítio da avaliação", "vinculosConclusao");
  const finalidadeEsperada=v.campo==="SEXO_FETAL" ? "SEXAGEM" : v.campo==="APTIDAO_REPRODUTIVA" ? "APTIDAO_REPRODUTIVA" : null;
  if(finalidadeEsperada ? demanda.finalidade!==finalidadeEsperada : !["DIAGNOSTICO","RECONFIRMACAO"].includes(demanda.finalidade))
   erro("Conclusão não atende à finalidade selecionada", "vinculosConclusao");
  const referencia=referenciaConclusaoReprodutiva(v.campo,exame);
  if(!referencia)erro("Conclusão selecionada não foi realizada ou é inconclusiva", "vinculosConclusao");
  const valorSnapshot=referencia.fonte==="RESULTADO" ? exame.resultados.find(r=>r.id===referencia.id)!.valor : exame.interpretacao!.resultadoAptidao;
  if(valorSnapshot==null)erro("Conclusão selecionada não possui valor", "vinculosConclusao");
  const criado=await tx.vinculoConclusaoAcompanhamento.create({data:{demandaId:demanda.id,fonte:referencia.fonte,valorSnapshot:valorSnapshot as Prisma.InputJsonValue,...(referencia.fonte==="RESULTADO"?{resultadoId:referencia.id}:{interpretacaoId:referencia.id}),criadoPorId:usuarioId}});
  const salva=await tx.demandaAcompanhamentoReprodutivo.update({where:{id:demanda.id},data:{estado:"RESOLVIDA",vinculoConclusaoResolucaoId:criado.id,exameResolucaoId:null,resolvidaEm:exame.data,resolucaoSnapshot:json({exameId,referencia,data:texto(exame.data),formato:exame.formatoSnapshot}),versao:{increment:1}}});
  await auditar(tx,{entidade:"DemandaAcompanhamentoReprodutivo",entidadeId:demanda.id,animalId:exame.animalId,propriedadeId:demanda.propriedadeOrigemId,acao:"VINCULO_CONCLUSAO",usuarioId,antes:demanda,depois:salva});
 }
}

/** A evidência original permanece válida; a demanda guarda as reavaliações como outros exames. */
export async function garantirDemandaProtocoloTx(tx: Prisma.TransactionClient, tarefaId: string, exameId: string, usuarioId: number | null) {
 const existente=await tx.demandaAcompanhamentoReprodutivo.findUnique({where:{tarefaId}});
 if(existente)return existente;
 const exame=await tx.exameAnimal.findUniqueOrThrow({where:{id:exameId},include:{interpretacao:true,resultados:{where:{vigente:true,campo:"CONCLUSAO_GESTACIONAL"}}}});
 if(exame.status!=="VALIDO"||exame.realizacao!=="REALIZADO")return null;
 const tarefa=await tx.tarefaProtocolo.findUniqueOrThrow({where:{id:tarefaId},include:{etapa:true,execucao:true}});
 if(exame.tarefaId!==tarefaId||exame.animalId!==tarefa.execucao.animalId||exame.propriedadeId!==tarefa.execucao.propriedadeId||!exame.interpretacao)
  erro("Exame incompatível com a tarefa de origem", "tarefaId");
 const config=tarefa.etapa.configuracao as {tipo?:string;planoAvaliacao?:{tipo?:string}};
 const solicitada=config.tipo==="AVALIACAO" ? config.planoAvaliacao?.tipo : undefined;
 const inconclusivo=exame.resultados.some(r=>r.valor==="INCONCLUSIVO");
 const parcialSemDG=!!exame.avaliacaoContextualSnapshot && exame.finalidadePrincipal==="AVALIACAO_REPRODUTIVA"
  && exame.resultados.length===0 && (solicitada==="DIAGNOSTICO"||solicitada==="RECONFIRMACAO");
 if(!inconclusivo&&!parcialSemDG)return null;
 const finalidade=parcialSemDG ? solicitada! : exame.finalidadePrincipal??"DIAGNOSTICO";
 const origem={tentativaId:exame.interpretacao.tentativaId,gestacaoId:exame.interpretacao.gestacaoId};
 const mesmaOrigem=origem.tentativaId?{tentativaId:origem.tentativaId}:origem.gestacaoId?{gestacaoId:origem.gestacaoId}:{tarefaId};
 const demandas=await tx.demandaAcompanhamentoReprodutivo.findMany({where:{animalId:exame.animalId,finalidade,...mesmaOrigem},orderBy:[{ocorrencia:"desc"},{id:"asc"}]});
 const formato=registro(exame.formatoSnapshot);
 const pendente=demandas.find(d=>d.estado==="PENDENTE"&&!d.tarefaId&&formatoCompativel(d,exame.tipoExameId,formato.versao));
 if(pendente){
  const salva=await tx.demandaAcompanhamentoReprodutivo.update({where:{id:pendente.id},data:{tarefaId,versao:{increment:1}}});
  if(!parcialSemDG)await tx.exameAnimal.update({where:{id:exame.id},data:{demandaAcompanhamentoId:salva.id}});
  return salva;
 }
 const criada=await tx.demandaAcompanhamentoReprodutivo.create({data:{animalId:exame.animalId,propriedadeOrigemId:tarefa.execucao.propriedadeId!,
  finalidade,...origem,ocorrencia:(demandas[0]?.ocorrencia??0)+1,politicaId:null,previstaPara:null,
  tarefaId,exameOrigemId:exame.id,dataReferencia:exame.data,origemAdocao:"PROTOCOLO",regraSnapshot:json({versao:1,efeito:"ALERTA",tipoExameId:exame.tipoExameId,tipoExameVersao:formato.versao,acao:tarefa.etapa.configuracao}),criadoPorId:usuarioId}});
 if(!parcialSemDG)await tx.exameAnimal.update({where:{id:exame.id},data:{demandaAcompanhamentoId:criada.id}});
 await auditar(tx,{entidade:"DemandaAcompanhamentoReprodutivo",entidadeId:criada.id,animalId:exame.animalId,propriedadeId:tarefa.execucao.propriedadeId,acao:"REGISTRO_PROTOCOLO",usuarioId,depois:criada});
 return criada;
}

/** O vínculo externo só vale enquanto o fato conserva a evidência revista. */
export function participacaoExternaValida(t:{animalId:string;propriedadeId:number|null;data:Date;tipo:string;status:string;tarefaId:string|null;participacoesExplicitas:Array<{participacaoId:string;propriedadeId:number;snapshot:Prisma.JsonValue}>}) {
 return t.participacoesExplicitas.find(v=>{const s=registro(v.snapshot);return !t.tarefaId && t.status==="VALIDO" && v.propriedadeId===t.propriedadeId && s.propriedadeId===t.propriedadeId && s.animalId===t.animalId && s.tipo===t.tipo && s.data===texto(t.data);})?.participacaoId;
}

export function primeiroDiagnosticoPositivoTx(tx: Prisma.TransactionClient, animalId: string, gestacaoId: string, propriedadeId?: number) {
 return tx.exameAnimal.findFirst({
  where: {
   animalId, propriedadeId, status: "VALIDO", realizacao: "REALIZADO", finalidades: { has: "DIAGNOSTICO" },
   interpretacao: { gestacaoId },
   resultados: { some: { campo: "CONCLUSAO_GESTACIONAL", vigente: true, valor: { equals: "POSITIVO" } } },
  },
  orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
  select: { id: true, data: true },
 });
}

/** Consulta factual sem reprogramar a tarefa nem alterar o histórico manual. */
export async function referenciaGuiadaValidaTx(tx: Prisma.TransactionClient, tarefaId: string, animalId: string, participacaoId: string, propriedadeId: number, reconfirmacao: boolean) {
 const tentativa = await tx.tentativaReprodutiva.findFirst({where:{animalId,status:"VALIDO"},orderBy:[{data:"desc"},{ordem:"desc"}],include:{tarefa:true,participacoesExplicitas:{where:{revogadoEm:null},select:{participacaoId:true,propriedadeId:true,snapshot:true}}}});
 if (!tentativa || tentativa.propriedadeId !== propriedadeId || (tentativa.tarefa?.execucaoId ?? participacaoExternaValida(tentativa)) !== participacaoId) return false;
 if (await tx.partoAnimal.findFirst({where:{animalId,status:"VALIDO",data:{gte:tentativa.data}},select:{id:true}})) return false;
 if (!reconfirmacao) return tentativa;
 const demanda = await tx.demandaAcompanhamentoReprodutivo.findUnique({where:{tarefaId},include:{decisaoOperacional:true,exameOrigem:{include:incluirExameOrigem},gestacao:true}});
 if (!demanda || demanda.finalidade !== "RECONFIRMACAO" || demanda.ocorrencia !== 1 || demanda.estado !== "PENDENTE" || !demanda.previstaPara || demandaDispensada(demanda) || !demanda.gestacaoId || demanda.gestacao?.tentativaId !== tentativa.id || demanda.gestacao.status !== "VALIDO" || demanda.gestacao.encerradaEm || !demanda.exameOrigemId || pendenciasOrigemDemanda(demanda,demanda.exameOrigem).length || !formatoCompativel(demanda,TIPO_EXAME_REPRODUTIVO,undefined)) return false;
 const primeiro = await primeiroDiagnosticoPositivoTx(tx, animalId, demanda.gestacaoId);
 return primeiro?.id === demanda.exameOrigemId ? tentativa : false;
}

/** A tarefa segue a tentativa vigente da participação. A demanda preserva sua própria regra. */
export async function reconciliarPrevisoesDiagnosticoTx(tx: Prisma.TransactionClient, animalId: string, usuarioId: number | null) {
 const tarefas = await tx.tarefaProtocolo.findMany({
  where: { realizadaEm: null, dispensadaEm: null, regularizacaoPendente: false,
   execucao: { animalId, canceladaEm: null, OR: [{ rodadaId: null }, { rodada: { status: "ABERTA" } }] },
   etapa: { configuracao: { path: ["referenciaPrazoDiagnostico"], equals: true } },
   exames: { none: {} }, vinculos: { none: { exameId: { not: null } } },
  },
  include: { etapa: true, execucao: true, demandaAcompanhamento: { include: { decisaoOperacional: true } },
   eventos: { where: { tipo: "ADIAMENTO" }, select: { id: true }, take: 1 } },
 });
 if (!tarefas.length) return;
 const tentativa = await tx.tentativaReprodutiva.findFirst({
  where: { animalId, status: "VALIDO" }, orderBy: [{ data: "desc" }, { ordem: "desc" }],
  include: { tarefa: true, participacoesExplicitas: { where: { revogadoEm: null }, select: { participacaoId: true, propriedadeId:true, snapshot:true } } },
 });
 const parto = tentativa && await tx.partoAnimal.findFirst({ where: { animalId, status: "VALIDO", data: { gte: tentativa.data } }, select: { id: true } });
 const participacaoId = parto ? null : tentativa?.tarefa?.execucaoId ?? (tentativa ? participacaoExternaValida(tentativa) : null);
 const demandas = participacaoId && tentativa ? await tx.demandaAcompanhamentoReprodutivo.findMany({
  where: { tentativaId: tentativa.id, finalidade: "DIAGNOSTICO", ocorrencia: 1 }, include: { decisaoOperacional: true },
 }) : [];
 for (const tarefa of tarefas) {
  const participacao = tarefa.execucao;
  const config = registro(tarefa.etapa.configuracao);
  if (config.referenciaPrazoDiagnostico !== true) continue;
  const plano = registro(config.planoAvaliacao);
  const referenciaExame = registro(registro(config.referencias).exame);
  const tipoExame = typeof plano.tipoExameId === "string" ? plano.tipoExameId : TIPO_EXAME_REPRODUTIVO;
  const antiga = tarefa.demandaAcompanhamento;
  if (antiga?.origemAdocao === "PROTOCOLO") continue;
  const fato = tentativa && participacaoId === participacao.id && tentativa.propriedadeId === participacao.propriedadeId ? tentativa : null;
  const compativel = (d: DemandaAcompanhamentoReprodutivo) => d.tentativaId === fato?.id && d.finalidade === "DIAGNOSTICO" && formatoCompativel(d, tipoExame, referenciaExame.versao);
  const demanda = antiga && compativel(antiga) ? antiga : demandas.find(d => !d.tarefaId && d.estado === "PENDENTE" && d.previstaPara && !demandaDispensada(d) && compativel(d));
  const audit = { animalId, propriedadeId: participacao.propriedadeId, usuarioId };
  const atualizarVinculo = async (d: DemandaAcompanhamentoReprodutivo, tarefaId: string | null) => {
   const salva = await tx.demandaAcompanhamentoReprodutivo.update({ where: { id: d.id }, data: { tarefaId, versao: { increment: 1 } } });
   await auditar(tx, { ...audit, entidade: "DemandaAcompanhamentoReprodutivo", entidadeId: d.id, acao: "RECONCILIACAO", antes: d, depois: salva });
  };
  if (antiga && antiga !== demanda) await atualizarVinculo(antiga, null);
  if (demanda && demanda !== antiga) await atualizarVinculo(demanda, tarefa.id);
  const revisada = Array.isArray(tarefa.historicoReprogramacao) && tarefa.historicoReprogramacao.some(item => registro(item).acao === "REVISAO_REGRA_ACOMPANHAMENTO");
  if (tarefa.eventos.length || revisada || !tarefa.previsaoPendente && tarefa.previsaoOriginal && tarefa.previstaPara.getTime() !== tarefa.previsaoOriginal.getTime()) continue;

  const parametros = registro(tarefa.parametros);
  const dataTentativa = fato ? texto(fato.data) : null;
  const mesmaOrigem = fato && parametros.tentativaPrazoDiagnosticoId === fato.id && parametros.dataTentativaPrazoDiagnostico === dataTentativa;
  if ((mesmaOrigem && !tarefa.previsaoPendente) || (!fato && tarefa.previsaoPendente)) continue;
  const prazo = fato && participacao.acompanhamentoSnapshot ? proporPrazoDaParticipacao(participacao.acompanhamentoSnapshot,
   { tentativaId: fato.id, tipoTentativa: fato.tipo, data: texto(fato.data) }, participacao.id)[0] : null;
  const prevista = demanda?.previstaPara ?? (prazo?.previstaPara ? dia(prazo.previstaPara) : null);
  const previstaPara = prevista ?? dia(diaIatf(participacao.inicio, participacao.precisaoTemporal));
  const atualizada = await tx.tarefaProtocolo.update({ where: { id: tarefa.id }, data: {
   previstaPara, precisaoTemporal: "DIA", previsaoOriginal: prevista, previsaoPendente: !prevista,
   parametros: json({ ...parametros, precisaoTemporal: "DIA", previsaoPendente: !prevista,
    previstaEm: prevista ? texto(prevista) : null, previsaoOriginal: prevista ? texto(prevista) : null,
    tentativaPrazoDiagnosticoId: fato?.id ?? null, dataTentativaPrazoDiagnostico: dataTentativa }),
  } });
  await auditar(tx, { ...audit, entidade: "TarefaProtocolo", entidadeId: tarefa.id, acao: "PREVISAO_POR_TENTATIVA", antes: tarefa, depois: atualizada });
 }
}

/** A tarefa só recebe data de uma demanda baseada em DG positivo válido e na tentativa vinculada. */
export async function reconciliarPrevisoesReconfirmacaoTx(tx: Prisma.TransactionClient, animalId: string, usuarioId: number | null) {
 const tarefas = await tx.tarefaProtocolo.findMany({where:{realizadaEm:null,dispensadaEm:null,regularizacaoPendente:false,
  execucao:{animalId,canceladaEm:null,OR:[{rodadaId:null},{rodada:{status:"ABERTA"}}]},
  etapa:{configuracao:{path:["referenciaPrazoReconfirmacao"],equals:true}}, exames:{none:{}},vinculos:{none:{exameId:{not:null}}}},
  include:{etapa:true,execucao:true,demandaAcompanhamento:{include:{decisaoOperacional:true,exameOrigem:{include:incluirExameOrigem},gestacao:true}},eventos:{where:{tipo:"ADIAMENTO"},select:{id:true},take:1}}});
 if (!tarefas.length) return;
 const tentativa = await tx.tentativaReprodutiva.findFirst({where:{animalId,status:"VALIDO"},orderBy:[{data:"desc"},{ordem:"desc"}],include:{tarefa:true,participacoesExplicitas:{where:{revogadoEm:null},select:{participacaoId:true,propriedadeId:true,snapshot:true}}}});
 const parto = tentativa && await tx.partoAnimal.findFirst({where:{animalId,status:"VALIDO",data:{gte:tentativa.data}},select:{id:true}});
 const participacaoId = parto ? null : tentativa?.tarefa?.execucaoId ?? (tentativa ? participacaoExternaValida(tentativa) : null);
 const demandas = tentativa && participacaoId ? await tx.demandaAcompanhamentoReprodutivo.findMany({where:{animalId,finalidade:"RECONFIRMACAO",ocorrencia:1,OR:[{participacaoAcompanhamentoId:participacaoId},{participacaoAcompanhamentoId:null}],gestacao:{tentativaId:tentativa.id,status:"VALIDO",encerradaEm:null}},include:{decisaoOperacional:true,exameOrigem:{include:incluirExameOrigem},gestacao:true}}) : [];
 for(const tarefa of tarefas){
  const antiga=tarefa.demandaAcompanhamento;
  if(antiga?.origemAdocao==="PROTOCOLO")continue;
  const valida=(d:typeof demandas[number])=>{
   const prazo = tarefa.execucao.acompanhamentoSnapshot && d.gestacaoId ? proporReconfirmacoesDaParticipacao(tarefa.execucao.acompanhamentoSnapshot,{gestacaoId:d.gestacaoId,data:texto(d.dataReferencia)},tarefa.execucaoId).find(p=>p.origemAdocao==="MODELO"&&p.ocorrencia===1) : null;
   return participacaoId===tarefa.execucaoId && tentativa?.propriedadeId===tarefa.execucao.propriedadeId && d.gestacao?.tentativaId===tentativa.id && d.gestacao.status==="VALIDO" && !d.gestacao.encerradaEm && d.estado==="PENDENTE" && !!d.previstaPara && !demandaDispensada(d) && !!d.exameOrigemId && !pendenciasOrigemDemanda(d,d.exameOrigem).length && formatoCompativel(d,TIPO_EXAME_REPRODUTIVO,undefined) && (d.participacaoAcompanhamentoId===tarefa.execucaoId || !!prazo?.previstaPara && prazo.previstaPara===texto(d.previstaPara));
  };
  const demanda=antiga && valida(antiga) ? antiga : demandas.find(d=>!d.tarefaId&&valida(d));
  const audit={animalId,propriedadeId:tarefa.execucao.propriedadeId,usuarioId};
  for(const [d,id] of [[antiga && antiga!==demanda ? antiga : null,null],[demanda && demanda!==antiga ? demanda : null,tarefa.id]] as const) if(d){const salva=await tx.demandaAcompanhamentoReprodutivo.update({where:{id:d.id},data:{tarefaId:id,versao:{increment:1}}});await auditar(tx,{...audit,entidade:"DemandaAcompanhamentoReprodutivo",entidadeId:d.id,acao:"RECONCILIACAO",antes:d,depois:salva});}
  const revisada=Array.isArray(tarefa.historicoReprogramacao)&&tarefa.historicoReprogramacao.some(item=>registro(item).acao==="REVISAO_REGRA_ACOMPANHAMENTO");
  if(tarefa.eventos.length||revisada||!tarefa.previsaoPendente&&tarefa.previsaoOriginal&&tarefa.previstaPara.getTime()!==tarefa.previsaoOriginal.getTime())continue;
  const prevista=demanda?.previstaPara??null;
  const parametros=registro(tarefa.parametros);
  if(tarefa.previsaoPendente===!prevista && (!prevista || tarefa.previstaPara.getTime()===prevista.getTime()) && parametros.demandaPrazoReconfirmacaoId===(demanda?.id??null))continue;
  const atualizada=await tx.tarefaProtocolo.update({where:{id:tarefa.id},data:{previstaPara:prevista??dia(diaIatf(tarefa.execucao.inicio,tarefa.execucao.precisaoTemporal)),precisaoTemporal:"DIA",previsaoOriginal:prevista,previsaoPendente:!prevista,parametros:json({...parametros,precisaoTemporal:"DIA",previsaoPendente:!prevista,previstaEm:prevista?texto(prevista):null,previsaoOriginal:prevista?texto(prevista):null,demandaPrazoReconfirmacaoId:demanda?.id??null})}});
  await auditar(tx,{...audit,entidade:"TarefaProtocolo",entidadeId:tarefa.id,acao:"PREVISAO_POR_DG_POSITIVO",antes:tarefa,depois:atualizada});
 }
}

export function listarPoliticasAcompanhamento(propriedadeId:number){return prisma.politicaAcompanhamentoReprodutivo.findMany({where:{propriedadeId},orderBy:{versao:"desc"}});}
export async function validarTiposPoliticaTx(tx:Prisma.TransactionClient,parametros:import("./acompanhamento.schemas.js").ParametrosAcompanhamento){
 for(const regra of (parametros.versao===1?[...(parametros.diagnostico?[parametros.diagnostico]:[]),...parametros.reconfirmacoes]:parametros.regras))if(regra.tipoExameId){
  const tipo=await tx.tipoExame.findUnique({where:{id:regra.tipoExameId}});
  if(!tipo||!tipo.ativo||tipo.contexto==="SANITARIO"||tipo.tipoResultado!=="MULTIPLO")erro("Selecione um tipo de exame reprodutivo ativo", "tipoExameId");
  if(regra.tipoExameVersao&&regra.tipoExameVersao!==tipo.versaoFormato)throw new RebanhoError("CONFLITO","A versão do tipo de exame mudou; confira a política");
  regra.tipoExameVersao=tipo.versaoFormato;
 }
 return parametros;
}
export async function criarPoliticaAcompanhamentoTx(tx:Prisma.TransactionClient,input:CriarPoliticaAcompanhamentoInput,usuarioId:number|null){
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pec-politica-acompanhamento:${input.propriedadeId}`}))`;
  return operacaoIdempotenteTx(tx,input,usuarioId,"POLITICA_ACOMPANHAMENTO",async()=>{
   const parametros=parametrosAcompanhamentoSchema.parse(input.parametros);
   await validarTiposPoliticaTx(tx,parametros);
   const anterior=await tx.politicaAcompanhamentoReprodutivo.findFirst({where:{propriedadeId:input.propriedadeId},orderBy:{versao:"desc"}});
   if(anterior&&dia(input.vigenteDesde)<=anterior.vigenteDesde)erro("Nova vigência deve ser posterior à última versão; demandas existentes conservam a regra", "vigenteDesde");
   const criada=await tx.politicaAcompanhamentoReprodutivo.create({data:{propriedadeId:input.propriedadeId,versao:(anterior?.versao??0)+1,vigenteDesde:dia(input.vigenteDesde),parametros:json(parametros),criadoPorId:usuarioId}});
   await auditar(tx,{entidade:"PoliticaAcompanhamentoReprodutivo",entidadeId:criada.id,propriedadeId:input.propriedadeId,acao:"REGISTRO",usuarioId,depois:criada});
   return criada;
  });
}
export function criarPoliticaAcompanhamento(input:CriarPoliticaAcompanhamentoInput,usuarioId:number|null){
 return transacaoPecuaria(tx=>criarPoliticaAcompanhamentoTx(tx,input,usuarioId));
}

type Origem={tipoTentativa?:string;tentativaId?:string;gestacaoId?:string;animalId:string;propriedadeId:number;data:Date;exameOrigemId?:string};
async function propostasTx(tx:Prisma.TransactionClient,origem:Origem,politicaId?:string){
 const politica=await tx.politicaAcompanhamentoReprodutivo.findFirst({where:{propriedadeId:origem.propriedadeId,...(politicaId?{id:politicaId}:{vigenteDesde:{lte:origem.data}})},orderBy:{vigenteDesde:"desc"}});
 if(!politica){if(politicaId)erro("Política não pertence ao sítio de origem", "politicaId");return [];}
 return proporAcompanhamentos({...politica,parametros:parametrosAcompanhamentoSchema.parse(politica.parametros)},{...origem,data:texto(origem.data)}).map(p=>({...p,politicaId:politica.id}));
}
const selecionarParticipacaoPrazo = { id: true, animalId: true, propriedadeId: true, acompanhamentoSnapshot: true } as const;
const selecionarOrigemTentativa = {
 id: true, animalId:true, propriedadeId:true, data:true, tipo:true, status:true, tarefaId:true,
 tarefa: { select: { execucao: { select: selecionarParticipacaoPrazo } } },
 participacoesExplicitas: { where: { revogadoEm: null }, select: { participacaoId:true, propriedadeId:true, snapshot:true, participacao: { select: selecionarParticipacaoPrazo } } },
} as const;
type ParticipacaoPrazo = { id: string; animalId: string; propriedadeId: number | null; acompanhamentoSnapshot: Prisma.JsonValue };

async function proporDemandasGestacaoTx(tx: Prisma.TransactionClient, origem: Origem & { gestacaoId: string }, participacao?: ParticipacaoPrazo | null, tentativaId?: string) {
 const exameOrigem = origem.exameOrigemId ? await tx.exameAnimal.findUnique({
  where: { id: origem.exameOrigemId },
  select: { demandaAcompanhamento: { select: { participacaoAcompanhamentoId: true } } },
 }) : null;
 const demandaAdotada = tentativaId ? await tx.demandaAcompanhamentoReprodutivo.findFirst({
  where: { tentativaId, finalidade: "DIAGNOSTICO", participacaoAcompanhamentoId: { not: null } },
  select: { participacaoAcompanhamentoId: true },
  orderBy: [{ ocorrencia: "asc" }, { id: "asc" }],
 }) : null;
 const participacaoAdotadaId = exameOrigem?.demandaAcompanhamento?.participacaoAcompanhamentoId ?? demandaAdotada?.participacaoAcompanhamentoId;
 const participacaoAdotada = participacaoAdotadaId ? await tx.participacaoProtocolo.findUnique({
  where: { id: participacaoAdotadaId }, select: selecionarParticipacaoPrazo,
 }) : null;
 const origemCongelada = participacaoAdotada ?? participacao;
 return origemCongelada && origemCongelada.animalId === origem.animalId && origemCongelada.propriedadeId === origem.propriedadeId && origemCongelada.acompanhamentoSnapshot
  ? proporReconfirmacoesDaParticipacao(origemCongelada.acompanhamentoSnapshot, { gestacaoId: origem.gestacaoId, data: texto(origem.data) }, origemCongelada.id)
  : (await propostasTx(tx, origem)).map(p => ({ ...p, origemAdocao: "FATO_NOVO" as const, participacaoAcompanhamentoId: null }));
}

/** Projeta a mesma regra congelada da confirmação, sem adotar nem persistir. */
export async function preverDemandasNovaGestacaoTx(tx: Prisma.TransactionClient, origem: { animalId: string; propriedadeId: number; data: Date; tentativaId?: string | null }) {
 const { tentativaId, ...fato } = origem;
 const tentativa = tentativaId ? await tx.tentativaReprodutiva.findFirst({
  where: { id: tentativaId, animalId: origem.animalId, status: "VALIDO", data: { lte: origem.data } },
  select: selecionarOrigemTentativa,
 }) : null;
 const externaId = tentativa ? participacaoExternaValida(tentativa) : null;
 const participacao = tentativa?.tarefa?.execucao ?? tentativa?.participacoesExplicitas?.find(v=>v.participacaoId===externaId)?.participacao;
 const propostas = await proporDemandasGestacaoTx(tx, { ...fato, gestacaoId: "PREVIA" }, participacao, tentativaId ?? undefined);
 return propostas.map(({ gestacaoId: _gestacaoId, ...proposta }) => proposta);
}
/** Somente escritores chamam esta função. Uma leitura nunca adota políticas em fatos antigos. */
export async function criarDemandasDoFatoTx(tx:Prisma.TransactionClient,origem:Origem,usuarioId:number|null,politicaId?:string,participacaoId?:string){
 let propostas: Array<import("./prazos-protocolo.js").PrazoAdotado>;
 if(participacaoId && origem.tentativaId && origem.tipoTentativa && !politicaId){
  const participacao=await tx.participacaoProtocolo.findFirst({where:{id:participacaoId,animalId:origem.animalId,propriedadeId:origem.propriedadeId,OR:[{tarefas:{some:{tentativas:{some:{id:origem.tentativaId,status:"VALIDO"}}}}},{tentativasExternas:{some:{tentativaId:origem.tentativaId,revogadoEm:null,tentativa:{status:"VALIDO"}}}}]},select:{acompanhamentoSnapshot:true}});
  if(!participacao)erro("Tentativa não vinculada à participação informada", "participacaoId");
  propostas=participacao.acompanhamentoSnapshot ? proporPrazoDaParticipacao(participacao.acompanhamentoSnapshot,{tentativaId:origem.tentativaId,tipoTentativa:origem.tipoTentativa,data:texto(origem.data)},participacaoId)
   : (await propostasTx(tx,origem)).map(p=>({...p,origemAdocao:"FATO_NOVO" as const,participacaoAcompanhamentoId:null}));
 }else if(origem.gestacaoId && !politicaId){
  const gestacao=await tx.gestacaoAnimal.findUnique({where:{id:origem.gestacaoId},select:{TentativaReprodutiva:{select:selecionarOrigemTentativa}}});
  const tentativa=gestacao?.TentativaReprodutiva;
  const externaId=tentativa ? participacaoExternaValida(tentativa) : null;
  const participacao=tentativa?.tarefa?.execucao ?? tentativa?.participacoesExplicitas?.find(v=>v.participacaoId===externaId)?.participacao;
  propostas=await proporDemandasGestacaoTx(tx, { ...origem, gestacaoId: origem.gestacaoId }, participacao, gestacao?.TentativaReprodutiva?.id);
 }else propostas=(await propostasTx(tx,origem,politicaId)).map(p=>({...p,origemAdocao:politicaId?"ADOCAO_EXPLICITA" as const:"FATO_NOVO" as const,participacaoAcompanhamentoId:null}));
 for(const p of propostas){
  const existente=await tx.demandaAcompanhamentoReprodutivo.findFirst({where:{tentativaId:p.tentativaId,gestacaoId:p.gestacaoId,finalidade:p.finalidade,ocorrencia:p.ocorrencia}});
  if(existente)continue;
  const criada=await tx.demandaAcompanhamentoReprodutivo.create({data:{animalId:origem.animalId,propriedadeOrigemId:origem.propriedadeId,politicaId:p.politicaId,participacaoAcompanhamentoId:p.participacaoAcompanhamentoId,finalidade:p.finalidade,ocorrencia:p.ocorrencia,tentativaId:p.tentativaId,gestacaoId:p.gestacaoId,dataReferencia:dia(p.dataReferencia),previstaPara:p.previstaPara?dia(p.previstaPara):null,regraSnapshot:json(p.regraSnapshot),origemAdocao:p.origemAdocao,exameOrigemId:origem.exameOrigemId,criadoPorId:usuarioId}});
  await auditar(tx,{entidade:"DemandaAcompanhamentoReprodutivo",entidadeId:criada.id,animalId:origem.animalId,propriedadeId:origem.propriedadeId,acao:politicaId?"ADOCAO_EXPLICITA":"REGISTRO",usuarioId,depois:criada});
 }
}

/** Reavalia apenas demandas já criadas, inclusive quando uma evidência é anulada. Não aplica uma política nova. */
export async function reconciliarDemandasAnimalTx(tx:Prisma.TransactionClient,animalId:string,usuarioId:number|null){
 await reconciliarPrevisoesDiagnosticoTx(tx,animalId,usuarioId);
 const demandas=await tx.demandaAcompanhamentoReprodutivo.findMany({where:{animalId},include:{tentativa:{include:{tarefa:true,participacoesExplicitas:{where:{revogadoEm:null},select:{participacaoId:true}}}},gestacao:true,exameOrigem:true,vinculoConclusaoResolucao:true},orderBy:[{previstaPara:{sort:"asc",nulls:"last"}},{ocorrencia:"asc"},{id:"asc"}]});
 if(!demandas.length){await reconciliarPrevisoesReconfirmacaoTx(tx,animalId,usuarioId);await reconciliarAlertasReprodutivosAnimalTx(tx,animalId,usuarioId);return;}
 const exames=await tx.exameAnimal.findMany({where:{animalId,status:"VALIDO",realizacao:"REALIZADO"},include:{interpretacao:true,resultados:{where:{vigente:true,campo:{in:["CONCLUSAO_GESTACIONAL","SEXO_FETAL"]}}}},orderBy:[{data:"asc"},{criadoEm:"asc"},{id:"asc"}]});
 const partos=await tx.partoAnimal.findMany({where:{animalId,status:"VALIDO"},orderBy:[{data:"asc"},{id:"asc"}]});
 const tentativas=await tx.tentativaReprodutiva.findMany({where:{animalId,status:"VALIDO"},include:{tarefa:true,participacoesExplicitas:{where:{revogadoEm:null},select:{participacaoId:true}}},orderBy:[{data:"asc"},{ordem:"asc"}]});
 const utilizados=new Set<string>();
 const resultadosReservados=new Map(demandas.flatMap(d=>d.vinculoConclusaoResolucao?.vigente&&d.vinculoConclusaoResolucao.resultadoId?[[d.vinculoConclusaoResolucao.resultadoId,d.id] as const]:[]));
 const tarefasReservadas=new Set(demandas.flatMap(d=>d.tarefaId?[d.tarefaId]:[]));
 const demandaPorTarefa=new Map(demandas.flatMap(d=>d.tarefaId?[[d.tarefaId,d.id] as const]:[]));
 const alteracoes:Array<{antes:(typeof demandas)[number];dados:Prisma.DemandaAcompanhamentoReprodutivoUncheckedUpdateInput}>=[];
 for(const d of demandas){
  const regra=d.regraSnapshot as Record<string,unknown>;
  let tarefaId=d.tarefaId;
  const tarefaOrigem=d.tentativa?.tarefa??tentativas.find(t=>t.id===d.gestacao?.tentativaId)?.tarefa;
  const tentativaOrigem=d.tentativa??tentativas.find(t=>t.id===d.gestacao?.tentativaId);
  const participacaoOrigemId=tarefaOrigem?.execucaoId??tentativaOrigem?.participacoesExplicitas?.[0]?.participacaoId;
  const tentativaSubstituida=d.tentativa && tentativas.some(t=>t.data>d.tentativa!.data || t.data.getTime()===d.tentativa!.data.getTime() && t.ordem>d.tentativa!.ordem);
  if(!d.tarefaId&&participacaoOrigemId&&d.estado!=="ENCERRADA"&&(!d.tentativa||d.tentativa.status==="VALIDO"&&!tentativaSubstituida)){
   const tarefas=await tx.tarefaProtocolo.findMany({where:{execucaoId:participacaoOrigemId,demandaAcompanhamento:null,dispensadaEm:null,realizadaEm:null,regularizacaoPendente:false},include:{etapa:true},orderBy:[{previstaPara:"asc"},{id:"asc"}]});
   const compativel=tarefas.find(t=>{
    const config=t.etapa.configuracao as Record<string,unknown>;
    const plano=config.planoAvaliacao as {tipo?:string;tipoExameId?:string}|undefined;
    const refs=config.referencias as {exame?:{versao?:number}}|undefined;
    return config.referenciaPrazoDiagnostico!==true&&config.referenciaPrazoReconfirmacao!==true&&!tarefasReservadas.has(t.id)&&formatoCompativel(d,plano?.tipoExameId,refs?.exame?.versao)&&config.tipo==="AVALIACAO"&&plano?.tipo===d.finalidade&&t.previstaPara>=d.dataReferencia;
   });
   if(compativel){
    tarefaId=compativel.id;tarefasReservadas.add(compativel.id);demandaPorTarefa.set(compativel.id,d.id);
   }
  }
  const fonte=d.tentativa??d.gestacao??(d.origemAdocao==="PROTOCOLO"?d.exameOrigem:null);
  const origemValida=pendenciasOrigemDemanda(d,exames.find(e=>e.id===d.exameOrigemId)).length===0;
  const parto=partos.find(p=>p.data>=d.dataReferencia&&(!d.gestacaoId||p.gestacaoId===d.gestacaoId));
  const substituta=d.tentativa?tentativas.find(t=>t.data>d.tentativa!.data||(t.data.getTime()===d.tentativa!.data.getTime()&&t.ordem>d.tentativa!.ordem)):null;
  const fim=[d.gestacao?.encerradaEm,parto?.data,substituta?.data].filter((data):data is Date=>!!data).sort((a,b)=>a.getTime()-b.getTime())[0]??null;
  const vinculo=d.vinculoConclusaoResolucao;
  const evidencia=exames.find(e=>{
   const i=e.interpretacao;
   if(!vinculo&&e.avaliacaoContextualSnapshot)return false;
   if(!vinculo&&e.tarefaId&&demandaPorTarefa.has(e.tarefaId)&&demandaPorTarefa.get(e.tarefaId)!==d.id)return false;
   if(!i||(!vinculo&&e.demandaAcompanhamentoId&&e.demandaAcompanhamentoId!==d.id)||(!vinculo&&utilizados.has(e.id))||e.data<d.dataReferencia||(fim&&e.data>fim)||!e.finalidades.includes(d.finalidade))return false;
   if(d.tentativaId?i.tentativaId!==d.tentativaId:d.gestacaoId?i.gestacaoId!==d.gestacaoId:d.origemAdocao!=="PROTOCOLO")return false;
   if(d.finalidade==="RECONFIRMACAO"&&d.previstaPara&&e.data<d.previstaPara)return false;
   const formato=e.formatoSnapshot as Record<string,unknown>;
   if(regra.tipoExameId&&(e.tipoExameId!==regra.tipoExameId||formato.versao!==regra.tipoExameVersao))return false;
   if(vinculo?.fonte==="INTERPRETACAO")return vinculo.vigente && d.finalidade==="APTIDAO_REPRODUTIVA" && e.interpretacao?.id===vinculo.interpretacaoId && e.interpretacao?.resultadoAptidao===vinculo.valorSnapshot && ["APTO","NAO_APTO"].includes(e.interpretacao?.resultadoAptidao??"");
   const resultado=resultadoConclusivoPorFinalidade(d.finalidade,e.resultados);
   return !!resultado && (vinculo ? vinculo.vigente && vinculo.resultadoId===resultado.id && vinculo.valorSnapshot===resultado.valor : !resultadosReservados.has(resultado.id));
  });
  const conclusivo=evidencia;
  let dados:Prisma.DemandaAcompanhamentoReprodutivoUncheckedUpdateInput;
  if(conclusivo&&fonte?.status==="VALIDO"&&origemValida){
   if(!vinculo)utilizados.add(conclusivo.id);
   dados={estado:"RESOLVIDA",exameResolucaoId:vinculo?null:conclusivo.id,vinculoConclusaoResolucaoId:vinculo?.id??null,resolvidaEm:conclusivo.data,resolucaoSnapshot:json({exameId:conclusivo.id,...(vinculo?{fonte:vinculo.fonte,resultadoId:vinculo.resultadoId,interpretacaoId:vinculo.interpretacaoId}:{}),data:texto(conclusivo.data),formato:conclusivo.formatoSnapshot}),encerradaEm:null,motivoEncerramento:null};
  }else if(fonte?.status!=="VALIDO"||fim){
   const motivo=fonte?.status!=="VALIDO"?"ORIGEM_ANULADA":d.gestacao?.encerradaEm?`GESTACAO_ENCERRADA_${d.gestacao.tipoEncerramento??"NAO_IDENTIFICADO"}`:parto?"CICLO_ENCERRADO_POR_PARTO":"TENTATIVA_SUBSTITUIDA";
   dados={estado:"ENCERRADA",exameResolucaoId:null,resolvidaEm:null,resolucaoSnapshot:Prisma.DbNull,encerradaEm:fim??new Date(),motivoEncerramento:motivo};
  }else dados={estado:"PENDENTE",exameResolucaoId:null,resolvidaEm:null,resolucaoSnapshot:Prisma.DbNull,encerradaEm:null,motivoEncerramento:null};
  if(vinculo && (!conclusivo || fonte?.status!=="VALIDO" || !origemValida)){
   await tx.vinculoConclusaoAcompanhamento.update({where:{id:vinculo.id},data:{vigente:false,invalidadoEm:new Date(),invalidadoPorId:usuarioId,motivoInvalidacao:"Evidência ou origem deixou de ser válida"}});
   dados.vinculoConclusaoResolucaoId=null;
  }
  dados.tarefaId=tarefaId;
  if(d.tarefaId===tarefaId&&d.estado===dados.estado&&d.exameResolucaoId===(dados.exameResolucaoId??null)&&(d.vinculoConclusaoResolucaoId??null)===(dados.vinculoConclusaoResolucaoId??null)&&d.motivoEncerramento===(dados.motivoEncerramento??null))continue;
  alteracoes.push({antes:d,dados});
 }
 // A unicidade de exame resolvedor é imediata. Libere a atribuição antiga antes de realocar provas.
 for(const {antes,dados} of alteracoes)if(antes.exameResolucaoId&&antes.exameResolucaoId!==dados.exameResolucaoId)await tx.demandaAcompanhamentoReprodutivo.update({where:{id:antes.id},data:{estado:"PENDENTE",exameResolucaoId:null,resolvidaEm:null,resolucaoSnapshot:Prisma.DbNull}});
 for(const {antes,dados} of alteracoes){
  const salva=await tx.demandaAcompanhamentoReprodutivo.update({where:{id:antes.id},data:{...dados,versao:{increment:1}}});
  await auditar(tx,{entidade:"DemandaAcompanhamentoReprodutivo",entidadeId:antes.id,animalId,propriedadeId:antes.propriedadeOrigemId,acao:"RECONCILIACAO",usuarioId,antes,depois:salva});
 }
 await reconciliarPrevisoesReconfirmacaoTx(tx,animalId,usuarioId);
 await reconciliarAlertasReprodutivosAnimalTx(tx,animalId,usuarioId);
}
async function previaAdocaoTx(tx:Prisma.TransactionClient,input:PreviaAdocaoAcompanhamentoInput){
 const [tentativas,gestacoes]=await Promise.all([tx.tentativaReprodutiva.findMany({where:{id:{in:input.tentativaIds},status:"VALIDO",propriedadeId:input.propriedadeId},orderBy:{id:"asc"}}),tx.gestacaoAnimal.findMany({where:{id:{in:input.gestacaoIds},status:"VALIDO",propriedadeId:input.propriedadeId,encerradaEm:null},orderBy:{id:"asc"}})]);
 if(tentativas.length!==input.tentativaIds.length||gestacoes.length!==input.gestacaoIds.length)erro("Fatos válidos não pertencem ao sítio escolhido; gestações devem estar abertas");
 const origens:Origem[]=tentativas.map(t=>({tentativaId:t.id,tipoTentativa:t.tipo,animalId:t.animalId,propriedadeId:input.propriedadeId,data:t.data}));
 for(const g of gestacoes){
  // A adoção administrativa de gestações legadas admite evidência positiva já registrada.
  const primeiro = await tx.exameAnimal.findFirst({
   where: { animalId: g.animalId, status: "VALIDO", realizacao: "REALIZADO", interpretacao: { gestacaoId: g.id },
    resultados: { some: { campo: "CONCLUSAO_GESTACIONAL", vigente: true, valor: { equals: "POSITIVO" } } } },
   orderBy: [{ data: "asc" }, { id: "asc" }],
   select: { id: true, data: true },
  });
  if(!primeiro)erro("Gestação sem primeiro DG positivo comprovado; reconcilie a evidência antes de adotar reconfirmações", "gestacaoIds");
  origens.push({gestacaoId:g.id,animalId:g.animalId,propriedadeId:input.propriedadeId,data:primeiro.data,exameOrigemId:primeiro.id});
 }
 const propostas=[];
 for(const origem of origens)for(const p of await propostasTx(tx,origem,input.politicaId)){
  const existente=await tx.demandaAcompanhamentoReprodutivo.findFirst({where:{tentativaId:p.tentativaId,gestacaoId:p.gestacaoId,finalidade:p.finalidade,ocorrencia:p.ocorrencia}});
  propostas.push({...p,animalId:origem.animalId,identidade:identidadeDemandaAcompanhamento(p),existenteId:existente?.id??null,acao:existente?"PRESERVAR_REGRA_CONGELADA":"CRIAR"});
 }
 return {origens,propostas,revisao:hashDados({origens,propostas})};
}
export function previaAdocaoAcompanhamento(input:PreviaAdocaoAcompanhamentoInput){return prisma.$transaction(tx=>previaAdocaoTx(tx,input));}
export function adotarAcompanhamento(input:AdotarAcompanhamentoInput,usuarioId:number|null){return transacaoPecuaria(async tx=>{
 const previa=await previaAdocaoTx(tx,input);
 await travarAnimais(tx,previa.origens.map(o=>o.animalId));
 return operacaoIdempotenteTx(tx,input,usuarioId,"ADOCAO_ACOMPANHAMENTO",async()=>{
  const atual=await previaAdocaoTx(tx,input);
  if(atual.revisao!==input.revisao)throw new RebanhoError("CONFLITO","Os fatos ou as demandas mudaram; confira novamente a adoção");
  for(const origem of atual.origens){await criarDemandasDoFatoTx(tx,origem,usuarioId,input.politicaId);await reconciliarDemandasAnimalTx(tx,origem.animalId,usuarioId);}
  await auditar(tx,{entidade:"PoliticaAcompanhamentoReprodutivo",entidadeId:input.politicaId,propriedadeId:input.propriedadeId,acao:"ADOCAO_EXPLICITA",usuarioId,depois:{motivo:input.motivo,revisao:input.revisao,propostas:atual.propostas}});
  return {propostas:atual.propostas};
 });
});}
export async function listarAcompanhamentos(propriedadeId:number,animalId:string|undefined,data:string){
 return prisma.$transaction(async tx=>{
  if(animalId)await conferirAnimalNoFato(tx,animalId,propriedadeId,dia(data));
  const locais=animalId?[{animalId}]:await tx.localizacaoAnimal.findMany({where:{propriedadeId,desde:{lte:dia(data)},OR:[{ate:null},{ate:{gt:dia(data)}}]},select:{animalId:true}});
  return carregarAcompanhamentosNaDataTx(tx,locais.map(l=>l.animalId),dia(data));
 });
}

/** IDs autorizados pelo chamador; a leitura compartilha a projeção de validade da origem sem escrever. */
export async function carregarAcompanhamentosNaDataTx(tx: Prisma.TransactionClient, animalIds: string[], referencia: Date) {
 if (!animalIds.length) return [];
 const demandas=await tx.demandaAcompanhamentoReprodutivo.findMany({where:{animalId:{in:animalIds},dataReferencia:{lte:referencia}},include:{decisaoOperacional:true,exameOrigem:{include:incluirExameOrigem}},orderBy:[{previstaPara:{sort:"asc",nulls:"last"}},{ocorrencia:"asc"},{id:"asc"}]});
 return demandas.map(({exameOrigem,...demanda})=>{
  const pendencias=pendenciasOrigemDemanda(demanda,exameOrigem);
  // A leitura revela resolução obsoleta sem reescrever o histórico ou adotar outra âncora.
  return {...projetarAgendaDemanda({...demanda,...(pendencias.length&&demanda.estado!=="ENCERRADA"?{estado:"PENDENTE",exameResolucaoId:null,resolvidaEm:null,resolucaoSnapshot:null}:{})}),pendencias};
 }).sort((a,b)=>(a.previstaPara?.getTime()??Number.POSITIVE_INFINITY)-(b.previstaPara?.getTime()??Number.POSITIVE_INFINITY)||a.ocorrencia-b.ocorrencia||a.id.localeCompare(b.id));
}

/** Projeção usada por filtros e totais. Não adota regra nem repara demanda durante leitura. */
export function sqlOrigemValidaDemanda() {
 return Prisma.sql`CASE
  WHEN d."origemAdocao"='PROTOCOLO' THEN
   e.id=d."exameOrigemId" AND e."animalId"=d."animalId" AND e.status='VALIDO' AND e.realizacao='REALIZADO' AND e.data=d."dataReferencia"
  WHEN d.finalidade='RECONFIRMACAO' AND d."exameOrigemId" IS NOT NULL THEN
   e.id=d."exameOrigemId" AND e."animalId"=d."animalId" AND e.status='VALIDO' AND e.realizacao='REALIZADO' AND e.data=d."dataReferencia" AND i."gestacaoId"=d."gestacaoId"
   AND EXISTS(SELECT 1 FROM pecuaria."ResultadoExame" r WHERE r."exameId"=e.id AND r.vigente AND r.campo='CONCLUSAO_GESTACIONAL' AND r.valor='"POSITIVO"'::jsonb)
  ELSE true END`;
}
export function sqlDemandaPendenteTarefa(){
 return Prisma.sql`(EXISTS(SELECT 1 FROM pecuaria."DemandaAcompanhamentoReprodutivo" d
  LEFT JOIN pecuaria."ExameAnimal" e ON e.id=d."exameOrigemId"
  LEFT JOIN pecuaria."InterpretacaoReprodutiva" i ON i."exameId"=e.id
  WHERE d."tarefaId"=t.id AND NOT EXISTS(SELECT 1 FROM pecuaria."DecisaoOperacionalAcompanhamento" o WHERE o.id=d."decisaoOperacionalId" AND o.tipo='DISPENSAR') AND (d.estado='PENDENTE' OR d.estado<>'ENCERRADA' AND NOT coalesce((${sqlOrigemValidaDemanda()}),false)))
  OR EXISTS(SELECT 1 FROM pecuaria."ExameAnimal" x WHERE x.status='VALIDO' AND x.realizacao='COLETA_REGISTRADA'
   AND (x."tarefaId"=t.id OR EXISTS(SELECT 1 FROM pecuaria."VinculoTarefaProtocolo" v WHERE v."tarefaId"=t.id AND v.estado='ATUAL' AND v."exameId"=x.id))))`;
}

export async function listarAcompanhamentosPaginados(propriedadeId:number,entrada:unknown){
 return prisma.$transaction(tx => listarAcompanhamentosPaginadosTx(tx,propriedadeId,entrada),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
}
export async function listarAcompanhamentosPaginadosTx(tx: Prisma.TransactionClient, propriedadeId:number, entrada:unknown) {
 const f=consultaAcompanhamentoSchema.parse(entrada);const data=f.data??new Date().toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"});
  if(f.animalId)await conferirAnimalNoFato(tx,f.animalId,propriedadeId,dia(data));
  const agenda = f.animalId ? await carregarAgendaRetornosTx(tx, [f.animalId], dia(data)) : null;
  const retornosAvulsos = agenda?.avulsos.map(a => ({
    avaliacaoId: a.propriedadeId === propriedadeId ? a.id : null,
    finalidade: a.finalidade, previstaPara: texto(a.retornoEm), dataReferencia: texto(a.data),
  })) ?? [];
  // Aplicar o retorno antes de ordenar e paginar, sem perder a data original da regra.
  const datas = agenda?.porDemanda.size
    ? Prisma.sql`(${JSON.stringify(Object.fromEntries([...agenda.porDemanda].map(([id,a]) => [id, texto(a.retornoEm)])))}::jsonb ->> d.id)::date`
    : Prisma.sql`NULL::date`;
  const escopo=f.animalId?Prisma.sql`d."animalId"=${f.animalId}`:Prisma.sql`EXISTS(SELECT 1 FROM pecuaria."LocalizacaoAnimal" l WHERE l."animalId"=d."animalId" AND l."propriedadeId"=${propriedadeId} AND l.desde<=${dia(data)} AND (l.ate IS NULL OR l.ate>${dia(data)}))`;
  const base=Prisma.sql`WITH demandas AS (SELECT d.id,coalesce(o.data,${datas},d."previstaPara") AS "previstaPara",d."dataReferencia",d.ocorrencia,
   CASE WHEN d.estado='PENDENTE' AND o.tipo='DISPENSAR' THEN 'ENCERRADA' WHEN d.estado<>'ENCERRADA' AND NOT coalesce((${sqlOrigemValidaDemanda()}),false) THEN 'PENDENTE' ELSE d.estado END AS estado
   FROM pecuaria."DemandaAcompanhamentoReprodutivo" d
   LEFT JOIN pecuaria."DecisaoOperacionalAcompanhamento" o ON o.id=d."decisaoOperacionalId"
   LEFT JOIN pecuaria."ExameAnimal" e ON e.id=d."exameOrigemId"
   LEFT JOIN pecuaria."InterpretacaoReprodutiva" i ON i."exameId"=e.id
   WHERE ${escopo} AND d."dataReferencia"<=${dia(data)} ${f.finalidade?Prisma.sql`AND d.finalidade=${f.finalidade}`:Prisma.empty})`;
  const filtro=f.estado?Prisma.sql`estado=${f.estado}`:Prisma.sql`true`;
  const [contagem]=await tx.$queryRaw<Array<{total:bigint}>>(Prisma.sql`${base} SELECT count(*) AS total FROM demandas WHERE ${filtro}`);
  const total=Number(contagem?.total??0);const pagina=Math.min(f.pagina,Math.max(1,Math.ceil(total/f.porPagina)));
  const [agregado]=await tx.$queryRaw<Array<{total:bigint;pendentes:bigint;resolvidas:bigint;encerradas:bigint;semData:bigint}>>(Prisma.sql`${base} SELECT count(*) AS total,count(*) FILTER(WHERE estado='PENDENTE') AS pendentes,count(*) FILTER(WHERE estado='RESOLVIDA') AS resolvidas,count(*) FILTER(WHERE estado='ENCERRADA') AS encerradas,count(*) FILTER(WHERE "previstaPara" IS NULL) AS "semData" FROM demandas`);
  const ids=await tx.$queryRaw<Array<{id:string}>>(Prisma.sql`${base} SELECT id FROM demandas WHERE ${filtro} ORDER BY "previstaPara" ASC NULLS LAST,ocorrencia ASC,id ASC LIMIT ${f.porPagina} OFFSET ${(pagina-1)*f.porPagina}`);
  const registros=ids.length?await tx.demandaAcompanhamentoReprodutivo.findMany({where:{id:{in:ids.map(i=>i.id)}},include:{decisaoOperacional:true,animal:{select:{id:true,brinco:true,nome:true}},exameOrigem:{include:incluirExameOrigem}}}):[];
  const itens = ids.map(({ id }) => {
    const { exameOrigem, ...demanda } = registros.find(d => d.id === id)!;
    const pendencias = pendenciasOrigemDemanda(demanda, exameOrigem);
    const reabrir = pendencias.length && demanda.estado !== "ENCERRADA";
    const item = projetarAgendaDemanda({ ...demanda, ...(reabrir ? {
      estado: "PENDENTE", exameResolucaoId: null, resolvidaEm: null, resolucaoSnapshot: null,
    } : {}) });
    return { ...item, pendencias, previstaPara: agenda?.dataDemanda(demanda) ?? item.previstaPara };
  });
  return{retornosAvulsos,itens,total,pagina,porPagina:f.porPagina,resumo:{total:Number(agregado?.total??0),pendentes:Number(agregado?.pendentes??0),resolvidas:Number(agregado?.resolvidas??0),encerradas:Number(agregado?.encerradas??0),semData:Number(agregado?.semData??0)}};
}

/** Uma revisão nunca desloca tarefa/agendamento individual, nem altera necessidade atendida. */
export async function previaRevisaoPrazosTx(tx: Prisma.TransactionClient, input: import("./acompanhamento.schemas.js").PreviaRevisaoPrazos) {
 const politica = await tx.politicaAcompanhamentoReprodutivo.findFirst({where:{id:input.politicaId,propriedadeId:input.propriedadeId}});
 if(!politica)erro("Política não pertence ao sítio escolhido", "politicaId");
 const demandas = await tx.demandaAcompanhamentoReprodutivo.findMany({where:{id:{in:input.demandaIds},propriedadeOrigemId:input.propriedadeId},include:{decisaoOperacional:true,tentativa:{select:{tipo:true,status:true}},gestacao:{select:{status:true,encerradaEm:true}},tarefa:{include:{eventos:{select:{id:true},take:1},_count:{select:{aplicacoes:true,exames:true,tentativas:true,manejos:true,vinculos:true}},execucao:{select:{canceladaEm:true,rodada:{select:{status:true}}}}}}},orderBy:{id:"asc"}});
 if(demandas.length!==input.demandaIds.length)erro("Demandas não pertencem ao sítio escolhido", "demandaIds");
 const parametros = parametrosAcompanhamentoSchema.parse(politica.parametros);
 const propostas = await Promise.all(demandas.map(async d=>{
  const fato = { ...(d.tentativaId ? {tentativaId:d.tentativaId,tipoTentativa:d.tentativa?.tipo} : {gestacaoId:d.gestacaoId!}), data:texto(d.dataReferencia) };
  const proposta = d.origemAdocao === "PROTOCOLO" || (!d.tentativaId && !d.gestacaoId) ? undefined : proporAcompanhamentos({...politica,parametros},fato).find(p=>p.finalidade===d.finalidade && p.ocorrencia===d.ocorrencia);
  const visitaAgendada = await tx.participanteVisita.findFirst({where:{animalId:d.animalId,status:"PENDENTE",snapshot:{path:["acompanhamento","id"],equals:d.id},AtividadeVisita:{VisitaVeterinaria:{propriedadeId:input.propriedadeId,encerradaEm:null}}},select:{id:true}});
  const tarefaHerdada = d.tarefa && !d.tarefa.execucao.canceladaEm && (!d.tarefa.execucao.rodada || d.tarefa.execucao.rodada.status==="ABERTA") && tarefaComPrazoHerdado(d.tarefa,d.previstaPara) ? {id:d.tarefa.id,previstaAnterior:d.tarefa.previstaPara.toISOString(),historico:d.tarefa.historicoReprogramacao} : null;
  const impedimento = d.estado!=="PENDENTE" || demandaDispensada(d) ? "DEMANDA_NAO_PENDENTE" : d.tarefaId && !tarefaHerdada ? "AGENDAMENTO_INDIVIDUAL_PRESERVADO" : visitaAgendada ? "AGENDAMENTO_VISITA_PRESERVADO" : d.origemAdocao==="SEM_REGRA" && (d.regraSnapshot as Record<string,unknown>).motivo==="AGENDAMENTO_ANTERIOR_A_TENTATIVA" ? "AGENDAMENTO_INDIVIDUAL_PRESERVADO" : d.origemAdocao==="INDIVIDUAL" ? "AGENDAMENTO_INDIVIDUAL_PRESERVADO" : d.origemAdocao==="PROTOCOLO" ? "ORIGEM_PROTOCOLAR" : d.tentativa && d.tentativa.status!=="VALIDO" || d.gestacao && (d.gestacao.status!=="VALIDO" || d.gestacao.encerradaEm) ? "ORIGEM_INVALIDA" : !proposta ? "REGRA_NAO_CONFIGURADA" : d.politicaId===politica.id && d.previstaPara?.toISOString().slice(0,10)===proposta.previstaPara && hashDados(d.regraSnapshot)===hashDados(proposta.regraSnapshot) ? "SEM_ALTERACAO" : null;
  return {demandaId:d.id,animalId:d.animalId,versao:d.versao,politicaAnteriorId:d.politicaId,previstaAnterior:d.previstaPara?.toISOString().slice(0,10)??null,regraAnterior:d.regraSnapshot,tarefaHerdada,visitaAgendadaId:visitaAgendada?.id??null,proposta:proposta??null,impedimento};
 }));
 return {propostas,revisao:hashDados({politicaId:politica.id,politicaVersao:politica.versao,propostas})};
}
export function previaRevisaoPrazos(input: import("./acompanhamento.schemas.js").PreviaRevisaoPrazos) { return prisma.$transaction(tx=>previaRevisaoPrazosTx(tx,input)); }
export async function revisarPrazosTx(tx: Prisma.TransactionClient,input: import("./acompanhamento.schemas.js").RevisarPrazos,usuarioId:number|null) {
  const inicial=await previaRevisaoPrazosTx(tx,input);
  await travarAnimais(tx,inicial.propostas.map(p=>p.animalId));
  return operacaoIdempotenteTx(tx,input,usuarioId,"REVISAO_PRAZOS_ACOMPANHAMENTO",async()=>{
   const atual=await previaRevisaoPrazosTx(tx,input);
   if(atual.revisao!==input.revisao)throw new RebanhoError("CONFLITO","As demandas ou regras mudaram; confira a prévia novamente");
   if(atual.propostas.some(p=>p.impedimento))erro("A seleção contém demandas que não podem ser revisadas; confira a prévia", "demandaIds");
   for(const p of atual.propostas){
    if(!p.proposta)throw new RebanhoError("CONFLITO","A demanda não possui regra anterior revisável");
    const revisao=await tx.revisaoPrazoAcompanhamento.create({data:{demandaId:p.demandaId,tarefaId:p.tarefaHerdada?.id??null,tarefaPrevistaAnterior:p.tarefaHerdada?new Date(p.tarefaHerdada.previstaAnterior):null,tarefaPrevistaNova:p.tarefaHerdada?dia(p.proposta.previstaPara):null,versaoAnterior:p.versao,politicaAnteriorId:p.politicaAnteriorId,politicaNovaId:input.politicaId,previstaAnterior:p.previstaAnterior?dia(p.previstaAnterior):null,previstaNova:dia(p.proposta.previstaPara),regraAnterior:json(p.regraAnterior),regraNova:json(p.proposta.regraSnapshot),motivo:input.motivo,usuarioId}});
    const atualizada=await tx.demandaAcompanhamentoReprodutivo.updateMany({where:{id:p.demandaId,versao:p.versao,estado:"PENDENTE",tarefaId:p.tarefaHerdada?.id??null},data:{politicaId:input.politicaId,...(!p.politicaAnteriorId?{origemAdocao:"ADOCAO_EXPLICITA"}:{}),previstaPara:dia(p.proposta.previstaPara),regraSnapshot:json(p.proposta.regraSnapshot),versao:{increment:1}}});
    if(atualizada.count!==1)throw new RebanhoError("CONFLITO","Demanda alterada durante a revisão");
    if(p.tarefaHerdada){
     const anterior=new Date(p.tarefaHerdada.previstaAnterior), historico=Array.isArray(p.tarefaHerdada.historico)?p.tarefaHerdada.historico:[];
     const tarefa=await tx.tarefaProtocolo.updateMany({where:{id:p.tarefaHerdada.id,previstaPara:anterior,realizadaEm:null,dispensadaEm:null,regularizacaoPendente:false},data:{previstaPara:dia(p.proposta.previstaPara),historicoReprogramacao:json([...historico,{acao:"REVISAO_REGRA_ACOMPANHAMENTO",revisaoId:revisao.id,previstaAnterior:anterior.toISOString().slice(0,10),previstaNova:p.proposta.previstaPara,motivo:input.motivo,usuarioId}])}});
     if(tarefa.count!==1)throw new RebanhoError("CONFLITO","Tarefa alterada durante a revisão");
    }
    await auditar(tx,{entidade:"DemandaAcompanhamentoReprodutivo",entidadeId:p.demandaId,animalId:p.animalId,propriedadeId:input.propriedadeId,acao:"REVISAO_PRAZO",usuarioId,antes:{politicaId:p.politicaAnteriorId,previstaPara:p.previstaAnterior,regra:p.regraAnterior},depois:{motivo:input.motivo,politicaId:input.politicaId,proposta:p.proposta}});
   }
   for(const animalId of new Set(atual.propostas.map(p=>p.animalId))) await reconciliarAlertasReprodutivosAnimalTx(tx,animalId,usuarioId);
   return {propostas:atual.propostas};
  });
}
export function revisarPrazos(input: import("./acompanhamento.schemas.js").RevisarPrazos,usuarioId:number|null) {
 return transacaoPecuaria(tx=>revisarPrazosTx(tx,input,usuarioId));
}

/** Projeção das atribuições explícitas de uma avaliação ainda não persistida. */
export async function preverConclusoesAvaliacaoTx(tx: Prisma.TransactionClient, proposta: {
 animalId: string; propriedadeId: number; data: Date; tentativaId: string | null; gestacaoId: string | null;
 tipoExameId: string; versaoFormato: number; finalidades: string[];
 resultados: readonly { campo: string; valor: unknown }[]; resultadoAptidao?: string | null;
 vinculos: readonly { demandaId: string; campo: "CONCLUSAO_GESTACIONAL" | "SEXO_FETAL" | "APTIDAO_REPRODUTIVA" }[];
}) {
 if(new Set(proposta.vinculos.map(v=>v.demandaId)).size!==proposta.vinculos.length || new Set(proposta.vinculos.map(v=>v.campo)).size!==proposta.vinculos.length)
  erro("Cada conclusão e cada demanda podem aparecer uma única vez", "vinculosConclusao");
 const demandas=await tx.demandaAcompanhamentoReprodutivo.findMany({where:{animalId:proposta.animalId,propriedadeOrigemId:proposta.propriedadeId,estado:"PENDENTE"},
  include:{decisaoOperacional:true,tentativa:true,gestacao:true,exameOrigem:{include:incluirExameOrigem}},orderBy:[{previstaPara:{sort:"asc",nulls:"last"}},{ocorrencia:"asc"},{id:"asc"}]});
 const [partos,tentativas]=await Promise.all([
  tx.partoAnimal.findMany({where:{animalId:proposta.animalId,status:"VALIDO"},orderBy:[{data:"asc"},{id:"asc"}]}),
  tx.tentativaReprodutiva.findMany({where:{animalId:proposta.animalId,status:"VALIDO"},orderBy:[{data:"asc"},{ordem:"asc"}]}),
 ]);
 const projecao=demandas.filter(d=>!demandaDispensada(d)).map(d=>{
  const regra=d.regraSnapshot as Record<string,unknown>, fonte=d.tentativa??d.gestacao??(d.origemAdocao==="PROTOCOLO"?d.exameOrigem:null);
  const parto=partos.find(p=>p.data>=d.dataReferencia&&(!d.gestacaoId||p.gestacaoId===d.gestacaoId));
  const substituta=d.tentativa?tentativas.find(t=>t.data>d.tentativa!.data||(t.data.getTime()===d.tentativa!.data.getTime()&&t.ordem>d.tentativa!.ordem)):null;
  const fim=[d.gestacao?.encerradaEm,parto?.data,substituta?.data].filter((v):v is Date=>!!v).sort((a,b)=>a.getTime()-b.getTime())[0];
  const resultado=resultadoConclusivoPorFinalidade(d.finalidade,proposta.resultados);
  const campo=d.finalidade==="APTIDAO_REPRODUTIVA" && ["APTO","NAO_APTO"].includes(proposta.resultadoAptidao??"") ? "APTIDAO_REPRODUTIVA" : resultado?.campo;
  const compativel=!!campo&&fonte?.status==="VALIDO"&&!pendenciasOrigemDemanda(d,d.exameOrigem).length
   &&proposta.data>=d.dataReferencia&&(!fim||proposta.data<=fim)&&proposta.finalidades.includes(d.finalidade)
   &&(d.tentativaId?proposta.tentativaId===d.tentativaId:d.gestacaoId?proposta.gestacaoId===d.gestacaoId:d.origemAdocao==="PROTOCOLO")
   &&(d.finalidade!=="RECONFIRMACAO"||!d.previstaPara||proposta.data>=d.previstaPara)
   &&(!regra.tipoExameId||regra.tipoExameId===proposta.tipoExameId&&regra.tipoExameVersao===proposta.versaoFormato);
  const escolhido=proposta.vinculos.find(v=>v.demandaId===d.id);
  if(escolhido&&(!compativel||escolhido.campo!==campo))erro("Conclusão não é compatível com a demanda ou sua origem", "vinculosConclusao");
  return { id:d.id, finalidade:d.finalidade, previstaPara:d.previstaPara, conclusaoCompativel:compativel?campo:null, acao:escolhido?"RESOLVER" as const:"PRESERVAR" as const };
 });
 if(proposta.vinculos.some(v=>!projecao.some(d=>d.id===v.demandaId)))erro("Demanda selecionada não está pendente no sítio e animal informados", "vinculosConclusao");
 return projecao;
}
