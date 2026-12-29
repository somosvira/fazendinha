import { agruparPorAnimal } from '../agrupar-por-animal.js';
import { custosPorAnimal, destinosIndividuaisTx, somarDestinosIndividuaisTx } from './destinos-individuais.js';
import { TIPO_EXAME_ESCORE_CORPORAL } from '../reproducao/escore-corporal.calc.js';
import { nomeExameApresentacao } from '../sanidade/nome-exame.js';
import { acompanharColostragemTx } from './acompanhamento.js';
import { listarPartidas } from '../../estoque/partidas.js';
import { saldoUnidadeColostro } from './colostro.calc.js';
import { hashFormatoExame } from '../exames/formato-snapshot.js';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../db.js';
import { hojeFazendaDate, RebanhoError, auditar, travarAnimais } from '../rebanho/regras.js';
import { conferirAnimalNoFato } from '../fatos.js';
import { transacaoPecuaria } from '../transacao.js';
import { operacaoIdempotenteTx } from '../reproducao/operacoes.js';
import { carregarFontesCustoTx } from '../custos/custos.js';
import { componentesDaFonte, consolidarCustos } from '../custos/custos.calc.js';
import { recortarFontesCustosBezerreiroTx } from './custos.js';
import { valoresMovimentosLeiteTx } from '../../estoque/leite.js';
import { custosFornecimentosColostroTx, brixOrigem } from './colostro.js';
import { dia, textoDia, configuracaoTx } from './gestao.js';
import type { ConsultaBezerreiro } from './schemas.js';
const D=(v:Prisma.Decimal.Value)=>new Prisma.Decimal(v);
const JSONseguro=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export async function consultarContexto(propriedadeId:number,q:ConsultaBezerreiro){const data=q.data?dia(q.data):hojeFazendaDate(),busca=q.busca?.trim();return prisma.$transaction(async tx=>{
 const [lotes,animais,partos,tanques,posicoes,producoes,produtos,formatosExame]=await Promise.all([
 tx.lote.findMany({where:{propriedadeId,ativo:true},select:{id:true,nome:true},orderBy:{nome:'asc'},take:100}),
 tx.animal.findMany({where:{localizacoes:{some:{propriedadeId,desde:{lte:data},OR:[{ate:null},{ate:{gt:data}}]}},...(busca?{OR:[{brinco:{contains:busca,mode:'insensitive'}},{nome:{contains:busca,mode:'insensitive'}}]}:{})},select:{id:true,brinco:true,nome:true},orderBy:{brinco:'asc'},take:100}),
 tx.partoAnimal.findMany({where:{propriedadeId,status:'VALIDO',data:{lte:data},...(q.partoId?{id:q.partoId}:{})},orderBy:{data:'desc'},take:100,include:{animal:{select:{id:true,brinco:true,nome:true}},CriaParto:{where:{viva:true},include:{Animal:{select:{id:true,brinco:true,nome:true}}}}}}),
 tx.tanqueLeite.findMany({where:{propriedadeId,ativo:true,vigenteDesde:{lte:data}},orderBy:{versao:'desc'},distinct:['identidadeId'],select:{id:true,nome:true,versao:true},take:100}),
 tx.configuracaoOrdenha.findFirst({where:{propriedadeId,vigenteDesde:{lte:data}},orderBy:{vigenteDesde:'desc'},include:{ordenhas:{orderBy:{ordem:'asc'}}}}),
 tx.medicaoGeralLeite.findMany({where:{natureza:'COLOSTRO',sessao:{dia:{propriedadeId,dataOperacional:{lte:data}}}},orderBy:{criadoEm:'desc'},take:100,include:{entradasEstoque:{where:{status:'CONFIRMADA'},select:{id:true}},lotesColostro:{where:{status:{not:"ESTORNADO"}},select:{partoId:true},take:1},sessao:{select:{dia:{select:{dataOperacional:true}}}}}}),
 tx.produto.findMany({where:{ativo:true},orderBy:{nome:'asc'},select:{id:true,nome:true,unidade:true,rastrearPartidas:true},take:100}),
 tx.tipoExame.findMany({where:{ativo:true},orderBy:{nome:'asc'},take:100})]);
 return{lotes,animais,partos:partos.map(p=>({id:p.id,data:textoDia(p.data),matrizId:p.animalId,matriz:p.animal,crias:p.CriaParto.map(c=>({id:c.id,animalId:c.animalId,animal:c.Animal}))})),tanques,posicoes:posicoes?.ordenhas.map(p=>({id:p.posicaoId,nome:p.nome}))??[],producoes:producoes.map(p=>({id:p.id,entradaId:p.entradasEstoque[0]?.id??null,partoId:p.lotesColostro[0]?.partoId??null,versao:p.versao,litros:p.litros.toFixed(3),data:textoDia(p.sessao.dia.dataOperacional),origemFisica:{tanqueId:p.tanqueId,recipiente:p.recipiente}})),produtos,formatosExame:formatosExame.map(f=>({...f,formatoExameHash:hashFormatoExame(f)})),limitePorLista:100,buscaAnimais:busca??null};
 });}
