import { SanidadeApiError } from "./api";

// Um erro de infraestrutura pode chegar depois de o servidor gravar o lote.
export function recusaConfirmada(erro: unknown, envioJaPendente: boolean): erro is SanidadeApiError {
  if (!(erro instanceof SanidadeApiError)) return false;
  // A autenticação pode impedir que o reenvio consulte a confirmação anterior.
  if (envioJaPendente && (erro.status === 401 || erro.status === 403)) return false;
  return erro.status == null || (erro.status < 500 && erro.status !== 408 && erro.status !== 429);
}

type Registro = { animalId: string; id: string };

export const AVISO_ENVIO_PENDENTE = "Não foi possível confirmar o recebimento. Tente novamente com os mesmos dados para evitar duplicidade.";

export function reciboCompleto(resultado: unknown, animais: { animalId: string }[]): resultado is Registro[] {
  if (!Array.isArray(resultado) || resultado.length !== animais.length) return false;
  const esperados = new Set(animais.map(v => v.animalId));
  const ids = new Set<string>();
  for (const item of resultado) {
    if (typeof item?.id !== "string" || !item.id.trim() || ids.has(item.id) || !esperados.delete(item.animalId)) return false;
    ids.add(item.id);
  }
  return esperados.size === 0;
}
