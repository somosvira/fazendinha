import type { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../../lib/uid.fixture.js";
import { sanidadeRouter } from "../../../routes/pecuaria/sanidade.js";
import { conferirCarenciaOrigensVendaTx, conferirCarenciaProducaoTx } from "../leite/carencia-producao.js";
import { anularAplicacao, reconciliarOrigem } from "./aplicacoes.js";
import { regularizarAvulsa } from "./regularizacao-avulsa.js";

const tx = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  animal: { findUnique: vi.fn() }, baixaAnimal: { findFirst: vi.fn() }, localizacaoAnimal: { findFirst: vi.fn() },
  aplicacaoProduto: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  participanteVisita: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  vinculoTarefaProtocolo: { findFirst: vi.fn(), count: vi.fn() },
  entradaProducaoLeite: { findMany: vi.fn() }, envioAplicacoesTablet: { findMany: vi.fn() },
  auditoriaPecuaria: { create: vi.fn() }, requisicaoPecuaria: { findUnique: vi.fn(), create: vi.fn() },
  movimentoEstoque: { create: vi.fn() },
}));
vi.mock("../../../db.js", () => ({ prisma: tx }));
vi.mock("../transacao.js", () => ({ transacaoPecuaria: (f: (b: typeof tx) => unknown) => f(tx), conflitoTransacaoPecuaria: () => false }));
vi.mock("../../propriedade.js", () => ({ resolverEscopoEscrita: (_c: unknown, sitio: number) => sitio }));
vi.mock("./alertas/atendimento.js", () => ({ revisarAplicacaoAnuladaTx: vi.fn() }));
vi.mock("../reproducao/marcacao-regularizacao.js", () => ({ marcarRegularizacaoFatoTx: vi.fn() }));
vi.mock("../reproducao/alertas/produtor.js", () => ({ reconciliarAlertasReprodutivosAnimalTx: vi.fn() }));
vi.mock("../../estoque/valorizacao.js", () => ({ travarValorizacaoTx: vi.fn() }));

const criarApp = (flags: string[]) => new Hono().use("*", async (c,next) => {
  c.set("usuario" as never, { id: 7, areas: ["pecuaria"], flags } as never);
  await next();
}).route("/", sanidadeRouter);
const app = criarApp(["lancar"]);
const data = new Date("2026-01-01");
const dose = { id: uid(1), propriedadeId: 2, animalId: uid(3), data, aplicadaEm: new Date("2026-01-01T13:00:00Z"),
  precisaoTemporal: "HORA", status: "ANULADO", consumoMantido: true, administracaoMantida: null as boolean | null,
  nomeProdutoAplicado: "Medicamento", carenciaLeiteHoras: 24, estadoCarenciaLeite: "INFORMADO", produtoId: uid(4),
  consumoOriginalId: null as string | null, movimentoEstoqueId: uid(5) as string | null,
  atualizadoEm: new Date("2026-01-03T10:30:00Z"), origemInsumo: "BAIXA_ESTOQUE",
};
const dados = { propriedadeId: 2, chave: uid(10), motivo: "Dose comprovada no caderno do animal", acao: "VINCULAR_SUBSTITUTO" as const, fatoId: uid(2), versaoSubstituta: dose.atualizadoEm.toISOString() };
const chamada = (input: object) => app.request(`/aplicacoes/${dose.id}/regularizacao`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input),
});
const banco = tx as unknown as Prisma.TransactionClient;
let original: typeof dose, substituta: typeof dose;
beforeEach(() => {
  vi.resetAllMocks();
  original = { ...dose };
  substituta = { ...dose, id: uid(2), status: "VALIDO", consumoMantido: false, movimentoEstoqueId: null, origemInsumo: "SEM_ORIGEM_JUSTIFICADA" };
  const porId = (id: string) => id === original.id ? original : substituta;
  tx.aplicacaoProduto.findFirst.mockImplementation(async ({ where }) => {
    const f = porId(where.id);
    return f.propriedadeId === where.propriedadeId ? f : null;
  });
  tx.aplicacaoProduto.findUnique.mockImplementation(async ({ where }) => porId(where.id));
  tx.aplicacaoProduto.findMany.mockImplementation(async ({ where }) => {
    if (where.origemInsumo) return [substituta];
    return [original, substituta].filter(d => d.status === "VALIDO" || d.consumoMantido && d.administracaoMantida !== false);
  });
  tx.aplicacaoProduto.update.mockImplementation(async ({ where, data }) => Object.assign(porId(where.id), data));
  tx.participanteVisita.findMany.mockResolvedValue([]);
  tx.animal.findUnique.mockResolvedValue({ dataNascimento: new Date("2023-01-01"), dataEntrada: new Date("2024-01-01") });
  tx.localizacaoAnimal.findFirst.mockResolvedValue({ propriedadeId: 2 });
  tx.entradaProducaoLeite.findMany.mockResolvedValue([{ movimento: { data: new Date("2026-01-04") }, sessao: { horario: "09:00" },
    vinculosMedicoes: [{ medicao: { participante: { animalId: dose.animalId } } }] }]);
  tx.envioAplicacoesTablet.findMany.mockResolvedValue([]);
  tx.requisicaoPecuaria.create.mockImplementation(async ({ data }) => tx.requisicaoPecuaria.findUnique.mockResolvedValue(data));
});

