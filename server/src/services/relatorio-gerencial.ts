/* Relatório financeiro gerencial — I/O Prisma.
 *
 * Carrega os lançamentos realizados e os compromissos com vencimento no
 * período, mais os saldos acumulados até a véspera nas contas visíveis.
 * Toda a aritmética fica em `relatorio-gerencial.calc.ts`.
 */
import { type ModoFinanceiro, Prisma } from "@prisma/client";
import { classificarLancamentoRealizado, ratearCategorias, ratearCompromissos, incluirClassificacao } from "./financeiro/classificacao.js";
import { propriedadeComContas } from "./financeiro/configuracao-gastos.js";
import { consultarLancamentosRealizados } from "./financeiro/lancamentos-realizados.js";
import { prisma } from "../db.js";
import {
  agregarOperacoesPorTipo,
  agregarPrevisto,
  agregarRastreabilidade,
  agregarRealizado,
  agregarSaldoContas,
  type LinhaLancamento,
  type OperacaoPorTipo,
  type PrevistoAgregado,
  type Rastreabilidade,
  type RealizadoAgregado,
  type SaldoContasAgregado,
} from "./relatorio-gerencial.calc.js";
import type { ConfiguracaoRelatorioFinanceiro } from "./financeiro/relatorios.schemas.js";
import { operacaoSemFolha } from "./financeiro/folha.regras.js";
import { liquidacaoConfirmada } from "./financeiro/regras.js";
import { tituloCompromisso } from "./financeiro/titulos.js";
import { filtroVazio, operacaoPassa, partePassa, type FiltroRelatorio } from "./financeiro/relatorios.calc.js";

type RegimeRelatorio = ConfiguracaoRelatorioFinanceiro["regime"];
type RelatorioGerencialQuery = { inicio: string; fim: string; regime: RegimeRelatorio };