function escopoParticipacao(propriedadeId:number|{in:number[]},q:ConsultaBezerreiro):Prisma.ParticipacaoBezerreiroWhereInput{return{perfil:{propriedadeId,...(q.perfilId?{id:q.perfilId}:{})},...(q.animalId?{animalId:q.animalId}:{}),...(q.ate?{desde:{lte:dia(q.ate)}}:{}),...(q.de?{OR:[{ate:null},{ate:{gt:dia(q.de)}}]}:{})};}
type FatoBezerreiro = {
  id: string; animalId: string; propriedadeId: number; data: string; status: string;
  tipo: 'EXAME' | 'APLICACAO' | 'OCORRENCIA'; descricao: string;
  brinco: string; nome: string | null; sitio: string;
};

/** Uma só leitura para total e página, inclusive se o deslocamento superar o total.
 * O EXISTS considera o sítio do fato e a permanência [desde, ate), sem duplicar fatos. */
export async function consultarSanidade(propriedadeId: number | { in: number[] }, q: ConsultaBezerreiro,
  db: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma) {
  const sitios = typeof propriedadeId === 'number' ? [propriedadeId] : propriedadeId.in;
  const { pagina, porPagina } = q;
  if (!sitios.length) return { itens: [], total: 0, pagina, porPagina };
  const termo = q.busca?.trim();
  const nomeEcc = nomeExameApresentacao(TIPO_EXAME_ESCORE_CORPORAL, '');
  const [resultado] = await db.$queryRaw<{ itens: FatoBezerreiro[]; total: number }[]>(Prisma.sql`
    WITH fatos AS (
      SELECT e.id, e."animalId", e."propriedadeId", e.data, e.status, 'EXAME' AS tipo,
        CASE WHEN t.id = ${TIPO_EXAME_ESCORE_CORPORAL} THEN ${nomeEcc} ELSE t.nome END AS descricao
      FROM pecuaria."ExameAnimal" e
      JOIN pecuaria."TipoExame" t ON t.id = e."tipoExameId"
      UNION ALL
      SELECT a.id, a."animalId", a."propriedadeId", a.data, a.status, 'APLICACAO',
        coalesce(prod.nome, 'Aplicação sanitária')
      FROM pecuaria."AplicacaoProduto" a
      LEFT JOIN public."Produto" prod ON prod.id = a."produtoId"
      UNION ALL
      SELECT o.id, o."animalId", o."propriedadeId", o.inicio, o.status, 'OCORRENCIA', 'Ocorrência sanitária'
      FROM pecuaria."OcorrenciaSanitaria" o
    ), filtrados AS (
      SELECT f.*, animal.brinco, animal.nome, sitio.nome AS sitio
      FROM fatos f
      JOIN pecuaria."Animal" animal ON animal.id = f."animalId"
      JOIN public."Propriedade" sitio ON sitio.id = f."propriedadeId"
      WHERE f."propriedadeId" IN (${Prisma.join(sitios)})
        ${q.animalId ? Prisma.sql`AND f."animalId" = ${q.animalId}` : Prisma.empty}
        ${q.de ? Prisma.sql`AND f.data >= ${q.de}::date` : Prisma.empty}
        ${q.ate ? Prisma.sql`AND f.data <= ${q.ate}::date` : Prisma.empty}
        AND EXISTS (
          SELECT 1 FROM pecuaria."ParticipacaoBezerreiro" p
          JOIN pecuaria."PerfilBezerreiro" perfil ON perfil.id = p."perfilId"
          WHERE p."animalId" = f."animalId" AND perfil."propriedadeId" = f."propriedadeId"
            AND p.desde <= f.data AND (p.ate IS NULL OR f.data < p.ate)
            ${q.perfilId ? Prisma.sql`AND p."perfilId" = ${q.perfilId}` : Prisma.empty}
        )
        ${termo ? Prisma.sql`AND (
          strpos(lower(animal.brinco), lower(${termo})) > 0 OR
          strpos(lower(animal.nome), lower(${termo})) > 0 OR
          strpos(lower(f.descricao), lower(${termo})) > 0
        )` : Prisma.empty}
    ), pagina AS (
      SELECT * FROM filtrados ORDER BY data DESC, id, tipo
      LIMIT ${porPagina} OFFSET ${(pagina - 1) * porPagina}
    )
    SELECT count(*)::int AS total, (SELECT coalesce(json_agg(pagina), '[]') FROM pagina) AS itens FROM filtrados
  `);
  return { ...resultado, pagina, porPagina };
}
export async function consultarAcompanhamento(animalId:string,propriedadeId:number){return prisma.$transaction(async tx=>{
 const ps=await tx.participacaoBezerreiro.findMany({where:{animalId,perfil:{propriedadeId}},include:{perfil:{include:{lote:true}},fases:{orderBy:{desde:'desc'},include:{faseVersao:{include:{coleira:true}}}}},orderBy:{desde:'desc'}});
 const acompanhamento=await tx.acompanhamentoColostragem.findFirst({where:{animalId,propriedadeId},include:{exames:{include:{exame:{select:{id:true,data:true,status:true,resultadoTexto:true,resultadoNumero:true,resultadoOpcao:true,resultados:true,formatoSnapshot:true,tipoExame:{select:{id:true,nome:true,unidade:true}}}}}},fornecimentos:{include:{fornecimento:{select:{id:true,data:true,quantidadeLitros:true,qualidadeBrix:true,ocorridoEm:true,status:true}}}}}});
 // Uma passagem histórica dá acesso apenas aos fatos deste sítio; existência do animal não abre acesso a outro sítio.
 const local=await tx.localizacaoAnimal.findFirst({where:{animalId,propriedadeId}});if(!ps.length&&!acompanhamento&&!local)throw new RebanhoError('NAO_ENCONTRADO','Animal não encontrado neste sítio');
 const animal=await tx.animal.findUnique({where:{id:animalId},select:{id:true,brinco:true,nome:true,dataNascimento:true}});if(!animal)throw new RebanhoError('NAO_ENCONTRADO','Animal não encontrado');
 const colostro=await tx.fornecimentoColostro.findMany({where:{propriedadeId,cria:{animalId}},select:{id:true,data:true,quantidadeLitros:true,ocorridoEm:true,horarioEstimado:true,qualidadeBrix:true,status:true,metodoQualidade:true,tipo:true,forma:true,responsavel:true,observacao:true,alocacoesOrigem:{select:{origemId:true,unidadeId:true,ativo:true,destinacao:{select:{snapshot:true}}}}},orderBy:{data:'asc'}});
 return{animal,participacoes:ps,acompanhamento,colostro:colostro.map(({alocacoesOrigem,...f})=>({...f,origens:alocacoesOrigem.map(a=>({origemId:a.origemId,unidadeId:a.unidadeId,ativo:a.ativo,brixAplicado:brixAplicado(a.destinacao?.snapshot)}))})),exames:acompanhamento?.exames??[],temHistorico:!!ps.length||!!acompanhamento||!!colostro.length};
 });}
