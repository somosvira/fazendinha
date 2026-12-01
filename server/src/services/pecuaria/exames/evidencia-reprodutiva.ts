import { hashFormatoExame } from "./formato-snapshot.js";
import { validarObservacoesExame, conferirFormatoReprodutivo, type ObservacaoExame } from "./formatos.js";
import crypto from "node:crypto";
import { Prisma, type AvaliacaoReprodutiva } from "@prisma/client";
import { RebanhoError } from "../rebanho/regras.js";

export const TIPO_EXAME_REPRODUTIVO = "b0400000-0000-4000-8000-000000000001";
type DadosAvaliacao = Pick<AvaliacaoReprodutiva, "animalId" | "data" | "resultado"> &
  Partial<Omit<AvaliacaoReprodutiva, "animalId" | "data" | "resultado">> & { resultadoAptidao?: "APTO" | "NAO_APTO" | "INCONCLUSIVO" | null; retornoAptidaoEm?: Date | null; decisaoIatf?: "INDICAR" | "NAO_INDICAR" | null; responsavel?: string | null; responsavelUsuarioId?: number | null; realizadoSemDG?: boolean; parcial?: boolean; itensRealizados?: boolean; sexagemInconclusivaSemDG?: boolean; contextualSnapshot?: Prisma.InputJsonValue; tipoExameId?: string; formatoExameHash?: string; finalidade?: "DIAGNOSTICO" | "RECONFIRMACAO" | "SEXAGEM"; resultados?: ObservacaoExame[] };

