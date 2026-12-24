import { z } from "zod";
import { participacaoExternaValida } from "../pecuaria/reproducao/acompanhamento.js";
import { prisma } from "../../db.js";
import { diasEntre } from "../pecuaria/rebanho/peso.calc.js";
import { diaIatf } from "../pecuaria/reproducao/horarios.calc.js";
import { desfechoGestacao } from "../pecuaria/reproducao/desfecho-gestacao.calc.js";
import { tarefaNoEscopoOperacao } from "../pecuaria/protocolos/operacao.escopo.js";
import { faseEtapaReprodutiva, resumirPreparo } from "../pecuaria/protocolos/resultados.calc.js";
import { situacaoOperacionalTarefa } from "../pecuaria/protocolos/situacao.js";
import { agrupados, booleano, data, dia, fonte, numero, texto } from "./pecuaria-campos.js";
import { animais } from "./pecuaria-animais.js";
import { ErroRelatorio, type Contexto, type Resultado } from "./tipos.js";

const protocolo = texto("protocolo", "Protocolo"),
  programa = texto("programa", "Programação");
export const fontesReproducao = [
  fonte(
    "etapas",
    "Reprodução",
    "Ficha de protocolo IATF",
    "Uma etapa por versão do protocolo",
    [
      protocolo,
      texto("etapa", "Etapa"),
      numero("intervalo", "Intervalo previsto"),
      texto("unidade", "Unidade do intervalo"),
      texto("procedimento", "Procedimento"),
      texto("instrucao", "Instrução cadastrada"),
      booleano("publicado", "Publicado"),
      numero("versao", "Versão"),
      numero("ordem", "Ordem"),
      texto("produto", "Produto"),
      numero("dose", "Dose"),
      texto("unidadeDose", "Unidade da dose"),
      texto("via", "Via"),
      texto("finalidade", "Finalidade"),
    ],
    { periodo: false },
  ),
  fonte(
    "agendaIatf",
    "Reprodução",
    "Agenda de IATF e TETF",
    "Uma atividade por data, horário, programação e situação",
    [
      data("data", "Dia da tarefa"),
      texto("hora", "Hora"),
      programa,
      texto("atividade", "Atividade"),
      numero("participantes", "Participantes"),
      texto("situacao", "Situação da tarefa"),
      protocolo,
      texto("procedimento", "Procedimento"),
    ],
  ),
  fonte("execucaoIatf", "Reprodução", "Execução de IATF e TETF", "Uma programação por linha", [
    programa,
    numero("incluidos", "Incluídos"),
    numero("preparo", "Preparo concluído"),
    numero("vinculados", "Com tentativa vinculada"),
    numero("semVinculo", "Sem vínculo"),
    protocolo,
    data("inicio", "Início de referência"),
  ]),
  fonte(
    "concepcaoProtocolo",
    "Reprodução",
    "Concepção por protocolo e touro",
    "Um protocolo e reprodutor por linha",
    [
      protocolo,
      texto("touro", "Reprodutor"),
      numero("positivas", "Positivas"),
      numero("negativas", "Negativas"),
      numero("abertas", "Em aberto"),
      numero("taxa", "Concepção", "%"),
      numero("denominador", "Tentativas conclusivas"),
    ],
  ),
  fonte("perdasFase", "Reprodução", "Perda de prenhez", "Uma fase por linha", [
    texto("fase", "Fase da gestação"),
    numero("acompanhadas", "Acompanhadas"),
    numero("perdas", "Perdas"),
    numero("taxa", "Perda", "%"),
    numero("incompletas", "Sem seguimento completo"),
  ]),
  fonte("concepcaoPosParto", "Reprodução", "Concepção após o parto", "Uma faixa de dias pós-parto por linha", [
    texto("faixa", "Dias pós-parto"),
    numero("concepcoes", "Concepções"),
    numero("vazias", "Vazias"),
    numero("pendentes", "Pendentes"),
  ]),
];

