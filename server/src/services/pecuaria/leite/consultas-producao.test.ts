import { Prisma } from "@prisma/client";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ populacao: vi.fn(), estadoPopulacao: "ELEGIVEIS", elegiveis: [] as string[], declarados: vi.fn(), plantel: vi.fn(), count: vi.fn(), dias: vi.fn(), folha: vi.fn(), gerais: vi.fn(), sitios: vi.fn() }));
vi.mock("../../../db.js", () => ({ prisma: { $transaction: async (f: (tx: unknown) => unknown) => f({ totalDiarioLeite: { findMany: m.declarados }, medicaoLeite: { count: m.count }, diaProducaoLeite: { findMany: m.dias }, propriedade: { findMany: m.sitios } }) } }));
vi.mock("./indicadores-plantel.js", () => ({ consultarPlantelLeiteTx: m.plantel }));
vi.mock("./producao.js", () => ({ folhaLeiteDTO: m.folha }));
vi.mock("./populacao-periodo.js", () => ({ consultarPopulacaoPeriodoLeiteTx: m.populacao }));
vi.mock("./producao-geral-consulta.js", () => ({ linhasProducaoGeralTx: m.gerais }));
import { combinarEstadosDia, consultarProducaoLeite } from "./consultas-producao.js";
const filtro = { inicio: "2026-10-31", fim: "2026-11-01", pagina: 1, tamanho: 1 };
beforeEach(() => {
  vi.resetAllMocks();
  m.populacao.mockImplementation(async (_tx: unknown, _id: number, inicio: string, fim: string) => {
    const dias = [];
    for (let t = Date.parse(inicio); t <= Date.parse(fim); t += 86_400_000) {
      dias.push({ data: new Date(t).toISOString().slice(0, 10), estado: m.estadoPopulacao, elegiveis: m.elegiveis, pendentes: [] });
    }
    return dias;
  });
  m.declarados.mockResolvedValue([]);
  m.plantel.mockResolvedValue(new Map([filtro.inicio, filtro.fim].map(data => [data, { data, vacasLactantes: 4, emRevisao: false, horarioEstimado: false }])));
  m.elegiveis = []; m.estadoPopulacao="ELEGIVEIS"; m.gerais.mockResolvedValue([]); m.count.mockResolvedValue(3); m.dias.mockResolvedValue(["outubro", "novembro"]);
  m.folha.mockImplementation((dia: string) => ({ dataOperacional: dia === "outubro" ? "2026-10-31" : "2026-11-01", sessoes: [{ posicaoId: "manhã", nome: "Manhã" }], animais: [{ animalId: "a", finalidade: { estado: "COMPROVADA" }, brinco: "123", nome: null, medicoes: [{ posicaoId: "manhã", estado: "MEDIDO", litros: dia === "outubro" ? 10 : 20, confirmacaoEstoque: dia === "outubro" ? null : { natureza: "COMERCIAL" } }, { posicaoId: "tarde", estado: "PENDENTE", litros: null, confirmacaoEstoque: null }] }] }));
});
it("conserva litros por dia e mês sem confirmação e pagina só o detalhe", async () => {
  const r = await consultarProducaoLeite(2, filtro);
  expect(r.totais.litros).toBe(30); expect(r.total).toBe(4); expect(r.itens).toHaveLength(1);
  expect(r.ritmo.map(d => [d.data, d.litros, d.estado])).toEqual([["2026-10-31", 10, "PARCIAL"], ["2026-11-01", 20, "PARCIAL"]]);
  expect(r.porNatureza.map(n => [n.id, n.litros])).toEqual([["A_CLASSIFICAR", 10], ["COMERCIAL", 20]]);
  expect(r.porAnimal[0].litros).toBe(30); expect(r.porOrdenha.find(o => o.id === "manhã")?.litros).toBe(30);
  expect(m.dias).toHaveBeenCalledWith(expect.objectContaining({ where: { propriedadeId: 2, dataOperacional: { gte: new Date(filtro.inicio), lte: new Date(filtro.fim) } } }));
});
it("exporta o mesmo recorte completo, sem limitar à página", async () => {
  const r = await consultarProducaoLeite(2, filtro, true);
  expect(r.itens).toHaveLength(4); expect(r.totais.litros).toBe(30);
  const comercial = await consultarProducaoLeite(2, { ...filtro, natureza: "COMERCIAL" }, true);
  expect(comercial.total).toBe(1); expect(comercial.totais.litros).toBe(20);
  expect(comercial.ritmo[0].estado).toBe("SEM_PARTICIPANTES");
});
it("limita materialização no Worker e não trata lacuna como zero", async () => {
  m.dias.mockResolvedValue([]);
  const r = await consultarProducaoLeite(2, filtro);
  expect(r.totais.litros).toBeNull(); expect(r.ritmo.every(d => d.estado === "SEM_FOLHA")).toBe(true);
  m.count.mockResolvedValue(50_001);
  await expect(consultarProducaoLeite(2, filtro)).rejects.toMatchObject({ code: "VALIDACAO" });
});

