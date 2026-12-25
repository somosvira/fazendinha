import { conferirPartoDeclaradoDaCompraTx, aplicarLactacaoPartoTx, revisarLactacaoPartoTx, conferirHorasLactacao, conferirIntervaloLactacaoTx, validarAberturaManualTx, lactacaoNoEscopo, horarioDaFazenda } from "./lactacao-parto.js";
import { reconciliarAvisoSecagemAnimalTx } from "./alertas/produtor.js";
export { conferirIntervaloLactacaoTx } from "./lactacao-parto.js";
import { idadeEmbriaoValida } from "./previsao-parto.calc.js";
import { calcularPrevisaoParto } from "./previsao-parto.calc.js";
import { obterConfiguracaoPrevisaoPartoTx } from "./previsao-parto.js";
import { previsaoNaData, historicoTemporal } from "./leitura-previsao.js";
import { conferirLocalMaternidade, declaracaoSemPartoValido } from "./maternidade.js";
import { completarGenitoresDoVinculoTx } from "../rebanho/animais.js";
import { resolverResponsavelCorrecaoTx, resolverResponsavelTx } from "../responsaveis/responsaveis.js";
import { prepararContextoAvaliacaoTx, revisaoAvaliacaoContextual } from "./avaliacao-contextual.js";
import { resolverDecisaoIatf } from "./atendimento.calc.js";
import { prepararMaterialTentativaTx } from "./material-tentativa.js";
import { listarTentativasPainel } from "./tentativas-ficha.js";
import { gestacaoVigenteNoDiaTx } from "./gestacao-na-data.js";
import { sincronizarLocalizacoesBezerreiroTx } from '../bezerreiro/localizacao.js';
import { resolverClasseReprodutiva } from "./classe-reprodutiva.calc.js";
import { aplicarPesoSecagemTx, conferirPesoSecagemNaRevisaoTx, exigirAutorRealSecagemTx, lerLactacaoComPesoSecagemTx } from "./peso-secagem.js";
import type { PesoSecagemInput } from "./peso-secagem.schemas.js";
import { conferirAptidaoParaAcaoTx, conferirConclusaoAptidaoTx } from "./elegibilidade.js";
import { CAMPOS_CUSTO_OPERACIONAL } from "../custos/permissoes.js";
import {construirMarcosReprodutivos} from "./marcos.calc.js";
import {construirDadosAcompanhamento} from "./acompanhamento-indicadores.js";
import {carregarDadosElegibilidadeTx} from "./elegibilidade.js";
import { criarDemandasDoFatoTx, preverConclusoesAvaliacaoTx, preverDemandasNovaGestacaoTx, reconciliarDemandasAnimalTx, vincularConclusoesExameTx, vincularExameDemandaTx } from "./acompanhamento.js";
import { vincularPoliticaCicloTx } from "./elegibilidade.js";
import { aplicarEscorePartoTx } from "./escore-parto.js";
import { agruparPor } from "../agrupar-por-animal.js";
import { obterEstadosComContextoTx, obterEstadosReprodutivosTx } from "./estados.js";
export { obterEstadosReprodutivosTx };
import { obterContextosAnimaisNaDataTx } from "./contexto-animal.js";
import { normalizarDetalhesParto, aplicarRetencaoPartoTx, aplicarPesoPartoTx, corrigirPesosCriasTx, lerPartoTx } from "./partos.js";
import type { CorrecaoPartoAmpliadaInput } from "./partos.schemas.js";
import { prepararEvidenciaAvaliacaoTx, registrarEvidenciaAvaliacaoTx } from "../exames/evidencia-reprodutiva.js";
import { papelReprodutivoNaDataTx } from "../rebanho/papeis.js";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import {
  auditar,
  hojeFazendaDate,
  RebanhoError,
  travarAnimais,
  travarBrincos,
  travarLoteAtivo,
} from "../rebanho/regras.js";
import { conferirAnimalNoFato, conferirLocalizacaoAnimalNoFato } from "../fatos.js";
import {
  ConflitoSanitario, conferirAlertasSanitarios, consultaAlertasSanitariosTx,
  resolverAlertasSanitariosTx, type RevisaoSanitariaInput,
} from "./alertas-sanitarios.js";
import { confirmarFato } from "../idempotencia.js";
import { transacaoPecuaria } from "../transacao.js";
import { conferirLactacaoComProducaoTx } from "../leite/guardas.js";
import { consumirEstoqueTx } from "../consumo.js";
import { dinheiro, exigirPeriodoAberto } from "../../financeiro/regras.js";
import { calcularComposicaoFilho } from "../rebanho/composicao.calc.js";
import { diaIatf } from "./horarios.calc.js";
import { hashDados, operacaoIdempotenteTx } from "./operacoes.js";
import { totalAtribuidoServicoTx } from "./atribuicoes-servico.js";
import { situacaoReprodutiva, intervalosSobrepostos } from "./regras.calc.js";
import type { AvaliacaoInput, PartoInput, TentativaInput } from "./schemas.js";
import { z } from "zod";
import {
  restricaoSchema,
  situacaoInicialSchema,
  perdaSchema,
  exposicaoSchema,
  regraSanitariaSchema,
} from "./schemas.js";
export function erro(message: string, campo?: string): never {
  throw new RebanhoError("VALIDACAO", message, campo);
}
export const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const json = (v: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(v));
/** Chamador deve travar o animal antes de conferir e escrever o intervalo. */
export async function conferirIntervaloGestacaoTx(
  tx: Prisma.TransactionClient, animalId: string, inicio: Date, fim: Date | null, ignorarId?: string,
) {
  const gestacoes = await tx.gestacaoAnimal.findMany({ where: { animalId, status: "VALIDO", ...(ignorarId ? { id: { not: ignorarId } } : {}) } });
  if (gestacoes.some((g) => intervalosSobrepostos({ inicio, fim }, { inicio: g.inicio ?? g.confirmadaEm, fim: g.encerradaEm })))
    erro("Gestação proposta se sobrepõe a uma gestação conhecida; revise o vínculo e a cronologia", "gestacaoId");
}

export async function conferirMatrizTx(
  tx: Prisma.TransactionClient,
  animalId: string,
  propriedadeId: number,
  data: Date,
) {
  const animal = await conferirAnimalNoFato(tx, animalId, propriedadeId, data);
  if (animal.sexo !== "F") erro("Reprodução exige uma fêmea", "animalId");
  return animal;
}
export async function conferirDisponibilidadeTx(
  tx: Prisma.TransactionClient,
  animalId: string,
  propriedadeId: number,
  data: Date,
  acao: string,
  cienciaSanitaria = false,
  conferencia: RevisaoSanitariaInput = {},
) {
  return (await conferirDisponibilidadeComRevisaoTx(tx, animalId, propriedadeId, data, acao, cienciaSanitaria, conferencia)).animal;
}

async function conferirDisponibilidadeComRevisaoTx(
  tx: Prisma.TransactionClient,
  animalId: string,
  propriedadeId: number,
  data: Date,
  acao: string,
  cienciaSanitaria = false,
  conferencia: RevisaoSanitariaInput = {},
) {
  const contexto = conferencia.obrigatoria
    ? await conferirLocalizacaoAnimalNoFato(tx, animalId, data)
    : null;
  if (contexto && contexto.local.propriedadeId !== propriedadeId)
    throw new ConflitoSanitario(
      "REVISAO_SANITARIA_ALTERADA", "Confira novamente o sítio do animal na data da tentativa", "propriedadeId",
    );
  const animal = contexto?.animal ?? await conferirMatrizTx(tx, animalId, propriedadeId, data);
  if (animal.sexo !== "F") erro("Reprodução exige uma fêmea", "animalId");
  const restricoes = await tx.restricaoReprodutiva.findMany({
    where: {
      animalId,
      status: "VALIDO",
      data: { lte: data },
      OR: [{ ate: null }, { ate: { gt: data } }],
      acoes: { has: acao },
    },
  });
  if (restricoes.length)
    erro(
      `Intervenção bloqueada: ${restricoes.map((r) => r.motivo).join("; ")}`,
      "animalId",
    );
  const gestacao = await gestacaoVigenteNoDiaTx(tx, animalId, data);
  if (gestacao)
    erro(
      "Há gestação confirmada nesta data; revise o vínculo antes de nova intervenção",
      "animalId",
    );
  const [avaliacoes, ultimoParto, inicial, gestacaoAnterior] =
    await Promise.all([
      tx.avaliacaoReprodutiva.findMany({
        where: { animalId, status: "VALIDO", data: { lte: data } },
      }),
      tx.partoAnimal.findFirst({
        where: { animalId, status: "VALIDO", data: { lte: data } },
        orderBy: { data: "desc" },
      }),
      tx.situacaoInicialReprodutiva.findFirst({
        where: { animalId, status: "VALIDO", data: { lte: data } },
        orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
      }),
      tx.gestacaoAnimal.findFirst({
        where: { animalId, status: "VALIDO", confirmadaEm: { lte: data } },
        orderBy: { confirmadaEm: "desc" },
      }),
    ]);
  if (
    situacaoReprodutiva({
      avaliacoes,
      ultimoParto,
      inicial,
      gestacao: gestacaoAnterior,
    }) === "GESTANTE"
  )
    erro(
      "Há evidência de gestação nesta data; reconcilie o diagnóstico/perda antes de intervir",
      "animalId",
    );
  const alertas = await resolverAlertasSanitariosTx(tx, animalId, propriedadeId, data, acao);
  const revisaoSanitaria = conferirAlertasSanitarios(alertas, cienciaSanitaria, conferencia);
  if (["IA", "TE", "IATF", "COBERTURA"].includes(acao)) await conferirAptidaoParaAcaoTx(tx, animalId, propriedadeId, data, acao === "IATF" ? "PROTOCOLO" : acao as "IA" | "TE" | "COBERTURA");
  return { animal, revisaoSanitaria };
}
export async function obterEstadoReprodutivoTx(tx: Prisma.TransactionClient, animalId: string, data: Date, ignorarGestacaoId?: string) {
  const estado = (await obterEstadosReprodutivosTx(tx, [animalId], data, ignorarGestacaoId)).get(animalId);
  if (!estado) throw new RebanhoError("NAO_ENCONTRADO", "Animal não encontrado");
  return estado;
}
export { consultaAlertasSanitariosTx };
export async function genitorTx(
  tx: Prisma.TransactionClient,
  id: string | null | undefined,
  externo: string | null | undefined,
  sexo: "F" | "M",
) {
  if (id && externo) erro("Selecione apenas um genitor por lado");
  if (!id && !externo) return null;
  const g = id
    ? await tx.animal.findUnique({
        where: { id },
        include: { composicao: { include: { raca: true } } },
      })
    : await tx.genitorExterno.findUnique({
        where: { id: externo! },
        include: { composicao: { include: { raca: true } } },
      });
  if (!g || g.sexo !== sexo)
    erro("Genitor não encontrado ou sexo incompatível");
  return {
    id: g.id,
    externo: !!externo,
    nome: g.nome,
    ...("brinco" in g ? { brinco: g.brinco } : { codigo: g.codigo }),
    composicao: g.composicao.map((c) => ({
      racaId: c.racaId,
      sigla: c.raca.sigla,
      fracao64: c.fracao64,
    })),
  };
}
export async function prepararTentativaTx(
  tx: Prisma.TransactionClient,
  input: TentativaInput,
  usuarioId: number | null,
) {
  if (input.idadeEmbriaoDias != null && (input.tipo !== "TE" || !idadeEmbriaoValida(input.idadeEmbriaoDias))) {
    erro("Informe uma idade documentada válida somente na transferência de embrião.", "idadeEmbriaoDias");
  }
  await travarAnimais(tx, input.tipo === "COBERTURA" && input.touroId ? [input.animalId, input.touroId] : [input.animalId]);
  const data = dia(input.data);
  const { animal: matriz, revisaoSanitaria } = await conferirDisponibilidadeComRevisaoTx(
    tx,
    input.animalId,
    input.propriedadeId,
    data,
    input.tipo,
    input.cienciaSanitaria,
    { revisao: input.revisaoSanitaria, obrigatoria: true },
  );
  const { material, produto, quantidade } = await prepararMaterialTentativaTx(tx, input);
  if (input.tipo === "COBERTURA" && input.touroId) {
    const { local } = await conferirLocalizacaoAnimalNoFato(tx, input.touroId, data, undefined, "touroId");
    if (local.propriedadeId !== input.propriedadeId)
      erro("O reprodutor não estava neste sítio na data da cobertura", "touroId");
  }
  const pai = await genitorTx(
    tx,
    material?.touroId ?? input.touroId,
    material?.touroExternoId ?? input.touroExternoId,
    "M",
  );
  const mae =
    input.tipo === "TE"
      ? await genitorTx(
          tx,
          material?.doadoraId,
          material?.doadoraExternaId,
          "F",
        )
      : await genitorTx(tx, matriz.id, null, "F");

  const ultimoParto = await tx.partoAnimal.findFirst({
    where: { animalId: input.animalId, status: "VALIDO", data: { lte: data } },
    orderBy: { data: "desc" },
  });
  const ciclo =
    matriz.partosAntesDaEntrada +
    (await tx.partoAnimal.count({
      where: {
        animalId: matriz.id,
        status: "VALIDO",
        incluidoSaldoAnterior: false,
        data: { lte: data },
      },
    }));
  const posteriores = await tx.tentativaReprodutiva.count({
    where: { animalId: matriz.id, ciclo, status: "VALIDO", data: { gt: data } },
  });
  if (posteriores)
    erro(
      "Tentativa anterior a outra do mesmo ciclo: revise a cronologia antes de incluir",
      "data",
    );
  const existentes = await tx.tentativaReprodutiva.findMany({
    where: { animalId: matriz.id, ciclo },
    select: { ordem: true },
  });
  const ordem = Math.max(0, ...existentes.map((e) => e.ordem)) + 1;
  const entradaConsumo: Parameters<typeof consumirEstoqueTx>[1] | null = produto && quantidade
    ? {
        produto, propriedadeId: input.propriedadeId, quantidade, campoQuantidade: "quantidade",
        data, partidaId: input.partidaId, cienciaValidadeDesconhecida: input.cienciaValidadeDesconhecida,
        documentacaoExcepcional: input.documentacaoExcepcional, motivoDocumentacaoExcepcional: input.motivoDocumentacaoExcepcional,
        origem: "REPRODUCAO", observacao: `Tentativa ${input.tipo} ${input.animalId}`, usuarioId,
      }
    : null;
  const consumo = entradaConsumo ? await consumirEstoqueTx(tx, { ...entradaConsumo, previa: true }) : null;
  const partida = consumo?.partida ?? null;
  if (input.operacaoServicoId) {
    await tx.$queryRaw`SELECT id FROM "public"."Operacao" WHERE id = ${input.operacaoServicoId} FOR UPDATE`;
    const servico = await tx.operacao.findFirst({
      where: {
        id: input.operacaoServicoId,
        propriedadeId: input.propriedadeId,
        tipo: "SERVICO",
        status: "CONFIRMADA",
        data: { lte: data },
      },
    });
    if (!servico)
      erro(
        "Serviço confirmado incompatível com sítio/data",
        "operacaoServicoId",
      );
    if (input.valorServicoAtribuido != null) {
      const total = dinheiro(input.valorServicoAtribuido).plus(
        await totalAtribuidoServicoTx(tx, input.operacaoServicoId, input.propriedadeId),
      );
      if (total.gt(servico.valorTotal))
        erro(
          "Atribuição supera o valor confirmado do Serviço",
          "valorServicoAtribuido",
        );
    }
    await exigirPeriodoAberto(tx, input.propriedadeId, data);
  } else if (input.valorServicoAtribuido != null)
    erro("Valor exige vínculo a Serviço", "valorServicoAtribuido");
  const dadosCriacao: Prisma.TentativaReprodutivaUncheckedCreateInput = {
      animalId: input.animalId,
      propriedadeId: input.propriedadeId,
      data,
      tipo: input.tipo,
      idadeEmbriaoDias: input.idadeEmbriaoDias,
      ciclo,
      ordem,
      materialId: material?.id,
      touroId: pai && !pai.externo ? pai.id : null,
      touroExternoId: pai?.externo ? pai.id : null,
      origemMaterial: input.origem,
      quantidade,
      partidaId: partida?.id ?? null,
      operacaoServicoId: input.operacaoServicoId,
      valorProdutoAtribuido: consumo?.valorProdutoAtribuido ?? null,
      valorServicoAtribuido:
        input.valorServicoAtribuido == null
          ? null
          : dinheiro(input.valorServicoAtribuido),
      geneticaSnapshot: json({
        mae,
        pai,
        justificativaSemOrigem: input.origem === "DOCUMENTADA" ? input.justificativaSemOrigem?.trim() : null,
        material: material
          ? {
              id: material.id,
              nome: material.nome,
              tipo: material.tipo,
              produtoId: produto?.id ?? null,
              nomeProduto: produto?.nome ?? null,
              unidadeProduto: produto?.unidade ?? null,
              partida: partida ? { id: partida.id, codigo: partida.codigo, validade: partida.validade } : null,
              tipoSemen: material.tipoSemen,
            }
          : null,
        receptoraId: input.tipo === "TE" ? matriz.id : null,
        receptora: input.tipo === "TE" ? { id: matriz.id, brinco: matriz.brinco, nome: matriz.nome } : null,
        ultimoPartoId: ultimoParto?.id,
      }),
      ...(await resolverResponsavelTx(tx, input)),
      observacao: input.observacao,
      criadoPorId: usuarioId,
  };
  return { dadosCriacao, produto, matriz, quantidade, data, revisaoSanitaria, entradaConsumo, partida };
}
export async function criarTentativaTx(
  tx: Prisma.TransactionClient,
  input: TentativaInput,
  usuarioId: number | null,
  opcoes?: { adiarAcompanhamento?: boolean },
) {
  const { dadosCriacao, matriz, data, revisaoSanitaria, entradaConsumo } =
    await prepararTentativaTx(tx, input, usuarioId);
  if (entradaConsumo) {
    const consumo = await consumirEstoqueTx(tx, entradaConsumo);
    dadosCriacao.movimentoEstoqueId = consumo.movimentoEstoqueId;
    dadosCriacao.valorProdutoAtribuido = consumo.valorProdutoAtribuido;
  }
  const criada = await tx.tentativaReprodutiva.create({ data: dadosCriacao });
  await auditar(tx, {
    entidade: "TentativaReprodutiva",
    entidadeId: criada.id,
    animalId: matriz.id,
    propriedadeId: input.propriedadeId,
    acao: "REGISTRO",
    usuarioId,
    depois: {
      ...criada,
      cienciaSanitaria: input.cienciaSanitaria === true,
      ...(input.revisaoSanitaria && revisaoSanitaria ? { revisaoSanitaria } : {}),
      quantidadeExcepcional: criada.quantidade != null && !criada.quantidade.eq(1),
      motivoQuantidadeExcepcional: input.motivoQuantidadeExcepcional ?? null,
      cienciaValidadeDesconhecida: input.cienciaValidadeDesconhecida === true,
      documentacaoExcepcional: input.documentacaoExcepcional === true,
      motivoDocumentacaoExcepcional:
        input.motivoDocumentacaoExcepcional ?? null,
      justificativaSemOrigem: input.justificativaSemOrigem ?? null,
    },
  });
  if (!opcoes?.adiarAcompanhamento) {
    await criarDemandasDoFatoTx(tx, { tentativaId: criada.id, tipoTentativa: criada.tipo, animalId: criada.animalId, propriedadeId: input.propriedadeId, data }, usuarioId);
    await reconciliarDemandasAnimalTx(tx, criada.animalId, usuarioId);
  }
  return criada;
}
export const criarTentativa = (
  input: TentativaInput,
  usuarioId: number | null,
) =>
  confirmarFato(
    input,
    usuarioId,
    "TENTATIVA_REPRODUTIVA",
    criarTentativaTx,
    (tx, id) => tx.tentativaReprodutiva.findUniqueOrThrow({ where: { id } }),
  );
