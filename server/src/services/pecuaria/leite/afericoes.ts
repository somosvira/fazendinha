import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../db.js";
import { auditar, hojeFazendaDate, RebanhoError, travarAnimais } from "../rebanho/regras.js";
import { contextoSecagem, dataPrevistaSecagem, selecaoSecagem } from "../reproducao/alertas/secagem.calc.js";
import { obterConfiguracaoAvisoSecagem } from "../reproducao/alertas/secagem.js";
import { diasCalendarioContexto } from "../reproducao/contexto-animal.calc.js";
import { operacaoIdempotenteTx } from "../reproducao/operacoes.js";
import { transacaoPecuaria } from "../transacao.js";
import { AfericaoLeiteError, contextoAfericaoFicha } from "./afericoes.calc.js";
import type { AfericaoAnimalDTO, AfericoesAnimalDTO } from "./afericoes.contratos.js";
import { anularAfericaoSchema, consultarAfericoesSchema, corrigirAfericaoSchema, registrarAfericaoSchema } from "./afericoes.schemas.js";
import { buscarConfiguracaoLeiteTx, conferirSitioLeiteTx, configuracaoDTO } from "./configuracoes.js";
import { evidenciaFinalidadeLeite } from "./finalidade.calc.js";
import { consultarCarenciaHistoricoLeiteTx } from "./historico.js";
import { lactacaoVigenteLeite } from "./populacao.calc.js";
import { proximaAfericaoIndividual } from "./tanques.calc.js";

const dia = (valor: string) => new Date(valor + "T00:00:00Z");
const texto = (valor: Date) => valor.toISOString().slice(0, 10);
const incluirLactacao = {
  select: { id: true, animalId: true, inicio: true, inicioHorario: true, encerradaEm: true, encerramentoHorario: true },
} as const;
const incluirFicha = { lactacao: incluirLactacao, propriedade: { select: { ativo: true } } } as const;
const incluirOrdenha = {
  lactacao: incluirLactacao,
  participante: { select: { animalId: true, excluidoEm: true, finalidadeId: true, finalidadeSnapshot: true, lactacao: incluirLactacao } },
  sessao: { select: { nome: true, posicaoId: true, horario: true, dia: { select: { dataOperacional: true, propriedadeId: true } } } },
} as const;
type Ficha = Prisma.AfericaoReferenciaLeiteGetPayload<{ include: typeof incluirFicha }>;
type Ordenha = Prisma.MedicaoLeiteGetPayload<{ include: typeof incluirOrdenha }>;
type EscopoAnimal = { animalId: string; propriedadeId: number | null };
type ContextoEscrita = { animalId: string; propriedadeId: number; usuarioId: number | null };

function fichaDTO(ficha: Ficha, temPermissao: boolean): AfericaoAnimalDTO {
  const { animalId, propriedadeId, lactacao, dataOperacional } = ficha;
  const comprovada = lactacao?.animalId === animalId && lactacaoVigenteLeite(lactacao, dataOperacional);
  const estado = ficha.anuladaEm ? "EXCLUIDO" : comprovada ? "MEDIDO" : "EM_REVISAO";
  return { id: ficha.id, animalId, propriedadeId, lactacaoId: ficha.lactacaoId, data: texto(dataOperacional),
    del: comprovada && lactacao ? diasCalendarioContexto(lactacao.inicio, dataOperacional) : null,
    litros: ficha.litros.toNumber(), origem: "FICHA", nomeOrdenha: null, estado, versao: ficha.versao,
    comparabilidade: estado === "MEDIDO" ? "FICHA" : null,
    podeAlterar: temPermissao && !ficha.anuladaEm && ficha.propriedade.ativo };
}

