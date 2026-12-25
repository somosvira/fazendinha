import type { LactacaoAnimal, PartoAnimal, Prisma } from "@prisma/client";
import { conferirAnimalNoFato } from "../fatos.js";
import { resolverFinalidadeLeite } from "../leite/finalidade.calc.js";
import { conferirLactacaoComProducaoTx } from "../leite/guardas.js";
import { auditar, hojeFazendaDate, RebanhoError } from "../rebanho/regras.js";
import { intervalosSobrepostos } from "./regras.calc.js";

type Tx = Prisma.TransactionClient;
type Parto = Pick<PartoAnimal, "id" | "animalId" | "data" | "tipo" | "ocorridoEm">;
const horaLocal = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
});

export function horarioDaFazenda(instante: Date | null) {
  return instante ? horaLocal.format(instante) : null;
}

export function conferirHorasLactacao(inicio: Date, inicioHorario?: string | null, fim?: Date | null, encerramentoHorario?: string | null) {
  if (encerramentoHorario && !fim)
    throw new RebanhoError("VALIDACAO", "O horário da secagem exige a data do procedimento", "encerramentoHorario");
  if (fim && inicio.getTime() === fim.getTime() && inicioHorario && encerramentoHorario && inicioHorario >= encerramentoHorario)
    throw new RebanhoError("VALIDACAO", "A hora da secagem precisa ser posterior à abertura", "encerramentoHorario");
  const hoje = hojeFazendaDate().getTime(), agora = horarioDaFazenda(new Date())!;
  if (inicio.getTime() === hoje && inicioHorario && inicioHorario > agora)
    throw new RebanhoError("VALIDACAO", "A abertura não pode estar no futuro", "inicioHorario");
  if (fim?.getTime() === hoje && encerramentoHorario && encerramentoHorario > agora)
    throw new RebanhoError("VALIDACAO", "A secagem não pode estar no futuro", "encerramentoHorario");
}

/** Chamador trava a matriz antes de conferir e gravar. A lactação acompanha a matriz mesmo após transferência. */
export async function conferirIntervaloLactacaoTx(
  tx: Tx, animalId: string, inicio: Date, fim: Date | null, ignorarId?: string,
  inicioHorario?: string | null, encerramentoHorario?: string | null,
) {
  const lactacoes = await tx.lactacaoAnimal.findMany({ where: { animalId, ...(ignorarId ? { id: { not: ignorarId } } : {}) } });
  if (lactacoes.some(l => intervalosSobrepostos({ inicio, fim }, { inicio: l.inicio, fim: l.encerradaEm })
      || (l.encerradaEm?.getTime() === inicio.getTime() && l.encerramentoHorario && l.encerramentoHorario > (inicioHorario ?? "00:00"))
      || (fim?.getTime() === l.inicio.getTime() && encerramentoHorario && encerramentoHorario > (l.inicioHorario ?? "00:00"))))
    throw new RebanhoError("VALIDACAO", "A lactação proposta se sobrepõe ao histórico. Revise os intervalos antes", "iniciarLactacao");
}

async function finalidadeNaData(tx: Tx, animalId: string, data: Date) {
  const [finalidades, baixas] = await Promise.all([
    tx.finalidadeAnimal.findMany({ where: { animalId, desde: { lte: data }, OR: [{ ate: null }, { ate: { gte: data } }] } }),
    tx.baixaAnimal.findMany({ where: { animalId, data, estornadaEm: null } }),
  ]);
  return resolverFinalidadeLeite(finalidades, data, baixas);
}

/** Aceita o início documentado anterior à compra sem simular que a matriz já estava no sítio. */
export async function validarAberturaManualTx(tx: Tx, animalId: string, propriedadeId: number, inicio: Date, fim: Date | null, partoId?: string | null) {
  const animal = await tx.animal.findUnique({ where: { id: animalId } });
  if (!animal) throw new RebanhoError("NAO_ENCONTRADO", "Matriz não encontrada");
  const anterior = inicio < animal.dataEntrada;
  const comprado = animal.origem === "COMPRADO";
  if (animal.sexo !== "F" || inicio < animal.dataNascimento || (anterior && (!comprado || (fim && fim <= animal.dataEntrada))))
    throw new RebanhoError("VALIDACAO", "Confira a matriz e o intervalo em lactação na entrada", "inicio");
  const dataNoPlantel = anterior ? animal.dataEntrada : inicio;
  await conferirAnimalNoFato(tx, animalId, propriedadeId, dataNoPlantel);
  if (!(await finalidadeNaData(tx, animalId, dataNoPlantel)).elegivel)
    throw new RebanhoError("VALIDACAO", "A abertura exige a finalidade Leite na data de referência", "inicio");
  if (!partoId && (!comprado || (!fim && inicio > animal.dataEntrada)))
    throw new RebanhoError("VALIDACAO", "Vincule o parto da matriz. A abertura sem parto exige uma matriz já em lactação na compra", "partoId");
  const parto = partoId ? await tx.partoAnimal.findFirst({
    where: { id: partoId, animalId, status: "VALIDO", data: { lte: inicio } },
    select: { data: true, ocorridoEm: true, tipo: true },
  }) : null;
  if (partoId && (!parto || (parto.tipo !== "ABORTO" && parto.data.getTime() !== inicio.getTime())))
    throw new RebanhoError("VALIDACAO", "O início deve corresponder ao parto válido da matriz", "partoId");
  return { naCompra: comprado && inicio <= animal.dataEntrada, horarioParto: parto?.data.getTime() === inicio.getTime() ? horarioDaFazenda(parto.ocorridoEm) : null };
}

