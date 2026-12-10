import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../env.js";
import { AssistenteError } from "./tipos.js";
export function emitirLocucao(
  texto: string,
  contextoHistorico: string,
): string | undefined {
  if (!env.JWT_SECRET || texto.length > 4000 || !texto.trim()) return;
  const corpo = Buffer.from(
    JSON.stringify({
      texto,
      contextoHistorico,
      expira: Date.now() + 900_000,
    }),
  ).toString("base64url");
  return `${corpo}.${createHmac("sha256", env.JWT_SECRET).update(corpo).digest("base64url")}`;
}
export function lerLocucao(token: string, contextoHistorico: string): string {
  try {
    const [corpo, assinatura, extra] = token.split(".");
    const esperado = createHmac("sha256", env.JWT_SECRET)
      .update(corpo)
      .digest();
    const recebido = Buffer.from(assinatura, "base64url");
    if (
      extra ||
      esperado.length !== recebido.length ||
      !timingSafeEqual(esperado, recebido)
    )
      throw new Error();
    const dados = JSON.parse(Buffer.from(corpo, "base64url").toString());
    if (
      dados.contextoHistorico !== contextoHistorico ||
      dados.expira < Date.now()
    )
      throw new Error();
    return dados.texto;
  } catch {
    throw new AssistenteError(
      "VALIDACAO",
      "Esta resposta não pode mais ser ouvida. Faça a consulta novamente.",
    );
  }
}
