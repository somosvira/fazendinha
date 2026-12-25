// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { baixarEmissao, type PedidoArquivo } from "./exportacao";
import { type Catalogo, type Resultado } from "./dados";

function preparar() {
  const c: Catalogo = {
    sitios: [{ id: 9, nome: "Fazenda Teste" }],
    propriedadeId: 9,
    usuarioId: 1,
    fontes: [],
    modelos: [],
    salvos: [],
    emissoes: [],
    podeExportar: true,
  };
  const r: Resultado = {
    id: "emitida",
    criadoEm: "2026-12-04",
    definicao: {
      versao: 1,
      nome: "Leite / dezembro",
      inicio: "2026-12-01",
      fim: "2026-12-04",
      descricao: "",
      secoes: [{ fonte: "ordenhas", filtros: [], colunas: [{ fonte: "ordenhas", campo: "litros" }] }],
    },
    tabelas: [{ total: 1, linhas: [[88.5]], avisos: [] }],
  };
  c.emissoes = [r];
  c.salvos = [{ id: "outra", definicao: r.definicao, proprio: true, compartilhado: false, versao: 1 }];
  const terminate = vi.fn(),
    postMessage = vi.fn<(p: PedidoArquivo) => void>();
  const workers: any[] = [];
  class W {
    terminate = terminate;
    postMessage = postMessage;
    constructor() {
      workers.push(this);
    }
  }
  vi.stubGlobal("Worker", W);
  const create = vi.fn(() => "blob:teste");
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = vi.fn();
    },
  );
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  return { c, r, terminate, postMessage, workers, create, downloads, ctl: new AbortController() };
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("Download de emissões", () => {
  it("baixa o CSV pequeno sem worker, com nome compatível e liberação da URL temporária", async () => {
    vi.useFakeTimers();
    const { c, r, workers, create, downloads, ctl } = preparar();
    c.fontes.push({
      id: "ordenhas", nome: "Ordenhas", eixo: "Leite", linha: "Ordenha", porAnimal: false,
      temData: true, campos: [{ id: "litros", nome: "Litros", tipo: "numero" }], padrao: ["litros"],
    });
    r.definicao.nome = "Leite: dezembro/2026?";
    await baixarEmissao(c, r, "csv", ctl.signal);
    expect(downloads).toEqual(["Terrano - Leite- dezembro-2026-.csv"]);
    expect(workers).toHaveLength(0);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8" }));
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:teste");
  });

  it.each([
    ["pdf", "application/pdf"],
    ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["csv", "text/csv;charset=utf-8"],
  ] as const)(
    "entrega um %s com a emissão completa e exclui definições privadas do catálogo enviado ao worker",
    async (formato, mime) => {
      const { c, r, workers, postMessage, terminate, create, downloads, ctl } = preparar();
      if (formato === "csv") {
        r.tabelas[0].total = 25_001;
        r.tabelas[0].linhas = Array.from({ length: 25_001 }, (_, i) => [i]);
      }
      const p = baixarEmissao(c, r, formato, ctl.signal);
      expect(postMessage.mock.calls[0][0]).toMatchObject({
        formato,
        catalogo: { emissoes: [], salvos: [] },
        resultado: r,
      });
      workers[0].onmessage({ data: { bytes: new Uint8Array([1, 2, 3]) } });
      await p;
      expect(downloads).toEqual(["Terrano - Leite - dezembro." + formato]);
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: mime, size: 3 }));
      expect(terminate).toHaveBeenCalledOnce();
    },
  );
  it("recusa a prévia, falta de permissão e sítio incompatível, sem enviar à conversão", async () => {
    const { c, r, ctl, postMessage } = preparar();
    await expect(baixarEmissao({ ...c, podeExportar: false }, r, "pdf", ctl.signal)).rejects.toThrow(/permissão/);
    await expect(baixarEmissao({ ...c, propriedadeId: 7 }, r, "pdf", ctl.signal)).rejects.toThrow(/sítio/);
    await expect(
      baixarEmissao(c, { ...r, tabelas: [{ ...r.tabelas[0], total: 77 }] }, "xlsx", ctl.signal),
    ).rejects.toThrow(/incompleta/);
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("encerra a conversão ao sair da tela e não baixa um resultado de outro contexto", async () => {
    const { c, r, ctl, downloads, terminate } = preparar();
    const promessa = baixarEmissao(c, r, "xlsx", ctl.signal);
    ctl.abort();
    await expect(promessa).rejects.toMatchObject({ name: "AbortError" });
    expect(downloads).toHaveLength(0);
    expect(terminate).toHaveBeenCalledOnce();
  });
  it("repassa o erro da geração e libera o worker", async () => {
    const { c, r, ctl, downloads, terminate, workers } = preparar();
    const promessa = baixarEmissao(c, r, "pdf", ctl.signal);
    workers[0].onmessage({ data: { erro: "Limite do PDF" } });
    await expect(promessa).rejects.toThrow("Limite do PDF");
    expect(downloads).toHaveLength(0);
    expect(terminate).toHaveBeenCalledOnce();
  });
});
