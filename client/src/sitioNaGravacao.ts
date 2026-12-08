// Quando uma gravação chega ao servidor sem sítio (visão "Todos os sítios" com 2+ sítios), o
// servidor recusa com a mensagem abaixo. Em vez de mostrar o erro, perguntamos o sítio e
// reenviamos o mesmo pedido só com o sítio escolhido: o formulário continua preenchido e o
// sítio global não muda (trocá-lo remontaria a tela).

/** Mesma frase de `MENSAGEM_SITIO_OBRIGATORIO` no servidor; as rotas variam status e código. */
export const MENSAGEM_SITIO_OBRIGATORIO = "Escolha um sítio no seletor de sítio antes de registrar.";

type Perguntar = () => Promise<number | null>;
let perguntar: Perguntar | null = null;

/** O diálogo de escolha se registra aqui enquanto estiver montado. */
export function registrarPerguntaSitio(fn: Perguntar): () => void {
  perguntar = fn;
  return () => { if (perguntar === fn) perguntar = null; };
}

const METODOS_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

export function precisaPerguntarSitio(metodo: string, url: string, headers: Headers): boolean {
  return !METODOS_LEITURA.has(metodo.toUpperCase()) && /^\/api\//.test(url) && !headers.has("X-Propriedade-Id");
}

export function ehRecusaSemSitio(status: number, corpo: unknown): boolean {
  return status >= 400 && status < 500 && !!corpo && typeof corpo === "object"
    && (corpo as { error?: unknown }).error === MENSAGEM_SITIO_OBRIGATORIO;
}

/** Envolve o fetch da janela uma única vez. Pedidos com `Request` como entrada passam direto. */
export function instalarSitioNaGravacao(alvo: typeof window = window): void {
  const marcado = alvo as typeof window & { __terranoSitioNaGravacao?: boolean };
  if (marcado.__terranoSitioNaGravacao) return;
  marcado.__terranoSitioNaGravacao = true;
  const original = alvo.fetch.bind(alvo);
  alvo.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const resposta = await original(entrada, init);
    if (!perguntar || resposta.ok || entrada instanceof Request) return resposta;
    const url = entrada instanceof URL ? entrada.pathname : String(entrada);
    const metodo = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    if (!precisaPerguntarSitio(metodo, url, headers)) return resposta;
    let corpo: unknown = null;
    try { corpo = await resposta.clone().json(); } catch { return resposta; }
    if (!ehRecusaSemSitio(resposta.status, corpo)) return resposta;
    const sitio = await perguntar();
    if (sitio == null) return resposta;
    headers.set("X-Propriedade-Id", String(sitio));
    return original(entrada, { ...init, headers });
  };
}