/** O relato anterior à entrada é documental e não substitui um parto operacional. */
export async function conferirPartoDeclaradoDaCompraTx(
  tx: Tx, partoDeclaradoId: string, animalId: string, propriedadeId: number, inicio: Date,
) {
  const relato = await tx.partoDeclarado.findFirst({
    where: { id: partoDeclaradoId, animalId, propriedadeId, referencia: inicio.toISOString().slice(0, 10), partoId: null },
    select: { id: true },
  });
  if (!relato) throw new RebanhoError("VALIDACAO",
    "Selecione um parto declarado da matriz sem conciliação e com a mesma data de início", "partoDeclaradoId");
}

export function camposEncerramentoPorParto(parto: Parto, propriedadeId: number) {
  return {
    encerradaEm: parto.data,
    encerramentoHorario: horarioDaFazenda(parto.ocorridoEm),
    encerramentoPorPartoId: parto.id,
    encerramentoPropriedadeId: propriedadeId,
    motivoEncerramento: "Novo parto. Conferir a data real da secagem ou confirmar ausência de período seco.",
  };
}

/** Dentro da transação do parto, após a trava da matriz. A virada não constitui prova de secagem. */
export async function aplicarLactacaoPartoTx(
  tx: Tx, parto: Parto, propriedadeId: number, escolhaManual: boolean, usuarioId: number | null,
  motivoSemPeriodoSeco?: string,
) {
  const aborto = parto.tipo === "ABORTO";
  if (aborto && !escolhaManual) {
    if (motivoSemPeriodoSeco) throw new RebanhoError("VALIDACAO", "A ausência de período seco exige virada de lactação", "lactacaoAnterior");
    return;
  }
  const { animalId, data: inicio } = parto;
  const finalidade = await finalidadeNaData(tx, animalId, inicio);
  if (!finalidade.elegivel) {
    if (escolhaManual || motivoSemPeriodoSeco || finalidade.codigo === "FINALIDADE_CONFLITANTE" || finalidade.codigo === "FINALIDADE_AUSENTE")
      throw new RebanhoError("VALIDACAO", "Confira a finalidade Leite na data do parto antes de abrir a lactação", "iniciarLactacao");
    return;
  }
  const anterior = await tx.lactacaoAnimal.findFirst({ where: { animalId, encerradaEm: null } });
  if (motivoSemPeriodoSeco && !anterior)
    throw new RebanhoError("CONFLITO", "A lactação anterior deixou de estar aberta; confira novamente", "lactacaoAnterior");
  if (anterior) {
    if (aborto || anterior.inicio >= inicio)
      throw new RebanhoError("VALIDACAO", "A abertura se sobrepõe à lactação existente. Confira o histórico da matriz", "iniciarLactacao");
    const campos = camposEncerramentoPorParto(parto, propriedadeId);
    const encerramento = motivoSemPeriodoSeco ? {
      ...campos, encerramentoPorPartoId: null, motivoEncerramento: motivoSemPeriodoSeco,
    } : campos;
    await conferirLactacaoComProducaoTx(tx, animalId, anterior.id, anterior.inicio, inicio, campos.encerramentoHorario, anterior.inicioHorario);
    const encerrada = await tx.lactacaoAnimal.update({
      where: { id: anterior.id, versao: anterior.versao, encerradaEm: null },
      data: { ...encerramento, versao: { increment: 1 } },
    });
    await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: anterior.id, animalId, propriedadeId,
      acao: motivoSemPeriodoSeco ? "CONFIRMACAO_SEM_PERIODO_SECO" : "ENCERRAMENTO_POR_PARTO", usuarioId, antes: lactacaoNoEscopo(anterior, propriedadeId), depois: lactacaoNoEscopo(encerrada, propriedadeId) });
  }
  await conferirIntervaloLactacaoTx(tx, animalId, inicio, null, undefined, horarioDaFazenda(parto.ocorridoEm));
  const nova = await tx.lactacaoAnimal.create({ data: {
    animalId, propriedadeId, partoId: parto.id, inicio, inicioHorario: horarioDaFazenda(parto.ocorridoEm),
    origem: aborto ? "ABORTO_INFORMADO" : "PARTO_AUTOMATICO", criadoPorId: usuarioId,
  } });
  await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: nova.id, animalId, propriedadeId,
    acao: "ABERTURA", usuarioId, depois: nova });
}

