import { beforeEach, expect, it, vi } from "vitest";
import { mascararCustos } from "./registros.js";
import { listarTentativasPainel } from "./tentativas-ficha.js";

const banco = vi.hoisted(() => ({
  tentativaReprodutiva: { findMany: vi.fn() },
  auditoriaPecuaria: { findMany: vi.fn() },
}));
vi.mock("../../../db.js", () => ({ prisma: banco }));

const tentativa = {
  id: "t1", animalId: "vaca", propriedadeId: 7, tipo: "IA", status: "VALIDO", origem: "MANUAL", ordem: 2,
  data: new Date("2026-11-05"), geneticaSnapshot: {}, quantidade: "1.25", valorProdutoAtribuido: "100.00",
  tarefaId: null, tarefa: null, vinculosProtocolo: [], participacoesExplicitas: [],
  MaterialGenetico: null, PartidaProduto: null, MovimentoEstoque: null,
};
const participacao = { id: "individual", animalId: "vaca", propriedadeId: 7,
  protocolo: { id: "modelo", nome: "IATF", tipo: "REPRODUTIVO" }, rodada: null };
const tarefa = { id: "etapa", execucao: participacao };
const vinculo = { origem: "EXECUCAO", estado: "ATUAL", tarefa };
const externa = { participacao, participacaoId: participacao.id, propriedadeId: 7,
  snapshot: { animalId: "vaca", propriedadeId: 7, tipo: "IA", data: "2026-11-05" } };

beforeEach(() => {
  vi.clearAllMocks();
  banco.auditoriaPecuaria.findMany.mockResolvedValue([]);
});

it("projeta tentativa avulsa e material registrado sem expor valores ou relações brutas", async () => {
  banco.tentativaReprodutiva.findMany.mockResolvedValue([{ ...tentativa,
    geneticaSnapshot: { material: { nome: "Sêmen registrado", nomeProduto: "Produto na data", unidadeProduto: "dose", partida: { codigo: "Lote-anterior" } } },
    MaterialGenetico: { nome: "Cadastro renomeado" },
    PartidaProduto: { id: "lote", codigo: "Lote-atual", produto: { nome: "Produto atual", unidade: "un" } },
  }]);
  banco.auditoriaPecuaria.findMany.mockResolvedValue([{ entidadeId: "t1", propriedadeId: 7 }]);
  const resposta = mascararCustos({ tentativas: await listarTentativasPainel(7, "vaca") }, false);
  expect(resposta.tentativas[0]).toMatchObject({ origemManejo: "AVULSA", numeroTentativa: 2, vinculoProtocolo: null,
    quantidade: "1.25", valorProdutoAtribuido: null, materialUtilizado: { nome: "Sêmen registrado", nomeProduto: "Produto na data",
      unidade: "dose", partida: { id: "lote", codigo: "Lote-anterior" } } });
  expect(resposta.tentativas[0]).not.toHaveProperty("PartidaProduto");
  expect(banco.tentativaReprodutiva.findMany).toHaveBeenCalledTimes(1);
  expect(banco.tentativaReprodutiva.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { animalId: "vaca", propriedadeId: 7 } }));
  expect(banco.auditoriaPecuaria.findMany).toHaveBeenCalledTimes(1);
  expect(banco.auditoriaPecuaria.findMany).toHaveBeenCalledWith({
    where: { entidade: "TentativaReprodutiva", acao: "REGISTRO", animalId: "vaca", propriedadeId: 7 },
    select: { entidadeId: true, propriedadeId: true },
  });
});

it("distingue execução, vínculo posterior à tentativa e origem incerta", async () => {
  banco.tentativaReprodutiva.findMany.mockResolvedValue([
    { ...tentativa, vinculosProtocolo: [vinculo] },
    { ...tentativa, id: "vinculada", participacoesExplicitas: [externa] },
    { ...tentativa, id: "alterada", tipo: "COBERTURA", participacoesExplicitas: [externa] },
    { ...tentativa, id: "anulada", status: "ANULADO", participacoesExplicitas: [externa] },
    { ...tentativa, id: "legada", origem: "IDEAGRI", origemMaterial: "HISTORICO" },
    { ...tentativa, id: "fora", vinculosProtocolo: [{ ...vinculo,
      tarefa: { ...tarefa, execucao: { ...participacao, animalId: "outro" } } }],
      MovimentoEstoque: { propriedadeId: 9, produto: { nome: "Outro sítio", unidade: "un" } },
    },
  ]);
  const [execucao, vinculada, ...incertas] = await listarTentativasPainel(7, "vaca");
  expect(execucao).toMatchObject({ origemManejo: "PROTOCOLO", vinculoProtocolo: { tarefaId: "etapa", participacaoId: "individual" } });
  expect(vinculada).toMatchObject({ origemManejo: "AVULSA", vinculoProtocolo: { tarefaId: null, participacaoId: "individual" } });
  for (const fato of incertas) expect(fato).toMatchObject({ origemManejo: "DESCONHECIDA", numeroTentativa: null, vinculoProtocolo: null, materialUtilizado: null });
});

it("mantém a consulta coletiva sem carregar proveniência por animal", async () => {
  banco.tentativaReprodutiva.findMany.mockResolvedValue([]);
  await listarTentativasPainel(7);
  expect(banco.tentativaReprodutiva.findMany).toHaveBeenCalledWith({
    where: { propriedadeId: 7 }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
  });
  expect(banco.auditoriaPecuaria.findMany).not.toHaveBeenCalled();
});
