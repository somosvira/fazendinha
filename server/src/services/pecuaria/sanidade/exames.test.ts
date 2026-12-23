import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./alertas/avaliador.js",()=>({marcarReavaliacaoDestinoTx:vi.fn()}));

const mocks = vi.hoisted(() => ({
  tx: {
    avaliacaoAlertas: { upsert: vi.fn() },
    tarefaProtocolo: { findUnique: vi.fn() },
    vinculoTarefaProtocolo: { findMany: vi.fn() },
    necessidadeProgramacaoSanitaria: { findMany: vi.fn() },
    etapaProtocolo: { findFirst: vi.fn() },
    tipoExame: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    exameAnimal: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    requisicaoPecuaria: { findUnique: vi.fn(), create: vi.fn() },
    auditoriaPecuaria: { findMany: vi.fn(), count: vi.fn() },
    $executeRaw: vi.fn(),
  }, auditar: vi.fn(), travar: vi.fn(), conferir: vi.fn(),
}));
vi.mock("../../../db.js", () => ({ prisma: { ...mocks.tx, $transaction: async (operacao: ((tx: typeof mocks.tx) => unknown) | Promise<unknown>[]) =>
  Array.isArray(operacao) ? Promise.all(operacao) : operacao(mocks.tx) } }));
vi.mock("../rebanho/regras.js", async (original) => ({ ...await original<typeof import("../rebanho/regras.js")>(), auditar: mocks.auditar, travarAnimais: mocks.travar }));
vi.mock("../fatos.js", () => ({ conferirAnimalNoFato: mocks.conferir }));

import { corrigirExame, editarTipoExame, listarTiposExame, obterHistoricoExame, registrarExame, registrarExameColetivo } from "./exames.js";
import { ocultarCustosDetalhe } from "./detalhes.js";
import { hashFormatoExame } from "../exames/formato-snapshot.js";

const tipo = { id: "tipo", nome: "Exame", tipoResultado: "NUMERO", unidade: "mg", opcoes: null, campos: null, versaoFormato: 1, ativo: true };
const coleta = { animalId: "animal", propriedadeId: 2, tipoExameId: tipo.id, data: "2026-09-01" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.tx.necessidadeProgramacaoSanitaria.findMany.mockResolvedValue([]);
  mocks.tx.tarefaProtocolo.findUnique.mockResolvedValue(null);
  mocks.tx.vinculoTarefaProtocolo.findMany.mockResolvedValue([]);
  mocks.tx.tipoExame.findUnique.mockResolvedValue(tipo);
  mocks.tx.tipoExame.findFirst.mockResolvedValue(tipo);
  mocks.tx.tipoExame.update.mockImplementation(async ({ data }) => ({ ...tipo, ...data }));
});

