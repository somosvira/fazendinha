import { agruparPor } from "../agrupar-por-animal.js";
import { linhasProducaoGeralTx } from "./producao-geral-consulta.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../db.js";
import { consultarPopulacaoPeriodoLeiteTx } from "./populacao-periodo.js";
import { consultarPlantelLeiteTx } from "./indicadores-plantel.js";
import { calcularMediaPlantelDia, resumirMediaPlantel, type MediaPlantelDia } from "./indicadores-plantel.calc.js";
import { folhaLeiteDTO } from "./producao.js";
import { pendenciasPopulacaoIndividual, posicaoForaDaFolhaLeite, resumirProducao, sessoesPorDiaLeite } from "./producao.calc.js";
import { dataLeiteSchema } from "./schemas.js";
import { RebanhoError, hojeFazendaDate } from "../rebanho/regras.js";

export const consultaProducaoLeiteSchema = z.object({
  inicio: dataLeiteSchema, fim: dataLeiteSchema,
  propriedadeId: z.coerce.number().int().positive().max(2147483647).optional(),
  animalId: z.string().uuid().optional(), posicaoId: z.string().uuid("Selecione uma ordenha de um sítio específico").optional(),
  natureza: z.enum(["COMERCIAL", "NAO_COMERCIAL", "COLOSTRO", "A_CLASSIFICAR"]).optional(),
  agrupamento: z.enum(["DIA", "MES"]).optional(),
  pagina: z.coerce.number().int().positive().max(100000).default(1), tamanho: z.coerce.number().int().min(1).max(100).default(30),
}).strict().refine(v => v.inicio <= v.fim && (Date.parse(v.fim) - Date.parse(v.inicio)) / 86400000 < 366,
  "Consulte até 366 dias, com início anterior ao fim");
export type ConsultaProducaoLeite = z.infer<typeof consultaProducaoLeiteSchema>;

type FiltroProducao = ConsultaProducaoLeite & { pagina: number; tamanho: number };
type EstadoDia = "FINALIDADE_PENDENTE" | "SEM_ANIMAIS_ELEGIVEIS" | "SEM_FOLHA" | "SEM_PARTICIPANTES" | "COMPLETA" | "PARCIAL";

