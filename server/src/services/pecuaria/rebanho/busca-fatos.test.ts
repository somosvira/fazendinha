import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  calcularContextoAnimalNaData,
  type HistoricoContextoAnimal,
} from "../reproducao/contexto-animal.calc.js";
import { carregarFatos, projetarContextoBusca } from "./busca-fatos.js";

const mocks = vi.hoisted(() => ({
  exameAnimal: vi.fn(), lactacaoAnimal: vi.fn(), participacaoProtocolo: vi.fn(),
  localizacaoAnimal: vi.fn(), baixaAnimal: vi.fn(), vigenciaDietaLote: vi.fn(), pesagem: vi.fn(),
  afericaoReferenciaLeite: vi.fn(), medicaoLeite: vi.fn(),
}));
vi.mock("../../../db.js", () => ({ prisma: {
  exameAnimal: { findMany: mocks.exameAnimal },
  lactacaoAnimal: { findMany: mocks.lactacaoAnimal },
  participacaoProtocolo: { findMany: mocks.participacaoProtocolo },
  localizacaoAnimal: { findMany: mocks.localizacaoAnimal },
  baixaAnimal: { findMany: mocks.baixaAnimal },
  vigenciaDietaLote: { findMany: mocks.vigenciaDietaLote },
  pesagem: { findMany: mocks.pesagem },
  afericaoReferenciaLeite: { findMany: mocks.afericaoReferenciaLeite },
  medicaoLeite: { findMany: mocks.medicaoLeite },
} }));

const dia = (data: string) => new Date(data + "T00:00:00Z");
const historico: HistoricoContextoAnimal = {
  animal: { id: "a", dataEntrada: dia("2026-01-01"), partosAntesDaEntrada: 0 },
  partos: [],
  tentativas: [],
  lactacoes: [],
  gestacoes: [],
  localizacoes: [],
  avaliacoes: [],
  iniciais: [],
};

describe("indicadores clínicos da busca", () => {
  it("mantém ausência de evidência, inclusive DEL e pós-parto independentes", () => {
    const contexto = calcularContextoAnimalNaData(historico, dia("2026-12-21"));
    expect(projetarContextoBusca(contexto)).toMatchObject({
      del: null,
      dpp: null,
      prod: "Não informada",
      rep: "Desconhecida",
      gest: null,
    });
  });

  it("preserva DEL no dia zero sem inventar um parto", () => {
    const data = dia("2026-12-21");
    const contexto = calcularContextoAnimalNaData(
      {
        ...historico,
        lactacoes: [
          {
            id: "l",
            animalId: "a",
            propriedadeId: 1,
            partoId: null,
            inicio: data,
            encerradaEm: null,
            origem: "MANUAL",
          },
        ],
      },
      data,
    );
    expect(projetarContextoBusca(contexto)).toMatchObject({
      del: 0,
      dpp: null,
      prod: "Lactante",
      start: "2026-12-21",
    });
  });
});


