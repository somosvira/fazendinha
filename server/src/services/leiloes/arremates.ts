// Registrar arremate de leilão: grava, numa transação da Pecuária, a compra de animais com a NOSSA parte
// (Financeiro), o animal (Rebanho) ou o animal de fora (GenitorExterno), o arremate com a nota cheia e,
// quando há sócios, o condomínio com a primeira composição. Ver docs/pecuaria/planos/condominio-leilao.md.
import type { Prisma } from "@prisma/client";
import { confirmarRascunhoOperacao } from "../financeiro/operacoes.js";
import { datasParcelas } from "../financeiro/parcelas.calc.js";
import { criarGenitorTx } from "../pecuaria/rebanho/genitores.js";
import { auditar } from "../pecuaria/rebanho/regras.js";
import { transacaoPecuaria } from "../pecuaria/transacao.js";
import { vincularPropostaTx } from "./caixa.js";
import { resolverGenitorTx, type GenitorResolvido } from "./genitor-ref.js";
import { percentualEmUnidades, ratearParcelasAcumulado, unidadesEmPercentual, type CotaRateio } from "./rateio.calc.js";
import { LeiloesError, type AtivoArremateInput, type CotaInput, type RegistrarArremateInput } from "./schemas.js";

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
  const comissaoCentavos = Math.round((totalLance * input.lance.comissaoPct) / 100);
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
  const custodiante = input.animal?.destino === "FORA" ? input.animal.custodianteId
    : input.ativo?.tipo === "PRENHEZ" && input.ativo.receptora.onde === "FORA" ? input.ativo.receptora.custodianteId : null;
  const ids = [...new Set([...socios, ...(custodiante ? [custodiante] : [])])];
  if (!ids.length) return;
  const ativos = new Set((await tx.parceiro.findMany({ where: { id: { in: ids }, ativo: true }, select: { id: true } })).map((p) => p.id));
  if (socios.some((id) => !ativos.has(id))) throw new LeiloesError("VALIDACAO", "Selecione sócios cadastrados e ativos", "cotas");
  if (custodiante && !ativos.has(custodiante)) throw new LeiloesError("VALIDACAO", input.ativo ? "Selecione com quem a receptora está" : "Selecione com quem o animal vai ficar", input.ativo ? "ativo.receptora.custodianteId" : "animal.custodianteId");
}

async function genitorDoAnimalDeFora(tx: Prisma.TransactionClient, animal: Extract<ArremateEntrada["animal"], { destino: "FORA" }>, usuarioId: number | null) {
  const existente = await tx.genitorExterno.findFirst({ where: { sexo: animal.sexo, nome: { equals: animal.nome, mode: "insensitive" }, ativo: true }, select: { id: true } });
  if (existente) return existente;
  return criarGenitorTx(tx, { sexo: animal.sexo, nome: animal.nome, codigo: animal.registro ?? null, composicao: [] }, usuarioId);
}

type GenitoresAtivo = { doadora: GenitorResolvido; touro: GenitorResolvido | null };
const cruzamento = (g: GenitoresAtivo) => `${g.doadora.nome} × ${g.touro?.nome ?? "livre acasalamento"}`;
export const descricaoPrenhez = (g: GenitoresAtivo) => `Prenhez ${cruzamento(g)}`;
/** Nome do ativo (cartão, condomínio) e do item da compra. */
export function descricoesAtivo(ativo: AtivoArremateInput, g: GenitoresAtivo) {
  if (ativo.tipo === "ASPIRACAO") return { ativo: `Aspiração ${cruzamento(g)}`, item: `Aspiração ${cruzamento(g)}` };
  if (ativo.tipo === "EMBRIOES") return { ativo: `Embriões ${cruzamento(g)}`, item: `${ativo.quantidade} ${ativo.quantidade === 1 ? "embrião" : "embriões"} ${cruzamento(g)}` };
  return { ativo: descricaoPrenhez(g), item: descricaoPrenhez(g) };
}

/** Item principal da compra: o animal (rebanho ou cota de fora) ou o ativo de genética. */
function itemPrincipal(input: ArremateEntrada, sufixo: string, genitores: GenitoresAtivo | null) {
  if (input.ativo) {
    const descricao = descricoesAtivo(input.ativo, genitores!).item;
    if (input.ativo.tipo === "PRENHEZ" && input.ativo.receptora.onde === "SITIO") {
      const rec = input.ativo.receptora;
      return { descricao: `${descricao} na receptora ${rec.dados.brinco}${sufixo}`, animal: { ...rec.dados, papelReprodutivo: "RECEPTORA" as const } };
    }
    return { descricao: `${descricao}${sufixo}` };
  }
  const animal = input.animal!;
  if (animal.destino === "SITIO") return {
    descricao: `Animal ${animal.dados.brinco}${sufixo}`,
    animal: {
      ...animal.dados,
      papelReprodutivo: animal.dados.papelReprodutivo ?? (animal.dados.sexo === "F" ? "DOADORA" as const : undefined),
      observacao: animal.dados.observacao ?? (animal.registro ? `Registro informado no arremate: ${animal.registro}` : null),
    },
  };
  return { descricao: `Cota de ${animal.nome}${sufixo}` };
}