const genitor = z.object({
  id: z.string(),
  externo: z.boolean(),
  brinco: z.string().nullish(),
  nome: z.string().nullish(),
});
const retrato = z.object({
  mae: genitor.nullish(),
  pai: genitor.nullish(),
  material: z
    .object({
      nome: z.string().nullish(),
      tipo: z.string().nullish(),
      partida: z.object({ codigo: z.string().nullish() }).nullish(),
    })
    .nullish(),
});
const participante = {
  select: {
    animalId: true,
    propriedadeId: true,
    protocolo: { select: { id: true, nome: true, versao: true, tipo: true } },
  },
} as const;
const tarefa = { select: { execucao: participante } } as const;
export async function tentativas(q: Contexto, agrupar: boolean): Promise<Resultado> {
  const itens = await prisma.tentativaReprodutiva.findMany({
    where: {
      propriedadeId: q.propriedadeId,
      animalId: q.animalId,
      data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
      ...(agrupar ? ({ status: "VALIDO", tipo: "IA" } as const) : {}),
    },
    include: {
      Animal_TentativaReprodutiva_animalIdToAnimal: { select: { brinco: true, nome: true } },
      Animal_TentativaReprodutiva_touroIdToAnimal: { select: { id: true, brinco: true } },
      GenitorExterno: { select: { id: true, nome: true } },
      PartidaProduto: { select: { codigo: true } },
      MaterialGenetico: {
        select: {
          nome: true,
          tipo: true,
          doadora: { select: { brinco: true } },
          doadoraExterna: { select: { nome: true } },
          touro: { select: { id: true, brinco: true } },
          touroExterno: { select: { id: true, nome: true } },
        },
      },
      InterpretacaoReprodutiva: {
        where: {
          exame: {
            status: "VALIDO",
            realizacao: "REALIZADO",
            propriedadeId: q.propriedadeId,
            data: { lte: new Date(q.fim) },
          },
        },
        select: {
          exame: {
            select: {
              data: true,
              animalId: true,
              resultados: { where: { vigente: true, campo: "CONCLUSAO_GESTACIONAL" }, select: { valor: true } },
            },
          },
        },
      },
      tarefa,
      vinculosProtocolo: { where: { estado: "ATUAL" }, select: { tarefa } },
      participacoesExplicitas: {
        where: { revogadoEm: null, propriedadeId: q.propriedadeId },
        select: { participacao: participante, participacaoId: true, propriedadeId: true, snapshot: true },
      },
    },
    orderBy: [{ data: "desc" }, { id: "asc" }],
    take: agrupar ? 10001 : q.limite + 1,
  });
  if (agrupar && itens.length > 10000)
    throw new ErroRelatorio("Reduza o período para até dez mil tentativas.", 413);
  const linhas = itens.map((i) => {
    const animal = i.Animal_TentativaReprodutiva_animalIdToAnimal,
      m = i.MaterialGenetico;
    const original = retrato.safeParse(i.geneticaSnapshot).data;
    const material = original?.material?.nome ?? m?.nome ?? null;
    const doadora =
      original?.mae === null
        ? null
        : (original?.mae?.brinco ?? original?.mae?.nome ?? m?.doadora?.brinco ?? m?.doadoraExterna?.nome ?? null);
    const touros = new Map<string, string>();
    for (const t of [i.Animal_TentativaReprodutiva_touroIdToAnimal, m?.touro])
      if (t) touros.set("animal:" + t.id, t.brinco);
    for (const t of [i.GenitorExterno, m?.touroExterno]) if (t) touros.set("externo:" + t.id, t.nome);
    if (original?.pai) {
      const chave = (original.pai.externo ? "externo:" : "animal:") + original.pai.id;
      const rotulo = original.pai.brinco ?? original.pai.nome ?? touros.get(chave);
      if (rotulo) touros.set(chave, rotulo);
    } else if (original?.pai === null) touros.clear();
    const associacao = participacaoExternaValida(i);
    const protocolos = new Map<string, string>();
    for (const p of [
      i.tarefa?.execucao,
      ...i.vinculosProtocolo.map((v) => v.tarefa.execucao),
      ...i.participacoesExplicitas.filter((v) => v.participacaoId === associacao).map((v) => v.participacao),
    ]) {
      if (p?.animalId === i.animalId && p.propriedadeId === q.propriedadeId && p.protocolo.tipo === "REPRODUTIVO")
        protocolos.set(p.protocolo.id, p.protocolo.nome + " · v" + p.protocolo.versao);
    }
    const resultados = new Set(
      i.InterpretacaoReprodutiva.flatMap(({ exame: e }) =>
        e.animalId === i.animalId && e.data >= i.data
          ? e.resultados.map((r) => r.valor).filter((v) => v === "POSITIVO" || v === "NEGATIVO")
          : [],
      ),
    );
    const desfecho = resultados.size === 1 && i.status === "VALIDO" ? [...resultados][0] : null;
    return {
      animalId: i.animalId,
      animal: animal.brinco + (animal.nome ? " · " + animal.nome : ""),
      data: dia(i.data),
      tipo: i.tipo,
      situacao: i.status,
      ciclo: i.ciclo,
      ordem: i.ordem,
      origem: i.origem,
      responsavel: i.responsavel,
      observacao: i.observacao,
      embriao: i.tipo === "TE" && (original?.material?.tipo ?? m?.tipo) === "EMBRIAO" ? material : null,
      doadora: i.tipo === "TE" ? doadora : null,
      touro: touros.size === 1 ? [...touros.values()][0] : null,
      idadeEmbriao: i.idadeEmbriaoDias,
      desfecho,
      conclusivo: !!desfecho,
      protocolo: protocolos.size === 1 ? [...protocolos.values()][0] : null,
      partida: original?.material?.partida?.codigo ?? i.PartidaProduto?.codigo ?? null,
      material,
      quantidade: i.quantidade?.toNumber() ?? null,
      movimentoEstoqueId: i.movimentoEstoqueId,
      grupo:
        protocolos.size === 1 && touros.size === 1
          ? JSON.stringify([[...protocolos.keys()], [...touros.keys()]])
          : null,
    };
  });
  if (!agrupar)
    return {
      linhas,
      avisos: [
        "Desfecho pelo diagnóstico diretamente vinculado até a data final. Resultados contraditórios ou inconclusivos permanecem sem conclusão.",
      ],
    };
  const elegiveis = linhas.filter((l) => l.grupo);
  return {
    linhas: [...agrupados(elegiveis, (l) => l.grupo!).values()].map((lista) => {
      const positivas = lista.filter((l) => l.desfecho === "POSITIVO").length,
        negativas = lista.filter((l) => l.desfecho === "NEGATIVO").length;
      const denominador = positivas + negativas;
      return {
        protocolo: lista[0].protocolo,
        touro: lista[0].touro,
        positivas,
        negativas,
        abertas: lista.length - denominador,
        taxa: denominador ? (100 * positivas) / denominador : null,
        denominador,
      };
    }),
    avisos: [
      `${linhas.length - elegiveis.length} inseminações sem identificação única de protocolo e reprodutor. Apenas diagnósticos conclusivos diretamente vinculados entram na taxa.`,
    ],
  };
}

