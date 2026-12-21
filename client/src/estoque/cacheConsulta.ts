import { getUsuario } from "../lib/auth";
import { getPropriedadeAtiva } from "../propriedadeScope";

/**
 * Último resultado das consultas do Estoque, só em memória: ao voltar de uma operação ou
 * da ficha, a tela aparece na hora com o que já tinha e a busca nova roda por baixo.
 * A chave leva usuário e sítio ativo: outra pessoa ou outro sítio nunca reaproveita
 * dados (nem valores de quem pode vê-los). Qualquer escrita do Estoque limpa tudo.
 */
const VALIDADE_MS = 10 * 60 * 1000;
const cache = new Map<string, { valor: unknown; em: number }>();

export function chaveConsulta(...partes: unknown[]): string {
  return JSON.stringify([getUsuario()?.id ?? null, getPropriedadeAtiva(), ...partes]);
}

export function lerConsulta<T>(chave: string): T | undefined {
  const entrada = cache.get(chave);
  if (!entrada) return undefined;
  if (Date.now() - entrada.em > VALIDADE_MS) { cache.delete(chave); return undefined; }
  return entrada.valor as T;
}

export function gravarConsulta(chave: string, valor: unknown): void {
  cache.set(chave, { valor, em: Date.now() });
}

export function limparConsultasEstoque(): void {
  cache.clear();
}