/** Só um fato explicitamente alterado propaga efeitos. Editar a observação jamais recria uma abertura revertida. */
export async function revisarLactacaoPartoTx(tx: Tx, antes: Parto, depois: Parto, propriedadeId: number, usuarioId: number | null) {
  const mudouTipo = (antes.tipo === "ABORTO") !== (depois.tipo === "ABORTO");
  const hora = horarioDaFazenda(depois.ocorridoEm);
  if (!mudouTipo && horarioDaFazenda(antes.ocorridoEm) === hora) return;
  const lactacao = await tx.lactacaoAnimal.findFirst({ where: { partoId: antes.id } });
  if (mudouTipo && depois.tipo === "ABORTO" && lactacao)
    throw new RebanhoError("CONFLITO", "Antes de converter o parto em aborto, reverta a abertura de lactação", "tipo");
  if (mudouTipo && antes.tipo === "ABORTO") {
    if (!lactacao) return aplicarLactacaoPartoTx(tx, depois, propriedadeId, false, usuarioId);
    if (lactacao.inicio.getTime() !== depois.data.getTime())
      throw new RebanhoError("CONFLITO", "Confira a abertura manual do aborto antes de converter para nascimento", "tipo");
  }
  const anterior = await tx.lactacaoAnimal.findFirst({ where: { encerramentoPorPartoId: antes.id } });
  if (mudouTipo && depois.tipo === "ABORTO" && anterior) {
    // A abertura nova já foi revertida. Não há mais parto que justifique o
    // encerramento provisório da anterior. Uma secagem confirmada é preservada.
    await conferirIntervaloLactacaoTx(tx, anterior.animalId, anterior.inicio, null, anterior.id, anterior.inicioHorario);
    await conferirLactacaoComProducaoTx(tx, anterior.animalId, anterior.id, anterior.inicio, null, null, anterior.inicioHorario);
    const restaurada = await tx.lactacaoAnimal.update({
      where: { id: anterior.id, versao: anterior.versao, encerramentoPorPartoId: antes.id },
      data: { encerradaEm: null, encerramentoHorario: null, motivoEncerramento: null, encerramentoPorPartoId: null,
        encerramentoPropriedadeId: null, versao: { increment: 1 } },
    });
    await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: anterior.id, animalId: anterior.animalId, propriedadeId,
      acao: "REVERSAO_ENCERRAMENTO_POR_PARTO", usuarioId, antes: lactacaoNoEscopo(anterior, propriedadeId),
      depois: lactacaoNoEscopo(restaurada, propriedadeId) });
    return;
  }
  for (const item of [anterior, lactacao]) {
    if (!item) continue;
    const ehInicio = item.id === lactacao?.id;
    if (ehInicio && item.inicio.getTime() !== depois.data.getTime()) continue;
    const alteracao = ehInicio ? { inicioHorario: hora } : { encerramentoHorario: hora };
    const novo = { ...item, ...alteracao };
    conferirHorasLactacao(novo.inicio, novo.inicioHorario, novo.encerradaEm, novo.encerramentoHorario);
    if (ehInicio) await conferirIntervaloLactacaoTx(tx, novo.animalId, novo.inicio, novo.encerradaEm, novo.id, novo.inicioHorario, novo.encerramentoHorario);
    await conferirLactacaoComProducaoTx(tx, novo.animalId, novo.id, novo.inicio, novo.encerradaEm, novo.encerramentoHorario, novo.inicioHorario);
    const salva = await tx.lactacaoAnimal.update({ where: { id: item.id, versao: item.versao },
      data: { ...alteracao, versao: { increment: 1 } } });
    await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: item.id, animalId: item.animalId, propriedadeId,
      acao: "CORRECAO_HORARIO_PARTO", usuarioId, antes: lactacaoNoEscopo(item, propriedadeId), depois: lactacaoNoEscopo(salva, propriedadeId) });
  }
}

/** No sítio de encerramento basta a identificação operacional. O parto e sua autoria continuam no sítio de origem. */
export function lactacaoNoEscopo<T extends LactacaoAnimal>(l: T, propriedadeId: number | null) {
  const revisaoSecagemPendente = !!l.encerramentoPorPartoId;
  if (propriedadeId == null) return { ...l, revisaoSecagemPendente };
  const origem = l.propriedadeId === propriedadeId;
  const destino = (l.encerramentoPropriedadeId ?? l.propriedadeId) === propriedadeId;
  return {
    ...l, revisaoSecagemPendente,
    ...(origem ? {} : { propriedadeId: null, partoId: null, partoDeclaradoId: null, referenciaExterna: null, criadoPorId: null }),
    ...(destino ? {} : { encerramentoPropriedadeId: null, encerramentoPorPartoId: null, motivoEncerramento: null }),
  };
}