export async function vincularExame(input:{chave:string;propriedadeId:number;animalId:string;exameId:string;metodo?:string;material?:string;instrumento?:string;laboratorio?:string;ocorridoEm?:string|null},usuarioId:number|null){return transacaoPecuaria(tx=>operacaoIdempotenteTx(tx,input,usuarioId,'BEZERREIRO_IMUNIDADE',async()=>{
 await travarAnimais(tx,[input.animalId]);const exame=await tx.exameAnimal.findFirst({where:{id:input.exameId,animalId:input.animalId,propriedadeId:input.propriedadeId,status:'VALIDO'},include:{tipoExame:true}});if(!exame)throw new RebanhoError('VALIDACAO','Selecione exame válido deste animal e sítio');await conferirAnimalNoFato(tx,input.animalId,input.propriedadeId,exame.data);
 const config=await configuracaoTx(tx,input.propriedadeId);const acompanhamento=await acompanharColostragemTx(tx,{animalId:input.animalId,propriedadeId:input.propriedadeId,data:exame.data},usuarioId);
 const v=await tx.exameImunidadeColostragem.create({data:{acompanhamentoId:acompanhamento.id,exameId:exame.id,metodo:input.metodo,material:input.material,instrumento:input.instrumento,laboratorio:input.laboratorio,ocorridoEm:input.ocorridoEm?new Date(input.ocorridoEm):null,politicaSnapshot:JSONseguro({configuracao:config?.imunidade??null,formato:exame.formatoSnapshot}),criadoPorId:usuarioId}});await auditar(tx,{entidade:'ExameImunidadeColostragem',entidadeId:v.id,animalId:input.animalId,propriedadeId:input.propriedadeId,usuarioId,acao:'VINCULO_EXAME',depois:v});return{id:v.id,exameId:v.exameId};
}));}
export async function consultarCustosBezerreiro(propriedadeId:number,q:ConsultaBezerreiro,verValores:boolean){return prisma.$transaction(async tx=>{
 const ps = await tx.participacaoBezerreiro.findMany({
   where: escopoParticipacao(propriedadeId, q),
   select: {
     animalId: true, desde: true, ate: true, perfil: { select: { loteId: true } },
     animal: { select: { brinco: true, nome: true } },
   },
 });
 const permanencias = agruparPorAnimal(ps);
 const ids = [...permanencias.keys()];
 const dados = new Map(ids.map(id => [id, {
   animalId: id, ...permanencias.get(id)![0].animal,
   litros: D(0), custo: D(0), referencia: D(0), pendencias: 0, pendenciasR07: 0,
   sanitario: D(0), pendenciasSanidade: 0,
 }]));
 const ofertas = ids.length ? await tx.ofertaBezerreiro.findMany({
   where: { propriedadeId, status: 'CONFIRMADO', ...(q.perfilId ? { perfilId: q.perfilId } : {}),
     data: { ...(q.de ? { gte: dia(q.de) } : {}), ...(q.ate ? { lte: dia(q.ate) } : {}) },
     grupos: { some: { itemConsumo: { FornecimentoNutricionalLeite: {
       status: 'CONFIRMADO', parcelas: { some: { animalId: { in: ids } } },
     } } } },
   },
   select: { grupos: { select: { itemConsumo: { select: { FornecimentoNutricionalLeite: { select: {
     status: true, data: true, quantidadeLitros: true,
     movimentos: { select: { movimentoId: true, quantidadeLitros: true } },
     parcelas: { select: { animalId: true, quantidadeLitros: true } },
     referencias: { orderBy: { versao: 'desc' }, take: 1, select: { valorTotal: true } },
   } } } } } } },
 }) : [];
 const grupos = ofertas.flatMap(o => o.grupos);
 const destinos = await destinosIndividuaisTx(tx, propriedadeId, ids, q.de ? dia(q.de) : undefined, q.ate ? dia(q.ate) : undefined, { incluirColostro: true });
 const valores = await valoresMovimentosLeiteTx(tx, [
   ...grupos.flatMap(g => g.itemConsumo?.FornecimentoNutricionalLeite?.movimentos.map(m => m.movimentoId) ?? []),
   ...destinos.map(d => d.movimentoId),
 ]);
 const temDestinos = await somarDestinosIndividuaisTx(tx, propriedadeId, destinos, ps, valores, dados);
 const constaNaData = (id: string, data: Date) => permanencias.get(id)?.some(p => p.desde <= data && (!p.ate || p.ate > data));
 for (const g of grupos) {
   const f = g.itemConsumo?.FornecimentoNutricionalLeite;
   if (!f || f.status !== 'CONFIRMADO') continue;
   const custos = f.movimentos.map(m => valores.get(m.movimentoId)?.valorTotal ?? null);
   const saldo = f.movimentos.reduce((s, m) => s.minus(m.quantidadeLitros), f.quantidadeLitros);
   const total = saldo.isZero() && custos.length && custos.every(v => v != null)
     ? custos.reduce((n, v) => n.plus(v!), D(0)) : null;
   const atribuidos = custosPorAnimal(f, total);
   const refs = custosPorAnimal(f, f.referencias[0]?.valorTotal);
   for (const p of f.parcelas) {
     const a = dados.get(p.animalId);
     if (!a || !p.quantidadeLitros.gt(0) || !constaNaData(p.animalId, f.data)) continue;
     a.litros = a.litros.plus(p.quantidadeLitros);
     const custo = atribuidos.get(p.animalId), ref = refs.get(p.animalId);
     if (custo == null) a.pendencias++;
     else a.custo = a.custo.plus(custo);
     if (ref == null) a.pendenciasR07++;
     else a.referencia = a.referencia.plus(ref);
   }
 }
 // O fornecimento ligado a um destino ativo já entrou pelos movimentos de leite.
 const colostros = ids.length ? await custosFornecimentosColostroTx(tx, propriedadeId, { de: q.de, ate: q.ate, animalIds: ids }) : [];
 for (const c of colostros) {
   const a = dados.get(c.animalId);
   if (!a || !constaNaData(c.animalId, dia(c.data))) continue;
   a.litros = a.litros.plus(c.quantidadeLitros ?? 0);
   a.pendenciasR07++;
   if (c.pendente) a.pendencias++;
   if (c.valorTotal != null) a.custo = a.custo.plus(c.valorTotal);
 }
 const fontes = ids.length ? await carregarFontesCustoTx(tx, propriedadeId, {
   animalIds: ids, incluirDiariasDoGrupo: true, omitirVinculosProtocolo: true,
   // Um fechamento pode acabar depois da consulta e ainda cobrir dias da permanência.
   ...(q.de && q.ate ? { periodoFatos: { inicio: q.de, fim: q.ate }, fechamentosSobrepostos: true } : {}),
 }) : [];
 const recorte=await recortarFontesCustosBezerreiroTx(tx,propriedadeId,fontes,ps,q),aplicaveis=recorte.fontes;
 // SANIDADE prevalece; cada ingrediente conserva a chave do componente no consolidador comum.
 const sanitarias = agruparPorAnimal(aplicaveis.filter(f => f.classificacao?.finalidade === 'SANIDADE'));
 const outrosAlimentos = agruparPorAnimal(aplicaveis.filter(f => f.tipo === 'NUTRICAO' && f.classificacao?.finalidade !== 'SANIDADE'));
 for (const [id, a] of dados) {
   const s = consolidarCustos((sanitarias.get(id) ?? []).flatMap(componentesDaFonte), true);
   const n = consolidarCustos((outrosAlimentos.get(id) ?? []).flatMap(componentesDaFonte), true);
   a.sanitario = D(s.totalConhecido ?? 0);
   a.pendenciasSanidade = s.componentesPendentes;
   a.custo = a.custo.plus(n.totalConhecido ?? 0);
   a.pendencias += n.componentesPendentes;
 }
 const porAnimal = [...dados.values()];
 const qtd = porAnimal.reduce((n, a) => n.plus(a.litros), D(0));
 const alim = porAnimal.reduce((n, a) => n.plus(a.custo), D(0));
 const san = porAnimal.reduce((n, a) => n.plus(a.sanitario), D(0));
 const refs = porAnimal.reduce((n, a) => n.plus(a.referencia), D(0));
 const pend = porAnimal.reduce((n, a) => n + a.pendencias, 0);
 const pendSan = porAnimal.reduce((n, a) => n + a.pendenciasSanidade, 0);
 const lacunas = [
   ...(temDestinos ? ['Os destinos individuais de leite não têm referência comercial vinculada'] : []),
   'Origens consumidas ainda sem custo ficam a apurar',
   'Ausência de registro não comprova custo zero',
   'Procedimentos sem classificação sanitária não são rateados',
   ...(recorte.recortePendente ? ['Há custo nutricional com período parcialmente coberto ou sem dias comprovados; o valor do recorte permanece pendente, sem rateio por dia presumido'] : []),
 ];
 return {
   alimentacao: {
     quantidadeLitros: qtd.toFixed(3), custoConhecido: verValores ? alim.toFixed(2) : null,
     custoCompleto: null, pendencias: pend,
     referenciaR07: verValores && !porAnimal.some(a => a.pendenciasR07) ? refs.toFixed(2) : null,
   },
   sanidade: { custoConhecido: verValores ? san.toFixed(2) : null, pendencias: pendSan },
   totalConhecido: verValores ? alim.plus(san).toFixed(2) : null,
   custoCompleto: null, cobertura: verValores ? 'PARCIAL' : 'OCULTO', lacunas,
   porAnimal: porAnimal.map(a => ({
     animalId: a.animalId, brinco: a.brinco, nome: a.nome, litrosAtribuidos: a.litros.toFixed(3),
     custoAlimentarAtribuido: verValores ? a.custo.toFixed(2) : null,
     custoSanitario: verValores ? a.sanitario.toFixed(2) : null,
     referenciaR07: verValores && !a.pendenciasR07 ? a.referencia.toFixed(2) : null,
     // Um subtotal sem parcelas é diferente de um lançamento documentado a custo zero.
     temAlimentacao: a.litros.gt(0) || outrosAlimentos.has(a.animalId),
     temSanidade: sanitarias.has(a.animalId),
     pendenciasAlimentacao: a.pendencias, pendenciasSanidade: a.pendenciasSanidade,
     pendencias: a.pendencias + a.pendenciasSanidade,
   })),
 };
 });}