async function prepararPrevisaoInicialTx(tx: Prisma.TransactionClient, propriedadeId: number,
  tentativa: { id: string; tipo: string; data: Date; idadeEmbriaoDias: number | null } | null, informada?: string | null) {
  if (!tentativa || (tentativa.tipo !== "IA" && tentativa.tipo !== "TE")) {
    return { previsaoParto: informada ? dia(informada) : null, previsaoPartoOrigem: informada ? "INFORMADA" as const : null,
      previsaoPartoDataBase: null, previsaoPartoTentativaId: null, previsaoPartoDuracaoDias: null,
      previsaoPartoIdadeEmbriaoDias: null, previsaoPartoFonteIdadeEmbriao: null };
  }
  const parametros = tentativa.tipo === "TE" ? await obterConfiguracaoPrevisaoPartoTx(tx, propriedadeId) : {};
  try {
    return calcularPrevisaoParto({ ...parametros, tentativa: { ...tentativa, tipo: tentativa.tipo } });
  } catch (e) {
    if (e instanceof RangeError) erro(e.message, "previsaoParto");
    throw e;
  }
}

function revisaoPrevisaoDG(animalId: string, propriedadeId: number, tentativaId: string | null | undefined, data: string,
  previsao: Awaited<ReturnType<typeof prepararPrevisaoInicialTx>> | null) {
  return hashDados({ animalId, propriedadeId, tentativaId, data, previsao });
}

export function preverPartoPorTentativa(animalId: string, propriedadeId: number, tentativaId: string, dataIso: string) {
  return transacaoPecuaria(async tx => {
    const data = dia(dataIso);
    await conferirMatrizTx(tx, animalId, propriedadeId, data);
    const tentativa = await tx.tentativaReprodutiva.findFirst({ where: { id: tentativaId, propriedadeId, animalId, status: "VALIDO", data: { lte: data } } });
    if (!tentativa) erro("Tentativa não pertence ao animal, sítio ou data", "tentativaId");
    const previsao = await prepararPrevisaoInicialTx(tx, propriedadeId, tentativa);
    return { ...previsao, revisaoPrevisao: revisaoPrevisaoDG(animalId, propriedadeId, tentativaId, dataIso, previsao) };
  });
}

export async function prepararAvaliacaoTx(
  tx: Prisma.TransactionClient,
  input: AvaliacaoInput,
  _usuarioId: number | null,
) {
  input = { ...input, ...resolverDecisaoIatf(input) };
  await travarAnimais(tx, [input.animalId]);
  const contexto = await prepararContextoAvaliacaoTx(tx, input);
  const data = dia(input.data);
  if (input.sexoFetal && ["NAO_AVALIADO", "NEGATIVO"].includes(input.resultado)) erro("Sexo fetal exige exame realizado com evidência de gestação", "sexoFetal");
  if ((input.resultado === "SEXAGEM" && input.finalidade && input.finalidade !== "SEXAGEM") || (input.finalidade === "SEXAGEM" && !["SEXAGEM", "INCONCLUSIVO", "NAO_AVALIADO"].includes(input.resultado)) || (input.resultado === "RECONFIRMACAO" && input.finalidade && input.finalidade !== "RECONFIRMACAO")) erro("Finalidade e conclusão incompatíveis", "finalidade");
  if (input.resultado !== "NAO_AVALIADO" && ["RECONFIRMACAO", "SEXAGEM"].includes(input.finalidade ?? "") && !input.gestacaoId)
    erro("Vincule a gestação conhecida para esta finalidade", "gestacaoId");
  await conferirMatrizTx(tx, input.animalId, input.propriedadeId, data);
  if (input.situacaoInicial) await exigirSituacaoDesconhecidaTx(tx, input.animalId);
  const tentativa = input.tentativaId
    ? await tx.tentativaReprodutiva.findFirst({
        where: {
          id: input.tentativaId,
          propriedadeId: input.propriedadeId,
          animalId: input.animalId,
          status: "VALIDO",
          data: { lte: data },
        },
      })
    : null;
  if (input.tentativaId && !tentativa)
    erro("Tentativa não pertence ao animal/data", "tentativaId");
  let gestacao = input.gestacaoId
    ? await tx.gestacaoAnimal.findFirst({
        where: {
          id: input.gestacaoId,
          animalId: input.animalId,
          status: "VALIDO",
          confirmadaEm: { lte: data },
          OR: [{ encerradaEm: null }, { encerradaEm: { gte: data } }],
        },
      })
    : null;
  if (input.gestacaoId && !gestacao)
    erro("Gestação não pertence ao animal/data", "gestacaoId");
  if (gestacao && tentativa && gestacao.tentativaId !== tentativa.id)
    erro("Gestação e tentativa divergem", "tentativaId");
  let gestacaoCriada = false;
  if (input.resultado === "POSITIVO") {
    if (!gestacao) {
      if (!tentativa && !input.motivoVinculoDesconhecido)
        erro(
          "Vincule a tentativa comprovada ou explique por que o vínculo é desconhecido",
          "motivoVinculoDesconhecido",
        );
      await conferirIntervaloGestacaoTx(tx, input.animalId, tentativa?.data ?? data, null);
      if (await tx.partoAnimal.count({ where: { animalId: input.animalId, status: "VALIDO", data: { gte: tentativa?.data ?? data } } }))
        erro("O diagnóstico aberto conflita com parto já registrado; reconcilie a cronologia antes", "data");
      gestacaoCriada = true;

    }
  }
  if (["RECONFIRMACAO", "SEXAGEM"].includes(input.resultado) && !gestacao)
    erro("Esta avaliação exige gestação conhecida", "gestacaoId");
  if (input.resultado === "NEGATIVO") {
    const conhecida = await tx.gestacaoAnimal.findFirst({
      where: {
        animalId: input.animalId,
        status: "VALIDO",
        confirmadaEm: { lte: data },
        OR: [{ encerradaEm: null }, { encerradaEm: { gt: data } }],
      },
    });
    if (conhecida)
      erro(
        "Há gestação nesta data; registre a perda ou corrija o diagnóstico antes",
        "resultado",
      );
  }
  if (input.resultado === "SEXAGEM" && !input.sexoFetal)
    erro("Informe o sexo fetal observado", "sexoFetal");
  if (input.sexoFetal && !gestacao && !gestacaoCriada)
    erro("Sexo fetal exige vínculo a gestação", "sexoFetal");
  if (input.conduta === "IATF") {
    if (input.resultado !== "NEGATIVO") erro("Indicação IATF exige avaliação vazia explícita", "resultado");
    const restricoes = await tx.restricaoReprodutiva.findMany({ where: { animalId: input.animalId, status: "VALIDO", data: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }], acoes: { has: "IATF" } } });
    if (restricoes.length) erro(`Indicação IATF bloqueada: ${restricoes.map((r) => r.motivo).join("; ")}`, "conduta");
    const alertas = await consultaAlertasSanitariosTx(tx, input.animalId, input.propriedadeId, data, "IATF");
    if (alertas.some((a) => a.efeito === "BLOQUEAR")) erro("Regra sanitária impede indicação IATF", "conduta");
    if (alertas.length && !input.cienciaSanitaria) erro("Confirme ciência dos alertas sanitários para indicar IATF", "cienciaSanitaria");
  }
  if (input.conduta === "DESCARTE") {
    if (!input.motivo) erro("Descarte exige motivo", "motivo");

  }
  if (input.retornoEm && dia(input.retornoEm) < data)
    erro("Retorno não pode anteceder a avaliação", "retornoEm");
  if (tentativa?.tipo !== "IA" && tentativa?.tipo !== "TE" && input.previsaoParto && dia(input.previsaoParto) < data)
    erro("Previsão de parto não pode anteceder o diagnóstico", "previsaoParto");
  await conferirConclusaoAptidaoTx(tx, { animalId: input.animalId, propriedadeId: input.propriedadeId, data, resultadoAptidao: input.resultadoAptidao, resultadoGestacional: input.resultado });
  const evidencia = await prepararEvidenciaAvaliacaoTx(tx, {
    ...input, data, resultado: input.resultado, gestacaoCriada, parcial: !!contexto, itensRealizados: contexto?.itens.some(i => i.estado !== "NAO_AVALIADO"), sexagemInconclusivaSemDG: !!contexto && input.finalidade === "SEXAGEM" && input.resultado === "INCONCLUSIVO",
    retornoAptidaoEm: input.retornoAptidaoEm ? dia(input.retornoAptidaoEm) : null,
    retornoEm: input.retornoEm ? dia(input.retornoEm) : null,
  });
  const necessidades = contexto ? await preverConclusoesAvaliacaoTx(tx, {
    animalId: input.animalId, propriedadeId: input.propriedadeId, data, tentativaId: tentativa?.id ?? null, gestacaoId: gestacao?.id ?? null,
    tipoExameId: evidencia.tipoExameId, versaoFormato: evidencia.tipo.versaoFormato, finalidades: evidencia.finalidades,
    resultados: evidencia.resultados, resultadoAptidao: input.resultadoAptidao, vinculos: input.vinculosConclusao ?? [],
  }) : null;
  const previsao = gestacaoCriada ? await prepararPrevisaoInicialTx(tx, input.propriedadeId, tentativa, input.previsaoParto) : null;
  if (input.revisaoPrevisao && input.revisaoPrevisao !== revisaoPrevisaoDG(input.animalId, input.propriedadeId, input.tentativaId, input.data, previsao))
    throw new RebanhoError("CONFLITO", "A previsão de parto mudou. Confira novamente o diagnóstico.", "revisaoPrevisao");
  return { data, tentativa, gestacao, gestacaoCriada, previsao, evidencia, contexto, necessidades };
}
export async function resumirPreviaAvaliacaoTx(tx: Prisma.TransactionClient, input: AvaliacaoInput, preparada: Awaited<ReturnType<typeof prepararAvaliacaoTx>>) {
  const necessidadesGeradas = preparada.gestacaoCriada ? await preverDemandasNovaGestacaoTx(tx, { animalId: input.animalId, propriedadeId: input.propriedadeId, data: preparada.data, tentativaId: preparada.tentativa?.id }) : [];
  const resumo = { exame: { tipoExameId: preparada.evidencia.tipoExameId, data: input.data, resultado: input.resultado, sexoFetal: input.sexoFetal ?? null, resultadoAptidao: input.resultadoAptidao ?? null, gestacaoCriada: preparada.gestacaoCriada, previsao: preparada.previsao },
    itens: preparada.contexto?.itens ?? [], condutas: preparada.contexto?.condutas ?? [], necessidades: preparada.necessidades ?? [], necessidadesGeradas };
  return { ...resumo, revisao: revisaoAvaliacaoContextual({ ...input, ...resolverDecisaoIatf(input) }, resumo) };
}
export function previaAvaliacaoContextual(input: AvaliacaoInput, usuarioId: number | null) {
  if (!input.avaliacaoContextual) erro("Informe o catálogo e os itens da avaliação", "avaliacaoContextual");
  const normalizado = { ...input, ...resolverDecisaoIatf(input) };
  return transacaoPecuaria(async tx => resumirPreviaAvaliacaoTx(tx, normalizado, await prepararAvaliacaoTx(tx, normalizado, usuarioId)));
}
export async function criarAvaliacaoTx(tx: Prisma.TransactionClient, input: AvaliacaoInput, usuarioId: number | null) {
  input = { ...input, ...resolverDecisaoIatf(input) };
  const preparada = await prepararAvaliacaoTx(tx, input, usuarioId);
  if (preparada.contexto) {
    const previa = await resumirPreviaAvaliacaoTx(tx, input, preparada);
    if (!input.revisaoContextual || input.revisaoContextual !== previa.revisao) throw new RebanhoError("CONFLITO", "A avaliação ou suas necessidades mudaram; revise novamente a prévia");
  }
  const { data, tentativa, gestacaoCriada } = preparada;
  let gestacao = preparada.gestacao;
  let restricaoId: string | null = null;
  if (gestacaoCriada) {
      gestacao = await tx.gestacaoAnimal.create({
        data: {
          animalId: input.animalId,
          propriedadeId: input.propriedadeId,
          tentativaId: tentativa?.id,
          inicio: tentativa?.data,
          origem: tentativa ? "MANUAL" : "DOCUMENTADA",
          confirmadaEm: data,
          ...preparada.previsao,
          criadoPorId: usuarioId,
        },
      });
  }
  if (input.sexoFetal && gestacao) {
    const posterior = await tx.avaliacaoReprodutiva.count({
      where: {
        gestacaoId: gestacao.id,
        status: "VALIDO",
        sexoFetal: { not: null },
        data: { gt: data },
      },
    });
    if (!posterior)
      gestacao = await tx.gestacaoAnimal.update({
        where: { id: gestacao.id },
        data: { sexoFetal: input.sexoFetal },
      });
  }
  if (input.conduta === "DESCARTE") {
    restricaoId = (
      await tx.restricaoReprodutiva.create({
        data: {
          animalId: input.animalId,
          propriedadeId: input.propriedadeId,
          data,
          tipo: "DESCARTE",
          motivo: input.motivo!,
          acoes: ["IA", "TE", "COBERTURA", "IATF"],
          criadoPorId: usuarioId,
        },
      })
    ).id;
  }
  // Pessoa escolhida conferida (#404): o exame guarda o vínculo e o nome do momento.
  const responsavelExame = await resolverResponsavelTx(tx, input);
  let criada = await registrarEvidenciaAvaliacaoTx(tx, {
      tipoExameId: input.tipoExameId, formatoExameHash: input.formatoExameHash, responsavel: responsavelExame.responsavel ?? undefined, responsavelUsuarioId: responsavelExame.responsavelUsuarioId, finalidade: input.finalidade, resultados: input.resultados, realizadoSemDG: input.realizadoSemDG, parcial: !!preparada.contexto, itensRealizados: preparada.contexto?.itens.some(i => i.estado !== "NAO_AVALIADO"), sexagemInconclusivaSemDG: !!preparada.contexto && input.finalidade === "SEXAGEM" && input.resultado === "INCONCLUSIVO", ...(preparada.contexto ? { contextualSnapshot: JSON.parse(JSON.stringify({ catalogoId: preparada.contexto.catalogoId, versao: preparada.contexto.versao, tipoExameId: preparada.contexto.tipoExameId, itens: preparada.contexto.itens })) } : {}),
      animalId: input.animalId,
      propriedadeId: input.propriedadeId,
      data,
      gestacaoCriada,
      restricaoId,
      resultado: input.resultado,
      tentativaId: tentativa?.id,
      gestacaoId: gestacao?.id,
      sexoFetal: input.sexoFetal,
      conduta: input.conduta,
      decisaoIatf: input.decisaoIatf,
      resultadoAptidao: input.resultadoAptidao,
      retornoAptidaoEm: input.retornoAptidaoEm ? dia(input.retornoAptidaoEm) : null,
      motivo: input.motivo ?? input.motivoVinculoDesconhecido,
      anotacaoOriginal: input.anotacaoOriginal,
      retornoEm: input.retornoEm ? dia(input.retornoEm) : null,
      observacao: input.observacao,
      criadoPorId: usuarioId,
  });
  if (preparada.contexto) {
    const { condutas } = preparada.contexto;
    const retorno = condutas.find(c => c.tipo === "RETORNO")?.retornoEm;
    await tx.interpretacaoReprodutiva.update({where:{exameId:criada.id},data:{condutasContextuais:JSON.parse(JSON.stringify(condutas)),...(retorno ? { retornoEm: dia(retorno) } : {})}});
    if (retorno) criada = { ...criada, retornoEm: dia(retorno) };
  }
  await auditar(tx, {
    entidade: "AvaliacaoReprodutiva",
    entidadeId: criada.id,
    animalId: input.animalId,
    propriedadeId: input.propriedadeId,
    acao: "REGISTRO",
    usuarioId,
    depois: { ...criada, decisaoIatf: input.decisaoIatf ?? null, cienciaSanitaria: input.cienciaSanitaria === true, ...(preparada.contexto ? { avaliacaoContextual: preparada.contexto } : {}) },
  });
  if (input.demandaAcompanhamentoId && !preparada.contexto) await vincularExameDemandaTx(tx, input.demandaAcompanhamentoId, criada.id);
  if (input.vinculosConclusao?.length) await vincularConclusoesExameTx(tx, criada.id, input.vinculosConclusao, usuarioId);
  if (gestacaoCriada && gestacao) await criarDemandasDoFatoTx(tx, { gestacaoId: gestacao.id, animalId: input.animalId, propriedadeId: input.propriedadeId, data, exameOrigemId: criada.id }, usuarioId);
  await reconciliarDemandasAnimalTx(tx, input.animalId, usuarioId);
  if (input.vinculosConclusao?.length) {
    const confirmadas = await tx.demandaAcompanhamentoReprodutivo.count({where:{id:{in:input.vinculosConclusao.map(v=>v.demandaId)},estado:"RESOLVIDA",vinculoConclusaoResolucao:{vigente:true,OR:[{resultado:{exameId:criada.id}},{interpretacao:{exameId:criada.id}}]}}});
    if(confirmadas!==input.vinculosConclusao.length) erro("As conclusões não são compatíveis com as demandas ou suas origens", "vinculosConclusao");
  }
  return criada;
}
export const criarAvaliacao = (
  input: AvaliacaoInput,
  usuarioId: number | null,
) =>
  confirmarFato(
    input,
    usuarioId,
    "AVALIACAO_REPRODUTIVA",
    criarAvaliacaoTx,
    async (tx, id) => {
      const avaliacao = await tx.avaliacaoReprodutiva.findUniqueOrThrow({ where: { id } });
      const interpretacao = await tx.interpretacaoReprodutiva.findUnique({ where: { id }, select: { decisaoIatf: true, resultadoAptidao: true, retornoAptidaoEm: true } });
      const decisaoIatf = interpretacao?.decisaoIatf === "INDICAR" ? "INDICAR" as const : interpretacao?.decisaoIatf === "NAO_INDICAR" ? "NAO_INDICAR" as const : null;
      return { ...avaliacao, decisaoIatf, resultadoAptidao: interpretacao?.resultadoAptidao ?? null, retornoAptidaoEm: interpretacao?.retornoAptidaoEm ?? null };
    },
  );
