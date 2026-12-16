import type { GestacaoAnimal, Prisma } from "@prisma/client";
import { z } from "zod";
import { auditar, hojeFazendaDate, RebanhoError, travarAnimais } from "../rebanho/regras.js";
import { transacaoPecuaria } from "../transacao.js";
import { reconciliarDemandasAnimalTx } from "./acompanhamento.js";
import { demandaDispensada } from "./agenda-demanda.calc.js";
import { carregarAgendaRetornosTx } from "./contexto-retorno.js";
import { aplicarAnulacaoAvaliacaoTx, previaTx } from "./correcoes.js";
import { marcarRegularizacaoFatoTx } from "./marcacao-regularizacao.js";
import { hashDados, operacaoIdempotenteTx } from "./operacoes.js";
import { conferirMatrizTx, criarAvaliacaoTx, dia, erro, obterEstadoReprodutivoTx } from "./registros.js";
import { data, sitio, uuid } from "./schemas.js";

const entrada = z.object({
  propriedadeId: sitio,
  destino: z.enum(["VAZIA", "RESTAURAR"]),
  dataAvaliacao: data.optional(),
}).strict();

function conferirData(input: z.infer<typeof entrada>, ctx: z.RefinementCtx) {
  if ((input.destino === "VAZIA") !== !!input.dataAvaliacao)
    ctx.addIssue({ code: "custom", path: ["dataAvaliacao"],
      message: "Informe a data da avaliação somente para registrar a matriz vazia." });
}

export const schemaPreviaReversao = entrada.superRefine(conferirData);
export const schemaReversao = entrada.extend({
  chave: uuid,
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  motivo: z.enum(["Diagnóstico positivo incorreto", "Erro de lançamento", "Gestação registrada no animal errado"]),
  justificativa: z.string().trim().min(1).max(500),
}).superRefine(conferirData);

type Entrada = z.infer<typeof schemaPreviaReversao>;
type Confirmacao = z.infer<typeof schemaReversao>;
type Tx = Prisma.TransactionClient;

const dataBR = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");
const situacoes = new Map([
  ["VAZIA", "Vazia"], ["AGUARDANDO_DIAGNOSTICO", "Aguardando diagnóstico"],
  ["DESCONHECIDA", "Desconhecida"], ["GESTANTE", "Gestante"],
]);

async function gestacaoNoSitioTx(tx: Tx, id: string, propriedadeId: number) {
  const gestacao = await tx.gestacaoAnimal.findFirst({ where: { id, propriedadeId } });
  if (!gestacao) throw new RebanhoError("NAO_ENCONTRADO", "Gestação não encontrada neste sítio.");
  return gestacao;
}

