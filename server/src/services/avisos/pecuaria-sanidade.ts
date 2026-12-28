import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { sqlSituacaoOperacional } from "../pecuaria/protocolos/situacao.js";
import { dataCivil, diaCivil } from "../pecuaria/sanidade/alertas/datas.calc.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

const horaLocal = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const abertas = ["PREVISTO", "SEM_REGISTRO", "ADIADO", "NAO_ATENDIDO", "REGULARIZACAO_PENDENTE"];
const tipos: Record<string, string> = {
  APLICACAO: "Aplicação", EXAME: "Exame", MANEJO: "Manejo", RETIRADA: "Retirada de dispositivo",
  INSERCAO_DISPOSITIVO: "Inserção de dispositivo",
};
const situacoes: Record<string, string> = {
  ADIADO: "Reagendado", NAO_ATENDIDO: "Não atendido", REGULARIZACAO_PENDENTE: "A regularizar",
  PREVISTO: "Previsto", SEM_REGISTRO: "Sem registro", PROXIMO: "Previsto", PENDENTE: "Pendente",
  ATRASADO: "Em atraso", PROGRAMADO: "Programado", ACOMPANHAMENTO: "Previsto",
};

type Cuidado = {
  id: string; propriedadeId: number; brinco: string; nome: string | null;
  participacaoId: string | null; situacao: string; data: Date; titulo: string;
};
type Etapa = Cuidado & {
  tipo: string; ordem: number; protocolo: string; precisao: string;
  produto: string | null; dose: string | null; unidade: string | null;
};

// Mesmos vínculos da agenda sanitária. Filtrar o que ainda requer atenção ANTES
// da supressão garante que uma etapa encerrada não esconda um cuidado em aberto.
export function projetarSanidade(ctx: ContextoAvisos, tarefas: Etapa[], alertas: Cuidado[]): Aviso[] {
  const avisos: Aviso[] = [];
  const representadas = new Set<string>();
  for (const t of tarefas) {
    if (!abertas.includes(t.situacao)) continue;
    if (t.participacaoId) representadas.add(t.participacaoId);
    const comHora = t.precisao === "HORA";
    const data = comHora ? diaCivil(t.data) : t.data.toISOString().slice(0, 10);
    if (data > ctx.ate) continue;
    const vencida = comHora ? t.data < ctx.agora : data < ctx.hoje;
    const etapa = `Etapa ${t.ordem} · ${t.titulo}`;
    const detalhes: Aviso["detalhes"] = [
      ["Animal", [t.brinco, t.nome].filter(Boolean).join(" · ")],
      ["Protocolo", t.protocolo], ["Etapa", etapa],
    ];
    if (t.produto) detalhes.push(["Produto", t.produto]);
    if (t.dose) detalhes.push(["Dose prevista", [t.dose.replace(".", ","), t.unidade].filter(Boolean).join(" ")]);
    detalhes.push(["Situação", t.situacao === "REGULARIZACAO_PENDENTE"
      ? "O registro anterior precisa de conferência."
      : "Não há atendimento válido vinculado. A ausência do registro não comprova o que ocorreu no campo."]);
    avisos.push({
      chave: `tarefa-sanitaria:${t.id}`, eixo: "pecuaria", subeixo: "Sanidade", propriedadeId: t.propriedadeId,
      titulo: `Animal ${t.brinco} · ${tipos[t.tipo] ?? t.titulo}`, resumo: etapa,
      data, ...(comHora && { hora: horaLocal.format(t.data) }), antecedencia: 7,
      situacao: situacoes[t.situacao], atencao: vencida || t.situacao === "REGULARIZACAO_PENDENTE" ? "critica" : "preventiva",
      origem: "Pecuária → Sanidade → Agenda", detalhes,
    });
  }
  for (const a of alertas) {
    if (a.participacaoId && representadas.has(a.participacaoId)) continue;
    const data = a.data.toISOString().slice(0, 10);
    if (data > ctx.ate) continue;
    avisos.push({
      chave: `cuidado-sanitario:${a.id}`, eixo: "pecuaria", subeixo: "Sanidade", propriedadeId: a.propriedadeId,
      titulo: `Animal ${a.brinco} · ${a.titulo}`, resumo: "Cuidado sanitário",
      data, antecedencia: 7, situacao: data < ctx.hoje ? "A conferir" : situacoes[a.situacao] ?? "Pendente",
      atencao: data < ctx.hoje ? "critica" : "preventiva", origem: "Pecuária → Alertas → Sanidade",
      detalhes: [["Animal", [a.brinco, a.nome].filter(Boolean).join(" · ")], ["Cuidado", a.titulo]],
    });
  }
  return avisos;
}