export async function consultarUnidadesColostro(propriedadeId:number,q:ConsultaBezerreiro){return prisma.$transaction(async tx=>{const where:Prisma.UnidadeBancoColostroWhereInput={origem:{propriedadeId,status:'CONFIRMADO'},...(q.situacao==='TODAS'?{status:{in:['CONGELADA','RETIRADA']}}:{status:q.situacao??'CONGELADA'})};const [total,itens]=await Promise.all([tx.unidadeBancoColostro.count({where}),tx.unidadeBancoColostro.findMany({where,orderBy:[{dataCongelamento:'asc'},{id:'asc'}],skip:(q.pagina-1)*q.porPagina,take:q.porPagina,include:{fornecimentos:{where:{ativo:true},select:{quantidadeLitros:true}},origensPreparo:{where:{ativo:true},select:{quantidadeLitros:true}},origem:{select:{id:true,versao:true,preparoId:true,loteColostroId:true,amostras:{where:{status:"VALIDO"},orderBy:[{data:"desc"},{criadoEm:"desc"},{id:"desc"}],include:{resultados:{where:{vigente:true}}}}}}}})]);return{itens:itens.map(u=>({id:u.id,codigo:u.codigo,origemId:u.origemId,origemVersao:u.origem.versao,brix:brixOrigem(u.origem),tipo:u.origem.preparoId?'ENRIQUECIDO':'NAO_ENRIQUECIDO',volumeLitros:u.volumeLitros.toFixed(3),saldoRestanteLitros:saldoUnidadeColostro(u.volumeLitros,u.fornecimentos.reduce((n,a)=>n.plus(a.quantidadeLitros),D(0)),u.origensPreparo.reduce((n,a)=>n.plus(a.quantidadeLitros),D(0))).toFixed(3),status:u.status,versao:u.versao,dataCongelamento:textoDia(u.dataCongelamento)})),total,pagina:q.pagina,porPagina:q.porPagina};});}

