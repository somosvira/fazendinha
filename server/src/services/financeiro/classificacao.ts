import { Prisma } from "@prisma/client";

type Classificada = {
  categoriaId?: string | null; categoriaNome?: string | null;
  // Centro da parte. Num item, null = herda o da operação; o nome vem do
  // snapshot do item ou do cadastro vigente da operação.
  centroCustoId?: string | null; centroCustoNome?: string | null;
};
export type OperacaoClassificada = Classificada & {
  valorTotal?: Prisma.Decimal | string | number;
  centroCusto?: { id: string; nome: string } | null;
  // `ordem` é a posição do item na operação (1, 2, 3…): decide quem leva o
  // centavo que sobra no rateio.
  itens: (Classificada & { id?: string; ordem: number; valorTotal: Prisma.Decimal | string | number })[];
};

/** Centro efetivo de uma parte: o do item, senão o da operação. */
export function centroEfetivo(operacao: Pick<OperacaoClassificada, "centroCustoId" | "centroCustoNome" | "centroCusto"> | null | undefined, item?: Classificada | null) {
  if (item?.centroCustoId) return { centroCustoId: item.centroCustoId, centroCustoNome: item.centroCustoNome ?? null };
  const id = operacao?.centroCustoId ?? operacao?.centroCusto?.id ?? null;
  return { centroCustoId: id, centroCustoNome: id ? operacao?.centroCusto?.nome ?? operacao?.centroCustoNome ?? null : null };
}

/** Rateio determinístico por maiores restos. Centavos fecham no valor original. */
export function ratearCategorias(operacao: OperacaoClassificada | null, valor: Prisma.Decimal | string | number) {
  const semCentro = { centroCustoId: null, centroCustoNome: null };
  const itens = operacao?.itens.length
    ? [...operacao.itens].sort((a, b) => a.ordem - b.ordem).map((i) => ({ ...i, ...centroEfetivo(operacao, i) }))
    : [{ ...operacao, ...(operacao ? centroEfetivo(operacao) : semCentro), ordem: 1, valorTotal: 1 }];
  // O Decimal do Prisma no Worker não expõe os atalhos round() e floor().
  const pesos = itens.map((i) => new Prisma.Decimal(i.valorTotal).mul(100).toDecimalPlaces(0));
  const soma = pesos.reduce((a, b) => a.plus(b), new Prisma.Decimal(0));
  const centavos = new Prisma.Decimal(valor).mul(100).toDecimalPlaces(0);
  if (soma.isZero()) return [{ categoriaId: null, categoriaNome: "Sem categoria", ...semCentro, valor: centavos.div(100) }];
  const partes = pesos.map((peso, indice) => {
    const exato = centavos.abs().mul(peso).div(soma);
    const inteiro = exato.toDecimalPlaces(0, Prisma.Decimal.ROUND_FLOOR);
    return { indice, inteiro, resto: exato.minus(inteiro) };
  });
  const faltam = centavos.abs().minus(partes.reduce((a, p) => a.plus(p.inteiro), new Prisma.Decimal(0))).toNumber();
  [...partes].sort((a, b) => b.resto.comparedTo(a.resto) || a.indice - b.indice).slice(0, faltam).forEach((p) => { p.inteiro = p.inteiro.plus(1); });
  return partes.map((p) => ({
    categoriaId: itens[p.indice].categoriaId ?? null, categoriaNome: itens[p.indice].categoriaNome ?? "Sem categoria",
    centroCustoId: itens[p.indice].centroCustoId ?? null, centroCustoNome: itens[p.indice].centroCustoNome ?? null,
    valor: p.inteiro.mul(centavos.isNegative() ? -1 : 1).div(100),
  }));
}

export const incluirClassificacao = {
  itens: true,
  centroCusto: { select: { id: true, nome: true } },
  compromissos: { include: { liquidacoes: { include: { transacao: { select: { status: true } } } } } },
  transacoes: { select: { id: true, seq: true, tipo: true, valorTotal: true, reversaoDeId: true, status: true } },
} as const;

// `seq` é a ordem de registro da transação (crescente e estável, inclusive para
// datas retroativas); uma reversão sempre tem seq maior que a original.
type Transacao = { id: string; seq: number; tipo: string; valorTotal: Prisma.Decimal | string | number; reversaoDeId: string | null; status?: string };
export type OperacaoComFluxo = OperacaoClassificada & { transacoes: Transacao[] };

/** Distribui cada pagamento sobre o saldo dos itens. O último fecha todos os
 * centavos e uma reversão desfaz exatamente o rateio do pagamento original. */
export function classificarFluxo(operacao: OperacaoComFluxo) {
  const total = operacao.valorTotal ?? operacao.itens.reduce((s, i) => s.plus(i.valorTotal), new Prisma.Decimal(0));
  const base = ratearCategorias(operacao, total);
  let saldo = base.map((p) => p.valor);
  const transacoes = new Map<string, ReturnType<typeof ratearCategorias>>();
  for (const t of [...operacao.transacoes].sort((a, b) => a.seq - b.seq)) {
    if (!["PAGAMENTO", "RECEBIMENTO", "APORTE", "RETIRADA", "REVERSAO"].includes(t.tipo)) continue;
    const original = t.reversaoDeId ? transacoes.get(t.reversaoDeId) : undefined;
    const partes = original ? original.map((p) => ({ ...p, valor: p.valor.negated() }))
      : ratearCategorias(operacao.itens.length ? { ...operacao, itens: base.map((p, i) => ({ ...p, ordem: i, valorTotal: saldo[i] })) } : operacao, t.valorTotal);
    transacoes.set(t.id, partes);
    saldo = saldo.map((s, i) => s.minus(partes[i]?.valor ?? 0));
  }
  return { transacoes, saldo: base.map((p, i) => ({ ...p, valor: saldo[i] })) };
}