/** Valida formato versionado e resultados sem gravar a evidência. */
export async function prepararEvidenciaAvaliacaoTx(tx: Prisma.TransactionClient, dados: DadosAvaliacao) {
  if (!["POSITIVO", "NEGATIVO", "RECONFIRMACAO", "SEXAGEM", "INCONCLUSIVO", "NAO_AVALIADO"].includes(dados.resultado)) throw new RebanhoError("VALIDACAO", "Resultado reprodutivo não reconhecido", "resultado");
  if (dados.resultadoAptidao && (!dados.responsavel || dados.responsavel.trim().length < 2)) throw new RebanhoError("VALIDACAO", "Informe o responsável pela avaliação de aptidão", "responsavel");
  if (dados.retornoAptidaoEm && (!dados.resultadoAptidao || dados.retornoAptidaoEm <= dados.data)) throw new RebanhoError("VALIDACAO", "Retorno de aptidão exige avaliação e data posterior ao exame", "retornoAptidaoEm");
  if (dados.realizadoSemDG && (dados.resultado !== "NAO_AVALIADO" || dados.finalidade && dados.finalidade !== "DIAGNOSTICO" && !(dados.parcial && dados.finalidade === "RECONFIRMACAO"))) throw new RebanhoError("VALIDACAO", "Avaliação sem DG exige diagnóstico não avaliado; reconfirmação parcial exige avaliação contextual", "realizadoSemDG");
  if (dados.realizadoSemDG && !dados.resultadoAptidao && !dados.resultados?.length && !dados.itensRealizados) throw new RebanhoError("VALIDACAO", "Informe ao menos um item realizado ou conclusão de aptidão", "realizadoSemDG");
  if (dados.resultado === "NAO_AVALIADO" && dados.resultados?.length && !dados.realizadoSemDG) throw new RebanhoError("VALIDACAO", "Informe que a avaliação foi realizada sem DG", "realizadoSemDG");
  if (dados.resultado === "NAO_AVALIADO" && dados.resultadoAptidao && !dados.realizadoSemDG) throw new RebanhoError("VALIDACAO", "Informe que a avaliação foi realizada sem DG", "realizadoSemDG");
  if (dados.resultadoAptidao === "APTO" && ["POSITIVO", "RECONFIRMACAO", "SEXAGEM"].includes(dados.resultado)) throw new RebanhoError("VALIDACAO", "Gestação confirmada impede aptidão para nova reprodução", "resultadoAptidao");
  const tipoExameId = dados.tipoExameId ?? TIPO_EXAME_REPRODUTIVO;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pec-tipo-exame:${tipoExameId}`}))`;
  const tipo = await tx.tipoExame.findUnique({ where: { id: tipoExameId } });
  if (!tipo || tipo.tipoResultado !== "MULTIPLO" || tipo.contexto === "SANITARIO" || (!tipo.ativo && (dados.origem ?? "MANUAL") !== "IDEAGRI"))
    throw new RebanhoError("VALIDACAO", "Selecione um tipo de exame reprodutivo ativo com formato compatível", "tipoExameId");
  conferirFormatoReprodutivo(tipo.tipoResultado, tipo.campos);
  if (dados.formatoExameHash && dados.formatoExameHash !== hashFormatoExame(tipo))
    throw new RebanhoError("CONFLITO", "O formato do exame mudou desde o preenchimento. Atualize o formulário e revise os resultados antes de confirmar", "tipoExameId");
  const finalidade = dados.realizadoSemDG ? "AVALIACAO_REPRODUTIVA" : dados.finalidade ?? (["RECONFIRMACAO", "SEXAGEM"].includes(dados.resultado) ? dados.resultado : "DIAGNOSTICO");
  const finalidades = dados.sexoFetal && finalidade !== "SEXAGEM" ? [finalidade, "SEXAGEM"] : [finalidade];
  if (dados.resultadoAptidao) finalidades.push("APTIDAO_REPRODUTIVA");
  const observacoes: ObservacaoExame[] = [];
  if (["POSITIVO", "NEGATIVO", "INCONCLUSIVO"].includes(dados.resultado) && !dados.sexagemInconclusivaSemDG) observacoes.push({ campo: "CONCLUSAO_GESTACIONAL", valor: dados.resultado });
  if (dados.resultado === "RECONFIRMACAO") observacoes.push({ campo: "CONCLUSAO_GESTACIONAL", valor: "POSITIVO" });
  if (dados.resultados?.some(r => ["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(r.campo))) throw new RebanhoError("VALIDACAO", "Informe conclusão e sexo nos campos próprios da avaliação", "resultados");
  observacoes.push(...(dados.resultados ?? []));
  if (dados.sexoFetal) observacoes.push({ campo: "SEXO_FETAL", valor: dados.sexoFetal });
  const resultados = validarObservacoesExame(tipo.campos, observacoes, dados.resultado !== "NAO_AVALIADO" && !dados.parcial);
  return { tipoExameId, tipo, finalidade, finalidades, resultados };
}

/** Persiste somente a evidência e sua interpretação. Efeitos clínicos pertencem ao executor de domínio. */
export async function registrarEvidenciaAvaliacaoTx(tx: Prisma.TransactionClient, dados: DadosAvaliacao): Promise<AvaliacaoReprodutiva & { resultadoAptidao: string | null; retornoAptidaoEm: Date | null; decisaoIatf: "INDICAR" | "NAO_INDICAR" | null }> {
  const { tipoExameId, tipo, finalidade, finalidades, resultados } = await prepararEvidenciaAvaliacaoTx(tx, dados);
  const id = dados.id ?? crypto.randomUUID();
  await tx.exameAnimal.create({ data: {
    id, animalId: dados.animalId, propriedadeId: dados.propriedadeId, tipoExameId,
    data: dados.data, origem: dados.origem ?? "MANUAL", status: dados.status ?? "VALIDO",
    motivoAnulacao: dados.motivoAnulacao, anuladoEm: dados.anuladoEm,
    criadoEm: dados.criadoEm, criadoPorId: dados.criadoPorId, responsavel: dados.responsavel, responsavelUsuarioId: dados.responsavelUsuarioId ?? null,
    formatoSnapshot: { nome: tipo.nome, tipoResultado: "MULTIPLO", versao: tipo.versaoFormato, campos: tipo.campos },
    ...(dados.contextualSnapshot ? { avaliacaoContextualSnapshot: dados.contextualSnapshot } : {}),
    finalidades, finalidadePrincipal: finalidade, realizacao: dados.resultado === "NAO_AVALIADO" && !dados.realizadoSemDG ? "NAO_REALIZADO" : "REALIZADO",
    anotacaoOriginal: dados.anotacaoOriginal, observacao: dados.observacao,
    resultados: { create: resultados.map(r => ({ ...r, criadoPorId: dados.criadoPorId })) },
    interpretacao: { create: { id, referenciaExterna: dados.referenciaExterna,
      gestacaoCriada: dados.gestacaoCriada, restricaoId: dados.restricaoId,
      tentativaId: dados.tentativaId, gestacaoId: dados.gestacaoId,
      resultadoAptidao: dados.resultadoAptidao, retornoAptidaoEm: dados.retornoAptidaoEm, conduta: dados.conduta, decisaoIatf: dados.decisaoIatf, motivo: dados.motivo, retornoEm: dados.retornoEm } },
  } });
  return { ...await tx.avaliacaoReprodutiva.findUniqueOrThrow({ where: { id } }), decisaoIatf:dados.decisaoIatf??null, resultadoAptidao:dados.resultadoAptidao??null, retornoAptidaoEm:dados.retornoAptidaoEm??null };
}

export async function anularEvidenciaAvaliacaoTx(tx: Prisma.TransactionClient, id: string, data: { status: "ANULADO"; motivoAnulacao: string; anuladoEm: Date }) {
  const interpretacao = await tx.interpretacaoReprodutiva.findUniqueOrThrow({ where: { id } });
  await tx.exameAnimal.update({ where: { id: interpretacao.exameId }, data });
  return tx.avaliacaoReprodutiva.findUniqueOrThrow({ where: { id } });
}
