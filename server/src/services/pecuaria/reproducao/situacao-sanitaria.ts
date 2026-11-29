import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { conferirLocalizacaoAnimalNoFato } from "../fatos.js";
import { RebanhoError } from "../rebanho/regras.js";
import { obterCarenciaAnimalTx } from "../sanidade/aplicacoes.js";
import { calcularPrazoCarencia, type AplicacaoCarencia, type PrazoCarencia } from "../sanidade/carencia.calc.js";
import { transacaoPecuaria } from "../transacao.js";
import {
  MENSAGEM_AVISO_SANITARIO, MENSAGEM_BLOQUEIO_SANITARIO, resolverAlertasSanitariosTx,
} from "./alertas-sanitarios.js";
import { diaIatf } from "./horarios.calc.js";
import type { situacaoSanitariaTentativaSchema } from "./schemas.js";

const LIMITE_RESUMO = 5;
type ConsultaSituacaoSanitaria = z.infer<typeof situacaoSanitariaTentativaSchema>;

function apresentarPrazo(
  prazo: PrazoCarencia, data: Date, aplicacoes: AplicacaoCarencia[], destino: "LEITE" | "CARNE",
) {
  if (prazo.estado !== "CONHECIDO") return prazo;
  const dataSelecionada = diaIatf(data, "DIA");
  // Uma dose de carência zero não estende o prazo positivo de outra aplicação.
  const positivas = aplicacoes.filter((a) =>
    ((destino === "LEITE" ? a.carenciaLeiteHoras : a.carenciaCarneHoras) ?? 0) > 0 &&
    (destino === "LEITE" ? a.estadoCarenciaLeite : a.estadoCarenciaCarne) !== "NAO_APLICAVEL",
  );
  const efetivo = calcularPrazoCarencia(positivas, destino);
  if (efetivo.estado !== "CONHECIDO") return { ...prazo, situacao: "EXPIRADA" as const };
  const dataPrazo = diaIatf(efetivo.ate);
  const anterior = calcularPrazoCarencia(positivas.filter((a) => a.data < data), destino);
  const cobreDia = anterior.estado === "CONHECIDO" && diaIatf(anterior.ate) > dataSelecionada;
  // A tentativa registra o dia. Uma dose no mesmo dia não estabelece a ordem dos fatos.
  const situacao = cobreDia ? "VIGENTE" : dataPrazo < dataSelecionada ? "EXPIRADA" : "NO_DIA";
  return { ...efetivo, situacao };
}

