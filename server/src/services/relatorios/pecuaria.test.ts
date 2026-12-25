import { dataDocumentada } from "./pecuaria-documentos.js";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../auth/sessao.js";
import { consultarRelatoriosSanidadeLeite } from "../pecuaria/relatorios/sanidade-leite.js";
import { camposFiltroRelatorio } from "../pecuaria/relatorios/filtros.js";
import { calcularGanhos } from "./pecuaria-animais.js";
import originais from "./pecuaria-catalogo.json";
import { resumirLactacao } from "./pecuaria-leite.js";
import { cobre } from "./pecuaria-rebanho.js";
import { provedorPecuaria } from "./pecuaria.js";
import type { Contexto, Linha } from "./tipos.js";

const db = vi.hoisted(() => ({
  busca: vi.fn(),
  auditoriaPecuaria: { findMany: vi.fn() },
  animal: { findMany: vi.fn() },
  controleHistoricoLeite: { findMany: vi.fn() },
  medicaoLeite: { findMany: vi.fn() },
  tarefaProtocolo: { findMany: vi.fn() },
  ocorrenciaSanitaria: { findMany: vi.fn() },
  tentativaReprodutiva: { findMany: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: db }));
vi.mock("../pecuaria/rebanho/busca.js", () => ({ consultarBusca: db.busca }));
const usuario: UsuarioContexto = {
  id: 1,
  nome: "Leitura",
  email: "leitura@example.org",
  papel: "gestor",
  dono: false,
  areas: ["pecuaria", "financeiro"],
  abas: ["relatorio"],
  status: "ATIVO",
  flags: ["verValores"],
};
const q: Contexto = { usuario, inicio: "2026-01-01", fim: "2026-01-31", limite: 500, propriedadeId: 1 };

describe("Catálogo de Pecuária", () => {
  it("mantém o catálogo gerado sincronizado com a definição da interface", () => {
    const cwd = fileURLToPath(new URL("../../../", import.meta.url));
    execFileSync(
      process.execPath,
      [
        createRequire(import.meta.url).resolve("tsx/cli"),
        "--tsconfig",
        "../client/tsconfig.json",
        "src/services/relatorios/pecuaria-gerar.mjs",
        "--check",
      ],
      { cwd },
    );
  }, 30000);
  it("conserva todos os campos das 34 fontes, sem colunas, chaves ou padrões inválidos", () => {
    const p = provedorPecuaria(usuario);
    expect(originais).toHaveLength(34);
    expect(new Set(p.fontes.map((f) => f.id)).size).toBe(p.fontes.length);
    for (const f of p.fontes) {
      const ids = f.campos.map((c) => c.id);
      expect(new Set(ids).size, f.id).toBe(ids.length);
      expect(f.padrao.length, f.id).toBeGreaterThan(0);
      expect(ids).toEqual(expect.arrayContaining(f.padrao));
      if (f.dataEvento) expect(ids).toContain(f.dataEvento);
      if (f.chaveAnimal) expect(f.chaveAnimal).toBe("animalId");
      expect(
        f.campos.every((c) => c.tipo && c.nome && c.ajuda),
        f.id,
      ).toBe(true);
    }
    for (const s of originais) {
      const atual = p.fontes.find((f) => f.id === s.id)!;
      expect(atual.campos.map((c) => c.id)).toEqual(expect.arrayContaining(s.campos.map((c) => c.id)));
    }
  });
  it.each([usuario, { ...usuario, flags: [] }])(
    "mantém os campos e filtros de cada modelo e variação executáveis",
    (u) => {
      const p = provedorPecuaria(u);
      expect(p.modelos).toHaveLength(29);
      expect(p.modelos.flatMap((m) => m.variacoes ?? [])).toHaveLength(6);
      for (const m of p.modelos)
        for (const v of [undefined, ...(m.variacoes ?? [])]) {
          const campos = v?.campos ?? m.campos;
          for (const filtro of [...(m.filtros ?? []), ...(v?.filtro ? [v.filtro] : [])])
            expect(campos, m.nome).toContain(filtro.campo);
          if (v?.ordenar) expect(campos).toContain(v.ordenar);
          for (const k of campos) {
            const [id, c] = k.includes(".") ? k.split(".") : [m.fonte, k];
            const f = p.fontes.find((f) => f.id === id)!;
            expect(
              f.campos.map((c) => c.id),
              m.nome,
            ).toContain(c);
            if (m.fonte !== id) expect(f.chaveAnimal).toBe("animalId");
          }
        }
    },
  );
  it("revalida área, identidade, sítio e acesso a valores a cada leitura", async () => {
    for (const u of [
      { ...usuario, id: 0, dono: true },
      { ...usuario, areas: ["financeiro"] },
      { ...usuario, status: "INATIVO" },
    ])
      expect(provedorPecuaria(u).fontes).toEqual([]);
    const p = provedorPecuaria(usuario);
    const restrito = { ...usuario, areas: ["pecuaria"] };
    const semValores = provedorPecuaria(restrito);
    for (const s of originais) {
      const atual = semValores.fontes.find((f) => f.id === s.id)!;
      const ocultos = camposFiltroRelatorio(s.id, true)
        .filter((c) => c.monetario)
        .map((c) => c.id);
      expect(atual.campos.some((c) => ocultos.includes(c.id) || c.unidade === "R$")).toBe(false);
      expect(atual.padrao.some((c) => ocultos.includes(c))).toBe(false);
    }
    await expect(p.consultar("custos", { ...q, usuario: restrito }, ["valor"])).rejects.toMatchObject({
      status: 403,
    });
    await expect(semValores.consultar("custos", { ...q, usuario: restrito }, ["valor"])).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      p.consultar("animais", { ...q, usuario: { ...usuario, id: 5 } }, ["animal"]),
    ).rejects.toMatchObject({ status: 403 });
    await expect(p.consultar("controles", { ...q, propriedadeId: 0 }, ["litros"])).rejects.toMatchObject({
      status: 422,
    });
    await expect(p.consultar("ordenhas", { ...q, animalId: "a" }, ["total"])).rejects.toMatchObject({
      status: 422,
    });
    await expect(p.consultar("exames", { ...q, loteId: "l" }, ["data"])).rejects.toMatchObject({ status: 422 });
  });
  it("impede recuperar o UUID da origem do custo sem acesso financeiro", async () => {
    for (const u of [
      { ...usuario, flags: [] },
      { ...usuario, areas: ["pecuaria"] },
    ]) {
      const p = provedorPecuaria(u);
      for (const [fonte, campo] of [
        ["custos", "id"],
        ["custos", "origemId"],
        ["tentativas", "movimentoEstoqueId"],
        ["aplicacoes", "movimentoEstoqueId"],
      ]) {
        expect(p.fontes.find((f) => f.id === fonte)!.campos.map((c) => c.id)).not.toContain(campo);
        await expect(p.consultar(fonte, { ...q, usuario: u }, [campo])).rejects.toMatchObject({ status: 403 });
      }
    }
  });
  it("sinaliza os recortes por lote aceitos pelo provedor", () => {
    const p = provedorPecuaria(usuario);
    expect(p.fontes.find((f) => f.id === "animais")?.aceitaLote).toBe(true);
    expect(p.fontes.find((f) => f.id === "exames")?.aceitaLote).toBe(false);
  });
  it("evita carregar o histórico de peso quando a busca já ultrapassa o limite", async () => {
    db.busca.mockResolvedValueOnce({ total: 2, itens: [{ id: "a" }, { id: "b" }] });
    const consultas = db.animal.findMany.mock.calls.length;
    const r = await provedorPecuaria(usuario).consultar("peso", { ...q, limite: 1 }, ["gmd30"]);
    expect(r).toMatchObject({ total: 2, linhas: [] });
    expect(db.animal.findMany).toHaveBeenCalledTimes(consultas);
  });
  it.each(["animais", "peso"])(
    "acompanha o histórico do animal transferido em %s, respeitando o corte e a janela de 30 dias",
    async (fonte) => {
      const pesagem = (data: string, peso: number, propriedadeId: number) => ({
        data: new Date(data),
        pesoKg: { toNumber: () => peso },
        propriedadeId,
        precisao: "MEDIDO",
        contextoHistorico: "INTERNO",
      });
      db.busca.mockResolvedValueOnce({
        total: 1,
        itens: [
          {
            id: "a",
            brinco: "07",
            noLocalDesde: "2026-01-20",
            valores: { weightDays: 6 },
            ultimoPeso: { kg: 420, data: "2026-01-25" },
            gmdRecente: 2,
          },
        ],
      });
      const pesagens = [
        pesagem("2026-02-01", 430, 1),
        pesagem("2026-01-25", 420, 1),
        { ...pesagem("2026-01-21", 410, 1), precisao: "ESTIMADO" },
        pesagem("2026-01-15", 400, 2),
        pesagem("2025-12-26", 330, 2),
      ];
      db.animal.findMany.mockResolvedValueOnce([{ id: "a", criadoEm: new Date(q.inicio), pesagens }]);
      const r = await provedorPecuaria(usuario).consultar(fonte, q, [
        "peso",
        "dataPeso",
        "gmd",
        "gmd30",
        "gmdDesdeEntrada",
        "pesagens30",
      ]);
      expect(db.busca).toHaveBeenCalledWith(
        expect.objectContaining({ somenteAtivos: true, data: q.fim }),
        q.propriedadeId,
      );
      expect(r.linhas[0]).toMatchObject({
        peso: 420,
        dataPeso: "2026-01-25",
        gmd: 2,
        gmd30: 2,
        gmdDesdeEntrada: 3,
        pesagens30: 2,
      });
      expect(r.avisos?.join(" ")).toContain("sítios anteriores");
    },
  );
  it("preserva a chave factual sem incluí-la na resposta antiga nem truncar o total", async () => {
    const ocorrencia = {
      id: "o",
      animalId: "a",
      animal: { brinco: "9" },
      inicio: new Date(q.inicio),
      doenca: { nome: "Mastite" },
      status: "VALIDO",
    };
    db.ocorrenciaSanitaria.findMany.mockResolvedValue([ocorrencia]);
    const antigo = await consultarRelatoriosSanidadeLeite({
      ...q,
      pagina: 1,
      porPagina: 1,
      fonte: "ocorrencias",
      podeVerValores: false,
      podeConsultarCustos: false,
    });
    expect(antigo?.linhas[0]).not.toHaveProperty("animalId");
    const p = provedorPecuaria(usuario);
    const atual = await p.consultar("ocorrencias", q, ["animal", "valida"]);
    expect(atual.linhas).toEqual([{ animal: "9", valida: true, animalId: "a", data: q.inicio }]);
    db.ocorrenciaSanitaria.findMany.mockResolvedValue([ocorrencia, ocorrencia]);
    expect((await p.consultar("ocorrencias", { ...q, limite: 1 }, ["doenca"])).total).toBe(2);
  });
});

