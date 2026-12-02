import { describe, expect, it, vi } from "vitest";
import { aplicarHerancaPartoTx, desfazerHerancaPartoTx, origemHerancaTx } from "./heranca.js";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const cota = (propria: boolean, parceiroId: string | null, pct: string, nome?: string) => ({ propria, parceiroId, percentual: { toString: () => pct }, parceiro: nome ? { nome } : null });
const condominio = (id: string, composicoes: unknown[]) => ({ id, encerradoEm: null, composicoes });
const comp = (id: string, desde: string, ate: string | null, cotas: unknown[]) => ({ id, vigenteDesde: d(desde), vigenteAte: ate ? d(ate) : null, cotas });

function txOrigem(o: { ativo?: unknown; doadora?: unknown; mae?: unknown; material?: unknown }) {
  return {
    ativoGenetico: { findUnique: vi.fn(async () => o.ativo ?? null) },
    materialGenetico: { findUnique: vi.fn(async () => o.material ?? null) },
    condominioAnimal: {
      findFirst: vi.fn(async ({ where }: { where: { animalId: string } }) => (where.animalId === "doadora-1" ? o.doadora ?? null : where.animalId === "mae-1" ? o.mae ?? null : null)),
    },
  };
}

describe("origemHerancaTx", () => {
  it("mãe em condomínio: herda a composição vigente na data do parto, não a de hoje", async () => {
    const mae = condominio("cond-mae", [
      comp("c-nova", "2027-01-10", null, [cota(true, null, "50"), cota(false, "joao", "50", "João")]),
      comp("c-antiga", "2026-03-01", "2027-01-10", [cota(true, null, "33.33"), cota(false, "joao", "33.33", "João"), cota(false, "serra", "33.34", "Serra")]),
    ]);
    const o = await origemHerancaTx(txOrigem({ mae }) as never, { animalId: "mae-1", data: "2026-11-28", gestacaoId: null, tentativa: null });
    expect(o).toMatchObject({ tipo: "MAE", composicaoId: "c-antiga", descricao: "Condomínio da mãe" });
    expect(o!.cotas.map((c) => c.percentual)).toEqual(["33.33", "33.33", "33.34"]);
  });

  it("prenhez comprada: herda do ativo, mesmo com a receptora 100% nossa", async () => {
    const ativo = { id: "at-1", descricao: "Prenhez Aurora × Kayak", condominios: [condominio("cond-at", [comp("c-at", "2026-09-05", null, [cota(true, null, "25"), cota(false, "serra", "75", "Serra")])])] };
    const o = await origemHerancaTx(txOrigem({ ativo, mae: condominio("cond-mae", []) }) as never, { animalId: "mae-1", data: "2027-06-12", gestacaoId: "g-1", tentativa: null });
    expect(o).toMatchObject({ tipo: "PRENHEZ", composicaoId: "c-at", ativoId: "at-1", descricao: "Prenhez Aurora × Kayak" });
  });

  it("TE com embrião da doadora em condomínio: herda da doadora, não da receptora", async () => {
    const doadora = condominio("cond-d", [comp("c-d", "2026-01-01", null, [cota(true, null, "50"), cota(false, "joao", "50", "João")])]);
    const o = await origemHerancaTx(txOrigem({ doadora, material: { doadoraId: "doadora-1" } }) as never, { animalId: "mae-1", data: "2026-11-28", gestacaoId: "g-2", tentativa: { tipo: "TE", materialId: "mat-1" } });
    expect(o).toMatchObject({ tipo: "DOADORA", composicaoId: "c-d" });
  });

  it("TE com embrião de lote comprado: herda do lote, antes da doadora e da receptora", async () => {
    const doadora = condominio("cond-d", [comp("c-d", "2026-01-01", null, [cota(true, null, "50"), cota(false, "joao", "50", "João")])]);
    const lote = { id: "at-lote", descricao: "Embriões Imperatriz × Landau", condominios: [condominio("cond-lote", [comp("c-lote", "2026-03-26", null, [cota(true, null, "40"), cota(false, "serra", "60", "Serra")])])] };
    const o = await origemHerancaTx(txOrigem({ doadora, mae: condominio("cond-mae", []), material: { doadoraId: "doadora-1", ativoGenetico: lote } }) as never, { animalId: "mae-1", data: "2027-09-10", gestacaoId: "g-3", tentativa: { tipo: "TE", materialId: "mat-1" } });
    expect(o).toMatchObject({ tipo: "LOTE", ativoId: "at-lote", composicaoId: "c-lote", descricao: "Embriões Imperatriz × Landau" });
    expect(o!.cotas.map((c) => c.percentual)).toEqual(["40", "60"]);
  });

  it("lote já encerrado no parto: a cria herda a última composição do lote", async () => {
    const lote = { id: "at-lote", descricao: "Embriões Imperatriz × Landau", condominios: [{ id: "cond-lote", encerradoEm: d("2027-02-01"), composicoes: [
      comp("c-velha", "2026-03-26", "2026-08-01", [cota(true, null, "40"), cota(false, "serra", "60", "Serra")]),
      comp("c-ultima", "2026-08-01", "2027-02-01", [cota(true, null, "70"), cota(false, "serra", "30", "Serra")]),
    ] }] };
    const o = await origemHerancaTx(txOrigem({ material: { doadoraId: null, ativoGenetico: lote } }) as never, { animalId: "mae-1", data: "2027-09-10", gestacaoId: "g-3", tentativa: { tipo: "TE", materialId: "mat-1" } });
    expect(o).toMatchObject({ tipo: "LOTE", composicaoId: "c-ultima" });
  });

  it("TE com embrião de lote comprado só por nós: nada a herdar, nem da doadora em condomínio", async () => {
    const doadora = condominio("cond-d", [comp("c-d", "2026-01-01", null, [cota(true, null, "50"), cota(false, "joao", "50", "João")])]);
    const lote = { id: "at-lote", descricao: "Embriões Imperatriz × Landau", condominios: [] };
    expect(await origemHerancaTx(txOrigem({ doadora, material: { doadoraId: "doadora-1", ativoGenetico: lote } }) as never, { animalId: "mae-1", data: "2027-09-10", gestacaoId: "g-3", tentativa: { tipo: "TE", materialId: "mat-1" } })).toBeNull();
  });

  it("mãe 100% nossa: nada a herdar", async () => {
    expect(await origemHerancaTx(txOrigem({}) as never, { animalId: "mae-1", data: "2026-11-28", gestacaoId: null, tentativa: null })).toBeNull();
  });
});