it("aferição geral substitui o total individual do dia sem atribuir litros a animais", async () => {
 m.folha.mockImplementation(() => ({ dataOperacional: "2026-10-31", configuracao: { fonteProducao: "GERAL" }, sessoes: [{ posicaoId: "manha", nome: "Manhã" }], animais: [{ animalId: "a", finalidade: { estado: "COMPROVADA" }, brinco: "123", nome: null, medicoes: [{ posicaoId: "manha", estado: "MEDIDO", litros: 12, confirmacaoEstoque: null }] }] }));
 m.dias.mockResolvedValue(["geral"]);
 m.gerais.mockResolvedValue([{ fonte: "GERAL", tanqueId: "t", data: "2026-10-31", animalId: null, brinco: "Tanque", nome: "Tanque", finalidade: null, posicaoId: "manha", ordenha: "Manhã", natureza: "COMERCIAL", estado: "MEDIDO", litros: 1000, confirmada: false }]);
 const r = await consultarProducaoLeite(2, { ...filtro, fim: "2026-10-31" }, true);
 expect(r.totais.litros).toBe(1000); expect(r.porAnimal).toEqual([]); expect(r.itens[0].animalId).toBeNull();
});

it.each([false, true])("cobertura geral com posição da primeira folha ainda configurada no dia seguinte: %s", async (mantida) => {
  const posicaoId = "00000000-0000-4000-8000-000000000001";
  const segunda = mantida ? posicaoId : "00000000-0000-4000-8000-000000000002";
  const folhas = [filtro.inicio, filtro.fim].map((data, i) => ({
    dataOperacional: new Date(data), configuracao: { fonteProducao: "GERAL" }, animais: [],
    sessoes: [{ id: String(i), nome: "Ordenha", posicaoId: i ? segunda : posicaoId, horario: "06:00" }],
  }));
  m.dias.mockResolvedValue(folhas);
  m.folha.mockImplementation((f: typeof folhas[number]) => ({ ...f, dataOperacional: f.dataOperacional.toISOString().slice(0, 10) }));
  const base = { fonte: "GERAL", ordenha: "Ordenha", brinco: "Tanque", natureza: "COMERCIAL", animaisOrigem: ["a"] };
  m.gerais.mockResolvedValue([
    { ...base, data: filtro.inicio, posicaoId, estado: "MEDIDO", litros: 20 },
    { ...base, data: filtro.fim, posicaoId: segunda, estado: "PENDENTE", litros: null },
  ]);
  const r = await consultarProducaoLeite(2, { ...filtro, posicaoId });
  expect(r.ritmo[1]).toMatchObject({ estado: mantida ? "PARCIAL" : "SEM_ANIMAIS_ELEGIVEIS", litros: null, pendentes: mantida ? 1 : 0 });
  expect(r.coberturaCompleta).toBe(!mantida);
  expect(r.totais).toMatchObject({ litros: 20, completa: !mantida, esperadas: mantida ? 2 : 1 });
});

it("dia geral sem tanques não é completo mesmo sem animais elegíveis", async () => {
  m.estadoPopulacao = "SEM_ANIMAIS_ELEGIVEIS";
  m.dias.mockResolvedValue(["geral"]);
  m.folha.mockReturnValue({ dataOperacional: "2026-10-31", configuracao: { fonteProducao: "GERAL" }, sessoes: [], animais: [] });
  const r = await consultarProducaoLeite(2, { ...filtro, fim: "2026-10-31" });
  expect(r.coberturaCompleta).toBe(false);
  expect(r.totais.litros).toBeNull();
});


it("agrupa por mês com turnos dinâmicos e total conhecido de todo o recorte", async () => {
  const r = await consultarProducaoLeite(2, { ...filtro, agrupamento: "MES" });
  expect(r.agrupamento).toBe("MES");
  expect(r.grupos.map(g => [g.periodo, g.litros])).toEqual([["2026-10", 10], ["2026-11", 20]]);
  expect(r.grupos[0].turnos[0]).toMatchObject({ posicaoId: "manhã", nome: "Manhã", litros: 10 });
  expect(r.total).toBe(4); expect(r.itens).toHaveLength(1);
});