/** Linhas, ritmo diário e ordenhas de um sítio, sem paginação. */
async function calcularSitioTx(tx: Prisma.TransactionClient, propriedadeId: number, filtro: FiltroProducao) {
    const where = { propriedadeId, dataOperacional: { gte: new Date(filtro.inicio), lte: new Date(filtro.fim) } };
    const quantidade = await tx.medicaoLeite.count({ where: { sessao: { dia: where } } });
    if (quantidade > 50_000) throw new RebanhoError("VALIDACAO", "Consulte um período menor: limite de 50 mil medições");
    const incluirEntrada = { movimento: { select: { produtoId: true, quantidade: true } }, classificacoes: { orderBy: { versao: "desc" as const }, take: 1 } };
    const dias = await tx.diaProducaoLeite.findMany({ where, include: {
      configuracao: { include: { ordenhas: { orderBy: { ordem: "asc" } } } },
      sessoes: { include: { entradasEstoque: { include: incluirEntrada } }, orderBy: { ordem: "asc" } },
      participantes: { include: { medicoes: { include: { origensEstoque: { where: { ativo: true }, include: { entrada: { include: incluirEntrada } } } } } }, orderBy: [{ brinco: "asc" }, { animalId: "asc" }] },
    }, orderBy: { dataOperacional: "asc" } });
    const folhas = dias.map(folhaLeiteDTO);
    const populacao = await consultarPopulacaoPeriodoLeiteTx(tx, propriedadeId, filtro.inicio, filtro.fim, filtro.animalId,
      sessoesPorDiaLeite(dias, filtro.posicaoId), filtro.posicaoId);
    // Animal, turno ou natureza recortam o volume. A média do plantel exige o dia inteiro.
    const plantel = filtro.animalId || filtro.posicaoId || filtro.natureza ? null
      : await consultarPlantelLeiteTx(tx, [propriedadeId], filtro.inicio, filtro.fim);
    // O total da planilha já inclui o bezerreiro e exclui o colostro. É uma
    // fonte alternativa da média, sem criar ordenha nem movimentar o tanque.
    const declarados = new Map<string, number>();
    if (plantel) {
      const registros = await tx.totalDiarioLeite.findMany({
        where: { propriedadeId, data: where.dataOperacional }, select: { data: true, litros: true },
      });
      for (const registro of registros) declarados.set(registro.data.toISOString().slice(0, 10), registro.litros.toNumber());
    }
    const individuais = folhas.filter(f => !!filtro.animalId || f.configuracao?.fonteProducao !== "GERAL").flatMap(f => f.animais.flatMap(a => a.medicoes.map(m => ({
      fonte: "INDIVIDUAL" as const, tanqueId: null, data: f.dataOperacional, animalId: a.animalId, brinco: a.brinco, nome: a.nome, finalidade: a.finalidade,
      posicaoId: m.posicaoId, ordenha: f.sessoes.find(s => s.posicaoId === m.posicaoId)?.nome ?? "Ordenha",
      natureza: m.confirmacaoEstoque?.natureza && m.confirmacaoEstoque.natureza !== "NAO_INFORMADA" ? m.confirmacaoEstoque.natureza : "A_CLASSIFICAR", estado: m.estado, litros: m.litros,
      confirmada: m.confirmacaoEstoque !== null,
    })))).filter(l => (!filtro.animalId || l.animalId === filtro.animalId) &&
      (!filtro.posicaoId || l.posicaoId === filtro.posicaoId) && (!filtro.natureza || l.natureza === filtro.natureza));
    const gerais = filtro.animalId ? [] : (await linhasProducaoGeralTx(tx, dias)).filter(l => (!filtro.posicaoId || l.posicaoId === filtro.posicaoId) && (!filtro.natureza || l.natureza === filtro.natureza));
    const linhas = [...individuais, ...gerais].sort((a,b) => a.data.localeCompare(b.data) || a.ordenha.localeCompare(b.ordenha) || a.brinco.localeCompare(b.brinco));
    const porData = new Map(folhas.map(f => [f.dataOperacional, f]));
    const linhasPorDia = agruparPor(linhas, l => l.data);
    const ritmo = [];
    for (const contexto of populacao) {
      const data = contexto.data, celulas = linhasPorDia.get(data) ?? [];
      const folha = porData.get(data);
      // Uma medição ausente não pode ser atribuída a uma natureza específica.
      const faltantes = folha && !filtro.natureza
        ? pendenciasPopulacaoIndividual(folha, contexto.elegiveis, filtro.posicaoId).total : 0;
      const totais = resumirProducao(celulas, celulas.length + faltantes);
      const geral = !filtro.animalId && folha?.configuracao?.fonteProducao === "GERAL";
      const pendente = !geral && (contexto.estado === "FINALIDADE_PENDENTE" || celulas.some(c => c.finalidade && c.finalidade.estado !== "COMPROVADA"));
      const semElegiveis = geral ? posicaoForaDaFolhaLeite(folha.sessoes, filtro.posicaoId) : contexto.estado === "SEM_ANIMAIS_ELEGIVEIS";
      const estado: EstadoDia = pendente ? "FINALIDADE_PENDENTE" : !folha
        ? contexto.estado === "SEM_ANIMAIS_ELEGIVEIS" ? "SEM_ANIMAIS_ELEGIVEIS" : "SEM_FOLHA"
        : !totais.esperadas ? semElegiveis ? "SEM_ANIMAIS_ELEGIVEIS" : "SEM_PARTICIPANTES" : totais.completa ? "COMPLETA" : "PARCIAL";
      const contagem = plantel?.get(data);
      const litrosDeclarados = declarados.get(data) ?? null;
      const litrosMedidosSemColostro = litrosSemColostro(celulas);
      ritmo.push({ data, ...totais, completa: estado === "COMPLETA", estado, litrosDeclarados, litrosMedidosSemColostro, plantel: contagem
        ? calcularMediaPlantelDia(contagem, litrosDeclarados ?? litrosMedidosSemColostro, litrosDeclarados !== null || estado === "COMPLETA") : null });
    }
    // Posições e rótulos vêm de cada folha histórica. Nenhum turno é fixado no cliente.
    const ordenhas = [...new Map(folhas.flatMap(f => f.sessoes.map(s => [s.posicaoId, {
      posicaoId: s.posicaoId, nome: s.nome, ordem: s.ordem,
    }] as const))).values()].sort((a, b) => a.ordem - b.ordem || a.posicaoId.localeCompare(b.posicaoId));
    return { linhas, ritmo, ordenhas };
}
type LinhaProducao = Awaited<ReturnType<typeof calcularSitioTx>>["linhas"][number];
type DiaRitmo = Awaited<ReturnType<typeof calcularSitioTx>>["ritmo"][number];
type Ordenha = Awaited<ReturnType<typeof calcularSitioTx>>["ordenhas"][number];

