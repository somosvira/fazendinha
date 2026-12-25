import { PARTOS_DA_CATEGORIA } from "../pecuaria/rebanho/categorias.js";
import { consultarFornecimentosNutricionaisTx } from "../pecuaria/leite/nutricao.js";
import { env } from "../../env.js";
import { Prisma } from "@prisma/client";
import { DIA_MS, intervalosPresenca, textoDia } from "./presenca.calc.js";
import { calcularNutricao, type FechamentoAnalise, type PresencaDia } from "./nutricao.calc.js";
export async function consultarNutricaoTx(tx:Prisma.TransactionClient,propriedadeId:number|null,inicio:Date,fim:Date){
  const fechamentos=await tx.fechamentoConsumo.findMany({where:{...(propriedadeId==null?{}:{propriedadeId}),status:"CONFIRMADO",inicio:{lte:fim},fim:{gte:inicio}},
    include:{centroCusto:{select:{nome:true}},participacoes:{include:{classificacaoCusto:true}},itens:{include:{movimentoEstoque:{select:{valorTotal:true}}}}}});
  const leites = await consultarFornecimentosNutricionaisTx(tx, fechamentos.flatMap(f => f.itens.map(i => i.id)), true);
  const desde=new Date(Math.min(+inicio,...fechamentos.map(f=>+f.inicio)));const ate=new Date(Math.max(+fim,...fechamentos.map(f=>+f.fim)));
  const locais=await tx.localizacaoAnimal.findMany({where:{...(propriedadeId==null?{}:{propriedadeId}),desde:{lte:ate},OR:[{ate:null},{ate:{gt:desde}}]},
    select: {
      id: true, animalId: true, propriedadeId: true, loteId: true, desde: true, ate: true,
      animal: { select: {
        id: true, sexo: true, dataEntrada: true, partosAntesDaEntrada: true,
        ...PARTOS_DA_CATEGORIA, categoriasManuais: { select: { desde: true, ate: true } },
      } },
    },
  });
  const animais=new Map(locais.map(l=>[l.animalId,l.animal]));
  // Índices montados uma vez: com milhares de animais, filtrar a lista inteira a cada animal e dia ficava quadrático.
  const locaisPorAnimal = new Map<string, typeof locais>();
  for (const local of locais) {
    const lista = locaisPorAnimal.get(local.animalId);
    if (lista) lista.push(local);
    else locaisPorAnimal.set(local.animalId, [local]);
  }
  const locaisPorId=new Map(locais.map(l=>[l.id,l]));
  const presencas:PresencaDia[]=[];
  for(const animal of animais.values()){
    // A população usa só a janela do painel. Cada fechamento continua
    // conciliado em seu período inteiro antes de ratear os centavos abaixo.
    const segmentos=intervalosPresenca(animal,locaisPorAnimal.get(animal.id)??[],inicio,fim);
    for(const s of segmentos){const local=locaisPorId.get(s.localizacaoId)!;
      // Um segmento já vem em ordem de dias: gera as presenças direto, sem lista intermediária.
      for(let t=+s.desde;t<+s.ate;t+=DIA_MS)presencas.push({data:textoDia(new Date(t)),vaca:s.vaca,animalId:animal.id,propriedadeId:local.propriedadeId});
    }
  }
  const diarios:FechamentoAnalise[]=[];
  if(env.NUTRICAO_MENSAL_ENABLED){
    const dias=await tx.consumoDiario.findMany({where:{mes:propriedadeId==null?{}:{propriedadeId},data:{gte:inicio,lte:fim},situacao:"EFETIVADO",participantes:{some:{}}},include:{mes:true,participantes:{include:{classificacaoCusto:true}},itens:{include:{movimentos:true}}}});
    // Índice só quando há dias processados: com um ano de rebanho grande, montá-lo custava mais de um segundo.
    const presencaPorDia=dias.length?new Map(presencas.map(v=>[`${v.animalId}:${v.propriedadeId}:${v.data}`,v])):new Map<string,PresencaDia>();
    const ids = [...new Set(dias.flatMap(d => d.centroCustoId ? [d.centroCustoId] : []))];
    const centros = ids.length ? await tx.centroCusto.findMany({
      where: { id: { in: ids } }, select: { id: true, nome: true },
    }) : [];
    const nomeCentro = new Map(centros.map(c => [c.id, c.nome]));
    for(const d of dias){if(!d.centroCustoId)continue;diarios.push({id:d.id,propriedadeId:d.mes.propriedadeId,centroCustoId:d.centroCustoId,centroCustoNome:nomeCentro.get(d.centroCustoId)??"Centro histórico",inicio:d.data,fim:d.data,animalDias:d.participantes.length,
      participacoes:d.participantes.map(p=>({...p,dias:1,finalidade:p.classificacaoCusto?.finalidade??null,intervalos:[{desde:d.data,ate:new Date(+d.data+86400000),vaca:presencaPorDia.get(`${p.animalId}:${d.mes.propriedadeId}:${textoDia(d.data)}`)?.vaca??null}]})),
      itens:d.itens.map(i=>({id:i.id,produtoId:i.produtoId,unidade:i.unidade,quantidadeConfirmada:i.confirmada.toFixed(3),custoConhecido:i.custoLiquido.toFixed(2),movimentoEstoqueId:i.movimentos.length===1?i.movimentos[0].movimentoId:null}))});}
  }
  return calcularNutricao(presencas,[...diarios,...fechamentos.map(f=>({...f,centroCustoNome:f.centroCusto.nome,
    participacoes:f.participacoes.map(p=>({...p,finalidade:p.classificacaoCusto?.finalidade??null,
      intervalos:animais.has(p.animalId)?intervalosPresenca(animais.get(p.animalId)!,(locaisPorAnimal.get(p.animalId)??[]).filter(l=>l.propriedadeId===f.propriedadeId&&l.loteId===f.loteId),f.inicio,f.fim):[]})),
    itens:f.itens.map(i=>({...i,quantidadeConfirmada:i.quantidadeConfirmada.toString(),custoConhecido:i.quantidadeConfirmada.isZero()?"0":leites.has(i.id)?leites.get(i.id)!.custoProducao:i.situacaoCusto==="CONHECIDO"?i.movimentoEstoque?.valorTotal?.toFixed(2)??null:null}))}))],textoDia(inicio),textoDia(fim));
}
