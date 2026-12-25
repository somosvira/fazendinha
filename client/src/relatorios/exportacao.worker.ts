import type { PedidoArquivo, RespostaArquivo } from "./exportacao";

// A conversão de uma emissão inteira pode ocupar a CPU por alguns segundos.
// O worker recebe apenas o resultado autorizado e os metadados das suas fontes.
self.onmessage = async ({ data: { catalogo, resultado, formato } }: MessageEvent<PedidoArquivo>) => {
  try {
    const bytes =
      formato === "csv"
        ? new TextEncoder().encode((await import("./dados")).textoCSV(catalogo, resultado))
        : formato === "xlsx"
          ? (await import("./excel")).gerarExcel(catalogo, resultado)
          : (await import("./pdf")).gerarPdf(catalogo, resultado);
    self.postMessage({ bytes } satisfies RespostaArquivo, { transfer: [bytes.buffer] });
  } catch (erro) {
    self.postMessage({
      erro: erro instanceof Error ? erro.message : "Não foi possível preparar o arquivo.",
    } satisfies RespostaArquivo);
  }
};
