import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { conferirCadastroIndevidoSemFatosTx, conferirFinalidadesComProducaoTx, conferirAnimalNoFato, conferirFatosNaBaixa, conferirHistoricoDosFatos, conferirLocalizacoesComProducaoTx } from "./fatos.js";

const dia = (s: string) => new Date(s);
const animal = { id: "animal", sexo: "M", dataNascimento: dia("2024-01-01"), dataEntrada: dia("2026-08-01") };
const local = { id: "local", animalId: animal.id, propriedadeId: 1, desde: animal.dataEntrada, ate: null };
const db = {
  tentativaReprodutiva: { count: vi.fn(), findMany: vi.fn() },
  avaliacaoReprodutiva: { count: vi.fn(), findMany: vi.fn() },
  partoAnimal: { count: vi.fn(), findMany: vi.fn() },
  situacaoInicialReprodutiva: { count: vi.fn(), findMany: vi.fn() },
  restricaoReprodutiva: { count: vi.fn(), findMany: vi.fn() },
  gestacaoAnimal: { count: vi.fn(), findMany: vi.fn() },
  lactacaoAnimal: { count: vi.fn(), findMany: vi.fn() },
  criaParto: { count: vi.fn(), findMany: vi.fn() },
  partoDeclarado: { count: vi.fn() },
  criaPartoDeclarado: { count: vi.fn() },
  participanteIatf: { count: vi.fn(), findMany: vi.fn() },
  participanteVisita: { count: vi.fn(), findMany: vi.fn() },
  participacaoExposicao: { count: vi.fn(), findMany: vi.fn() },
  periodoReprodutivoAnimal: { count: vi.fn(), findMany: vi.fn() },
  animal: { findUnique: vi.fn(), findMany: vi.fn() },
  localizacaoAnimal: { findFirst: vi.fn(), findMany: vi.fn() },
  baixaAnimal: { findFirst: vi.fn(), findMany: vi.fn() },
  aplicacaoProduto: { count: vi.fn(), findMany: vi.fn() },
  exameAnimal: { count: vi.fn(), findMany: vi.fn() },
  manejoAnimal: { count: vi.fn(), findMany: vi.fn() },
  ocorrenciaSanitaria: { count: vi.fn(), findMany: vi.fn() },
  fornecimentoColostro: { count: vi.fn(), findMany: vi.fn() },
  vinculoPesagemParto: { findMany: vi.fn() },
  vinculoPesagemSecagem: { findMany: vi.fn() },
  finalidadeAnimal: { findMany: vi.fn() },
  medicaoGeralLeite: { count: vi.fn() },
  $queryRaw: vi.fn(),
  participanteProducaoLeite: { count: vi.fn(), findMany: vi.fn() },
  parcelaDestinoLeite: { count: vi.fn(), findMany: vi.fn() },
  afericaoReferenciaLeite: { count: vi.fn(), findMany: vi.fn() },
  controleHistoricoLeite: { count: vi.fn(), findMany: vi.fn() },
  pesagem: { findMany: vi.fn() },
};
// Fronteira de mock: somente os métodos usados pelas guardas são necessários.
const tx = db as unknown as Prisma.TransactionClient;
beforeEach(() => {
  vi.resetAllMocks();
  db.animal.findUnique.mockResolvedValue(animal);
  db.animal.findMany.mockResolvedValue([animal]);
  db.localizacaoAnimal.findFirst.mockResolvedValue(local);
  db.localizacaoAnimal.findMany.mockResolvedValue([local]);
  db.baixaAnimal.findFirst.mockResolvedValue(null);
  db.baixaAnimal.findMany.mockResolvedValue([]);
  db.vinculoPesagemParto.findMany.mockResolvedValue([]);
  db.vinculoPesagemSecagem.findMany.mockResolvedValue([]);
  db.participanteProducaoLeite.count.mockResolvedValue(0);
  db.participanteProducaoLeite.findMany.mockResolvedValue([]);
  db.medicaoGeralLeite.count.mockResolvedValue(0);
  db.$queryRaw.mockResolvedValue([]);
  db.afericaoReferenciaLeite.count.mockResolvedValue(0);
  db.afericaoReferenciaLeite.findMany.mockResolvedValue([]);
  db.controleHistoricoLeite.count.mockResolvedValue(0);
  db.controleHistoricoLeite.findMany.mockResolvedValue([]);
  db.pesagem.findMany.mockResolvedValue([]);
  db.parcelaDestinoLeite.count.mockResolvedValue(0);
  db.parcelaDestinoLeite.findMany.mockResolvedValue([]);
  for (const modelo of [db.fornecimentoColostro, db.aplicacaoProduto, db.exameAnimal, db.manejoAnimal, db.ocorrenciaSanitaria, db.tentativaReprodutiva, db.avaliacaoReprodutiva, db.partoAnimal, db.situacaoInicialReprodutiva, db.restricaoReprodutiva, db.gestacaoAnimal, db.lactacaoAnimal, db.criaParto, db.participanteIatf, db.participanteVisita, db.participacaoExposicao, db.periodoReprodutivoAnimal]) {
    modelo.count.mockResolvedValue(0);
    modelo.findMany.mockResolvedValue([]);
  }
});