export function consultarPrevisaoAnimal(animalId: string, propriedadeId: number, dataIso: string) {
  return transacaoPecuaria(async tx => {
    const data = dia(dataIso);
    await conferirMatrizTx(tx, animalId, propriedadeId, data);
    const gestacao = await tx.gestacaoAnimal.findFirst({
      where: { animalId, status: "VALIDO", confirmadaEm: { lte: data }, OR: [{ encerradaEm: null }, { encerradaEm: { gt: data } }] },
      select: { id: true, confirmadaEm: true, tentativaId: true, previsaoParto: true,
        previsaoPartoOrigem: true, previsaoPartoDataBase: true, previsaoPartoDuracaoDias: true,
        previsaoPartoIdadeEmbriaoDias: true, previsaoPartoFonteIdadeEmbriao: true,
        tentativaBasePrevisao: { select: { tipo: true } },
        TentativaReprodutiva: { select: { tipo: true, propriedadeId: true, data: true } },
        HistoricoPrevisaoParto: { orderBy: historicoTemporal.orderBy, select: { id: true, criadoEm: true,
          previsaoAnterior: true, previsaoNova: true, motivo: true, Usuario: { select: { nome: true } } } } },
    });
    if (!gestacao) return { gestacao: null };
    const { tentativaBasePrevisao, TentativaReprodutiva, HistoricoPrevisaoParto, ...campos } = gestacao;
    const vinculada = TentativaReprodutiva?.propriedadeId === propriedadeId ? TentativaReprodutiva : null;
    const inicial = HistoricoPrevisaoParto.length ? HistoricoPrevisaoParto[0].previsaoAnterior : gestacao.previsaoParto;
    return { gestacao: { ...campos, previsaoPartoOrigem: campos.previsaoPartoOrigem ?? (inicial ? "INFORMADA" : null),
      tecnica: tentativaBasePrevisao?.tipo ?? null, tentativaData: vinculada?.data ?? null,
      tentativaTecnica: vinculada?.tipo ?? null, previsaoParto: previsaoNaData(gestacao, dataIso),
      revisoes: HistoricoPrevisaoParto.filter(r => diaIatf(r.criadoEm) <= dataIso).map(({ Usuario, ...r }) => ({ ...r, autor: Usuario?.nome ?? null })) } };
  });
}

export function consultarVinculoParto(animalId: string, propriedadeId: number, dataIso: string) {
  return transacaoPecuaria(tx => consultarVinculoPartoTx(tx, animalId, propriedadeId, dataIso));
}

// A consulta e a escrita usam a mesma fotografia do dia. Um novo parto intencional
// é diferente de um reenvio ou de outro registro que chegou após a consulta.
async function contextoDaDataPartoTx(tx: Prisma.TransactionClient, animalId: string, propriedadeId: number, data: Date) {
  const existentes = await tx.partoAnimal.findMany({
    where: { animalId, data, status: "VALIDO" },
    select: { id: true, versao: true, propriedadeId: true, gestacaoId: true, LactacaoAnimal: { select: { inicio: true } } },
    orderBy: [{ criadoEm: "desc" }, { id: "asc" }],
  });
  if (existentes.some(p => p.propriedadeId !== propriedadeId))
    erro("Confira o sítio da matriz na data do parto.", "propriedadeId");
  if (
    await tx.tentativaReprodutiva.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    })
  )
    erro(
      "Parto anterior a tentativa já registrada: revise os ciclos antes",
      "data",
    );
  const partosNaData = existentes.map(p => ({
    id: p.id, versao: p.versao, comLactacao: p.LactacaoAnimal?.inicio.getTime() === data.getTime(),
  }));
  const gestacoesEncerradas = existentes.flatMap(p => p.gestacaoId ? [p.gestacaoId] : []);
  return { partosNaData, gestacoesEncerradas, manterLactacao: partosNaData.some(p => p.comLactacao) };
}

export async function consultarVinculoPartoTx(tx: Prisma.TransactionClient, animalId: string, propriedadeId: number, dataIso: string) {
  const data = dia(dataIso);
  await conferirMatrizTx(tx, animalId, propriedadeId, data);
  const { partosNaData, gestacoesEncerradas, manterLactacao } = await contextoDaDataPartoTx(tx, animalId, propriedadeId, data);
  const contexto = (await obterContextosAnimaisNaDataTx(tx, [animalId], data)).get(animalId);
  const gestacao = await gestacaoParaPartoTx(tx, animalId, data, gestacoesEncerradas);
  const candidatas = await tentativasCompativeisPartoTx(tx, animalId, propriedadeId, data, gestacao);
  const lactacao = manterLactacao ? null : await tx.lactacaoAnimal.findFirst({ where: { animalId, encerradaEm: null },
    select: { id: true, versao: true, inicio: true, inicioHorario: true } });
  return {
    partosNaData,
    ultimoPartoEm: contexto?.ultimoParto?.propriedadeId === propriedadeId ? contexto.ultimoParto.data : null,
    lactacaoAnterior: lactacao && { ...lactacao, inicio: lactacao.inicio.toISOString().slice(0, 10) },
    situacao: contexto?.situacaoReprodutiva ?? "DESCONHECIDA",
    gestacao: gestacao && { id: gestacao.id, tentativaId: gestacao.tentativaId,
      previsaoParto: previsaoNaData(gestacao, dataIso) },
    tentativas: candidatas.filter(t => t.propriedadeId === propriedadeId),
    tentativaVinculadaForaDoSitio: candidatas.some(t => t.id === gestacao?.tentativaId && t.propriedadeId !== propriedadeId),
  };
}

async function gestacaoParaPartoTx(tx: Prisma.TransactionClient, animalId: string, data: Date, gestacoesEncerradas: string[]) {
  const gestacao = await tx.gestacaoAnimal.findFirst({
    where: { animalId, status: "VALIDO", confirmadaEm: { lte: data }, OR: [{ encerradaEm: null }, { encerradaEm: { gte: data } }] },
    select: { id: true, tentativaId: true, confirmadaEm: true, previsaoParto: true, encerradaEm: true, HistoricoPrevisaoParto: historicoTemporal },
  });
  // A gestação encerrada por um dos partos já vistos não pode ser vinculada de novo.
  if (gestacao?.encerradaEm?.getTime() === data.getTime() && gestacoesEncerradas.includes(gestacao.id)) return null;
  if (gestacao?.encerradaEm)
    erro("A gestação dessa data já tem encerramento registrado. Confira o histórico antes de registrar o parto.", "data");
  return gestacao;
}

async function tentativasCompativeisPartoTx(
  tx: Prisma.TransactionClient, animalId: string, propriedadeId: number, data: Date,
  gestacao: { tentativaId: string | null; confirmadaEm: Date } | null,
) {
  const ultimo = await tx.partoAnimal.findFirst({
    where: { animalId, status: "VALIDO", data: { lte: data } }, orderBy: { data: "desc" }, select: { data: true },
  });
  return tx.tentativaReprodutiva.findMany({
    where: {
      animalId, status: "VALIDO", data: { lt: data, gt: ultimo?.data, lte: gestacao?.confirmadaEm },
      ...(gestacao?.tentativaId ? { id: gestacao.tentativaId } : {
        propriedadeId,
        OR: [{ GestacaoAnimal: null }, { GestacaoAnimal: { status: "ANULADO" } }],
        InterpretacaoReprodutiva: { none: { exame: { status: "VALIDO", data: { lte: data }, resultados: { some: { vigente: true, campo: "CONCLUSAO_GESTACIONAL", valor: { equals: "NEGATIVO" } } } } } },
      }),
      partosConfirmados: { none: { status: "VALIDO" } },
    },
    orderBy: [{ data: "desc" }, { id: "asc" }],
    select: { id: true, propriedadeId: true, tipo: true, data: true, geneticaSnapshot: true, partidaId: true, origemMaterial: true, movimentoEstoqueId: true, tarefa: { select: { nomeSnapshot: true, execucao: { select: { protocolo: { select: { nome: true } } } } } } },
  });
}

