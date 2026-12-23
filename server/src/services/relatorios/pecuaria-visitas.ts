import { Prisma, type AtividadeVisita, type VisitaVeterinaria } from "@prisma/client";
import { prisma } from "../../db.js";
import { consultarAlertasRelatorio } from "../pecuaria/sanidade/alertas/consulta-alertas.js";
import { diaCivil } from "../pecuaria/sanidade/alertas/datas.calc.js";
import { booleano, brinco, data, dia, fonte, numero, texto } from "./pecuaria-campos.js";
import { ErroRelatorio, type Contexto, type Fonte, type Linha, type Resultado } from "./tipos.js";

const eixo = "Visitas veterinárias";
const visita = [
  data("data", "Data da visita"),
  texto("visita", "Visita"),
  texto("responsavel", "Responsável pela visita"),
  texto("situacaoVisita", "Situação da visita"),
  data("encerramento", "Data de encerramento"),
];
const atividade = [
  texto("atividade", "Atividade"),
  texto("tipo", "Tipo de atividade"),
  numero("ordem", "Ordem da atividade"),
  booleano("extra", "Atividade extra"),
];
const totais = [
  numero(
    "participacoes",
    "Participações",
    undefined,
    "Um animal em duas atividades conta como duas participações.",
  ),
  numero("confirmados", "Confirmados"),
  numero("pendentes", "Pendentes"),
  numero("naoAtendidos", "Não atendidos"),
  numero("adiados", "Adiados"),
  numero("regularizacoes", "Regularizações pendentes"),
];
export const fontesVisitas: Fonte[] = [
  fonte(
    "visitas",
    eixo,
    "Visitas veterinárias",
    "Uma visita por linha",
    [...visita, numero("atividades", "Atividades"), numero("animais", "Animais distintos"), ...totais],
    {
      padrao: ["data", "visita", "responsavel", "situacaoVisita", "atividades", "animais"],
      aviso: "Visitas pela data agendada, inclusive sem atividades. As contagens refletem a situação atual.",
    },
  ),
  fonte(
    "atividadesVisita",
    eixo,
    "Atividades das visitas",
    "Uma atividade por visita",
    [...visita, ...atividade, ...totais],
    {
      padrao: ["data", "visita", "atividade", "participacoes", "confirmados", "pendentes"],
      aviso: "A data é a da visita. As contagens se referem aos participantes de cada atividade.",
    },
  ),
  fonte(
    "participantesVisita",
    eixo,
    "Participantes das visitas",
    "Um animal por atividade da visita",
    [
      ...visita,
      ...atividade,
      brinco,
      texto("nome", "Nome do animal"),
      numero("posicao", "Ordem do participante"),
      texto("situacao", "Situação da participação"),
      booleano("regularizacao", "Regularização pendente"),
      booleano("tarefa", "Tarefa vinculada"),
      texto("fato", "Tipo de registro vinculado"),
    ],
    {
      chaveAnimal: "animalId",
      dataEvento: "data",
      padrao: ["data", "visita", "atividade", "animal", "situacao", "regularizacao"],
      aviso:
        "Identificação atual do animal e situação registrada na visita. A participação por si só não confirma um procedimento.",
    },
  ),
  fonte(
    "alertas",
    "Alertas",
    "Alertas da Pecuária",
    "Uma necessidade visível por linha",
    [
      brinco,
      texto("nome", "Nome do animal"),
      texto("lote", "Lote atual"),
      texto("area", "Área do cuidado"),
      texto("tipo", "Tipo de cuidado"),
      texto("titulo", "Cuidado"),
      texto("motivo", "Motivo do alerta"),
      texto("produto", "Produto indicado"),
      texto("disposicao", "Grupo de alertas"),
      texto("situacao", "Situação atual"),
      texto("ciclo", "Ciclo do alerta"),
      data("referencia", "Data de referência"),
      data("atencao", "Data de atenção"),
      data("prazo", "Prazo"),
      data("visivelDesde", "Visível desde"),
      numero("revisao", "Revisão do alerta"),
    ],
    {
      periodo: false,
      chaveAnimal: "animalId",
      dataEvento: "atencao",
      padrao: ["animal", "lote", "titulo", "disposicao", "situacao", "atencao", "prazo"],
      aviso:
        "Posição atual, incluindo o histórico e os alertas sem data. O sítio e o lote do animal são os atuais. A data de atenção não confirma atendimento.",
    },
  ),
];

