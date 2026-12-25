import { prisma } from "../../db.js";
import { evidenciaFinalidadeLeite } from "../pecuaria/leite/finalidade.calc.js";
import { lactacaoVigenteLeite } from "../pecuaria/leite/populacao.calc.js";
import { diasEntre } from "../pecuaria/rebanho/peso.calc.js";
import { animais } from "./pecuaria-animais.js";
import { agrupados, brinco, data, dia, fonte, numero, texto } from "./pecuaria-campos.js";
import { ErroRelatorio, type Contexto, type Linha, type Resultado } from "./tipos.js";

export const fontesLeite = [
  fonte(
    "controles",
    "Produção de leite",
    "Leite por dia medido",
    "Um controle por animal e dia",
    [
      brinco,
      data("data", "Data do controle"),
      numero(
        "litros",
        "Leite",
        "L/dia",
        "Soma das ordenhas elegíveis do dia ou controle periódico individual em litros. A média considera apenas dias informados.",
      ),
      texto("origem", "Origem do controle"),
      texto("lactacaoId", "ID da lactação"),
      numero("medicoes", "Medições"),
    ],
    { chaveAnimal: "animalId", dataEvento: "data" },
  ),
  fonte(
    "controlesHistoricos",
    "Produção de leite",
    "Controles históricos de leite",
    "Um controle registrado no sítio",
    [
      brinco,
      data("inicio", "Início"),
      data("fim", "Fim"),
      texto("tipo", "Tipo de controle"),
      numero("total", "Quantidade declarada"),
      texto("unidade", "Unidade"),
      texto("referenciaUnidade", "Referência da unidade"),
      texto("origemColetiva", "Origem coletiva"),
      texto("lactacaoId", "ID da lactação"),
      texto("referencia", "Referência histórica"),
      numero("versao", "Versão"),
    ],
    {
      chaveAnimal: "animalId",
      dataEvento: "inicio",
      aviso: "O agregado mensal coletivo não é distribuído por animal nem por dia.",
    },
  ),
  fonte("projecaoLeite", "Produção de leite", "Projeção de vacas em leite", "Um mês projetado após o corte", [
    texto("mes", "Mês projetado"),
    numero("inicio", "Em leite no início"),
    numero("entradas", "Entradas previstas"),
    numero("secagens", "Secagens previstas"),
    numero("fim", "Em leite no fim"),
  ]),
];

type Controle = {
  animal: string;
  animalId: string;
  lactacaoId: string;
  data: string;
  litros: number;
  origem: string;
  medicoes: number;
};
const lactacao = {
  select: {
    id: true,
    animalId: true,
    inicio: true,
    inicioHorario: true,
    encerradaEm: true,
    encerramentoHorario: true,
  },
} as const;

export async function controlesHistoricos(q: Contexto): Promise<Resultado> {
  const itens = await prisma.controleHistoricoLeite.findMany({
    where: {
      propriedadeId: q.propriedadeId,
      animalId: q.animalId,
      contextoHistorico: "INTERNO",
      inicio: { lte: new Date(q.fim) },
      fim: { gte: new Date(q.inicio) },
    },
    include: { animal: { select: { brinco: true } } },
    orderBy: [{ inicio: "desc" }, { id: "asc" }],
    take: q.limite + 1,
  });
  return {
    linhas: itens.map((i) => ({
      animal: i.animal?.brinco ?? null,
      animalId: i.animalId,
      lactacaoId: i.lactacaoId,
      inicio: dia(i.inicio),
      fim: dia(i.fim),
      tipo: i.tipo,
      total: i.total?.toNumber() ?? null,
      unidade: i.unidade,
      referenciaUnidade: i.referenciaUnidade,
      origemColetiva: i.origemColetiva,
      referencia: i.referenciaHistorica,
      versao: i.versao,
    })),
  };
}