describe("Regras dos relatórios", () => {
  it("preserva o dia civil do fim da carência, inclusive em doses lançadas sem hora", async () => {
    db.animal.findMany.mockResolvedValueOnce([
      {
        id: "a",
        sexo: "F",
        brinco: "7",
        destinos: [{ aptidao: "LEITE" }],
        aplicacaoProdutos: [
          {
            data: new Date(q.inicio),
            aplicadaEm: null,
            precisaoTemporal: "DIA",
            estadoCarenciaLeite: "INFORMADO",
            estadoCarenciaCarne: "INFORMADO",
            carenciaLeiteHoras: 24,
            carenciaCarneHoras: 0,
          },
        ],
      },
    ]);
    const r = await provedorPecuaria(usuario).consultar("carencias", q, [
      "destino",
      "ate",
      "aproximado",
      "prazoZero",
    ]);
    expect(r.linhas).toMatchObject([
      { destino: "Leite", ate: "2026-01-02", aproximado: true, prazoZero: false },
      { destino: "Carne", ate: "2026-01-01", aproximado: true, prazoZero: true },
    ]);
  });
  it("conta na execução só o vínculo externo que confere com a tentativa atual", async () => {
    const tarefa = (id: string, data: string) => ({
      etapa: { tipo: "APLICACAO", ordem: 1 },
      previstaPara: new Date(q.fim),
      precisaoTemporal: "DIA",
      realizadaEm: new Date(q.inicio),
      tentativas: [],
      vinculos: [],
      execucao: {
        protocolo: { nome: "IATF" },
        id,
        animalId: id,
        rodada: { id: "r", nome: "Rodada", inicioReferencia: new Date(q.inicio), precisaoTemporal: "DIA" },
        tentativasExternas: [
          {
            participacaoId: id,
            propriedadeId: 1,
            tentativa: {
              animalId: id,
              propriedadeId: 1,
              status: "VALIDO",
              tipo: "IA",
              data: new Date(q.fim),
              tarefaId: null,
            },
            snapshot: { propriedadeId: 1, animalId: id, tipo: "IA", data },
          },
        ],
      },
    });
    db.tarefaProtocolo.findMany.mockResolvedValueOnce([
      tarefa("a", q.fim),
      {
        ...tarefa("a", q.fim),
        realizadaEm: null,
        etapa: { tipo: "EXAME", configuracao: { tipo: "AVALIACAO", planoAvaliacao: { tipo: "DIAGNOSTICO" } } },
      },
      { ...tarefa("b", q.inicio), realizadaEm: null },
    ]);
    const r = await provedorPecuaria(usuario).consultar("execucaoIatf", q, [
      "incluidos",
      "vinculados",
      "semVinculo",
      "preparo",
    ]);
    expect(r.linhas).toEqual([{ incluidos: 2, vinculados: 1, semVinculo: 1, preparo: 1 }]);
  });
  it("não atribui a uma nova lactação o volume de um ciclo anterior nos modelos 64 e 1031", async () => {
    const p = provedorPecuaria(usuario);
    for (const id of [64, 1031])
      expect(p.modelos.find((m) => m.id === id)?.campos).toEqual(
        expect.arrayContaining(["dataControleAtual", "litrosControleAtual"]),
      );
    const inicio = "2026-01-15";
    db.busca.mockResolvedValueOnce({
      total: 3,
      itens: ["a", "b", "c"].map((id) => ({ id, sexo: "F", valores: { start: id === "c" ? null : inicio } })),
    });
    const ficha = (id: string, data: string, litros: number, atual: boolean) => ({
      animalId: id,
      animal: { brinco: id },
      unidade: "L",
      total: { toNumber: () => litros },
      inicio: new Date(data),
      fim: new Date(data),
      lactacao: {
        id: id + (atual ? "2" : "1"),
        animalId: id,
        inicio: new Date(atual ? inicio : q.inicio),
        encerradaEm: atual ? null : new Date("2026-01-10"),
      },
    });
    const fichas = [ficha("a", q.inicio, 40, false), ficha("b", inicio, 25, true), ficha("b", q.fim, 20, true)];
    db.controleHistoricoLeite.findMany.mockResolvedValueOnce(fichas).mockResolvedValueOnce(fichas);
    db.medicaoLeite.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const r = await p.consultar("animais", q, ["dataControleAtual", "litrosControleAtual"]);
    expect(db.busca).toHaveBeenCalledWith(
      expect.objectContaining({ colunas: expect.arrayContaining(["start"]) }),
      1,
    );
    expect(r.linhas).toEqual([
      { animalId: "a", dataControleAtual: null, litrosControleAtual: null },
      { animalId: "b", dataControleAtual: q.fim, litrosControleAtual: 20 },
      { animalId: "c", dataControleAtual: null, litrosControleAtual: null },
    ]);
    expect((await p.consultar("controles", q, ["litros"])).linhas).toContainEqual({
      animalId: "a",
      data: q.inicio,
      litros: 40,
    });
  });
  it("projeta apenas fêmeas leiteiras e mantém o balanço entre secagem e parto", async () => {
    const due = "2026-03-05";
    db.busca.mockResolvedValueOnce({
      total: 4,
      itens: [
        { id: "a", sexo: "F", aptidao: "LEITE", valores: { prod: "Lactante", dryPlan: "2026-02-10", due } },
        { id: "b", sexo: "F", aptidao: "CORTE", valores: { due } },
        { id: "c", sexo: "F", aptidao: "LEITE", valores: { prod: "Seca", due } },
        { id: "d", sexo: "F", aptidao: "LEITE", valores: { prod: "Lactante", dryPlan: q.inicio, due } },
      ],
    });
    const r = await provedorPecuaria(usuario).consultar("projecaoLeite", q, [
      "mes",
      "inicio",
      "entradas",
      "secagens",
      "fim",
    ]);
    expect(r.linhas.slice(0, 2)).toEqual([
      { mes: "2026-02", inicio: 2, entradas: 0, secagens: 1, fim: 1 },
      { mes: "2026-03", inicio: 1, entradas: 2, secagens: 0, fim: 3 },
    ]);
    expect(r.linhas.at(-1)).toEqual({ mes: "2027-01", inicio: 3, entradas: 0, secagens: 3, fim: 0 });
    expect(r.avisos?.join(" ")).toContain("sem data futura de secagem");
  });
  it("distingue a transferência no último dia da faixa de uma morte registrada nesse dia", async () => {
    const desde = new Date(q.inicio),
      ate = new Date(q.fim);
    const cria = { dataNascimento: desde, nascimentoEstimado: false, localizacoes: [{ desde, ate }], baixas: [] };
    db.animal.findMany.mockResolvedValueOnce([
      cria,
      { ...cria, baixas: [{ data: ate, tipo: "MORTE" }] },
      {
        ...cria,
        localizacoes: [
          { desde, ate },
          { desde: ate, ate: null },
        ],
      },
    ]);
    const r = await provedorPecuaria(usuario).consultar("sobrevivencia", q, [
      "acompanhados",
      "mortes",
      "incompletos",
      "sobrevivencia",
    ]);
    expect(r.linhas[0]).toEqual({ acompanhados: 2, mortes: 1, incompletos: 1, sobrevivencia: 50 });
  });
  it("confere a chave do documento, o vínculo ao animal e a data antes de mostrar a desmama", () => {
    const registro = { CDANIMAL: "20", DTDESMAMA: "2026-01-20", OBSDESMAMA: "privado" };
    const doc = { tabela: "ANIMAL:DTDESMAMA", chave: "20", fonteSha256: "f".repeat(64), registro };
    expect(dataDocumentada(doc, 20)).toBe("2026-01-20");
    expect(dataDocumentada(doc, 21)).toBeNull();
    expect(dataDocumentada({ ...doc, chave: "9" }, 20)).toBeNull();
    expect(dataDocumentada({ ...doc, registro: { ...registro, DTDESMAMA: "2026-02-31" } }, 20)).toBeNull();
    expect(dataDocumentada({ ...doc, fonteSha256: "" }, 20)).toBeNull();
  });
  it("mantém o registro documental e exclui pesos de outras datas ou sem local comprovado", async () => {
    const depois = {
      tabela: "ANIMAL:DTDESMAMA",
      chave: "20",
      fonteSha256: "f".repeat(64),
      registro: { CDANIMAL: "20", DTDESMAMA: q.fim, OBSDESMAMA: "privado" },
    };
    db.auditoriaPecuaria.findMany.mockResolvedValue([{ id: "d", animalId: "a", depois }]);
    const a = {
      id: "a",
      ideagriId: 20,
      brinco: "09",
      dataNascimento: new Date(q.inicio),
      dataEntrada: new Date(q.inicio),
      localizacoes: [{ propriedadeId: 1, desde: new Date(q.inicio), ate: null }],
      pesagens: [{ data: new Date(q.fim), pesoKg: { toNumber: () => 50 } }],
    };
    db.animal.findMany
      .mockResolvedValueOnce([a])
      .mockResolvedValueOnce([{ ...a, localizacoes: [] }])
      .mockResolvedValueOnce([{ ...a, pesagens: [{ ...a.pesagens[0], data: new Date(q.inicio) }] }]);
    const p = provedorPecuaria(usuario);
    const consultar = () => p.consultar("desmamasDocumentais", q, ["animal", "idade", "peso"]);
    expect((await consultar()).linhas).toEqual([
      { animal: "09", idade: 30, peso: 50, data: q.fim, animalId: "a" },
    ]);
    expect(db.auditoriaPecuaria.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          propriedadeId: 1,
          entidade: "DocumentoIDEAGRI",
          acao: "CONCILIACAO_DOCUMENTAL",
        }),
      }),
    );
    expect((await consultar()).linhas[0].peso).toBeNull();
    expect((await consultar()).linhas[0].peso).toBeNull();
  });
  it("usa o par de datas distintas e apenas o peso elegível do mesmo animal", () => {
    const linha = (dia: string, peso: number, animalId = "a", precisao = "MEDIDO"): Linha => ({
      data: "2026-01-" + dia,
      peso,
      animalId,
      precisao,
    });
    const serie = [linha("11", 110), linha("06", 200, "b"), linha("10", 150, "a", "ESTIMADO"), linha("01", 100)];
    calcularGanhos(serie);
    expect(serie[0]).toMatchObject({ gmd: 1, dataAnterior: "2026-01-01", pesoAnterior: 100 });
    expect(serie.slice(1).every((l) => l.gmd == null)).toBe(true);
  });
  it("calcula Levatti usando o intervalo real e recusa séries incompatíveis", () => {
    const a = { data: "2026-01-01", litros: 26, origem: "A" },
      b = { data: "2026-02-01", litros: 24, origem: "A" };
    expect(resumirLactacao([b, a]).persistencia).toBeCloseTo(92.56, 2);
    expect(resumirLactacao([a])).toMatchObject({ pares: 0, persistencia: null });
    expect(resumirLactacao([a, { ...b, origem: "B" }]).persistencia).toBeNull();
    expect(resumirLactacao([a, { ...b, litros: 0 }]).persistencia).toBeNull();
  });
  it("distingue transferência de sítio de mudança de lote sem interrupção", () => {
    const inicio = new Date(q.inicio),
      fim = new Date(q.fim),
      troca = new Date("2026-01-15");
    expect(
      cobre(
        [
          { desde: inicio, ate: troca },
          { desde: troca, ate: null },
        ],
        inicio,
        fim,
      ),
    ).toBe(true);
    expect(
      cobre(
        [
          { desde: inicio, ate: troca },
          { desde: fim, ate: null },
        ],
        inicio,
        fim,
      ),
    ).toBe(false);
  });
  it("não trata falta de diagnóstico nem conflito como resultado reprodutivo", async () => {
    const base = {
      animalId: "a",
      tipo: "IA",
      status: "VALIDO",
      data: new Date(q.inicio),
      Animal_TentativaReprodutiva_animalIdToAnimal: { brinco: "001" },
      GenitorExterno: { id: "t", nome: "Touro" },
      tarefa: {
        execucao: {
          animalId: "a",
          propriedadeId: 1,
          protocolo: { id: "p", nome: "Protocolo", versao: 2, tipo: "REPRODUTIVO" },
        },
      },
      vinculosProtocolo: [],
      participacoesExplicitas: [],
    };
    const ia = (...valores: string[]) => ({
      ...base,
      InterpretacaoReprodutiva: valores.map((valor) => ({
        exame: { animalId: "a", data: new Date(q.fim), resultados: [{ valor }] },
      })),
    });
    db.tentativaReprodutiva.findMany.mockResolvedValue([
      ia(),
      ia("POSITIVO"),
      ia("NEGATIVO"),
      ia("POSITIVO", "NEGATIVO"),
      { ...ia("POSITIVO"), tarefa: null },
    ]);
    const r = await provedorPecuaria(usuario).consultar("concepcaoProtocolo", q, [
      "taxa",
      "abertas",
      "denominador",
    ]);
    expect(r.linhas).toEqual([{ taxa: 50, abertas: 2, denominador: 2 }]);
  });
});
