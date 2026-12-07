import { listarSaldos, obterConfiguracaoEstoque, type SaldoDTO } from "../../../estoque/api";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { hoje } from "../../../financeiro/financeiro-ui";
import { consultarEstoqueLeiteNutricional, consultarVisaoNutricional, listarDietas, listarPartidasPorProduto, type EstoqueLeiteNutricional, type Dieta, type PartidaNutricional, type ResumoNutricional } from "./api";
import { diasEntre } from "./situacaoFechamento";

/** Abaixo disso, o estoque de um ingrediente merece atenção. */
export const DIAS_ATENCAO = 7;
/** Perda por validade só vira alerta quando o lote de estoque que se perde vence dentro deste prazo. */
export const DIAS_ALERTA_VALIDADE = 60;

export type CoberturaIngrediente = {
  produtoId: string; nome: string; unidade: string; propriedadeId: number | null;
  /** Consumo diário deste lote e dos lotes que usam o mesmo saldo para esse produto. */
  consumoLoteDia: number; consumoEstoqueDia: number;
  /** Saldo disponível no estoque físico (descontado o consumo estimado ainda não baixado). */
  saldo: number | null;
  /** Custo médio do produto no estoque físico (média das entradas valorizadas); null sem base. */
  custoUnitario: number | null;
  leiteLocal: boolean;
  /** Quantidade que vence antes de ser usada, consumindo primeiro o lote de estoque que vence antes. */
  vencendo: number;
  /** Validade mais próxima entre os lotes de estoque com saldo. */
  proximaValidade: string | null;
  /** Validade do primeiro lote de estoque com sobra que vence antes do uso; null sem perda. */
  primeiraPerda: string | null;
  /** Dias que o saldo utilizável cobre o consumo do estoque; null quando não há consumo previsto. */
  dias: number | null;
};
/** `custoDia` é o custo previsto das baixas diárias do lote (consumo × custo médio do estoque); `custoParcial` quando algum ingrediente não tem custo. */
export type CoberturaLote = { dias: number | null; limitante: CoberturaIngrediente | null; ingredientes: CoberturaIngrediente[]; custoDia: number | null; custoParcial: boolean; saldoNaoApurado: boolean };

const disponivel = (s: SaldoDTO) => s.saldoProjetado ?? s.saldo;

/** Quanto dos lotes de estoque vence antes de ser consumido no ritmo diário, gastando primeiro o que vence antes. */
export function perdaPorValidade(partidas: PartidaNutricional[], consumoDia: number, dia = hoje()) {
  const datadas = partidas.filter(p => p.validade && Number(p.saldo) > 0).sort((a, b) => a.validade!.localeCompare(b.validade!));
  let usado = 0, vencendo = 0, primeiraPerda: string | null = null;
  for (const p of datadas) {
    const validade = p.validade!.slice(0, 10);
    const capacidade = validade < dia ? 0 : Math.max(0, diasEntre(dia, validade) * consumoDia - usado);
    const uso = Math.min(Number(p.saldo), capacidade);
    usado += uso;
    vencendo += Number(p.saldo) - uso;
    if (Number(p.saldo) - uso > 0) primeiraPerda ??= validade;
  }
  return { vencendo, proximaValidade: datadas[0]?.validade?.slice(0, 10) ?? null, primeiraPerda };
}

const chaveIngrediente = (propriedadeId: number | null, produtoId: string) => `${propriedadeId}:${produtoId}`;

export function indexarEstoqueLeite(estoque: EstoqueLeiteNutricional) {
  const produtos = new Set(estoque.produtoIds);
  const porProdutoSitio = new Map(estoque.itens.map(item => [chaveIngrediente(item.propriedadeId, item.produtoId), item]));
  return {
    produtos,
    saldoNoSitio: (produtoId: string, propriedadeId: number) =>
      porProdutoSitio.get(chaveIngrediente(propriedadeId, produtoId)) ?? { saldo: 0, valor: null },
  };
}

export function diasDeCobertura(saldo: number | null, consumoDia: number) {
  return saldo == null || consumoDia <= 0 ? null : Math.floor(Math.max(0, saldo) / consumoDia);
}

