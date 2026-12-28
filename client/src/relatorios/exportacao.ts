import { textoCSV, type Catalogo, type Resultado } from "./dados";

export type FormatoArquivo = "pdf" | "xlsx" | "csv";
export type PedidoArquivo = { catalogo: Catalogo; resultado: Resultado; formato: FormatoArquivo };
export type RespostaArquivo = { bytes: Uint8Array } | { erro: string };
const tipos = {
  csv: "text/csv;charset=utf-8",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function baixarArquivo(r: Resultado, formato: FormatoArquivo, conteudo: BlobPart) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipos[formato] }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "Terrano - " + r.definicao.nome.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-") + "." + formato;
  try {
    a.click();
  } finally {
    setTimeout(URL.revokeObjectURL.bind(URL, url), 30000);
  }
}

function validarEmissao(c: Catalogo, r: Resultado) {
  if (!c.podeExportar || !c.propriedadeId || c.sitios.length !== 1 || c.sitios[0].id !== c.propriedadeId)
    throw new Error("Selecione um sítio com permissão para exportar.");
  if (
    !r.id ||
    !r.tabelas.length ||
    r.tabelas.length !== r.definicao.secoes.length ||
    r.tabelas.some(
      (t, i) =>
        t.total !== t.linhas.length || t.linhas.some((l) => l.length !== r.definicao.secoes[i].colunas.length),
    )
  )
    throw new Error("A emissão está incompleta. Reabra o relatório antes de baixar.");
}

export async function baixarEmissao(c: Catalogo, r: Resultado, formato: FormatoArquivo, signal: AbortSignal) {
  signal.throwIfAborted();
  validarEmissao(c, r);
  if (formato === "csv") {
    // A conversão de 125 mil células textuais já ultrapassa 100 ms no desktop.
    // Evite o custo de iniciar e alimentar o worker nas exportações pequenas.
    const celulas = r.tabelas.reduce((n, t, i) => n + t.total * r.definicao.secoes[i].colunas.length, 0);
    if (celulas <= 25_000 || typeof Worker === "undefined") return baixarArquivo(r, formato, textoCSV(c, r));
  }
  const fontes = new Set(r.definicao.secoes.flatMap((s) => [s.fonte, ...s.colunas.map((x) => x.fonte)]));
  const catalogo: Catalogo = {
    ...c,
    fontes: c.fontes.filter((f) => fontes.has(f.id)),
    modelos: c.modelos.filter(
      (m) => m.id === r.definicao.modelo || m.variacoes?.some((v) => v.id === r.definicao.modelo),
    ),
    salvos: [],
    emissoes: [],
  };
  const worker = new Worker(new URL("./exportacao.worker.ts", import.meta.url), { type: "module" });
  let cancelar: () => void = () => {};
  try {
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      cancelar = () => reject(signal.reason);
      signal.addEventListener("abort", cancelar, { once: true });
      worker.onmessage = ({ data }: MessageEvent<RespostaArquivo>) => {
        if ("erro" in data) reject(new Error(data.erro));
        else resolve(data.bytes);
      };
      worker.onerror = worker.onmessageerror = () =>
        reject(new Error("Não foi possível preparar o arquivo. Tente baixar novamente."));
      worker.postMessage({ catalogo, resultado: r, formato } satisfies PedidoArquivo);
    });
    signal.throwIfAborted();
    baixarArquivo(r, formato, bytes as BlobPart);
  } finally {
    signal.removeEventListener("abort", cancelar);
    worker.terminate();
  }
}