export async function criarPartoTx(
  tx: Prisma.TransactionClient,
  input: PartoInput,
  usuarioId: number | null,
) {
  const detalhes = normalizarDetalhesParto(input, input.data);
  if(detalhes.tipo==="ABORTO"&&(input.observacao?.trim().length??0)<5)erro("Explique a observação e o contexto do aborto", "observacao");
  const data = dia(input.data),
    idsCrias = input.crias.map(c => c.animalExistenteId ?? crypto.randomUUID());
  await travarAnimais(tx, [input.animalId, ...idsCrias]);
  const matrizDoParto = await conferirMatrizTx(tx, input.animalId, input.propriedadeId, data);
  if (
    ["NATIMORTO", "ABORTO"].includes(detalhes.tipo) &&
    input.crias.some((c) => c.viva)
  )
    erro(
      "Aborto/natimorto não pode possuir cria viva; revise o tipo do parto",
      "crias",
    );
  if (["NORMAL", "DISTOCICO", "NASCIMENTO"].includes(detalhes.tipo) && !input.crias.length)
    erro("Informe as crias deste parto", "crias");
  const { partosNaData, gestacoesEncerradas, manterLactacao } =
    await contextoDaDataPartoTx(tx, input.animalId, input.propriedadeId, data);
  const conferidos = input.partosConferidosNaData ?? [];
  if (conferidos.length !== partosNaData.length || partosNaData.some((p, i) =>
    p.id !== conferidos[i].id || p.versao !== conferidos[i].versao || p.comLactacao !== conferidos[i].comLactacao))
    throw new RebanhoError("CONFLITO", "Os partos desta data mudaram. Confira a matriz antes de salvar novamente.", "partosConferidosNaData");
  if (manterLactacao && input.lactacaoAnterior)
    erro("Já há uma lactação vinculada ao parto desta data. Registre a secagem separadamente.", "lactacaoAnterior");
  const gestacao = await gestacaoParaPartoTx(tx, input.animalId, data, gestacoesEncerradas);
  if (input.previsaoPartoConferida !== undefined) {
    const vigente = gestacao && previsaoNaData(gestacao, input.data);
    if ((vigente?.toISOString().slice(0, 10) ?? null) !== input.previsaoPartoConferida)
      throw new RebanhoError("CONFLITO", "A previsão mudou. Confira novamente a data do parto.", "previsaoPartoConferida");
  }
  if (input.gestacaoId && gestacao?.id !== input.gestacaoId)
    erro("Gestação incompatível com o parto", "gestacaoId");
  if (
    !input.gestacaoId &&
    (gestacao || await tx.gestacaoAnimal.count({
      where: { animalId: input.animalId, status: "VALIDO", encerradaEm: null },
    }))
  )
    erro("Vincule a gestação em aberto ao parto", "gestacaoId");
  if (gestacao && await tx.avaliacaoReprodutiva.count({ where: { gestacaoId: gestacao.id, status: "VALIDO", data: { gt: data } } }))
    erro("O parto antecede avaliações da gestação; revise a cronologia antes", "data");
  if (input.semTentativa && (gestacao?.tentativaId || input.tentativaConfirmadaId))
    erro("Confira o vínculo com a gestação em aberto antes de continuar.", "gestacaoId");
  if (input.tentativaConfirmadaId) {
    const candidatas = await tentativasCompativeisPartoTx(tx, input.animalId, input.propriedadeId, data, gestacao);
    if (!candidatas.some(t => t.id === input.tentativaConfirmadaId))
      erro("A tentativa confirmada deixou de ser compatível. Confira a matriz, a data e o histórico.", "tentativaConfirmadaId");
  }
  const tentativaId = input.tentativaConfirmadaId ?? gestacao?.tentativaId;
  const tentativa = tentativaId ? await tx.tentativaReprodutiva.findFirst({
    where: { id: tentativaId, animalId: input.animalId, status: "VALIDO", data: { lt: data, lte: gestacao?.confirmadaEm } },
  }) : null;
  if (tentativaId && !tentativa)
    erro("Revise a tentativa que deu origem à gestação antes de registrar o parto", "gestacaoId");
  if (tentativaId && await tx.partoAnimal.findFirst({ where: { tentativaConfirmadaId: tentativaId, status: "VALIDO" } }))
    erro("A tentativa já foi usada em um parto.", "tentativaConfirmadaId");

  const declaracao = input.declaracaoId ? await tx.partoDeclarado.findFirst({
    where: { id: input.declaracaoId, animalId: input.animalId, propriedadeId: input.propriedadeId, ...declaracaoSemPartoValido },
    include: { crias: { include: { cria: true } } },
  }) : null;
  if (input.declaracaoId && (!declaracao || (declaracao.referencia && !input.data.startsWith(declaracao.referencia))))
    erro("A declaração não é compatível com a data ou já foi conciliada.", "declaracaoId");
  if (input.declaracaoVersao !== undefined && declaracao?.versao !== input.declaracaoVersao)
    erro("A declaração foi revista. Confira os dados atuais antes de conciliar.", "declaracaoId");
  if (declaracao?.crias.some(c => c.maeGeneticaDeclarada && (c.cria.maeId !== input.animalId || c.cria.maeExternaId)))
    erro("A mãe genética da ficha mudou desde a declaração. Reveja o relato antes de conciliar.", "declaracaoId");
  if (declaracao?.saldoAnterior === "INCLUIDO" && data >= matrizDoParto.dataEntrada)
    erro("Este relato consta no saldo anterior à entrada. Reveja a contagem ou a data antes de conciliar.", "declaracaoId");
  const existentes = input.crias.flatMap(c => c.animalExistenteId ? [c.animalExistenteId] : []);
  if (new Set(existentes).size !== existentes.length || existentes.some(id => !declaracao?.crias.some(c => c.animalId === id)) ||
      declaracao?.crias.some(c => !existentes.includes(c.animalId)))
    erro("Confira as crias existentes que serão conciliadas.", "crias");
  if (await tx.partoDeclarado.findFirst({
    where: { animalId: input.animalId, referencia: input.data, ...(declaracao && { id: { not: declaracao.id } }), ...declaracaoSemPartoValido },
  })) erro("Já existe uma declaração para esta data. Selecione-a para conciliar o parto.", "declaracaoId");
  type Gen = {
    id: string;
    externo: boolean;
    composicao: { racaId: string; sigla: string; fracao64: number }[];
  };
  const genetica = tentativa?.geneticaSnapshot as
    | { mae?: Gen | null; pai?: Gen | null }
    | undefined;
  const papelNoParto = await papelReprodutivoNaDataTx(tx, input.animalId, data);
  if (!tentativa && papelNoParto.estado === "CONFLITO") erro("Papel reprodutivo conflitante na data do parto; concilie o histórico antes de definir a filiação", "gestacaoId");
  // Sem tentativa comprovada e sem papel conhecido, a mãe genética permanece desconhecida.
  const receptora = tentativa ? tentativa.tipo === "TE" : papelNoParto.papel === "RECEPTORA";
  const semEvidenciaGenetica = !tentativa && (input.semTentativa || papelNoParto.estado === "DESCONHECIDO");
  const mae =
      receptora || semEvidenciaGenetica
        ? (genetica?.mae ?? null)
        : (genetica?.mae ?? (await genitorTx(tx, input.animalId, null, "F")));
  // O vínculo direto legado comprova a identidade, mas não a composição à época.
  const paiLegado: Gen | null = tentativa?.touroId
    ? { id: tentativa.touroId, externo: false, composicao: [] }
    : tentativa?.touroExternoId ? { id: tentativa.touroExternoId, externo: true, composicao: [] } : null;
  const pai = genetica?.pai === undefined ? paiLegado : genetica.pai;

  const brincos = input.crias.map(
    (c, i) => c.brinco || `PROV-${idsCrias[i].replace(/-/g, "").slice(0, 30)}`,
  );
  const brincosNovos = brincos.filter((_, i) => !input.crias[i].animalExistenteId);
  if (
    new Set(brincos.map((b) => b.toLocaleLowerCase("pt-BR"))).size !==
    brincos.length
  )
    erro("As crias precisam de identificações diferentes", "crias");
  for (const lote of [
    ...new Set(
      input.crias.flatMap((c) => (c.viva && c.loteId ? [c.loteId] : [])),
    ),
  ].sort())
    await travarLoteAtivo(tx, lote, input.propriedadeId);
  await travarBrincos(
    tx,
    brincosNovos.map((brinco) => ({
      propriedadeId: input.propriedadeId,
      brincoNormalizado: brinco.toLocaleLowerCase("pt-BR"),
    })),
  );
  for (const brinco of brincosNovos)
    if (
      await tx.animal.count({
        where: {
          brinco: { equals: brinco, mode: "insensitive" },
          localizacoes: {
            some: { propriedadeId: input.propriedadeId, ate: null },
          },
        },
      })
    )
      erro("Brinco de cria já está em uso neste sítio", "crias");
  // O parto e a decisão sobre a lactação anterior compartilham a trava e a transação.
  const lactacaoAnterior = input.lactacaoAnterior;
  if (!manterLactacao && lactacaoAnterior === null && await tx.lactacaoAnimal.count({ where: { animalId: input.animalId, encerradaEm: null } }))
    throw new RebanhoError("CONFLITO", "Uma lactação foi aberta desde a conferência; atualize os dados", "lactacaoAnterior");
  if (lactacaoAnterior) {
    const atual = await tx.lactacaoAnimal.findFirst({ where: { id: lactacaoAnterior.id, animalId: input.animalId, encerradaEm: null },
      select: { versao: true, inicio: true } });
    if (!atual || atual.versao !== lactacaoAnterior.versaoEsperada)
      throw new RebanhoError("CONFLITO", "A lactação anterior mudou ou não pertence à matriz; confira novamente", "lactacaoAnterior");
    if (atual.inicio > data) erro("A lactação anterior começa depois da data do parto", "lactacaoAnterior");
    if (lactacaoAnterior.decisao === "SECAGEM_REAL") {
      const horaParto = horarioDaFazenda(detalhes.ocorridoEm);
      if (lactacaoAnterior.data > input.data || (lactacaoAnterior.data === input.data &&
        (!lactacaoAnterior.horario || !horaParto || lactacaoAnterior.horario >= horaParto)))
        erro("A secagem deve anteceder o parto. Na mesma data, informe os dois horários em ordem cronológica", "lactacaoAnterior.data");
      await encerrarLactacaoTx(tx, lactacaoAnterior.id, lactacaoAnterior.propriedadeId ?? input.propriedadeId,
        lactacaoAnterior.data, lactacaoAnterior.motivo, usuarioId, { horario: lactacaoAnterior.horario });
    }
  }
  // O adaptador pg serializa o instante UTC sem sufixo de fuso. Garanta que o
  // PostgreSQL o interprete em UTC, inclusive perto da meia-noite da fazenda.
  if (detalhes.ocorridoEm) await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  const parto = await tx.partoAnimal.create({
    data: {
      animalId: input.animalId,
      propriedadeId: input.propriedadeId,
      data,
      gestacaoId: gestacao?.id,
      tentativaConfirmadaId: input.tentativaConfirmadaId,
      tentativaDesconhecida: input.semTentativa ?? false,
      incluidoSaldoAnterior: declaracao?.saldoAnterior === "INCLUIDO",
      ...detalhes,
      ...(await resolverResponsavelTx(tx, input)),
      observacao: input.observacao,
      criadoPorId: usuarioId,
    },
  });
  if (await tx.politicaElegibilidadeReprodutiva.count({ where: { propriedadeId: input.propriedadeId } }))
    await vincularPoliticaCicloTx(tx, { animalId: input.animalId, propriedadeId: input.propriedadeId, partoId: parto.id }, usuarioId);
  const crias = [];
  for (const [i, cria] of input.crias.entries()) {
    const filiacao = {
      maeId: mae && !mae.externo ? mae.id : null,
      maeExternaId: mae?.externo ? mae.id : null,
      paiId: pai && !pai.externo ? pai.id : null,
      paiExternoId: pai?.externo ? pai.id : null,
    };
    const existente = declaracao?.crias.find(c => c.animalId === cria.animalExistenteId);
    if (existente) {
      const ficha = existente.cria;
      const localNoNascimento = await tx.localizacaoAnimal.findFirst({
        where: { animalId: ficha.id, desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }] },
        select: { propriedadeId: true },
      });
      if (localNoNascimento && localNoNascimento.propriedadeId !== input.propriedadeId)
        erro("O sítio do parto diverge da localização da cria na data de nascimento.", "crias");
      if (!localNoNascimento) await conferirLocalMaternidade(tx, ficha.id, input.propriedadeId);
      if (!cria.viva || ficha.sexo !== cria.sexo || ficha.dataNascimento.getTime() !== data.getTime())
        erro("A cria existente tem sexo ou data de nascimento incompatível.", "crias");
      if ((existente.maeGeneticaDeclarada && mae && (mae.externo || mae.id !== input.animalId))
        || (ficha.maeId && mae && (mae.externo || ficha.maeId !== mae.id))
        || (ficha.maeExternaId && mae && (!mae.externo || ficha.maeExternaId !== mae.id))
        || (ficha.paiId && pai && (pai.externo || ficha.paiId !== pai.id))
        || (ficha.paiExternoId && pai && (!pai.externo || ficha.paiExternoId !== pai.id)))
        erro("A genética existente diverge da tentativa. Revise a filiação antes de conciliar.", "crias");
      await completarGenitoresDoVinculoTx(tx, ficha, {
        ...(mae && !ficha.maeId && !ficha.maeExternaId ? { maeId: filiacao.maeId, maeExternaId: filiacao.maeExternaId } : {}),
        ...(pai && !ficha.paiId && !ficha.paiExternoId ? { paiId: filiacao.paiId, paiExternoId: filiacao.paiExternoId } : {}),
      }, input.propriedadeId, usuarioId);
    } else if (cria.viva) {
      const animal = await tx.animal.create({
        data: {
          id: idsCrias[i],
          brinco: brincos[i],
          identificacaoProvisoria: !cria.brinco,
          codigoProvisorio: cria.brinco ? null : brincos[i],
          nome: cria.nome,
          sexo: cria.sexo,
          dataNascimento: data,
          dataEntrada: data,
          origem: "NASCIDO",
          ...filiacao,
          criadoPorId: usuarioId,
          localizacoes: {
            create: {
              propriedadeId: input.propriedadeId,
              loteId: cria.loteId,
              desde: data,
              criadoPorId: usuarioId,
            },
          },
          papeisReprodutivos: { create: { tipo: "NENHUM", inicio: data, origem: "MANUAL", criadoPorId: usuarioId } },
          destinos: {
            create: {
              aptidao: cria.aptidao,
              desde: data,
              criadoPorId: usuarioId,
            },
          },
        },
      });
      await sincronizarLocalizacoesBezerreiroTx(tx, [animal.id], usuarioId, [], "INICIAIS");
      const racas = new Map(
        [...(mae?.composicao ?? []), ...(pai?.composicao ?? [])].map((r) => [
          r.sigla,
          r.racaId,
        ]),
      );
      const composicao = calcularComposicaoFilho(
        mae?.composicao ?? [],
        pai?.composicao ?? [],
      );
      if (composicao.length)
        await tx.composicaoRacial.createMany({
          data: composicao.map((c) => ({
            animalId: animal.id,
            racaId: racas.get(c.sigla)!,
            fracao64: c.fracao64,
            fracaoCalculada64: c.fracao64,
            origem: "CALCULADA",
            criadoPorId: usuarioId,
          })),
        });
      await auditar(tx, {
        entidade: "Animal",
        entidadeId: animal.id,
        animalId: animal.id,
        propriedadeId: input.propriedadeId,
        acao: "NASCIMENTO_POR_PARTO",
        usuarioId,
        depois: { partoId: parto.id, ...animal },
      });
    }
    const destinoExistente = existente && await tx.finalidadeAnimal.findFirst({
      where: { animalId: existente.animalId, desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }] },
      select: { aptidao: true },
    });
    const criaSalva = await tx.criaParto.create({
        data: {
          partoId: parto.id,
          animalId: cria.viva ? idsCrias[i] : null,
          fichaPreexistente: !!existente,
          viva: cria.viva,
          sexo: cria.sexo,
          aptidao: existente ? destinoExistente?.aptidao ?? null : cria.aptidao,
          ordem: i + 1,
          filiacaoSnapshot: json({
            ...filiacao,
            tentativaId: tentativa?.propriedadeId === input.propriedadeId ? tentativa.id : null,
            receptoraId: receptora ? input.animalId : null,
            brincoInformado: existente ? existente.cria.brinco : cria.brinco ?? null,
            nomeInformado: existente ? existente.cria.nome : cria.nome ?? null,
            pesoKg: cria.pesoKg ?? null,
          }),
        },
      });
    crias.push(criaSalva);
    if (cria.viva && cria.pesoKg != null) await aplicarPesoPartoTx(tx, parto, { acao: "REGISTRAR", data: input.data, pesoKg: cria.pesoKg }, usuarioId, criaSalva);
  }
  if (declaracao) {
    await tx.partoDeclarado.update({ where: { id: declaracao.id }, data: { partoId: parto.id, versao: { increment: 1 } } });
    await auditar(tx, { entidade: "PartoDeclarado", entidadeId: declaracao.id, animalId: input.animalId,
      propriedadeId: input.propriedadeId, acao: "CONCILIACAO", usuarioId, depois: { partoId: parto.id } });
  }
  if (gestacao)
    await tx.gestacaoAnimal.update({
      where: { id: gestacao.id },
      data: { encerradaEm: data, tipoEncerramento: "PARTO", motivoEncerramento: `PARTO_${detalhes.tipo}` },
    });
  if (!manterLactacao) {
    await aplicarLactacaoPartoTx(tx, parto, input.propriedadeId, input.iniciarLactacao, usuarioId,
      lactacaoAnterior?.decisao === "SEM_PERIODO_SECO" ? lactacaoAnterior.motivo : undefined);
  }
  await aplicarRetencaoPartoTx(tx, parto, input, usuarioId);
  await aplicarPesoPartoTx(tx, parto, input.pesoMatriz, usuarioId);
  await aplicarEscorePartoTx(tx, parto, input.escoreMatriz?.acao === "REGISTRAR" && input.escoreMatriz.escalaMin === undefined ? { ...input.escoreMatriz, data: parto.data.toISOString().slice(0, 10) } : input.escoreMatriz, usuarioId);
  await reconciliarDemandasAnimalTx(tx, input.animalId, usuarioId);
  await auditar(tx, {
    entidade: "PartoAnimal",
    entidadeId: parto.id,
    animalId: input.animalId,
    propriedadeId: input.propriedadeId,
    acao: "REGISTRO",
    usuarioId,
    depois: { parto, crias, ...(lactacaoAnterior ? { lactacaoAnterior } : {}),
      ...(partosNaData.length ? { partosConferidosNaData: partosNaData } : {}) },
  });
  return lerPartoTx(tx, parto.id);
}
export const criarParto = (input: PartoInput, usuarioId: number | null) =>
  confirmarFato(input, usuarioId, "PARTO", (tx, dados, autor) => {
    if (!dados.tentativaConfirmadaId && !dados.semTentativa && !dados.gestacaoId)
      erro("Confirme uma tentativa ou escolha registrar o parto sem tentativa.", "tentativaConfirmadaId");
    return criarPartoTx(tx, dados, autor);
  }, lerPartoTx);
