import { beforeEach, describe, expect, it, vi } from "vitest";

type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => {
  const estado = { documentos: [] as Linha[], propostas: [] as Linha[], docsFin: [] as Linha[], config: null as Linha | null, parceiros: [] as Linha[], auditoria: [] as Linha[] };
  let seq = 0;
  const id = () => `id-${++seq}`;
  const casa = (linha: Linha, where: Linha) => Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && "in" in (v as Linha)) return ((v as { in: unknown[] }).in).includes(linha[k]);
    return linha[k] === v;
  });
  const comDocs = (p: Linha | undefined) => p && { ...p, documentos: estado.documentos.filter((d) => d.propostaId === p.id) };
  const db = {
    documentoArremate: {
      findUnique: vi.fn(async ({ where }: { where: Linha }) => estado.documentos.find((d) => casa(d, where)) ?? null),
      findFirst: vi.fn(async ({ where }: { where: Linha }) => estado.documentos.find((d) => casa(d, where)) ?? null),
      create: vi.fn(async ({ data }: { data: Linha }) => { const d = { id: id(), criadoEm: new Date("2026-12-01T10:00:00Z"), ...data }; estado.documentos.push(d); return d; }),
    },
    propostaArremate: {
      findFirst: vi.fn(async ({ where }: { where: Linha }) => comDocs(estado.propostas.find((p) => casa(p, where))) ?? null),
      findMany: vi.fn(async ({ where }: { where: Linha }) => estado.propostas.filter((p) => casa(p, where)).map(comDocs)),
      create: vi.fn(async ({ data }: { data: Linha }) => { const p = { id: id(), criadoEm: new Date("2026-12-01T10:00:00Z"), arremateId: null, motivo: null, ...data }; estado.propostas.push(p); return p; }),
      update: vi.fn(async ({ where, data }: { where: Linha; data: Linha }) => { const p = estado.propostas.find((x) => x.id === where.id)!; Object.assign(p, data); return p; }),
      updateMany: vi.fn(async ({ where, data }: { where: Linha; data: Linha }) => { const ps = estado.propostas.filter((p) => casa(p, where)); ps.forEach((p) => Object.assign(p, data)); return { count: ps.length }; }),
    },
    documentoFinanceiro: {
      findMany: vi.fn(async ({ where }: { where: Linha }) => estado.docsFin.filter((d) => casa(d, where))),
      create: vi.fn(async ({ data }: { data: Linha }) => { const d = { id: id(), ...data }; estado.docsFin.push(d); return d; }),
    },
    configuracaoLeiloes: {
      findUnique: vi.fn(async () => estado.config),
      upsert: vi.fn(async ({ create }: { create: Linha }) => { estado.config = { ...create }; return estado.config; }),
    },
    parceiro: { findMany: vi.fn(async () => estado.parceiros) },
    auditoriaPecuaria: { create: vi.fn(async ({ data }: { data: Linha }) => { estado.auditoria.push(data); return data; }) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const storage = { putObject: vi.fn(async ({ key }: { key: string }) => ({ storageDriver: "r2", bucket: "b", storageKey: key })), deleteObject: vi.fn(), getSignedDownloadUrl: vi.fn(async () => "https://r2/assinado") };
  return { estado, db, storage, reset: () => { estado.documentos = []; estado.propostas = []; estado.docsFin = []; estado.config = null; estado.parceiros = []; estado.auditoria = []; seq = 0; } };
});
vi.mock("../../db.js", () => ({ prisma: banco.db }));
vi.mock("../../lib/storage.js", () => ({ getStorage: async () => banco.storage }));
vi.mock("../pecuaria/transacao.js", () => ({ transacaoPecuaria: (fn: (tx: unknown) => unknown) => fn(banco.db) }));

import { descartarProposta, detalheProposta, detectarFormato, listarPropostas, receberDocumento, salvarConfiguracao, vincularPropostaTx } from "./caixa.js";
import { LeituraIndisponivelError } from "./leitura.js";
import type { ExtracaoDocumento } from "./leitura.calc.js";

