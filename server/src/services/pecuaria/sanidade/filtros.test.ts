import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ocorrencias: vi.fn(), exames: vi.fn(), aplicacoes: vi.fn(), contarAplicacoes: vi.fn(), tarefas: vi.fn(), animais: vi.fn(), animal: vi.fn(), localizacao: vi.fn(),
}));
vi.mock("../../../db.js", () => ({ prisma: {
  ocorrenciaSanitaria: { findMany: mocks.ocorrencias },
  exameAnimal: { findMany: mocks.exames },
  aplicacaoProduto: { findMany: mocks.aplicacoes, count: mocks.contarAplicacoes },
  tarefaProtocolo: { findMany: mocks.tarefas },
  animal: { findMany: mocks.animais, findUnique: mocks.animal },
  localizacaoAnimal: { findFirst: mocks.localizacao },
} }));

import { consultaSanitariaSchema } from "./consulta.js";
import { listarOcorrencias } from "./ocorrencias.js";
import { listarExames } from "./exames.js";
import { carenciaAnimal, listarCarencias, listarAplicacoes, listarAplicacoesPaginadas } from "./aplicacoes.js";
import { listarTarefas } from "./protocolos.js";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.ocorrencias.mockResolvedValue([]);
  mocks.exames.mockResolvedValue([]);
  mocks.aplicacoes.mockResolvedValue([]);
  mocks.contarAplicacoes.mockResolvedValue(0);
  mocks.tarefas.mockResolvedValue([]);
  mocks.animais.mockResolvedValue([]);
  mocks.animal.mockResolvedValue({ sexo: "F", destinos: [{ aptidao: "LEITE" }] });
  mocks.localizacao.mockResolvedValue({ propriedadeId: 2 });
});