const rotulos: Record<string, string> = {
  AVALIACAO_REPRODUTIVA: "Avaliação reprodutiva",
  APLICACAO_SANITARIA: "Aplicação sanitária",
  EXAME_SANITARIO: "Exame sanitário",
  INICIAR_SANITARIO: "Início de protocolo sanitário",
  INICIAR_IATF: "Início de IATF",
  TAREFA_IATF: "Tarefa de IATF",
  NAO_ATENDIDO: "Não atendido",
  AplicacaoProduto: "Aplicação de produto",
  ExameAnimal: "Exame do animal",
  AvaliacaoReprodutiva: "Avaliação reprodutiva",
  TentativaReprodutiva: "Tentativa reprodutiva",
  ExecucaoProtocoloSanitario: "Execução de protocolo sanitário",
  TarefaIatf: "Tarefa de IATF",
  ParticipanteIatf: "Participação em IATF",
  ATENCAO: "Demandam atenção",
  PROXIMOS: "Próximos",
  PROGRAMADOS: "Programados / adiados",
  HISTORICO: "Histórico",
  CONFERENCIA_INICIAL: "Conferência inicial",
  NECESSITA_REVISAO: "Necessita revisão",
  REVISAO: "Necessita revisão",
  PROXIMO: "Próximo",
  SUSPENSO: "Suspenso até revisão",
  SECAGEM_PREVISTA: "Aviso de secagem",
  IDADE: "Por idade",
  DATA_FIXA: "Por data fixa",
  PROGRAMACAO: "Programação sanitária",
  TENTATIVA_APOS_PREPARO: "Tentativa após preparo",
  DG_VENCIDO: "Diagnóstico vencido",
  RECONFIRMACAO_VENCIDA: "Reconfirmação vencida",
  AVALIACAO_NECESSARIA: "Avaliação necessária",
  AVALIACAO_DESATUALIZADA: "Avaliação desatualizada",
  DISPOSITIVO_SEM_RETIRADA: "Retirada física pendente",
};
const rotulo = (v: string) => rotulos[v] ?? v.charAt(0) + v.slice(1).toLowerCase().replaceAll("_", " ");
type Visita = Pick<VisitaVeterinaria, "data" | "nome" | "status" | "responsavel" | "encerradaEm">;
type Atividade = Pick<AtividadeVisita, "nome" | "ordem" | "tipo" | "extra">;
const dadosVisita = (v: Visita) => ({
  data: dia(v.data),
  visita: v.nome,
  responsavel: v.responsavel,
  situacaoVisita: rotulo(v.status),
  encerramento: v.encerradaEm ? diaCivil(v.encerradaEm) : null,
});
const dadosAtividade = (a: Atividade) => ({
  atividade: a.nome,
  ordem: a.ordem,
  tipo: rotulo(a.tipo),
  extra: a.extra,
});

type Resumo = Visita & {
  participacoes: number;
  confirmados: number;
  pendentes: number;
  naoAtendidos: number;
  adiados: number;
  regularizacoes: number;
} & ({ atividades: number; animais: number } | { atividade: string; tipo: string; ordem: number; extra: boolean });

function camposResumo(r: Resumo): Linha {
  if ("atividade" in r) return dadosAtividade({ nome: r.atividade, tipo: r.tipo, ordem: r.ordem, extra: r.extra });
  return { atividades: r.atividades, animais: r.animais };
}

async function resumos(q: Contexto, porAtividade: boolean): Promise<Resultado> {
  // Preserva visitas vazias e conta cada animal uma só vez no total da visita.
  const registros = await prisma.$queryRaw<Resumo[]>(Prisma.sql`
    SELECT v.data, v.nome, v.status, v.responsavel, v."encerradaEm",
      ${
        porAtividade
          ? Prisma.sql`a.nome AS atividade, a.tipo, a.ordem, a.extra`
          : Prisma.sql`COUNT(DISTINCT a.id)::int AS atividades, COUNT(DISTINCT p."animalId")::int AS animais`
      },
      COUNT(p.id)::int AS participacoes,
      COUNT(*) FILTER (WHERE p.status='CONFIRMADO')::int AS confirmados,
      COUNT(*) FILTER (WHERE p.status='PENDENTE')::int AS pendentes,
      COUNT(*) FILTER (WHERE p.status='NAO_ATENDIDO')::int AS "naoAtendidos",
      COUNT(*) FILTER (WHERE p.status='ADIADO')::int AS adiados,
      COUNT(*) FILTER (WHERE p."regularizacaoPendente")::int AS regularizacoes
    FROM pecuaria."VisitaVeterinaria" v
    ${porAtividade ? Prisma.sql`JOIN` : Prisma.sql`LEFT JOIN`} pecuaria."AtividadeVisita" a ON a."visitaId"=v.id
    LEFT JOIN pecuaria."ParticipanteVisita" p ON p."atividadeId"=a.id
    WHERE v."propriedadeId"=${q.propriedadeId} AND v.data BETWEEN ${q.inicio}::date AND ${q.fim}::date
    GROUP BY v.id ${porAtividade ? Prisma.sql`, a.id` : Prisma.empty}
    ORDER BY v.data DESC, v."criadoEm" DESC, v.id ${porAtividade ? Prisma.sql`, a.ordem` : Prisma.empty}
    LIMIT ${q.limite + 1}`);
  return {
    linhas: registros.map((r) => ({
      ...dadosVisita(r),
      ...camposResumo(r),
      participacoes: r.participacoes,
      confirmados: r.confirmados,
      pendentes: r.pendentes,
      naoAtendidos: r.naoAtendidos,
      adiados: r.adiados,
      regularizacoes: r.regularizacoes,
    })),
  };
}

