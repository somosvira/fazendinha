import { consultarControlesHistoricosLeiteTx } from "./controle-historico.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { hojeFazendaDate, RebanhoError } from "../rebanho/regras.js";
import { diasCalendarioContexto } from "../reproducao/contexto-animal.calc.js";
import { carenciaAnimalTx } from "../sanidade/aplicacoes.js";
import { buscarConfiguracaoLeiteTx, configuracaoDTO, conferirSitioLeiteTx } from "./configuracoes.js";
import { evidenciaFinalidadeLeite } from "./finalidade.calc.js";
import { lactacaoVigenteLeite } from "./populacao.calc.js";
import { resumirProducao } from "./producao.calc.js";
import { consultarHistoricoProdutivoSchema, type ConsultaHistoricoProdutivo } from "./historico.schemas.js";
import type { ContextoCarenciaLeiteDTO, DiaHistoricoProdutivoDTO, HistoricoProdutivoLeiteDTO } from "./historico.contratos.js";
import { proximaAfericaoIndividual } from "./tanques.calc.js";
const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const texto = (d: Date) => d.toISOString().slice(0, 10);
const incluirLactacao = {
  select: { id: true, animalId: true, inicio: true, inicioHorario: true, encerradaEm: true, encerramentoHorario: true },
} as const;
const incluirParticipante = {
  dia: { include: { configuracao: true, sessoes: { orderBy: { ordem: "asc" } } } },
  medicoes: { include: { lactacao: incluirLactacao } },
  lactacao: incluirLactacao,
} as const;
type Participante = Prisma.ParticipanteProducaoLeiteGetPayload<{ include: typeof incluirParticipante }>;
function diaDTO(p: Participante): DiaHistoricoProdutivoDTO {
  const data = p.dia.dataOperacional;
  const medicoes = p.dia.sessoes.map(s => {
    const m = p.medicoes.find(m => m.sessaoId === s.id);
    // Uma matriz pode encerrar a lactação anterior e iniciar outra entre
    // ordenhas. Apenas medições legadas herdam o vínculo do participante.
    const origem = m?.lactacaoId == null ? p.lactacao : m.lactacao;
    const l = origem && origem.animalId === p.animalId && lactacaoVigenteLeite(origem, data, s.horario) ? origem : null;
    return { id: m?.id ?? null, posicaoId: s.posicaoId, nomeOrdenha: s.nome,
      lactacaoId: l?.id ?? null, del: l ? diasCalendarioContexto(l.inicio, data) : null,
      estado: (m?.estado ?? "PENDENTE") as "MEDIDO" | "NAO_ORDENHADO" | "PENDENTE", litros: m?.litros?.toNumber() ?? null, motivo: m?.motivo ?? null };
  });
  const medidas = medicoes.filter(m => m.estado === "MEDIDO");
  const lactacoesDistintas = new Set(medidas.map(m => m.lactacaoId)).size > 1;
  const idUnico = lactacoesDistintas ? null : medidas.length ? medidas[0].lactacaoId : p.lactacao?.id;
  const l = !idUnico ? null : p.lactacao?.id === idUnico ? p.lactacao : p.medicoes.find(m => m.lactacaoId === idUnico)?.lactacao;
  return { finalidade: evidenciaFinalidadeLeite(p, texto(data)), participanteId: p.id, dataOperacional: texto(data),
    lactacao: l ? { id: l.id, inicio: texto(l.inicio), encerradaEm: l.encerradaEm ? texto(l.encerradaEm) : null } : null,
    lactacoesDistintas, del: l && l.animalId === p.animalId && (medidas.length || lactacaoVigenteLeite(l, data)) ? diasCalendarioContexto(l.inicio, data) : null,
    convencaoDel: "D0", excluidoEm: p.excluidoEm?.toISOString() ?? null, motivoExclusao: p.motivoExclusao, medicoes, totais: resumirProducao(medicoes) };
}
function serieDia(d: DiaHistoricoProdutivoDTO): HistoricoProdutivoLeiteDTO["seriePeriodo"] {
  const base = { participanteId: d.participanteId, data: d.dataOperacional, excluido: d.excluidoEm !== null, finalidade: d.finalidade.estado };
  // O total físico da data é preservado. Para o gráfico e as comparações, a
  // soma das duas lactações nunca pode se tornar uma só aferição do animal.
  if (d.lactacoesDistintas) return d.medicoes.filter(m => m.estado === "MEDIDO").map(m => ({
    ...base, litros: m.litros, completa: false, lactacaoId: m.lactacaoId, comparabilidade: m.posicaoId + ":" + m.estado,
  }));
  return [{ ...base, litros: d.totais.litros, completa: d.totais.completa, lactacaoId: d.lactacao?.id ?? null,
    comparabilidade: d.medicoes.map(m => m.posicaoId + ":" + m.estado).sort().join("|") }];
}
/** Uma observação é uma única ordenha. A referência nunca usa o total do plantel
 * ou completa um dia pela multiplicação do volume observado. */