export async function etapas(q: Contexto): Promise<Resultado> {
  const itens = await prisma.etapaProtocolo.findMany({
    where: { protocolo: { tipo: "REPRODUTIVO", finalidade: "IATF" } },
    include: { protocolo: true, momento: true, produto: { select: { nome: true } } },
    orderBy: [{ protocolo: { nome: "asc" } }, { protocolo: { versao: "asc" } }, { ordem: "asc" }],
    take: q.limite + 1,
  });
  return {
    linhas: itens.map((i) => ({
      protocolo: i.protocolo.nome,
      etapa: i.nome,
      intervalo: i.diaRelativo,
      unidade: i.unidadeIntervalo,
      procedimento: i.tipo,
      instrucao: i.momento?.instrucoesGerais ?? null,
      publicado: i.protocolo.publicado,
      versao: i.protocolo.versao,
      ordem: i.ordem,
      produto: i.produto?.nome ?? null,
      dose: i.dose?.toNumber() ?? null,
      unidadeDose: i.unidade,
      via: i.via,
      finalidade: i.protocolo.finalidade,
    })),
    avisos: ["Conferência do cadastro compartilhado. Intervalos mantêm a unidade da etapa."],
  };
}

export async function programacoes(q: Contexto, agenda: boolean): Promise<Resultado> {
  const periodo = {
    gte: new Date(Date.parse(q.inicio) - 86400000),
    lt: new Date(Date.parse(q.fim) + 2 * 86400000),
  };
  const itens = await prisma.tarefaProtocolo.findMany({
    where: {
      AND: [tarefaNoEscopoOperacao(q.propriedadeId)],
      execucao: {
        propriedadeId: q.propriedadeId,
        canceladaEm: agenda ? undefined : null,
        protocolo: { finalidade: { in: ["IATF", "TETF"] } },
        rodada: { propriedadeId: q.propriedadeId, ...(!agenda ? { inicioReferencia: periodo } : {}) },
      },
      ...(agenda ? { previstaPara: periodo } : {}),
    },
    include: {
      execucao: {
        include: {
          protocolo: true,
          rodada: true,
          tentativasExternas: {
            where: { revogadoEm: null, propriedadeId: q.propriedadeId },
            select: {
              participacaoId: true,
              propriedadeId: true,
              snapshot: true,
              tentativa: {
                select: {
                  animalId: true,
                  status: true,
                  propriedadeId: true,
                  tipo: true,
                  data: true,
                  tarefaId: true,
                },
              },
            },
          },
        },
      },
      etapa: true,
      vinculos: {
        where: { estado: "ATUAL" },
        include: {
          aplicacao: { select: { status: true } },
          exame: { select: { status: true, realizacao: true } },
          tentativa: { select: { status: true, propriedadeId: true, animalId: true } },
          manejo: { select: { status: true } },
        },
      },
      aplicacoes: { select: { status: true } },
      exames: { select: { status: true, realizacao: true } },
      tentativas: { select: { status: true, propriedadeId: true, animalId: true } },
      manejos: { select: { status: true } },
      eventos: true,
    },
    orderBy: [{ previstaPara: "asc" }, { id: "asc" }],
    take: 30001,
  });
  if (itens.length > 30000) throw new ErroRelatorio("Reduza o período para até 30 mil tarefas.", 413);
  const tarefas = itens.flatMap((t) => {
    const e = t.execucao,
      r = e.rodada;
    if (!r) return [];
    const inicio = diaIatf(r.inicioReferencia, r.precisaoTemporal);
    const data = diaIatf(t.previstaPara, t.precisaoTemporal);
    const corte = agenda ? data : inicio;
    if (corte < q.inicio || corte > q.fim) return [];
    const hora =
      t.precisaoTemporal === "HORA" && !t.previsaoPendente
        ? t.previstaPara.toLocaleTimeString("pt-BR", {
            timeZone: "America/Sao_Paulo",
            hour: "2-digit",
            minute: "2-digit",
          })
        : null;
    const vinculada =
      [...t.tentativas, ...t.vinculos.map((v) => v.tentativa)].some(
        (x) => x?.status === "VALIDO" && x.animalId === e.animalId && x.propriedadeId === q.propriedadeId,
      ) ||
      e.tentativasExternas.some(
        ({ tentativa, ...vinculo }) =>
          tentativa.animalId === e.animalId &&
          participacaoExternaValida({ ...tentativa, participacoesExplicitas: [vinculo] }) === e.id,
      );
    const configuracao = t.etapa.configuracao;
    const tipoConfigurado =
      configuracao && typeof configuracao === "object" && !Array.isArray(configuracao) ? configuracao.tipo : null;
    return [
      {
        grupo: r.id,
        etapaId: t.etapaId,
        participacao: e.id,
        animalId: e.animalId,
        programa: r.nome,
        protocolo: e.protocolo.nome,
        inicio,
        data: t.previsaoPendente ? null : data,
        hora,
        atividade: t.nomeSnapshot ?? t.etapa.nome,
        procedimento: t.etapa.tipo,
        fase: faseEtapaReprodutiva(configuracao),
        tipo: String(tipoConfigurado ?? t.etapa.tipo),
        situacao: situacaoOperacionalTarefa(t),
        vinculada,
      },
    ];
  });
  if (agenda)
    return {
      linhas: [
        ...agrupados(tarefas, (t) => JSON.stringify([t.grupo, t.etapaId, t.data, t.hora, t.situacao])).values(),
      ].map((lista) => {
        const { data, hora, programa, atividade, situacao, protocolo, procedimento } = lista[0];
        return {
          data,
          hora,
          programa,
          atividade,
          situacao,
          protocolo,
          procedimento,
          participantes: new Set(lista.map((t) => t.animalId)).size,
        };
      }),
    };
  return {
    linhas: [...agrupados(tarefas, (t) => t.grupo).values()].map((lista) => {
      const { inicio, programa, protocolo } = lista[0];
      const grupos = [...agrupados(lista, (t) => t.participacao).values()];
      const vinculados = grupos.filter((g) => g.some((t) => t.vinculada)).length;
      const preparo = grupos.filter(
        (g) =>
          resumirPreparo(
            g.filter((t) => t.fase === "EXECUCAO"),
            false,
          ).situacao === "CONCLUIDO",
      ).length;
      return {
        inicio,
        programa,
        protocolo,
        incluidos: grupos.length,
        preparo,
        vinculados,
        semVinculo: grupos.length - vinculados,
      };
    }),
    avisos: [
      "Programações pelo início de referência, com situação e vínculos atuais. Participações não canceladas com tarefas. O preparo exige todas as etapas de execução atendidas, exceto a tentativa. Diagnósticos posteriores ficam fora do preparo.",
    ],
  };
}

