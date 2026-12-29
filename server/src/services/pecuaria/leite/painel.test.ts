import { Prisma } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { consultarPainelLeite, resumirPainelLeite } from "./painel.js";
import { linhasProducaoGeralTx } from "./producao-geral-consulta.js";

const transacao = vi.hoisted(() => vi.fn());
vi.mock("../../../db.js", () => ({ prisma: { $transaction: transacao } }));

it("mantém litros, zero medido e turno pendente sem consultar tanques ou classificações no painel", async () => {
  const data = "2026-10-01";
  const dias = [{
    id: "dia", dataOperacional: new Date(data), configuracao: { fonteProducao: "GERAL" },
    sessoes: ["Manhã", "Tarde", "Noite"].map(nome => ({ id: nome, posicaoId: nome, nome })),
  }];
  const medicoes = [
    { id: "m1", tanqueId: "t1", sessaoId: "Manhã", litros: new Prisma.Decimal("20.125") },
    { id: "m2", tanqueId: "t2", sessaoId: "Manhã", litros: new Prisma.Decimal("0.375") },
    { id: "m3", tanqueId: "t1", sessaoId: "Tarde", litros: new Prisma.Decimal(0) },
  ];
  const tx = {
    propriedade: { findMany: vi.fn().mockResolvedValue([{ id: 1 }]) },
    $queryRaw: vi.fn().mockResolvedValue([]), animal: { findMany: vi.fn().mockResolvedValue([]) },
    diaProducaoLeite: { findMany: vi.fn().mockResolvedValue(dias) },
    tanqueLeite: { findMany: vi.fn().mockResolvedValue([{ id: "t1", nome: "Principal" }]) },
    medicaoGeralLeite: { findMany: vi.fn().mockResolvedValueOnce(medicoes).mockResolvedValueOnce(
      medicoes.map(m => ({ ...m, entradasEstoque: [{ id: m.id, classificacoes: [{ natureza: "COMERCIAL" }] }] })),
    ) },
  };
  transacao.mockImplementationOnce(consultar => consultar(tx));
  const painel = await consultarPainelLeite(1, data, data);
  expect(tx.tanqueLeite.findMany).not.toHaveBeenCalled();
  expect(tx.medicaoGeralLeite.findMany.mock.calls[0][0].select).not.toHaveProperty("entradasEstoque");
  const completas = await linhasProducaoGeralTx(tx as unknown as Prisma.TransactionClient, dias);
  expect(completas.map(m => m.litros)).toEqual([20.125, 0.375, 0, null]);
  expect(painel).toMatchObject({
    litros: "20.500", medicoesPendentes: 1, diasSitioParciais: 1, completa: false, rotinas: [3],
  });
});

it("soma sítios/rotinas diferentes sem transformar ausência em zero ou completa", () => {
  const r = resumirPainelLeite(
    [
      {
        propriedadeId: 1,
        data: new Date("2026-10-01"),
        ordenhas: 3,
        animais: 2,
        medidas: 6,
        resolvidas: 6,
        litros: "54",
      },
      {
        propriedadeId: 2,
        data: new Date("2026-10-01"),
        ordenhas: 2,
        animais: 1,
        medidas: 1,
        resolvidas: 1,
        litros: "9",
      },
    ],
    [1, 2],
    "2026-10-01",
    "2026-10-02",
  );
  expect(r).toMatchObject({
    litros: "63.000",
    diasSitioEsperados: 4,
    diasSitioInformados: 2,
    diasSitioSemFolha: 2,
    diasSitioParciais: 1,
    medicoesPendentes: 1,
    completa: false,
    rotinas: [2, 3],
  });
  expect(
    resumirPainelLeite([], [1], "2026-10-01", "2026-10-01").litros,
  ).toBeNull();
});
it("preserva zero explicitamente medido e separa uma folha sem participantes", () => {
  expect(
    resumirPainelLeite(
      [
        {
          propriedadeId: 1,
          data: new Date("2026-10-01"),
          ordenhas: 3,
          animais: 1,
          medidas: 1,
          resolvidas: 3,
          litros: "0",
        },
      ],
      [1],
      "2026-10-01",
      "2026-10-01",
    ),
  ).toMatchObject({ litros: "0.000", completa: true });
  expect(
    resumirPainelLeite(
      [
        {
          propriedadeId: 1,
          data: new Date("2026-10-01"),
          ordenhas: 3,
          animais: 0,
          medidas: 0,
          resolvidas: 0,
          litros: null,
        },
      ],
      [1],
      "2026-10-01",
      "2026-10-01",
    ),
  ).toMatchObject({
    litros: null,
    completa: false,
    diasSitioSemParticipantes: 1,
  });
});

it("distingue dia comprovadamente sem elegíveis e lacuna de finalidade", () => {
  const vazio = resumirPainelLeite([], [1], "2026-10-01", "2026-10-01", [{ propriedadeId: 1, data: "2026-10-01", estado: "SEM_ANIMAIS_ELEGIVEIS" }]);
  expect(vazio).toMatchObject({ litros: null, diasSitioSemAnimaisElegiveis: 1, diasSitioSemFolha: 0, completa: true });
  const lacuna = resumirPainelLeite([], [1], "2026-10-01", "2026-10-01", [{ propriedadeId: 1, data: "2026-10-01", estado: "FINALIDADE_PENDENTE" }]);
  expect(lacuna).toMatchObject({ litros: null, diasSitioFinalidadePendente: 1, completa: false });
  const folhaVazia = resumirPainelLeite([{propriedadeId:1,data:new Date("2026-10-01"),animais:0,ordenhas:3,medidas:0,resolvidas:0,litros:null}], [1], "2026-10-01", "2026-10-01", [{propriedadeId:1,data:"2026-10-01",estado:"ELEGIVEIS"}]);
  expect(folhaVazia.completa).toBe(false);
});

it("cobertura geral usa tanques esperados, sem exigir medições individuais", () => {
  const linha = { fonte: "GERAL" as const, propriedadeId: 1, data: new Date("2026-10-01"), ordenhas: 3, animais: 0, esperadas: 6, medidas: 6, resolvidas: 6, litros: "2000" };
  expect(resumirPainelLeite([linha], [1], "2026-10-01", "2026-10-01")).toMatchObject({ litros: "2000.000", completa: true, medicoesPendentes: 0 });
  expect(resumirPainelLeite([{ ...linha, medidas: 5, resolvidas: 5 }], [1], "2026-10-01", "2026-10-01")).toMatchObject({ completa: false, medicoesPendentes: 1 });
});

it("não comprova dia geral sem tanques pela ausência de animais elegíveis", () => {
  expect(resumirPainelLeite([{ fonte: "GERAL", propriedadeId: 1, data: new Date("2026-10-01"), ordenhas: 3, animais: 0, esperadas: 0, medidas: 0, resolvidas: 0, litros: null }], [1], "2026-10-01", "2026-10-01", [{ propriedadeId: 1, data: "2026-10-01", estado: "SEM_ANIMAIS_ELEGIVEIS" }])).toMatchObject({ litros: null, completa: false });
});