describe("filtros operacionais antes da paginação", () => {
  it("busca carências por brinco/nome, lote e sítio na seleção dos animais", async () => {
    const filtro = consultaSanitariaSchema.parse({ buscaAnimal: "GV3", loteId: "00000000-0000-4000-8000-000000000001", pagina: "3" });
    await listarCarencias(2, filtro);
    expect(mocks.animais).toHaveBeenCalledWith(expect.objectContaining({ take: 500, where: expect.objectContaining({ OR: expect.arrayContaining([{ brinco: { contains: "GV3", mode: "insensitive" } }]), localizacoes: { some: { propriedadeId: 2, ate: null } }, aplicacaoProdutos: { some: expect.objectContaining({ animal: expect.objectContaining({ localizacoes: expect.any(Object) }) }) } }) }));
  });
  it("apura a vigência do rebanho inteiro antes de recortar a página, sem consulta por animal", async () => {
    const dose = { aplicadaEm: new Date("2026-01-01"), data: new Date("2026-01-01"), precisaoTemporal: "HORA",
      estadoCarenciaLeite: "INFORMADO", estadoCarenciaCarne: "INFORMADO", carenciaLeiteHoras: 0, carenciaCarneHoras: 0 };
    const animais = Array.from({ length: 502 }, (_, i) => ({
      id: String(i + 1), brinco: String(i + 1).padStart(3, "0"), nome: null,
      sexo: "F", destinos: [{ aptidao: "LEITE" }],
      aplicacaoProdutos: [
        i === 501 ? { ...dose, consumoMantido: true, administracaoMantida: null }
          : i === 0 || i === 50 || i === 500 ? { ...dose, aplicadaEm: new Date(), carenciaLeiteHoras: 24 } : dose,
      ],
    }));
    mocks.animais.mockImplementation(async ({ cursor, take }) => animais.slice(Number(cursor?.id ?? 0), Number(cursor?.id ?? 0) + take));
    const consultar = (situacao: string, pagina = 1) => listarCarencias(2, consultaSanitariaSchema.parse({ situacao, pagina, paginado: "true", porPagina: 2 }));
    expect(await consultar("CARÊNCIA_VIGENTE")).toMatchObject({ total: 3, vigentes: 3, itens: [{ animal: { id: "1" } }, { animal: { id: "51" } }] });
    expect(mocks.animais).toHaveBeenCalledTimes(2);
    expect(mocks.animais.mock.calls[0][0].where.aplicacaoProdutos.some).not.toHaveProperty("status");
    expect(mocks.animais.mock.calls[0][0].select.aplicacaoProdutos.where.OR).toContainEqual({ consumoMantido: true, OR: [{ administracaoMantida: true }, { administracaoMantida: null }] });
    expect(await consultar("CARÊNCIA_VIGENTE", 2)).toMatchObject({ total: 3, itens: [{ animal: { id: "501" } }] });
    expect(await consultar("CARÊNCIA_DESCONHECIDA")).toMatchObject({ total: 1, itens: [{ animal: { id: "502" }, revisaoAdministracaoPendente: true }] });
    expect(mocks.animal).not.toHaveBeenCalled();
    expect(mocks.aplicacoes).not.toHaveBeenCalled();
  });
  it("consulta a carência e aptidão histórica na data da baixa", async () => {
    await carenciaAnimal("animal", 2, "2026-10-06");
    expect(mocks.aplicacoes).toHaveBeenCalledWith(expect.objectContaining({ where: {
      animalId: "animal", data: { lte: new Date("2026-10-06T00:00:00Z") },
      // A baixa conserva administração confirmada e incerteza; descarte sem administração não gera carência.
      OR: [{ status: "VALIDO" }, { consumoMantido: true, OR: [{ administracaoMantida: true }, { administracaoMantida: null }] }],
    } }));
    expect(mocks.animal).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({ destinos: expect.objectContaining({ where: expect.objectContaining({ desde: { lte: new Date("2026-10-06T00:00:00Z") } }) }) }) }));
  });
  it("combina busca insensível, lote e sítio antes da paginação em fatos e agenda", async () => {
    const filtro = consultaSanitariaSchema.parse({ buscaAnimal: " Mimosa ", loteId: "00000000-0000-4000-8000-000000000001", pagina: "2" });
    const busca = { OR: [{ brinco: { contains: "Mimosa", mode: "insensitive" } }, { nome: { contains: "Mimosa", mode: "insensitive" } }] };
    await listarAplicacoes(undefined, 2, filtro);
    await listarOcorrencias(undefined, 2, filtro);
    await listarExames(undefined, 2, filtro);
    for (const mock of [mocks.aplicacoes, mocks.ocorrencias, mocks.exames]) {
      expect(mock).toHaveBeenCalledWith(expect.objectContaining({ skip: 50, take: 50, where: expect.objectContaining({ propriedadeId: 2, animal: expect.objectContaining({ ...busca, localizacoes: expect.any(Object) }) }) }));
    }
    await listarTarefas(2, undefined, filtro);
    expect(mocks.tarefas).toHaveBeenCalledWith(expect.objectContaining({ skip: 50, where: expect.objectContaining({ execucao: expect.objectContaining({ animal: expect.objectContaining({ ...busca, localizacoes: { some: { ate: null, propriedadeId: 2, loteId: filtro.loteId } } }) }) }) }));
  });
  it("conta todos os fatos filtrados e devolve identificação do animal na página", async () => {
    const animal = { id: "animal", brinco: "GV3-01", nome: "Mimosa" };
    mocks.aplicacoes.mockResolvedValue([{
      id: "fato", animal, animalId: animal.id, propriedadeId: 2,
      data: new Date("2026-10-06T00:00:00Z"), nomeProdutoAplicado: "Produto de teste",
      status: "VALIDO", consumoMantido: false, origemInsumo: "SEM_ORIGEM_JUSTIFICADA",
      movimentoEstoque: null, movimentoEstoqueId: null, operacaoServicoId: null,
      valorProdutoAtribuido: null, valorServicoAtribuido: null, classificacaoCusto: null,
    }]);
    mocks.contarAplicacoes.mockResolvedValue(51);
    const filtro = consultaSanitariaSchema.parse({ pagina: "2", situacao: "ORIGEM_PENDENTE" });
    expect(await listarAplicacoesPaginadas(undefined, 2, filtro)).toMatchObject({ total: 51, pagina: 2, porPagina: 50, itens: [{ id: "fato", animal }] });
    expect(mocks.contarAplicacoes.mock.calls[0][0].where).toEqual(mocks.aplicacoes.mock.calls[0][0].where);
    expect(mocks.aplicacoes).toHaveBeenCalledWith(expect.objectContaining({ skip: 50, take: 50, include: expect.objectContaining({ animal: { select: { id: true, brinco: true, nome: true } } }) }));
  });
  it("separa ocorrência aberta de encerrada no banco", async () => {
    await listarOcorrencias(undefined, 2, consultaSanitariaSchema.parse({ situacao: "ABERTA", pagina: "3" }));
    expect(mocks.ocorrencias).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ fim: null, status: "VALIDO", propriedadeId: 2 }), skip: 100, take: 50 }));
    await listarOcorrencias(undefined, 2, consultaSanitariaSchema.parse({ situacao: "ENCERRADA" }));
    expect(mocks.ocorrencias).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ fim: { not: null } }) }));
  });

  it("distingue coleta sem resultado de resultado informado", async () => {
    await listarExames(undefined, 2, consultaSanitariaSchema.parse({ situacao: "AGUARDANDO_RESULTADO" }));
    expect(mocks.exames).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ resultadoTexto: null, resultadoNumero: null, resultadoOpcao: null }) }));
    await listarExames(undefined, 2, consultaSanitariaSchema.parse({ situacao: "RESULTADO_INFORMADO" }));
    expect(mocks.exames).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ OR: expect.arrayContaining([{ resultadoNumero: { not: null } }]) }) }));
  });

  it("limita a origem pendente e tarefas atrasadas antes de buscar a página", async () => {
    await listarAplicacoes(undefined, 2, consultaSanitariaSchema.parse({ situacao: "ORIGEM_PENDENTE" }));
    expect(mocks.aplicacoes).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ origemInsumo: "SEM_ORIGEM_JUSTIFICADA", status: "VALIDO" }) }));
    await listarTarefas(2, undefined, consultaSanitariaSchema.parse({ situacao: "ATRASADA" }));
    expect(mocks.tarefas).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ AND: expect.arrayContaining([{ previstaPara: { lt: expect.any(Date) } }]) }) }));
  });
});

it("cada página de exames e ocorrências traz a identidade do animal junto com o registro do sítio", async () => {
  const filtro = consultaSanitariaSchema.parse({ pagina: 4 });
  await listarExames(undefined, 3, filtro);
  await listarOcorrencias(undefined, 3, filtro);
  for (const consulta of [mocks.exames, mocks.ocorrencias]) {
    expect(consulta.mock.calls[0][0]).toMatchObject({
      where: { propriedadeId: 3 }, skip: 150, take: 50,
      include: { animal: { select: { id: true, brinco: true, nome: true } } },
    });
  }
  expect(mocks.animal).not.toHaveBeenCalled();
  expect(mocks.animais).not.toHaveBeenCalled();
});