// Sempre depois de travar a matriz. Uma data retroativa não muda o estado atual.
async function exigirSituacaoDesconhecidaTx(tx: Prisma.TransactionClient, animalId: string) {
  const atual = await obterEstadoReprodutivoTx(tx, animalId, hojeFazendaDate());
  if (atual.situacao !== "DESCONHECIDA")
    erro("Só é possível registrar a situação inicial de uma matriz com situação reprodutiva desconhecida.", "animalId");
}

export async function criarSituacaoInicial(
  input: z.infer<typeof situacaoInicialSchema>,
  usuarioId: number | null,
) {
  return confirmarFato(
    input,
    usuarioId,
    "SITUACAO_INICIAL",
    async (tx) => {
      await travarAnimais(tx, [input.animalId]);
      const animal = await conferirMatrizTx(
        tx,
        input.animalId,
        input.propriedadeId,
        dia(input.data),
      );
      if (input.classeReprodutiva === "NOVILHA") {
        const referencia = dia(input.data);
        const [partos, iniciais] = await Promise.all([
          tx.partoAnimal.findMany({ where: { animalId: input.animalId, status: "VALIDO", data: { lte: referencia } } }),
          tx.situacaoInicialReprodutiva.findMany({ where: { animalId: input.animalId, status: "VALIDO", data: { lte: referencia } } }),
        ]);
        const classe = resolverClasseReprodutiva({ referencia, dataEntrada: animal.dataEntrada, partosAntesDaEntrada: animal.partosAntesDaEntrada, partos,
          iniciais: [...iniciais, { id: "NOVA_DECLARACAO", data: referencia, criadoEm: new Date(), status: "VALIDO", classeReprodutiva: input.classeReprodutiva }] });
        if (classe.conflito) erro("Nuliparidade incompatível com o histórico comprovado; reconcilie as evidências", "classeReprodutiva");
      }
      await exigirSituacaoDesconhecidaTx(tx, input.animalId);
      const { chave: _chave, data, aptaDesde, ...resto } = input;
      const fato = await tx.situacaoInicialReprodutiva.create({
        data: {
          ...resto,
          data: dia(data),
          aptaDesde: aptaDesde ? dia(aptaDesde) : null,
          criadoPorId: usuarioId,
        },
      });
      await auditar(tx, {
        entidade: "SituacaoInicialReprodutiva",
        entidadeId: fato.id,
        animalId: input.animalId,
        propriedadeId: input.propriedadeId,
        acao: "REGISTRO",
        usuarioId,
        depois: fato,
      });
      return fato;
    },
    (tx, id) =>
      tx.situacaoInicialReprodutiva.findUniqueOrThrow({ where: { id } }),
  );
}
export async function criarRestricao(
  input: z.infer<typeof restricaoSchema>,
  usuarioId: number | null,
) {
  return confirmarFato(
    input,
    usuarioId,
    "RESTRICAO_REPRODUTIVA",
    async (tx) => {
      await conferirMatrizTx(
        tx,
        input.animalId,
        input.propriedadeId,
        dia(input.data),
      );
      if (input.ate && dia(input.ate) < dia(input.data))
        erro("Fim antecede início da restrição", "ate");
      const { chave: _chave, data, ate, ...resto } = input;
      const fato = await tx.restricaoReprodutiva.create({
        data: {
          ...resto,
          data: dia(data),
          ate: ate ? dia(ate) : null,
          criadoPorId: usuarioId,
        },
      });
      await auditar(tx, {
        entidade: "RestricaoReprodutiva",
        entidadeId: fato.id,
        animalId: input.animalId,
        propriedadeId: input.propriedadeId,
        acao: "REGISTRO",
        usuarioId,
        depois: fato,
      });
      return fato;
    },
    (tx, id) => tx.restricaoReprodutiva.findUniqueOrThrow({ where: { id } }),
  );
}
export async function registrarPerda(
  input: z.infer<typeof perdaSchema>,
  usuarioId: number | null,
) {
  return confirmarFato(
    input,
    usuarioId,
    "PERDA_GESTACAO",
    async (tx) => {
      await conferirMatrizTx(
        tx,
        input.animalId,
        input.propriedadeId,
        dia(input.data),
      );
      const g = await tx.gestacaoAnimal.findFirst({
        where: {
          id: input.gestacaoId,
          animalId: input.animalId,
          status: "VALIDO",
          encerradaEm: null,
          confirmadaEm: { lte: dia(input.data) },
        },
      });
      if (!g)
        erro(
          "Gestação não está aberta ou data antecede confirmação",
          "gestacaoId",
        );
      if (await tx.avaliacaoReprodutiva.count({ where: { gestacaoId: g.id, status: "VALIDO", data: { gt: dia(input.data) } } }))
        erro("Perda antecede avaliações vinculadas; revise a cronologia antes", "data");
      const fato = await tx.gestacaoAnimal.update({
        where: { id: g.id },
        data: {
          encerradaEm: dia(input.data),
          motivoEncerramento: input.motivo,
          tipoEncerramento: "PERDA",
          causaClinica: input.causaClinica ? json(input.causaClinica) : Prisma.DbNull,
        },
      });
      await reconciliarDemandasAnimalTx(tx, input.animalId, usuarioId);
      await auditar(tx, {
        entidade: "GestacaoAnimal",
        entidadeId: g.id,
        animalId: input.animalId,
        propriedadeId: input.propriedadeId,
        acao: "PERDA",
        usuarioId,
        antes: g,
        depois: fato,
      });
      return fato;
    },
    (tx, id) => tx.gestacaoAnimal.findUniqueOrThrow({ where: { id } }),
  );
}
export async function encerrarRestricao(
  id: string,
  propriedadeId: number,
  data: string,
  motivo: string,
  usuarioId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    const antes = await tx.restricaoReprodutiva.findFirst({
      where: { id, propriedadeId, status: "VALIDO" },
    });
    if (!antes)
      throw new RebanhoError(
        "NAO_ENCONTRADO",
        "Restrição não encontrada neste sítio",
      );
    await travarAnimais(tx, [antes.animalId]);
    const fim = dia(data);
    await conferirMatrizTx(tx, antes.animalId, propriedadeId, fim);
    const hoje = hojeFazendaDate();
    if (fim < antes.data) erro("O encerramento não pode anteceder o início da restrição", "data");
    if (antes.ate && antes.ate <= hoje) erro("Restrição já encerrada", "data");
    if (antes.ate && fim > hoje) erro("Informe uma data até hoje para antecipar o encerramento", "data");
    const fato = await tx.restricaoReprodutiva.update({
      where: { id },
      data: { ate: fim, motivoEncerramento: motivo },
    });
    await auditar(tx, {
      entidade: "RestricaoReprodutiva",
      entidadeId: id,
      animalId: antes.animalId,
      propriedadeId,
      acao: "ENCERRAMENTO",
      usuarioId,
      antes,
      depois: fato,
    });
    return fato;
  });
}
export async function encerrarLactacao(
  id: string, propriedadeId: number, data: string, motivo: string, usuarioId: number | null,
  opcoes: { chave?: string; pesoSecagem?: PesoSecagemInput; horario?: string | null } = {},
) {
  return transacaoPecuaria(tx => encerrarLactacaoTx(tx, id, propriedadeId, data, motivo, usuarioId, opcoes));
}

export async function encerrarLactacaoTx(
  tx: Prisma.TransactionClient, id: string, propriedadeId: number, data: string, motivo: string, usuarioId: number | null,
  opcoes: Parameters<typeof encerrarLactacao>[5] = {},
) {
  // O escopo da secagem é a localização da matriz no dia do procedimento.
  const referencia = await tx.lactacaoAnimal.findFirst({ where: { id }, select: { animalId: true } });
  if (!referencia) throw new RebanhoError("NAO_ENCONTRADO", "Lactação não encontrada neste sítio");
  await travarAnimais(tx, [referencia.animalId]);
  if (opcoes.pesoSecagem && opcoes.pesoSecagem.acao !== "NAO_INFORMAR") {
    if (!opcoes.chave) erro("Peso na secagem exige chave de reenvio", "chave");
    await exigirAutorRealSecagemTx(tx, usuarioId);
  }
  const executar = async () => {
    // O encerramento/versão pode ter mudado enquanto aguardávamos a trava do animal.
    const antes = await tx.lactacaoAnimal.findFirst({ where: { id, encerradaEm: null } });
    if (!antes) throw new RebanhoError("CONFLITO", "Lactação já encerrada ou alterada; atualize o histórico");
    await conferirMatrizTx(tx, antes.animalId, propriedadeId, dia(data));
    if (dia(data) < antes.inicio) erro("Encerramento antecede início", "data");
    conferirHorasLactacao(antes.inicio, antes.inicioHorario, dia(data), opcoes.horario);
    await conferirLactacaoComProducaoTx(tx, antes.animalId, id, antes.inicio, dia(data), opcoes.horario, antes.inicioHorario);
    const fato = await tx.lactacaoAnimal.update({
      where: { id, versao: antes.versao, encerradaEm: null },
      data: { encerradaEm: dia(data), encerramentoHorario: opcoes.horario ?? null, encerramentoPropriedadeId: propriedadeId,
        motivoEncerramento: motivo, versao: { increment: 1 } },
    });
    await aplicarPesoSecagemTx(tx, fato, opcoes.pesoSecagem, usuarioId, propriedadeId, motivo);
    await auditar(tx, { entidade: "LactacaoAnimal", entidadeId: id, animalId: antes.animalId, propriedadeId,
      acao: "ENCERRAMENTO", usuarioId, antes: lactacaoNoEscopo(antes, propriedadeId), depois: lactacaoNoEscopo(fato, propriedadeId) });
    await reconciliarAvisoSecagemAnimalTx(tx, antes.animalId, usuarioId);
    return lerLactacaoComPesoSecagemTx(tx, id, propriedadeId);
  };
  return opcoes.chave ? operacaoIdempotenteTx(tx, { id, propriedadeId, data, motivo, ...opcoes, chave: opcoes.chave }, usuarioId, "ENCERRAMENTO_LACTACAO", executar) : executar();
}

export async function configurarRegraSanitaria(
  input: z.infer<typeof regraSanitariaSchema>,
  usuarioId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    if (!(await tx.doenca.findUnique({ where: { id: input.doencaId } })))
      erro("Doença não encontrada", "doencaId");
    const antes = await tx.regraSanitariaReprodutiva.findUnique({
      where: {
        propriedadeId_doencaId_acao: {
          propriedadeId: input.propriedadeId,
          doencaId: input.doencaId,
          acao: input.acao,
        },
      },
    });
    const fato = await tx.regraSanitariaReprodutiva.upsert({
      where: {
        propriedadeId_doencaId_acao: {
          propriedadeId: input.propriedadeId,
          doencaId: input.doencaId,
          acao: input.acao,
        },
      },
      create: { ...input, criadoPorId: usuarioId },
      update: input,
    });
    await auditar(tx, {
      entidade: "RegraSanitariaReprodutiva",
      entidadeId: fato.id,
      propriedadeId: input.propriedadeId,
      acao: "CONFIGURACAO",
      usuarioId,
      antes,
      depois: fato,
    });
    return fato;
  });
}
export async function criarExposicao(
  input: z.infer<typeof exposicaoSchema>,
  usuarioId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    const localizacoes = await tx.localizacaoAnimal.findMany({
      where: {
        loteId: input.loteId,
        propriedadeId: input.propriedadeId,
        desde: { lte: input.fim ? dia(input.fim) : hojeFazendaDate() },
        OR: [{ ate: null }, { ate: { gt: dia(input.inicio) } }],
      },
    });
    const matrizes = await tx.animal.findMany({
      where: { id: { in: localizacoes.map((l) => l.animalId) }, sexo: "F" },
    });
    await travarAnimais(tx, [
      ...matrizes.map((a) => a.id),
      ...(input.touroId ? [input.touroId] : []),
    ]);
    await travarLoteAtivo(tx, input.loteId, input.propriedadeId);
    return operacaoIdempotenteTx(
      tx,
      input,
      usuarioId,
      "EXPOSICAO_TOURO",
      async () => {
        const pai = await genitorTx(
          tx,
          input.touroId,
          input.touroExternoId,
          "M",
        );
        if (!pai) erro("Informe o touro da exposição", "touroId");
        if (
          dia(input.inicio) > hojeFazendaDate() ||
          (input.fim &&
            (dia(input.fim) < dia(input.inicio) ||
              dia(input.fim) > hojeFazendaDate()))
        )
          erro("Intervalo inválido", "inicio");
        const e = await tx.exposicaoTouro.create({
          data: {
            referenciaExterna: `MANUAL:${input.chave}`,
            propriedadeId: input.propriedadeId,
            loteId: input.loteId,
            touroId: input.touroId,
            touroExternoId: input.touroExternoId,
            inicio: dia(input.inicio),
            fim: input.fim ? dia(input.fim) : null,
            observacao: input.observacao,
            criadoPorId: usuarioId,
          },
        });
        for (const a of matrizes) {
          const local = localizacoes.filter((l) => l.animalId === a.id);
          for (const l of local) {
            const inicio = l.desde > e.inicio ? l.desde : e.inicio,
              fim = l.ate && (!e.fim || l.ate < e.fim) ? l.ate : e.fim;
            if (fim && fim <= inicio) continue;
            await tx.participacaoExposicao.create({
              data: { exposicaoId: e.id, animalId: a.id, inicio, fim },
            });
          }
        }
        await auditar(tx, {
          entidade: "ExposicaoTouro",
          entidadeId: e.id,
          propriedadeId: input.propriedadeId,
          acao: "REGISTRO",
          usuarioId,
          depois: e,
        });
        return e;
      },
    );
  });
}
// Somente o recorte necessário à ficha. O snapshot integral da auditoria é interno.
const resumoReversao = z.object({
  avaliacaoId: z.string().uuid(),
  novaAvaliacaoId: z.string().uuid().nullable(),
  situacaoDepois: z.string(),
  motivo: z.string(),
  justificativa: z.string(),
});

async function reversoesDaFicha(animalId: string, propriedadeId: number | null, gestacoes: string[]) {
  if (!gestacoes.length) return [];
  const registros = await prisma.auditoriaPecuaria.findMany({
    where: {
      animalId, ...(propriedadeId == null ? {} : { propriedadeId }),
      entidade: "GestacaoAnimal", entidadeId: { in: gestacoes }, acao: "REVERSAO_GESTACAO",
    },
    select: { entidadeId: true, em: true, usuarioId: true, depois: true },
  });
  const diaLocal = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
  return registros.flatMap(r => {
    const resumo = resumoReversao.safeParse(r.depois);
    return resumo.success ? [{
      ...resumo.data, gestacaoId: r.entidadeId, data: diaLocal.format(r.em),
      criadoEm: r.em, criadoPorId: r.usuarioId,
    }] : [];
  });
}