async function participantes(q: Contexto): Promise<Resultado> {
  const registros = await prisma.participanteVisita.findMany({
    where: {
      animalId: q.animalId,
      AtividadeVisita: {
        VisitaVeterinaria: {
          propriedadeId: q.propriedadeId,
          data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
        },
      },
    },
    select: {
      animalId: true,
      ordem: true,
      status: true,
      regularizacaoPendente: true,
      tarefaId: true,
      fatoTipo: true,
      Animal: { select: { brinco: true, nome: true } },
      AtividadeVisita: {
        select: {
          nome: true,
          tipo: true,
          ordem: true,
          extra: true,
          VisitaVeterinaria: {
            select: { data: true, nome: true, status: true, responsavel: true, encerradaEm: true },
          },
        },
      },
    },
    orderBy: [
      { AtividadeVisita: { VisitaVeterinaria: { data: "desc" } } },
      { AtividadeVisita: { visitaId: "asc" } },
      { AtividadeVisita: { ordem: "asc" } },
      { ordem: "asc" },
    ],
    take: q.limite + 1,
  });
  return {
    linhas: registros.map((p) => ({
      ...dadosVisita(p.AtividadeVisita.VisitaVeterinaria),
      ...dadosAtividade(p.AtividadeVisita),
      animalId: p.animalId,
      animal: p.Animal.brinco,
      nome: p.Animal.nome,
      posicao: p.ordem,
      situacao: rotulo(p.status),
      regularizacao: p.regularizacaoPendente,
      tarefa: p.tarefaId != null,
      fato: p.fatoTipo ? rotulo(p.fatoTipo) : null,
    })),
  };
}

async function alertas(q: Contexto): Promise<Resultado> {
  const { itens, cobertura } = await consultarAlertasRelatorio(
    q.propriedadeId,
    { animalId: q.animalId, loteId: q.loteId },
    q.limite,
  );
  const avisos = (cobertura.produtores ?? [])
    .filter((c) => c.estado !== "ATUALIZADA")
    .map((c) => {
      const area = c.produtor === "sanidade" ? "Sanidade" : "Reprodução";
      if (c.estado === "FALHA")
        return "A avaliação de alertas de " + area + " falhou. A lista pode estar incompleta.";
      if (c.estado === "NAO_AVALIADO") return "Os alertas de " + area + " ainda não foram avaliados.";
      return "A avaliação de alertas de " + area + " está desatualizada.";
    });
  return {
    avisos,
    linhas: itens.map((a) => ({
      animalId: a.animalId,
      animal: a.brinco,
      nome: a.animalNome,
      lote: a.loteNome,
      area: a.produtor === "sanidade" ? "Sanidade" : "Reprodução",
      tipo: rotulo(a.tipo),
      titulo: a.titulo,
      motivo: a.motivo,
      produto: a.produtoNome,
      disposicao: rotulo(a.disposicao),
      situacao: rotulo(a.situacaoAtual),
      ciclo: rotulo(a.ciclo),
      referencia: a.dataReferencia && dia(a.dataReferencia),
      visivelDesde: a.visivelDesde && dia(a.visivelDesde),
      atencao: a.dataAtencaoOperacional && dia(a.dataAtencaoOperacional),
      prazo: a.prazo && dia(a.prazo),
      revisao: a.revisao,
    })),
  };
}

export async function consultasVisitas(id: string, q: Contexto): Promise<Resultado> {
  switch (id) {
    case "visitas":
      return resumos(q, false);
    case "atividadesVisita":
      return resumos(q, true);
    case "participantesVisita":
      return participantes(q);
    case "alertas":
      return alertas(q);
    default:
      throw new ErroRelatorio("Fonte de visitas ou alertas indisponível.", 403);
  }
}