it("conta vacas ordenhadas únicas só nas medições válidas e não inventa média com pendências", async () => {
  const r = await consultarProducaoLeite(2, filtro);
  expect(r.grupos[0]).toMatchObject({ vacasOrdenhadas: 1, mediaPorVaca: null });
  const mensal = await consultarProducaoLeite(2, { ...filtro, agrupamento: "MES" });
  expect(mensal.grupos.every(g => g.vacasOrdenhadas === null && g.mediaPorVaca === null)).toBe(true);
});
it("aferição geral exige origem explícita em cada parcela medida para contar vacas", async () => {
  m.dias.mockResolvedValue(["geral"]);
  m.folha.mockReturnValue({ dataOperacional: "2026-10-31", configuracao: { fonteProducao: "GERAL" }, sessoes: [], animais: [] });
  const base = { fonte: "GERAL", data: "2026-10-31", animalId: null, brinco: "Tanque", nome: "Tanque", finalidade: null, posicaoId: "m", ordenha: "Manhã", natureza: "COMERCIAL", estado: "MEDIDO", litros: 20, confirmada: true };
  m.gerais.mockResolvedValue([{ ...base, animaisOrigem: ["a", "b"] }]);
  const conhecido = await consultarProducaoLeite(2, { ...filtro, fim: filtro.inicio });
  expect(conhecido.grupos[0]).toMatchObject({ vacasOrdenhadas: 2, mediaPorVacaOrdenhada: 10, mediaPorVaca: 5 });
  m.gerais.mockResolvedValue([{ ...base, animaisOrigem: ["a", "b"] }, { ...base, animaisOrigem: [] }]);
  const desconhecido = await consultarProducaoLeite(2, { ...filtro, fim: filtro.inicio });
  expect(desconhecido.grupos[0]).toMatchObject({ vacasOrdenhadas: null, mediaPorVacaOrdenhada: null, mediaPorVaca: 10 });
});

it("Consolidado soma os sítios ativos, agrupa turnos pelo nome e informa a produção por sítio", async () => {
  m.sitios.mockResolvedValue([{ id: 2, nome: "Sede" }, { id: 3, nome: "Arrendado" }]);
  m.dias.mockImplementation(async ({ where }: { where: { propriedadeId: number } }) => where.propriedadeId === 2 ? ["outubro", "novembro"] : ["outubro"]);
  const r = await consultarProducaoLeite(null, filtro);
  expect(r.consolidado).toBe(true);
  expect(r.totais.litros).toBe(40);
  expect(r.ordenhas).toHaveLength(1);
  expect(r.ordenhas[0].nome).toBe("Manhã");
  expect("porSitio" in r && r.porSitio.map(s => [s.nome, s.litros])).toEqual([["Sede", 30], ["Arrendado", 10]]);
  // 01/11: um sítio parcial e outro sem folha → o dia consolidado fica parcial.
  expect(r.ritmo.map(d => [d.data, d.litros, d.estado])).toEqual([["2026-10-31", 20, "PARCIAL"], ["2026-11-01", 20, "PARCIAL"]]);
  expect(r.grupos.every(g => g.turnos.length === 1)).toBe(true);
});
it("dia consolidado só é completo quando todo sítio com animais está completo", () => {
  expect(combinarEstadosDia(["COMPLETA", "SEM_ANIMAIS_ELEGIVEIS"])).toBe("COMPLETA");
  expect(combinarEstadosDia(["COMPLETA", "SEM_FOLHA"])).toBe("PARCIAL");
  expect(combinarEstadosDia(["COMPLETA", "FINALIDADE_PENDENTE"])).toBe("FINALIDADE_PENDENTE");
  expect(combinarEstadosDia(["SEM_FOLHA", "SEM_ANIMAIS_ELEGIVEIS"])).toBe("SEM_FOLHA");
  expect(combinarEstadosDia(["SEM_ANIMAIS_ELEGIVEIS", "SEM_ANIMAIS_ELEGIVEIS"])).toBe("SEM_ANIMAIS_ELEGIVEIS");
});