export async function listarMatrizesProgramacao(propriedadeId: number | null) {
  const hoje = hojeFazendaDate();
  const vigencia = { OR: [{ ate: null }, { ate: { gt: hoje } }] };
  const animais = await prisma.animal.findMany({
    where: {
      sexo: "F",
      ...(propriedadeId == null ? {} : { localizacoes: { some: { propriedadeId, desde: { lte: hoje }, ...vigencia } } }),
    },
    select: {
      id: true, brinco: true, nome: true,
      // As restrições acompanham a matriz mesmo depois de uma transferência.
      _count: { select: { RestricaoReprodutiva: { where: { status: "VALIDO", data: { lte: hoje }, ...vigencia } } } },
    },
    orderBy: { brinco: "asc" },
  });
  return animais.map(({ id, brinco, nome, _count }) => ({
    animalId: id, brinco, nome, temRestricao: _count.RestricaoReprodutiva > 0,
  }));
}

export function listarRegrasSanitarias(propriedadeId: number | null) {
  return prisma.regraSanitariaReprodutiva.findMany({ where: propriedadeId == null ? {} : { propriedadeId } });
}

// O sítio é o da matriz hoje. Uma gestação iniciada antes da transferência
// continua válida. A confirmação e a previsão seguem a mesma projeção da ficha.
export async function listarPartosPrevistos(propriedadeId: number) {
  const hoje = hojeFazendaDate();
  const candidatas = await prisma.animal.findMany({
    where: {
      sexo: "F",
      localizacoes: { some: { propriedadeId, desde: { lte: hoje }, OR: [{ ate: null }, { ate: { gt: hoje } }] } },
      GestacaoAnimal: { some: { status: "VALIDO", confirmadaEm: { lte: hoje }, OR: [{ encerradaEm: null }, { encerradaEm: { gt: hoje } }] } },
    },
    select: { id: true, brinco: true, nome: true },
    orderBy: { brinco: "asc" },
  });
  const estados = await obterEstadosReprodutivosTx(prisma, candidatas.map(a => a.id), hoje);
  const animais = candidatas.flatMap(({ id: animalId, brinco, nome }) => {
    const estado = estados.get(animalId);
    if (estado?.situacao !== "GESTANTE" || !estado.gestacao) return [];
    const { id, status, encerradaEm, previsaoParto } = estado.gestacao;
    return [{ animalId, brinco, nome, situacao: estado.situacao, gestacao: { id, status, encerradaEm, previsaoParto } }];
  });
  return { animais };
}

function listarAnimaisPainel(hoje: Date, propriedadeId: number | null, animalId?: string) {
  return prisma.animal.findMany({
    where: {
      sexo: "F",
      ...(animalId ? { id: animalId } : {}),
      ...(propriedadeId == null
        ? {}
        : { localizacoes: { some: { propriedadeId, desde: { lte: hoje }, OR: [{ ate: null }, { ate: { gt: hoje } }] } } }),
    },
    select: {
      id: true,
      brinco: true,
      nome: true,
      partosAntesDaEntrada: true,
      localizacoes: { where: { ate: null }, take: 1, select: { propriedadeId: true } },
      _count: { select: {
        partos: { where: { status: "VALIDO", incluidoSaldoAnterior: true } },
        execucaoProtocolos: { where: { protocolo: { tipo: "REPRODUTIVO" } } },
        ParticipacaoExposicao: true,
        ciclosElegibilidade: true,
        papeisReprodutivos: { where: { revogadoEm: null, tipo: { in: ["RECEPTORA", "DOADORA"] } } },
        GestacaoAnimal: { where: { status: "VALIDO" } },
      } },
    },
    orderBy: { brinco: "asc" },
  });
}

// Sinal conservador para a triagem de crescimento, inclusive após transferência.
// A presença de fatos não declara aptidão.
function temHistorico(animal: { _count: Record<string, number> }, estado: {
  partos: number; ultimaTentativa: unknown; avaliacoes: unknown[];
  resumoAcompanhamento: { referencia: unknown }; restricoes: unknown[];
}) {
  return estado.partos > 0 || !!estado.ultimaTentativa || estado.avaliacoes.length > 0
    || !!estado.resumoAcompanhamento.referencia || estado.restricoes.length > 0
    || Object.values(animal._count).some(total => total > 0);
}

// A fila não precisa de anexos, crias, custos, evidências de exames nem das
// linhas históricas do painel. A projeção de cada matriz continua a mesma.
export async function consultarMatrizesManejo(propriedadeId: number) {
  const hoje = hojeFazendaDate();
  const [animais, avaliacoes] = await Promise.all([
    listarAnimaisPainel(hoje, propriedadeId),
    prisma.avaliacaoReprodutiva.findMany({
      where: { propriedadeId, status: "VALIDO", data: { lte: hoje } },
      select: { animalId: true, data: true, status: true },
    }),
  ]);
  const { estados, temporais } = await obterEstadosComContextoTx(prisma, animais.map(a => a.id), hoje);
  return {
    animais: animais.map(a => {
      const estado = estados.get(a.id)!;
      return {
        animalId: a.id, situacao: estado.situacao, partos: estado.partos, tentativasCiclo: estado.tentativasCiclo,
        temHistoricoReprodutivo: temHistorico(a, estado),
        ultimaTentativa: estado.ultimaTentativa ? { data: estado.ultimaTentativa.data } : null,
        gestacao: estado.gestacao ? { id: estado.gestacao.id } : null,
        resumoAcompanhamento: { referencia: estado.resumoAcompanhamento.referencia?.tipo ?? null },
        restricoes: estado.restricoes.map((r: { id: string }) => ({ id: r.id })),
        pendenciasContexto: temporais.get(a.id)?.pendencias ?? [],
      };
    }),
    avaliacoes,
  };
}

