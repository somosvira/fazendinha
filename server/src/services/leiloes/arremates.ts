// Registrar arremate de leilão: grava, numa transação da Pecuária, a compra de animais com a NOSSA parte
// (Financeiro), o animal (Rebanho) ou o animal de fora (GenitorExterno), o arremate com a nota cheia e,
// quando há sócios, o condomínio com a primeira composição. Ver docs/pecuaria/planos/condominio-leilao.md.
import type { Prisma } from "@prisma/client";
import { confirmarRascunhoOperacao } from "../financeiro/operacoes.js";
import { parceiroComercial } from "../financeiro/papeis.js";
import { dinheiro } from "../financeiro/regras.js";
import { datasParcelas } from "../financeiro/parcelas.calc.js";
import { criarGenitorTx } from "../pecuaria/rebanho/genitores.js";
import { auditar } from "../pecuaria/rebanho/regras.js";
import { transacaoPecuaria } from "../pecuaria/transacao.js";
import { vincularPropostaTx } from "./caixa.js";
import { percentualEmUnidades, ratearParcelasAcumulado, unidadesEmPercentual, type CotaRateio } from "./rateio.calc.js";
import { LeiloesError, PREFIXO_REGISTRO, type CotaInput, type RegistrarArremateInput } from "./schemas.js";

type OperacaoInput = Parameters<typeof confirmarRascunhoOperacao>[1];
export type ArremateEntrada = RegistrarArremateInput & { propriedadeId: number };

export type PlanoArremate = {
  lanceCentavos: number;
  comissaoCentavos: number;
  notaCheiaCentavos: number;
  /** Nossas parcelas, na ordem de vencimento (comissão primeiro); parcelas de valor zero ficam de fora. */
  parcelas: { centavos: number; dataVencimento: string }[];
  itemAnimalCentavos: number;
  itemComissaoCentavos: number;
  /** Parte de cada cota na nota inteira, na ordem das cotas (só nós: uma posição). */
  partesPorCota: number[];
};

const centavos = (reais: number) => Math.round(reais * 100);
const reais = (c: number) => c / 100;
export const decimalDeCentavos = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;

