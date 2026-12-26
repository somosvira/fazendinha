import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { projetarRetornos } from "../pecuaria/reproducao/retornos-avaliacao.calc.js";
import { dataCivil } from "../pecuaria/sanidade/alertas/datas.calc.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

const finalidades: Record<string, string> = {
  DIAGNOSTICO: "Diagnóstico de gestação", RECONFIRMACAO: "Reconfirmação de gestação",
  APTIDAO_REPRODUTIVA: "Avaliação de aptidão", AVALIACAO_REPRODUTIVA: "Avaliação reprodutiva",
};

function retornoDaConduta(condutas: Prisma.JsonValue): Date | null {
  if (!Array.isArray(condutas)) return null;
  for (const c of condutas) {
    if (!c || typeof c !== "object" || Array.isArray(c) || c.tipo !== "RETORNO" || typeof c.retornoEm !== "string") continue;
    const data = dataCivil(c.retornoEm);
    if (Number.isFinite(+data) && data.toISOString().slice(0, 10) === c.retornoEm) return data;
  }
  return null;
}

// O histórico autorizado inclui exames sem retorno. Um exame posterior pode
// encerrar o cuidado mesmo sem gerar um novo prazo para a matriz.
async function lerRetornos(ctx: ContextoAvisos) {
  const hoje = dataCivil(ctx.hoje);
  const local = {
    propriedadeId: ctx.propriedadeId ?? undefined,
    desde: { lte: hoje }, OR: [{ ate: null }, { ate: { gt: hoje } }],
  };
  const realizado = { status: "VALIDO", realizacao: "REALIZADO", data: { lte: hoje } } as const;
  const exames = await prisma.exameAnimal.findMany({
    where: {
      ...realizado, interpretacao: { isNot: null },
      animal: {
        sexo: "F", dataEntrada: { lte: hoje }, localizacoes: { some: local },
        baixas: { none: { estornadaEm: null, data: { lte: hoje } } },
        exameAnimals: { some: { ...realizado, interpretacao: { OR: [
          { retornoEm: { not: null } }, { retornoAptidaoEm: { not: null } },
          { condutasContextuais: { array_contains: [{ tipo: "RETORNO" }] } },
        ] } } },
      },
    },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
    select: {
      id: true, animalId: true, propriedadeId: true, data: true, tipoExameId: true, realizacao: true,
      finalidades: true, finalidadePrincipal: true, formatoSnapshot: true, demandaAcompanhamentoId: true,
      demandaResolvida: { select: { id: true } },
      animal: { select: { brinco: true, nome: true, localizacoes: { where: local, select: { propriedadeId: true }, take: 1 } } },
      interpretacao: { select: {
        retornoEm: true, retornoAptidaoEm: true, condutasContextuais: true, tentativaId: true, gestacaoId: true,
        GestacaoAnimal: { select: { status: true, encerradaEm: true } },
      } },
    },
  });
  const ids = [...new Set(exames.map(e => e.animalId))];
  if (!ids.length) return null;
  const [demandas, necessidades] = await Promise.all([
    prisma.demandaAcompanhamentoReprodutivo.findMany({
      where: { animalId: { in: ids }, dataReferencia: { lte: hoje } },
      orderBy: [{ previstaPara: "asc" }, { ocorrencia: "asc" }, { id: "asc" }],
      select: {
        id: true, estado: true, animalId: true, tentativaId: true, gestacaoId: true, tarefaId: true,
        finalidade: true, regraSnapshot: true, previstaPara: true, decisaoOperacional: true,
        tarefa: { select: { dispensadaEm: true, execucao: { select: { canceladaEm: true } } } },
      },
    }),
    prisma.necessidadeReprodutiva.findMany({
      where: {
        animalId: { in: ids }, convergidaParaId: null,
        OR: [{ tipo: "RETORNO_VENCIDO" }, { demandaId: { not: null } }],
      },
      select: {
        tipo: true, origemId: true, demandaId: true, propriedadeId: true,
        situacao: true, decisao: true, revisaoEm: true, alertaId: true,
      },
    }),
  ]);
  const publicados = necessidades.flatMap(n => n.alertaId ? [n.alertaId] : []);
  const alertas = publicados.length ? await prisma.alerta.findMany({
    where: {
      id: { in: publicados }, proprietario: "fazendinha", produtor: "reproducao", ciclo: "ABERTO",
      propriedadeId: ctx.propriedadeId ?? undefined, sujeitoTipo: "ANIMAL",
      OR: [{ visivelDesde: null }, { visivelDesde: { lte: hoje } }],
    },
    select: { id: true, propriedadeId: true, sujeitoId: true, visivelDesde: true },
  }) : [];
  return { exames, demandas, necessidades, alertas };
}

type Fontes = NonNullable<Awaited<ReturnType<typeof lerRetornos>>>;

