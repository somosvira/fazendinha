import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../../services/auth/sessao.js";
import { reproducaoRouter } from "./reproducao.js";

const tx = vi.hoisted(() => ({
  animal: { findUnique: vi.fn(), findMany: vi.fn() },
  baixaAnimal: { findFirst: vi.fn() },
  localizacaoAnimal: { findMany: vi.fn() },
}));
vi.mock("../../services/pecuaria/transacao.js", async (importar) => ({
  ...await importar<typeof import("../../services/pecuaria/transacao.js")>(),
  transacaoPecuaria: (executar: (db: typeof tx) => unknown) => executar(tx),
}));

const usuario: UsuarioContexto = {
  id: 7, nome: "Pessoa", email: "teste@example.test", papel: "consulta",
  areas: ["pecuaria"], abas: [], flags: ["lancar"], status: "ATIVO", dono: false,
};
const animalId = "4a6002e9-438b-469c-a103-821d3531c371";
const entrada = { animalId, data: "2024-10-10", propriedadeId: "2" };
const caminho = (query: Record<string, string> = entrada) =>
  `/tentativas/reprodutores-internos?${new URLSearchParams(query)}`;

function app(contexto?: UsuarioContexto) {
  return new Hono<{ Variables: { usuario: UsuarioContexto } }>()
    .use("*", async (c, next) => {
      if (contexto) c.set("usuario", contexto);
      await next();
    })
    .route("/", reproducaoRouter);
}

beforeEach(() => {
  vi.resetAllMocks();
  tx.animal.findUnique.mockResolvedValue({
    id: animalId, sexo: "F", dataNascimento: new Date("2020-01-01"), dataEntrada: new Date("2021-01-01"),
  });
  tx.baixaAnimal.findFirst.mockResolvedValue(null);
  tx.localizacaoAnimal.findMany.mockResolvedValue([{ propriedadeId: 2 }]);
  tx.animal.findMany.mockResolvedValue([]);
});

describe("API de touros internos na data da tentativa", () => {
  it("usa o intervalo histórico, inclui a localização fechada pela baixa do dia e entrega todos os IDs do sítio", async () => {
    const candidatos = Array.from({ length: 205 }, (_, i) => ({
      id: String(i), brinco: String(i), localizacoes: [{ id: "local" }],
    }));
    tx.animal.findMany.mockResolvedValue([
      ...candidatos,
      { id: "ambiguo", brinco: "Ambíguo", localizacoes: [{ id: "local-1" }, { id: "local-2" }] },
    ]);
    const resposta = await app(usuario).request(caminho(), { headers: { "X-Propriedade-Id": "7" } });
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect(await resposta.json()).toEqual(candidatos.map(({ id, brinco }) => ({ id, brinco })));

    const data = new Date(entrada.data);
    const intervalo = {
      desde: { lte: data },
      OR: [{ ate: null }, { ate: { gt: data } }, { baixasQueFecharam: { some: { data, estornadaEm: null } } }],
    };
    expect(tx.localizacaoAnimal.findMany).toHaveBeenCalledWith({ where: {
      animalId, desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }],
    }, take: 2 });
    expect(tx.animal.findMany).toHaveBeenCalledWith({
      where: {
        sexo: "M",
        dataNascimento: { lte: data },
        dataEntrada: { lte: data },
        baixas: { none: { estornadaEm: null, data: { lt: data } } },
        localizacoes: { some: { propriedadeId: 2, ...intervalo } },
      },
      orderBy: [{ brinco: "asc" }, { id: "asc" }],
      select: { id: true, brinco: true, localizacoes: { where: intervalo, take: 2, select: { id: true } } },
    });
  });

  it("recusa divergência entre o sítio pedido e a localização da matriz no dia", async () => {
    const resposta = await app(usuario).request(caminho({ ...entrada, propriedadeId: "7" }));
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ code: "VALIDACAO", campo: "propriedadeId" });
    expect(tx.animal.findMany).not.toHaveBeenCalled();
  });

  it("valida sessão, área, permissão e os parâmetros antes de ler o histórico", async () => {
    expect((await app().request(caminho())).status).toBe(401);
    expect((await app({ ...usuario, areas: ["financeiro"] }).request(caminho())).status).toBe(403);
    expect((await app({ ...usuario, flags: [] }).request(caminho())).status).toBe(403);
    expect((await app(usuario).request(caminho({ ...entrada, data: "2024-02-30" }))).status).toBe(422);
    expect((await app(usuario).request(caminho({ ...entrada, propriedadeId: "" }))).status).toBe(422);
    expect(tx.animal.findUnique).not.toHaveBeenCalled();
  });
});