function ordenhaDTO(medicao: Ordenha): AfericaoAnimalDTO {
  const { participante, sessao } = medicao;
  const { dataOperacional, propriedadeId } = sessao.dia;
  const data = texto(dataOperacional);
  const lactacao = medicao.lactacao ?? participante.lactacao;
  const comprovada = lactacao?.animalId === participante.animalId &&
    lactacaoVigenteLeite(lactacao, dataOperacional, sessao.horario);
  const medida = medicao.estado === "MEDIDO" && medicao.litros !== null &&
    comprovada && evidenciaFinalidadeLeite(participante, data).estado === "COMPROVADA";
  const estado = participante.excluidoEm ? "EXCLUIDO" : medida ? "MEDIDO"
    : medicao.estado === "PENDENTE" || medicao.estado === "NAO_ORDENHADO" ? medicao.estado : "EM_REVISAO";
  return { id: medicao.id, animalId: participante.animalId, propriedadeId, lactacaoId: lactacao?.id ?? null, data,
    del: comprovada && lactacao ? diasCalendarioContexto(lactacao.inicio, dataOperacional) : null,
    litros: medicao.litros?.toNumber() ?? null, origem: "ORDENHA", nomeOrdenha: sessao.nome, estado,
    comparabilidade: estado === "MEDIDO" ? `ORDENHA:${sessao.posicaoId}` : null,
    versao: medicao.versao, podeAlterar: false };
}

function linhasAfericoes({ animalId, propriedadeId }: EscopoAnimal, ate: Date, lactacaoId?: string, somenteMedidas = false) {
  const sitio = propriedadeId === null ? Prisma.sql`sitio.ativo` : Prisma.sql`sitio.id = ${propriedadeId}`;
  return Prisma.sql`
    SELECT ficha.id, 'FICHA' AS origem, ficha."dataOperacional" AS data, 1 AS prioridade,
      0 AS ordem, ficha."criadaEm" AS momento
    FROM pecuaria."AfericaoReferenciaLeite" ficha
    JOIN public."Propriedade" sitio ON sitio.id = ficha."propriedadeId"
    WHERE ficha."animalId" = ${animalId} AND ${sitio} AND ficha."dataOperacional" <= ${ate}::date
      ${lactacaoId ? Prisma.sql`AND ficha."lactacaoId" = ${lactacaoId}` : Prisma.empty}
      ${somenteMedidas ? Prisma.sql`AND ficha."anuladaEm" IS NULL` : Prisma.empty}
    UNION ALL
    SELECT m.id, 'ORDENHA' AS origem, d."dataOperacional" AS data, 0 AS prioridade,
      s.ordem, m."criadoEm" AS momento
    FROM pecuaria."ParticipanteProducaoLeite" p
    JOIN pecuaria."MedicaoLeite" m ON m."participanteId" = p.id
    JOIN pecuaria."SessaoOrdenha" s ON s.id = m."sessaoId"
    JOIN pecuaria."DiaProducaoLeite" d ON d.id = p."diaId"
    JOIN public."Propriedade" sitio ON sitio.id = d."propriedadeId"
    JOIN pecuaria."ConfiguracaoOrdenha" config ON config.id = d."configuracaoId"
    WHERE p."animalId" = ${animalId} AND ${sitio} AND d."dataOperacional" <= ${ate}::date
      ${lactacaoId ? Prisma.sql`AND COALESCE(m."lactacaoId", p."lactacaoId") = ${lactacaoId}` : Prisma.empty}
      ${somenteMedidas
        ? Prisma.sql`AND m.estado = 'MEDIDO' AND m.litros IS NOT NULL AND p."excluidoEm" IS NULL`
        : Prisma.sql`AND (config."fonteProducao" <> 'GERAL' OR m.estado <> 'PENDENTE')`}
      AND NOT EXISTS (
        SELECT 1 FROM pecuaria."VinculoMedicaoEntradaLeite" v
        JOIN pecuaria."EntradaProducaoLeite" e ON e.id = v."entradaId"
        WHERE v."medicaoId" = m.id AND v.ativo AND e.status = 'CONFIRMADA'
          AND 'COLOSTRO' = (SELECT c.natureza FROM pecuaria."ClassificacaoEntradaLeite" c
            WHERE c."entradaId" = e.id ORDER BY c.versao DESC LIMIT 1)
      )`;
}

