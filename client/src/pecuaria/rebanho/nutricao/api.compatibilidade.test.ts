// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { setSessao } from "../../../lib/auth";
import { compartilhada, listarFechamentosParaAlertas, type Fechamento, type ResumoReferenciaLeite, consultarVisaoNutricional, limparLeiturasCompartilhadas, consultarResumoNutricional, listarDietas, listarFechamentos, obterVigencia } from "./api";
const lote = { id: "l1", nome: "Matrizes", ativo: true, propriedadeId: 1, propriedade: { id: 1, nome: "Principal" }, animaisAtivos: 3 };
const dieta = { id: "d1", nome: "Matrizes", versao: 1 };
const vigente = { id: "v1", desde: "2026-01-01", ate: null, dieta };
const fechamento = (id: string, custo: string | null, status = "CONFIRMADO", completo = true, verValores = true, itens: Fechamento["itens"] = [], verReferenciasComerciais = false) => ({ itens, verReferenciasComerciais, id, lote: { id: "l1", nome: "Matrizes" }, propriedadeId: 1, status, animalDias: 2, custoConhecido: custo, coberturaCustoCompleta: completo, verValores });
let fechamentos: ReturnType<typeof fechamento>[];
let chamadas: string[];
let resumo: { verValores: boolean; lotes: Array<{ referenciaLeite?: ResumoReferenciaLeite | null; loteId: string; vigente: typeof vigente; programada: null; custos: { custoConhecido: string | null; animalDias: number; fechamentos: number; coberturaCustoCompleta: boolean } }> };
beforeEach(() => { limparLeiturasCompartilhadas();
  localStorage.clear(); chamadas = [];
  fechamentos = [fechamento("f1", "1.11"), fechamento("f2", "2.22"), fechamento("f3", "500.00", "ESTORNADO")];
  resumo = { verValores: true, lotes: [{ loteId: "l1", vigente, programada: null, custos: { custoConhecido: "3.33", animalDias: 4, fechamentos: 2, coberturaCustoCompleta: true } }] };
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    chamadas.push(path);
    const u = new URL(path, "http://localhost");
    let data: unknown;
    if (u.pathname.endsWith("/consumo/fechamentos")) {
      const pagina = Number(u.searchParams.get("pagina") ?? 1);
      const itens = fechamentos.filter(f => !u.searchParams.get("status") || f.status === u.searchParams.get("status"));
      data = { itens: itens.slice((pagina - 1) * 2, pagina * 2), total: itens.length, pagina, limite: 2 };
    } else if (u.pathname.endsWith("/resumo")) {
      data = resumo;
    } else if (u.pathname.endsWith("/vigencias")) {
      const pagina = Number(u.searchParams.get("pagina") ?? 1);
      data = { itens: pagina === 1 ? [vigente] : [{ ...vigente, id: "v2" }], total: 2, pagina, limite: 1, vigente, programada: null };
    } else if (u.pathname.endsWith("/dietas")) data = [{ ...dieta, publicadaEm: "2026-01-01", itens: [], lotesEmUso: [{ id: lote.id, nome: lote.nome, propriedade: lote.propriedade }] }];
    else if (u.pathname.endsWith("/lotes")) data = [lote];
    else if (u.pathname.endsWith("/lotes/l1")) data = lote;
    else throw new Error("Endpoint inesperado: " + path);
    return { ok: true, json: async () => data };
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
describe("consultas da Nutrição na API V3 existente", () => {
  it("usa o resumo autorizado sem baixar histórico nem consultar vigências por lote", async () => {
    const resultado = await consultarVisaoNutricional();
    expect(resultado.lotes[0].custos).toMatchObject({ custoConhecido: "3.33", animalDias: 4, fechamentos: 2, coberturaCustoCompleta: true });
    expect(chamadas).toHaveLength(2);
    expect(chamadas.some(p => p.endsWith("/resumo"))).toBe(true);
    expect(chamadas.every(p => !p.includes("/fechamentos") && !p.includes("/vigencias"))).toBe(true);
  });
  it("resume referência do leite separada do custo produtivo, sem soma ou receita interna", async () => {
    const ref = {id:"r",versao:1,fechamentoId:"venda",precoUnitario:"2.50",valorTotal:"150.00",provisoria:true,periodoInicio:"2026-09-01",periodoFim:"2026-09-30",motivo:"Preço anterior",criadoEm:"2026-10-01",criadoPorId:1};
    const item: Fechamento["itens"][number] = {produtoId:"leite",quantidadePrevista:"60",quantidadeConfirmada:"60",unidade:"L",situacaoCusto:"CONHECIDO",produto:{nome:"Leite"},movimentoEstoque:null,leite:{id:"leite-f",status:"CONFIRMADO",quantidadeLitros:"60.000",custoProducao:"84.00",referencia:ref,referencias:[ref],movimentos:[],parcelas:[]}};
    fechamentos = [fechamento("f", "84.00", "CONFIRMADO", true, true, [item], true)];
    resumo.lotes[0].custos.custoConhecido = "84.00";
    resumo.lotes[0].referenciaLeite = {quantidadeLitros:"60.000",valorConhecido:"150.00",coberturaCompleta:true,provisorios:1,pendentes:0};
    const resultado = await consultarResumoNutricional("l1");
    expect(resultado.custos.custoConhecido).toBe("84.00");
    expect(chamadas.every(p => !p.includes("/fechamentos"))).toBe(true);
    expect(resultado.referenciaLeite).toMatchObject({quantidadeLitros:"60.000",valorConhecido:"150.00",provisorios:1,pendentes:0});
  });
  it("não trata custos desconhecidos como zero e sinaliza cobertura parcial", async () => {
    resumo.lotes[0].custos = { custoConhecido: "1.11", animalDias: 4, fechamentos: 2, coberturaCustoCompleta: false };
    const r = await consultarResumoNutricional("l1");
    expect(r.custos).toMatchObject({ custoConhecido: "1.11", coberturaCustoCompleta: false });
    resumo.lotes[0].custos.custoConhecido = null;
    expect((await consultarResumoNutricional("l1")).custos.custoConhecido).toBeNull();
  });
  it("respeita o mascaramento de valores entregue pela API", async () => {
    resumo.verValores = false; resumo.lotes[0].custos.custoConhecido = null;
    const r = await consultarVisaoNutricional();
    expect(r.verValores).toBe(false);
    expect(r.lotes[0].custos.custoConhecido).toBeNull();
  });
  it("leitor da Pecuária mantém a política de leitura também quando não há fechamentos", async () => {
    fechamentos = [];
    localStorage.setItem("rionovo:usuario", JSON.stringify({ dono: false, areas: ["pecuaria"], flags: [] }));
    expect((await consultarVisaoNutricional()).verValores).toBe(true);
    expect((await consultarResumoNutricional("l1")).verValores).toBe(true);
  });
  it("filtra a situação antes de contar e paginar, incluindo páginas posteriores", async () => {
    const pagina = await listarFechamentos(undefined, 1, "ESTORNADO");
    expect(pagina.total).toBe(1);
    expect(pagina.itens.map((f) => f.id)).toEqual(["f3"]);
    expect(pagina.itens[0].propriedade.nome).toBe("Principal");
    expect(chamadas.filter(p => p.includes("/fechamentos"))).toHaveLength(1);
    expect(chamadas.some(p => p.includes("status=ESTORNADO"))).toBe(true);
  });
  it("resolve o uso vigente de receitas pelo sítio dos lotes", async () => {
    expect((await listarDietas())[0].lotesEmUso).toEqual([{ id: "l1", nome: "Matrizes", propriedade: lote.propriedade }]);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toContain("/nutricao/dietas");
  });
  it("encontra uma vigência de uma página posterior sem um endpoint inexistente", async () => {
    expect((await obterVigencia("v2", "l1")).id).toBe("v2");
    await expect(obterVigencia("inexistente", "l1")).rejects.toThrow("Vigência não encontrada");
  });
});

it("consulta os desvios recentes sem buscar a lista de lotes ou o detalhe de consumo", async () => {
  const dados = await listarFechamentosParaAlertas();
  expect(dados.itens.map(i => i.id)).toEqual(["f1", "f2"]);
  expect(chamadas).toHaveLength(1);
  expect(chamadas[0]).toContain("formato=alertas");
  expect(chamadas[0]).toContain("status=CONFIRMADO");
});

it("não busca o catálogo de lotes quando o fechamento já identifica o sítio", async () => {
  for (const f of fechamentos) Object.assign(f, { propriedade: lote.propriedade });
  expect((await listarFechamentos()).itens[0].propriedade.nome).toBe("Principal");
  expect(chamadas).toHaveLength(1);
});

it("separa as leituras por usuário e permissões no mesmo sítio", async () => {
  const u = { id: 1, nome: "Consulta", email: "qa@example.test", status: "ATIVO", papel: "consulta", areas: ["pecuaria"], abas: [], flags: [], dono: true };
  setSessao("qa", u);
  const ler = vi.fn(async () => 1);
  await compartilhada("resumo", ler);
  await compartilhada("resumo", ler);
  expect(ler).toHaveBeenCalledTimes(1);
  setSessao("qa", { ...u, dono: false });
  await compartilhada("resumo", ler);
  setSessao("qa2", { ...u, id: 2, dono: false });
  await compartilhada("resumo", ler);
  expect(ler).toHaveBeenCalledTimes(3);
});

it("uma falha atrasada não invalida a leitura iniciada depois de uma escrita", async () => {
  let falhar!: (erro: Error) => void;
  const antiga = compartilhada("resumo", () => new Promise((_, reject) => { falhar = reject; }));
  limparLeiturasCompartilhadas();
  const nova = vi.fn(async () => 1);
  await compartilhada("resumo", nova);
  falhar(new Error("timeout"));
  await expect(antiga).rejects.toThrow("timeout");
  await compartilhada("resumo", nova);
  expect(nova).toHaveBeenCalledTimes(1);
});

it("compartilha a página entre lista e calendário apenas durante a leitura e respeita os filtros", async () => {
  const [pagina, calendario, outra] = await Promise.all([
    listarFechamentos(), listarFechamentos(undefined, 1), listarFechamentos(undefined, 1, "ESTORNADO"),
  ]);
  expect(pagina).toBe(calendario);
  expect(outra).not.toBe(pagina);
  expect(chamadas.filter(c => c.includes("/fechamentos?"))).toHaveLength(2);
  await listarFechamentos();
  expect(chamadas.filter(c => c.includes("/fechamentos?"))).toHaveLength(3);
});