it("média do plantel exclui colostro, inclui o leite não comercial uma vez e mantém o total físico", async () => {
  m.dias.mockResolvedValue(["geral"]);
  m.folha.mockReturnValue({ dataOperacional: filtro.inicio, configuracao: { fonteProducao: "GERAL" }, sessoes: [], animais: [] });
  const base = { fonte: "GERAL", data: filtro.inicio, animalId: null, animaisOrigem: [], brinco: "Tanque", nome: "Tanque", finalidade: null, posicaoId: "m", ordenha: "Manhã", estado: "MEDIDO", confirmada: false };
  m.gerais.mockResolvedValue([{ ...base, natureza: "COMERCIAL", litros: 72 }, { ...base, natureza: "NAO_COMERCIAL", litros: 8 }, { ...base, natureza: "COLOSTRO", litros: 5 }]);
  const recorte = { ...filtro, fim: filtro.inicio };
  const geral = await consultarProducaoLeite(2, recorte);
  expect(geral.grupos[0]).toMatchObject({ litros: 85, vacasLactantes: 4, mediaPorVaca: 20, vacasOrdenhadas: null });
  expect(geral.ritmo[0].plantel).toMatchObject({ litrosPlantel: 80, mediaPorLactante: 20 });
  const mes = await consultarProducaoLeite(2, { ...recorte, agrupamento: "MES" });
  expect(mes.grupos[0]).toMatchObject({ mediaPorVaca: 20, plantel: { diasValidos: 1, vacasDia: 4 } });
  const filtrado = await consultarProducaoLeite(2, { ...recorte, natureza: "COMERCIAL" });
  expect(filtrado.grupos[0]).toMatchObject({ litros: 72, mediaPorVaca: null, plantel: null });
});


it("usa a planilha sem exigir medições nem somar o bezerreiro ou criar estoque", async () => {
  m.dias.mockResolvedValue([]);
  m.declarados.mockResolvedValue([{ data: new Date(filtro.inicio), litros: new Prisma.Decimal(80), litrosBezerreiro: new Prisma.Decimal(8) }]);
  const r = await consultarProducaoLeite(2, filtro);
  expect(m.declarados).toHaveBeenCalledWith(expect.objectContaining({
    where: { propriedadeId: 2, data: { gte: new Date(filtro.inicio), lte: new Date(filtro.fim) } },
  }));
  expect(r.totais.litros).toBeNull();
  expect(r.total).toBe(0);
  expect(r.grupos[0]).toMatchObject({ litrosDeclarados: 80, litrosMedidosSemColostro: null, mediaPorVaca: 20, vacasLactantes: 4 });
  expect(r.ritmo[1].plantel).toMatchObject({ estado: "SEM_VOLUME", mediaPorLactante: null });
});

it("prioriza o declarado por sítio, inclusive zero, e conserva o medido para conferência", async () => {
  m.sitios.mockResolvedValue([{ id: 2, nome: "Sede" }, { id: 3, nome: "Arrendado" }]);
  m.dias.mockResolvedValue(["geral"]);
  m.folha.mockReturnValue({ dataOperacional: filtro.inicio, configuracao: { fonteProducao: "GERAL" }, sessoes: [], animais: [] });
  m.gerais.mockResolvedValue([{ fonte: "GERAL", data: filtro.inicio, animalId: null, animaisOrigem: [], brinco: "Tanque", posicaoId: "m", ordenha: "Manhã", estado: "MEDIDO", natureza: "COMERCIAL", litros: 40 }]);
  m.declarados.mockResolvedValueOnce([{ data: new Date(filtro.inicio), litros: new Prisma.Decimal(80) }]);
  const r = await consultarProducaoLeite(null, { ...filtro, fim: filtro.inicio });
  expect(r.grupos[0]).toMatchObject({ litros: 80, litrosDeclarados: 80, litrosMedidosSemColostro: 80,
    plantel: { litrosPlantel: 120, vacasDia: 8 }, mediaPorVaca: 15 });
  m.declarados.mockResolvedValueOnce([{ data: new Date(filtro.inicio), litros: new Prisma.Decimal(0) }]);
  const zero = await consultarProducaoLeite(2, { ...filtro, fim: filtro.inicio });
  expect(zero.grupos[0]).toMatchObject({ litros: 40, litrosDeclarados: 0, mediaPorVaca: 0 });
});