export async function painelReproducao(
  propriedadeId: number | null,
  animalId?: string,
) {
  const hoje = hojeFazendaDate();
  const scope = propriedadeId == null ? {} : { propriedadeId };
  const fatos = { ...scope, ...(animalId ? { animalId } : {}) };
  const [
    animais,
    tentativas,
    avaliacoes,
    partos,
    restricoes,
    gestacoes,
    situacoesIniciais,
    lactacoes,
    regrasSanitarias,
    exposicoes,
  ] = await Promise.all([
    listarAnimaisPainel(hoje, propriedadeId, animalId),
    listarTentativasPainel(propriedadeId, animalId),
    prisma.avaliacaoReprodutiva.findMany({
      where: fatos,
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
    }),
    prisma.partoAnimal.findMany({ where: fatos, orderBy: { data: "desc" }, include: {
      GestacaoAnimal: { select: { previsaoParto: true, HistoricoPrevisaoParto: historicoTemporal } },
      ocorrenciasRetencaoPlacenta: { include: { doenca: { select: { id: true, nome: true } } } },
      vinculosPesagem: { include: { pesagem: true }, orderBy: { criadoEm: "asc" } },
      examesPosParto: { include: { resultados: { where: { vigente: true } } }, orderBy: { data: "desc" } },
    } }),
    prisma.restricaoReprodutiva.findMany({
      where: fatos,
      orderBy: { data: "desc" },
    }),
    prisma.gestacaoAnimal.findMany({
      where: fatos,
      orderBy: { confirmadaEm: "desc" },
    }),
    prisma.situacaoInicialReprodutiva.findMany({
      where: fatos,
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
    }),
    prisma.lactacaoAnimal.findMany({
      where: propriedadeId == null ? fatos : {
        ...(animalId ? { animalId } : {}),
        OR: [{ propriedadeId }, { encerramentoPropriedadeId: propriedadeId },
          { encerradaEm: null, Animal: { localizacoes: { some: { propriedadeId, desde: { lte: hoje },
            OR: [{ ate: null }, { ate: { gt: hoje } }] } } } }],
      },
      orderBy: { inicio: "desc" },
      include: { vinculosPesagemSecagem: { include: { pesagem: true }, orderBy: { criadoEm: "asc" } } },
    }),
    listarRegrasSanitarias(propriedadeId),
    prisma.exposicaoTouro.findMany({
      where: scope,
      orderBy: { inicio: "desc" },
    }),
  ]);
  // A matriz transferida continua identificável pelo fato do sítio de origem.
  // Não ampliar a população atual nem consultar sua localização de destino.
  const identidadePorAnimal = new Map(animais.map(({ id, brinco, nome }) => [id, { id, brinco, nome }]));
  const idsHistoricos = new Set<string>();
  for (const eventos of [tentativas, avaliacoes, partos, restricoes, gestacoes, situacoesIniciais]) {
    for (const evento of eventos) {
      if (!identidadePorAnimal.has(evento.animalId)) idsHistoricos.add(evento.animalId);
    }
  }
  const identidadesHistoricas = idsHistoricos.size ? await prisma.animal.findMany({
    where: { id: { in: [...idsHistoricos] } },
    select: { id: true, brinco: true, nome: true },
  }) : [];
  for (const identidade of identidadesHistoricas) identidadePorAnimal.set(identidade.id, identidade);
  const tentativasNoEscopo = new Set(tentativas.map(t => t.id));
  const tentativaPorGestacao = new Map(gestacoes.map(g => [g.id, g.tentativaId]));
  const contagensDeclaradas = animais.length ? await prisma.partoDeclarado.groupBy({
    by: ["animalId", "saldoAnterior"], where: { animalId: { in: animais.map(a => a.id) }, ...declaracaoSemPartoValido },
    _count: { _all: true },
  }) : [];
  const declaradosPorAnimal = new Map<string, Map<string, number>>();
  for (const linha of contagensDeclaradas) {
    const saldo = declaradosPorAnimal.get(linha.animalId) ?? new Map<string, number>();
    saldo.set(linha.saldoAnterior, linha._count._all);
    declaradosPorAnimal.set(linha.animalId, saldo);
  }
  const { estados, temporais } = await obterEstadosComContextoTx(prisma, animais.map(a => a.id), hoje);
  if (
    animalId &&
    !animais.length &&
    !tentativas.length &&
    !partos.length &&
    !avaliacoes.length &&
    !gestacoes.length
  ) {
    // A consulta individual também atende a ficha histórica. Ausência na
    // população atual não torna inexistente uma matriz que passou pelo sítio.
    const identidadeHistorica = await prisma.animal.findFirst({
      where: { id: animalId, sexo: "F", ...(propriedadeId == null ? {} : {
        localizacoes: { some: { propriedadeId, desde: { lte: hoje } } },
      }) },
      select: { id: true },
    });
    if (!identidadeHistorica) throw new RebanhoError(
      "NAO_ENCONTRADO",
      "Animal não encontrado neste sítio",
    );
  }
  const idsPartos = partos.map((p) => p.id),
    idsExposicoes = exposicoes.map((e) => e.id);
  const [crias, participacoesExposicao, historicosPrevisao, periodosReprodutivos, locaisExposicoes, evidencias] = await Promise.all([
    idsPartos.length ? prisma.criaParto.findMany({ where: { partoId: { in: idsPartos } } }) : [],
    idsExposicoes.length ? prisma.participacaoExposicao.findMany({
      where: { exposicaoId: { in: idsExposicoes }, ...(animalId ? { animalId } : {}) },
    }) : [],
    gestacoes.length ? prisma.historicoPrevisaoParto.findMany({
      where: { gestacaoId: { in: gestacoes.map(g => g.id) } },
      orderBy: { criadoEm: "desc" },
    }) : [],
    prisma.periodoReprodutivoAnimal.findMany({ where: fatos, orderBy: { inicio: "desc" } }),
    exposicoes.length ? prisma.localizacaoAnimal.findMany({
      where: { ...fatos, loteId: { in: [...new Set(exposicoes.map(e => e.loteId))] }, animal: { sexo: "F" } },
      select: { id: true, loteId: true, propriedadeId: true, animalId: true, desde: true, ate: true },
    }) : [],
    avaliacoes.length ? prisma.interpretacaoReprodutiva.findMany({
      where: { id: { in: avaliacoes.map(a => a.id) } },
      select: { id: true, decisaoIatf:true, resultadoAptidao:true, retornoAptidaoEm:true, exame: { select: { id:true, tipoExameId:true, finalidades:true, finalidadePrincipal:true, realizacao:true, responsavel:true, formatoSnapshot:true, resultados:{ where:{vigente:true}, select:{campo:true,valor:true,unidade:true} } } } },
    }) : [],
  ]);
  const idsCrias = crias.flatMap(c => c.animalId ? [c.animalId] : []);
  const animaisCrias = idsCrias.length ? await prisma.animal.findMany({
    where: { id: { in: idsCrias } },
    select: { id: true, brinco: true, nome: true, identificacaoProvisoria: true, codigoProvisorio: true },
  }) : [];
  const criaPorId = new Map(animaisCrias.map(a => [a.id, a]));
  const criasPorParto = agruparPor(crias, c => c.partoId);
  const historicoPorGestacao = agruparPor(historicosPrevisao, h => h.gestacaoId);
  const locaisPorLote = agruparPor(locaisExposicoes, l => l.loteId);
  const participacoesPorExposicao = agruparPor(participacoesExposicao, p => p.exposicaoId);
  const examesPorAvaliacao = new Map(evidencias.map(e => [e.id, e.exame]));
  const decisoesPorAvaliacao = new Map(evidencias.map(e => [e.id, e]));
  let marcos:ReturnType<typeof construirMarcosReprodutivos>|null=null;
  if(animalId&&propriedadeId!=null&&estados.has(animalId)){
    const elegibilidade=await carregarDadosElegibilidadeTx(prisma,[animalId],hoje);
    const provas=await prisma.exameAnimal.findMany({where:{animalId,status:"VALIDO",realizacao:"REALIZADO",data:{lte:hoje},interpretacao:{isNot:null}},include:{interpretacao:true,resultados:{where:{vigente:true,campo:"CONCLUSAO_GESTACIONAL"}}}});
    const dados={elegibilidade,identificacoes:animais,evidencias:provas.flatMap(e=>e.interpretacao?[{id:e.id,animalId,data:e.data,status:e.status,tentativaId:e.interpretacao.tentativaId,gestacaoId:e.interpretacao.gestacaoId,resultado:typeof e.resultados[0]?.valor==="string"?e.resultados[0].valor:"INCONCLUSIVO",fonte:"EXAME_INTERPRETADO" as const}]:[])};
    const filtros={propriedadeId,inicio:textoDataMaisAntiga(elegibilidade,hoje),fim:hoje.toISOString().slice(0,10),corte:hoje.toISOString().slice(0,10),deslocamentoTeDias:7};
    marcos=construirMarcosReprodutivos(construirDadosAcompanhamento(dados,filtros),animalId,estados.get(animalId)!.situacao,filtros.corte);
  }

  return {
    marcos,
    identidadesHistoricas,
    animais: animais.map((a) => {
      const estado = estados.get(a.id)!;
      const declarados = declaradosPorAnimal.get(a.id);
      return {
        animalId: a.id, brinco: a.brinco, nome: a.nome, propriedadeId: a.localizacoes?.[0]?.propriedadeId ?? propriedadeId,
        contextoTemporal: temporais.get(a.id) ?? null,
        versaoContexto: 2, convencaoDel: "D0",
        del: temporais.get(a.id)?.del ?? null, situacaoProdutiva: temporais.get(a.id)?.situacaoProdutiva ?? "NAO_INFORMADA",
        diasPosParto: temporais.get(a.id)?.diasPosParto ?? null,
        diasDesdeConfirmacao: temporais.get(a.id)?.diasDesdeConfirmacao ?? null,
        idadeGestacionalDias: temporais.get(a.id)?.idadeGestacionalDias ?? null,
        retencaoPlacenta: estado.ultimoParto?.retencaoPlacenta ?? null,
        pendenciasContexto: temporais.get(a.id)?.pendencias ?? [],
        temHistoricoReprodutivo: temHistorico(a, estado),
        situacao: estado.situacao, partos: estado.partos, tentativasCiclo: estado.tentativasCiclo, partosAntesDaEntrada: a.partosAntesDaEntrada,
        totalPartosHistorico: estado.partos + (declarados?.get("ADICIONAL") ?? 0),
        saldoSemDetalhe: Math.max(0, a.partosAntesDaEntrada - a._count.partos - (declarados?.get("INCLUIDO") ?? 0)),
        resumoAcompanhamento: estado.resumoAcompanhamento,
        gestacao: estado.gestacao,
        ultimaTentativa: estado.ultimaTentativa,
        restricoes: estado.restricoes,
      };
    }),
    tentativas,
    avaliacoes: avaliacoes.map(a => ({ ...a, decisaoIatf:decisoesPorAvaliacao.get(a.id)?.decisaoIatf??null, resultadoAptidao:decisoesPorAvaliacao.get(a.id)?.resultadoAptidao??null, retornoAptidaoEm:decisoesPorAvaliacao.get(a.id)?.retornoAptidaoEm??null, exame: examesPorAvaliacao.get(a.id) ?? null })),
    partos: partos.map((p) => {
      const tentativaId = p.tentativaConfirmadaId ?? (p.gestacaoId && tentativaPorGestacao.get(p.gestacaoId));
      const { GestacaoAnimal, ...parto } = p;
      return {
        ...parto,
        previsaoPartoNaData: GestacaoAnimal && previsaoNaData(GestacaoAnimal, p.data.toISOString().slice(0, 10)),
        tentativaConfirmadaId: tentativaId && tentativasNoEscopo.has(tentativaId) ? tentativaId : null,
        crias: (criasPorParto.get(p.id) ?? []).map(c => ({
          ...c, animal: c.animalId ? criaPorId.get(c.animalId) ?? null : null,
        })),
      };
    }),
    restricoes,
    reversoes: animalId ? await reversoesDaFicha(animalId, propriedadeId,
      gestacoes.filter(g => g.status === "ANULADO").map(g => g.id)) : [],
    gestacoes: gestacoes.map((g) => ({
      ...g,
      animal: identidadePorAnimal.get(g.animalId),
      historicoPrevisao: historicoPorGestacao.get(g.id) ?? [],
    })),
    situacoesIniciais,
    lactacoes: lactacoes.map(l => ({ ...lactacaoNoEscopo(l, propriedadeId), vinculosPesagemSecagem: l.vinculosPesagemSecagem.filter(v => propriedadeId == null || v.propriedadeId === propriedadeId).map(v => ({ ...v, pesagem: { ...v.pesagem, pesoKg: Number(v.pesagem.pesoKg) } })) })),
    regrasSanitarias,
    periodosReprodutivos,
    exposicoes: exposicoes.map((e) => ({
      ...e,
      participantes: (locaisPorLote.get(e.loteId) ?? [])
        .filter(
          (l) =>
            l.propriedadeId === e.propriedadeId &&
            (!animalId || l.animalId === animalId) &&
            l.desde <= (e.fim ?? hoje) &&
            (!l.ate || l.ate > e.inicio),
        )
        .map((l) => {
          const inicio = l.desde > e.inicio ? l.desde : e.inicio;
          const fim = l.ate && (!e.fim || l.ate < e.fim) ? l.ate : e.fim;
          const registrada = participacoesPorExposicao.get(e.id)?.find(
            (p) =>
              p.animalId === l.animalId &&
              p.inicio.getTime() === inicio.getTime(),
          );
          return {
            id: registrada?.id ?? `${e.id}:${l.id}`,
            exposicaoId: e.id,
            animalId: l.animalId,
            inicio,
            fim,
          };
        })
        .filter((p) => !p.fim || p.fim > p.inicio),
    })),
  };
}
export function mascararCustos<T>(valor: T, verValores: boolean, verCustosOperacionais = false, propriedadeId?: number | null): T {
  if (verValores && propriedadeId == null) return valor;
  const campos = new Set([
    "valorProdutoAtribuido",
    "valorServicoAtribuido",
    "valorTotal",
    "custoUnitario", "evidenciaValor",
    "custoTotal",
    "valor",
    "custoProduto",
    "rateioServico", "valorMaterialDocumentado", "documentoMaterial", "valorMaterial", "valorServico", "totalConhecido", "valorOrigem", "valorAtribuido", "restante",
  ]);
  // Somente relações e observações estruturadas dos DTOs conhecidos. Uma
  // estrutura de exame imitada em outro caminho JSON não recebe a exceção.
  const caminhosResultadosClinicos = new Set([
    "exame.resultados.*",
    "avaliacoes.*.exame.resultados.*",
    "examesPosParto.*.resultados.*",
    "escoresMatriz.*.resultados.*",
    "partos.*.examesPosParto.*.resultados.*",
  ]);
  // Retorno de salvar/regularizar participante, confirmação, detalhe e impressão.
  for (const participante of ["", "*.", "participantes.*.", "atividades.*.participantes.*.",
    "snapshot.atividades.*.participantes.*.", "impressoes.*.snapshot.atividades.*.participantes.*."]) {
    caminhosResultadosClinicos.add(`${participante}rascunho.resultados.*`);
    caminhosResultadosClinicos.add(`${participante}rascunho.dados.resultados.*`);
  }
  const limpar = (v: unknown, caminho: string[] = [], noEscopo = true): unknown => {
    if (
      v instanceof Date ||
      v instanceof Prisma.Decimal ||
      v === null ||
      typeof v !== "object"
    )
      return v;
    if (Array.isArray(v)) return v.map(item => limpar(item, [...caminho, "*"], noEscopo));
    const custoNoEscopo = noEscopo && (propriedadeId == null || !("propriedadeId" in v) || v.propriedadeId === propriedadeId);
    const resultadoClinico = caminhosResultadosClinicos.has(caminho.join("."))
      && "campo" in v && typeof v.campo === "string" && v.campo.length > 0;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => {
        const valorClinico = k === "valor" && resultadoClinico
          && (x === null || ["string", "number", "boolean"].includes(typeof x));
        const valorEscalar = x == null || ["string", "number"].includes(typeof x) || x instanceof Prisma.Decimal;
        const custoOperacional = custoNoEscopo && verCustosOperacionais && CAMPOS_CUSTO_OPERACIONAL.has(k) && valorEscalar;
        return [k, campos.has(k) && !valorClinico && !custoOperacional && !(verValores && custoNoEscopo) ? null : limpar(x, [...caminho, k], custoNoEscopo)];
      }),
    );
  };
  return limpar(valor) as T;
}
export async function atualizarPrevisao(
  id: string,
  propriedadeId: number,
  previsaoParto: string | null,
  motivo: string,
  origem: string,
  usuarioId: number | null,
  previsaoAnteriorConferida?: string | null,
) {
  return transacaoPecuaria(async (tx) => {
    const alvo = await tx.gestacaoAnimal.findUnique({ where: { id }, select: { animalId: true } });
    if (!alvo) throw new RebanhoError("NAO_ENCONTRADO", "Gestação aberta não encontrada neste sítio");
    await travarAnimais(tx, [alvo.animalId]);
    const hoje = hojeFazendaDate();
    await conferirMatrizTx(tx, alvo.animalId, propriedadeId, hoje);
    const referencia = await tx.gestacaoAnimal.findFirst({
      where: { id, status: "VALIDO", confirmadaEm: { lte: hoje }, encerradaEm: null },
    });
    if (!referencia)
      throw new RebanhoError(
        "NAO_ENCONTRADO",
        "Gestação aberta não encontrada neste sítio",
      );

    const anterior = referencia.previsaoParto?.toISOString().slice(0, 10) ?? null;
    if (previsaoAnteriorConferida !== undefined && previsaoAnteriorConferida !== anterior)
      throw new RebanhoError("CONFLITO", "A previsão foi revisada. Reabra a gestação para conferir a data vigente.", "previsaoAnteriorConferida");
    if (previsaoParto === anterior) return referencia;
    if (previsaoParto && dia(previsaoParto) < referencia.confirmadaEm)
      erro("Previsão antecede confirmação", "previsaoParto");
    const historico = await tx.historicoPrevisaoParto.create({
      data: {
        gestacaoId: id,
        previsaoAnterior: referencia.previsaoParto,
        previsaoNova: previsaoParto ? dia(previsaoParto) : null,
        motivo,
        origem,
        criadoPorId: usuarioId,
      },
    });
    const salva = await tx.gestacaoAnimal.update({
      where: { id },
      data: { previsaoParto: historico.previsaoNova },
    });
    await auditar(tx, {
      entidade: "GestacaoAnimal",
      entidadeId: id,
      animalId: referencia.animalId,
      propriedadeId,
      acao: "REVISAO_PREVISAO",
      usuarioId,
      antes: referencia,
      depois: { ...salva, historico },
    });
    await reconciliarAvisoSecagemAnimalTx(tx, referencia.animalId, usuarioId);
    return salva;
  });
}
export async function completarIdentificacao(
  animalId: string,
  propriedadeId: number,
  brinco: string,
  nome: string | null | undefined,
  usuarioId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    await travarAnimais(tx, [animalId]);
    const antes = await tx.animal.findUnique({ where: { id: animalId } });
    if (
      !antes?.identificacaoProvisoria ||
      !(await tx.localizacaoAnimal.count({
        where: { animalId, propriedadeId, ate: null },
      }))
    )
      throw new RebanhoError(
        "NAO_ENCONTRADO",
        "Cria provisória não encontrada neste sítio",
      );
    await travarBrincos(tx, [
      { propriedadeId, brincoNormalizado: brinco.toLocaleLowerCase("pt-BR") },
    ]);
    if (
      await tx.animal.count({
        where: {
          id: { not: animalId },
          brinco: { equals: brinco, mode: "insensitive" },
          localizacoes: { some: { propriedadeId, ate: null } },
        },
      })
    )
      erro("Brinco já está em uso neste sítio", "brinco");
    const salva = await tx.animal.update({
      where: { id: animalId },
      data: {
        brinco,
        identificacaoProvisoria: false,
        ...(nome !== undefined ? { nome } : {}),
      },
    });
    await auditar(tx, {
      entidade: "Animal",
      entidadeId: animalId,
      animalId,
      propriedadeId,
      acao: "IDENTIFICACAO_COMPLETADA",
      usuarioId,
      antes,
      depois: salva,
    });
    return salva;
  });
}
export async function corrigirVinculoGestacao(
  id: string,
  propriedadeId: number,
  tentativaId: string | null,
  motivo: string,
  usuarioId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    const antes = await tx.gestacaoAnimal.findFirst({
      where: { id, propriedadeId, status: "VALIDO" },
    });
    if (!antes)
      throw new RebanhoError(
        "NAO_ENCONTRADO",
        "Gestação não encontrada neste sítio",
      );
    await travarAnimais(tx, [antes.animalId]);
    const tentativa = tentativaId
      ? await tx.tentativaReprodutiva.findFirst({
          where: {
            id: tentativaId,
            animalId: antes.animalId,
            status: "VALIDO",
            data: { lte: antes.confirmadaEm },
          },
        })
      : null;
    if (tentativaId && !tentativa)
      erro("Tentativa incompatível com animal/data", "tentativaId");
    const parto = await tx.partoAnimal.findFirst({ where: { gestacaoId: id, status: "VALIDO" } });
    if (tentativaId && parto && (parto.tentativaDesconhecida || (parto.tentativaConfirmadaId && parto.tentativaConfirmadaId !== tentativaId)))
      erro("A tentativa diverge do vínculo registrado no parto. Revise o parto primeiro.", "tentativaId");
    if (tentativaId && await tx.partoAnimal.count({ where: { tentativaConfirmadaId: tentativaId, status: "VALIDO", ...(parto && { id: { not: parto.id } }) } }))
      erro("A tentativa já está confirmada em outro parto.", "tentativaId");
    await conferirIntervaloGestacaoTx(tx, antes.animalId, tentativa?.data ?? antes.confirmadaEm, antes.encerradaEm, antes.id);
    const salva = await tx.gestacaoAnimal.update({
      where: { id },
      data: { tentativaId, inicio: tentativa?.data ?? null },
    });
    // Cria real continua com sua identidade e filiação; alteração de vínculo não reescreve pedigree.
    await auditar(tx, {
      entidade: "GestacaoAnimal",
      entidadeId: id,
      animalId: antes.animalId,
      propriedadeId,
      acao: "CORRECAO_VINCULO",
      usuarioId,
      antes,
      depois: { ...salva, motivo, filiacaoCriasPreservada: true },
    });
    await reconciliarDemandasAnimalTx(tx, antes.animalId, usuarioId);
    return salva;
  });
}
export async function adicionarEscorePartoTx(tx: Prisma.TransactionClient, id: string, input: { propriedadeId: number; chave: string; data: string; valor: number }, usuarioId: number | null) {
    const referencia = await tx.partoAnimal.findFirst({ where: { id, propriedadeId: input.propriedadeId, status: "VALIDO" } });
    if (!referencia) throw new RebanhoError("NAO_ENCONTRADO", "Parto não encontrado neste sítio");
    await travarAnimais(tx, [referencia.animalId]);
    return operacaoIdempotenteTx(tx, { ...input, id }, usuarioId, "ADICAO_ESCORE_PARTO", async () => {
      const antes = await tx.partoAnimal.findFirst({ where: { id, propriedadeId: input.propriedadeId, status: "VALIDO" } });
      if (!antes) throw new RebanhoError("NAO_ENCONTRADO", "Parto não encontrado neste sítio");
      await aplicarEscorePartoTx(tx, antes, { acao: "REGISTRAR", data: input.data, valor: input.valor }, usuarioId);
      const depois = await tx.partoAnimal.update({ where: { id }, data: { versao: { increment: 1 } } });
      await auditar(tx, { entidade: "PartoAnimal", entidadeId: id, animalId: antes.animalId, propriedadeId: input.propriedadeId, acao: "ADICAO_ESCORE", usuarioId, antes, depois });
      return lerPartoTx(tx, id);
    });
}
export async function adicionarEscoreParto(id: string, input: { propriedadeId: number; chave: string; data: string; valor: number }, usuarioId: number | null) {
  return transacaoPecuaria(tx => adicionarEscorePartoTx(tx, id, input, usuarioId));
}

