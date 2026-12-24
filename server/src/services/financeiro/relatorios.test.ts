import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  transacao: vi.fn((pedidos: Promise<unknown>[]) => Promise.all(pedidos)),
  relatorio: { create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  rascunho: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn(), deleteMany: vi.fn() },
  categoria: { findMany: vi.fn() },
  centroCusto: { findMany: vi.fn() },
  operacao: { findMany: vi.fn() },
  gerencial: vi.fn(),
  putObject: vi.fn(),
  getObjectBuffer: vi.fn(),
}));

vi.mock("../../db.js", () => ({ prisma: {
  $transaction: mocks.transacao, relatorioFinanceiro: mocks.relatorio, rascunhoRelatorioFinanceiro: mocks.rascunho,
  categoria: mocks.categoria, centroCusto: mocks.centroCusto, operacao: mocks.operacao,
} }));
vi.mock("../../lib/storage.js", () => ({ getStorage: vi.fn(async () => ({ putObject: mocks.putObject, getObjectBuffer: mocks.getObjectBuffer })) }));
vi.mock("../../env.js", () => ({ env: { STORAGE_NAMESPACE: "test" } }));
vi.mock("../relatorio-gerencial.js", () => ({ gerarRelatorioGerencial: mocks.gerencial }));

import { baixarRelatorio, gerarRelatorio, listarRelatorios, obterRelatorio, salvarRascunho } from "./relatorios.js";
import { configuracaoRelatorioFinanceiroSchema } from "./relatorios.schemas.js";
import { operacaoSemFolha } from "./folha.regras.js";

const config = configuracaoRelatorioFinanceiroSchema.parse({ nome: "Pecuária — setembro", dataInicio: "2026-09-01", dataFim: "2026-09-30", status: ["CONFIRMADA"], centroCustoIds: [uid(1)], categoriaIds: [uid(3)] });
const gerencialVazio = {
  meta: { propriedade: { id: 7, nome: "Fazenda Rio Novo" } },
  resumo: { entradas: 0, saidas: 0, resultado: 0, saldoContasFinal: 0, nLancamentos: 0, aPagar: 0, aReceber: 0 },
  saldoContas: null, entradasSaidas: null, resultado: null, compromissos: null, categorias: null, operacoes: [],
  rastreabilidade: { totalLancamentos: 0, estornados: 0, comDocumento: 0, semDocumento: 0, comNotaFiscal: 0, semNotaFiscal: 0, semCentroCusto: 0, mesesFechados: [], mesesAbertos: [] },
};
const linhaLista = { id: uid(5), nome: config.nome, status: "CONCLUIDO", parametros: config, propriedadeId: 7, autorNome: "Rafael", geradoEm: new Date("2026-09-14T12:00:00Z"), concluidoEm: new Date(), erro: null, propriedade: { nome: "Fazenda Rio Novo", modoFinanceiro: "CONTAS" } };
const emGastos = { ...linhaLista.propriedade, modoFinanceiro: "GASTOS" };
const storageKey = `test/relatorios-financeiros/7/${uid(5)}.pdf`;
const saldoAntigo = { saldoInicial: 52123, entradas: 0, saidas: 123, saldoFinal: 52000 };
const snapshotAntigo = {
  versao: 2,
  nome: config.nome,
  geradoEm: linhaLista.geradoEm.toISOString(),
  autor: linhaLista.autorNome,
  propriedade: gerencialVazio.meta.propriedade,
  configuracao: config,
  filtros: { tipos: [], status: [], centrosCusto: [], categorias: [] },
  gerencial: {
    ...gerencialVazio,
    resumo: { ...gerencialVazio.resumo, saidas: 123, saldoContasFinal: saldoAntigo.saldoFinal },
    saldoContas: { contas: [{ ...saldoAntigo, id: uid(9), nome: "Conta histórica", banco: "Banco histórico" }], total: saldoAntigo },
  },
  composicao: { linhas: [], totalLinhas: 0, truncado: false, porTipo: [], despesas: { total: "123.00", porGrupo: [], porCategoria: [], porCentro: [] } },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.categoria.findMany.mockResolvedValue([{ id: uid(3), nome: "Nutrição" }]);
  mocks.centroCusto.findMany.mockResolvedValue([{ id: uid(1), nome: "Pecuária" }]);
  mocks.relatorio.create.mockResolvedValue({ id: uid(5), geradoEm: new Date("2026-09-14T12:00:00Z") });
  mocks.relatorio.update.mockResolvedValue(linhaLista);
  mocks.gerencial.mockResolvedValue(gerencialVazio);
  mocks.operacao.findMany.mockResolvedValue([{
    compromissos: [],
    id: uid(1), numero: 1, data: new Date("2026-09-03T00:00:00Z"), tipo: "COMPRA_ESTOQUE", status: "CONFIRMADA", descricao: "Compra mista", valorTotal: "1300.00",
    centroCustoId: uid(1), centroCusto: { nome: "Pecuária" }, parceiro: null, categoriaId: null, categoriaNome: null, classificacao: null,
    itens: [
      { id: uid(1), ordem: 1, descricao: "Ração", quantidade: "10", unidade: "sc", valorTotal: "800.00", categoriaId: uid(3), categoriaNome: "Nutrição", classificacao: "CUSTEIO" },
      { id: uid(2), ordem: 2, descricao: "Mourões", quantidade: "50", unidade: "un", valorTotal: "500.00", categoriaId: uid(4), categoriaNome: "Benfeitorias", classificacao: "INVESTIMENTO" },
    ],
  }]);
  mocks.putObject.mockResolvedValue({ storageKey: "x" });
});

