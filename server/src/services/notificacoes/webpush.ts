// Envio de Web Push sem biblioteca: criptografia aes128gcm (RFC 8291) e
// assinatura VAPID (RFC 8292) com WebCrypto, que existe no Node e no Worker.
// O conteúdo vai cifrado para o aparelho; o serviço de push (Apple, Google,
// Mozilla) só repassa.

export type InscricaoDestino = { endpoint: string; p256dh: string; auth: string };
export type ChavesVapid = { publica: string; privada: string; assunto: string };
export type ResultadoEnvio = { ok: true } | { ok: false; status: number; expirada: boolean };

const subtle = globalThis.crypto.subtle;
const texto = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deBase64url(valor: string): Uint8Array {
  const b64 = valor.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function juntar(...partes: Uint8Array[]): Uint8Array {
  const total = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) { total.set(p, i); i += p.length; }
  return total;
}

async function hmac(chave: Uint8Array, dados: Uint8Array): Promise<Uint8Array> {
  const k = await subtle.importKey("raw", chave as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await subtle.sign("HMAC", k, dados as BufferSource));
}

/** HKDF de um bloco só (até 32 bytes), como no RFC 8291. */
async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, tamanho: number): Promise<Uint8Array> {
  const prk = await hmac(sal, ikm);
  return (await hmac(prk, juntar(info, new Uint8Array([1])))).slice(0, tamanho);
}

/** Gera um par de chaves VAPID (base64url): a pública vai para o app, a privada fica no servidor. */
export async function gerarChavesVapid(): Promise<{ publica: string; privada: string }> {
  const par = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const publica = new Uint8Array(await subtle.exportKey("raw", par.publicKey));
  const jwk = await subtle.exportKey("jwk", par.privateKey);
  return { publica: base64url(publica), privada: jwk.d! };
}

async function chavePrivadaVapid(chaves: ChavesVapid): Promise<CryptoKey> {
  const pub = deBase64url(chaves.publica);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID_PUBLIC_KEY inválida");
  return subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", d: chaves.privada, x: base64url(pub.slice(1, 33)), y: base64url(pub.slice(33)), ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}

/** Cabeçalho Authorization do VAPID para a origem do endpoint (JWT ES256, 12 h). */
export async function cabecalhoVapid(endpoint: string, chaves: ChavesVapid, agora = Date.now()): Promise<string> {
  const json = (v: unknown) => base64url(texto.encode(JSON.stringify(v)));
  const corpo = `${json({ typ: "JWT", alg: "ES256" })}.${json({
    aud: new URL(endpoint).origin,
    exp: Math.floor(agora / 1000) + 12 * 3600,
    sub: chaves.assunto,
  })}`;
  // WebCrypto já devolve a assinatura como r||s (formato JOSE).
  const assinatura = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await chavePrivadaVapid(chaves), texto.encode(corpo)));
  return `vapid t=${corpo}.${base64url(assinatura)}, k=${chaves.publica}`;
}

/** Cifra o conteúdo para a inscrição (aes128gcm, um registro só). */
export async function cifrarConteudo(
  inscricao: Pick<InscricaoDestino, "p256dh" | "auth">,
  conteudo: Uint8Array,
  aleatorio: { sal?: Uint8Array; par?: CryptoKeyPair } = {},
): Promise<Uint8Array> {
  const uaPublica = deBase64url(inscricao.p256dh);
  const segredo = deBase64url(inscricao.auth);
  const par = aleatorio.par ?? ((await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const asPublica = new Uint8Array(await subtle.exportKey("raw", par.publicKey));
  const chaveUa = await subtle.importKey("raw", uaPublica as BufferSource, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const compartilhado = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: chaveUa }, par.privateKey, 256));

  const ikm = await hkdf(segredo, compartilhado, juntar(texto.encode("WebPush: info\0"), uaPublica, asPublica), 32);
  const sal = aleatorio.sal ?? globalThis.crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, texto.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, texto.encode("Content-Encoding: nonce\0"), 12);

  const chave = await subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce as BufferSource }, chave, juntar(conteudo, new Uint8Array([2])) as BufferSource));

  const cabecalho = new Uint8Array(16 + 4 + 1 + asPublica.length);
  cabecalho.set(sal, 0);
  new DataView(cabecalho.buffer).setUint32(16, 4096);
  cabecalho[20] = asPublica.length;
  cabecalho.set(asPublica, 21);
  return juntar(cabecalho, cifrado);
}

/** Envia um aviso. 404/410 = inscrição que o aparelho desfez: apagar. */
export async function enviarPush(
  inscricao: InscricaoDestino,
  conteudo: unknown,
  chaves: ChavesVapid,
  opcoes: { ttlSegundos?: number; urgencia?: "normal" | "high"; fetch?: typeof fetch } = {},
): Promise<ResultadoEnvio> {
  const corpo = await cifrarConteudo(inscricao, texto.encode(JSON.stringify(conteudo)));
  const resposta = await (opcoes.fetch ?? fetch)(inscricao.endpoint, {
    method: "POST",
    headers: {
      Authorization: await cabecalhoVapid(inscricao.endpoint, chaves),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(opcoes.ttlSegundos ?? 24 * 3600),
      Urgency: opcoes.urgencia ?? "normal",
    },
    body: corpo as BodyInit,
  });
  if (resposta.ok) return { ok: true };
  return { ok: false, status: resposta.status, expirada: resposta.status === 404 || resposta.status === 410 };
}
