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
const emCurso = new Map<string, Promise<unknown>>();

export function chaveConsulta(...partes: unknown[]): string {
  const usuario = getUsuario();
  return JSON.stringify([usuario?.id ?? null, usuario?.dono, usuario?.areas, usuario?.flags, getPropriedadeAtiva(), ...partes]);
}

export function lerConsulta<T>(chave: string): T | undefined {
  const entrada = cache.get(chave);
  if (!entrada) return undefined;
  if (Date.now() - entrada.em > VALIDADE_MS) { cache.delete(chave); return undefined; }
  return entrada.valor as T;
}

export function acessoNegado(erro: unknown) {
  return erro instanceof Error && "status" in erro && (erro.status === 401 || erro.status === 403);
}

/** Uma leitura iniciada antes de outra leitura ou de uma escrita não pode
 * substituir o resultado atual, mesmo se a tela original já tiver fechado. */
export async function consultarComCache<T>(chave: string, pedido: Promise<T>): Promise<T> {
  emCurso.set(chave, pedido);
  try {
    const valor = await pedido;
    if (emCurso.get(chave) === pedido) cache.set(chave, { valor, em: Date.now() });
    return valor;
  } catch (erro) {
    // A tela mantém as edições locais. Ao reabrir ou tentar de novo, uma
    // consulta que falhou precisa aguardar a nova resposta antes de exibir dados.
    const cancelada = erro != null && typeof erro === "object" && "name" in erro && erro.name === "AbortError";
    if (emCurso.get(chave) === pedido && !cancelada) cache.delete(chave);
    throw erro;
  } finally {
    if (emCurso.get(chave) === pedido) emCurso.delete(chave);
  }
}

export function limparConsultasEstoque(): void {
  emCurso.clear();
  cache.clear();
}
