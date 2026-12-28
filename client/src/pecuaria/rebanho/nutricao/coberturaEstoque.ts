import { listarSaldos, obterConfiguracaoEstoque, type SaldoDTO } from "../../../estoque/api";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { hojeOperacional as hoje } from "../lib/diaOperacional";
import { compartilhada, consultarEstoqueLeiteNutricional, consultarVisaoNutricional, listarDietas, listarPartidasPorProduto, type EstoqueLeiteNutricional, type Dieta, type PartidaNutricional, type ResumoNutricional } from "./api";
import { diasEntre, exigirDietaVigente } from "./situacaoFechamento";

/** Abaixo disso, o estoque de um ingrediente merece atenção. */
export const DIAS_ATENCAO = 7;
/** Perda por validade só vira alerta quando o lote de estoque que se perde vence dentro deste prazo. */
export const DIAS_ALERTA_VALIDADE = 60;

export type CoberturaIngrediente = {
  produtoId: string; nome: string; unidade: string; propriedadeId: number | null;
  chaveEstoque: string;
  /** O consumo deste lote, do produto da receita e do estoque que o atende. */
  consumoLoteDia: number; consumoProdutoDia: number; consumoEstoqueDia: number;
  /** Saldo disponível no estoque físico (descontado o consumo estimado ainda não baixado). */
  saldo: number | null;
  /** Custo médio do produto no estoque físico (média das entradas valorizadas); null sem base. */
  custoUnitario: number | null;
  origemLeite: "DO_SITIO" | "DE_OUTRO_SITIO" | null;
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

function indexarEstoqueLeite(estoque: EstoqueLeiteNutricional) {
  const produtos = new Set(estoque.produtoIds);
  const produtosPorSitio = new Map(estoque.produtosPorSitio.map(item => [item.propriedadeId, new Set(item.produtoIds)]));
  const saldosPorSitio = new Map(estoque.saldosPorSitio.map(item => [item.propriedadeId, item]));
  const saldoSemOrigem = { saldo: 0, valor: null };

  return {
    origemDoIngrediente(produtoId: string, propriedadeId: number) {
      if (!produtos.has(produtoId)) return null;
      return produtosPorSitio.get(propriedadeId)?.has(produtoId) ? "DO_SITIO" as const : "DE_OUTRO_SITIO" as const;
    },
    saldoNoSitio: (propriedadeId: number) => saldosPorSitio.get(propriedadeId) ?? saldoSemOrigem,
  };
}

export function diasDeCobertura(saldo: number | null, consumoDia: number) {
  return saldo == null || consumoDia <= 0 ? null : Math.floor(Math.max(0, saldo) / consumoDia);
}

/** Cobertura calculada com as dietas vigentes, o efetivo de hoje e o saldo do estoque físico. */
export function calcularCobertura(lotes: ResumoNutricional[], dietas: Dieta[], saldosPorEscopo: Map<number | null, SaldoDTO[]>, partidas: Map<string, PartidaNutricional[]> = new Map(), dia = hoje(), estoqueLeite?: EstoqueLeiteNutricional): Map<string, CoberturaLote> {
  const estoqueUnico = saldosPorEscopo.has(null);
  const saldos = new Map<number | null, Map<string, SaldoDTO>>();
  for (const [escopo, lista] of saldosPorEscopo) {
    const produtos = new Map<string, SaldoDTO>();
    for (const saldo of lista) if (!produtos.has(saldo.produtoId)) produtos.set(saldo.produtoId, saldo);
    saldos.set(escopo, produtos);
  }
  const leite = estoqueUnico && estoqueLeite ? indexarEstoqueLeite(estoqueLeite) : undefined;
  const estoqueDoIngrediente = (r: ResumoNutricional, produtoId: string) => {
    const sitio = r.lote.propriedadeId;
    const origemLeite = leite?.origemDoIngrediente(produtoId, sitio) ?? null;
    const escopo = estoqueUnico && !origemLeite ? null : sitio;
    const chaveProduto = chaveIngrediente(escopo, produtoId);
    const chaveEstoque = origemLeite === "DO_SITIO" ? `${sitio}:leite-elegivel` : chaveProduto;
    return { escopo, origemLeite, chaveProduto, chaveEstoque };
  };
  const porDieta = new Map(dietas.map(d => [d.id, d]));
  const itensDoLote = (r: ResumoNutricional) => (r.vigente ? porDieta.get(r.vigente.dieta.id)?.itens ?? [] : []);
  const demanda = new Map<string, number>();
  const demandaProduto = new Map<string, number>();
  for (const r of lotes) for (const i of itensDoLote(r)) {
    const { chaveProduto, chaveEstoque } = estoqueDoIngrediente(r, i.produtoId);
    const consumo = Number(i.quantidadeCabecaDia) * r.lote.animaisAtivos;
    demanda.set(chaveEstoque, (demanda.get(chaveEstoque) ?? 0) + consumo);
    demandaProduto.set(chaveProduto, (demandaProduto.get(chaveProduto) ?? 0) + consumo);
  }
  const resultado = new Map<string, CoberturaLote>();
  for (const r of lotes) {
    const ingredientes = itensDoLote(r).map((i): CoberturaIngrediente => {
      const { escopo, origemLeite, chaveProduto, chaveEstoque } = estoqueDoIngrediente(r, i.produtoId);
      const leiteLocal = origemLeite === "DO_SITIO" ? leite?.saldoNoSitio(r.lote.propriedadeId)
        : origemLeite === "DE_OUTRO_SITIO" ? { saldo: 0, valor: null } : null;
      const consumoEstoqueDia = demanda.get(chaveEstoque) ?? 0;
      const consumoProdutoDia = demandaProduto.get(chaveProduto) ?? 0;
      const saldoProduto = saldos.get(escopo)?.get(i.produtoId);
      const saldo = leiteLocal ? leiteLocal.saldo : saldoProduto ? Math.max(0, disponivel(saldoProduto)) : 0;
      const custoUnitario = leiteLocal
        ? leiteLocal.valor != null && leiteLocal.saldo != null && leiteLocal.saldo > 0 ? leiteLocal.valor / leiteLocal.saldo : null
        : saldoProduto?.custoMedio ?? null;
      const { vencendo, proximaValidade, primeiraPerda } = perdaPorValidade(partidas.get(chaveProduto) ?? [], consumoEstoqueDia, dia);
      const utilizavel = saldo == null ? null : saldo - vencendo;
      return {
        produtoId: i.produtoId, nome: i.produto?.nome ?? saldoProduto?.nome ?? "Produto", unidade: i.unidade, propriedadeId: escopo,
        consumoLoteDia: Number(i.quantidadeCabecaDia) * r.lote.animaisAtivos, consumoProdutoDia, consumoEstoqueDia, chaveEstoque, saldo, vencendo: Math.min(vencendo, saldo ?? 0), proximaValidade, primeiraPerda, custoUnitario, origemLeite,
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

export function consultarCobertura(lotes: ResumoNutricional[], lotesDoContexto = lotes) {
  if (lotesDoContexto !== lotes) return lerCobertura(lotes, lotesDoContexto);
  // O panorama e os avisos consultam o mesmo efetivo em paralelo. Não guardar saldos já resolvidos.
  const chave = lotes.map(r => [r.lote.id, r.lote.propriedadeId, r.lote.animaisAtivos, r.vigente?.dieta.id]);
  return compartilhada("cobertura:" + JSON.stringify(chave), () => lerCobertura(lotes, lotes), 0);
}

async function lerCobertura(lotes: ResumoNutricional[], lotesDoContexto: ResumoNutricional[]) {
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
    for (const i of exigirDietaVigente(porDieta.get(r.vigente!.dieta.id)).itens) if (!produtosLeite.has(i.produtoId)) produtos.add(i.produtoId);
    produtosPorEscopo.set(escopo, produtos);
  }

  const saldos = new Map<number | null, SaldoDTO[]>();
  const partidas = new Map<string, PartidaNutricional[]>();
  await Promise.all([...produtosPorEscopo].map(async ([escopo, produtos]) => {
    const lotesPorProduto: Promise<Record<string, PartidaNutricional[]>>[] = [];
    const ids = [...produtos];
    for (let inicio = 0; inicio < ids.length; inicio += 50) {
      lotesPorProduto.push(listarPartidasPorProduto(ids.slice(inicio, inicio + 50), escopo));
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

type ProdutoDaReceita = Pick<CoberturaIngrediente, "produtoId" | "nome" | "consumoProdutoDia">;

function produtoDaReceita({ produtoId, nome, consumoProdutoDia }: CoberturaIngrediente): ProdutoDaReceita {
  return { produtoId, nome, consumoProdutoDia };
}

/** Alertas por saldo disponível, identificando os produtos da receita e os lotes afetados. */
export function ingredientesEmFalta(cobertura: Map<string, CoberturaLote>, lotes: ResumoNutricional[], dia = hoje()) {
  const porEstoque = new Map<string, { ingrediente: CoberturaIngrediente; produtos: Map<string, ProdutoDaReceita>; lotes: Map<string, string>; sitio?: string }>();
  for (const r of lotes) for (const i of cobertura.get(r.lote.id)?.ingredientes ?? []) {
    if (!(i.saldo == null && i.consumoEstoqueDia > 0) && (i.dias === null || i.dias >= DIAS_ATENCAO) && !venceEmBreve(i, dia)) continue;
    const atual = porEstoque.get(i.chaveEstoque) ?? {
      ingrediente: i, produtos: new Map(), lotes: new Map(), sitio: i.origemLeite ? r.lote.propriedade.nome : undefined,
    };
    atual.lotes.set(r.lote.id, r.lote.nome);
    atual.produtos.set(i.produtoId, produtoDaReceita(i));
    porEstoque.set(i.chaveEstoque, atual);
  }
  return [...porEstoque.values()]
    .map(({ ingrediente, produtos, lotes, sitio }) => ({ ...ingrediente, produtos: [...produtos.values()], lotes: [...lotes.values()], sitio }))
    .sort((a, b) => (a.dias ?? Infinity) - (b.dias ?? Infinity) || b.vencendo - a.vencendo);
}

/** Consumo e projeção mensal por saldo disponível, compartilhado no sítio para os leites elegíveis. */
export function consumoDasDietas(cobertura: Map<string, CoberturaLote>, dia = hoje()) {
  const [ano, mes] = dia.split("-").map(Number);
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const porEstoque = new Map<string, { ingrediente: CoberturaIngrediente; produtos: Map<string, ProdutoDaReceita> }>();
  for (const c of cobertura.values()) for (const i of c.ingredientes) {
    const grupo = porEstoque.get(i.chaveEstoque) ?? { ingrediente: i, produtos: new Map() };
    grupo.produtos.set(i.produtoId, produtoDaReceita(i));
    porEstoque.set(i.chaveEstoque, grupo);
  }
  const itens = [...porEstoque.values()].map(({ ingrediente: i, produtos }) => ({
    ...i, produtos: [...produtos.values()], mesPrevisto: i.consumoEstoqueDia * diasNoMes,
    custoDia: i.custoUnitario == null ? null : i.consumoEstoqueDia * i.custoUnitario,
    custoMes: i.custoUnitario == null ? null : i.consumoEstoqueDia * diasNoMes * i.custoUnitario,
  })).sort((a, b) => (b.custoMes ?? -1) - (a.custoMes ?? -1) || a.nome.localeCompare(b.nome, "pt-BR"));
  const comConsumo = itens.filter(i => i.consumoEstoqueDia > 0);
  const conhecidos = comConsumo.filter(i => i.custoMes != null);
  return {
    diasNoMes, itens,
    custoMes: conhecidos.length ? conhecidos.reduce((soma, i) => soma + i.custoMes!, 0) : null,
    parcial: conhecidos.length > 0 && conhecidos.length < comConsumo.length,
  };
}

export const nomeEstoqueDoIngrediente = (i: CoberturaIngrediente) => i.origemLeite === "DO_SITIO" ? "Leite elegível no sítio" : i.nome;
export const textoCobertura = (dias: number | null, saldoNaoApurado = false) => saldoNaoApurado ? "Disponibilidade não apurada" : dias === null ? "Sem consumo previsto" : dias === 0 ? "Sem saldo" : `${dias.toLocaleString("pt-BR")} ${dias === 1 ? "dia" : "dias"}`;
export const hrefProdutoEstoque = (produtoId: string) => `/estoque/produtos/${produtoId}`;