type Linha = Pick<AfericaoAnimalDTO, "id" | "origem">;
async function carregarAfericoesTx(tx: Prisma.TransactionClient, linhas: Linha[], temPermissao: boolean) {
  const fichas = linhas.filter(l => l.origem === "FICHA").map(l => l.id);
  const ordenhas = linhas.filter(l => l.origem === "ORDENHA").map(l => l.id);
  const registros = new Map<string, AfericaoAnimalDTO>();
  if (fichas.length) for (const ficha of await tx.afericaoReferenciaLeite.findMany({ where: { id: { in: fichas } }, include: incluirFicha }))
    registros.set("FICHA:" + ficha.id, fichaDTO(ficha, temPermissao));
  if (ordenhas.length) for (const medicao of await tx.medicaoLeite.findMany({ where: { id: { in: ordenhas } }, include: incluirOrdenha }))
    registros.set("ORDENHA:" + medicao.id, ordenhaDTO(medicao));
  return linhas.flatMap(l => {
    const registro = registros.get(l.origem + ":" + l.id);
    return registro ? [registro] : [];
  });
}

async function ultimaAfericaoTx(tx: Prisma.TransactionClient, escopo: EscopoAnimal, hoje: Date, lactacaoId: string) {
  const tamanho = 40;
  for (let offset = 0; ; offset += tamanho) {
    const linhas = await tx.$queryRaw<Linha[]>`
      SELECT id, origem FROM (${linhasAfericoes(escopo, hoje, lactacaoId, true)}) afericoes
      ORDER BY data DESC, prioridade DESC, ordem DESC, momento DESC, id DESC LIMIT ${tamanho} OFFSET ${offset}`;
    const itens = await carregarAfericoesTx(tx, linhas, false);
    const ultima = itens.find(l => l.estado === "MEDIDO");
    if (ultima || linhas.length < tamanho) return ultima?.data ?? null;
  }
}

async function animalParaAferirTx(tx: Prisma.TransactionClient, animalId: string) {
  return tx.animal.findUnique({ where: { id: animalId }, include: {
    baixas: { where: { estornadaEm: null } },
    destinos: true,
    localizacoes: { include: { propriedade: { select: { ativo: true } } }, orderBy: [{ desde: "desc" }, { criadoEm: "desc" }] },
    LactacaoAnimal: true,
  } });
}

async function consultarPlanejamentoTx(
  tx: Prisma.TransactionClient, escopo: EscopoAnimal,
  animal: NonNullable<Awaited<ReturnType<typeof animalParaAferirTx>>>, hoje: Date, temPermissao: boolean,
) {
  const local = animal.localizacoes[0];
  const sitioAtual = local?.propriedadeId;
  const noSitioAtual = sitioAtual != null && (escopo.propriedadeId === null ? local.propriedade.ativo : escopo.propriedadeId === sitioAtual);
  const carenciaLeite = await consultarCarenciaHistoricoLeiteTx(tx, animal.id, texto(hoje), noSitioAtual);
  const resposta = { carenciaLeite, secagemPrevista: null, controleIndividual: null, podeRegistrar: false, propriedadeIdParaRegistrar: null };
  if (!noSitioAtual || !local.propriedade.ativo || local.ate !== null || animal.baixas.some(b => b.data <= hoje)) return resposta;

  let lactacaoId: string;
  try { lactacaoId = contextoAfericaoFicha(animal, animal.LactacaoAnimal, sitioAtual, hoje).lactacao.id; }
  catch (erro) {
    if (erro instanceof RebanhoError || erro instanceof AfericaoLeiteError) return resposta;
    throw erro;
  }
  const configuracao = configuracaoDTO(await buscarConfiguracaoLeiteTx(tx, sitioAtual, hoje), sitioAtual);
  const quantidade = configuracao.intervaloIndividualQuantidade ?? 1;
  const unidade = configuracao.intervaloIndividualUnidade ?? "MESES";
  const ultimaAfericao = await ultimaAfericaoTx(tx, escopo, hoje, lactacaoId);
  const matriz = await tx.animal.findUniqueOrThrow({ where: { id: animal.id }, select: selecaoSecagem(hoje) });
  const contexto = contextoSecagem(matriz, hoje);
  const regra = await obterConfiguracaoAvisoSecagem(tx);
  const secagem = contexto ? dataPrevistaSecagem(contexto.previsao, regra.antecedenciaDias, hoje) : null;
  return {
    ...resposta,
    podeRegistrar: temPermissao,
    propriedadeIdParaRegistrar: temPermissao ? sitioAtual : null,
    controleIndividual: { quantidade, unidade, ultimaAfericao,
      proximaAfericao: ultimaAfericao ? proximaAfericaoIndividual(ultimaAfericao, quantidade, unidade) : null },
    secagemPrevista: contexto ? { data: secagem ? texto(secagem) : null,
      partoPrevisto: contexto.previsao ? texto(contexto.previsao) : null, antecedenciaDias: regra.antecedenciaDias, ativo: regra.ativo } : null,
  };
}