export async function corrigirPartoTx(
  tx: Prisma.TransactionClient,
  id: string,
  input: CorrecaoPartoAmpliadaInput,
  usuarioId: number | null,
) {
    const referencia = await tx.partoAnimal.findFirst({
      where: { id, propriedadeId: input.propriedadeId, status: "VALIDO" },
    });
    if (!referencia)
      throw new RebanhoError(
        "NAO_ENCONTRADO",
        "Parto não encontrado neste sítio",
      );
    const crias = await tx.criaParto.findMany({ where: { partoId: id } });
    await travarAnimais(tx, [
      referencia.animalId,
      ...crias.flatMap((c) => (c.animalId ? [c.animalId] : [])),
    ]);
    const executar = async () => {
    const antes = await tx.partoAnimal.findUniqueOrThrow({ where: { id } });
    if (antes.status !== "VALIDO") throw new RebanhoError("CONFLITO", "Parto foi anulado; atualize o histórico");
    if (input.versaoEsperada !== undefined && input.versaoEsperada !== antes.versao) throw new RebanhoError("CONFLITO", "Parto alterado por outra pessoa; atualize antes de corrigir");
    const detalhes = normalizarDetalhesParto(input, antes.data.toISOString().slice(0, 10), antes);
    const abortoAnterior = antes.tipo === "ABORTO" || antes.desfecho === "ABORTO";
    const mudouObservacao = input.observacao !== undefined && input.observacao !== antes.observacao;
    const observacaoFinal = input.observacao === undefined ? antes.observacao : input.observacao;
    if(detalhes.tipo==="ABORTO"&&(!abortoAnterior||mudouObservacao)&&(observacaoFinal?.trim().length??0)<5)erro("Explique a observação e o contexto do aborto", "observacao");
    await conferirMatrizTx(tx, antes.animalId, input.propriedadeId, antes.data);
    if (
      ["ABORTO", "NATIMORTO"].includes(detalhes.tipo) &&
      crias.some((c) => c.viva)
    )
      erro(
        "Cria viva é incompatível com aborto/natimorto; não será apagada pela correção",
        "tipo",
      );
    if (
      input.gestacaoId !== undefined &&
      input.gestacaoId !== antes.gestacaoId
    ) {
      const nova = input.gestacaoId
        ? await tx.gestacaoAnimal.findFirst({
            where: {
              id: input.gestacaoId,
              animalId: antes.animalId,
              status: "VALIDO",
              encerradaEm: null,
              confirmadaEm: { lte: antes.data },
            },
          })
        : null;
      if (nova?.tentativaId) {
        if (antes.tentativaDesconhecida || (antes.tentativaConfirmadaId && nova.tentativaId !== antes.tentativaConfirmadaId))
          erro("A tentativa da gestação diverge do vínculo registrado no parto.", "gestacaoId");
        if (await tx.partoAnimal.count({ where: { tentativaConfirmadaId: nova.tentativaId, status: "VALIDO", id: { not: id } } }))
          erro("A tentativa dessa gestação já está confirmada em outro parto.", "gestacaoId");
      }
      if (input.gestacaoId && !nova)
        erro(
          "Gestação deve pertencer ao animal e estar aberta na data",
          "gestacaoId",
        );
      if (antes.gestacaoId) {
        const antiga = await tx.gestacaoAnimal.findUniqueOrThrow({
          where: { id: antes.gestacaoId },
        });
        if (antiga.tipoEncerramento === "PARTO" && antiga.encerradaEm?.getTime() === antes.data.getTime()) {
          // Desvincular não presume gestação novamente ativa; mantém encerramento físico conhecido para revisão explícita.
          await tx.gestacaoAnimal.update({
            where: { id: antiga.id },
            data: { tipoEncerramento: "NAO_IDENTIFICADO", motivoEncerramento: `PARTO_DESVINCULADO: ${input.motivo}` },
          });
        }
      }
      if (nova)
        await tx.gestacaoAnimal.update({
          where: { id: nova.id },
          data: {
            encerradaEm: antes.data,
            tipoEncerramento: "PARTO",
            motivoEncerramento: `PARTO_${detalhes.tipo}`,
          },
        });
    }
    if (detalhes.ocorridoEm) await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
    const salva = await tx.partoAnimal.update({
      where: { id, versao: antes.versao },
      data: {
        ...(input.gestacaoId !== undefined
          ? { gestacaoId: input.gestacaoId }
          : {}),
        ...detalhes,
        versao: { increment: 1 },
        ...(input.responsavel !== undefined || input.responsavelUsuarioId !== undefined ? await resolverResponsavelCorrecaoTx(tx, input) : {}),
        ...(input.observacao !== undefined
          ? { observacao: input.observacao }
          : {}),
      },
    });
    await revisarLactacaoPartoTx(tx, antes, salva, input.propriedadeId, usuarioId);
    await aplicarRetencaoPartoTx(tx, salva, input, usuarioId);
    await aplicarPesoPartoTx(tx, salva, input.pesoMatriz, usuarioId);
    await corrigirPesosCriasTx(tx, salva, input, usuarioId);
    await aplicarEscorePartoTx(tx, salva, input.escoreMatriz, usuarioId);
    await reconciliarDemandasAnimalTx(tx, antes.animalId, usuarioId);
    if (salva.gestacaoId && salva.tipo !== antes.tipo) {
      await tx.gestacaoAnimal.updateMany({ where: { id: salva.gestacaoId, tipoEncerramento: "PARTO" }, data: { motivoEncerramento: `PARTO_${salva.tipo}` } });
    }
    await auditar(tx, {
      entidade: "PartoAnimal",
      entidadeId: id,
      animalId: antes.animalId,
      propriedadeId: input.propriedadeId,
      acao: "CORRECAO",
      usuarioId,
      antes,
      depois: {
        ...salva,
        motivo: input.motivo,
        criasPreservadas: crias.map((c) => c.id),
        filiacaoPreservada: true,
      },
    });
    return lerPartoTx(tx, salva.id);
    };
    return input.chave ? operacaoIdempotenteTx(tx, { ...input, chave: input.chave, id }, usuarioId, "CORRECAO_PARTO", executar) : executar();
  }
export async function corrigirParto(id: string, input: CorrecaoPartoAmpliadaInput, usuarioId: number | null) {
  return transacaoPecuaria(tx => corrigirPartoTx(tx, id, input, usuarioId));
}
export async function corrigirLactacao(
  id: string,
  input: {
    propriedadeId: number;
    chave?: string;
    versaoEsperada?: number;
    partoId?: string | null;
    partoDeclaradoId?: string;
    desvincularPartoDeclarado?: boolean;
    inicio?: string;
    inicioHorario?: string | null;
    encerramentoHorario?: string | null;
    encerradaEm?: string | null;
    motivo: string;
    pesoSecagem?: PesoSecagemInput;
  },
  usuarioId: number | null,
) {
  return transacaoPecuaria(tx => corrigirLactacaoTx(tx, id, input, usuarioId));
}

export async function corrigirLactacaoTx(
  tx: Prisma.TransactionClient, id: string, input: Parameters<typeof corrigirLactacao>[1], usuarioId: number | null,
) {
  const identidade = await tx.lactacaoAnimal.findFirst({
    where: { id }, select: { animalId: true },
  });
  if (!identidade)
    throw new RebanhoError(
      "NAO_ENCONTRADO",
      "Lactação não encontrada neste sítio",
    );
  await travarAnimais(tx, [identidade.animalId]);
  const historicoPeso = await tx.vinculoPesagemSecagem.findFirst({ where: { lactacaoId: id } });
  if ((input.pesoSecagem && input.pesoSecagem.acao !== "NAO_INFORMAR") || (input.encerradaEm !== undefined && historicoPeso))
    await exigirAutorRealSecagemTx(tx, usuarioId);
  const executar = async () => {
    const referencia = await tx.lactacaoAnimal.findFirst({ where: { id } });
    if (!referencia) throw new RebanhoError("NAO_ENCONTRADO", "Lactação não encontrada neste sítio");
    const origem = referencia.propriedadeId === input.propriedadeId;
    const alteraInicio = (input.inicio && input.inicio !== referencia.inicio.toISOString().slice(0, 10))
      || (input.partoId !== undefined && input.partoId !== referencia.partoId)
      || (input.inicioHorario !== undefined && input.inicioHorario !== referencia.inicioHorario);
    const revisaRelato = !!input.desvincularPartoDeclarado || input.partoDeclaradoId !== undefined;
    const revisaFim = input.encerradaEm !== undefined || input.encerramentoHorario !== undefined || !!input.pesoSecagem;
    const sitioAnterior = referencia.encerramentoPropriedadeId ?? referencia.propriedadeId;
    const virada = !!referencia.encerramentoPorPartoId;
    if ((!origem && (alteraInicio || revisaRelato || !revisaFim)) ||
        (revisaFim && referencia.encerradaEm && sitioAnterior !== input.propriedadeId && !virada))
      throw new RebanhoError("NAO_ENCONTRADO", "Lactação não encontrada neste sítio");
    if ((referencia.partoDeclaradoId || revisaRelato) && alteraInicio)
      erro("Revise o histórico da compra sem alterar o início da lactação ou o parto operacional", "inicio");
    if (revisaRelato) {
      if (referencia.origem !== "COMPRA_EM_LACTACAO" || referencia.partoId || input.motivo.trim().length < 5)
        erro("A revisão exige uma compra em lactação sem parto operacional e motivo", "partoDeclaradoId");
      if (input.desvincularPartoDeclarado && input.partoDeclaradoId !== undefined)
        erro("Escolha entre vincular e desvincular um parto declarado", "partoDeclaradoId");
      if (input.desvincularPartoDeclarado && !referencia.partoDeclaradoId)
        erro("Não há parto declarado para desvincular", "partoDeclaradoId");
      if (input.partoDeclaradoId !== undefined) {
        if (referencia.partoDeclaradoId && referencia.partoDeclaradoId !== input.partoDeclaradoId)
          erro("Desvincule o relato atual antes de vincular outro", "partoDeclaradoId");
        await conferirPartoDeclaradoDaCompraTx(tx, input.partoDeclaradoId, referencia.animalId, input.propriedadeId, referencia.inicio);
      }
    }
    if (input.pesoSecagem && input.pesoSecagem.acao !== "NAO_INFORMAR") {
      if (!input.chave) erro("Revisão de peso de secagem exige chave de reenvio", "chave");
      await exigirAutorRealSecagemTx(tx, usuarioId);
    }
    if (input.versaoEsperada != null && referencia.versao !== input.versaoEsperada)
      throw new RebanhoError("CONFLITO", "A lactação mudou; atualize os dados antes de corrigir", "versaoEsperada");
    const inicio = input.inicio ? dia(input.inicio) : referencia.inicio,
      fim =
        input.encerradaEm === undefined
          ? referencia.encerradaEm
          : input.encerradaEm
            ? dia(input.encerradaEm)
            : null;
    if (fim && (fim < inicio || fim > hojeFazendaDate()))
      erro("Intervalo da lactação inválido", "encerradaEm");
    if (virada && input.encerradaEm === null)
      erro("Uma lactação encerrada por novo parto exige confirmar a data real ou a ausência de período seco", "encerradaEm");
    if (virada && input.encerradaEm === undefined && revisaFim)
      erro("Confirme a data de encerramento antes de revisar a secagem", "encerradaEm");
    if (revisaFim) {
      // Não se altera um encerramento de outro sítio. A virada por parto ainda não é uma secagem.
      const dataDoFato = fim ?? referencia.encerradaEm;
      if (!dataDoFato && !origem) throw new RebanhoError("NAO_ENCONTRADO", "Lactação não encontrada neste sítio");
      if (dataDoFato) await conferirMatrizTx(tx, referencia.animalId, input.propriedadeId, dataDoFato);
    }
    const inicioHorario = input.inicioHorario === undefined
      ? (inicio.getTime() === referencia.inicio.getTime() ? referencia.inicioHorario : null) : input.inicioHorario;
    const mesmoFim = fim?.getTime() === referencia.encerradaEm?.getTime();
    const encerramentoHorario = input.encerramentoHorario === undefined
      ? (mesmoFim ? referencia.encerramentoHorario : null) : input.encerramentoHorario;
    conferirHorasLactacao(inicio, inicioHorario, fim, encerramentoHorario);
    await conferirIntervaloLactacaoTx(tx, referencia.animalId, inicio, fim, id, inicioHorario, encerramentoHorario);
    await conferirLactacaoComProducaoTx(tx, referencia.animalId, id, inicio, fim, encerramentoHorario, inicioHorario);
    let origemCorrigida = referencia.origem;
    if (alteraInicio || (!referencia.partoId && referencia.origem === "HISTORICO_INFORMADO" && input.encerradaEm === null)) {
      if (referencia.partoId && input.partoId !== undefined && input.partoId !== referencia.partoId)
        erro("A abertura vinculada deve ser revertida antes de trocar o parto", "partoId");
      const validacao = await validarAberturaManualTx(tx, referencia.animalId, input.propriedadeId, inicio, fim,
        input.partoId === undefined ? referencia.partoId : input.partoId);
      if (["COMPRA_EM_LACTACAO", "HISTORICO_INFORMADO"].includes(referencia.origem))
        origemCorrigida = validacao.naCompra ? "COMPRA_EM_LACTACAO" : "HISTORICO_INFORMADO";
      if (validacao.horarioParto && inicioHorario !== validacao.horarioParto)
        erro("Corrija o horário no parto vinculado", "inicioHorario");
    }
    if (virada && mesmoFim && referencia.encerramentoHorario && (!encerramentoHorario || encerramentoHorario > referencia.encerramentoHorario))
      erro("O encerramento não pode ultrapassar a hora do novo parto", "encerramentoHorario");
    const pesoAtivo = await tx.vinculoPesagemSecagem.findFirst({ where: { lactacaoId: id, revogadoEm: null } });
    if (pesoAtivo && !input.chave && (fim?.getTime() !== referencia.encerradaEm?.getTime() || input.pesoSecagem)) erro("Revisão com peso vinculado exige chave de reenvio", "chave");
    await conferirPesoSecagemNaRevisaoTx(tx, referencia, fim, input.pesoSecagem, input.propriedadeId, input.motivo, usuarioId);
    const salva = await tx.lactacaoAnimal.update({
      where: { id, versao: referencia.versao },
      data: {
        ...(input.partoId !== undefined ? { partoId: input.partoId } : {}),
        ...(revisaRelato ? { partoDeclaradoId: input.desvincularPartoDeclarado ? null : input.partoDeclaradoId } : {}),
        inicio, inicioHorario, origem: origemCorrigida,
        versao: { increment: 1 },
        ...(revisaFim ? {
          encerradaEm: fim, encerramentoHorario,
          encerramentoPropriedadeId: fim ? input.propriedadeId : null,
          encerramentoPorPartoId: null,
          motivoEncerramento: fim ? input.motivo : null,
        } : {}),
      },
    });
    if (fim) await aplicarPesoSecagemTx(tx, salva, input.pesoSecagem, usuarioId, input.propriedadeId, input.motivo);
    await auditar(tx, {
      entidade: "LactacaoAnimal",
      entidadeId: id,
      animalId: referencia.animalId,
      propriedadeId: input.propriedadeId,
      acao: "CORRECAO",
      usuarioId,
      antes: lactacaoNoEscopo(referencia, input.propriedadeId),
      depois: { ...lactacaoNoEscopo(salva, input.propriedadeId), motivo: input.motivo },
    });
    await reconciliarAvisoSecagemAnimalTx(tx, referencia.animalId, usuarioId);
    return lerLactacaoComPesoSecagemTx(tx, id, input.propriedadeId);
  };
  return input.chave ? operacaoIdempotenteTx(tx, { ...input, chave: input.chave, id }, usuarioId, "CORRECAO_LACTACAO", executar) : executar();
}
export async function encerrarExposicao(
  id: string,
  propriedadeId: number,
  data: string,
  motivo: string,
  usuarioId: number | null,
) {
  return transacaoPecuaria(async (tx) => {
    const referencia = await tx.exposicaoTouro.findFirst({
      where: { id, propriedadeId },
    });
    if (!referencia)
      throw new RebanhoError(
        "NAO_ENCONTRADO",
        "Exposição não encontrada neste sítio",
      );
    const participacoes = await tx.participacaoExposicao.findMany({
      where: { exposicaoId: id },
    });
    await travarAnimais(tx, [
      ...participacoes.map((p) => p.animalId),
      ...(referencia.touroId ? [referencia.touroId] : []),
    ]);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pec-exposicao-id:${id}`}))`;
    if (referencia.fim) erro("Exposição já encerrada", "data");
    const fim = dia(data);
    if (fim < referencia.inicio || fim > hojeFazendaDate())
      erro("Encerramento exige data desde o início até hoje", "data");
    const salva = await tx.exposicaoTouro.update({
      where: { id },
      data: { fim },
    });
    await tx.participacaoExposicao.updateMany({
      where: {
        exposicaoId: id,
        inicio: { lte: fim },
        OR: [{ fim: null }, { fim: { gt: fim } }],
      },
      data: { fim },
    });
    await auditar(tx, {
      entidade: "ExposicaoTouro",
      entidadeId: id,
      propriedadeId,
      acao: "ENCERRAMENTO",
      usuarioId,
      antes: referencia,
      depois: { ...salva, motivo },
    });
    return salva;
  });
}

function textoDataMaisAntiga(dados:import("./elegibilidade.calc.js").DadosElegibilidade,corte:Date){return [corte,...dados.iniciais.map(i=>i.data),...dados.partos.map(p=>p.data)].sort((a,b)=>a.getTime()-b.getTime())[0].toISOString().slice(0,10);}