async function consultarReferenciaIndividualTx(
  tx: Prisma.TransactionClient, propriedadeId: number, animalId: string, data: Date,
  configuracao: ReturnType<typeof configuracaoDTO>,
) {
  const vigente = { desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }] };
  const lactacao = await tx.lactacaoAnimal.findFirst({
    where: {
      animalId, inicio: { lte: data }, OR: [{ encerradaEm: null }, { encerradaEm: { gt: data } }],
      Animal: {
        sexo: "F", dataEntrada: { lte: data }, localizacoes: { some: { propriedadeId, ...vigente } },
        destinos: { some: { aptidao: "LEITE", ...vigente } },
        baixas: { none: { estornadaEm: null, data: { lte: data } } },
      },
    },
    select: { ...incluirLactacao.select, encerramentoPorPartoId: true },
  });
  if (!lactacao || lactacao.encerramentoPorPartoId) return undefined;
  const quantidade = configuracao.intervaloIndividualQuantidade ?? 1;
  const unidade = configuracao.intervaloIndividualUnidade ?? "MESES";
  const exigidas = configuracao.referenciaIndividualQuantidade ?? 1;
  const filtro = {
    estado: "MEDIDO", litros: { not: null },
    participante: { animalId, excluidoEm: null, finalidadeId: { not: null } },
    OR: [{ lactacaoId: lactacao.id }, { lactacaoId: null, participante: { lactacaoId: lactacao.id } }],
    sessao: { dia: { propriedadeId, dataOperacional: { gte: lactacao.inicio, lte: data } } },
  };
  // A primeira aferição válida determina o turno. Uma classificação de
  // colostro pode ser posterior à medição, inclusive em uma página anterior.
  // Examinar a última versão de cada vínculo ativo antes de limitar a N.
  let ultima: { data: string; posicaoId: string; ordenha: string } | null = null;
  let aferidas = 0;
  let soma = new Prisma.Decimal(0);
  const tamanho = Math.max(24, exigidas);
  for (let skip = 0; aferidas < exigidas; skip += tamanho) {
    const candidatas = await tx.medicaoLeite.findMany({
      where: filtro, skip, take: tamanho,
      orderBy: [{ sessao: { dia: { dataOperacional: "desc" } } }, { sessao: { ordem: "desc" } }, { id: "desc" }],
      select: {
        litros: true, lactacaoId: true, participante: { select: { lactacaoId: true, finalidadeId: true, finalidadeSnapshot: true } },
        sessao: { select: { posicaoId: true, nome: true, horario: true, dia: { select: { dataOperacional: true } } } },
        origensEstoque: {
          where: { ativo: true, entrada: { status: "CONFIRMADA" } },
          select: { entrada: { select: { classificacoes: {
            orderBy: { versao: "desc" }, take: 1, select: { natureza: true },
          } } } },
        },
      },
    });
    for (const m of candidatas) {
      if (m.litros === null || (ultima && m.sessao.posicaoId !== ultima.posicaoId)) continue;
      if ((m.lactacaoId ?? m.participante.lactacaoId) !== lactacao.id ||
          !lactacaoVigenteLeite(lactacao, m.sessao.dia.dataOperacional, m.sessao.horario)) continue;
      if (m.origensEstoque.some(v => v.entrada.classificacoes[0]?.natureza === "COLOSTRO")) continue;
      const dataMedida = texto(m.sessao.dia.dataOperacional);
      if (evidenciaFinalidadeLeite(m.participante, dataMedida).estado !== "COMPROVADA") continue;
      ultima ??= { data: dataMedida, posicaoId: m.sessao.posicaoId, ordenha: m.sessao.nome };
      soma = soma.plus(m.litros);
      if (++aferidas === exigidas) break;
    }
    if (candidatas.length < tamanho) break;
  }
  const ultimaAfericao = ultima?.data ?? null;
  const litros = aferidas === exigidas ? soma.div(exigidas).toNumber() : null;
  return {
    quantidade, unidade, ultimaAfericao,
    proximaAfericao: ultimaAfericao ? proximaAfericaoIndividual(ultimaAfericao, quantidade, unidade) : null,
    referencia: { exigidas, aferidas, litros, ordenha: ultima?.ordenha ?? null, lactacaoId: lactacao.id },
  };
}
// A carência acompanha o animal e só é exposta pelo seu sítio atual.
export async function consultarCarenciaHistoricoLeiteTx(
  tx: Prisma.TransactionClient, animalId: string, dataReferencia: string, noSitioAtual: boolean,
): Promise<ContextoCarenciaLeiteDTO> {
  if (!noSitioAtual) return { dataReferencia, disponibilidade: "FORA_DO_ESCOPO_ATUAL" };
  const c = await carenciaAnimalTx(tx, animalId, dataReferencia);
  const leite = c.leite.estado === "CONHECIDO" ? { ...c.leite, ate: c.leite.ate.toISOString() } : c.leite;
  return { dataReferencia, disponibilidade: "DISPONIVEL", leite,
    revisaoLeitePendente: c.revisaoLeitePendente, revisaoAdministracaoPendente: c.revisaoAdministracaoPendente };
}