async function prepararReversaoTx(tx: Tx, gestacao: GestacaoAnimal, input: Entrada, usuarioId: number | null) {
  const { id: gestacaoId, animalId, tentativaId } = gestacao;
  const { propriedadeId, destino, dataAvaliacao } = input;
  const hoje = hojeFazendaDate();
  const local = await tx.localizacaoAnimal.findFirst({
    where: { animalId, propriedadeId, desde: { lte: hoje }, OR: [{ ate: null }, { ate: { gt: hoje } }] },
    select: { id: true },
  });
  if (!local) erro("A matriz não está mais neste sítio. Revise a movimentação antes de reverter a gestação.");

  const [origem, historico, agenda, tentativa] = await Promise.all([
    tx.avaliacaoReprodutiva.findFirst({
      where: { gestacaoId, animalId, propriedadeId, gestacaoCriada: true, status: "VALIDO", resultado: "POSITIVO" },
      orderBy: [{ data: "asc" }, { id: "asc" }],
    }),
    obterEstadoReprodutivoTx(tx, animalId, hoje, gestacaoId),
    carregarAgendaRetornosTx(tx, [animalId], hoje),
    tentativaId ? tx.tentativaReprodutiva.findFirst({
      where: { id: tentativaId, animalId, propriedadeId, status: "VALIDO" },
      select: { id: true, data: true, tipo: true },
    }) : null,
  ]);
  const [anulacao, interpretacao] = origem ? await Promise.all([
    previaTx(tx, "avaliacoes", origem.id, propriedadeId),
    tx.interpretacaoReprodutiva.findUniqueOrThrow({
      where: { id: origem.id },
      select: { resultadoAptidao: true, retornoAptidaoEm: true, exame: { select: {
        resultados: { where: { vigente: true }, select: { id: true, campo: true }, orderBy: { id: "asc" } },
      } } },
    }),
  ]) : [null, null];
  const impedimentos = anulacao?.impedimentos ?? ["Não há diagnóstico positivo de origem válido neste sítio."];
  if (!origem && (gestacao.status !== "VALIDO" || gestacao.encerradaEm || gestacao.tipoEncerramento))
    impedimentos.push("A gestação não está aberta.");
  if (historico.situacao === "GESTANTE")
    impedimentos.push("Há outra confirmação de gestação no histórico. Revise os registros da matriz.");
  if (historico.ultimoParto && historico.ultimoParto.data >= gestacao.confirmadaEm && !gestacao.encerradaEm)
    impedimentos.push("Há um parto registrado desde o diagnóstico. Revise a cronologia antes de reverter.");
  if (destino === "VAZIA") {
    if (!dataAvaliacao) erro("Informe a data da avaliação negativa.", "dataAvaliacao");
    const exame = dia(dataAvaliacao);
    if (exame < gestacao.confirmadaEm || (origem && exame < origem.data))
      impedimentos.push("A avaliação negativa não pode anteceder o diagnóstico positivo.");
    else await conferirMatrizTx(tx, animalId, propriedadeId, exame);
    if (tentativaId && !tentativa)
      impedimentos.push("Não há tentativa válida neste sítio para vincular ao diagnóstico negativo.");
    if (historico.ultimaTentativa && historico.ultimaTentativa.data > exame)
      impedimentos.push("Há uma tentativa posterior à data informada. Revise a data do diagnóstico negativo.");
  }

  const situacaoAnterior = historico.situacao;
  const situacaoDepois = destino === "VAZIA" ? "VAZIA" : situacaoAnterior;
  const alteracoes = [{ registro: "Situação", antes: "Gestante", depois: situacoes.get(situacaoDepois) ?? situacaoDepois }];
  if (origem) alteracoes.push({ registro: "Diagnóstico de origem", antes: "Positivo em " + dataBR(origem.data), depois: "Anulado" });
  if (dataAvaliacao) alteracoes.push({ registro: "Novo diagnóstico", antes: "—", depois: "Negativo em " + dataBR(dia(dataAvaliacao)) });
  if (gestacao.previsaoParto) alteracoes.push({ registro: "Previsão de parto", antes: dataBR(gestacao.previsaoParto), depois: "Retirada" });
  const retorno = agenda.avulsos.find(a => a.id === origem?.id)
    ?? [...agenda.porDemanda.values()].find(a => a.id === origem?.id);
  if (retorno) alteracoes.push({ registro: "Retorno", antes: dataBR(retorno.retornoEm), depois: "Cancelado" });
  if (interpretacao?.retornoAptidaoEm)
    alteracoes.push({ registro: "Retorno de aptidão", antes: dataBR(interpretacao.retornoAptidaoEm), depois: "Cancelado" });
  const demandas = agenda.demandas.filter(d => d.gestacaoId === gestacaoId);
  for (const demanda of demandas) {
    if (demandaDispensada(demanda)) continue;
    const prevista = agenda.dataDemanda(demanda);
    alteracoes.push({
      registro: demanda.finalidade === "RECONFIRMACAO" ? "Reconfirmação" : "Acompanhamento",
      antes: prevista ? dataBR(prevista) : "Sem data", depois: "Cancelado",
    });
  }
  if (tentativa) alteracoes.push({ registro: "Tentativa", antes: tentativa.tipo + " em " + dataBR(tentativa.data), depois: "Preservada" });
  const efeitos = [...(anulacao?.efeitos ?? [])];
  if (interpretacao?.resultadoAptidao || interpretacao?.exame.resultados.some(r => r.campo !== "CONCLUSAO_GESTACIONAL"))
    efeitos.push("A anulação inclui os demais resultados do mesmo exame. Confira se precisam ser registrados novamente.");
  if (retorno || interpretacao?.retornoAptidaoEm || demandas.some(d => !demandaDispensada(d)))
    efeitos.push("Os retornos cancelados saem da agenda. O histórico permanece disponível.");
  const resumo = {
    gestacaoId, animalId, avaliacaoId: origem?.id ?? null, situacaoAnterior, situacaoDepois,
    impedimentos, avaliacaoBloqueioId: anulacao?.avaliacaoBloqueioId ?? null, efeitos, alteracoes,
  };
  const fingerprint = hashDados({
    usuarioId, propriedadeId, destino, dataAvaliacao, local, gestacao, tentativa, resumo,
    anulacao: anulacao?.fingerprint, interpretacao, historico, demandas,
  });
  return { origem, previa: { ...resumo, fingerprint } };
}