export function projetarRetornosGerenciais(ctx: ContextoAvisos, fontes: Fontes): Aviso[] {
  const { exames, demandas, necessidades, alertas } = fontes;
  const hoje = dataCivil(ctx.hoje);
  const avaliacoes = exames.flatMap(exame => {
    const i = exame.interpretacao;
    if (!i) return [];
    return [{
      id: exame.id, animalId: exame.animalId, propriedadeId: exame.propriedadeId, data: exame.data,
      tentativaId: i.tentativaId, gestacaoId: i.gestacaoId, retornoEm: i.retornoEm ?? retornoDaConduta(i.condutasContextuais),
      retornoAptidaoEm: i.retornoAptidaoEm, GestacaoAnimal: i.GestacaoAnimal, exame,
    }];
  });
  const agenda = projetarRetornos(avaliacoes, avaliacoes, demandas.filter(d => d.estado === "PENDENTE"), hoje);
  const avulsos = new Set(agenda.avulsos.map(a => a.id));
  const vinculos = new Map([...agenda.porDemanda].map(([id, a]) => [a.id, id]));
  const porDemanda = new Map(demandas.map(d => [d.id, d]));
  const porExame = new Map(necessidades.filter(n => n.tipo === "RETORNO_VENCIDO").map(n => [n.origemId, n]));
  const formais = new Map(necessidades.filter(n => n.demandaId).map(n => [n.demandaId, n]));
  const visiveis = new Map(alertas.map(a => [a.id, a]));
  const ultimaAptidao = new Map<string, Date>();
  const avisos: Aviso[] = [];
  // Mesma precedência de retorno de aptidão e mesma série por finalidade,
  // método e vínculo que o produtor reprodutivo. A consulta não o executa.
  for (const a of avaliacoes) {
    const e = a.exame;
    const posterior = ultimaAptidao.get(a.animalId);
    if (!posterior && e.finalidades.includes("APTIDAO_REPRODUTIVA")) ultimaAptidao.set(a.animalId, a.data);
    const retorno = a.retornoAptidaoEm ?? a.retornoEm;
    const sitio = e.animal.localizacoes[0]?.propriedadeId;
    if (!retorno || !sitio || (ctx.propriedadeId != null && sitio !== ctx.propriedadeId)) continue;
    const aptidao = !!a.retornoAptidaoEm || e.finalidadePrincipal === "APTIDAO_REPRODUTIVA";
    if (aptidao && posterior && posterior >= retorno && posterior > e.data) continue;
    const demandaId = aptidao ? undefined : vinculos.get(e.id);
    const d = demandaId ? porDemanda.get(demandaId) : undefined;
    if (!aptidao && !d && (!avulsos.has(e.id) || e.demandaAcompanhamentoId)) continue;
    if (d?.tarefa?.dispensadaEm || d?.tarefa?.execucao.canceladaEm) continue;
    const n = d ? formais.get(d.id) : porExame.get(e.id);
    if (n && (n.propriedadeId !== sitio || ["RESOLVIDO", "DISPENSADO", "ENCERRADO"].includes(n.situacao))) continue;
    const alerta = n?.alertaId ? visiveis.get(n.alertaId) : undefined;
    if (n?.alertaId && (!alerta || alerta.sujeitoId !== a.animalId || alerta.propriedadeId !== sitio)) continue;
    const decisao = d?.decisaoOperacional?.tipo ?? n?.decisao;
    if (decisao === "DISPENSAR" || decisao === "RETIRAR") continue;
    const suspenso = decisao === "SUSPENDER";
    const remarcado = decisao === "REAGENDAR";
    const prevista = suspenso || remarcado ? d?.decisaoOperacional?.data ?? n?.revisaoEm : retorno;
    if (!prevista) continue;
    const data = prevista.toISOString().slice(0, 10);
    if (data > ctx.ate) continue;
    const finalidade = aptidao ? finalidades.APTIDAO_REPRODUTIVA : finalidades[e.finalidadePrincipal ?? ""] ?? "Avaliação reprodutiva";
    const situacao = suspenso ? "Revisão da suspensão" : data < ctx.hoje ? "Retorno pendente" : remarcado ? "Reagendado" : "Agendado";
    avisos.push({
      chave: d ? `retorno-demanda:${d.id}` : `retorno-exame:${e.id}`,
      eixo: "pecuaria", subeixo: "Reprodução", propriedadeId: sitio,
      titulo: `Matriz ${e.animal.brinco} · ${suspenso ? "Revisão" : "Retorno"}`,
      resumo: finalidade, situacao, data,
      antecedencia: alerta?.visivelDesde ? Math.max(0, Math.round((+prevista - +alerta.visivelDesde) / 86_400_000)) : 7,
      atencao: data < ctx.hoje ? "critica" : "preventiva",
      origem: "Pecuária → Reprodução → Avaliações e retornos",
      detalhes: [
        ["Matriz", [e.animal.brinco, e.animal.nome].filter(Boolean).join(" · ")],
        ["Finalidade", finalidade],
        ["Origem do prazo", suspenso ? "Revisão de suspensão" : remarcado ? "Reagendamento" : "Retorno informado na avaliação"],
      ],
    });
  }
  return avisos;
}

export async function avisosRetornos(ctx: ContextoAvisos): Promise<Aviso[]> {
  const fontes = await lerRetornos(ctx);
  return fontes ? projetarRetornosGerenciais(ctx, fontes) : [];
}