export async function controles(q: Contexto, vigentes?: ReadonlyMap<string, string>) {
  const periodo = { gte: new Date(q.inicio), lte: new Date(q.fim) };
  const animalId = vigentes ? { in: [...vigentes.keys()] } : q.animalId;
  const aberta = { OR: [{ encerradaEm: null }, { encerradaEm: { gt: periodo.lte } }] };
  const corresponde = (l: { inicio: Date; encerradaEm: Date | null; animalId: string }) =>
    !vigentes || (vigentes.get(l.animalId) === dia(l.inicio) && (!l.encerradaEm || l.encerradaEm > periodo.lte));
  const [fichas, medicoes] = await Promise.all([
    prisma.controleHistoricoLeite.findMany({
      where: {
        propriedadeId: q.propriedadeId,
        animalId,
        ...(vigentes ? { lactacao: aberta } : {}),
        contextoHistorico: "INTERNO",
        tipo: "CONTROLE_PERIODICO",
        inicio: periodo,
      },
      select: {
        animal: { select: { brinco: true } },
        animalId: true,
        lactacao,
        total: true,
        unidade: true,
        inicio: true,
        fim: true,
      },
      take: 30001,
    }),
    prisma.medicaoLeite.findMany({
      where: {
        estado: "MEDIDO",
        litros: { not: null },
        ...(vigentes
          ? { OR: [{ lactacao: aberta }, { lactacaoId: null, participante: { lactacao: aberta } }] }
          : {}),
        participante: {
          animalId,
          excluidoEm: null,
          dia: { propriedadeId: q.propriedadeId, dataOperacional: periodo },
        },
      },
      select: {
        litros: true,
        lactacao,
        sessao: { select: { horario: true } },
        participante: {
          select: {
            animalId: true,
            animal: { select: { brinco: true } },
            dia: { select: { dataOperacional: true } },
            lactacao,
            finalidadeId: true,
            finalidadeSnapshot: true,
          },
        },
        origensEstoque: {
          where: { ativo: true, entrada: { status: "CONFIRMADA" } },
          select: {
            entrada: {
              select: {
                classificacoes: {
                  orderBy: { versao: "desc" },
                  take: 1,
                  select: { natureza: true },
                },
              },
            },
          },
        },
      },
      take: 30001,
    }),
  ]);
  if (fichas.length > 30000 || medicoes.length > 30000)
    throw new ErroRelatorio("Reduza o intervalo para até 30 mil controles e 30 mil medições.", 413);
  const candidatos: Controle[] = [];
  for (const f of fichas) {
    if (
      !f.animalId ||
      !f.animal ||
      f.unidade !== "L" ||
      !f.total ||
      f.inicio.valueOf() !== f.fim.valueOf() ||
      f.lactacao?.animalId !== f.animalId ||
      !corresponde(f.lactacao) ||
      !lactacaoVigenteLeite(f.lactacao, f.inicio)
    )
      continue;
    candidatos.push({
      animalId: f.animalId,
      animal: f.animal.brinco,
      lactacaoId: f.lactacao.id,
      data: dia(f.inicio),
      litros: f.total.toNumber(),
      origem: "Controle periódico",
      medicoes: 1,
    });
  }
  for (const m of medicoes) {
    const p = m.participante,
      l = m.lactacao ?? p.lactacao,
      d = p.dia.dataOperacional;
    if (
      !m.litros ||
      l?.animalId !== p.animalId ||
      !corresponde(l) ||
      !lactacaoVigenteLeite(l, d, m.sessao.horario) ||
      evidenciaFinalidadeLeite(p, dia(d)).estado !== "COMPROVADA" ||
      m.origensEstoque.some((v) => v.entrada.classificacoes[0]?.natureza === "COLOSTRO")
    )
      continue;
    candidatos.push({
      animalId: p.animalId,
      animal: p.animal.brinco,
      lactacaoId: l.id,
      data: dia(d),
      litros: m.litros.toNumber(),
      origem: "Ordenha individual",
      medicoes: 1,
    });
  }
  const linhas: Controle[] = [];
  let conflitos = 0;
  for (const lista of agrupados(candidatos, (c) => c.animalId + c.data).values()) {
    const primeiro = lista[0];
    if (
      lista.length > 1 &&
      lista.some((l) => l.origem !== "Ordenha individual" || l.lactacaoId !== primeiro.lactacaoId)
    ) {
      conflitos++;
      continue;
    }
    linhas.push({
      ...primeiro,
      medicoes: lista.length,
      litros: Number(lista.reduce((s, m) => s + m.litros, 0).toFixed(3)),
    });
  }
  linhas.sort((a, b) => b.data.localeCompare(a.data) || a.animalId.localeCompare(b.animalId));
  const excluidas = fichas.length + medicoes.length - candidatos.length;
  return {
    linhas,
    avisos: [
      "Dias medidos em litros, com lactação comprovada. Ordenhas parciais refletem o volume medido. Aferições avulsas ficam fora da série.",
      ...(excluidas ? [`${excluidas} medições sem vínculo, finalidade, natureza ou unidade compatível.`] : []),
      ...(conflitos ? [`${conflitos} dias excluídos por controles sobrepostos.`] : []),
    ],
  };
}

// O DEL e o volume precisam pertencer à mesma lactação. Um histórico por
// animal, sem este recorte, preencheria um ciclo novo com a ordenha anterior.
export async function ultimoControle(q: Contexto, linhas: Linha[]) {
  const vigentes = new Map<string, string>();
  for (const a of linhas)
    if (typeof a.inicioLactacao === "string") vigentes.set(String(a.animalId), a.inicioLactacao);
  if (!vigentes.size) return [];
  const serie = await controles(q, vigentes);
  const porAnimal = agrupados(serie.linhas, (l) => l.animalId);
  for (const a of linhas) {
    const ultimo = porAnimal.get(String(a.animalId))?.[0];
    a.dataControleAtual = ultimo?.data ?? null;
    a.litrosControleAtual = ultimo?.litros ?? null;
  }
  return serie.avisos;
}

