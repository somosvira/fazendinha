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