function somaEsperadas(dias: DiaRitmo[]) {
  return dias.reduce((soma, dia) => soma + dia.esperadas, 0);
}

function coberturaCompleta(dias: DiaRitmo[]) {
  return dias.length > 0 && dias.every(d => d.estado === "COMPLETA" || d.estado === "SEM_ANIMAIS_ELEGIVEIS");
}

// Um dia elegível sem folha não tem células para contar. Mesmo se todas as
// medições conhecidas estiverem resolvidas, o período continua parcial.
function resumirPeriodo(linhas: LinhaProducao[], dias: DiaRitmo[]) {
  const totais = resumirProducao(linhas, somaEsperadas(dias));
  return { ...totais, completa: totais.completa && coberturaCompleta(dias) };
}

function somarConhecidos(valores: Array<number | null>) {
  const conhecidos = valores.filter((v): v is number => v !== null);
  return conhecidos.length ? conhecidos.reduce((s, v) => s.plus(v), new Prisma.Decimal(0)).toNumber() : null;
}

function litrosSemColostro(linhas: ReadonlyArray<{ estado: string; litros: number | null; natureza: string }>) {
  const medidas = linhas.filter(l => l.estado === "MEDIDO" && l.litros !== null);
  // Parcela positiva ainda sem natureza pode ser colostro. Deixar pendente até classificar.
  if (!medidas.length || medidas.some(l => l.natureza === "A_CLASSIFICAR" && l.litros !== 0)) return null;
  return medidas.filter(l => l.natureza !== "COLOSTRO")
    .reduce((total, l) => total.plus(l.litros!), new Prisma.Decimal(0)).toNumber();
}

function consolidarPlantel(dias: DiaRitmo[]) {
  const contagens = dias.flatMap(d => d.plantel ? [d.plantel] : []);
  if (!contagens.length || contagens.length !== dias.length) return null;
  // Cada sítio conta apenas vacas com uma única localização comprovada na data.
  // Sítio sem lactantes e sem volume não exige uma folha vazia para o consolidado.
  return calcularMediaPlantelDia({
    data: contagens[0].data,
    vacasLactantes: contagens.reduce((total,d) => total + d.vacasLactantes, 0),
    horarioEstimado: contagens.some(d => d.horarioEstimado),
    emRevisao: contagens.some(d => d.emRevisao),
  }, somarConhecidos(contagens.map(d => d.litrosPlantel)), dias.every(d => d.plantel?.estado === "APURADO" ||
    (d.plantel?.vacasLactantes === 0 && (d.litrosDeclarados === 0 || (d.litrosDeclarados === null && d.litros === null)))));
}