export async function consultarAfericoesAnimalTx(
  tx: Prisma.TransactionClient, escopo: EscopoAnimal, filtro: z.infer<typeof consultarAfericoesSchema>, temPermissao: boolean,
): Promise<AfericoesAnimalDTO> {
  const { pagina, tamanho, lactacaoId } = consultarAfericoesSchema.parse(filtro);
  const hoje = hojeFazendaDate();
  const animal = await animalParaAferirTx(tx, escopo.animalId);
  if (!animal || !animal.localizacoes.some(l => escopo.propriedadeId === null ? l.propriedade.ativo : l.propriedadeId === escopo.propriedadeId))
    throw new RebanhoError("NAO_ENCONTRADO", "Animal não encontrado neste sítio");
  const linhas = await tx.$queryRaw<(Linha & { total: number })[]>`
    WITH afericoes AS (${linhasAfericoes(escopo, hoje, lactacaoId)}),
    paginadas AS (
      SELECT * FROM afericoes ORDER BY data DESC, prioridade DESC, ordem DESC, momento DESC, id DESC
      LIMIT ${tamanho} OFFSET ${(pagina - 1) * tamanho}
    )
    SELECT p.id, p.origem, contagem.total FROM (SELECT COUNT(*)::int AS total FROM afericoes) contagem
    LEFT JOIN paginadas p ON true ORDER BY p.data DESC, p.prioridade DESC, p.ordem DESC, p.momento DESC, p.id DESC`;
  const itens = await carregarAfericoesTx(tx, linhas.filter(l => l.id !== null), temPermissao);
  const planejamento = await consultarPlanejamentoTx(tx, escopo, animal, hoje, temPermissao);
  return { itens, total: linhas[0]?.total ?? 0, pagina, tamanho, unidade: "L", ...planejamento };
}