export function previaReversao(idGestacao: string, input: Entrada, usuarioId: number | null) {
  return transacaoPecuaria(async tx => {
    const gestacao = await gestacaoNoSitioTx(tx, idGestacao, input.propriedadeId);
    return (await prepararReversaoTx(tx, gestacao, input, usuarioId)).previa;
  });
}

export function reverterGestacao(idGestacao: string, input: Confirmacao, usuarioId: number | null) {
  return transacaoPecuaria(async tx => {
    const { propriedadeId, chave, destino, dataAvaliacao, motivo, justificativa } = input;
    const gestacao = await gestacaoNoSitioTx(tx, idGestacao, propriedadeId);
    const { animalId, tentativaId } = gestacao;
    await travarAnimais(tx, [animalId]);
    return operacaoIdempotenteTx(tx, { ...input, idGestacao }, usuarioId, "REVERSAO_GESTACAO", async () => {
      const { origem, previa } = await prepararReversaoTx(tx, gestacao, input, usuarioId);
      if (previa.fingerprint !== input.fingerprint)
        throw new RebanhoError("CONFLITO", "Os registros mudaram. Confira uma nova prévia da reversão.");
      if (!origem || previa.impedimentos.length) erro(previa.impedimentos.join(" "));

      const motivoAnulacao = "Reversão de gestação — " + motivo + ". " + justificativa;
      const dados = { status: "ANULADO" as const, motivoAnulacao, anuladoEm: new Date() };
      await aplicarAnulacaoAvaliacaoTx(tx, origem.id, dados);
      await marcarRegularizacaoFatoTx(tx, {
        fatoTipo: "AVALIACAO", fatoId: origem.id, destinoConsumo: null, motivo: motivoAnulacao, usuarioId,
      });
      await auditar(tx, {
        entidade: "avaliacoes", entidadeId: origem.id, animalId, propriedadeId, acao: "ANULACAO",
        usuarioId, antes: origem, depois: { ...dados, previa, chave },
      });

      // Invalida vínculos de conclusão anteriores antes de oferecer uma eventual nova evidência.
      await reconciliarDemandasAnimalTx(tx, animalId, usuarioId);
      // O índice único de tentativa também inclui gestações anuladas. Somente após reconciliar
      // as demandas do protocolo soltamos o vínculo. O exame e a auditoria preservam a origem.
      if (tentativaId) await tx.gestacaoAnimal.update({ where: { id: idGestacao }, data: { tentativaId: null } });
      const nova = destino === "VAZIA" && dataAvaliacao ? await criarAvaliacaoTx(tx, {
        propriedadeId, chave, animalId, data: dataAvaliacao, tentativaId, resultado: "NEGATIVO",
        finalidade: "DIAGNOSTICO", motivo: motivoAnulacao,
      }, usuarioId) : null;
      const atual = await obterEstadoReprodutivoTx(tx, animalId, hojeFazendaDate());
      if (atual.situacao !== previa.situacaoDepois)
        throw new RebanhoError("CONFLITO", "A situação resultante diverge da prévia. Revise o histórico da matriz.");
      await auditar(tx, {
        entidade: "GestacaoAnimal", entidadeId: idGestacao, animalId, propriedadeId, acao: "REVERSAO_GESTACAO",
        usuarioId, antes: gestacao,
        depois: { ...previa, ...dados, chave, destino, motivo, justificativa, dataAvaliacao, novaAvaliacaoId: nova?.id ?? null },
      });
      return previa;
    });
  });
}