const PDF = Buffer.from("%PDF-1.7\nnota de leilão");
const extracao = (extra: Partial<ExtracaoDocumento> = {}): ExtracaoDocumento => ({
  tipoDocumento: "NOTA_LEILAO",
  leilao: { nome: "Leilão Elite", data: "2026-11-28", lote: "12", leiloeiraNome: "Leilões Vale do Cedro", leiloeiraDocumento: null, vendedor: null, numeroNota: null },
  animal: { nome: "Aurora", registro: "VCED 1287", sexo: "F", nascimento: null },
  valores: { lanceParcela: 18000, parcelas: 30, comissaoPct: 8, total: null },
  plano: [], compradores: [], evidencias: [],
  ...extra,
});
const enviar = (buffer = PDF, ler: () => Promise<ExtracaoDocumento> = async () => extracao(), propriedadeId = 3) =>
  receberDocumento({ propriedadeId, usuarioId: 7, nome: "nota.pdf", buffer, origem: "UPLOAD" }, ler);

beforeEach(() => { banco.reset(); vi.clearAllMocks(); });

describe("detectarFormato", () => {
  it("reconhece PDF, JPG, PNG e WEBP pelos bytes, não pelo nome", () => {
    expect(detectarFormato(PDF)?.mimeType).toBe("application/pdf");
    expect(detectarFormato(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mimeType).toBe("image/jpeg");
    expect(detectarFormato(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))?.mimeType).toBe("image/png");
    expect(detectarFormato(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))?.mimeType).toBe("image/webp");
    expect(detectarFormato(Buffer.from("<html>"))).toBeNull();
  });
});

describe("receberDocumento", () => {
  it("guarda o arquivo, lê e cria uma proposta para conferir", async () => {
    const r = await enviar();
    expect(r).toMatchObject({ situacao: "PARA_CONFERIR", duplicado: false });
    expect(banco.storage.putObject).toHaveBeenCalledWith(expect.objectContaining({ key: expect.stringMatching(/\/leiloes\/documentos\/[a-f0-9]{64}\.pdf$/), contentType: "application/pdf" }));
    const proposta = banco.estado.propostas[0];
    expect(proposta).toMatchObject({ propriedadeId: 3, situacao: "PARA_CONFERIR", chaveDedupe: "leiloes vale do cedro|2026-11-28|12" });
    expect(banco.estado.documentos[0]).toMatchObject({ propostaId: proposta.id, tipoDetectado: "NOTA_LEILAO", origem: "UPLOAD" });
  });

  it("o mesmo arquivo de novo devolve a proposta existente sem ler outra vez", async () => {
    const primeira = await enviar();
    const ler = vi.fn(async () => extracao());
    const segunda = await enviar(PDF, ler);
    expect(segunda).toEqual({ ...primeira, duplicado: true });
    expect(ler).not.toHaveBeenCalled();
    expect(banco.estado.documentos).toHaveLength(1);
  });

  it("o mesmo arquivo em outro sítio é recusado, sem revelar a proposta", async () => {
    await enviar();
    await expect(enviar(PDF, async () => extracao(), 4)).rejects.toMatchObject({ code: "CONFLITO" });
  });

  it("outro documento do mesmo arremate (leiloeira + data + lote) junta na mesma proposta e reconsolida", async () => {
    const nota = await enviar();
    const conf = await enviar(Buffer.from("%PDF-1.7\nconfirmação"), async () => extracao({ tipoDocumento: "CONFIRMACAO", valores: { lanceParcela: 19000, parcelas: 30, comissaoPct: 8, total: null } }));
    expect(conf.propostaId).toBe(nota.propostaId);
    expect(banco.estado.propostas).toHaveLength(1);
    const campos = banco.estado.propostas[0].campos as { origens: Record<string, string>; tipos: string[] };
    expect(campos.origens["valores.lanceParcela"]).toBe("conferir");
    expect(campos.tipos).toEqual(["NOTA_LEILAO", "CONFIRMACAO"]);
  });

  it("sem chave da OpenAI, guarda o documento e a proposta fica ilegível com o motivo", async () => {
    const r = await enviar(PDF, async () => { throw new LeituraIndisponivelError(); });
    expect(r.situacao).toBe("ILEGIVEL");
    expect(banco.estado.propostas[0]).toMatchObject({ situacao: "ILEGIVEL", motivo: "Leitura automática indisponível: configure a chave da OpenAI.", chaveDedupe: null });
    expect(banco.estado.documentos[0]).toMatchObject({ erroLeitura: "Leitura automática indisponível: configure a chave da OpenAI." });
    expect(banco.estado.documentos[0].extracao ?? null).toBeNull();
    // Tudo é preenchido à mão: nenhum campo vira "para revisar".
    expect((banco.estado.propostas[0].campos as { origens: object }).origens).toEqual({});
    expect(banco.db.parceiro.findMany).not.toHaveBeenCalled();
    expect(banco.db.configuracaoLeiloes.findUnique).not.toHaveBeenCalled();
  });

  it("corrida com o mesmo arquivo: quem perde não apaga do R2 o arquivo de quem ganhou", async () => {
    const original = banco.db.documentoArremate.create.getMockImplementation()!;
    banco.db.documentoArremate.create.mockImplementationOnce(async (args: { data: Record<string, unknown> }) => {
      await original(args); // o envio concorrente gravou primeiro…
      throw Object.assign(new Error("unique"), { code: "P2002" }); // …e este perde no índice único do sha256
    });
    await expect(enviar()).rejects.toThrow();
    expect(banco.storage.deleteObject).not.toHaveBeenCalled();
  });

  it("falha ao gravar sem ninguém usando o arquivo: remove o arquivo do R2", async () => {
    banco.db.propostaArremate.create.mockRejectedValueOnce(new Error("banco fora"));
    await expect(enviar()).rejects.toThrow("banco fora");
    expect(banco.storage.deleteObject).toHaveBeenCalledOnce();
  });

  it("preserva o arquivo se a indisponibilidade do banco impede conferir um envio concorrente", async () => {
    banco.db.propostaArremate.create.mockRejectedValueOnce(new Error("falha ao gravar"));
    banco.db.documentoArremate.findUnique.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("sem conexão"));
    await expect(enviar()).rejects.toThrow("falha ao gravar");
    expect(banco.storage.deleteObject).not.toHaveBeenCalled();
  });

  it("recusa formato desconhecido e arquivo acima de 10 MB antes de guardar", async () => {
    await expect(enviar(Buffer.from("<html>"))).rejects.toMatchObject({ code: "VALIDACAO" });
    await expect(enviar(Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]))).rejects.toMatchObject({ code: "VALIDACAO" });
    expect(banco.storage.putObject).not.toHaveBeenCalled();
  });

  it("usa os CPF/CNPJ de 'nós' da configuração para ligar o arrematante", async () => {
    await salvarConfiguracao({ documentosComprador: ["123.456.789-09"] }, 7);
    await enviar(PDF, async () => extracao({ compradores: [{ nome: "Fazenda Boa Vista", documento: "123.456.789-09", percentual: 50 }, { nome: "João", documento: "111.222.333-96", percentual: 50 }] }));
    const campos = banco.estado.propostas[0].campos as { compradores: { papel: string }[] };
    expect(campos.compradores.map((c) => c.papel)).toEqual(["NOS", "NOVO"]);
  });
});