describe("geração de relatório financeiro", () => {
  it("retoma emissão interna interrompida no mesmo registro e arquivo", async () => {
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, autorId: 2, status: 'PROCESSANDO' });
    await gerarRelatorio(7, { id: 2, nome: 'Rafael' }, config, undefined, uid(5));
    expect(mocks.relatorio.create).not.toHaveBeenCalled();
    expect(mocks.putObject).toHaveBeenCalledWith(expect.objectContaining({ key: `test/relatorios-financeiros/7/${uid(5)}.pdf` }));
    expect(mocks.relatorio.update).toHaveBeenCalledWith({ where: { id: uid(5) }, data: { status: 'PROCESSANDO', erro: null } });
  });

  it("mantém o recorte sem salários ao retomar uma emissão sob permissão mais ampla", async () => {
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, autorId: 2, status: "FALHOU", contemDadosSalariais: false });
    await gerarRelatorio(7, { id: 2, nome: "Rafael" }, config, undefined, uid(5), true);
    expect(mocks.gerencial.mock.calls[0][3]).toBe(false);
    expect(mocks.operacao.findMany.mock.calls[0][0].where.AND).toEqual([operacaoSemFolha]);
  });

  it("não reemite nem sobrescreve emissão interna já concluída", async () => {
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, autorId: 2, propriedade: emGastos, snapshot: snapshotAntigo, storageKey });
    const resultado = await gerarRelatorio(7, { id: 2, nome: 'Rafael' }, config, undefined, uid(5));
    expect(mocks.relatorio.create).not.toHaveBeenCalled(); expect(mocks.putObject).not.toHaveBeenCalled();
    expect(mocks.categoria.findMany).not.toHaveBeenCalled();
    expect(mocks.centroCusto.findMany).not.toHaveBeenCalled();
    expect(resultado).not.toHaveProperty("snapshot");
    expect(resultado).not.toHaveProperty("storageKey");
  });

  it("recusa reaproveitar emissão de outro autor", async () => {
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, autorId: 99 });
    await expect(gerarRelatorio(7, { id: 2, nome: 'Rafael' }, config, undefined, uid(5))).rejects.toMatchObject({ code: 'CONFLITO' });
    expect(mocks.putObject).not.toHaveBeenCalled();
  });
  it("monta o snapshot filtrado por item, grava o PDF e consome o rascunho", async () => {
    const r = await gerarRelatorio(7, { id: 2, nome: "Rafael" }, config, 1);

    expect(mocks.relatorio.create).toHaveBeenCalledWith({ data: expect.objectContaining({ propriedadeId: 7, autorId: 2, autorNome: "Rafael", parametros: config }) });
    expect(mocks.categoria.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.centroCusto.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.gerencial).toHaveBeenCalledWith({ inicio: "2026-09-01", fim: "2026-09-30", regime: "ambos" }, 7, { ...config, categoriasDosGrupos: [] }, true, new Map([[uid(1), "Pecuária"]]));
    expect(mocks.operacao.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ propriedadeId: 7, status: { in: ["CONFIRMADA"] } }) }));
    expect(mocks.putObject).toHaveBeenCalledWith(expect.objectContaining({ key: `test/relatorios-financeiros/7/${uid(5)}.pdf`, contentType: "application/pdf" }));
    expect(mocks.putObject.mock.calls[0][0].body.subarray(0, 8).toString()).toBe("%PDF-1.4");
    const arquivoLocal = mocks.putObject.mock.calls[0][0];
    mocks.relatorio.findFirst.mockResolvedValueOnce({ nome: config.nome, storageKey: arquivoLocal.key, propriedade: linhaLista.propriedade });
    mocks.getObjectBuffer.mockResolvedValueOnce(arquivoLocal.body);
    const download = await baixarRelatorio(r.id, 7);
    expect(download.buffer).toEqual(arquivoLocal.body);
    expect(download.buffer.toString("latin1").trimEnd().endsWith("%%EOF")).toBe(true);
    expect(mocks.getObjectBuffer).toHaveBeenCalledWith({ key: arquivoLocal.key });

    const { data } = mocks.relatorio.update.mock.calls[0][0];
    expect(data.status).toBe("CONCLUIDO");
    expect(data.snapshot.filtros).toMatchObject({ categorias: ["Nutrição"], centrosCusto: ["Pecuária"], status: ["Confirmada"] });
    expect(data.snapshot.composicao.linhas.map((l: { item: string; valor: string }) => [l.item, l.valor])).toEqual([["Ração", "800.00"]]);
    expect(data.snapshot.composicao.despesas.porCategoria).toEqual([expect.objectContaining({ nome: "Nutrição", total: "800.00" })]);
    expect(mocks.transacao).toHaveBeenCalledWith([mocks.relatorio.update.mock.results[0].value, mocks.rascunho.deleteMany.mock.results[0].value]);
    expect(mocks.rascunho.deleteMany).toHaveBeenCalledWith({ where: { propriedadeId: 7, criadoPorId: 2, versao: 1 } });
    expect(r).toMatchObject({ id: uid(5), autor: "Rafael", propriedade: "Fazenda Rio Novo" });
  });

  it("recusa cadastro inexistente antes de registrar o relatório", async () => {
    mocks.categoria.findMany.mockResolvedValue([{ id: uid(99), nome: "Outra categoria" }]);
    await expect(gerarRelatorio(7, { id: 2, nome: "Rafael" }, config)).rejects.toMatchObject({ code: "VALIDACAO", campo: "categoriaIds" });
    expect(mocks.relatorio.create).not.toHaveBeenCalled();
  });

  it("uma falha na confirmação não rebaixa uma emissão já concluída", async () => {
    mocks.transacao.mockRejectedValueOnce(new Error("Falha na confirmação"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(gerarRelatorio(7, { id: 2, nome: "Rafael" }, config, 1)).rejects.toThrow("Falha na confirmação");
      expect(mocks.relatorio.updateMany).toHaveBeenCalledWith({
        where: { id: uid(5), status: "PROCESSANDO" }, data: expect.objectContaining({ status: "FALHOU" }),
      });
    } finally { log.mockRestore(); }
  });

  it("marca FALHOU e preserva o rascunho quando o storage falha", async () => {
    mocks.putObject.mockRejectedValue(new Error("R2 indisponível"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(gerarRelatorio(7, { id: 2, nome: "Rafael" }, config)).rejects.toThrow("R2 indisponível");
    expect(mocks.relatorio.updateMany).toHaveBeenCalledWith({ where: { id: uid(5), status: "PROCESSANDO" }, data: expect.objectContaining({ status: "FALHOU" }) });
    expect(mocks.rascunho.deleteMany).not.toHaveBeenCalled();
  });
});

describe("rascunho da configuração", () => {
  it("cria o primeiro rascunho do usuário na propriedade", async () => {
    mocks.rascunho.findUnique.mockResolvedValue(null);
    mocks.rascunho.create.mockResolvedValue({ id: 1, versao: 1 });
    await salvarRascunho(7, 2, { nome: "Rascunho" });
    expect(mocks.rascunho.create).toHaveBeenCalledWith({ data: { propriedadeId: 7, criadoPorId: 2, configuracao: { nome: "Rascunho" } } });
  });

  it("versão enviada para rascunho já descartado é conflito, não recriação", async () => {
    mocks.rascunho.findUnique.mockResolvedValue(null);
    await expect(salvarRascunho(7, 2, { nome: "x" }, 4)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.rascunho.create).not.toHaveBeenCalled();
  });

  it("não sobrescreve versão mais nova", async () => {
    mocks.rascunho.findUnique.mockResolvedValue({ id: 1, versao: 4 });
    await expect(salvarRascunho(7, 2, { nome: "x" }, 3)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(salvarRascunho(7, 2, { nome: "x" })).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.rascunho.updateMany).not.toHaveBeenCalled();
  });

  it("detecta gravação concorrente entre a leitura e a escrita", async () => {
    mocks.rascunho.findUnique.mockResolvedValue({ id: 1, versao: 4 });
    mocks.rascunho.updateMany.mockResolvedValue({ count: 0 });
    await expect(salvarRascunho(7, 2, { nome: "x" }, 4)).rejects.toMatchObject({ code: "CONFLITO" });
  });
});

describe("histórico e download", () => {
  it("lista do mais recente para o mais antigo, restrito à propriedade ativa", async () => {
    mocks.relatorio.findMany.mockResolvedValue([linhaLista]);
    expect(await listarRelatorios(7)).toEqual([expect.objectContaining({ id: uid(5), autor: "Rafael", propriedade: "Fazenda Rio Novo" })]);
    expect(mocks.relatorio.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { propriedadeId: 7 }, orderBy: [{ geradoEm: "desc" }, { id: "desc" }] }));
  });

  it("não baixa relatório de outra propriedade", async () => {
    mocks.relatorio.findFirst.mockResolvedValue(null);
    await expect(baixarRelatorio(uid(5), 8)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(mocks.relatorio.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: uid(5), status: "CONCLUIDO", propriedadeId: 8 } }));
    expect(mocks.getObjectBuffer).not.toHaveBeenCalled();
  });

  it("devolve o arquivo com nome seguro", async () => {
    mocks.relatorio.findFirst.mockResolvedValue({ nome: "Fechamento 09/2026", storageKey, propriedade: linhaLista.propriedade });
    mocks.getObjectBuffer.mockResolvedValue(Buffer.from("%PDF"));
    expect(await baixarRelatorio(uid(5), 7)).toMatchObject({ nome: "Fechamento 09 2026.pdf" });
  });

  it.each([7, null])("oculta as contas no histórico de sítio em Gastos no escopo %s", async (escopo) => {
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, propriedade: emGastos, snapshot: snapshotAntigo, storageKey });
    const relatorio = await obterRelatorio(uid(5), escopo);
    expect(relatorio.snapshot).toMatchObject({
      dadosBancariosOcultos: true, gerencial: { resumo: { saidas: 123, saldoContasFinal: null }, saldoContas: null },
    });
    expect(JSON.stringify(relatorio)).not.toContain("Banco histórico");

    const download = await baixarRelatorio(uid(5), escopo);
    expect(download.nome).toContain(" - modo Gastos.pdf");
    const pdf = download.buffer.toString("latin1");
    expect(pdf).toContain("consulta no modo Gastos");
    expect(pdf).not.toContain("Conta hist");
    expect(pdf).not.toContain("Saldo final das contas");
    expect(mocks.getObjectBuffer).not.toHaveBeenCalled();
    expect(mocks.putObject).not.toHaveBeenCalled();
    expect(mocks.relatorio.update).not.toHaveBeenCalled();
    expect(snapshotAntigo.gerencial.resumo.saldoContasFinal).toBe(52000);
  });

  it("oferece uma cópia derivada de relatório v1, preservando a classificação da emissão", async () => {
    const snapshot = {
      ...snapshotAntigo,
      versao: 1,
      filtros: { ...snapshotAntigo.filtros, classificacoes: ["Custeio"] },
      composicao: {
        ...snapshotAntigo.composicao,
        totalLinhas: 1,
        linhas: [{
          operacaoId: 15, data: "2026-09-05", tipo: "SERVICO", status: "CONFIRMADA", descricao: "Manutenção",
          item: null, quantidade: null, unidade: null, categoria: "Manutenção", centroCusto: "Pecuária", classificacao: "CUSTEIO", valor: "123.00",
        }],
        despesas: { total: "123.00", custeio: "123.00", investimento: "0.00", semClassificacao: "0.00", porCategoria: [], porCentro: [] },
      },
    };
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, propriedade: emGastos, snapshot, storageKey });
    expect((await obterRelatorio(uid(5), null)).snapshot).toMatchObject({ versao: 1, dadosBancariosOcultos: true });
    const { buffer } = await baixarRelatorio(uid(5), null);
    const pdf = buffer.toString("latin1");
    expect(pdf).toContain("Custeio");
    expect(pdf).toContain("OP-0015");
    expect(pdf).not.toContain("Conta hist");
    expect(mocks.getObjectBuffer).not.toHaveBeenCalled();
    expect(mocks.putObject).not.toHaveBeenCalled();
  });

  it("baixa o PDF original se a emissão já foi feita no modo Gastos", async () => {
    const snapshot = {
      ...snapshotAntigo,
      gerencial: {
        ...gerencialVazio,
        meta: { ...gerencialVazio.meta, modoFinanceiro: "GASTOS" },
        resumo: { ...gerencialVazio.resumo, saldoContasFinal: null },
      },
    };
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, propriedade: emGastos, snapshot, storageKey });
    mocks.getObjectBuffer.mockResolvedValueOnce(Buffer.from("%PDF Gastos"));
    expect((await obterRelatorio(uid(5), 7)).snapshot).toEqual(snapshot);
    expect(await baixarRelatorio(uid(5), 7)).toMatchObject({ nome: `${config.nome}.pdf`, buffer: Buffer.from("%PDF Gastos") });
    expect(mocks.getObjectBuffer).toHaveBeenCalledWith({ key: storageKey });
  });

  it("bloqueia a visualização e o PDF de formato desconhecido no modo Gastos", async () => {
    mocks.relatorio.findFirst.mockResolvedValue({ ...linhaLista, propriedade: emGastos, snapshot: { ...snapshotAntigo, versao: 99 }, storageKey });
    await expect(obterRelatorio(uid(5), null)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(baixarRelatorio(uid(5), null)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.getObjectBuffer).not.toHaveBeenCalled();
  });
});
