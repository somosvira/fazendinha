import { Prisma } from "@prisma/client";
import { compararIdentidadeBancaria, identidadeBancaria, type Correspondencia, type IdentidadeBancaria } from "./contas-semelhantes.calc.js";
import { assinarConfirmacao, conferirAssinaturaConfirmacao } from "./idempotencia.js";
import { auditar } from "./regras.js";

type ContaSemelhante = {
  id: string;
  nome: string;
  instituicao: string;
  agencia: string;
  numeroConta: string;
  digito: string | null;
  ativo: boolean;
  correspondencia: Correspondencia;
};

export class ContasSemelhantesError extends Error {
  readonly code = "CONTA_SEMELHANTE";
  constructor(readonly contasSemelhantes: { token: string; propriedadeNome: string; contas: ContaSemelhante[] }) {
    super("Encontramos uma conta bancária semelhante neste sítio. Confira os dados antes de continuar.");
  }
}

export class ConfirmacaoContaDesatualizadaError extends Error {
  readonly code = "CONFIRMACAO_CONTA_DESATUALIZADA";
  constructor() {
    super("A conferência mudou. Revise os dados e tente novamente.");
  }
}

export async function travarCadastroContasTx(tx: Prisma.TransactionClient, propriedadeId: number) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`fin-cadastro-contas:${propriedadeId}`}, 0))`;
}

const camposCandidato = {
  id: true, nome: true, ativo: true, tipo: true, tipoBancario: true,
  instituicao: true, agencia: true, numeroConta: true, digito: true,
  // A comparação também roda com o schema anterior ao vínculo institucional.
  ...(Object.hasOwn(Prisma.ContaFinanceiraScalarFieldEnum, "instituicaoIspb") ? { instituicaoIspb: true } : {}),
} as const satisfies Prisma.ContaFinanceiraSelect;

function semCorrespondencias(token?: string): [] {
  if (token !== undefined) throw new ConfirmacaoContaDesatualizadaError();
  return [];
}

export async function conferirContasSemelhantesTx(
  tx: Prisma.TransactionClient,
  identidade: IdentidadeBancaria | null,
  contexto: { propriedadeId: number; contaId?: string; usuarioId?: number | null; token?: string },
) {
  const { propriedadeId, contaId, usuarioId, token } = contexto;
  if (!identidade) return semCorrespondencias(token);
  const candidatos = await tx.contaFinanceira.findMany({
    where: {
      propriedadeId, tipo: "BANCO", ...(contaId ? { id: { not: contaId } } : {}),
      instituicao: { not: null }, agencia: { not: null }, numeroConta: { not: null },
    },
    select: camposCandidato,
    orderBy: [{ ativo: "desc" }, { nome: "asc" }, { id: "asc" }],
  });
  const correspondencias = candidatos.flatMap((candidato) => {
    const { id, nome, ativo, instituicao, agencia, numeroConta, digito } = candidato;
    if (!instituicao || !agencia || !numeroConta) return [];
    const identidadeCandidata = identidadeBancaria(candidato);
    if (!identidadeCandidata) return [];
    const correspondencia = compararIdentidadeBancaria(identidade, identidadeCandidata);
    if (!correspondencia) return [];
    const conta: ContaSemelhante = { id, nome, ativo, instituicao, agencia, numeroConta, digito: digito?.trim() || null, correspondencia };
    return [{ conta, identidade: identidadeCandidata }];
  });
  if (correspondencias.length === 0) return semCorrespondencias(token);

  const assinatura = assinarConfirmacao("contas-semelhantes", {
    propriedadeId, contaId: contaId ?? null, usuarioId: usuarioId ?? null, identidade, correspondencias,
  });
  const contas = correspondencias.map(({ conta }) => conta);
  if (conferirAssinaturaConfirmacao(assinatura, token)) {
    return contas.map(({ id, correspondencia }) => ({ id, correspondencia }));
  }
  const { nome: propriedadeNome } = await tx.propriedade.findUniqueOrThrow({ where: { id: propriedadeId }, select: { nome: true } });
  throw new ContasSemelhantesError({ token: assinatura, propriedadeNome, contas });
}

export async function auditarConfirmacaoContaSemelhanteTx(
  tx: Prisma.TransactionClient,
  conta: { id: string; propriedadeId: number },
  usuarioId: number | null | undefined,
  correspondencias: Pick<ContaSemelhante, "id" | "correspondencia">[],
) {
  if (correspondencias.length === 0) return;
  await auditar(tx, {
    entidade: "ContaFinanceira", entidadeId: conta.id, acao: "CONFIRMADA_CONTA_SEMELHANTE", usuarioId,
    depois: { propriedadeId: conta.propriedadeId, correspondencias },
  });
}
