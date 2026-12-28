import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { env } from "../../env.js";
import { FinanceiroError } from "./regras.js";
import { movimentosContaVisiveis } from "./configuracao-gastos.js";

function ordenar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenar);
  if (valor && typeof valor === "object") return Object.fromEntries(Object.entries(valor).sort(([a], [b]) => a.localeCompare(b)).map(([chave, item]) => [chave, ordenar(item)]));
  return valor;
}

export function hashConfirmacao(valor: unknown) {
  return crypto.createHash("sha256").update(JSON.stringify(ordenar(JSON.parse(JSON.stringify(valor))))).digest("hex");
}

export function assinarConfirmacao(escopo: string, dados: unknown) {
  return crypto.createHmac("sha256", env.JWT_SECRET).update(`fazendinha:${escopo}:v1:${hashConfirmacao(dados)}`).digest("hex");
}

export function conferirAssinaturaConfirmacao(assinatura: string, token?: string) {
  return !!token && /^[a-f0-9]{64}$/.test(token) && crypto.timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(assinatura, "hex"));
}

export const versaoComercialLeitePublica = { id: true, retiradaId: true, versao: true, motivo: true, criadoEm: true } as const;
export const compromissosConfirmados = {
  orderBy: [{ numeroParcela: "asc" }, { seq: "asc" }],
  include: { liquidacoes: { include: { transacao: true } } },
} as const satisfies Prisma.OperacaoInclude["compromissos"];
export const includeOperacaoConfirmada = { itens: true, compromissos: compromissosConfirmados, transacoes: { include: { movimentos: movimentosContaVisiveis } }, movimentosEstoque: true,
  versaoComercialLeite: { select: versaoComercialLeitePublica },
  documentos: { select: { id: true, tipo: true, nome: true, numero: true, mimeType: true, tamanhoBytes: true, createdAt: true } }, parceiro: true } as const;

/** ReadCommitted: o segundo envio lê o recibo só depois do commit do primeiro.
 * A chave é por ação. Uma mudança de autor, sítio ou conteúdo nunca reutiliza o recibo. */
export async function reservarConfirmacaoTx(
  tx: Prisma.TransactionClient,
  acao: "TRANSFERENCIA_CONFIRMADA" | "AJUSTE_CONTAGEM",
  input: { chave?: string; propriedadeId: number; usuarioId?: number | null },
  conflito: () => Error,
) {
  if (!input.chave) return null;
  const entidade = acao === "TRANSFERENCIA_CONFIRMADA" ? "TransacaoFinanceira" : "Operacao";
  const identidade = { chave: input.chave, hash: hashConfirmacao(input), propriedadeId: input.propriedadeId };
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`confirmacao:${acao}:${input.chave}`}))`;
  const anterior = await tx.auditoriaFinanceira.findFirst({ where: {
    entidade, acao, estadoPosterior: { path: ["chave"], equals: input.chave },
  } });
  if (anterior) {
    const salvo = anterior.estadoPosterior as { hash: string; propriedadeId: number };
    const autor = input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null;
    if (salvo.hash !== identidade.hash || salvo.propriedadeId !== input.propriedadeId || anterior.usuarioId !== autor) throw conflito();
  }
  return { identidade, anterior };
}

export async function conferirReenvioOperacaoTx(tx: Prisma.TransactionClient, input: { chave?: string; propriedadeId: number; usuarioId?: number | null }) {
  if (!input.chave) return null;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fin-confirmacao:${input.chave}`}))`;
  const anterior = await tx.auditoriaFinanceira.findFirst({ where: { acao: "CONFIRMACAO_OPERACAO_IDEMPOTENTE", estadoPosterior: { path: ["chave"], equals: input.chave } } });
  if (!anterior) return null;
  const resultado = anterior.estadoPosterior as { hash: string; propriedadeId: number };
  const autor = input.usuarioId && input.usuarioId > 0 ? input.usuarioId : null;
  if (resultado.hash !== hashConfirmacao(input) || resultado.propriedadeId !== input.propriedadeId || anterior.usuarioId !== autor) throw new FinanceiroError("CONFLITO", "Chave de reenvio usada com outros dados. Confira a operação antes de confirmar novamente.");
  return tx.operacao.findUniqueOrThrow({ where: { id: anterior.entidadeId }, include: includeOperacaoConfirmada });
}