/** Agrupamentos, cobertura e paginação a partir das linhas já filtradas (um sítio ou vários). */
function montarConsulta(filtro: FiltroProducao, linhas: LinhaProducao[], ritmo: DiaRitmo[], ordenhas: Ordenha[], exportacao: boolean) {
    const agrupar = (chave: (linha: LinhaProducao) => string) => {
      const grupos = new Map<string, LinhaProducao[]>();
      for (const linha of linhas) { const id = chave(linha); const grupo = grupos.get(id) ?? []; grupo.push(linha); grupos.set(id, grupo); }
      return [...grupos].map(([id, grupo]) => ({ id, ...resumirProducao(grupo) }));
    };
    const gruposPorPeriodo = new Map<string, DiaRitmo[]>();
    for (const dia of ritmo) {
      const chave = filtro.agrupamento === "MES" ? dia.data.slice(0, 7) : dia.data;
      const grupo = gruposPorPeriodo.get(chave) ?? [];
      grupo.push(dia); gruposPorPeriodo.set(chave, grupo);
    }
    const grupos = [...gruposPorPeriodo].map(([periodo, diasGrupo]) => {
      const datas = new Set(diasGrupo.map(d => d.data));
      const selecionadas = linhas.filter(l => datas.has(l.data));
      const medidas = selecionadas.filter(l => l.estado === "MEDIDO" && l.litros !== null);
      const origensComprovadas = medidas.length > 0 && medidas.every(l => l.fonte === "INDIVIDUAL" ? !!l.animalId : "animaisOrigem" in l && l.animaisOrigem.length > 0);
      const vacasOrdenhadas = filtro.agrupamento === "MES" || !origensComprovadas ? null : new Set(medidas.flatMap(l => l.fonte === "INDIVIDUAL" ? [l.animalId!] : "animaisOrigem" in l ? l.animaisOrigem : [])).size;
      const resumo = resumirProducao(selecionadas, somaEsperadas(diasGrupo));
      const completa = coberturaCompleta(diasGrupo);
      const mediaPorVacaOrdenhada = completa && vacasOrdenhadas !== null && vacasOrdenhadas > 0 && resumo.litros !== null ? new Prisma.Decimal(resumo.litros).div(vacasOrdenhadas).toNumber() : null;
      const diarios = diasGrupo.map(d => d.plantel).filter((p): p is MediaPlantelDia => p !== null);
      const plantel = diarios.length ? resumirMediaPlantel(diarios) : null;
      const vacasLactantes = filtro.agrupamento === "MES" ? null : diarios[0]?.vacasLactantes ?? null;
      return { periodo, ...resumo, vacasOrdenhadas, mediaPorVacaOrdenhada, vacasLactantes, plantel,
        litrosDeclarados: somarConhecidos(diasGrupo.map(d => d.litrosDeclarados)),
        litrosMedidosSemColostro: somarConhecidos(diasGrupo.map(d => d.litrosMedidosSemColostro)),
        mediaPorVaca: plantel?.mediaPorLactante ?? null, completa,
        turnos: ordenhas.filter(o => !filtro.posicaoId || filtro.posicaoId === o.posicaoId).map(o => ({
          ...o, ...resumirProducao(selecionadas.filter(l => l.posicaoId === o.posicaoId)),
        })),
      };
    });
    const hoje = hojeFazendaDate().toISOString().slice(0, 10);
    return { periodo: { inicio: filtro.inicio, fim: filtro.fim },
      mesEmAndamento: filtro.inicio.slice(0, 7) === hoje.slice(0, 7) || filtro.fim.slice(0, 7) === hoje.slice(0, 7),
      totais: resumirPeriodo(linhas, ritmo), ritmo,
      agrupamento: filtro.agrupamento ?? "DIA", ordenhas, grupos,
      coberturaCompleta: coberturaCompleta(ritmo),
      porAnimal: agrupar(l => l.animalId ?? "").filter(g => g.id !== ""), porOrdenha: agrupar(l => l.posicaoId), porNatureza: agrupar(l => l.natureza),
      itens: exportacao ? linhas : linhas.slice((filtro.pagina - 1) * filtro.tamanho, filtro.pagina * filtro.tamanho),
      total: linhas.length, pagina: filtro.pagina, tamanho: filtro.tamanho,
    };
}

/**
 * Situação consolidada de um dia: completa só quando todo sítio com animais está completo;
 * qualquer pendência de finalidade prevalece; sem folha em nenhum sítio continua sem folha.
 */
export function combinarEstadosDia(estados: EstadoDia[]): EstadoDia {
  if (estados.includes("FINALIDADE_PENDENTE")) return "FINALIDADE_PENDENTE";
  if (estados.every(e => e === "SEM_ANIMAIS_ELEGIVEIS")) return "SEM_ANIMAIS_ELEGIVEIS";
  if (estados.every(e => e === "COMPLETA" || e === "SEM_ANIMAIS_ELEGIVEIS")) return "COMPLETA";
  if (estados.every(e => e === "SEM_FOLHA" || e === "SEM_ANIMAIS_ELEGIVEIS")) return "SEM_FOLHA";
  if (estados.every(e => e === "SEM_PARTICIPANTES" || e === "SEM_FOLHA" || e === "SEM_ANIMAIS_ELEGIVEIS")) return "SEM_PARTICIPANTES";
  return "PARCIAL";
}