it("mostra os litros conhecidos mas não publica a média quando falta uma matriz da população individual", async () => {
  m.elegiveis = ["a", "b"];
  m.dias.mockResolvedValue(["individual"]);
  m.folha.mockReturnValue({
    dataOperacional: filtro.inicio, configuracao: { fonteProducao: "INDIVIDUAL" },
    sessoes: [{ posicaoId: "manha", nome: "Manhã" }],
    animais: [{ animalId: "a", finalidade: { estado: "COMPROVADA" }, brinco: "123", nome: null,
      medicoes: [{ posicaoId: "manha", estado: "MEDIDO", litros: 15, confirmacaoEstoque: { natureza: "COMERCIAL" } }] }],
  });
  const r = await consultarProducaoLeite(2, { ...filtro, fim: filtro.inicio });
  expect(r.coberturaCompleta).toBe(false);
  expect(r.ritmo[0]).toMatchObject({ estado: "PARCIAL", esperadas: 2, medidas: 1, pendentes: 1, litros: 15 });
  expect(r.grupos[0]).toMatchObject({ completa: false, mediaPorVacaOrdenhada: null, mediaPorVaca: null, litros: 15 });
  expect(r.totais).toMatchObject({ completa: false, esperadas: 2, pendentes: 1, litros: 15 });
  expect(r.total).toBe(1);
  m.sitios.mockResolvedValue([{ id: 2, nome: "Sítio" }]);
  const geral = await consultarProducaoLeite(null, { ...filtro, fim: filtro.inicio });
  expect(geral.coberturaCompleta).toBe(false);
  expect(geral.totais).toMatchObject({ completa: false, esperadas: 2, pendentes: 1, litros: 15 });
});

const doisDias = { ...filtro, inicio: "2026-10-30", fim: "2026-10-31", agrupamento: "MES" as const };

function simularFolhasCompletas() {
  m.elegiveis = ["a"];
  m.folha.mockImplementation((data: string) => ({
    dataOperacional: data, configuracao: { fonteProducao: "INDIVIDUAL" },
    sessoes: [{ posicaoId: "manha", nome: "Manhã" }],
    animais: [{ animalId: "a", finalidade: { estado: "COMPROVADA" }, brinco: "123", nome: null,
      medicoes: [{ posicaoId: "manha", estado: "MEDIDO", litros: 12, confirmacaoEstoque: null }] }],
  }));
}

it("mantém parcial o período do sítio com dia elegível sem folha, sem inventar medições ou afetar o outro sítio", async () => {
  simularFolhasCompletas();
  m.sitios.mockResolvedValue([{ id: 2, nome: "Sede" }, { id: 3, nome: "Arrendado" }]);
  m.dias.mockImplementation(async ({ where }: { where: { propriedadeId: number } }) =>
    where.propriedadeId === 2 ? [doisDias.inicio] : [doisDias.inicio, doisDias.fim]);

  const sitio = await consultarProducaoLeite(2, doisDias);
  expect(sitio.ritmo.map(d => d.estado)).toEqual(["COMPLETA", "SEM_FOLHA"]);
  expect(sitio.coberturaCompleta).toBe(false);
  expect(sitio.totais).toMatchObject({ completa: false, litros: 12, medidas: 1, esperadas: 1, pendentes: 0 });
  const geral = await consultarProducaoLeite(null, doisDias);
  expect(geral.ritmo[1]).toMatchObject({ estado: "PARCIAL", completa: false, litros: 12 });
  expect(geral.coberturaCompleta).toBe(false);
  expect(geral.grupos[0]).toMatchObject({ completa: false, litros: 36 });
  expect(geral.totais).toMatchObject({ completa: false, litros: 36, medidas: 3 });
  expect("porSitio" in geral && geral.porSitio).toMatchObject([
    { propriedadeId: 2, completa: false, litros: 12, pendentes: 0 },
    { propriedadeId: 3, completa: true, litros: 24, pendentes: 0 },
  ]);
});

it("não exige folha em dia comprovadamente sem animais elegíveis", async () => {
  simularFolhasCompletas();
  m.sitios.mockResolvedValue([{ id: 2, nome: "Sede" }]);
  m.dias.mockResolvedValue([doisDias.fim]);
  m.populacao.mockResolvedValue([
    { data: doisDias.inicio, estado: "SEM_ANIMAIS_ELEGIVEIS", elegiveis: [], pendentes: [] },
    { data: doisDias.fim, estado: "ELEGIVEIS", elegiveis: ["a"], pendentes: [] },
  ]);
  const geral = await consultarProducaoLeite(null, doisDias);
  expect(geral.coberturaCompleta).toBe(true);
  expect(geral.grupos[0]).toMatchObject({ completa: true, litros: 12 });
  expect(geral.totais).toMatchObject({ completa: true, litros: 12, esperadas: 1 });
  expect("porSitio" in geral && geral.porSitio[0]).toMatchObject({ completa: true, litros: 12 });
});

it("rejeita posição de um único sítio no consolidado em vez de inventar um resultado vazio", async () => {
  const input = { ...filtro, posicaoId: "00000000-0000-4000-8000-000000000001" };
  await expect(consultarProducaoLeite(null, input)).rejects.toMatchObject({
    code: "VALIDACAO", message: "Selecione um sítio para filtrar por ordenha",
  });
  expect(m.sitios).not.toHaveBeenCalled();
});