describe("administração avulsa em revisão", () => {
  it("a mesma origem só volta a ser comercial com evidência, preserva o material e reabre a revisão ao anular a substituta", async () => {
    const venda = () => conferirCarenciaOrigensVendaTx(banco, ["entrada"]);
    const ordenha = (horario: string) => conferirCarenciaProducaoTx(banco, { animalIds: [dose.animalId], data, horario });
    await expect(venda()).rejects.toMatchObject({ code: "CONFLITO" });
    expect((await ordenha("09:00")).animais[0].estado).toBe("SEM_RESTRICAO_REGISTRADA");
    const res = await app.request(`/aplicacoes/${dose.id}/substitutos?propriedadeId=2&paginado=true`);
    expect(await res.json()).toMatchObject({ total: 1, itens: [{ id: dados.fatoId, versao: dados.versaoSubstituta }] });
    expect(tx.aplicacaoProduto.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      animalId: dose.animalId, propriedadeId: 2, data, status: "VALIDO", movimentoEstoqueId: null, itemCompraDiretaId: null,
      operacaoServicoId: null, consumoOriginalId: null, vinculosProtocolo: { none: {} }, tarefaId: null,
    }) }));
    expect((await chamada(dados)).status).toBe(200);
    expect((await chamada(dados)).status).toBe(200);
    expect(tx.auditoriaPecuaria.create).toHaveBeenCalledOnce();
    expect(tx.auditoriaPecuaria.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      usuarioId: 7, acao: "EVIDENCIA_SUBSTITUIDA", depois: expect.objectContaining({ motivo: dados.motivo, substitutoId: dados.fatoId }),
    }) });
    expect(substituta.consumoOriginalId).toBe(original.id);
    expect(original).toMatchObject({ status: "ANULADO", consumoMantido: true, movimentoEstoqueId: uid(5), administracaoMantida: false });
    await expect(venda()).resolves.toBeUndefined();
    expect((await ordenha("11:00")).animais[0].estado).toBe("EM_CARENCIA");
    await expect(reconciliarOrigem(substituta.id, 2, { origemInsumo: "BAIXA_ESTOQUE", motivo: "Não duplicar o estoque" }, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(anularAplicacao(substituta.id, 2, "Ficha anterior ao vínculo", 7, "DEVOLVER_ESTOQUE")).rejects.toMatchObject({ code: "CONFLITO" });
    await anularAplicacao(substituta.id, 2, "Revisar novamente a dose", 7, "SOMENTE_EVIDENCIA");
    expect(original.administracaoMantida).toBeNull();
    await expect(venda()).rejects.toMatchObject({ code: "CONFLITO" });
    expect(tx.movimentoEstoque.create).not.toHaveBeenCalled();
  });
  it("exige permissão de lançamento para listar ou vincular substitutas", async () => {
    const leitura = criarApp([]);
    expect((await leitura.request(`/aplicacoes/${dose.id}/substitutos?propriedadeId=2`)).status).toBe(403);
    expect((await leitura.request(`/aplicacoes/${dose.id}/regularizacao`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(dados),
    })).status).toBe(403);
    expect(tx.aplicacaoProduto.findFirst).not.toHaveBeenCalled();
  });
  it("recusa atalhos, sítio incorreto, versão antiga e vínculos de visita ou tarefa", async () => {
    await expect(anularAplicacao(substituta.id, 2, "Não anular consumo por engano", 7, "SOMENTE_EVIDENCIA")).rejects.toMatchObject({ code: "CONFLITO" });
    expect((await chamada({ ...dados, acao: "ENCERRAR_SEM_SUBSTITUICAO" })).status).toBe(422);
    await expect(regularizarAvulsa(dose.id, { ...dados, propriedadeId: 3 }, 7)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    await expect(regularizarAvulsa(dose.id, { ...dados, versaoSubstituta: data.toISOString() }, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    tx.vinculoTarefaProtocolo.findFirst.mockResolvedValueOnce({ id: "tarefa" });
    await expect(regularizarAvulsa(dose.id, dados, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    tx.participanteVisita.findMany.mockResolvedValueOnce([{ fatoId: dados.fatoId }]);
    await expect(regularizarAvulsa(dose.id, dados, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(tx.aplicacaoProduto.update).not.toHaveBeenCalled();
  });
});