function montarOperacao(input: ArremateEntrada, plano: PlanoArremate, usuarioId: number | null, genitores: GenitoresAtivo | null = null): OperacaoInput {
  const nossaPct = input.cotas ? cotasRateio(input.cotas).find((c) => c.propria)!.percentual : null;
  const sufixo = nossaPct ? ` (nossa parte de ${formatarPercentual(nossaPct)})` : "";
  const comum = { quantidade: 1, unidade: "cab", estocavel: false, categoriaId: input.categoriaId ?? null };
  const itemAnimal = { ...comum, ...itemPrincipal(input, sufixo, genitores) };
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

async function gravarArremateTx(tx: Prisma.TransactionClient, input: ArremateEntrada, usuarioId: number | null): Promise<{ arremateId: string; operacaoId: string; condominioId: string | null; ativoId?: string }> {
  await exigirParceirosAtivos(tx, input);
  const plano = planejarArremate(input);
  const genitores = input.ativo ? {
    doadora: await resolverGenitorTx(tx, input.ativo.doadora, "F", usuarioId, "ativo.doadora", input.propriedadeId),
    touro: input.ativo.touro ? await resolverGenitorTx(tx, input.ativo.touro, "M", usuarioId, "ativo.touro", input.propriedadeId) : null,
  } : null;
  const genitor = input.animal?.destino === "FORA" ? await genitorDoAnimalDeFora(tx, input.animal, usuarioId) : null;
  const operacao = await confirmarRascunhoOperacao(tx, montarOperacao(input, plano, usuarioId, genitores));
  if (input.chave) {
    const repetido = await tx.arremateLeilao.findUnique({ where: { operacaoId: operacao.id }, include: { condominios: { select: { id: true } }, ativos: { select: { id: true } } } });
    if (repetido) return { arremateId: repetido.id, operacaoId: operacao.id, condominioId: repetido.condominios[0]?.id ?? null, ...(repetido.ativos?.[0] ? { ativoId: repetido.ativos[0].id } : {}) };
  }
  const noSitio = input.animal?.destino === "SITIO" || (input.ativo?.tipo === "PRENHEZ" && input.ativo.receptora.onde === "SITIO");
  const itemAnimalId = noSitio ? operacao.itens.find((item) => item.ordem === 1)?.animalId ?? null : null;
  if (noSitio && !itemAnimalId) throw new LeiloesError("CONFLITO", input.ativo ? "A receptora não foi cadastrada no rebanho" : "O animal do arremate não foi cadastrado no rebanho");
  if (input.ativo) return gravarAtivoTx(tx, input, input.ativo, genitores!, plano, operacao.id, itemAnimalId, usuarioId);
  const animalId = itemAnimalId;

  const dataLeilao = new Date(`${input.leilao.data}T00:00:00Z`);
  const arremate = await criarArremateTx(tx, input, plano, operacao.id, "ANIMAL", usuarioId);
  if (!input.cotas) return { arremateId: arremate.id, operacaoId: operacao.id, condominioId: null };

  const condominio = await tx.condominioAnimal.create({ data: {
    propriedadeId: input.propriedadeId, animalId, genitorExternoId: genitor?.id ?? null,
    custodianteId: input.animal?.destino === "FORA" ? input.animal.custodianteId : null, arremateId: arremate.id, criadoPorId: usuarioId,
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

async function criarArremateTx(tx: Prisma.TransactionClient, input: ArremateEntrada, plano: PlanoArremate, operacaoId: string, objeto: "ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES", usuarioId: number | null) {
  return tx.arremateLeilao.create({ data: {
    propriedadeId: input.propriedadeId, operacaoId, leilao: input.leilao.nome, data: new Date(`${input.leilao.data}T00:00:00Z`), lote: input.leilao.lote,
    leiloeiraId: input.leilao.leiloeiraId, vendedorId: input.leilao.vendedorId ?? null, numeroNota: input.leilao.numeroNota ?? null,
    lanceParcela: decimalDeCentavos(plano.lanceCentavos), parcelas: input.lance.parcelas, comissaoPct: input.lance.comissaoPct.toFixed(2),
    notaCheia: decimalDeCentavos(plano.notaCheiaCentavos), objeto, criadoPorId: usuarioId,
  } });
}

/** Ativo arrematado (prenhez, aspiração, embriões): pendente, com a gestação na receptora quando a prenhez vem para o sítio, e condomínio do ativo. */
async function gravarAtivoTx(
  tx: Prisma.TransactionClient, input: ArremateEntrada, ativo: AtivoArremateInput, genitores: GenitoresAtivo,
  plano: PlanoArremate, operacaoId: string, receptoraId: string | null, usuarioId: number | null,
) {
  const dataLeilao = new Date(`${input.leilao.data}T00:00:00Z`);
  const arremate = await criarArremateTx(tx, input, plano, operacaoId, ativo.tipo, usuarioId);
  const dia = (iso: string | null | undefined) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
  const prenhez = ativo.tipo === "PRENHEZ" ? ativo : null;
  const gestacao = prenhez && receptoraId ? await tx.gestacaoAnimal.create({ data: {
    animalId: receptoraId, propriedadeId: input.propriedadeId, confirmadaEm: dataLeilao, previsaoParto: dia(prenhez.previsaoParto),
    sexoFetal: prenhez.sexoPrevisto ?? null, origem: "COMPRA_PRENHEZ", criadoPorId: usuarioId,
  } }) : null;
  const quantidade = ativo.tipo === "EMBRIOES" ? ativo.quantidade : 1;
  const criado = await tx.ativoGenetico.create({ data: {
    propriedadeId: input.propriedadeId, tipo: ativo.tipo, descricao: descricoesAtivo(ativo, genitores).ativo,
    doadoraId: genitores.doadora.animalId, doadoraExternaId: genitores.doadora.genitorExternoId,
    touroId: genitores.touro?.animalId ?? null, touroExternoId: genitores.touro?.genitorExternoId ?? null,
    quantidade, disponivel: quantidade,
    estadoEmbrioes: ativo.tipo === "EMBRIOES" ? ativo.estado : null,
    local: ativo.tipo === "PRENHEZ" ? null : ativo.local ?? null,
    dataPrevista: prenhez ? dia(prenhez.previsaoParto) : ativo.tipo === "ASPIRACAO" ? dia(ativo.dataPrevista) : null,
    sexoPrevisto: prenhez?.sexoPrevisto ?? null,
    custodianteId: prenhez?.receptora.onde === "FORA" ? prenhez.receptora.custodianteId : null,
    receptoraId, gestacaoId: gestacao?.id ?? null, arremateId: arremate.id, criadoPorId: usuarioId,
  } });
  await tx.itemOperacao.updateMany({ where: { operacaoId, ordem: 1 }, data: { ativoGeneticoId: criado.id } });
  await auditar(tx, {
    entidade: "AtivoGenetico", entidadeId: criado.id, acao: "CRIADO", animalId: receptoraId, usuarioId, propriedadeId: input.propriedadeId,
    depois: { tipo: ativo.tipo, arremateId: arremate.id, operacaoId, gestacaoId: gestacao?.id ?? null },
  });
  if (!input.cotas) return { arremateId: arremate.id, operacaoId, condominioId: null, ativoId: criado.id };
  const condominio = await tx.condominioAnimal.create({ data: {
    propriedadeId: input.propriedadeId, ativoGeneticoId: criado.id, animalId: null, genitorExternoId: null, arremateId: arremate.id, criadoPorId: usuarioId,
  } });
  const composicao = await tx.composicaoCondominio.create({ data: {
    condominioId: condominio.id, vigenteDesde: dataLeilao, origem: "COMPRA_LEILAO", operacaoId, criadoPorId: usuarioId,
  } });
  const cotas = input.cotas.map((c, i) => ({
    composicaoId: composicao.id, propria: "propria" in c, parceiroId: "parceiroId" in c ? c.parceiroId : null,
    percentual: unidadesEmPercentual(percentualEmUnidades(c.percentual)), ordem: i + 1,
  }));
  await tx.cotaCondominio.createMany({ data: cotas });
  await tx.itemOperacao.updateMany({ where: { operacaoId, ordem: 1 }, data: { condominioId: condominio.id } });
  await auditar(tx, {
    entidade: "CondominioAnimal", entidadeId: condominio.id, acao: "CRIADO", animalId: null, usuarioId, propriedadeId: input.propriedadeId,
    depois: { arremateId: arremate.id, operacaoId, ativoGeneticoId: criado.id, cotas, partes: plano.partesPorCota },
  });
  return { arremateId: arremate.id, operacaoId, condominioId: condominio.id, ativoId: criado.id };
}

export function registrarArremate(input: ArremateEntrada, usuarioId: number | null) {
  return transacaoPecuaria((tx) => registrarArremateTx(tx, input, usuarioId), { timeout: 20_000 });
}