function brixAplicado(snapshot:Prisma.JsonValue|undefined){if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))return null;const b=snapshot.brix;if(!b||typeof b!=='object'||Array.isArray(b))return null;return{amostraId:typeof b.amostraId==='string'?b.amostraId:null,data:typeof b.data==='string'?b.data:null,resultado:typeof b.resultado==='string'||typeof b.resultado==='number'?b.resultado:null,limiteInclusivo:typeof b.limiteInclusivo==='string'?b.limiteInclusivo:null,situacao:typeof b.situacao==='string'?b.situacao:'PENDENTE'};}
export async function consultarPartidasInsumo(produtoId:string,propriedadeId:number,data?:string){const produto=await prisma.produto.findFirst({where:{id:produtoId,ativo:true},select:{id:true}});if(!produto)throw new RebanhoError('NAO_ENCONTRADO','Produto não encontrado');return(await listarPartidas(produtoId,propriedadeId,data?dia(data):hojeFazendaDate())).filter(p=>D(p.saldo).gt(0));}

/** Seleção histórica independente do universo reduzido do contexto auxiliar. */
export async function consultarPartosColostro(propriedadeId:number,input:{data:string;busca?:string;pagina:number;porPagina:number;partoId?:string;criaId?:string;alvo?:'MATRIZ'|'CRIA'}) {
 const data=dia(input.data),busca=input.busca?.trim(),local:Prisma.LocalizacaoAnimalWhereInput={propriedadeId,desde:{lte:data},OR:[{ate:null},{ate:{gt:data}}]};
 const animal:Prisma.AnimalWhereInput={localizacoes:{some:local}},texto:Prisma.AnimalWhereInput=busca?{OR:[{brinco:{contains:busca,mode:'insensitive'}},{nome:{contains:busca,mode:'insensitive'}}]}:{};
 const cria:Prisma.CriaPartoWhereInput={viva:true,animalId:{not:null},Animal:animal};
 const base:Prisma.PartoAnimalWhereInput={...(input.alvo==='CRIA'?{}:{propriedadeId}),status:'VALIDO',data:{lte:data},...(input.alvo==='CRIA'?{CriaParto:{some:cria}}:{animal})};
 const where:Prisma.PartoAnimalWhereInput={...base,...(busca?{OR:[{propriedadeId,animal:texto},{CriaParto:{some:{...cria,Animal:{...animal,...texto}}}}]}:{})};
 const include={animal:{select:{id:true,brinco:true,nome:true}},CriaParto:{where:cria,include:{Animal:{select:{id:true,brinco:true,nome:true}}}}} satisfies Prisma.PartoAnimalInclude;
 return prisma.$transaction(async tx=>{
  const [total,itens,selecionado]=await Promise.all([tx.partoAnimal.count({where}),tx.partoAnimal.findMany({where,include,orderBy:[{data:'desc'},{id:'asc'}],skip:(input.pagina-1)*input.porPagina,take:input.porPagina}),input.partoId||input.criaId?tx.partoAnimal.findFirst({where:{...base,...(input.partoId?{id:input.partoId}:{CriaParto:{some:{...cria,id:input.criaId}}})},include}):null]);
  const dto=(p:Prisma.PartoAnimalGetPayload<{include:typeof include}>)=>({id:p.id,data:textoDia(p.data),matrizId:p.propriedadeId===propriedadeId?p.animalId:null,matriz:p.propriedadeId===propriedadeId?p.animal:{brinco:'Origem registrada',nome:null},crias:p.CriaParto.map(c=>({id:c.id,animalId:c.animalId,animal:c.Animal}))});
  return{itens:itens.map(dto),total,pagina:input.pagina,porPagina:input.porPagina,selecionado:selecionado?dto(selecionado):null};
 });
}

