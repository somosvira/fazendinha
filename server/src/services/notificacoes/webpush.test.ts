import { describe, expect, it } from "vitest";
import { base64url, cabecalhoVapid, cifrarConteudo, deBase64url, enviarPush, gerarChavesVapid } from "./webpush.js";

const subtle = globalThis.crypto.subtle;
const texto = new TextEncoder();

async function parDeChaves(privada: string, publica: string, uso: "ECDH" | "ECDSA"): Promise<CryptoKeyPair> {
  const pub = deBase64url(publica);
  const x = base64url(pub.slice(1, 33));
  const y = base64url(pub.slice(33));
  const alg = { name: uso, namedCurve: "P-256" };
  return {
    privateKey: await subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: privada, x, y }, alg, true, uso === "ECDH" ? ["deriveBits"] : ["sign"]),
    publicKey: await subtle.importKey("raw", pub as BufferSource, alg, true, uso === "ECDH" ? [] : ["verify"]),
  };
}

async function hmac(chave: Uint8Array, dados: Uint8Array) {
  const k = await subtle.importKey("raw", chave as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await subtle.sign("HMAC", k, dados as BufferSource));
}
async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) {
  return (await hmac(await hmac(sal, ikm), new Uint8Array([...info, 1]))).slice(0, n);
}

/** O que o aparelho faz ao receber: decifra com a chave privada dele. */
async function decifrarComoAparelho(corpo: Uint8Array, uaPar: CryptoKeyPair, segredo: Uint8Array): Promise<string> {
  const sal = corpo.slice(0, 16);
  const idlen = corpo[20];
  const asPublica = corpo.slice(21, 21 + idlen);
  const uaPublica = new Uint8Array(await subtle.exportKey("raw", uaPar.publicKey));
  const chaveAs = await subtle.importKey("raw", asPublica as BufferSource, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: chaveAs }, uaPar.privateKey, 256));
  const ikm = await hkdf(segredo, ecdh, new Uint8Array([...texto.encode("WebPush: info\0"), ...uaPublica, ...asPublica]), 32);
  const cek = await hkdf(sal, ikm, texto.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, texto.encode("Content-Encoding: nonce\0"), 12);
  const chave = await subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["decrypt"]);
  const claro = new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: nonce as BufferSource }, chave, corpo.slice(21 + idlen) as BufferSource));
  expect(claro[claro.length - 1]).toBe(2); // delimitador do último registro
  return new TextDecoder().decode(claro.slice(0, -1));
}

describe("Web Push", () => {
  it("reproduz o exemplo do RFC 8291", async () => {
    const asPar = await parDeChaves(
      "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      "ECDH",
    );
    const corpo = await cifrarConteudo(
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      texto.encode("When I grow up, I want to be a watermelon"),
      { sal: deBase64url("DGv6ra1nlYgDCS1FRnbzlw"), par: asPar },
    );
    expect(base64url(corpo)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("o aparelho decifra o aviso enviado", async () => {
    const uaPar = (await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const segredo = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const inscricao = { p256dh: base64url(new Uint8Array(await subtle.exportKey("raw", uaPar.publicKey))), auth: base64url(segredo) };
    const corpo = await cifrarConteudo(inscricao, texto.encode(JSON.stringify({ titulo: "Compra · R$ 1.250,00" })));
    expect(JSON.parse(await decifrarComoAparelho(corpo, uaPar, segredo))).toEqual({ titulo: "Compra · R$ 1.250,00" });
  });

  it("assina o VAPID para a origem do endpoint", async () => {
    const chaves = { ...(await gerarChavesVapid()), assunto: "mailto:suporte@exemplo.com" };
    const agora = Date.UTC(2026, 11, 4, 12);
    const cabecalho = await cabecalhoVapid("https://web.push.apple.com/QGuQyavXutnMH", chaves, agora);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(cabecalho)!;
    expect(k).toBe(chaves.publica);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(deBase64url(p)))).toEqual({
      aud: "https://web.push.apple.com", exp: agora / 1000 + 12 * 3600, sub: "mailto:suporte@exemplo.com",
    });
    const publica = await subtle.importKey("raw", deBase64url(chaves.publica) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const valida = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publica, deBase64url(s) as BufferSource, texto.encode(`${h}.${p}`));
    expect(valida).toBe(true);
  });

  it("marca como expirada a inscrição que o serviço recusa com 410", async () => {
    const uaPar = (await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const inscricao = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      p256dh: base64url(new Uint8Array(await subtle.exportKey("raw", uaPar.publicKey))),
      auth: base64url(new Uint8Array(16)),
    };
    const chaves = { ...(await gerarChavesVapid()), assunto: "mailto:suporte@exemplo.com" };
    let cabecalhos: Headers | undefined;
    const falso = (async (_url: string, init: RequestInit) => {
      cabecalhos = new Headers(init.headers);
      return new Response(null, { status: 410 });
    }) as unknown as typeof fetch;
    expect(await enviarPush(inscricao, { titulo: "x" }, chaves, { fetch: falso })).toEqual({ ok: false, status: 410, expirada: true });
    expect(cabecalhos?.get("Content-Encoding")).toBe("aes128gcm");
    expect(cabecalhos?.get("TTL")).toBe("86400");
  });
});