// https://centralderecursos.ideagri.com.br/posts/relatorio-persistencia-de-lactacao
export function resumirLactacao(itens: Pick<Controle, "data" | "litros" | "origem">[]) {
  const serie = itens.slice().sort((a, b) => a.data.localeCompare(b.data));
  let pico = 0;
  for (let i = 1; i < serie.length; i++) if (serie[i].litros > serie[pico].litros) pico = i;
  const origens = new Set(serie.map((c) => c.origem));
  const indices: number[] = [];
  if (origens.size === 1)
    for (let i = pico + 1; i < serie.length; i++) {
      const a = serie[i - 1],
        b = serie[i],
        dias = diasEntre(a.data, b.data);
      if (dias <= 0 || a.litros <= 0 || b.litros <= 0) {
        indices.length = 0;
        break;
      }
      indices.push((1 - ((a.litros - b.litros) * 30) / dias / a.litros) * 100);
    }
  return {
    controles: serie.length,
    pico: serie[pico]?.litros ?? null,
    dataPico: serie[pico]?.data ?? null,
    persistencia: indices.length ? indices.reduce((s, v) => s + v, 0) / indices.length : null,
    pares: indices.length,
    fonteControles: [...origens].join(" · ") || null,
  };
}

export async function lactacoes(q: Contexto, linhas: Linha[]) {
  const [serie, ordens] = await Promise.all([
    controles(q),
    prisma.lactacaoAnimal.findMany({
      where: {
        animalId: { in: linhas.map((l) => String(l.animalId)) },
        propriedadeId: q.propriedadeId,
        inicio: { lte: new Date(q.fim) },
      },
      select: { id: true, animalId: true },
      orderBy: [{ inicio: "asc" }, { id: "asc" }],
    }),
  ]);
  const ordem = new Map<string, number>();
  for (const lista of agrupados(ordens, (o) => o.animalId).values())
    lista.forEach((o, i) => ordem.set(o.id, i + 1));
  const porId = agrupados(serie.linhas, (l) => l.lactacaoId);
  for (const l of linhas) {
    const fim = typeof l.encerramento === "string" && l.encerramento < q.fim ? l.encerramento : q.fim;
    Object.assign(l, resumirLactacao(porId.get(String(l.id)) ?? []), {
      ordem: ordem.get(String(l.id)) ?? null,
      duracao: diasEntre(String(l.inicio), fim),
    });
  }
  return [
    ...serie.avisos,
    "Ordem das lactações registradas neste sítio. Persistência exige controles positivos da mesma origem após o pico.",
  ];
}

export async function projecaoLeite(q: Contexto): Promise<Resultado> {
  const r = await animais(q, ["situacaoProdutiva", "previsaoParto", "secagemPrevista", "inicioLactacao"]);
  if ((r.total ?? 0) > q.limite) throw new ErroRelatorio("População muito grande para a projeção.", 413);
  const emLeite = new Set<string>();
  const eventos: { animal: string; data: string; entrada: boolean }[] = [];
  let semSecagem = 0;
  for (const l of r.linhas) {
    if (l.sexo !== "F" || l.finalidade !== "LEITE") continue;
    const animal = String(l.animalId);
    const parto = typeof l.previsaoParto === "string" && l.previsaoParto > q.fim ? l.previsaoParto : null;
    if (l.situacaoProdutiva === "Lactante") {
      emLeite.add(animal);
      const secagem =
        typeof l.secagemPrevista === "string"
          ? l.secagemPrevista
          : !parto && l.inicioLactacao
            ? dia(new Date(Date.parse(String(l.inicioLactacao)) + 305 * 86400000))
            : null;
      if (secagem && secagem > q.fim && (!parto || secagem <= parto))
        eventos.push({ animal, data: secagem, entrada: false });
      else semSecagem++;
    }
    if (parto) {
      eventos.push(
        { animal, data: parto, entrada: true },
        { animal, data: dia(new Date(Date.parse(parto) + 305 * 86400000)), entrada: false },
      );
    }
  }
  const porMes = agrupados(
    eventos.sort((a, b) => a.data.localeCompare(b.data) || Number(a.entrada) - Number(b.entrada)),
    (e) => e.data.slice(0, 7),
  );
  const linhas: Linha[] = [];
  const cursor = new Date(Date.parse(q.fim) + 86400000);
  for (let i = 0; i < 12; i++) {
    const mes = dia(cursor).slice(0, 7),
      inicio = emLeite.size;
    let entradas = 0,
      secagens = 0;
    for (const e of porMes.get(mes) ?? []) {
      if (e.entrada && !emLeite.has(e.animal)) {
        emLeite.add(e.animal);
        entradas++;
      }
      if (!e.entrada && emLeite.delete(e.animal)) secagens++;
    }
    linhas.push({ mes, inicio, entradas, secagens, fim: emLeite.size });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
  }
  return {
    linhas,
    avisos: [
      "Do dia seguinte ao corte por 12 meses civis. Inclui partos e secagens previstos das fêmeas ativas com finalidade leiteira no corte. Para novas lactações e lactantes sem previsão de parto, simula 305 dias em leite. Sem baixas ou transferências futuras.",
      ...(semSecagem
        ? [
            `${semSecagem} lactantes sem data futura de secagem aplicável permanecem em leite. Um novo parto reinicia os 305 dias sem duplicar a vaca.`,
          ]
        : []),
    ],
  };
}