export async function perdasFase(q: Contexto): Promise<Resultado> {
  const itens = await prisma.gestacaoAnimal.findMany({
    where: {
      propriedadeId: q.propriedadeId,
      status: "VALIDO",
      confirmadaEm: { gte: new Date(q.inicio), lte: new Date(q.fim) },
    },
    select: {
      id: true,
      inicio: true,
      confirmadaEm: true,
      encerradaEm: true,
      tipoEncerramento: true,
      partos: {
        where: { status: "VALIDO", propriedadeId: q.propriedadeId },
        select: { status: true, gestacaoId: true, desfecho: true, tipo: true },
      },
    },
  });
  const fases = ["0 a 90 dias", "91 a 180 dias", "181 dias ou mais"].map((fase) => ({
    fase,
    acompanhadas: 0,
    perdas: 0,
    incompletas: 0,
  }));
  let excluidas = 0;
  for (const g of itens) {
    if (!g.inicio || g.inicio > g.confirmadaEm || (g.encerradaEm && g.encerradaEm < g.confirmadaEm)) {
      excluidas++;
      continue;
    }
    const tipo = desfechoGestacao(g, g.partos);
    const perda = tipo === "PERDA" || g.partos.some((p) => p.desfecho === "ABORTO" || p.tipo === "ABORTO");
    const encerrada = g.encerradaEm && dia(g.encerradaEm) <= q.fim && tipo !== "NAO_IDENTIFICADO";
    const inicio = diasEntre(g.inicio, g.confirmadaEm),
      fim = diasEntre(g.inicio, encerrada ? g.encerradaEm! : q.fim);
    for (const [i, f] of fases.entries()) {
      const de = [0, 91, 181][i],
        ate = [90, 180, Infinity][i];
      if (inicio > ate || fim < de) continue;
      if (!encerrada) {
        f.incompletas++;
        continue;
      }
      f.acompanhadas++;
      if (perda && fim <= ate) f.perdas++;
    }
  }
  return {
    linhas: fases.map((f) => ({ ...f, taxa: f.acompanhadas ? (100 * f.perdas) / f.acompanhadas : null })),
    avisos: [
      `Confirmações no período. A taxa inclui apenas gestações com desfecho documentado até o corte que passaram pela fase. ${excluidas} sem cronologia válida.`,
    ],
  };
}

