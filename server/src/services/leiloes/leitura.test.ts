import { describe, expect, it, vi } from "vitest";
import { extrairDocumento, LeituraFalhouError, LeituraIndisponivelError, SCHEMA_EXTRACAO } from "./leitura.js";

const valida = {
  tipoDocumento: "NOTA_LEILAO",
  leilao: { nome: "Leilão X", data: "2026-11-28", lote: "12", leiloeiraNome: "Leilões X", leiloeiraDocumento: null, vendedor: null, numeroNota: null },
  animal: { nome: "Aurora", registro: null, sexo: "F", nascimento: null },
  valores: { lanceParcela: 18000, parcelas: 30, comissaoPct: 8, total: null },
  plano: [], compradores: [], evidencias: [],
};
const cliente = (output_text: string) => ({ responses: { create: vi.fn(async () => ({ status: "completed", output_text })) } });
const pdf = { buffer: Buffer.from("%PDF-1.4 teste"), mimeType: "application/pdf", nome: "nota.pdf" };

describe("extrairDocumento", () => {
  it("sem chave da OpenAI, a leitura fica indisponível", async () => {
    await expect(extrairDocumento(pdf, null)).rejects.toBeInstanceOf(LeituraIndisponivelError);
  });

  it("PDF vai como input_file, com saída por JSON Schema estrito e sem ferramentas", async () => {
    const c = cliente(JSON.stringify(valida));
    const r = await extrairDocumento(pdf, c as never);
    expect(r.leilao.lote).toBe("12");
    const pedido = (c.responses.create.mock.calls[0] as unknown[])[0] as { input: { content: { type: string }[] }[]; text: { format: { type: string; strict: boolean } }; tools?: unknown };
    expect(pedido.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(pedido.tools).toBeUndefined();
    expect(pedido.input.at(-1)!.content.some((p) => p.type === "input_file")).toBe(true);
  });

  it("não devolve a mensagem bruta do provedor", async () => {
    const c = cliente("");
    c.responses.create.mockRejectedValueOnce(new Error("dados privados da conta ou do documento"));
    await expect(extrairDocumento(pdf, c as never)).rejects.toMatchObject({ message: "A leitura automática falhou." });
  });

  it("foto vai como input_image", async () => {
    const c = cliente(JSON.stringify(valida));
    await extrairDocumento({ buffer: Buffer.from([0xff, 0xd8, 0xff]), mimeType: "image/jpeg", nome: "nota.jpg" }, c as never);
    const pedido = (c.responses.create.mock.calls[0] as unknown[])[0] as { input: { content: { type: string }[] }[] };
    expect(pedido.input.at(-1)!.content.some((p) => p.type === "input_image")).toBe(true);
  });

  it("resposta fora do formato é recusada, sem tentar de novo", async () => {
    const c = cliente(JSON.stringify({ ...valida, animal: { ...valida.animal, sexo: "fêmea" } }));
    await expect(extrairDocumento(pdf, c as never)).rejects.toBeInstanceOf(LeituraFalhouError);
    expect(c.responses.create).toHaveBeenCalledOnce();
  });

  it("o JSON Schema enviado é estrito: todo objeto fecha propriedades extras", () => {
    const objetos: Record<string, unknown>[] = [];
    const visitar = (n: unknown) => { if (n && typeof n === "object") { const o = n as Record<string, unknown>; if (o.type === "object") objetos.push(o); Object.values(o).forEach(visitar); } };
    visitar(SCHEMA_EXTRACAO);
    expect(objetos.length).toBeGreaterThan(5);
    expect(objetos.every((o) => o.additionalProperties === false && Array.isArray(o.required))).toBe(true);
  });
});