describe("leitura dos fatos dos filtros", () => {
  const referencia = dia("2026-12-21");
  beforeEach(() => { vi.resetAllMocks(); });

  it("reconhece a última reconfirmação e não toma uma sexagem sem conclusão por DG", async () => {
    mocks.exameAnimal.mockResolvedValue([
      { animalId: "a", data: dia("2026-12-03"), finalidadePrincipal: "SEXAGEM", resultados: [] },
      { animalId: "a", data: dia("2026-12-02"), finalidadePrincipal: "RECONFIRMACAO", resultados: [{ valor: "POSITIVO" }] },
      { animalId: "a", data: dia("2026-11-01"), finalidadePrincipal: "DIAGNOSTICO", resultados: [{ valor: "POSITIVO" }] },
      { animalId: "b", data: dia("2026-12-05"), finalidadePrincipal: "DIAGNOSTICO", resultados: [{ valor: "NEGATIVO" }] },
    ]);
    const fatos = await carregarFatos(["a", "b"], new Set(["dg", "dgDate"]), referencia, 2);
    expect(fatos.get("a")).toEqual({ dg: "Reconfirmação", dgDate: "2026-12-02" });
    expect(fatos.get("b")).toEqual({ dg: "Negativo", dgDate: "2026-12-05" });
    expect(mocks.exameAnimal).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      animalId: { in: ["a", "b"] }, propriedadeId: 2, status: "VALIDO", realizacao: "REALIZADO",
      data: { lte: referencia },
    }) }));
  });

  it("consulta a secagem operacional pelo sítio do encerramento e exclui a virada por novo parto", async () => {
    mocks.lactacaoAnimal.mockResolvedValue([{ animalId: "a", encerradaEm: dia("2026-12-01") }]);
    const fatos = await carregarFatos(["a"], new Set(["dryDate"]), referencia, 2);
    expect(fatos.get("a")).toEqual({ dryDate: "2026-12-01" });
    expect(mocks.lactacaoAnimal).toHaveBeenCalledWith(expect.objectContaining({ where: {
      animalId: { in: ["a"] }, encerradaEm: { lte: referencia }, encerramentoPorPartoId: null,
      AND: [
        { OR: [{ encerramentoPropriedadeId: { not: null } }, { motivoEncerramento: { contains: "secagem", mode: "insensitive" } }] },
        { OR: [{ encerramentoPropriedadeId: 2 }, { encerramentoPropriedadeId: null, propriedadeId: 2 }] },
      ],
    } }));
  });

  it("usa o lote fechado pela baixa para consultar a dieta na data da saída", async () => {
    mocks.localizacaoAnimal.mockResolvedValue([{ animalId: "b", loteId: "novo" }]);
    mocks.baixaAnimal.mockResolvedValue([{ animalId: "a", localizacaoFechada: { loteId: "anterior" } }]);
    mocks.vigenciaDietaLote.mockResolvedValue([{ loteId: "anterior", dieta: { nome: "Dieta 1" } }, { loteId: "novo", dieta: { nome: "Dieta 2" } }]);
    const fatos = await carregarFatos(["a", "b"], new Set(["diet"]), referencia, 2);
    expect(fatos.get("a")).toEqual({ diet: "Dieta 1" });
    expect(fatos.get("b")).toEqual({ diet: "Dieta 2" });
    expect(mocks.baixaAnimal).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ data: referencia, localizacaoFechada: { propriedadeId: 2 } }) }));
  });

  it("não transforma um valor laboratorial vazio em zero e normaliza unidades de CCS", async () => {
    mocks.exameAnimal.mockResolvedValue([
      { animalId: "a", tipoExameId: "qualidade", tipoExame: { contexto: "SANITARIO", nome: "Qualidade" }, amostraQualidadeLeite: { status: "VALIDO", sujeito: "ANIMAL" },
        resultados: [{ campo: "CCS", valor: "230000", unidade: "células/mL" }, { campo: "GORDURA", valor: "", unidade: "%" }, { campo: "PROTEINA", valor: 0, unidade: "%" }] },
      { animalId: "b", tipoExameId: "qualidade", tipoExame: { contexto: "SANITARIO", nome: "Qualidade" }, amostraQualidadeLeite: { status: "VALIDO", sujeito: "ANIMAL" },
        resultados: [{ campo: "CCS", valor: 230, unidade: "mil células/mL" }] },
    ]);
    const fatos = await carregarFatos(["a", "b"], new Set(["scc", "fat", "protein"]), referencia, 2);
    expect(fatos.get("a")).toEqual({ scc: 230, protein: 0 });
    expect(fatos.get("b")).toEqual({ scc: 230 });
  });

  it("média de 30 dias usa volumes operacionais medidos sem duplicar a aferição avulsa da ficha", async () => {
    const lactacao = { id: "l", animalId: "a", inicio: dia("2026-10-01"), encerradaEm: null };
    const ordenha = (data: string, litros: number, ordem: number, colostro = false) => ({
      litros, lactacao, criadoEm: dia(data), id: `o-${data}-${ordem}`, sessao: { ordem, horario: "10:00" },
      participante: { animalId: "a", dia: { dataOperacional: dia(data) }, finalidadeId: "f", finalidadeSnapshot: {
        regra: "FINALIDADE_LEITE_V1", finalidadeId: "f", aptidao: "LEITE", dataOperacional: data, desde: "2026-10-01", ate: null,
      } },
      origensEstoque: colostro ? [{ entrada: { classificacoes: [{ natureza: "COLOSTRO" }] } }] : [],
    });
    mocks.afericaoReferenciaLeite.mockResolvedValue([
      { id: "f-a", animalId: "a", dataOperacional: referencia, litros: 20, criadaEm: referencia, lactacao },
      { id: "f-b", animalId: "b", dataOperacional: referencia, litros: 8, criadaEm: referencia, lactacao: { ...lactacao, animalId: "b" } },
    ]);
    mocks.medicaoLeite.mockResolvedValue([
      ordenha("2026-12-21", 4, 1), ordenha("2026-12-21", 6, 2), ordenha("2026-12-20", 0, 1),
      ordenha("2026-12-19", 30, 1, true), ordenha("2026-10-01", 100, 1),
    ]);
    const fatos = await carregarFatos(["a", "b"], new Set(["liters", "measure", "avg"]), referencia, 2);
    expect(fatos.get("a")).toEqual({ liters: 20, measure: "2026-12-21", avg: 5 });
    expect(fatos.get("b")).toEqual({ liters: 8, measure: "2026-12-21", avg: null });
  });


  it("limita a leitura da planilha à janela de 30 dias quando somente a média é solicitada", async () => {
    mocks.medicaoLeite.mockResolvedValue([]);
    const fatos = await carregarFatos(["a"], new Set(["avg"]), referencia, 2);
    expect(mocks.afericaoReferenciaLeite).not.toHaveBeenCalled();
    expect(mocks.medicaoLeite).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ participante: expect.objectContaining({
      dia: { propriedadeId: 2, dataOperacional: { gte: dia("2026-11-22"), lte: referencia } },
    }) }) }));
    expect(fatos.get("a")).toEqual({});
  });

});