describe("contexto factual das pesagens após revisão de cadastro/localizações", () => {
  const animalId = "7be84110-86c2-49b0-bf27-70f666c711ee";
  const sujeito = { ...animal, id: animalId, origem: "COMPRADO", dataNascimento: dia("2020-01-01"), dataEntrada: dia("2025-01-10") };
  const peso = { id: "peso-historico", animalId, data: dia("2025-01-05"), propriedadeId: null, contextoHistorico: "EXTERNO", tipo: "ROTINA" };
  const localInicial: Omit<typeof local, "ate"> & { ate: Date | null } = { ...local, animalId, desde: sujeito.dataEntrada };
  let proposta: typeof sujeito;
  let locais: typeof localInicial[];

  beforeEach(() => {
    proposta = { ...sujeito };
    locais = [{ ...localInicial }];
    db.animal.findUnique.mockImplementation(async () => proposta);
    db.animal.findMany.mockImplementation(async () => [proposta]);
    db.localizacaoAnimal.findMany.mockImplementation(async ({ where }: { where: { desde?: { lte: Date } } }) => {
      const data = where.desde?.lte;
      return data ? locais.filter(l => l.desde <= data && (!l.ate || l.ate > data)) : locais;
    });
    db.pesagem.findMany.mockResolvedValue([peso]);
  });

  it("recusa antecipar entrada/localização que transforma peso externo em interno", async () => {
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
    proposta.dataEntrada = dia("2025-01-01");
    locais[0].desde = proposta.dataEntrada;
    await expect(conferirHistoricoDosFatos(tx, [animalId])).rejects.toMatchObject({ code: "CONFLITO", campo: "contexto", message: expect.stringMatching(/peso-historico.*2025-01-05.*externo contradiz localização/) });
    expect(peso.contextoHistorico).toBe("EXTERNO");
    expect(peso.data).toEqual(dia("2025-01-05"));
  });

  it("permite correção compatível conservando peso externo antes da entrada", async () => {
    proposta.dataEntrada = dia("2025-01-06");
    locais[0].desde = proposta.dataEntrada;
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
  });

  it("NASCIMENTO histórico interno não pode anteceder nova entrada de comprado", async () => {
    proposta.dataEntrada = dia("2025-01-01");
    locais[0].desde = proposta.dataEntrada;
    db.pesagem.findMany.mockResolvedValue([{ ...peso, data: dia("2025-01-01"), tipo: "NASCIMENTO", contextoHistorico: "INTERNO", propriedadeId: 1 }]);
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
    proposta.dataEntrada = dia("2025-01-10");
    locais[0].desde = proposta.dataEntrada;
    await expect(conferirHistoricoDosFatos(tx, [animalId])).rejects.toMatchObject({ code: "CONFLITO", campo: "data", message: expect.stringMatching(/peso-historico.*interno não pode anteceder a entrada/) });
  });

  it("mudança retroativa de sítio não pode retirar o contexto interno comprovado do peso", async () => {
    db.pesagem.findMany.mockResolvedValue([{ ...peso, data: dia("2025-01-15"), contextoHistorico: "INTERNO", propriedadeId: 1 }]);
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
    locais[0].ate = dia("2025-01-14");
    locais.push({ ...localInicial, id: "destino", propriedadeId: 2, desde: dia("2025-01-14") });
    await expect(conferirHistoricoDosFatos(tx, [animalId])).rejects.toMatchObject({ code: "CONFLITO", campo: "propriedadeId", message: expect.stringContaining("peso-historico") });
  });

  it("peso interno sem vínculo ativo com parto conserva o sítio factual ao desfazer retorno", async () => {
    const pesoDesvinculado = { ...peso, data: dia("2025-01-15"), contextoHistorico: "INTERNO", propriedadeId: 1 };
    const original = structuredClone(pesoDesvinculado);
    db.pesagem.findMany.mockResolvedValue([pesoDesvinculado]);
    db.vinculoPesagemParto.findMany.mockResolvedValue([]);
    locais[0].ate = dia("2025-01-12");
    locais.push(
      { ...localInicial, id: "intermediaria", propriedadeId: 2, desde: dia("2025-01-12"), ate: dia("2025-01-14") },
      { ...localInicial, id: "retorno", desde: dia("2025-01-14") },
    );
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
    const retorno = locais.pop()!;
    locais[1].ate = null;
    await expect(conferirHistoricoDosFatos(tx, [animalId])).rejects.toMatchObject({
      code: "CONFLITO", campo: "propriedadeId", message: expect.stringContaining(pesoDesvinculado.id),
    });
    expect(pesoDesvinculado).toEqual(original);
    locais[1].ate = retorno.desde;
    locais.push(retorno);
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
  });

  it("preserva legado NAO_INFORMADO sem atribuir ou exigir sítio inferido", async () => {
    db.pesagem.findMany.mockResolvedValue([]);
    await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
    expect(db.pesagem.findMany).toHaveBeenCalledWith({
      where: { animalId: { in: [animalId] }, contextoHistorico: { in: ["INTERNO", "EXTERNO"] } },
      select: { id: true, animalId: true, data: true, contextoHistorico: true, propriedadeId: true },
    });
  });
});