describe("listar e detalhar", () => {
  it("consulta só os metadados do arquivo e deixa a extração fora da caixa", async () => {
    const { propostaId } = await enviar();
    const [resumo] = await listarPropostas(3, "abertas", true);
    const detalhe = await detalheProposta(propostaId, 3, true);
    const metadados = { id: true, nome: true, tipoDetectado: true, origem: true };
    const campos = (select: Linha) => expect.objectContaining({
      select: expect.objectContaining({ documentos: expect.objectContaining({ select }) }),
    });
    expect(banco.db.propostaArremate.findMany).toHaveBeenCalledWith(campos(metadados));
    expect(banco.db.propostaArremate.findFirst).toHaveBeenLastCalledWith(
      campos({ ...metadados, mimeType: true, erroLeitura: true, criadoEm: true }),
    );
    expect(resumo.documentos[0]).toMatchObject({ nome: "nota.pdf", tipo: "NOTA_LEILAO" });
    expect(detalhe.documentos[0]).toMatchObject({ ...resumo.documentos[0], mimeType: "application/pdf" });
  });

  it("esconde valores de quem não tem verValores", async () => {
    await enviar();
    const [resumo] = await listarPropostas(3, "abertas", false);
    expect(resumo.valores).toBeNull();
    expect(resumo.leilao.lote).toBe("12");
    const detalhe = await detalheProposta(resumo.id, 3, false);
    expect(detalhe.campos.valores).toEqual({ lanceParcela: null, parcelas: 30, comissaoPct: null });
    expect(detalhe.campos.avisos.some((a) => a.includes("R$"))).toBe(false);
  });

  it("esconde divergência de lance e comissão, preservando quantidade de parcelas e percentuais de sócios", async () => {
    const compradores = ["João", "Ana"].map((nome) => ({ nome, documento: null, percentual: 45 }));
    const { propostaId } = await enviar(PDF, async () => extracao({ compradores }));
    await enviar(Buffer.from("%PDF-1.7\nconfirmação"), async () => extracao({
      valores: { lanceParcela: 19000, parcelas: 31, comissaoPct: 7.5, total: null },
    }));
    const autorizado = await detalheProposta(propostaId, 3, true);
    expect(autorizado.campos.avisos).toEqual(expect.arrayContaining([
      expect.stringContaining("R$"), expect.stringContaining("comissão: 8% × 7.5%"),
    ]));
    const restrito = await detalheProposta(propostaId, 3, false);
    expect(restrito.campos.avisos.join(" ")).not.toMatch(/R\$|comissão|7\.5%/);
    expect(restrito.campos.avisos).toEqual(expect.arrayContaining([
      expect.stringContaining("30 × 31"), expect.stringContaining("90%"),
    ]));
    const [resumo] = await listarPropostas(3, "abertas", false);
    expect(resumo.avisos).toBe(restrito.campos.avisos.length);
    expect(resumo.avisos).toBe(autorizado.campos.avisos.length - 2);
  });

  it("protege a mensagem externa em falhas de leitura novas e já armazenadas", async () => {
    const externa = "A leitura automática falhou: dados privados do documento";
    const { propostaId } = await enviar(PDF, async () => { throw new Error(externa); });
    const publica = "A leitura automática falhou.";
    expect(banco.estado.propostas[0].motivo).toBe(publica);
    expect(banco.estado.documentos[0].erroLeitura).toBe(publica);
    banco.estado.propostas[0].motivo = externa;
    banco.estado.documentos[0].erroLeitura = externa;
    expect((await listarPropostas(3, "abertas", false))[0].motivo).toBe(publica);
    const detalhe = await detalheProposta(propostaId, 3, true);
    expect(detalhe.motivo).toBe(publica);
    expect(detalhe.documentos[0].erroLeitura).toBe(publica);
  });

  it("protege a falha antiga mesmo após registrar manualmente uma proposta ilegível", async () => {
    const { propostaId } = await enviar(PDF, async () => { throw new Error(); });
    banco.estado.propostas[0].motivo = "A leitura automática falhou: resposta privada do provedor";
    await vincularPropostaTx(banco.db as never, { propostaId, propriedadeId: 3, arremateId: "arr", operacaoId: "op", usuarioId: 7 });
    const esperado = { situacao: "REGISTRADA", motivo: "A leitura automática falhou." };
    expect((await listarPropostas(3, "todas", false))[0]).toMatchObject(esperado);
    expect(await detalheProposta(propostaId, 3, true)).toMatchObject(esperado);
  });

  it("preserva a justificativa escrita pelo usuário ao descartar", async () => {
    const { propostaId } = await enviar();
    const motivo = "A leitura automática falhou: digitalização cortada, substituída pela nota correta.";
    await descartarProposta(propostaId, 3, motivo, 7);
    expect((await listarPropostas(3, "todas", false))[0].motivo).toBe(motivo);
    expect((await detalheProposta(propostaId, 3, true)).motivo).toBe(motivo);
  });

  it("proposta de outro sítio não é encontrada", async () => {
    const { propostaId } = await enviar();
    await expect(detalheProposta(propostaId, 4, true)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
  });
});

describe("descartarProposta", () => {
  it("exige motivo e só descarta proposta aberta", async () => {
    const { propostaId } = await enviar();
    await expect(descartarProposta(propostaId, 3, " ", 7)).rejects.toMatchObject({ code: "VALIDACAO" });
    await descartarProposta(propostaId, 3, "Lote repetido", 7);
    expect(banco.estado.propostas[0]).toMatchObject({ situacao: "DESCARTADA", motivo: "Lote repetido", resolvidoPorId: 7 });
    await expect(descartarProposta(propostaId, 3, "De novo", 7)).rejects.toMatchObject({ code: "CONFLITO" });
  });

  it("descartada libera a chave: o mesmo arremate pode abrir nova proposta", async () => {
    const { propostaId } = await enviar();
    await descartarProposta(propostaId, 3, "Lote repetido", 7);
    const nova = await enviar(Buffer.from("%PDF-1.7\noutra"));
    expect(nova.propostaId).not.toBe(propostaId);
  });
});

describe("vincularPropostaTx", () => {
  it("confere os anexos em uma única leitura e preserva o documento já vinculado", async () => {
    const { propostaId } = await enviar();
    await enviar(Buffer.from("%PDF-1.7\ncontrato"), async () => extracao({ tipoDocumento: "CONTRATO" }));
    await enviar(Buffer.from("%PDF-1.7\nboleto"), async () => extracao({ tipoDocumento: "BOLETO" }));
    banco.estado.docsFin.push({ sha256: banco.estado.documentos[0].sha256, tipo: "OUTRO" });
    await vincularPropostaTx(banco.db as never, { propostaId, propriedadeId: 3, arremateId: "arr", operacaoId: "op", usuarioId: 7 });
    expect(banco.db.documentoFinanceiro.findMany).toHaveBeenCalledOnce();
    expect(banco.estado.docsFin.map(d => d.tipo)).toEqual(["OUTRO", "CONTRATO", "BOLETO"]);
    expect(banco.estado.auditoria).toHaveLength(2);
  });

  it("marca registrada e anexa os documentos à compra no Financeiro", async () => {
    const { propostaId } = await enviar();
    await vincularPropostaTx(banco.db as never, { propostaId, propriedadeId: 3, arremateId: "arr-1", operacaoId: "op-1", usuarioId: 7 });
    expect(banco.estado.propostas[0]).toMatchObject({ situacao: "REGISTRADA", arremateId: "arr-1", resolvidoPorId: 7 });
    expect(banco.estado.docsFin).toEqual([expect.objectContaining({ tipo: "OUTRO", operacaoId: "op-1", storageKey: banco.estado.documentos[0].storageKey, sha256: banco.estado.documentos[0].sha256 })]);
  });

  it("repetir com o mesmo arremate não duplica; proposta descartada é recusada", async () => {
    const { propostaId } = await enviar();
    const entrada = { propostaId, propriedadeId: 3, arremateId: "arr-1", operacaoId: "op-1", usuarioId: 7 };
    await vincularPropostaTx(banco.db as never, entrada);
    await vincularPropostaTx(banco.db as never, entrada);
    expect(banco.estado.docsFin).toHaveLength(1);
    const outra = await enviar(Buffer.from("%PDF-1.7\nx"), async () => extracao({ leilao: { ...extracao().leilao, lote: "13" } }));
    await descartarProposta(outra.propostaId, 3, "Não é nosso", 7);
    await expect(vincularPropostaTx(banco.db as never, { ...entrada, propostaId: outra.propostaId, arremateId: "arr-2" })).rejects.toMatchObject({ code: "CONFLITO" });
  });

  it("contrato e boleto viram documentos do tipo certo", async () => {
    const { propostaId } = await enviar(PDF, async () => extracao({ tipoDocumento: "CONTRATO" }));
    await vincularPropostaTx(banco.db as never, { propostaId, propriedadeId: 3, arremateId: "arr-1", operacaoId: "op-1", usuarioId: 7 });
    expect(banco.estado.docsFin[0].tipo).toBe("CONTRATO");
  });
});

describe("salvarConfiguracao", () => {
  it("guarda só dígitos, sem repetir, e recusa documento que não é CPF nem CNPJ", async () => {
    const r = await salvarConfiguracao({ documentosComprador: ["123.456.789-09", "12345678909", "22.333.444/0001-55"] }, 7);
    expect(r.documentosComprador).toEqual(["12345678909", "22333444000155"]);
    for (const documento of ["123", "...", "texto", "123.456.789-09abc"]) {
      await expect(salvarConfiguracao({ documentosComprador: [documento] }, 7)).rejects.toMatchObject({ code: "VALIDACAO" });
      expect(banco.estado.config?.documentosComprador).toEqual(r.documentosComprador);
    }
    await expect(salvarConfiguracao({ documentosComprador: [] }, 7)).resolves.toEqual({ documentosComprador: [] });
  });
});
