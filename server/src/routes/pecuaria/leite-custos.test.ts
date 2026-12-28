import { Hono } from "hono";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ consultar: vi.fn(), consolidado: vi.fn(), resolver: vi.fn() }));
vi.mock("../../services/pecuaria/leite/custos.js", () => ({
  consultarCustosLeite: m.consultar,
  consultarCustosLeiteConsolidado: m.consolidado,
}));
vi.mock("../../services/propriedade.js", async (original) => ({
  ...(await original<typeof import("../../services/propriedade.js")>()),
  resolverEscopoLeitura: m.resolver,
}));
import { leiteCustosRouter } from "./leite-custos.js";
function app(flags: string[], areas = ["pecuaria"]) {
  return new Hono()
    .use("*", async (c, next) => {
      c.set(
        "usuario" as never,
        { id: 7, dono: false, flags, areas, abas: [] } as never,
      );
      await next();
    })
    .route("/", leiteCustosRouter);
}
beforeEach(() => {
  vi.clearAllMocks();
  m.resolver.mockResolvedValue(2);
  m.consultar.mockResolvedValue({
    consolidado: { situacao: "OCULTO", custoPorLitro: null },
  });
});
const periodo = "inicio=2026-10-01&fim=2026-10-19";
it("autoriza exportação no servidor e mantém máscara financeira independente", async () => {
  expect((await app([]).request(`/exportacao?${periodo}`)).status).toBe(403);
  expect(m.consultar).not.toHaveBeenCalled();
  const r = await app(["exportar"]).request(`/exportacao?${periodo}`);
  expect(r.status).toBe(200);
  expect(m.consultar).toHaveBeenLastCalledWith(
    2,
    { inicio: "2026-10-01", fim: "2026-10-19" },
    false,
  );
  expect(await r.json()).toEqual({
    consolidado: { situacao: "OCULTO", custoPorLitro: null },
  });
  await app(["exportar", "verValores"], ["pecuaria", "financeiro"]).request(
    `/exportacao?${periodo}`,
  );
  expect(m.consultar).toHaveBeenLastCalledWith(2, expect.anything(), true);
});
it("consulta comum continua independente da permissão de exportar e soma os sítios em Consolidado", async () => {
  expect((await app([]).request(`/?${periodo}`)).status).toBe(200);
  m.resolver.mockResolvedValue(null);
  m.consolidado.mockResolvedValue({ escopoConsolidado: true });
  expect((await app([]).request(`/?${periodo}`)).status).toBe(200);
  expect(m.consolidado).toHaveBeenCalledTimes(1);
  expect(
    (await app(["exportar"], ["financeiro"]).request(`/exportacao?${periodo}`))
      .status,
  ).toBe(403);
});

it("a aba Produção recebe apenas os valores já apurados, sem fatos, animais ou componentes", async () => {
  const custos = { totalConhecido: "75.25", componentes: [{ valor: "75.25", animalId: "a" }] };
  const completa = { consolidado: { situacao: "APURADO", motivos: [], custoPorLitro: "1.42", custos },
    animais: [{ animalId: "a" }], porClassificacao: [{ finalidade: "NUTRICAO", custos }] };
  const porSitio = [{ propriedadeId: 2, nome: "Sede", totalConhecido: "75.25", custoPorLitro: "1.42" }];
  const resumo = { consolidado: { situacao: "APURADO", motivos: [], custoPorLitro: "1.42", custos: { totalConhecido: "75.25" } },
    porClassificacao: [{ finalidade: "NUTRICAO", custos: { totalConhecido: "75.25" } }] };
  m.consultar.mockResolvedValue(completa);
  const leitor = app(["verValores", "exportar"], ["pecuaria", "financeiro"]);
  expect(await (await leitor.request(`/?${periodo}&formato=resumo`)).json()).toEqual(resumo);
  expect(await (await leitor.request(`/?${periodo}`)).json()).toEqual(completa);
  expect(await (await leitor.request(`/exportacao?${periodo}&formato=resumo`)).json()).toEqual(completa);
  m.resolver.mockResolvedValue(null);
  m.consolidado.mockResolvedValue({ ...completa, porSitio, escopoConsolidado: true });
  expect(await (await leitor.request(`/?${periodo}&formato=resumo`)).json()).toEqual({ ...resumo, porSitio, escopoConsolidado: true });
});

it("dispensa a apuração financeira no resumo sem permissão, mantendo validação e escopo", async () => {
  const leitor = app([]);
  expect((await leitor.request(`/?${periodo}&formato=invalido`)).status).toBe(422);
  expect(await (await leitor.request(`/?${periodo}&formato=resumo`)).json()).toEqual({ consolidado: { situacao: "OCULTO" } });
  expect(m.resolver).toHaveBeenCalledTimes(1);
  expect(m.consultar).not.toHaveBeenCalled();
});