export function consultarAfericoesAnimal(
  escopo: EscopoAnimal, filtro: z.infer<typeof consultarAfericoesSchema>, temPermissao: boolean,
) {
  return prisma.$transaction(tx => consultarAfericoesAnimalTx(tx, escopo, filtro, temPermissao),
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function registrarAfericaoAnimal(escopo: ContextoEscrita, entrada: unknown) {
  return transacaoPecuaria(tx => registrarAfericaoAnimalTx(tx, escopo, entrada));
}

export async function registrarAfericaoAnimalTx(tx: Prisma.TransactionClient, escopo: ContextoEscrita, entrada: unknown) {
  const { chaveIdempotencia: chave, confirmarDuplicidade, ...dados } = registrarAfericaoSchema.parse(entrada);
  const { animalId, propriedadeId, usuarioId } = escopo;
  const data = dia(dados.data);
  if (data > hojeFazendaDate()) throw new RebanhoError("VALIDACAO", "A aferição deve ser registrada até hoje", "data");
  await travarAnimais(tx, [animalId]);
  await conferirSitioLeiteTx(tx, propriedadeId, true);
  const identidade = { ...dados, animalId, propriedadeId, chave };
  // A confirmação só autoriza criar. O reenvio permanece a mesma operação.
  return operacaoIdempotenteTx(tx, identidade, usuarioId, "REGISTRAR_AFERICAO_REFERENCIA", async () => {
    const animal = await animalParaAferirTx(tx, animalId);
    if (!animal?.localizacoes.some(l => l.propriedadeId === propriedadeId))
      throw new RebanhoError("NAO_ENCONTRADO", "Animal não encontrado neste sítio");
    const contexto = contextoAfericaoFicha(animal, animal.LactacaoAnimal, propriedadeId, data);
    if (!confirmarDuplicidade) {
      const [duplicada] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM (${linhasAfericoes(escopo, data, undefined, true)}) afericoes
        WHERE afericoes.data = ${data}::date LIMIT 1`;
      if (duplicada) throw new AfericaoLeiteError("AFERICAO_DUPLICADA", "Já existe uma aferição nesta data. Confirme para registrar outra.");
    }
    const ficha = await tx.afericaoReferenciaLeite.create({
      data: { animalId, propriedadeId, lactacaoId: contexto.lactacao.id, dataOperacional: data,
        litros: dados.litros, criadaPorId: usuarioId, contexto: { localizacaoId: contexto.localizacaoId,
          finalidadeId: contexto.finalidadeId, finalidadeSnapshot: contexto.finalidadeSnapshot } },
      include: incluirFicha,
    });
    await auditar(tx, { entidade: "AfericaoReferenciaLeite", entidadeId: ficha.id, animalId, propriedadeId, usuarioId,
      acao: "CRIACAO", depois: ficha });
    return fichaDTO(ficha, true);
  });
}

export function alterarAfericaoAnimal(escopo: ContextoEscrita, id: string, entrada: unknown, operacao: "CORRECAO" | "ANULACAO") {
  return transacaoPecuaria(tx => alterarAfericaoAnimalTx(tx, escopo, id, entrada, operacao));
}

export async function alterarAfericaoAnimalTx(
  tx: Prisma.TransactionClient, escopo: ContextoEscrita, id: string, entrada: unknown, operacao: "CORRECAO" | "ANULACAO",
) {
  const correcao = operacao === "CORRECAO" ? corrigirAfericaoSchema.parse(entrada) : null;
  const dados = correcao ?? anularAfericaoSchema.parse(entrada);
  const { animalId, propriedadeId, usuarioId } = escopo;
  await travarAnimais(tx, [animalId]);
  await conferirSitioLeiteTx(tx, propriedadeId, true);
  const ficha = await tx.afericaoReferenciaLeite.findFirst({ where: { id, animalId, propriedadeId } });
  if (!ficha) throw new RebanhoError("NAO_ENCONTRADO", "Aferição da ficha não encontrada neste sítio");
  if (ficha.anuladaEm || ficha.versao !== dados.versaoEsperada)
    throw new RebanhoError("CONFLITO", "A aferição foi alterada. Atualize os dados antes de tentar novamente.");
  const depois = await tx.afericaoReferenciaLeite.update({
    where: { id, versao: dados.versaoEsperada, anuladaEm: null },
    data: { versao: { increment: 1 }, ...(correcao ? { litros: correcao.litros }
      : { anuladaEm: new Date(), motivoAnulacao: dados.motivo }) },
    include: incluirFicha,
  });
  await auditar(tx, { entidade: "AfericaoReferenciaLeite", entidadeId: id, animalId, propriedadeId, usuarioId,
    acao: operacao, antes: ficha, depois: { ...depois, motivo: dados.motivo } });
  return fichaDTO(depois, true);
}