describe("integridade de exames", () => {
  it.each([
    { tipoResultado: "TEXTO" as const }, { unidade: "g" }, { opcoes: ["Baixo"] },
  ])("bloqueia alteração de formato após coleta pendente ou anulada: %j", async (input) => {
    mocks.tx.exameAnimal.findFirst.mockResolvedValue({ id: "exame" });
    await expect(editarTipoExame(tipo.id, input, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.tx.exameAnimal.findFirst).toHaveBeenCalledWith({ where: { tipoExameId: tipo.id }, select: { id: true } });
    expect(mocks.tx.tipoExame.update).not.toHaveBeenCalled();
    expect(mocks.auditar).not.toHaveBeenCalled();
  });

  it("permite renomear e inativar mantendo formato bloqueado", async () => {
    mocks.tx.exameAnimal.findFirst.mockResolvedValue({ id: "anulado" });
    expect(await editarTipoExame(tipo.id, { nome: "Exame revisado", ativo: false, unidade: " mg " }, 7)).toMatchObject({ nome: "Exame revisado", ativo: false, formatoBloqueado: true });
    expect(mocks.tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(mocks.tx.tipoExame.findUnique.mock.invocationCallOrder[0]);
    expect(mocks.tx.$executeRaw.mock.calls[1][0].join("")).toContain("NOT (\"formatoSnapshot\" ? 'nome')");
    expect(mocks.auditar).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({ entidade: "TipoExame", antes: tipo }));
  });

  describe("avaliação reprodutiva padrão do sistema", () => {
    const PADRAO = "b0400000-0000-4000-8000-000000000001";
    const padrao = { id: PADRAO, nome: "Avaliação reprodutiva", tipoResultado: "TEXTO", unidade: null, opcoes: null, ativo: true, contexto: "COMPARTILHADO" };
    beforeEach(() => { mocks.tx.tipoExame.findUnique.mockResolvedValue(padrao); mocks.tx.exameAnimal.findFirst.mockResolvedValue(null); mocks.tx.etapaProtocolo.findFirst.mockResolvedValue(null); });
    it.each([
      [{ ativo: false }, "ativo"], [{ nome: "Outro nome" }, "nome"], [{ unidade: "mm" }, "tipoResultado"], [{ tipoResultado: "NUMERO" as const }, "tipoResultado"],
    ])("recusa %j mesmo sem nenhum uso registrado", async (input, campo) => {
      await expect(editarTipoExame(PADRAO, input, 7)).rejects.toMatchObject({ code: "CONFLITO", campo });
      expect(mocks.tx.tipoExame.update).not.toHaveBeenCalled();
      expect(mocks.auditar).not.toHaveBeenCalled();
    });
    it("reativar um padrão inativo e reenviar o mesmo nome continuam permitidos", async () => {
      mocks.tx.tipoExame.findUnique.mockResolvedValue({ ...padrao, ativo: false });
      await expect(editarTipoExame(PADRAO, { ativo: true, nome: "Avaliação reprodutiva" }, 7)).resolves.toMatchObject({ ativo: true });
    });
    it("a listagem marca o padrão como formato bloqueado desde o primeiro uso", async () => {
      mocks.tx.tipoExame.findMany.mockResolvedValue([{ ...padrao, campos: null, formatoQualidadeLeite: null, _count: { catalogosAvaliacaoReprodutiva: 0, exames: 0, etapas: 0 } }]);
      expect(await listarTiposExame()).toEqual([expect.objectContaining({ id: PADRAO, padraoReprodutivo: true, formatoBloqueado: true })]);
    });
  });

  it("lista bloqueio sem filtrar resultados ou status e sem devolver contagem interna", async () => {
    mocks.tx.tipoExame.findMany.mockResolvedValue([{ ...tipo, _count: { exames: 1, etapas: 0 } }, { ...tipo, id: "novo", _count: { exames: 0, etapas: 0 } }]);
    expect(await listarTiposExame()).toEqual([{ ...tipo, formatoExameHash: expect.stringMatching(/^[a-f0-9]{64}$/), padraoReprodutivo: false, formatoBloqueado: true }, { ...tipo, id: "novo", formatoExameHash: expect.stringMatching(/^[a-f0-9]{64}$/), padraoReprodutivo: false, formatoBloqueado: false }]);
  });

  it("aceita zero na coleta e preserva snapshot após adquirir a trava do tipo", async () => {
    mocks.tx.exameAnimal.create.mockImplementation(async ({ data }) => ({ id: "e", ...data }));
    const resultado = await registrarExame({ ...coleta, resultadoNumero: 0 }, 7);
    expect(resultado).toMatchObject({ resultadoNumero: 0, formatoSnapshot: { nome: "Exame", tipoResultado: "NUMERO", unidade: "mg", opcoes: null } });
    expect(mocks.tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(mocks.tx.tipoExame.findFirst.mock.invocationCallOrder[0]);
    await editarTipoExame(tipo.id, { nome: "Atualizado" }, 7);
    const travas = mocks.tx.$executeRaw.mock.calls.filter(([sql]) => sql.join("").includes("pg_advisory_xact_lock"));
    expect(travas).toHaveLength(2);
    expect(travas[0]).toEqual(travas[1]);
  });

  it.each([10000000000, -10000000000, 0.00001, -1.23456, Infinity, NaN])("recusa NUMERO simples %s fora de Decimal(14,4) na coleta e correção", async valor => {
    await expect(registrarExame({ ...coleta, resultadoNumero: valor }, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "resultadoNumero" });
    const anterior = { id: "e", animalId: "animal", resultadoNumero: 1, formatoSnapshot: { tipoResultado: "NUMERO" } };
    mocks.tx.exameAnimal.findFirst.mockResolvedValueOnce({ animalId: "animal" }).mockResolvedValueOnce(anterior);
    await expect(corrigirExame("e", 2, { motivo: "Correção de laboratório", resultadoNumero: valor }, 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "resultadoNumero" });
    expect(mocks.tx.exameAnimal.create).not.toHaveBeenCalled();
    expect(mocks.tx.exameAnimal.update).not.toHaveBeenCalled();
  });

  it.each([9999999999.9999, -9999999999.9999, -0.0001])("preserva NUMERO simples representável %s na coleta e correção", async valor => {
    mocks.tx.exameAnimal.create.mockImplementation(async ({ data }) => ({ id: "e", ...data }));
    expect(await registrarExame({ ...coleta, resultadoNumero: valor }, 7)).toMatchObject({ resultadoNumero: valor });
    const anterior = { id: "e", animalId: "animal", resultadoNumero: 1, formatoSnapshot: { tipoResultado: "NUMERO" } };
    mocks.tx.exameAnimal.findFirst.mockResolvedValueOnce({ animalId: "animal" }).mockResolvedValueOnce(anterior);
    mocks.tx.exameAnimal.update.mockResolvedValue({ ...anterior, resultadoNumero: valor });
    await corrigirExame("e", 2, { motivo: "Correção de laboratório", resultadoNumero: valor }, 7);
    expect(mocks.tx.exameAnimal.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ resultadoNumero: valor }) }));
  });

  it("conserva NUMERO estruturado acima da precisão do resultado simples em MULTIPLO", async () => {
    mocks.tx.tipoExame.findFirst.mockResolvedValue({ ...tipo, tipoResultado: "MULTIPLO",
      campos: [{ codigo: "DADO", tipo: "NUMERO", obrigatorio: true }] });
    mocks.tx.exameAnimal.create.mockImplementation(async ({ data }) => ({ id: "e", ...data }));
    await registrarExame({ ...coleta, resultados: [{ campo: "DADO", valor: "10000000000.00001" }] }, 7);
    expect(mocks.tx.exameAnimal.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      resultadoNumero: null, resultados: { create: [{ campo: "DADO", valor: "10000000000.00001", unidade: null, criadoPorId: 7 }] },
    }) });
  });

  it("valida o hash do formato após a trava ao registrar exame coletivo", async () => {
    mocks.tx.exameAnimal.create.mockImplementation(async ({ data }) => ({ id: "e", ...data }));
    mocks.tx.requisicaoPecuaria.findUnique.mockResolvedValue(null);
    const grupo = { chave: "chave", propriedadeId: 2, itens: [{ ...coleta, formatoExameHash: "f".repeat(64), resultadoNumero: 0 }] };
    await expect(registrarExameColetivo(grupo, 7)).rejects.toMatchObject({ code: "CONFLITO", campo: "itens.0.tipoExameId" });
    expect(mocks.tx.exameAnimal.create).not.toHaveBeenCalled();
    expect(mocks.tx.requisicaoPecuaria.create).not.toHaveBeenCalled();
    await expect(registrarExameColetivo({ ...grupo, itens: [{ ...grupo.itens[0], formatoExameHash: hashFormatoExame(tipo) }] }, 7))
      .resolves.toEqual({ resultados: [{ id: "e", animalId: "animal" }] });
  });

  it("relê o fato após trava e recusa corrigir exame anulado durante espera", async () => {
    mocks.tx.exameAnimal.findFirst.mockResolvedValueOnce({ animalId: "animal" }).mockResolvedValueOnce(null);
    await expect(corrigirExame("e", 2, { resultadoNumero: 0, motivo: "Revisão do laboratório" }, 7)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(mocks.tx.exameAnimal.findFirst.mock.invocationCallOrder[1]).toBeGreaterThan(mocks.travar.mock.invocationCallOrder[0]);
    expect(mocks.tx.exameAnimal.update).not.toHaveBeenCalled();
  });

  it("correção com zero audita o resultado anterior relido", async () => {
    const anterior = { id: "e", animalId: "animal", resultadoNumero: 10, formatoSnapshot: { tipoResultado: "NUMERO" } };
    mocks.tx.exameAnimal.findFirst.mockResolvedValueOnce({ animalId: "animal" }).mockResolvedValueOnce(anterior);
    mocks.tx.exameAnimal.update.mockResolvedValue({ ...anterior, resultadoNumero: 0 });
    await corrigirExame("e", 2, { resultadoNumero: 0, motivo: "Revisão do laboratório" }, 7);
    expect(mocks.auditar).toHaveBeenCalledWith(mocks.tx, expect.objectContaining({ antes: anterior, depois: expect.objectContaining({ resultadoNumero: 0, motivo: "Revisão do laboratório" }) }));
  });
});

