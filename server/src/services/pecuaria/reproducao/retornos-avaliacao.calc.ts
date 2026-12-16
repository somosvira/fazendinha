import type { AvaliacaoReprodutiva, DemandaAcompanhamentoReprodutivo, Prisma } from "@prisma/client";
import { demandaDispensada, type DecisaoOperacionalDemanda } from "./agenda-demanda.calc.js";

type Demanda = Pick<DemandaAcompanhamentoReprodutivo, "id" | "animalId" | "tentativaId" | "gestacaoId" | "finalidade" | "regraSnapshot" | "previstaPara"> & {
  decisaoOperacional: DecisaoOperacionalDemanda | null;
};
type Exame = {
  tipoExameId: string;
  finalidadePrincipal: string | null;
  demandaAcompanhamentoId: string | null;
  demandaResolvida?: { id: string } | null;
  formatoSnapshot: Prisma.JsonValue;
  realizacao: string;
};
type Interpretacao = {
  id: string;
  exame: Exame;
  GestacaoAnimal: { status: string; encerradaEm: Date | null } | null;
};
type Avaliacao = Pick<AvaliacaoReprodutiva, "id" | "propriedadeId" | "animalId" | "data" | "retornoEm" | "gestacaoId" | "tentativaId">;
type Retorno = Avaliacao & { retornoEm: Date; finalidade: string; tipoExameId: string | null };

const registro = (v: Prisma.JsonValue) => v && typeof v === "object" && !Array.isArray(v) ? v : {};

function compativel(d: Demanda, a: Avaliacao, exame: Exame) {
  if (d.animalId !== a.animalId || d.finalidade !== exame.finalidadePrincipal) return false;
  if (exame.demandaAcompanhamentoId && d.id !== exame.demandaAcompanhamentoId) return false;
  // Uma tarefa de protocolo pode gerar demanda antes de haver tentativa ou gestação.
  // Sem essas referências, somente o vínculo explícito autoriza a associação.
  if (d.tentativaId && d.tentativaId !== a.tentativaId) return false;
  if (!d.tentativaId && d.gestacaoId && d.gestacaoId !== a.gestacaoId) return false;
  if (!d.tentativaId && !d.gestacaoId && !exame.demandaAcompanhamentoId) return false;
  const regra = registro(d.regraSnapshot);
  return (!regra.tipoExameId || exame.tipoExameId === regra.tipoExameId)
    && (!regra.tipoExameVersao || registro(exame.formatoSnapshot).versao === regra.tipoExameVersao);
}

export function gestacaoEncerradaNaData(gestacao: Interpretacao["GestacaoAnimal"], data: Date) {
  return !!gestacao && (gestacao.status !== "VALIDO" || (!!gestacao.encerradaEm && gestacao.encerradaEm <= data));
}

function chaveRetorno(
  animalId: string,
  a: Pick<Avaliacao, "tentativaId" | "gestacaoId">,
  exame: Pick<Exame, "finalidadePrincipal" | "tipoExameId" | "demandaAcompanhamentoId"> | undefined,
  demandaId = exame?.demandaAcompanhamentoId,
) {
  const finalidade = exame?.finalidadePrincipal ?? "AVALIACAO_REPRODUTIVA";
  const vinculo = finalidade === "DIAGNOSTICO" ? a.tentativaId : a.gestacaoId ?? a.tentativaId;
  return JSON.stringify([animalId, vinculo, finalidade, exame?.tipoExameId, demandaId]);
}

/** O resultado da leitura nunca cria uma demanda. Avaliações vêm da mais recente à mais antiga.
 * Uma nova avaliação substitui a data anterior apenas no mesmo vínculo, finalidade e método.
 * A ausência de vínculo também identifica uma série, por animal, inclusive após transferência. */
export function projetarRetornos(
  avaliacoes: Avaliacao[], interpretacoes: Interpretacao[], demandas: Demanda[], referencia: Date,
) {
  const porId = new Map(interpretacoes.map(i => [i.id, i]));
  const demandasPorAnimal = new Map<string, Demanda[]>();
  for (const d of demandas) {
    const lista = demandasPorAnimal.get(d.animalId) ?? [];
    lista.push(d);
    demandasPorAnimal.set(d.animalId, lista);
  }
  const vistos = new Set<string>();
  const avulsos: Retorno[] = [];
  const porDemanda = new Map<string, Retorno>();
  const proximos = new Map<string, Date | null>();
  function incluir(animalId: string, data: Date | null) {
    const atual = proximos.get(animalId);
    if (data && (!atual || data < atual)) proximos.set(animalId, data);
  }
  for (const a of avaliacoes) {
    if (!proximos.has(a.animalId)) proximos.set(a.animalId, null);
    const i = porId.get(a.id);
    const exame = i?.exame;
    const finalidade = exame?.finalidadePrincipal ?? "AVALIACAO_REPRODUTIVA";
    const tipoExameId = exame?.tipoExameId ?? null;
    const demanda = exame && demandasPorAnimal.get(a.animalId)?.find(d => compativel(d, a, exame));
    const chave = chaveRetorno(a.animalId, a, exame, demanda?.id);
    if (exame?.realizacao === "NAO_REALIZADO" && !a.retornoEm) continue;
    const substituido = vistos.has(chave);
    // A conciliação pode atribuir uma conclusão avulsa à demanda sem mudar
    // o vínculo do exame. Considere também essa ocorrência já atendida.
    if (exame?.demandaResolvida) vistos.add(chaveRetorno(a.animalId, a, exame, exame.demandaResolvida.id));
    if (substituido) continue;
    vistos.add(chave);
    if (!a.retornoEm) continue;
    if (gestacaoEncerradaNaData(i?.GestacaoAnimal ?? null, referencia)) continue;
    const retorno = { ...a, retornoEm: a.retornoEm, finalidade, tipoExameId };
    if (demanda) {
      if (!porDemanda.has(demanda.id)) porDemanda.set(demanda.id, retorno);
    } else {
      avulsos.push(retorno);
      incluir(a.animalId, a.retornoEm);
    }
  }
  const dataDemanda = (d: Demanda) => d.decisaoOperacional?.data ?? porDemanda.get(d.id)?.retornoEm ?? d.previstaPara;
  for (const d of demandas) if (!demandaDispensada(d)) incluir(d.animalId, dataDemanda(d));
  avulsos.sort((a,b) => a.retornoEm.getTime() - b.retornoEm.getTime() || a.id.localeCompare(b.id));
  return { avulsos, porDemanda, proximos, dataDemanda };
}