/** Cobertura calculada com as dietas vigentes, o efetivo de hoje e o saldo do estoque físico. */
export function calcularCobertura(lotes: ResumoNutricional[], dietas: Dieta[], saldosPorEscopo: Map<number | null, SaldoDTO[]>, partidas: Map<string, PartidaNutricional[]> = new Map(), dia = hoje(), estoqueLeite?: EstoqueLeiteNutricional): Map<string, CoberturaLote> {
  const estoqueUnico = saldosPorEscopo.has(null);
  const leite = estoqueUnico && estoqueLeite ? indexarEstoqueLeite(estoqueLeite) : undefined;
  const escopoDoIngrediente = (r: ResumoNutricional, produtoId: string) =>
    estoqueUnico && !leite?.produtos.has(produtoId) ? null : r.lote.propriedadeId;
  const porDieta = new Map(dietas.map(d => [d.id, d]));
  const itensDoLote = (r: ResumoNutricional) => (r.vigente ? porDieta.get(r.vigente.dieta.id)?.itens ?? [] : []);
  const demanda = new Map<string, number>();
  for (const r of lotes) for (const i of itensDoLote(r)) {
    const chave = chaveIngrediente(escopoDoIngrediente(r, i.produtoId), i.produtoId);
    demanda.set(chave, (demanda.get(chave) ?? 0) + Number(i.quantidadeCabecaDia) * r.lote.animaisAtivos);
  }
  const resultado = new Map<string, CoberturaLote>();
  for (const r of lotes) {
    const ingredientes = itensDoLote(r).map((i): CoberturaIngrediente => {
      const escopo = escopoDoIngrediente(r, i.produtoId);
      const leiteLocal = leite?.produtos.has(i.produtoId) ? leite.saldoNoSitio(i.produtoId, r.lote.propriedadeId) : null;
      const saldos = saldosPorEscopo.get(escopo) ?? [];
      const consumoEstoqueDia = demanda.get(chaveIngrediente(escopo, i.produtoId)) ?? 0;
      const saldoProduto = saldos.find(s => s.produtoId === i.produtoId);
      const saldo = leiteLocal ? leiteLocal.saldo : saldoProduto ? Math.max(0, disponivel(saldoProduto)) : 0;
      const custoUnitario = leiteLocal
        ? leiteLocal.valor != null && leiteLocal.saldo != null && leiteLocal.saldo > 0 ? leiteLocal.valor / leiteLocal.saldo : null
        : saldoProduto?.custoMedio ?? null;
      const { vencendo, proximaValidade, primeiraPerda } = perdaPorValidade(partidas.get(chaveIngrediente(escopo, i.produtoId)) ?? [], consumoEstoqueDia, dia);
      const utilizavel = saldo == null ? null : saldo - vencendo;
      return {
        produtoId: i.produtoId, nome: i.produto?.nome ?? saldoProduto?.nome ?? "Produto", unidade: i.unidade, propriedadeId: escopo,
        consumoLoteDia: Number(i.quantidadeCabecaDia) * r.lote.animaisAtivos, consumoEstoqueDia, saldo, vencendo: Math.min(vencendo, saldo ?? 0), proximaValidade, primeiraPerda, custoUnitario, leiteLocal: !!leiteLocal,
        dias: diasDeCobertura(utilizavel, consumoEstoqueDia),
      };
    });
    const limitante = ingredientes.filter(i => i.dias !== null).sort((a, b) => a.dias! - b.dias!)[0] ?? null;
    const comCusto = ingredientes.filter(i => i.custoUnitario != null);
    const saldoNaoApurado = ingredientes.some(i => i.saldo == null && i.consumoEstoqueDia > 0);
    resultado.set(r.lote.id, { dias: saldoNaoApurado ? null : limitante?.dias ?? null, limitante, ingredientes, saldoNaoApurado,
      custoDia: comCusto.length ? comCusto.reduce((s, i) => s + i.consumoLoteDia * i.custoUnitario!, 0) : null,
      custoParcial: comCusto.length > 0 && comCusto.length < ingredientes.length });
  }
  return resultado;
}