/** Percentual para leitura humana: até 4 casas, vírgula decimal (o banco guarda 10 casas). */
export const formatarPercentual = (percentual: string) =>
  `${(Number(percentualEmUnidades(percentual)) / 1e10).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;

export function cotasRateio(cotas: CotaInput[] | null): CotaRateio[] {
  return cotas ? cotas.map((c) => ({ percentual: c.percentual, propria: "propria" in c })) : [{ percentual: "100", propria: true }];
}

/** Datas das parcelas do lance: plano em grupos (na ordem) ou parcelas iguais e periódicas. */
export function vencimentosDoLance(input: Pick<RegistrarArremateInput, "lance" | "pagamento">): string[] {
  const { grupos, primeiroVencimento, frequencia } = input.pagamento;
  if (grupos) return grupos.flatMap((g) => (g.mensal ? datasParcelas(g.vencimento, g.quantidade, "MENSAL") : Array<string>(g.quantidade).fill(g.vencimento)));
  if (!primeiroVencimento) throw new LeiloesError("VALIDACAO", "Informe a 1ª parcela ou o plano em grupos", "pagamento.primeiroVencimento");
  return datasParcelas(primeiroVencimento, input.lance.parcelas, frequencia);
}

export function planejarArremate(input: RegistrarArremateInput): PlanoArremate {
  const lanceCentavos = centavos(input.lance.valorParcela);
  const totalLance = lanceCentavos * input.lance.parcelas;
  // Arredonde em centavos só depois da multiplicação decimal (ex.: R$ 50 × 1,13%).
  const comissaoCentavos = dinheiro(totalLance).mul(input.lance.comissaoPct).div(100).toDecimalPlaces(0).toNumber();
  const cotas = cotasRateio(input.cotas);
  const iNos = cotas.findIndex((c) => c.propria);
  const valoresNota = [...(comissaoCentavos > 0 ? [comissaoCentavos] : []), ...Array<number>(input.lance.parcelas).fill(lanceCentavos)];
  const matriz = ratearParcelasAcumulado(valoresNota, cotas);
  const datasLance = vencimentosDoLance(input);
  const datas = [...(comissaoCentavos > 0 ? [input.pagamento.comissaoVencimento ?? input.leilao.data] : []), ...datasLance];
  const nossas = matriz.map((linha) => linha[iNos]);
  const itemComissaoCentavos = comissaoCentavos > 0 ? nossas[0] : 0;
  const itemAnimalCentavos = nossas.reduce((s, v) => s + v, 0) - itemComissaoCentavos;
  return {
    lanceCentavos,
    comissaoCentavos,
    notaCheiaCentavos: totalLance + comissaoCentavos,
    parcelas: nossas.flatMap((c, i) => (c > 0 ? [{ centavos: c, dataVencimento: datas[i] }] : [])),
    itemAnimalCentavos,
    itemComissaoCentavos,
    partesPorCota: cotas.map((_, i) => matriz.reduce((s, linha) => s + linha[i], 0)),
  };
}

async function exigirParceirosAtivos(tx: Prisma.TransactionClient, input: ArremateEntrada) {
  const socios = (input.cotas ?? []).flatMap((c) => ("parceiroId" in c ? [c.parceiroId] : []));
  const custodiante = input.animal.destino === "FORA" ? input.animal.custodianteId : null;
  const vendedor = input.leilao.vendedorId;
  const ids = [...new Set([...socios, ...(custodiante ? [custodiante] : []), ...(vendedor ? [vendedor] : [])])];
  if (!ids.length) return;
  const ativos = new Set((await tx.parceiro.findMany({ where: { id: { in: ids }, ativo: true, ...parceiroComercial }, select: { id: true } })).map((p) => p.id));
  if (vendedor && !ativos.has(vendedor)) throw new LeiloesError("VALIDACAO", "Selecione um vendedor cadastrado e ativo", "leilao.vendedorId");
  if (socios.some((id) => !ativos.has(id))) throw new LeiloesError("VALIDACAO", "Selecione sócios cadastrados e ativos", "cotas");
  if (custodiante && !ativos.has(custodiante)) throw new LeiloesError("VALIDACAO", "Selecione com quem o animal vai ficar", "animal.custodianteId");
}

async function genitorDoAnimalDeFora(tx: Prisma.TransactionClient, animal: Extract<ArremateEntrada["animal"], { destino: "FORA" }>, usuarioId: number | null) {
  const existente = await tx.genitorExterno.findFirst({
    where: { sexo: animal.sexo, nome: { equals: animal.nome, mode: "insensitive" }, ativo: true },
    select: { id: true, codigo: true },
  });
  if (existente) {
    // O Rebanho não admite dois genitores com mesmo sexo e nome. A compra
    // também não deve sobrescrever a identidade de quem já tem histórico.
    const normalizar = (codigo: string) => codigo.replace(/\s+/g, "").toUpperCase();
    if (animal.registro && !existente.codigo?.trim())
      throw new LeiloesError("CONFLITO", "Já existe um genitor com esse nome e sem registro. Confira o código no cadastro de genitores antes de continuar.", "animal.registro");
    if (animal.registro && existente.codigo && normalizar(animal.registro) !== normalizar(existente.codigo))
      throw new LeiloesError("CONFLITO", "Já existe um genitor com esse nome e outro registro. Confira o nome e o registro do animal.", "animal.registro");
    return existente;
  }
  return criarGenitorTx(tx, { sexo: animal.sexo, nome: animal.nome, codigo: animal.registro ?? null, composicao: [] }, usuarioId);
}

function observacaoDoAnimal(animal: Extract<ArremateEntrada["animal"], { destino: "SITIO" }>) {
  const observacao = animal.dados.observacao;
  if (!animal.registro) return observacao ?? null;
  const linha = PREFIXO_REGISTRO + animal.registro.replace(/[\r\n]+/g, " ");
  const linhas = observacao?.split(/\r?\n/).filter((l) => l !== linha) ?? [];
  const completa = [linha, ...linhas].join("\n").trim();
  if (completa.length > 500)
    throw new LeiloesError("VALIDACAO", "Encurte a observação. Com o registro do arremate, ela deve ter até 500 caracteres.", "animal.dados.observacao");
  return completa;
}

function montarOperacao(input: ArremateEntrada, plano: PlanoArremate, usuarioId: number | null): OperacaoInput {
  const nossaPct = input.cotas ? cotasRateio(input.cotas).find((c) => c.propria)!.percentual : null;
  const sufixo = nossaPct ? ` (nossa parte de ${formatarPercentual(nossaPct)})` : "";
  const comum = { quantidade: 1, unidade: "cab", estocavel: false, categoriaId: input.categoriaId ?? null };
  const itemAnimal = input.animal.destino === "SITIO"
    ? {
      ...comum,
      descricao: `Animal ${input.animal.dados.brinco}${sufixo}`,
      animal: {
        ...input.animal.dados,
        papelReprodutivo: input.animal.dados.papelReprodutivo ?? (input.animal.dados.sexo === "F" ? "DOADORA" as const : undefined),
        observacao: observacaoDoAnimal(input.animal),
      },
    }
    : { ...comum, descricao: `Cota de ${input.animal.nome}${sufixo}` };
  const itens = [
    { ...itemAnimal, valorUnitario: reais(plano.itemAnimalCentavos), valorTotal: reais(plano.itemAnimalCentavos) },
    ...(plano.itemComissaoCentavos > 0 ? [{ ...comum, descricao: `Comissão do leiloeiro (${input.lance.comissaoPct}%)${sufixo}`, valorUnitario: reais(plano.itemComissaoCentavos), valorTotal: reais(plano.itemComissaoCentavos) }] : []),
  ];
  return {
    tipo: "COMPRA_ANIMAIS",
    data: new Date(`${input.leilao.data}T00:00:00Z`),
    descricao: `${input.leilao.nome} · lote ${input.leilao.lote}`.slice(0, 240),
    parceiroId: input.leilao.leiloeiraId,
    centroCustoId: input.centroCustoId,
    propriedadeId: input.propriedadeId,
    usuarioId,
    chave: input.chave,
    itens,
    financeiro: { condicao: "A_PRAZO", parcelas: plano.parcelas.map((p) => ({ valor: reais(p.centavos), dataVencimento: new Date(`${p.dataVencimento}T00:00:00Z`) })) },
  } as OperacaoInput;
}

export async function registrarArremateTx(tx: Prisma.TransactionClient, input: ArremateEntrada, usuarioId: number | null) {
  const r = await gravarArremateTx(tx, input, usuarioId);
  if (input.propostaId) {
    await vincularPropostaTx(tx, { propostaId: input.propostaId, propriedadeId: input.propriedadeId, arremateId: r.arremateId, operacaoId: r.operacaoId, usuarioId });
  }
  return r;
}

async function gravarArremateTx(tx: Prisma.TransactionClient, input: ArremateEntrada, usuarioId: number | null) {
  await exigirParceirosAtivos(tx, input);
  const plano = planejarArremate(input);
  const genitor = input.animal.destino === "FORA" ? await genitorDoAnimalDeFora(tx, input.animal, usuarioId) : null;
  const operacao = await confirmarRascunhoOperacao(tx, montarOperacao(input, plano, usuarioId));
  if (input.chave) {
    const repetido = await tx.arremateLeilao.findUnique({ where: { operacaoId: operacao.id }, include: { condominios: { select: { id: true } } } });
    if (repetido) return { arremateId: repetido.id, operacaoId: operacao.id, condominioId: repetido.condominios[0]?.id ?? null };
  }
  const animalId = input.animal.destino === "SITIO" ? operacao.itens.find((item) => item.ordem === 1)?.animalId ?? null : null;
  if (input.animal.destino === "SITIO" && !animalId) throw new LeiloesError("CONFLITO", "O animal do arremate não foi cadastrado no rebanho");

  const dataLeilao = new Date(`${input.leilao.data}T00:00:00Z`);
  const arremate = await tx.arremateLeilao.create({ data: {
    propriedadeId: input.propriedadeId, operacaoId: operacao.id, leilao: input.leilao.nome, data: dataLeilao, lote: input.leilao.lote,
    leiloeiraId: input.leilao.leiloeiraId, vendedorId: input.leilao.vendedorId ?? null, numeroNota: input.leilao.numeroNota ?? null,
    lanceParcela: decimalDeCentavos(plano.lanceCentavos), parcelas: input.lance.parcelas, comissaoPct: input.lance.comissaoPct.toFixed(2),
    notaCheia: decimalDeCentavos(plano.notaCheiaCentavos), criadoPorId: usuarioId,
  } });
  if (!input.cotas) return { arremateId: arremate.id, operacaoId: operacao.id, condominioId: null };

  const condominio = await tx.condominioAnimal.create({ data: {
    propriedadeId: input.propriedadeId, animalId, genitorExternoId: genitor?.id ?? null,
    custodianteId: input.animal.destino === "FORA" ? input.animal.custodianteId : null, arremateId: arremate.id, criadoPorId: usuarioId,
  } });
  const composicao = await tx.composicaoCondominio.create({ data: {
    condominioId: condominio.id, vigenteDesde: dataLeilao, origem: "COMPRA_LEILAO", operacaoId: operacao.id, criadoPorId: usuarioId,
  } });
  const cotas = input.cotas.map((c, i) => ({
    composicaoId: composicao.id, propria: "propria" in c, parceiroId: "parceiroId" in c ? c.parceiroId : null,
    percentual: unidadesEmPercentual(percentualEmUnidades(c.percentual)), ordem: i + 1,
  }));
  await tx.cotaCondominio.createMany({ data: cotas });
  await tx.itemOperacao.updateMany({ where: { operacaoId: operacao.id, ordem: 1 }, data: { condominioId: condominio.id } });
  await auditar(tx, {
    entidade: "CondominioAnimal", entidadeId: condominio.id, acao: "CRIADO", animalId, usuarioId, propriedadeId: input.propriedadeId,
    depois: { arremateId: arremate.id, operacaoId: operacao.id, genitorExternoId: genitor?.id ?? null, cotas, partes: plano.partesPorCota },
  });
  return { arremateId: arremate.id, operacaoId: operacao.id, condominioId: condominio.id };
}

export function registrarArremate(input: ArremateEntrada, usuarioId: number | null) {
  return transacaoPecuaria((tx) => registrarArremateTx(tx, input, usuarioId), { timeout: 20_000 });
}