type CustosBezerreiro=Awaited<ReturnType<typeof consultarCustosBezerreiro>>;
/** Soma custos do bezerreiro apurados por sítio; valor desconhecido em qualquer sítio mantém o total desconhecido. */
export function somarCustosBezerreiro(partes:CustosBezerreiro[],verValores:boolean){
 const soma=(vs:(string|null)[],casas:number)=>vs.some(v=>v==null)?null:vs.reduce((n,v)=>n.plus(v!),D(0)).toFixed(casas);
 return{alimentacao:{quantidadeLitros:soma(partes.map(p=>p.alimentacao.quantidadeLitros),3)??'0.000',custoConhecido:verValores?soma(partes.map(p=>p.alimentacao.custoConhecido),2):null,custoCompleto:null,pendencias:partes.reduce((n,p)=>n+p.alimentacao.pendencias,0),referenciaR07:verValores?soma(partes.map(p=>p.alimentacao.referenciaR07),2):null},
  sanidade:{custoConhecido:verValores?soma(partes.map(p=>p.sanidade.custoConhecido),2):null,pendencias:partes.reduce((n,p)=>n+p.sanidade.pendencias,0)},
  totalConhecido:verValores?soma(partes.map(p=>p.totalConhecido),2):null,custoCompleto:null,cobertura:verValores?'PARCIAL' as const:'OCULTO' as const,
  lacunas:[...new Set(partes.flatMap(p=>p.lacunas))],porAnimal:partes.flatMap(p=>p.porAnimal)};
}
/** Consolidado: cada sítio ativo é apurado com as próprias regras e os resultados são somados. */
export async function consultarCustosBezerreiroConsolidado(q: ConsultaBezerreiro, verValores: boolean) {
  const sitios = await prisma.propriedade.findMany({ where: { ativo: true }, select: { id: true, nome: true } });
  const partes: CustosBezerreiro[] = [];
  // Cada apuração ocupa uma conexão durante a transação. Limitar o paralelismo por solicitação.
  const simultaneos = 2;
  for (let i = 0; i < sitios.length; i += simultaneos) {
    const lote = await Promise.all(sitios.slice(i, i + simultaneos).map(async sitio => {
      const custos = await consultarCustosBezerreiro(sitio.id, q, verValores);
      return { ...custos, porAnimal: custos.porAnimal.map(a => ({ ...a, propriedadeId: sitio.id, sitio: sitio.nome })) };
    }));
    partes.push(...lote);
  }
  return somarCustosBezerreiro(partes, verValores);
}
