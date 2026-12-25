import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({listar:vi.fn(),contar:vi.fn()}));
vi.mock("../../../db.js",()=>({prisma:{$transaction:(fn:(tx:unknown)=>unknown)=>fn({fechamentoConsumo:{findMany:mocks.listar,count:mocks.contar}})}}));
import { consultaFechamentosSchema } from "./schemas.js";
import { listarFechamentos, listarFechamentosParaAlertas } from "./consumo.js";
describe("consulta dos períodos de nutrição",()=>{
 it("rejeita datas inexistentes e intervalos invertidos",()=>{
  expect(consultaFechamentosSchema.safeParse({de:"2026-02-30"}).success).toBe(false);expect(consultaFechamentosSchema.safeParse({de:"2026-10-21",ate:"2026-10-01"}).success).toBe(false);expect(consultaFechamentosSchema.safeParse({de:"2024-02-29"}).success).toBe(true);
 });
 it("filtra a sobreposição inteira no banco preservando sítio, situação e paginação",async()=>{
  mocks.listar.mockResolvedValue([]);mocks.contar.mockResolvedValue(51);const p=await listarFechamentos("l",7,{pagina:2,limite:25},false,undefined,"CONFIRMADO",{de:"2026-10-01",ate:"2026-10-31"});
  expect(mocks.listar).toHaveBeenCalledWith(expect.objectContaining({where:{loteId:"l",propriedadeId:7,status:"CONFIRMADO",fim:{gte:new Date("2026-10-01T00:00:00Z")},inicio:{lte:new Date("2026-10-31T00:00:00Z")}},skip:25,take:25}));expect(mocks.contar.mock.calls[0][0].where).toEqual(mocks.listar.mock.calls[0][0].where);expect(p.total).toBe(51);expect(p.itens).toEqual([]);
 });
});

const leite = vi.hoisted(() => vi.fn());
vi.mock("../leite/nutricao.js", async importar => ({ ...await importar<typeof import("../leite/nutricao.js")>(), consultarFornecimentosNutricionaisTx: leite }));

describe("fechamentos resumidos para os alertas", () => {
  const item = {
    id: "item", produto: { nome: "Ração" }, unidade: "KG", situacaoCusto: "DESCONHECIDO",
    quantidadePrevista: new Prisma.Decimal("1"), quantidadeConfirmada: new Prisma.Decimal("2"),
    movimentoEstoque: { valorTotal: new Prisma.Decimal("20") },
  };
  const fechamento = { id: "f", lote: { nome: "Lote" }, inicio: new Date(), fim: new Date(), status: "CONFIRMADO" };
  it("preserva filtros e ordem sem contar ou consultar rateios e movimentos detalhados", async () => {
    vi.clearAllMocks();
    mocks.listar.mockResolvedValue([{ ...fechamento, itens: [item] }]);
    const { itens } = await listarFechamentosParaAlertas(7, false, consultaFechamentosSchema.parse({formato:"alertas", pagina:2, status:"CONFIRMADO"}));
    const consulta = mocks.listar.mock.calls[0][0];
    expect(consulta).toMatchObject({ where:{propriedadeId:7, status:"CONFIRMADO"}, orderBy:[{inicio:"desc"},{id:"asc"}], skip:25, take:25 });
    expect(consulta.select.participacoes).toBeUndefined();
    expect(consulta.select.itens.select.movimentoEstoque).toBeFalsy();
    expect(mocks.contar).not.toHaveBeenCalled();
    expect(leite).not.toHaveBeenCalled();
    expect(itens).toEqual([{ ...fechamento, verValores:false, custoConhecido:null, itens:[{produto:item.produto, unidade:item.unidade, quantidadePrevista:item.quantidadePrevista, quantidadeConfirmada:item.quantidadeConfirmada}] }]);
  });
  it("mantém o critério de custo conhecido inclusive para custo parcial, leite próprio e zero", async () => {
    leite.mockResolvedValue(new Map([["leite", { custoProducao: "17.50" }]]));
    const conhecido = {...item, situacaoCusto:"CONHECIDO"};
    mocks.listar.mockResolvedValue([
      {...fechamento,itens:[item]}, {...fechamento,itens:[item, conhecido]}, {...fechamento,itens:[{...item,id:"leite"}]},
      {...fechamento,itens:[{...item,quantidadeConfirmada:new Prisma.Decimal(0)}]},
    ]);
    const { itens } = await listarFechamentosParaAlertas(null,true,consultaFechamentosSchema.parse({formato:"alertas"}));
    expect(itens.map(f=>f.custoConhecido)).toEqual([null, "20.00", "17.50", "0.00"]);
    expect(itens.every(f=>f.verValores)).toBe(true);
  });
});