async function enviosTablet(ctx: ContextoAvisos): Promise<Aviso[]> {
  // O envio registra uma lista de animais e insumos, sem tarefaId. Nunca deduzir
  // que uma etapa foi atendida a partir da coincidência do dia, animal ou produto.
  if (!ctx.revisarAplicacoesTablet || ctx.propriedadeId == null) return [];
  const pendentes = await prisma.envioAplicacoesTablet.findMany({
    where: { propriedadeId: ctx.propriedadeId, revisadoEm: null, data: { lte: dataCivil(ctx.ate) } },
    select: { id: true, propriedadeId: true, data: true, aplicadaEm: true, animalIds: true },
  });
  return pendentes.map(e => ({
    chave: `envio-tablet:${e.id}`, eixo: "pecuaria", subeixo: "Sanidade", propriedadeId: e.propriedadeId,
    titulo: "Aplicações do tablet", resumo: e.animalIds.length === 1 ? "1 animal" : `${e.animalIds.length} animais`,
    situacao: "Aguardando conferência", data: e.data.toISOString().slice(0, 10), hora: horaLocal.format(e.aplicadaEm),
    origem: "Pecuária → Sanidade → Aplicações do tablet", atencao: "preventiva",
    detalhes: [["Envio", "Aguardando revisão"], ["Registro", "O envio ainda não confirma a aplicação."]],
  }));
}

export async function avisosSanidade(ctx: ContextoAvisos): Promise<Aviso[]> {
  const hoje = dataCivil(ctx.hoje);
  const local = Prisma.sql`
    JOIN pecuaria."LocalizacaoAnimal" l ON l."animalId" = an.id
      AND l.desde <= ${hoje} AND (l.ate IS NULL OR l.ate > ${hoje})
      AND ${ctx.propriedadeId == null ? Prisma.sql`TRUE` : Prisma.sql`l."propriedadeId" = ${ctx.propriedadeId}`}
      AND NOT EXISTS (SELECT 1 FROM pecuaria."BaixaAnimal" b
        WHERE b."animalId" = an.id AND b."estornadaEm" IS NULL AND b.data <= ${hoje})`;
  const dataAtencao = Prisma.sql`CASE WHEN a.situacao = 'ADIADO' THEN COALESCE(n."dataAtencao", a.prazo)
    ELSE COALESCE(n."dataAtencao", a."dataReferencia") END`;
  const [tarefas, alertas, tablet] = await Promise.all([
    prisma.$queryRaw<Etapa[]>(Prisma.sql`
    WITH etapas AS (
      SELECT t.id, p.id AS "participacaoId", l."propriedadeId", an.brinco, an.nome,
        pr.nome AS protocolo, e.ordem, COALESCE(t."nomeSnapshot", e.nome) AS titulo,
        CASE WHEN t."planejadoSnapshot"#>>'{configuracao,subtipo}' = 'INSERCAO_DISPOSITIVO'
          THEN 'INSERCAO_DISPOSITIVO' ELSE e.tipo END AS tipo,
        t."planejadoSnapshot"->>'produtoNomeSnapshot' AS produto,
        t."planejadoSnapshot"->>'dose' AS dose, t."planejadoSnapshot"->>'unidade' AS unidade,
        t."previstaEm" AS data, t."precisaoTemporal"::text AS precisao, ${sqlSituacaoOperacional(ctx.agora)} AS situacao
      FROM pecuaria."TarefaProtocolo" t
      JOIN pecuaria."ParticipacaoProtocolo" p ON p.id = t."participacaoId"
      JOIN pecuaria."Protocolo" pr ON pr.id = p."protocoloId" AND pr.tipo = 'SANITARIO'
      JOIN pecuaria."EtapaProtocolo" e ON e.id = t."etapaId"
      JOIN pecuaria."Animal" an ON an.id = p."animalId"
      ${local}
      LEFT JOIN pecuaria."ProgramacaoProtocolo" r ON r.id = p."programacaoId"
      WHERE p."canceladaEm" IS NULL AND (r.id IS NULL OR r.status = 'ABERTA')
        AND p."propriedadeId" = l."propriedadeId" AND t."dispensadaEm" IS NULL
        AND NOT t."previsaoPendente"
    ) SELECT * FROM etapas WHERE situacao IN (${Prisma.join(abertas)})
    `),
    prisma.$queryRaw<Cuidado[]>(Prisma.sql`
      SELECT a.id, a."propriedadeId", an.brinco, an.nome, a.titulo, a.situacao, n."participacaoId",
        ${dataAtencao} AS data
      FROM public."Alerta" a
      JOIN pecuaria."Animal" an ON a."sujeitoTipo" = 'ANIMAL' AND an.id = a."sujeitoId"
      ${local}
      LEFT JOIN pecuaria."NecessidadeSanitaria" n ON n."alertaId" = a.id
      WHERE a.proprietario = 'fazendinha' AND a.produtor = 'sanidade' AND a.ciclo = 'ABERTO'
        AND a."propriedadeId" = l."propriedadeId" AND (a."visivelDesde" IS NULL OR a."visivelDesde" <= ${hoje})
        AND a.situacao IN ('PROXIMO','PENDENTE','PROGRAMADO','ADIADO','ATRASADO','ACOMPANHAMENTO')
        AND (a.situacao = 'ADIADO' OR COALESCE(a.resumo->>'precisao','DIA') = 'DIA')
        AND ${dataAtencao} <= ${dataCivil(ctx.ate)}
    `),
    enviosTablet(ctx),
  ]);
  return [...projetarSanidade(ctx, tarefas, alertas), ...tablet];
}