describe("datas e sítio dos fatos pecuários", () => {
  it("fornecimento de leite comum protege entrada, sítio e baixa de bezerro macho", async () => {
    db.parcelaDestinoLeite.findMany.mockResolvedValue([{ animalId: animal.id, destino: { propriedadeId: 1, data: dia("2026-09-15") } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).resolves.toBeUndefined();
    db.parcelaDestinoLeite.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, dia("2026-09-10"))).rejects.toMatchObject({ code: "CONFLITO" });
    db.parcelaDestinoLeite.findMany.mockResolvedValue([{ animalId: animal.id, destino: { propriedadeId: 2, data: dia("2026-09-15") } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
    db.parcelaDestinoLeite.findMany.mockResolvedValue([{ animalId: animal.id, destino: { propriedadeId: 1, data: dia("2026-07-15") } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/anteriores/);
  });
  it("não permite apagar origem de folha, mesmo após excluir o participante", async () => {
    db.participanteProducaoLeite.count.mockResolvedValue(1);
    await expect(conferirLocalizacoesComProducaoTx(tx, [local.id])).rejects.toMatchObject({ code: "CONFLITO" });
    expect(db.participanteProducaoLeite.count).toHaveBeenCalledWith({ where: { localizacaoId: { in: [local.id] } } });
  });
  it("protege produção resolvida ao retroagir baixa, sexo, entrada e localização", async () => {
    db.participanteProducaoLeite.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, dia("2026-09-10"))).rejects.toMatchObject({ code: "CONFLITO" });
    db.participanteProducaoLeite.findMany.mockResolvedValue([{ animalId: animal.id, dia: { propriedadeId: 1, dataOperacional: dia("2026-09-15") } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toMatchObject({ campo: "sexo" });
    db.animal.findMany.mockResolvedValue([{ ...animal, sexo: "F" }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).resolves.toBeUndefined();
    db.participanteProducaoLeite.findMany.mockResolvedValue([{ animalId: animal.id, dia: { propriedadeId: 2, dataOperacional: dia("2026-09-15") } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
    db.participanteProducaoLeite.findMany.mockResolvedValue([{ animalId: animal.id, dia: { propriedadeId: 1, dataOperacional: dia("2026-07-15") } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/anteriores/);
  });
  it("aceita fato retroativo de animal baixado e consulta a localização na data", async () => {
    db.baixaAnimal.findFirst.mockResolvedValue({ data: dia("2026-09-20"), localizacaoFechadaId: local.id });
    await expect(conferirAnimalNoFato(tx, animal.id, 1, dia("2026-09-10"))).resolves.toEqual(animal);
    expect(db.localizacaoAnimal.findFirst).toHaveBeenCalledWith({ where: { animalId: animal.id, propriedadeId: 1, desde: { lte: dia("2026-09-10") }, OR: [{ ate: null }, { ate: { gt: dia("2026-09-10") } }] } });
    await conferirAnimalNoFato(tx, animal.id, 1, dia("2026-09-20"));
    expect(db.localizacaoAnimal.findFirst.mock.lastCall?.[0].where.OR).toContainEqual({ id: local.id });
    await expect(conferirAnimalNoFato(tx, animal.id, 1, dia("2026-09-21"))).rejects.toThrow(/após a baixa/);
  });
  it("recusa fato antes da entrada, no futuro ou sem localização comprovada", async () => {
    await expect(conferirAnimalNoFato(tx, animal.id, 1, dia("2026-07-31"))).rejects.toThrow(/anteceder/);
    await expect(conferirAnimalNoFato(tx, animal.id, 1, dia("2099-01-01"))).rejects.toThrow(/até hoje/);
    db.localizacaoAnimal.findFirst.mockResolvedValue(null);
    await expect(conferirAnimalNoFato(tx, animal.id, 2, dia("2026-09-10"))).rejects.toThrow(/não estava/);
  });
  it("protege uma baixa retroativa contra fatos posteriores", async () => {
    db.exameAnimal.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, dia("2026-09-10"))).rejects.toThrow(/antecede fatos/);
    expect(db.exameAnimal.count).toHaveBeenCalledWith({ where: { animalId: animal.id, status: "VALIDO", data: { gt: dia("2026-09-10") } } });
  });
  it("baixa considera colostro válido da cria e não o atribui à matriz", async () => {
    db.fornecimentoColostro.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, dia("2026-09-10"))).rejects.toMatchObject({ code: "CONFLITO", campo: "data" });
    expect(db.fornecimentoColostro.count).toHaveBeenCalledWith({ where: {
      cria: { animalId: animal.id }, status: "VALIDO", data: { gt: dia("2026-09-10") },
    } });
  });
  it.each(["colostro", "peso"])("confere sítio e entrada do %s sem exigir que a cria seja fêmea", async origem => {
    const configurar = (propriedadeId: number, data: Date) => {
      if (origem === "colostro") db.fornecimentoColostro.findMany.mockResolvedValue([{ cria: { animalId: animal.id }, propriedadeId, data }]);
      else db.vinculoPesagemParto.findMany.mockResolvedValue([{ pesagem: { animalId: animal.id, data }, parto: { propriedadeId } }]);
    };
    configurar(1, dia("2026-09-10"));
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).resolves.toBeUndefined();
    configurar(2, dia("2026-09-10"));
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
    configurar(1, dia("2026-07-31"));
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/anteriores ao nascimento\/entrada/);
    expect(db.fornecimentoColostro.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { cria: { animalId: { in: [animal.id] } }, status: "VALIDO" } }));
    expect(db.vinculoPesagemParto.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { revogadoEm: null, pesagem: { animalId: { in: [animal.id] } } } }));
  });
  it("protege sítio e entrada contra correções que alterariam fatos já realizados", async () => {
    db.exameAnimal.findMany.mockResolvedValue([{ animalId: animal.id, propriedadeId: 2, data: dia("2026-09-10"), origem: "MANUAL" }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
    db.exameAnimal.findMany.mockResolvedValue([{ animalId: animal.id, propriedadeId: 1, data: dia("2026-07-10"), origem: "MANUAL" }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/anteriores/);
  });
  it("preserva sítio desconhecido e permite fato no dia da baixa sem mudar ocupação", async () => {
    db.localizacaoAnimal.findMany.mockResolvedValue([{ ...local, ate: dia("2026-09-20") }]);
    db.baixaAnimal.findMany.mockResolvedValue([{ animalId: animal.id, data: dia("2026-09-20"), localizacaoFechadaId: local.id }]);
    db.exameAnimal.findMany.mockResolvedValue([
      { animalId: animal.id, propriedadeId: 1, data: dia("2026-09-20"), origem: "MANUAL" },
      { animalId: animal.id, propriedadeId: null, data: dia("2026-07-10"), origem: "IDEAGRI" },
    ]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).resolves.toBeUndefined();
  });
  it("impede mudar para fêmea quando existe castração válida", async () => {
    db.animal.findMany.mockResolvedValue([{ ...animal, sexo: "F" }]);
    db.manejoAnimal.findMany.mockResolvedValue([{ animalId: animal.id, propriedadeId: 1, tipo: "CASTRACAO", data: dia("2026-09-10"), origem: "MANUAL" }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/mudar para fêmea/);
  });
});

describe("guardas de finalidade contra reclassificação da ordenha", () => {
  it("bloqueia finalidade incompatível e aceita mudança posterior que preserva a data do leite", async () => {
    db.participanteProducaoLeite.findMany.mockResolvedValue([{ finalidadeId: "leite", dia: { dataOperacional: dia("2026-10-14") } }]);
    db.finalidadeAnimal.findMany.mockResolvedValue([{ id: "reproducao", aptidao: "REPRODUCAO", desde: dia("2026-10-01"), ate: null }]);
    await expect(conferirFinalidadesComProducaoTx(tx, animal.id)).rejects.toMatchObject({ campo: "finalidade" });
    db.finalidadeAnimal.findMany.mockResolvedValue([{ id: "leite", aptidao: "LEITE", desde: dia("2026-10-01"), ate: dia("2026-10-15") }, { id: "r", aptidao: "REPRODUCAO", desde: dia("2026-10-15"), ate: null }]);
    await expect(conferirFinalidadesComProducaoTx(tx, animal.id)).resolves.toBeUndefined();
  });
  it("recorta a faixa alterada e não exige conciliar fatos antigos não atingidos", async () => {
    await conferirFinalidadesComProducaoTx(tx, animal.id, dia("2026-10-15"), dia("2026-10-20"));
    expect(db.participanteProducaoLeite.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { animalId: animal.id, excluidoEm: null, dia: { dataOperacional: { gte: dia("2026-10-15"), lt: dia("2026-10-20") } } } }));
  });
});

const geral = (animaisOrigem = [animal.id], data = "2026-10-20", propriedadeId = 1) => ({
  animalId: animaisOrigem[0] ?? "sem-origem", propriedadeId, data: dia(data), entradaId: null, evidencia: null,
});
describe("origens identificadas da produção geral", () => {
  beforeEach(() => {
    db.animal.findMany.mockResolvedValue([{ ...animal, sexo: "F" }]);
    db.$queryRaw.mockResolvedValue([geral()]);
    db.finalidadeAnimal.findMany.mockResolvedValue([
      { id: "leite", aptidao: "LEITE", desde: dia("2026-01-01"), ate: dia("2026-10-19") },
      { id: "corte", aptidao: "CORTE", desde: dia("2026-10-19"), ate: null },
    ]);
  });
  it.each([false, true])("reproduz finalidade Corte desde 19/10 incompatível com origem geral em 20/10, confirmação=%s e sem controle individual", async confirmada => {
    if (confirmada) db.$queryRaw.mockResolvedValue([{ ...geral(), entradaId: "entrada", evidencia: { animalId: animal.id, finalidadeId: "leite", localizacaoId: local.id, lactacaoId: null } }]);
    await expect(conferirFinalidadesComProducaoTx(tx, animal.id, dia("2026-10-19"))).rejects.toMatchObject({ code: "CONFLITO", campo: "finalidade" });
    expect(db.participanteProducaoLeite.findMany).toHaveBeenCalled();
  });
  it("permite finalidade Leite na data e recorta a consulta ao intervalo afetado", async () => {
    db.finalidadeAnimal.findMany.mockResolvedValue([{ id: "leite", aptidao: "LEITE", desde: dia("2026-01-01"), ate: dia("2026-10-21") }]);
    await expect(conferirFinalidadesComProducaoTx(tx, animal.id, dia("2026-10-19"), dia("2026-10-21"))).resolves.toBeUndefined();
    const consulta = db.$queryRaw.mock.lastCall?.[0] as Prisma.Sql;
    expect(consulta.sql).toContain('d."dataOperacional">=');
    expect(consulta.sql).toContain('d."dataOperacional"<');
    expect(consulta.values).toEqual([[animal.id], dia("2026-10-19"), dia("2026-10-21")]);
  });
  it.each([{ animais: [] }, { animais: ["outro-animal"] }])("não infere vínculos nem bloqueia animal ausente da origem $animais", async ({ animais }) => {
    db.$queryRaw.mockResolvedValue([geral(animais)]);
    await expect(conferirFinalidadesComProducaoTx(tx, animal.id)).resolves.toBeUndefined();
  });
  it("preserva localização congelada mesmo quando a troca manteria o mesmo sítio", async () => {
    db.$queryRaw.mockResolvedValue([{ ...geral(), entradaId: "entrada", evidencia: { animalId: animal.id, finalidadeId: "leite", localizacaoId: "local-original", lactacaoId: null } }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/localização comprovada/);
  });
  it("preserva evidência da finalidade de uma entrada confirmada", async () => {
    db.finalidadeAnimal.findMany.mockResolvedValue([{ id: "outra-leite", aptidao: "LEITE", desde: dia("2026-01-01"), ate: null }]);
    db.$queryRaw.mockResolvedValue([{ ...geral(), entradaId: "entrada", evidencia: { animalId: animal.id, finalidadeId: "leite", localizacaoId: local.id, lactacaoId: null } }]);
    await expect(conferirFinalidadesComProducaoTx(tx, animal.id)).rejects.toMatchObject({ campo: "finalidade" });
  });
  it("baixa, sexo, entrada e sítio também conservam a origem geral", async () => {
    db.medicaoGeralLeite.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, dia("2026-10-19"))).rejects.toMatchObject({ code: "CONFLITO" });
    expect(db.medicaoGeralLeite.count).toHaveBeenCalledWith({ where: { animaisOrigem: { array_contains: [animal.id] }, sessao: { dia: { dataOperacional: { gt: dia("2026-10-19") } } } } });
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).resolves.toBeUndefined();
    db.animal.findMany.mockResolvedValue([animal]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toMatchObject({ campo: "sexo" });
    db.animal.findMany.mockResolvedValue([{ ...animal, sexo: "F", dataEntrada: dia("2026-10-21") }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/anteriores/);
    db.animal.findMany.mockResolvedValue([{ ...animal, sexo: "F" }]);
    db.$queryRaw.mockResolvedValue([geral([animal.id], "2026-10-20", 2)]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
  });
});
it("vínculo ativo de secagem conserva o sítio histórico ao revisar localização/entrada", async () => {
  db.animal.findMany.mockResolvedValue([{...animal,sexo:"F"}]);
  db.vinculoPesagemSecagem.findMany.mockResolvedValue([{propriedadeId:1,pesagem:{animalId:animal.id,data:dia("2026-09-15")}}]);
  await expect(conferirHistoricoDosFatos(tx,[animal.id])).resolves.toBeUndefined();
  db.localizacaoAnimal.findMany.mockResolvedValue([{...local,propriedadeId:2}]);
  await expect(conferirHistoricoDosFatos(tx,[animal.id])).rejects.toThrow(/sítio de fatos/);
});


describe("documentos individuais nas guardas inversas", () => {
  it("controle posterior sem lactação impede baixa e cadastro indevido", async () => {
    db.controleHistoricoLeite.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, dia("2026-10-19"))).rejects.toMatchObject({ code: "CONFLITO" });
    expect(db.controleHistoricoLeite.count).toHaveBeenCalledWith({ where: { animalId: animal.id, fim: { gt: dia("2026-10-19") } } });
    await expect(conferirCadastroIndevidoSemFatosTx(tx, animal.id)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(db.controleHistoricoLeite.count).toHaveBeenCalledWith({ where: { animalId: animal.id } });
  });
  it("revalida documentos ao conferir o histórico proposto", async () => {
    // UUID real para atravessar a mesma validação de contexto usada na criação.
    const id = "e7f44110-86c2-49b0-bf27-70f666c711ee";
    const fêmea = { ...animal, id, sexo: "F" };
    db.animal.findUnique.mockResolvedValue(fêmea);
    db.animal.findMany.mockResolvedValue([fêmea]);
    db.localizacaoAnimal.findMany.mockResolvedValue([{ ...local, animalId: id }]);
    db.controleHistoricoLeite.findMany.mockResolvedValue([{
      id: "controle-preservado", animalId: id, propriedadeId: 1, lactacaoId: null,
      inicio: dia("2026-10-20"), fim: dia("2026-10-20"), contextoHistorico: "INTERNO",
    }]);
    await expect(conferirHistoricoDosFatos(tx, [id])).resolves.toBeUndefined();
    db.animal.findUnique.mockResolvedValue({ ...fêmea, sexo: "M" });
    await expect(conferirHistoricoDosFatos(tx, [id])).rejects.toMatchObject({ code: "CONFLITO", campo: "sexo" });
    db.animal.findUnique.mockResolvedValue({ ...fêmea, dataEntrada: dia("2026-10-21") });
    await expect(conferirHistoricoDosFatos(tx, [id])).rejects.toThrow(/controle-preservado.*entrada/);
    db.animal.findUnique.mockResolvedValue(fêmea);
    db.localizacaoAnimal.findMany.mockResolvedValue([{ ...local, animalId: id, propriedadeId: 2 }]);
    await expect(conferirHistoricoDosFatos(tx, [id])).rejects.toThrow(/controle-preservado.*localização/);
  });
});

it("a entrada documentada pode ser posterior ao início da lactação na compra, sem virar abertura avulsa no plantel", async () => {
  const matriz = { ...animal, sexo: "F", origem: "COMPRADO" };
  db.animal.findMany.mockResolvedValue([matriz]);
  db.lactacaoAnimal.findMany.mockResolvedValue([{ animalId: animal.id, propriedadeId: 1,
    origem: "COMPRA_EM_LACTACAO", inicio: dia("2026-06-02"), encerradaEm: null, partoId: null }]);
  await expect(conferirHistoricoDosFatos(tx, [matriz.id])).resolves.toBeUndefined();
  const entrada = dia("2026-04-01");
  db.animal.findMany.mockResolvedValue([{ ...matriz, dataEntrada: entrada }]);
  db.localizacaoAnimal.findMany.mockResolvedValue([{ ...local, desde: entrada }]);
  await expect(conferirHistoricoDosFatos(tx, [matriz.id])).rejects.toThrow(/documentada antes da compra/);
});

it("a mudança da localização não pode invalidar o sítio da secagem depois de transferência", async () => {
  db.animal.findMany.mockResolvedValue([{ ...animal, sexo: "F", origem: "COMPRADO" }]);
  db.lactacaoAnimal.findMany.mockResolvedValue([{ animalId: animal.id, propriedadeId: 1,
    origem: "PARTO_AUTOMATICO", inicio: dia("2026-08-02"), encerradaEm: dia("2026-11-10"), encerramentoPropriedadeId: 2 }]);
  const transferencia = dia("2026-09-05");
  db.localizacaoAnimal.findMany.mockResolvedValue([{ ...local, ate: transferencia },
    { ...local, id: "outro", propriedadeId: 2, desde: transferencia }]);
  await expect(conferirHistoricoDosFatos(tx, [animal.id])).resolves.toBeUndefined();
  db.localizacaoAnimal.findMany.mockResolvedValue([local]);
  await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toMatchObject({ code: "CONFLITO" });
});

describe("cronologia de coberturas e administração", () => {
  const data = dia("2026-09-10");
  const evidencia = { OR: [{ status: "VALIDO" }, { consumoMantido: true, OR: [{ administracaoMantida: true }, { administracaoMantida: null }] }] };
  it("inclui a matriz e o touro de cobertura válida posterior, sem exigir presença do doador de sêmen", async () => {
    db.tentativaReprodutiva.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, data)).rejects.toMatchObject({ code: "CONFLITO", campo: "data" });
    expect(db.tentativaReprodutiva.count).toHaveBeenCalledWith({ where: {
      status: "VALIDO", data: { gt: data }, OR: [{ animalId: animal.id }, { tipo: "COBERTURA", touroId: animal.id }],
    } });
  });
  it("revalida o sítio do touro em transferência sem tratá-lo como matriz", async () => {
    const cobertura = { touroId: animal.id, data, propriedadeId: local.propriedadeId, origem: "MANUAL" };
    db.tentativaReprodutiva.findMany.mockImplementation(async ({ where }) => where.touroId ? [cobertura] : []);
    await conferirHistoricoDosFatos(tx, [animal.id]);
    expect(db.tentativaReprodutiva.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tipo: "COBERTURA", status: "VALIDO", touroId: { in: [animal.id] } },
    }));
    db.localizacaoAnimal.findMany.mockResolvedValue([{ ...local, propriedadeId: 2 }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
  });
  it("considera na baixa e na transferência as doses válidas, confirmadas ou em revisão e exclui o descarte", async () => {
    db.aplicacaoProduto.count.mockResolvedValue(1);
    await expect(conferirFatosNaBaixa(tx, animal.id, data)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(db.aplicacaoProduto.count).toHaveBeenCalledWith({ where: { animalId: animal.id, ...evidencia, data: { gt: data } } });
    db.aplicacaoProduto.findMany.mockResolvedValue([{ animalId: animal.id, propriedadeId: 2, data, origem: "MANUAL" }]);
    await expect(conferirHistoricoDosFatos(tx, [animal.id])).rejects.toThrow(/sítio de fatos/);
    expect(db.aplicacaoProduto.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { animalId: { in: [animal.id] }, ...evidencia } }));
  });
});