export async function consultarHistoricoProdutivoTx(tx: Prisma.TransactionClient, propriedadeId: number, animalId: string, filtro: ConsultaHistoricoProdutivo): Promise<HistoricoProdutivoLeiteDTO> {
  filtro = consultarHistoricoProdutivoSchema.parse(filtro);
  const fim = filtro.fim ?? texto(hojeFazendaDate());
  const inicioPadrao = dia(fim); inicioPadrao.setUTCDate(inicioPadrao.getUTCDate() - 29);
  const inicio = filtro.inicio ?? texto(inicioPadrao);
  consultarHistoricoProdutivoSchema.parse({ ...filtro, inicio, fim });
  if (dia(fim) > hojeFazendaDate()) throw new RebanhoError("VALIDACAO", "O histórico deve terminar até hoje", "fim");
  await conferirSitioLeiteTx(tx, propriedadeId);
  const animal = await tx.animal.findFirst({ where: { id: animalId, localizacoes: { some: { propriedadeId } } }, select: { id: true, brinco: true, nome: true } });
  if (!animal) throw new RebanhoError("NAO_ENCONTRADO", "Animal não encontrado neste sítio");
  // Uma vaca e no máximo 366 dias: a soma inclui todo o período antes da paginação.
  // Não criar folhas virtuais nem estimar litros para datas sem participação persistida.
  const participantes = await tx.participanteProducaoLeite.findMany({ where: { animalId, dia: { propriedadeId, dataOperacional: { gte: dia(inicio), lte: dia(fim) } } }, include: incluirParticipante, orderBy: [{ dia: { dataOperacional: "desc" } }, { id: "asc" }] });
  const configuracao = configuracaoDTO(await buscarConfiguracaoLeiteTx(tx, propriedadeId, dia(fim)), propriedadeId);
  const controleIndividual = await consultarReferenciaIndividualTx(tx, propriedadeId, animalId, dia(fim), configuracao);
  const dias = participantes.filter(p => p.dia.configuracao?.fonteProducao !== "GERAL" || p.medicoes.some(m => m.estado !== "PENDENTE")).map(diaDTO), ativos = dias.filter(d => d.excluidoEm === null);
  const diasComRegistro = new Set(ativos.map(d => d.dataOperacional)).size;
  const diasCalendario = diasCalendarioContexto(dia(inicio), dia(fim)) + 1;
  const atual = await tx.localizacaoAnimal.findFirst({ where: { animalId }, orderBy: [{ desde: "desc" }, { criadoEm: "desc" }], select: { propriedadeId: true } });
  const carenciaLeite = await consultarCarenciaHistoricoLeiteTx(tx, animalId, fim, atual?.propriedadeId === propriedadeId);
  const controlesDocumentais = await consultarControlesHistoricosLeiteTx(tx, propriedadeId, animalId, inicio, fim);
  return { propriedadeId, animal, controleIndividual, controlesDocumentais, periodo: { inicio, fim }, itens: dias.slice((filtro.pagina - 1) * filtro.tamanho, filtro.pagina * filtro.tamanho),
    seriePeriodo: dias.flatMap(serieDia),
    total: dias.length, pagina: filtro.pagina, tamanho: filtro.tamanho, totaisPeriodo: resumirProducao(ativos.flatMap(d => d.medicoes)),
    coberturaPeriodo: { diasCalendario, diasComRegistro, diasSemRegistro: Math.max(0, diasCalendario - diasComRegistro) }, carenciaLeite };
}
export async function consultarHistoricoProdutivo(propriedadeId: number, animalId: string, filtro: ConsultaHistoricoProdutivo) {
  return prisma.$transaction(tx => consultarHistoricoProdutivoTx(tx, propriedadeId, animalId, filtro), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