export async function consultarSituacaoSanitariaTentativaTx(
  tx: Prisma.TransactionClient, entrada: ConsultaSituacaoSanitaria, podeLerDetalhes: boolean,
) {
  const { animalId, data: dia, tipo } = entrada;
  const data = new Date(`${dia}T00:00:00Z`);
  const { animal, local } = await conferirLocalizacaoAnimalNoFato(tx, animalId, data);
  if (animal.sexo !== "F") throw new RebanhoError("VALIDACAO", "Reprodução exige uma fêmea", "animalId");
  const { propriedadeId } = local;
  const [propriedade, { aplicaveis, revisao }] = await Promise.all([
    tx.propriedade.findUniqueOrThrow({ where: { id: propriedadeId }, select: { nome: true } }),
    resolverAlertasSanitariosTx(tx, animalId, propriedadeId, data, tipo),
  ]);
  const origem = "REGRA_ATUAL_SITIO" as const;
  const avaliacao = aplicaveis.some((r) => r.efeito === "BLOQUEAR") ? "BLOQUEIO"
    : aplicaveis.length ? "AVISO" : "SEM_ALERTAS";
  const base = { ...entrada, propriedadeId, propriedadeNome: propriedade.nome, avaliacao, revisaoSanitaria: revisao };
  if (!podeLerDetalhes) {
    const alertas = avaliacao === "SEM_ALERTAS" ? [] : [{
      id: revisao, origem,
      efeito: avaliacao === "BLOQUEIO" ? "BLOQUEAR" as const : "ALERTAR" as const,
      motivo: avaliacao === "BLOQUEIO" ? MENSAGEM_BLOQUEIO_SANITARIO : MENSAGEM_AVISO_SANITARIO,
    }];
    return { ...base, cobertura: "RESTRITA" as const, alertas, ocorrencias: [], aplicacoes: [], carencias: null,
      maisOcorrencias: false, maisAplicacoes: false };
  }

  const filtroOcorrencias = { animalId, propriedadeId, status: "VALIDO" as const, inicio: { lte: data } };
  const selecaoOcorrencia = { id: true, doencaNomeSnapshot: true, doenca: { select: { nome: true } }, inicio: true, fim: true };
  const ordemOcorrencias = [{ inicio: "desc" as const }, { id: "asc" as const }];
  const [ativas, encerradas, { aplicacoes, carencias }] = await Promise.all([
    tx.ocorrenciaSanitaria.findMany({
      where: { ...filtroOcorrencias, OR: [{ fim: null }, { fim: { gte: data } }] },
      select: selecaoOcorrencia, orderBy: ordemOcorrencias, take: LIMITE_RESUMO + 1,
    }),
    tx.ocorrenciaSanitaria.findMany({
      where: { ...filtroOcorrencias, fim: { lt: data } },
      select: selecaoOcorrencia, orderBy: ordemOcorrencias, take: LIMITE_RESUMO + 1,
    }),
    obterCarenciaAnimalTx(tx, animalId, dia),
  ]);
  const ocorrencias = [...ativas, ...encerradas];
  const aplicacoesNoSitio = aplicacoes.filter((a) => a.propriedadeId === propriedadeId && a.status === "VALIDO")
    .sort((a, b) => b.data.getTime() - a.data.getTime() || a.id.localeCompare(b.id));

  return {
    ...base,
    // A existência de registros na base não certifica que todo o histórico foi informado.
    cobertura: "INCOMPLETA" as const,
    alertas: aplicaveis.map(({ id, efeito, motivo }) => ({ id, efeito: efeito === "BLOQUEAR" ? "BLOQUEAR" as const : "ALERTAR" as const, motivo, origem })),
    ocorrencias: ocorrencias.slice(0, LIMITE_RESUMO).map((o) => ({
      id: o.id,
      nome: o.doencaNomeSnapshot ?? o.doenca.nome,
      inicio: o.inicio.toISOString().slice(0, 10),
      fim: o.fim && o.fim <= data ? o.fim.toISOString().slice(0, 10) : null,
      situacao: o.fim && o.fim < data ? "ENCERRADA" as const : "ATIVA" as const,
    })),
    aplicacoes: aplicacoesNoSitio.slice(0, LIMITE_RESUMO).map((a) => {
      const aplicadaEm = a.precisaoTemporal === "HORA" ? a.aplicadaEm : null;
      return {
        id: a.id, nome: a.nomeProdutoAplicado, data: a.data.toISOString().slice(0, 10),
        aplicadaEm, precisaoTemporal: aplicadaEm ? "HORA" as const : "DIA" as const,
      };
    }),
    carencias: {
      ...carencias,
      leite: apresentarPrazo(carencias.leite, data, aplicacoes, "LEITE"),
      carne: apresentarPrazo(carencias.carne, data, aplicacoes, "CARNE"),
    },
    maisOcorrencias: ocorrencias.length > LIMITE_RESUMO,
    maisAplicacoes: aplicacoesNoSitio.length > LIMITE_RESUMO,
  };
}

export function consultarSituacaoSanitariaTentativa(entrada: ConsultaSituacaoSanitaria, podeLerDetalhes: boolean) {
  return transacaoPecuaria((tx) => consultarSituacaoSanitariaTentativaTx(tx, entrada, podeLerDetalhes));
}
