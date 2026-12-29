import { conflitoTransacaoValidada, transacaoValidada } from "../../lib/transacao-validada.js";
import { Prisma } from "@prisma/client";
import { RebanhoError } from "./rebanho/regras.js";

export function conflitoTransacaoPecuaria(erro: unknown): boolean {
  return conflitoTransacaoValidada(erro);
}

// O gatilho proteger_localizacao_consumo_v3 bloqueia também baixas,
// correções e desfazimentos que mudam o efetivo de um período fechado.
// Não trate outras violações de CHECK como conflitos de movimentação.
function conflitoDeConsumo(erro: unknown): RebanhoError | null {
  if (!(erro instanceof Error)) return null;
  const meta = erro instanceof Prisma.PrismaClientKnownRequestError ? erro.meta : undefined;
  const adapter = meta?.driverAdapterError as { cause?: unknown } | undefined;
  const causa = (adapter?.cause ?? erro.cause) as Record<string, unknown> | undefined;
  const codigo = causa?.originalCode ?? causa?.code ?? meta?.code;
  const mensagem = causa?.originalMessage ?? causa?.message ?? meta?.database_error ?? meta?.message ?? erro.message;
  if (typeof mensagem !== "string") return null;
  if (codigo === "23P01" && mensagem.includes("FechamentoConsumo_sem_sobreposicao")) {
    return new RebanhoError("CONFLITO", "Este lote já tem consumo confirmado em parte ou em todo o período. Confira os fechamentos em Nutrição antes de confirmar novamente.");
  }
  if (!mensagem.includes("localização altera animal-dias do fechamento ")) return null;
  if (codigo === "23514" || (codigo == null && (mensagem.includes("23514") ||
    (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2004")))) {
    return new RebanhoError("CONFLITO", "Esta mudança de lote ou data afetaria um fechamento de consumo confirmado. Confira o período em Nutrição e estorne o fechamento antes de alterar a localização.");
  }
  return null;
}

const TIMEOUT_PADRAO_MS = 30_000;
// Calibrado para produção (Worker → Neon por WebSocket): cada cadastro faz ~20–30 consultas em sequência.
const TIMEOUT_POR_ANIMAL_MS = 600;
const TIMEOUT_TETO_MS = 120_000;

/** Limite de tempo da transação que cadastra, baixa ou reativa vários animais: base + 600 ms por animal, até 120 s. */
export function timeoutTransacaoAnimais(animais: number): number {
  return Math.min(TIMEOUT_PADRAO_MS + TIMEOUT_POR_ANIMAL_MS * Math.max(0, Math.trunc(animais)), TIMEOUT_TETO_MS);
}

/** Reexecuta toda a confirmação, inclusive a leitura da chave idempotente. */
export async function transacaoPecuaria<T>(executar: (tx: Prisma.TransactionClient) => Promise<T>, opcoes: { timeout?: number } = {}): Promise<T> {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await transacaoValidada(executar, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: opcoes.timeout ?? TIMEOUT_PADRAO_MS });
    } catch (erro) {
      const conflito = conflitoDeConsumo(erro);
      if (conflito) throw conflito;
      if (!conflitoTransacaoPecuaria(erro) || tentativa >= 3) throw erro;
    }
  }
}