export async function consultarCobertura(lotes: ResumoNutricional[], lotesDoContexto = lotes) {
  const comDieta = lotes.filter(r => r.vigente);
  if (!comDieta.length) return new Map<string, CoberturaLote>();
  const [configuracao, dietas] = await Promise.all([obterConfiguracaoEstoque(), listarDietas()]);
  const estoqueUnico = configuracao.modo === "UNICO";
  const demanda = new Map(comDieta.map(r => [r.lote.id, r]));
  if (estoqueUnico) for (const r of lotesDoContexto) if (r.vigente) demanda.set(r.lote.id, r);
  if (estoqueUnico && getPropriedadeAtiva() != null) {
    const visaoConsolidada = await consultarVisaoNutricional(true);
    for (const r of visaoConsolidada.lotes) if (r.vigente) demanda.set(r.lote.id, r);
  }
  const porDieta = new Map(dietas.map(d => [d.id, d]));
  const usaLeite = estoqueUnico && [...demanda.values()].some(r => porDieta.get(r.vigente!.dieta.id)?.usaLeiteProprio);
  const estoqueLeite = usaLeite ? await consultarEstoqueLeiteNutricional() : undefined;
  const produtosLeite = new Set(estoqueLeite?.produtoIds);
  const produtosPorEscopo = new Map<number | null, Set<string>>();
  for (const r of demanda.values()) {
    const escopo = estoqueUnico ? null : r.lote.propriedadeId;
    const produtos = produtosPorEscopo.get(escopo) ?? new Set<string>();
    for (const i of porDieta.get(r.vigente!.dieta.id)?.itens ?? []) if (!produtosLeite.has(i.produtoId)) produtos.add(i.produtoId);
    produtosPorEscopo.set(escopo, produtos);
  }

  const saldos = new Map<number | null, SaldoDTO[]>();
  const partidas = new Map<string, PartidaNutricional[]>();
  await Promise.all([...produtosPorEscopo].map(async ([escopo, produtos]) => {
    const lotesPorProduto: Promise<Record<string, PartidaNutricional[]>>[] = [];
    const ids = [...produtos];
    for (let inicio = 0; inicio < ids.length; inicio += 50) {
      lotesPorProduto.push(listarPartidasPorProduto(ids.slice(inicio, inicio + 50), escopo).catch(() => ({})));
    }
    const [saldo, ...grupos] = await Promise.all([listarSaldos({ propriedadeId: escopo }), ...lotesPorProduto]);
    saldos.set(escopo, saldo);
    for (const grupo of grupos) for (const [id, lista] of Object.entries(grupo)) partidas.set(chaveIngrediente(escopo, id), lista);
  }));

  const cobertura = calcularCobertura([...demanda.values()], dietas, saldos, partidas, hoje(), estoqueLeite);
  return new Map(comDieta.flatMap(r => {
    const item = cobertura.get(r.lote.id);
    return item ? [[r.lote.id, item]] : [];
  }));
}

/** Há sobra que se perde por validade num lote de estoque que vence dentro do prazo de alerta. */
export const venceEmBreve = (i: CoberturaIngrediente, dia = hoje()) => i.vencendo > 0 && i.primeiraPerda != null && diasEntre(dia, i.primeiraPerda) <= DIAS_ALERTA_VALIDADE;

/** Ingredientes com pouco estoque, um por produto e estoque, com os lotes que dependem dele. */
export function ingredientesEmFalta(cobertura: Map<string, CoberturaLote>, lotes: ResumoNutricional[], dia = hoje()) {
  const porProduto = new Map<string, CoberturaIngrediente & { lotes: string[]; sitio?: string }>();
  for (const r of lotes) for (const i of cobertura.get(r.lote.id)?.ingredientes ?? []) {
    if (!(i.saldo == null && i.consumoEstoqueDia > 0) && (i.dias === null || i.dias >= DIAS_ATENCAO) && !venceEmBreve(i, dia)) continue;
    const chave = chaveIngrediente(i.propriedadeId, i.produtoId);
    const atual = porProduto.get(chave) ?? { ...i, lotes: [], sitio: i.leiteLocal ? r.lote.propriedade.nome : undefined };
    atual.lotes.push(r.lote.nome);
    porProduto.set(chave, atual);
  }
  return [...porProduto.values()].sort((a, b) => (a.dias ?? Infinity) - (b.dias ?? Infinity) || b.vencendo - a.vencendo);
}

/** Consumo diário somado de todas as dietas vigentes, um por produto e estoque, com a projeção do mês corrente. */
export function consumoDasDietas(cobertura: Map<string, CoberturaLote>, dia = hoje()) {
  const [ano, mes] = dia.split("-").map(Number);
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const porProduto = new Map<string, CoberturaIngrediente>();
  for (const c of cobertura.values()) for (const i of c.ingredientes) porProduto.set(chaveIngrediente(i.propriedadeId, i.produtoId), i);
  return { diasNoMes, itens: [...porProduto.values()].map(i => ({
    ...i, mesPrevisto: i.consumoEstoqueDia * diasNoMes,
    custoDia: i.custoUnitario == null ? null : i.consumoEstoqueDia * i.custoUnitario,
    custoMes: i.custoUnitario == null ? null : i.consumoEstoqueDia * diasNoMes * i.custoUnitario,
  })).sort((a, b) => (b.custoMes ?? -1) - (a.custoMes ?? -1) || a.nome.localeCompare(b.nome, "pt-BR")) };
}

export const textoCobertura = (dias: number | null, saldoNaoApurado = false) => saldoNaoApurado ? "Disponibilidade não apurada" : dias === null ? "Sem consumo previsto" : dias === 0 ? "Sem saldo" : `${dias.toLocaleString("pt-BR")} ${dias === 1 ? "dia" : "dias"}`;
export const hrefProdutoEstoque = (produtoId: string) => `/estoque/produtos/${produtoId}`;