/**
 * Consulta medições pela data de produção; retirada e fechamento não são fontes de litros.
 * `propriedadeId` null = Consolidado: soma os sítios ativos, agrupa ordenhas pelo nome do turno
 * e devolve a produção de cada sítio em `porSitio`.
 */
export async function consultarProducaoLeite(propriedadeId: number | null, input: ConsultaProducaoLeite, exportacao = false) {
  const filtro = consultaProducaoLeiteSchema.parse(input);
  // No consolidado um turno reúne posições de sítios distintos pelo nome.
  // Aplicar o UUID de um único sítio a essas chaves produziria um falso vazio.
  if (propriedadeId == null && filtro.posicaoId)
    throw new RebanhoError("VALIDACAO", "Selecione um sítio para filtrar por ordenha", "posicaoId");
  return prisma.$transaction(async tx => {
    if (propriedadeId != null) {
      const { linhas, ritmo, ordenhas } = await calcularSitioTx(tx, propriedadeId, filtro);
      return { propriedadeId, consolidado: false as const, ...montarConsulta(filtro, linhas, ritmo, ordenhas, exportacao) };
    }
    const sitios = await tx.propriedade.findMany({ where: { ativo: true }, select: { id: true, nome: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }] });
    const chaveTurno = (nome: string) => `turno:${nome.trim().toLocaleLowerCase("pt-BR")}`;
    const porSitioCalculado: Array<{ sitio: { id: number; nome: string }; ritmo: DiaRitmo[]; ordenhas: Ordenha[]; linhas: Array<LinhaProducao & { propriedadeId: number; sitio: string }> }> = [];
    for (const sitio of sitios) {
      const calculo = await calcularSitioTx(tx, sitio.id, filtro);
      const nomeDaPosicao = new Map(calculo.ordenhas.map(o => [o.posicaoId, o.nome]));
      porSitioCalculado.push({ sitio, ...calculo, linhas: calculo.linhas.map(l => ({ ...l, propriedadeId: sitio.id, sitio: sitio.nome, posicaoId: chaveTurno(nomeDaPosicao.get(l.posicaoId) ?? l.ordenha) })) });
    }
    const turnos = new Map<string, Ordenha>();
    for (const o of porSitioCalculado.flatMap(c => c.ordenhas)) {
      const id = chaveTurno(o.nome), atual = turnos.get(id);
      if (!atual || o.ordem < atual.ordem) turnos.set(id, { posicaoId: id, nome: o.nome, ordem: o.ordem });
    }
    const ordenhas = [...turnos.values()].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome));
    const linhas = porSitioCalculado.flatMap(c => c.linhas)
      .sort((a, b) => a.data.localeCompare(b.data) || a.ordenha.localeCompare(b.ordenha) || a.sitio.localeCompare(b.sitio) || a.brinco.localeCompare(b.brinco));
    const linhasPorDia = agruparPor(linhas, l => l.data);
    const ritmo = (porSitioCalculado[0]?.ritmo ?? []).map((dia, i) => {
      const linhasDia = linhasPorDia.get(dia.data) ?? [];
      const dias = porSitioCalculado.map(s => s.ritmo[i]);
      return { data: dia.data, ...resumirPeriodo(linhasDia, dias),
        estado: combinarEstadosDia(dias.map(d => d.estado)),
        litrosDeclarados: somarConhecidos(dias.map(d => d.litrosDeclarados)),
        litrosMedidosSemColostro: litrosSemColostro(linhasDia),
        plantel: consolidarPlantel(dias),
      };
    });
    return { propriedadeId: null, consolidado: true as const, ...montarConsulta(filtro, linhas, ritmo, ordenhas, exportacao),
      porSitio: porSitioCalculado.map(c => ({
        propriedadeId: c.sitio.id, nome: c.sitio.nome, ...resumirPeriodo(c.linhas, c.ritmo),
      })) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
