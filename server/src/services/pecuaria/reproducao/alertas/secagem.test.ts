import type { Alerta, NecessidadeReprodutiva, Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { dia } from "./contratos.js";
import { reconciliarAvisoSecagemAnimalTx } from "./produtor.js";
import { configurarAvisoSecagem, obterConfiguracaoAvisoSecagem, configuracaoAvisoSecagemSchema } from "./secagem.js";
import { contextoSecagem, padraoSecagem, projetarAvisoSecagem, type MatrizSecagem, type RegraSecagem } from "./secagem.calc.js";

const transacao = vi.hoisted(() => vi.fn());
vi.mock("../../transacao.js", () => ({ transacaoPecuaria: transacao }));

function matriz(): MatrizSecagem {
  return {
    nome: null, brinco: "1004", sexo: "F", dataEntrada: dia("2025-01-01"),
    baixas: [], destinos: [{ aptidao: "LEITE" }], localizacoes: [{ propriedadeId: 7 }],
    LactacaoAnimal: [{ id: "l", encerradaEm: null, encerramentoPorPartoId: null, PartoAnimal: { status: "VALIDO" } }],
    GestacaoAnimal: [{
      id: "g", confirmadaEm: dia("2026-05-01"), previsaoParto: dia("2026-12-04"),
      HistoricoPrevisaoParto: [],
    }],
  };
}

function cenario() {
  const animal = matriz();
  let necessidade: NecessidadeReprodutiva | null = null;
  let alerta: Alerta | null = null;
  let regra: RegraSecagem | null = null;
  const db = {
    $executeRaw: vi.fn(),
    animal: { findUnique: vi.fn(async () => animal) },
    configuracaoAvisoSecagem: {
      findFirst: vi.fn(async () => regra),
      create: vi.fn(async ({ data: { versao, ativo, antecedenciaDias } }) => regra = { versao, ativo, antecedenciaDias }),
    },
    avaliacaoAlertas: { upsert: vi.fn() },
    auditoriaPecuaria: { create: vi.fn() },
    necessidadeReprodutiva: {
      findMany: vi.fn(async () => necessidade ? [necessidade] : []),
      create: vi.fn(async ({ data }) => necessidade = { id: "n", revisao: 1, decisaoDestino: null, ...data }),
      update: vi.fn(async ({ data }) => necessidade = {
        ...necessidade, ...data, revisao: necessidade!.revisao + (data.revisao?.increment ?? 0),
      }),
    },
    alerta: {
      findUnique: vi.fn(async () => alerta),
      create: vi.fn(async ({ data }) => alerta = { id: "a", ...data }),
      update: vi.fn(async ({ data }) => alerta = { ...alerta, ...data }),
    },
    eventoAlerta: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
  };
  const tx = db as unknown as Prisma.TransactionClient;
  transacao.mockImplementation(operacao => operacao(tx));
  const avaliar = (data = "2026-10-05") => reconciliarAvisoSecagemAnimalTx(tx, "vaca", 42, dia(data));
  return { animal, db, tx, avaliar, get aviso() { return alerta; }, get necessidade() { return necessidade; } };
}

describe("aviso de secagem por animal, gestação e lactação", () => {
  it("acende a atenção exatamente 60 dias antes, sem produzir secagem nem repetir o evento", async () => {
    const f = cenario();
    await f.avaliar("2026-10-04");
    expect(f.aviso).toMatchObject({
      tipo: "SECAGEM_PREVISTA", titulo: "Aviso de secagem", situacao: "PROXIMO",
      dataReferencia: dia("2026-10-05"), visivelDesde: dia("2026-10-05"),
    });
    await f.avaliar();
    await f.avaliar("2026-11-26");
    expect(f.aviso).toMatchObject({ situacao: "PENDENTE", ciclo: "ABERTO", revisao: 2 });
    expect(f.animal.LactacaoAnimal[0].encerradaEm).toBeNull();
    expect(f.db.eventoAlerta.create).toHaveBeenCalledTimes(2);
  });

  it("preserva a identidade ao transferir a vaca e recalcula ao mudar previsão ou antecedência", async () => {
    const f = cenario();
    await f.avaliar();
    f.animal.localizacoes = [{ propriedadeId: 8 }];
    await f.avaliar();
    expect(f.aviso).toMatchObject({ propriedadeId: 8, chaveAgrupamento: "reproducao:8:SECAGEM_PREVISTA:animais" });
    f.animal.GestacaoAnimal[0].previsaoParto = dia("2026-12-06");
    await f.avaliar();
    expect(f.aviso).toMatchObject({ dataReferencia: dia("2026-10-07"), situacao: "PROXIMO" });
    await configurarAvisoSecagem({ ...padraoSecagem, antecedenciaDias: 45 }, 42);
    await f.avaliar("2026-10-22");
    expect(f.aviso).toMatchObject({ dataReferencia: dia("2026-10-22"), situacao: "PENDENTE" });
    expect(f.necessidade?.regraSnapshot).toMatchObject({ dias: 45, versao: 1, previsaoParto: "2026-12-06" });
    expect(f.db.necessidadeReprodutiva.create).toHaveBeenCalledTimes(1);
    expect(f.db.alerta.create).toHaveBeenCalledTimes(1);
  });

  it("considera a previsão válida na data consultada e subtrai dias civis inclusive no ano bissexto", () => {
    const vaca = matriz();
    const hoje = dia("2028-01-01");
    vaca.GestacaoAnimal[0].HistoricoPrevisaoParto = [
      { criadoEm: dia("2028-01-31"), previsaoAnterior: dia("2028-03-01") },
    ];
    const aviso = projetarAvisoSecagem("vaca", contextoSecagem(vaca, hoje)!, padraoSecagem, hoje);
    expect(aviso?.previstaPara).toEqual(hoje);
  });

  it.each([null, dia("2026-10-04"), dia("2026-10-05")])("pede conferência, sem inventar prazo, com previsão %s", async previsao => {
    const f = cenario();
    f.animal.GestacaoAnimal[0].previsaoParto = previsao;
    await f.avaliar();
    expect(f.aviso).toMatchObject({ situacao: "PLANEJAMENTO_PENDENTE", dataReferencia: null, prazo: null });
    expect(f.aviso?.motivo).toContain("previsão de parto");
  });

  it("secagem lançada com atraso resolve o aviso e a reversão reabre o mesmo aviso", async () => {
    const f = cenario();
    await f.avaliar();
    f.animal.LactacaoAnimal[0].encerradaEm = dia("2026-10-10");
    await f.avaliar("2026-12-01");
    expect(f.aviso).toMatchObject({ situacao: "RESOLVIDO", ciclo: "ENCERRADO", motivo: "Secagem registrada" });
    f.animal.LactacaoAnimal[0].encerradaEm = null;
    await f.avaliar("2026-12-01");
    expect(f.aviso).toMatchObject({ situacao: "PENDENTE", ciclo: "ABERTO" });
    expect(f.db.eventoAlerta.create.mock.calls.map(([e]) => e.data.comando)).toEqual(["PUBLICAR", "ENCERRAR", "REABRIR"]);
    expect(f.db.alerta.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["baixa", { baixas: [{ id: "b" }] }],
    ["mudança de finalidade", { destinos: [{ aptidao: "REPRODUCAO" }] }],
    ["aborto ou gestação anulada", { GestacaoAnimal: [] }],
    ["reversão da abertura", { LactacaoAnimal: [] }],
    ["parto sem secagem registrada", { GestacaoAnimal: [], LactacaoAnimal: [
      { ...matriz().LactacaoAnimal[0], encerradaEm: dia("2026-10-05"), encerramentoPorPartoId: "parto" },
    ] }],
  ] as const)("encerra sem afirmar que houve secagem após %s", async (_fato, mudanca) => {
    const f = cenario();
    await f.avaliar();
    Object.assign(f.animal, mudanca);
    await f.avaliar();
    expect(f.aviso).toMatchObject({ situacao: "ENCERRADO", ciclo: "ENCERRADO" });
  });

  it("aceita a compra em lactação sem parto local e bloqueia vínculos ambíguos", () => {
    const vaca = matriz();
    const hoje = dia("2026-10-05");
    vaca.LactacaoAnimal[0].PartoAnimal = null;
    expect(contextoSecagem(vaca, hoje)?.lactacaoId).toBe("l");
    vaca.LactacaoAnimal.push({ ...vaca.LactacaoAnimal[0], id: "l2" });
    expect(contextoSecagem(vaca, hoje)).toBeNull();
    expect(contextoSecagem({ ...matriz(), localizacoes: [] }, hoje)).toBeNull();
    expect(contextoSecagem({ ...matriz(), destinos: [{ aptidao: "CORTE" }] }, hoje)).toBeNull();
  });
});

describe("configuração geral de secagem", () => {
  it("versiona, audita, reinicia avaliação e trata reenvio e concorrência", async () => {
    const f = cenario();
    expect(await obterConfiguracaoAvisoSecagem(f.tx)).toEqual(padraoSecagem);
    await f.avaliar();
    const entrada = { ...padraoSecagem, ativo: false };
    const depois = { ...entrada, versao: 1 };
    expect(await configurarAvisoSecagem(entrada, 42)).toEqual(depois);
    expect(await configurarAvisoSecagem(entrada, 42)).toEqual(depois);
    await expect(configurarAvisoSecagem({ ...entrada, antecedenciaDias: 20 }, 43)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(f.db.configuracaoAvisoSecagem.create).toHaveBeenCalledTimes(1);
    expect(f.db.auditoriaPecuaria.create).toHaveBeenCalledWith({ data: expect.objectContaining({ usuarioId: 42, antes: padraoSecagem, depois }) });
    expect(f.db.avaliacaoAlertas.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ estado: "DESATUALIZADO", cursor: null, diaCoberto: null }),
    }));
    await f.avaliar();
    expect(f.aviso?.situacao).toBe("ENCERRADO");
    await configurarAvisoSecagem({ ...depois, ativo: true }, 42);
    await f.avaliar();
    expect(f.aviso?.situacao).toBe("PENDENTE");
    expect(f.db.alerta.create).toHaveBeenCalledTimes(1);
  });

  it("exige dias inteiros entre 1 e 365 e rejeita configuração por sítio no corpo", () => {
    for (const dias of [0, -1, 1.5, 366, "60"]) {
      expect(configuracaoAvisoSecagemSchema.safeParse({ ...padraoSecagem, antecedenciaDias: dias }).success).toBe(false);
    }
    expect(configuracaoAvisoSecagemSchema.safeParse({ ...padraoSecagem, propriedadeId: 7 }).success).toBe(false);
  });
});
