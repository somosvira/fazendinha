import type { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { participacaoExternaValida } from "./acompanhamento.js";

const camposParticipacao = {
  id: true, animalId: true, propriedadeId: true,
  protocolo: { select: { id: true, nome: true, tipo: true } },
  rodada: { select: { id: true, nome: true } },
} satisfies Prisma.ParticipacaoProtocoloSelect;
const camposTarefa = { id: true, execucao: { select: camposParticipacao } } satisfies Prisma.TarefaProtocoloSelect;
const camposProduto = { nome: true, unidade: true } satisfies Prisma.ProdutoSelect;
const dadosFicha = {
  tarefa: { select: camposTarefa },
  vinculosProtocolo: { select: { origem: true, estado: true, tarefa: { select: camposTarefa } } },
  participacoesExplicitas: { where: { revogadoEm: null }, select: {
    participacaoId: true, propriedadeId: true, snapshot: true, participacao: { select: camposParticipacao },
  } },
  MaterialGenetico: { select: { nome: true } },
  PartidaProduto: { select: { id: true, codigo: true, produto: { select: camposProduto } } },
  MovimentoEstoque: { select: { propriedadeId: true, produto: { select: camposProduto } } },
} satisfies Prisma.TentativaReprodutivaInclude;
type TentativaFicha = Prisma.TentativaReprodutivaGetPayload<{ include: typeof dadosFicha }>;
type ParticipacaoFicha = Prisma.ParticipacaoProtocoloGetPayload<{ select: typeof camposParticipacao }>;

function objetoJson(valor: Prisma.JsonValue | undefined) {
  return valor && typeof valor === "object" && !Array.isArray(valor) ? valor : null;
}

function textoJson(valor: Prisma.JsonValue | undefined) {
  return typeof valor === "string" && valor.trim() ? valor : null;
}

function vinculoFicha(participacao: ParticipacaoFicha, tarefaId: string | null) {
  return { tarefaId, participacaoId: participacao.id, propriedadeId: participacao.propriedadeId,
    protocolo: { id: participacao.protocolo.id, nome: participacao.protocolo.nome }, programacao: participacao.rodada };
}

function projetarTentativaFicha(tentativa: TentativaFicha, registroComprovado: boolean) {
  const { tarefa, vinculosProtocolo, participacoesExplicitas, MaterialGenetico, PartidaProduto, MovimentoEstoque, ...fato } = tentativa;
  const doAnimal = (p: ParticipacaoFicha) => p.animalId === fato.animalId && p.protocolo.tipo === "REPRODUTIVO";
  const vinculos = vinculosProtocolo.filter(v => doAnimal(v.tarefa.execucao));
  const execucao = vinculos.find(v => v.origem === "EXECUCAO" && v.estado === "ATUAL") ?? vinculos.find(v => v.origem === "EXECUCAO");
  const tarefaLegada = !vinculosProtocolo.length && tarefa && doAnimal(tarefa.execucao) ? tarefa : null;
  const tarefaVinculada = execucao?.tarefa ?? vinculos.find(v => v.estado === "ATUAL")?.tarefa ?? tarefaLegada;
  const idAssociacao = participacaoExternaValida(tentativa);
  const associacao = participacoesExplicitas.find(v => v.participacaoId === idAssociacao &&
    doAnimal(v.participacao) && v.participacao.propriedadeId === fato.propriedadeId);
  const avulsa = (fato.origem === "MANUAL" && registroComprovado && !tarefa && !vinculosProtocolo.length) || !!associacao;
  const origemManejo = execucao || tarefaLegada ? "PROTOCOLO" as const : avulsa ? "AVULSA" as const : "DESCONHECIDA" as const;
  const vinculoProtocolo = tarefaVinculada ? vinculoFicha(tarefaVinculada.execucao, tarefaVinculada.id)
    : associacao ? vinculoFicha(associacao.participacao, null) : null;

  const material = objetoJson(objetoJson(fato.geneticaSnapshot)?.material);
  const snapshotPartida = objetoJson(material?.partida);
  const produto = PartidaProduto?.produto ?? (MovimentoEstoque?.propriedadeId === fato.propriedadeId ? MovimentoEstoque?.produto : null);
  const idPartida = textoJson(snapshotPartida?.id) ?? PartidaProduto?.id ?? null;
  const codigoPartida = textoJson(snapshotPartida?.codigo) ?? textoJson(snapshotPartida?.numero) ?? PartidaProduto?.codigo ?? null;
  const nome = textoJson(material?.nome) ?? MaterialGenetico?.nome ?? null;
  const nomeProduto = textoJson(material?.nomeProduto) ?? produto?.nome ?? null;
  const unidade = textoJson(material?.unidadeProduto) ?? produto?.unidade ?? null;
  const materialUtilizado = nome || nomeProduto || unidade || idPartida || codigoPartida
    ? { nome, nomeProduto, unidade, partida: idPartida || codigoPartida ? { id: idPartida, codigo: codigoPartida } : null } : null;
  const numeroTentativa = fato.origem === "MANUAL" && (registroComprovado || origemManejo === "PROTOCOLO") && fato.ordem > 0 ? fato.ordem : null;
  return { ...fato, origemManejo, vinculoProtocolo, materialUtilizado, numeroTentativa };
}

/** Preserva a consulta coletiva e carrega a proveniência da ficha em lote, sem expor relações brutas. */
export async function listarTentativasPainel(propriedadeId: number | null, animalId?: string) {
  const fatos = {
    where: { ...(propriedadeId == null ? {} : { propriedadeId }), ...(animalId ? { animalId } : {}) },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
  } satisfies Prisma.TentativaReprodutivaFindManyArgs;
  if (!animalId) return prisma.tentativaReprodutiva.findMany(fatos);
  const [tentativas, registros] = await Promise.all([
    prisma.tentativaReprodutiva.findMany({ ...fatos, include: dadosFicha }),
    prisma.auditoriaPecuaria.findMany({
      where: { ...fatos.where, entidade: "TentativaReprodutiva", acao: "REGISTRO" },
      select: { entidadeId: true, propriedadeId: true },
    }),
  ]);
  const propriedadesDosRegistros = new Map(registros.map(registro => [registro.entidadeId, registro.propriedadeId]));
  return tentativas.map(tentativa => projetarTentativaFicha(tentativa, propriedadesDosRegistros.get(tentativa.id) === tentativa.propriedadeId));
}
