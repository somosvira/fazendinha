import { beforeEach, expect, it, vi } from "vitest";
import { listarPessoas } from "./cadastro.js";
import { consultaPessoas } from "./schemas.js";
import { dinheiro } from "../financeiro/regras.js";

const funcionario = vi.hoisted(() => ({ count: vi.fn(), findMany: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: {
  $transaction: (ler: (tx: { funcionario: typeof funcionario }) => unknown) => ler({ funcionario }),
} }));

const recorrencia = { habilitada: true, valorLiquido: dinheiro(1250), vigencia: new Date("2024-10-01") };
const remuneracao = { id: "r", inicio: new Date("2024-09-01"), fim: null, unidade: "MES", valor: dinheiro(1400) };
const vinculo = {
  id: "v", propriedadeId: 7, propriedade: { nome: "Sítio" }, funcao: "Ordenha",
  admissao: new Date("2024-09-01"), saida: null, remuneracoes: [remuneracao],
  recorrenciasFolha: [{ ...recorrencia, vigencia: new Date("2099-01-01"), valorLiquido: dinheiro(1770) }, recorrencia],
};

beforeEach(() => {
  vi.clearAllMocks();
  funcionario.count.mockResolvedValue(1);
  funcionario.findMany.mockResolvedValue([{ id: "f", nome: "Ana", parceiroId: null, vinculos: [vinculo] }]);
});

it("na lista de Pessoas limita a recorrência ao dia do filtro e dispensa o histórico de salários", async () => {
  const pessoas = await listarPessoas(consultaPessoas.parse({ historico: "nenhum" }), 7, true);
  const [consulta] = funcionario.findMany.mock.calls[0];
  const vinculos = consulta.select.vinculos;
  expect(vinculos.where).toEqual({ propriedadeId: 7 });
  expect(vinculos.select.remuneracoes).toBe(false);
  expect(vinculos.select.recorrenciasFolha).toMatchObject({
    take: 1, where: { vigencia: consulta.where.vinculos.some.admissao }, orderBy: { vigencia: "desc" },
  });
  const atualizado = pessoas.itens[0].vinculos[0];
  expect(atualizado.remuneracoes).toBeNull();
  expect(atualizado).not.toHaveProperty("recorrenciaFolha");
  expect(atualizado.recorrenciaFolhaAtual?.valorLiquido).toBe("1250.00");
});

it("sem o filtro novo conserva o salário, a última adesão e a vigente", async () => {
  const pessoas = await listarPessoas(consultaPessoas.parse({}), 7, true);
  expect(pessoas.itens[0].vinculos[0]).toMatchObject({
    remuneracoes: [{ valor: "1400.00" }],
    recorrenciaFolha: { valorLiquido: "1770.00" }, recorrenciaFolhaAtual: { valorLiquido: "1250.00" },
  });
});

it("a lista sem valores não carrega remuneração nem recorrência", async () => {
  const pessoas = await listarPessoas(consultaPessoas.parse({ historico: "nenhum" }), 7, false);
  expect(funcionario.findMany.mock.calls[0][0].select.vinculos.select).toMatchObject({ remuneracoes: false, recorrenciasFolha: false });
  expect(pessoas.itens[0].vinculos[0]).not.toHaveProperty("recorrenciaFolhaAtual");
  expect(pessoas.itens[0].vinculos[0].remuneracoes).toBeNull();
});