export function ratearTransacao(operacao: OperacaoComFluxo | null, transacaoId: string, valor: Prisma.Decimal | string | number) {
  return operacao ? classificarFluxo(operacao).transacoes.get(transacaoId) ?? ratearCategorias(operacao, valor) : ratearCategorias(null, valor);
}


// Compromissos consomem o saldo dos itens na ordem de registro (`seq` crescente).
type CompromissoRateio = { id: string; seq: number; status: string; valorOriginal: Prisma.Decimal; liquidacoes: { transacaoId: string; valor: Prisma.Decimal; revogadoEm?: Date | null; transacao?: { status: string } }[] };
export function ratearCompromissos(operacao: OperacaoComFluxo & { compromissos: CompromissoRateio[] }) {
  const fluxo = classificarFluxo(operacao);
  let saldo = fluxo.saldo;
  const resultado = new Map<string, ReturnType<typeof ratearCategorias>>();
  for (const c of [...operacao.compromissos].sort((a, b) => a.seq - b.seq)) {
    if (!["PENDENTE", "PARCIAL"].includes(c.status)) continue;
    const pago = c.liquidacoes.filter(l => !l.revogadoEm && (l.transacao
      ? l.transacao.status === "CONFIRMADA"
      : operacao.transacoes.some(t => t.id === l.transacaoId && t.status === "CONFIRMADA"))).reduce((s, l) => s.plus(l.valor), new Prisma.Decimal(0));
    const partes = ratearCategorias(operacao.itens.length ? { ...operacao, itens: saldo.map((p, i) => ({ ...p, ordem: i, valorTotal: p.valor })) } : operacao, c.valorOriginal.minus(pago));
    resultado.set(c.id, partes);
    saldo = saldo.map((p, i) => ({ ...p, valor: p.valor.minus(partes[i]?.valor ?? 0) }));
  }
  return resultado;
}
type DebitoClassificado = {
  pagamento: { operacao: {
    id: string; status: string; descricao: string | null; categoriaId: string | null; categoriaNome: string | null;
  } };
  liquidacoes: { valor: Prisma.Decimal; compromisso: { parceiroId: string | null }; itemFolha: { nome: string; parceiroId?: string | null } | null }[];
};

type TransacaoComDebitosFolha = {
  id: string;
  tipo: string;
  operacao: OperacaoComFluxo | null;
  debitosFolha?: DebitoClassificado[];
  reversaoDe?: { debitosFolha?: DebitoClassificado[] } | null;
  semMovimentoConta?: boolean;
  movimentos?: { id: string; valor: Prisma.Decimal }[];
};

export function classificarLancamentoRealizado(
  { id, transacao, valor }: { id?: string; transacao: TransacaoComDebitosFolha; valor: Prisma.Decimal },
  valorAssinado: Prisma.Decimal = valor,
) {
  const base = ratearTransacao(transacao.operacao, transacao.id, valorAssinado).map(p => ({ ...p, folha: null }));
  const debitos = transacao.reversaoDe?.debitosFolha ?? transacao.debitosFolha ?? [];
  if (!debitos.length) return base;
  const sinal = transacao.tipo === "REVERSAO" ? -1 : 1;
  const parcelas = debitos.flatMap(({ pagamento: { operacao }, liquidacoes }) => liquidacoes.map(l => ({
    categoriaId: operacao.categoriaId, categoriaNome: operacao.categoriaNome ?? "Salários",
    centroCustoId: null, centroCustoNome: null, valor: l.valor.mul(sinal),
    folha: { operacao, parceiroId: l.itemFolha?.parceiroId ?? l.compromisso.parceiroId, nome: l.itemFolha?.nome ?? null },
  })));
  const movimentos = !transacao.semMovimentoConta ? transacao.movimentos ?? [] : [];
  const indice = movimentos.findIndex(m => m.id === id);
  const total = indice !== -1 ? movimentos.reduce((s, m) => s.plus(m.valor), new Prisma.Decimal(0)) : valor;
  const saldo = total.minus(parcelas.reduce((s, p) => s.plus(p.valor.abs()), new Prisma.Decimal(0)));
  const restante = saldo.gt(0)
    ? ratearCategorias({ itens: base.map((p, ordem) => ({ ...p, ordem, valorTotal: p.valor.abs() })) }, saldo.mul(sinal))
    : [];
  const partes = [...parcelas, ...restante.map(p => ({ ...p, folha: null }))];
  // As alocações pertencem ao débito inteiro. Cada movimento recebe apenas
  // a parcela contida na sua faixa de valores, na ordem de registro da transação.
  const inicioMovimento = movimentos.slice(0, Math.max(0, indice)).reduce((s, m) => s.plus(m.valor), new Prisma.Decimal(0));
  const fimMovimento = inicioMovimento.plus(valor);
  let inicioParte = new Prisma.Decimal(0);
  return partes.flatMap(parte => {
    const fimParte = inicioParte.plus(parte.valor.abs());
    const primeiroFim = fimParte.lt(fimMovimento) ? fimParte : fimMovimento;
    const ultimoInicio = inicioParte.gt(inicioMovimento) ? inicioParte : inicioMovimento;
    const recorte = primeiroFim.minus(ultimoInicio);
    inicioParte = fimParte;
    return recorte.gt(0) ? [{ ...parte, valor: recorte.mul(sinal) }] : [];
  });
}