it("correção de ECC recusa valor fora da escala antes de alterar o histórico", async () => {
  const original = { id: "ecc", animalId: "animal", tipoExameId: "b0841f3c-3f88-4c2d-9d0d-3ef33d49b841", formatoSnapshot: { tipoResultado: "MULTIPLO", campos: ["ESCORE", "ESCALA_MIN", "ESCALA_MAX"].map(codigo => ({ codigo, rotulo: codigo, tipo: "NUMERO", obrigatorio: true })) } };
  mocks.tx.exameAnimal.findFirst.mockResolvedValueOnce({ animalId: "animal" }).mockResolvedValueOnce(original);
  await expect(corrigirExame("ecc", 2, { motivo: "Correção de anotação", resultados: [{ campo: "ESCORE", valor: 6 }, { campo: "ESCALA_MIN", valor: 1 }, { campo: "ESCALA_MAX", valor: 5 }] }, 7)).rejects.toMatchObject({ code: "VALIDACAO", message: expect.stringContaining("dentro dos limites") });
  expect(mocks.tx.exameAnimal.update).not.toHaveBeenCalled();
  expect(mocks.auditar).not.toHaveBeenCalled();
});

describe("histórico de exame", () => {
  it("consulta uma página da auditoria existente, mantendo antes/depois e motivo sem inventar autor", async () => {
    mocks.tx.exameAnimal.findFirst.mockResolvedValue({ id: "e" });
    const em = new Date("2026-09-01T12:30:00Z");
    const antes = { resultadoNumero: "3.1", valorServicoAtribuido: "150.00" };
    const depois = { resultadoNumero: "0", motivo: "Conferido no laudo", valorServicoAtribuido: "150.00" };
    mocks.tx.auditoriaPecuaria.findMany.mockResolvedValue([{ id: "a", acao: "RESULTADO_CORRIGIDO", em, criadoEm: em, usuarioId: null, usuario: null, antes, depois }]);
    mocks.tx.auditoriaPecuaria.count.mockResolvedValue(3);
    const historico = await obterHistoricoExame("e", [2], 2, 1);
    expect(historico).toEqual({ exameId: "e", pagina: 2, tamanho: 1, total: 3, itens: [{ id: "a", acao: "RESULTADO_CORRIGIDO", em: em.toISOString(), criadoEm: em.toISOString(), usuarioId: null, autor: null, motivo: "Conferido no laudo", antes, depois }] });
    expect(mocks.tx.auditoriaPecuaria.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 1, take: 1, orderBy: [{ em: "desc" }, { id: "desc" }] }));
    expect(ocultarCustosDetalhe(historico)).toMatchObject({ itens: [{ antes: { resultadoNumero: "3.1", valorServicoAtribuido: null }, depois: { resultadoNumero: "0", valorServicoAtribuido: null } }] });
  });

  it("escopo vazio nega acesso antes de consultar auditoria", async () => {
    mocks.tx.exameAnimal.findFirst.mockResolvedValue(null);
    await expect(obterHistoricoExame("e", [])).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(mocks.tx.exameAnimal.findFirst).toHaveBeenCalledWith({ where: { id: "e", propriedadeId: { in: [] } }, select: { id: true } });
    expect(mocks.tx.auditoriaPecuaria.findMany).not.toHaveBeenCalled();
  });

  it.each([[0, 20], [1, 101], [1.5, 20]])("rejeita paginação inválida %s/%s", async (pagina, tamanho) => {
    await expect(obterHistoricoExame("e", undefined, pagina, tamanho)).rejects.toMatchObject({ code: "VALIDACAO" });
    expect(mocks.tx.exameAnimal.findFirst).not.toHaveBeenCalled();
  });
});