function txAplicar() {
  const criados = { condominios: [] as Record<string, unknown>[], ativos: [] as Record<string, unknown>[] };
  let n = 0;
  const tx = {
    condominioAnimal: { create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { criados.condominios.push(data); return { id: `cond-${++n}` }; }), update: vi.fn(async () => ({})) },
    composicaoCondominio: { create: vi.fn(async () => ({ id: `comp-${++n}` })), update: vi.fn(async () => ({})) },
    cotaCondominio: { createMany: vi.fn(async () => ({ count: 2 })) },
    ativoGenetico: { update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { criados.ativos.push(data); return {}; }) },
    auditoriaPecuaria: { create: vi.fn(async () => ({})) },
  };
  return { tx, criados };
}
const origemPrenhez = {
  tipo: "PRENHEZ" as const, ativoId: "at-1", composicaoId: "c-at", descricao: "Prenhez",
  cotas: [{ propria: true, parceiroId: null, percentual: "50", nome: "Nós" }, { propria: false, parceiroId: "joao", percentual: "50", nome: "João" }],
  condominio: { id: "cond-at", composicoes: [{ id: "c-at", vigenteDesde: d("2026-09-05"), vigenteAte: null }] },
};

describe("aplicarHerancaPartoTx", () => {
  it("gêmeos: um condomínio por cria viva, e a prenhez é concluída com a primeira", async () => {
    const { tx, criados } = txAplicar();
    await aplicarHerancaPartoTx(tx as never, { origem: origemPrenhez, crias: [{ animalId: "cria-1" }, { animalId: "cria-2" }], data: "2027-06-12", decisao: { modo: "HERDAR" }, propriedadeId: 1, usuarioId: 7, desfecho: "NASCIMENTO" });
    expect(criados.condominios.map((c) => c.animalId)).toEqual(["cria-1", "cria-2"]);
    expect(criados.ativos[0]).toMatchObject({ situacao: "CONCLUIDO", criaAnimalId: "cria-1" });
    expect(tx.condominioAnimal.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cond-at" } }));
  });

  it("só nós: nenhum condomínio para a cria", async () => {
    const { tx, criados } = txAplicar();
    await aplicarHerancaPartoTx(tx as never, { origem: origemPrenhez, crias: [{ animalId: "cria-1" }], data: "2027-06-12", decisao: { modo: "NOS" }, propriedadeId: 1, usuarioId: 7, desfecho: "NASCIMENTO" });
    expect(criados.condominios).toHaveLength(0);
    expect(criados.ativos[0]).toMatchObject({ situacao: "CONCLUIDO" });
  });

  it("aborto na receptora da prenhez comprada: a prenhez vira perdida", async () => {
    const { tx, criados } = txAplicar();
    await aplicarHerancaPartoTx(tx as never, { origem: origemPrenhez, crias: [], data: "2027-01-12", decisao: { modo: "HERDAR" }, propriedadeId: 1, usuarioId: 7, desfecho: "ABORTO" });
    expect(criados.ativos[0]).toMatchObject({ situacao: "PERDIDO", motivoEncerramento: "Aborto registrado no parto da receptora" });
  });
});

describe("desfazerHerancaPartoTx", () => {
  it("anular o parto encerra os condomínios herdados das crias e reabre a prenhez comprada", async () => {
    const tx = {
      criaParto: { findMany: vi.fn(async () => [{ animalId: "cria-1" }, { animalId: null }]) },
      condominioAnimal: {
        findMany: vi.fn(async () => [{ id: "cond-cria", composicoes: [{ id: "k-cria", vigenteDesde: d("2027-06-12"), vigenteAte: null }] }]),
        update: vi.fn(async () => ({})),
      },
      composicaoCondominio: { update: vi.fn(async () => ({})) },
      ativoGenetico: {
        findMany: vi.fn(async () => [{ id: "at-1", condominios: [{ id: "cond-at", composicoes: [{ id: "k-at", vigenteDesde: d("2026-09-05"), vigenteAte: d("2027-06-12") }] }] }]),
        update: vi.fn(async () => ({})),
      },
      auditoriaPecuaria: { create: vi.fn(async () => ({})) },
    };
    await desfazerHerancaPartoTx(tx as never, { partoId: "parto-1", data: "2027-06-20", propriedadeId: 1, usuarioId: 7 });
    expect(tx.condominioAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { animalId: { in: ["cria-1"] }, encerradoEm: null } }));
    expect(tx.condominioAnimal.update).toHaveBeenCalledWith({ where: { id: "cond-cria" }, data: { encerradoEm: d("2027-06-20") } });
    expect(tx.ativoGenetico.update).toHaveBeenCalledWith({ where: { id: "at-1" }, data: { situacao: "PENDENTE", encerradoEm: null, criaAnimalId: null } });
    expect(tx.composicaoCondominio.update).toHaveBeenCalledWith({ where: { id: "k-at" }, data: { vigenteAte: null } });
    expect(tx.condominioAnimal.update).toHaveBeenCalledWith({ where: { id: "cond-at" }, data: { encerradoEm: null } });
  });
});

describe("ajuste dos donos da cria", () => {
  it("recusa sócio que não está cadastrado e ativo", async () => {
    const { tx } = txAplicar();
    (tx as Record<string, unknown>).parceiro = { findMany: vi.fn(async () => [{ id: "joao" }]) };
    await expect(aplicarHerancaPartoTx(tx as never, {
      origem: origemPrenhez, crias: [{ animalId: "cria-1" }], data: "2027-06-12", propriedadeId: 1, usuarioId: 7, desfecho: "NASCIMENTO",
      decisao: { modo: "AJUSTAR", motivo: "Acordo entre sócios", cotas: [{ propria: true, percentual: "50" }, { parceiroId: "desconhecido", percentual: "50" }] },
    })).rejects.toMatchObject({ code: "VALIDACAO", message: "Selecione sócios cadastrados e ativos" });
  });
});