export async function concepcaoPosParto(q: Contexto): Promise<Resultado> {
  const r = await animais(q, ["situacaoReprodutiva", "diasServico", "diasPosParto", "estadoServico"]);
  if ((r.total ?? 0) > q.limite) throw new ErroRelatorio("População grande demais para a análise.", 413);
  const grupos = new Map<string, { faixa: string; concepcoes: number; vazias: number; pendentes: number }>();
  for (const l of r.linhas) {
    if (l.sexo !== "F") continue;
    const d = l.diasServico ?? l.diasPosParto;
    const faixa =
      d == null
        ? "Sem parto identificado"
        : l.estadoServico === "Idade do embrião ausente"
          ? "TE sem idade do embrião"
          : Number(d) <= 60
            ? "Até 60"
            : Number(d) <= 90
              ? "61 a 90"
              : Number(d) <= 120
                ? "91 a 120"
                : "Mais de 120";
    const g = grupos.get(faixa) ?? { faixa, concepcoes: 0, vazias: 0, pendentes: 0 };
    if (l.diasServico != null) g.concepcoes++;
    else if (d != null && l.situacaoReprodutiva === "Vazia") g.vazias++;
    else g.pendentes++;
    grupos.set(faixa, g);
  }
  return {
    linhas: [...grupos.values()],
    avisos: [
      "Fêmeas ativas ao corte. Concepções pela data fértil confirmada. Vazias pelos dias pós-parto no corte.",
    ],
  };
}