it("mascara finanças preservando resultados clínicos estruturados no detalhe e no histórico", () => {
  const resultados = [0, false, "negativo", ["a", "b"], { valor: 2, unidade: "mg" }].map((valor, i) => ({ campo: String(i), valor }));
  const exame = { resultados, valorServicoAtribuido: "12.00", compraDireta: { valor: "300.00", valorTotal: "300.00" } };
  for (const leituraOperacional of [false, true]) {
    const esperado = { ...exame, valorServicoAtribuido: leituraOperacional ? "12.00" : null, compraDireta: { valor: null, valorTotal: null } };
    expect(ocultarCustosDetalhe(exame, leituraOperacional)).toEqual(esperado);
    expect(ocultarCustosDetalhe({ itens: [{ antes: exame, depois: exame }] }, leituraOperacional)).toEqual({ itens: [{ antes: esperado, depois: esperado }] });
  }
});

describe("integração com qualidade do leite", () => {
  it("bloqueia formato após coleta coletiva mesmo sem ExameAnimal", async () => {
    mocks.tx.tipoExame.findUnique.mockResolvedValue({ ...tipo, tipoResultado: "MULTIPLO", campos: [{ codigo: "DADO", tipo: "NUMERO", obrigatorio: false }], formatoQualidadeLeite: { _count: { amostras: 1 } } });
    await expect(editarTipoExame(tipo.id, { unidade: "outra unidade" }, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.tx.tipoExame.update).not.toHaveBeenCalled();
  });
  it("recusa criar exame de qualidade pelo executor sanitário genérico", async () => {
    mocks.tx.tipoExame.findFirst.mockResolvedValue({ ...tipo, formatoQualidadeLeite: { tipoExameId: tipo.id } });
    await expect(registrarExame(coleta, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.tx.exameAnimal.create).not.toHaveBeenCalled();
  });
  it("recusa contornar versão da amostra pelo endpoint sanitário de correção", async () => {
    mocks.tx.exameAnimal.findFirst.mockResolvedValueOnce({ animalId: "animal" }).mockResolvedValueOnce({ id: "e", animalId: "animal", amostraQualidadeLeite: { id: "amostra" }, formatoSnapshot: { tipoResultado: "NUMERO" } });
    await expect(corrigirExame("e", 2, { resultadoNumero: 0, motivo: "Revisão" }, 7)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.tx.exameAnimal.update).not.toHaveBeenCalled();
  });
});


describe("formato adotado em catálogo reprodutivo publicado", () => {
  it("expõe formato bloqueado mesmo sem exame ou etapa", async () => {
    mocks.tx.tipoExame.findMany.mockResolvedValue([{ ...tipo, _count: { exames: 0, etapas: 0, catalogosAvaliacaoReprodutiva: 1 } }]);
    expect(await listarTiposExame()).toEqual([{ ...tipo, formatoExameHash: expect.any(String), padraoReprodutivo: false, formatoBloqueado: true }]);
    expect(mocks.tx.tipoExame.findMany).toHaveBeenCalledWith(expect.objectContaining({ include: expect.objectContaining({ _count: expect.objectContaining({ select: expect.objectContaining({ catalogosAvaliacaoReprodutiva: true }) }) }) }));
  });
  it("orienta nova versão antes de alterar formato de catálogo preservado", async () => {
    mocks.tx.tipoExame.findUnique.mockResolvedValue({ ...tipo, _count: { catalogosAvaliacaoReprodutiva: 1 } });
    await expect(editarTipoExame(tipo.id, { unidade: "g" }, 7)).rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("catálogo publicado") });
    expect(mocks.tx.tipoExame.update).not.toHaveBeenCalled();
    expect(await editarTipoExame(tipo.id, { nome: "Nome atualizado" }, 7)).toMatchObject({ nome: "Nome atualizado", formatoBloqueado: true });
  });
});
