import { Prisma, type UnidadeMedida } from "@prisma/client";
import { diasEntre } from "../pecuaria/rebanho/peso.calc.js";
import type { consultarEstoqueLeiteNutricaoTx } from "../pecuaria/leite/estoque-nutricao.js";
import type { Posicao } from "./saldos.js";
import { chaveSaldo, quantidade, type PartidaAvisos } from "./saldos.calc.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

export type Ingrediente = {
  propriedadeId: number; lote: string; produtoId: string; nome: string; unidade: UnidadeMedida;
  consumo: Prisma.Decimal;
};
type Leite = Pick<Awaited<ReturnType<typeof consultarEstoqueLeiteNutricaoTx>>,
  "produtoIds" | "produtosPorSitio" | "saldosPorSitio">;
type Demanda = {
  propriedadeId: number | null; nome: string; unidade: UnidadeMedida; produtoSaldo?: string;
  consumo: Prisma.Decimal; lotes: Set<string>; saldo: number | null; partidas: PartidaAvisos[];
};

const zero = new Prisma.Decimal(0);

// Mesmo critério de coberturaEstoque.ts na Nutrição. Consumir primeiro a
// partida com menor validade, incluindo o próprio dia de vencimento.
function perdaAntesDoUso(partidas: PartidaAvisos[], consumo: Prisma.Decimal, hoje: string) {
  let usado = zero;
  let perda = zero;
  const datadas = partidas.filter(p => p.validade && p.saldo > 0)
    .sort((a, b) => a.validade!.getTime() - b.validade!.getTime());
  for (const lote of datadas) {
    const capacidade = Prisma.Decimal.max(0, consumo.mul(diasEntre(hoje, lote.validade!) + 1).minus(usado));
    const uso = Prisma.Decimal.min(lote.saldo, capacidade);
    usado = usado.plus(uso);
    perda = perda.plus(new Prisma.Decimal(lote.saldo).minus(uso));
  }
  return perda;
}

export function avisosCobertura(
  ctx: Pick<ContextoAvisos, "hoje" | "propriedadeId">, posicao: Posicao,
  ingredientes: Ingrediente[], provisoes: Map<string, Prisma.Decimal>, leite?: Leite,
): Aviso[] {
  const produtosLeite = new Set(leite?.produtoIds);
  const origens = new Map(leite?.produtosPorSitio.map(o => [o.propriedadeId, new Set(o.produtoIds)]));
  const saldosLeite = new Map(leite?.saldosPorSitio.map(s => [s.propriedadeId, s]));
  const demandas = new Map<string, Demanda>();
  for (const i of ingredientes) {
    if (!i.consumo.gt(0)) continue;
    // Em estoque único o consumo da fazenda inteira disputa o mesmo saldo.
    // Leite próprio mantém origens elegíveis e disponibilidade por sítio.
    const proprio = produtosLeite.has(i.produtoId);
    const local = proprio && origens.get(i.propriedadeId)?.has(i.produtoId);
    const sitio = posicao.modo === "UNICO" && !proprio ? null : i.propriedadeId;
    const visivel = ctx.propriedadeId == null || i.propriedadeId === ctx.propriedadeId;
    if (!visivel && sitio != null) continue;
    const chave = chaveSaldo(sitio, local ? "leite-elegivel" : i.produtoId);
    const fisico = posicao.saldos.get(chave);
    const leiteLocal = local && saldosLeite.get(i.propriedadeId);
    const demanda = demandas.get(chave) ?? {
      propriedadeId: sitio, nome: local ? "Leite elegível no sítio" : i.nome, unidade: i.unidade,
      produtoSaldo: proprio ? undefined : chave, consumo: zero, lotes: new Set<string>(),
      // Ausência de movimento de um produto ativo equivale a saldo inicial zero.
      // Quando o serviço de leite devolve null não há saldo confiável a projetar.
      saldo: leiteLocal ? leiteLocal.saldo : proprio ? 0 : (fisico?.fisico ?? 0),
      partidas: proprio ? [] : (fisico?.partidas ?? []),
    };
    demanda.consumo = demanda.consumo.plus(i.consumo);
    if (visivel) demanda.lotes.add(i.lote);
    demandas.set(chave, demanda);
  }

  const avisos: Aviso[] = [];
  for (const [chave, d] of demandas) {
    if (!d.lotes.size || d.saldo == null) continue;
    const provisao = d.produtoSaldo ? provisoes.get(chave) ?? zero : zero;
    const saldo = Prisma.Decimal.max(0, new Prisma.Decimal(d.saldo).minus(provisao));
    const perda = perdaAntesDoUso(d.partidas, d.consumo, ctx.hoje);
    const utilizavel = Prisma.Decimal.max(0, saldo.minus(perda));
    const dias = utilizavel.div(d.consumo).floor().toNumber();
    if (dias >= 7) continue;
    const q = (n: Prisma.Decimal) => quantidade(n.toNumber(), d.unidade);
    const cobertura = dias === 0 && utilizavel.gt(0) ? "menos de 1 dia" : `${dias} ${dias === 1 ? "dia" : "dias"}`;
    const detalhes: Aviso["detalhes"] = [
      ["Saldo projetado", q(saldo)], ["Consumo previsto", `${q(d.consumo)} por dia`],
      ["Cobertura estimada", cobertura], ["Lotes", [...d.lotes].sort().join(", ")],
    ];
    if (provisao.gt(0)) detalhes.push(["Consumo provisório já descontado", q(provisao)]);
    if (perda.gt(0)) detalhes.push(["Perda estimada por validade", q(Prisma.Decimal.min(perda, saldo))]);
    if (d.propriedadeId == null) detalhes.push(["Base do cálculo", "Consumo dos lotes que usam o estoque único da fazenda."]);
    avisos.push({
      chave: `cobertura:${chave}`, produtoSaldo: d.produtoSaldo, eixo: "pecuaria", subeixo: "Nutrição",
      propriedadeId: d.propriedadeId, titulo: d.nome, resumo: `${q(utilizavel)} · cobertura de ${cobertura}`,
      situacao: utilizavel.isZero() ? "Sem cobertura" : "Cobertura baixa",
      data: null, detalhes, origem: "Pecuária → Nutrição → Alertas", atencao: dias === 0 ? "critica" : "preventiva",
    });
  }
  return avisos;
}