export interface RelatorioGerencialDTO {
  meta: {
    geradoEm: string;
    propriedade: { id: number; nome: string } | null;
    modoFinanceiro?: ModoFinanceiro;
    periodo: { inicio: string; fim: string };
    regime: RegimeRelatorio;
    hoje: string;
  };
  resumo: {
    entradas: number | null;
    saidas: number | null;
    resultado: number | null;
    saldoContasFinal: number | null;
    nLancamentos: number | null;
    aPagar: number | null;
    aReceber: number | null;
  };
  saldoContas: (SaldoContasAgregado & { somenteSitiosModoContas?: true; nomesSitiosComContas?: string[] }) | null;
  entradasSaidas: { meses: RealizadoAgregado["meses"]; total: RealizadoAgregado["totais"] } | null;
  resultado: RealizadoAgregado["resultado"] | null;
  compromissos: PrevistoAgregado | null;
  categorias: RealizadoAgregado["categorias"] | null;
  operacoes: OperacaoPorTipo[];
  rastreabilidade: Rastreabilidade;
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const dataUtc = (s: string) => new Date(`${s}T00:00:00Z`);
const toNum = (d: Prisma.Decimal | number) => (typeof d === "number" ? d : d.toNumber());
const SEM_CENTRO_GERENCIAL = "(Sem centro de custo)";

/** `filtro` recorta receitas, despesas, compromissos, tipos e rastreabilidade.
 * O saldo gerencial soma todos os movimentos das contas autorizadas.
 * O realizado inclui o pagamento avulso e o de operação cancelada depois.
 * O estorno entra no período da data do estorno. */
export async function gerarRelatorioGerencial(
  query: RelatorioGerencialQuery,
  propriedadeId: number | null,
  filtro?: FiltroRelatorio | null,
  verSalarios = true,
  centrosDaEmissao?: ReadonlyMap<string, string>,
): Promise<RelatorioGerencialDTO> {
  const { inicio, fim, regime } = query;
  const filtroCaixa = filtro ? { ...filtro, status: [] } : filtro;
  const escopo = propriedadeId != null ? { propriedadeId } : {};
  const de = dataUtc(inicio);
  const ate = dataUtc(fim);
  const querRealizado = regime !== "previsto";
  const querPrevisto = regime !== "realizado";

  const [lancamentos, compromissos, fechamentos, propriedades, centrosCusto] = await Promise.all([
    querRealizado ? consultarLancamentosRealizados(prisma, propriedadeId, de, ate, true, verSalarios) : [],
    querPrevisto ? prisma.compromissoFinanceiro.findMany({
      where: { status: { in: ["PENDENTE", "PARCIAL"] }, dataVencimento: { gte: de, lte: ate }, operacao: { ...escopo, ...(!verSalarios ? operacaoSemFolha : {}) } },
      include: {
        parceiro: true,
        itensFolha: { select: { id: true, parceiroId: true, nome: true, valorDevido: true } },
        liquidacoes: { include: { transacao: true } },
        documentos: true,
        operacao: { include: { parceiro: true, ...incluirClassificacao, centroCusto: true, documentos: true } },
      },
      orderBy: { seq: "asc" },
    }) : Promise.resolve([]),
    prisma.periodoFinanceiro.findMany({ where: { ...escopo, status: "FECHADO" }, select: { ano: true, mes: true } }),
    querRealizado || propriedadeId != null ? prisma.propriedade.findMany({
      where: propriedadeId != null ? { id: propriedadeId } : {},
      select: { id: true, nome: true, modoFinanceiro: true },
    }) : [],
    centrosDaEmissao ? [] : prisma.centroCusto.findMany({ select: { id: true, nome: true } }),
  ]);
  const propriedade = propriedadeId != null ? propriedades[0] : undefined;
  const sitiosComContas = propriedades.filter((sitio) => sitio.modoFinanceiro === "CONTAS").map((sitio) => sitio.id);
  const consultarSaldos = verSalarios && querRealizado && sitiosComContas.length > 0;
  const escopoContas = { propriedadeId: { in: sitiosComContas }, propriedade: propriedadeComContas };
  // A conta visível traz seu saldo integral. O razão fornece somente os totais por direção,
  // sem vincular no relatório um lançamento histórico de outro sítio à conta.
  const somarMovimentos = (data: Prisma.DateTimeFilter) => prisma.movimentoConta.groupBy({
    by: ["contaId", "direcao"], where: { conta: escopoContas, transacao: { data } }, _sum: { valor: true },
  });
  const [contas, anteriores, noPeriodo] = consultarSaldos ? await Promise.all([
    prisma.contaFinanceira.findMany({
      where: escopoContas,
      select: { id: true, nome: true, instituicao: true, saldoAbertura: true },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }, { id: "asc" }],
    }),
    somarMovimentos({ lt: de }),
    somarMovimentos({ gte: de, lte: ate }),
  ]) : [[], [], []];
  // Nome vivo por id: o snapshot de um item pode estar desatualizado se o
  // centro foi renomeado depois — agrupamento (agregarRealizado) é por id,
  // mas o rótulo exibido precisa ser o nome atual, não o congelado no item.
  const nomesCentro = centrosDaEmissao ?? new Map(centrosCusto.map((c) => [c.id, c.nome]));

  // Base do extrato (por lançamento): centro da operação. As linhas analíticas
  // abaixo substituem categoria e centro pelos da PARTE rateada (item ?? operação).
  const linhaBase = (operacao: (typeof lancamentos)[number]["transacao"]["operacao"]) => {
    const id = operacao?.centroCustoId ?? operacao?.centroCusto?.id ?? null;
    return {
      categoria: { nome: operacao?.categoriaNome ?? "Sem categoria" },
      centroCusto: { id, nome: id ? nomesCentro.get(id) ?? operacao?.centroCusto?.nome ?? SEM_CENTRO_GERENCIAL : SEM_CENTRO_GERENCIAL },
    };
  };
  const linhaParte = (parte: { categoriaNome: string; centroCustoId: string | null; centroCustoNome: string | null }) => {
    const id = parte.centroCustoId ?? null;
    return {
      categoria: { nome: parte.categoriaNome },
      centroCusto: { id, nome: id ? nomesCentro.get(id) ?? parte.centroCustoNome ?? SEM_CENTRO_GERENCIAL : SEM_CENTRO_GERENCIAL },
    };
  };

  const linhasRealizadas: LinhaLancamento[] = lancamentos.map((lancamento) => {
    const { transacao } = lancamento;
    const documentos = [...transacao.documentos, ...(transacao.operacao?.documentos ?? [])];
    return {
      id: lancamento.id,
      seq: lancamento.seq,
      natureza: lancamento.direcao === "ENTRADA" ? "CREDITO" : "DEBITO",
      valor: toNum(lancamento.valor),
      situacao: "LIQUIDADO",
      estornado: false,
      transferencia: transacao.tipo === "TRANSFERENCIA" || transacao.reversaoDe?.tipo === "TRANSFERENCIA",
      dataLiquidacao: iso(transacao.data),
      dataVencimento: iso(transacao.data)!,
      descricao: transacao.descricao ?? transacao.operacao?.descricao ?? null,
      numeroDocumento: documentos.find((documento) => documento.numero)?.numero ?? null,
      ...linhaBase(transacao.operacao),
      contaBancariaId: lancamento.contaId,
      fornecedor: transacao.parceiro?.nome ?? transacao.operacao?.parceiro?.nome ?? null,
      temNotaFiscal: documentos.some((documento) => documento.tipo === "NOTA_FISCAL"),
    };
  });
  const linhasPrevistas: LinhaLancamento[] = compromissos.map((compromisso) => {
    const documentos = [...compromisso.documentos, ...compromisso.operacao.documentos];
    const liquidado = compromisso.liquidacoes.filter(liquidacaoConfirmada).reduce((total, item) => total + toNum(item.valor), 0);
    return {
      id: compromisso.id,
      seq: compromisso.seq,
      natureza: compromisso.tipo === "RECEBER" ? "CREDITO" : "DEBITO",
      valor: Math.max(0, toNum(compromisso.valorOriginal) - liquidado),
      situacao: "ABERTO",
      estornado: false,
      dataLiquidacao: null,
      dataVencimento: iso(compromisso.dataVencimento)!,
      descricao: tituloCompromisso(compromisso),
      numeroDocumento: documentos.find((documento) => documento.numero)?.numero ?? null,
      ...linhaBase(compromisso.operacao),
      contaBancariaId: null,
      fornecedor: compromisso.parceiro?.nome ?? compromisso.operacao.parceiro?.nome ?? null,
      temNotaFiscal: documentos.some((documento) => documento.tipo === "NOTA_FISCAL"),
    };
  });
  // O extrato mantém entradas/saídas reais; a análise devolve o estorno à
  // categoria original como valor negativo, sem transformá-lo em receita.
  const linhasAnaliticas = linhasRealizadas.flatMap((linha, index) => {
    const { transacao } = lancamentos[index];
    const reversao = transacao.tipo === "REVERSAO";
    return classificarLancamentoRealizado(lancamentos[index], new Prisma.Decimal(linha.valor * (reversao ? -1 : 1)))
      .filter(parte => {
        const parceiroId = parte.folha ? parte.folha.parceiroId : transacao.parceiroId ?? transacao.operacao?.parceiroId;
        const operacao = parte.folha ? { tipo: "FOLHA_SALARIAL", status: parte.folha.operacao.status } : transacao.operacao;
        return operacaoPassa(filtroCaixa, operacao, parceiroId) && partePassa(filtroCaixa, parte);
      }).map((parte) => ({
      ...linha, valor: parte.valor.toNumber(), fornecedor: parte.folha ? parte.folha.nome : linha.fornecedor,
      natureza: reversao ? (linha.natureza === "CREDITO" ? "DEBITO" as const : "CREDITO" as const) : linha.natureza,
      ...linhaParte(parte),
    }));
  });
  const linhasPrevistasAnaliticas = linhasPrevistas.flatMap((linha, index) => {
    const { id, operacao, parceiroId, folhaAgrupadaId, itensFolha, liquidacoes } = compromissos[index];
    if (folhaAgrupadaId && filtroCaixa?.parceiroIds?.length) {
      const pagos = new Map<string, Prisma.Decimal>();
      for (const l of liquidacoes) {
        if (!l.itemFolhaId || !liquidacaoConfirmada(l)) continue;
        pagos.set(l.itemFolhaId, (pagos.get(l.itemFolhaId) ?? new Prisma.Decimal(0)).plus(l.valor));
      }
      return itensFolha.flatMap(item => {
        if (!operacaoPassa(filtroCaixa, operacao, item.parceiroId)) return [];
        const saldo = item.valorDevido.minus(pagos.get(item.id) ?? 0);
        if (saldo.lte(0)) return [];
        return ratearCategorias(operacao, saldo).filter(p => partePassa(filtroCaixa, p))
          .map(p => ({ ...linha, fornecedor: item.nome, valor: p.valor.toNumber(), ...linhaParte(p) }));
      });
    }
    if (!operacaoPassa(filtroCaixa, operacao, parceiroId ?? operacao.parceiroId)) return [];
    return (ratearCompromissos(operacao).get(id) ?? []).filter((parte) => partePassa(filtroCaixa, parte)).map((parte) => ({ ...linha, valor: parte.valor.toNumber(), ...linhaParte(parte) }));
  });
  const linhas = [...linhasAnaliticas, ...linhasPrevistasAnaliticas];
  // A auditoria classifica a reversão como evento próprio; não usa o sinal
  // negativo criado exclusivamente para calcular despesas líquidas.
  const idsEstorno = new Set(lancamentos.filter((l) => l.transacao.tipo === "REVERSAO").map((l) => l.id));
  const linhasPorTipo = [...linhasAnaliticas.map((linha) => {
    return idsEstorno.has(linha.id)
      ? { ...linha, estornado: true, valor: Math.abs(linha.valor) }
      : linha;
  }), ...linhasPrevistasAnaliticas];


  // Com filtro, a auditoria conta só os lançamentos que sobraram no recorte.
  const idsNoRecorte = new Set(linhas.map((l) => l.id));
  const noRecorte = (id: string) => filtroVazio(filtroCaixa) || idsNoRecorte.has(id);

  const hoje = new Date().toISOString().slice(0, 10);
  const realizado = querRealizado ? agregarRealizado(linhas, inicio, fim) : null;
  const saldoContas = contas.length
    ? agregarSaldoContas(
        contas.map((c) => ({ id: c.id, nome: c.nome, banco: c.instituicao, saldoInicial: toNum(c.saldoAbertura) })),
        anteriores.map(a => ({ contaBancariaId: a.contaId, natureza: a.direcao === "ENTRADA" ? "CREDITO" : "DEBITO", total: toNum(a._sum.valor ?? 0) })),
        noPeriodo.map(a => ({ contaBancariaId: a.contaId, natureza: a.direcao === "ENTRADA" ? "CREDITO" : "DEBITO", total: toNum(a._sum.valor ?? 0) })),
      )
    : null;
  const previsto = querPrevisto ? agregarPrevisto(linhas, hoje) : null;

  return {
    meta: {
      geradoEm: new Date().toISOString(),
      propriedade: propriedade ? { id: propriedade.id, nome: propriedade.nome } : null,
      modoFinanceiro: propriedade?.modoFinanceiro,
      periodo: { inicio, fim },
      regime,
      hoje,
    },
    resumo: {
      entradas: realizado?.totais.entradas ?? null,
      saidas: realizado?.totais.saidas ?? null,
      resultado: realizado?.totais.resultado ?? null,
      saldoContasFinal: saldoContas?.total.saldoFinal ?? null,
      nLancamentos: realizado?.nLancamentos ?? null,
      aPagar: previsto?.aPagar.total ?? null,
      aReceber: previsto?.aReceber.total ?? null,
    },
    saldoContas: saldoContas && sitiosComContas.length < propriedades.length
      ? { ...saldoContas, somenteSitiosModoContas: true, nomesSitiosComContas: propriedades.filter(sitio => sitio.modoFinanceiro === "CONTAS").map(sitio => sitio.nome).sort((a, b) => a.localeCompare(b, "pt-BR")) }
      : saldoContas,
    entradasSaidas: realizado ? { meses: realizado.meses, total: realizado.totais } : null,
    resultado: realizado?.resultado ?? null,
    compromissos: previsto,
    categorias: realizado?.categorias ?? null,
    operacoes: agregarOperacoesPorTipo(linhasPorTipo),
    rastreabilidade: agregarRastreabilidade([
      ...linhasRealizadas.map((l, i) => ({ ...l, estornado: lancamentos[i].transacao.status === "REVERTIDA" || lancamentos[i].transacao.tipo === "REVERSAO" })).filter((l) => noRecorte(l.id)),
      ...linhasPrevistas.filter((l) => noRecorte(l.id)),
    ], fechamentos, inicio, fim),
  };
}
