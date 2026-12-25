import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";
import { consultaAlertasSchema, consultarParticipantes } from "../pecuaria/sanidade/alertas/consulta-alertas.js";
import { consultasVisitas, fontesVisitas } from "./pecuaria-visitas.js";
import { provedorPecuaria } from "./pecuaria.js";
import type { Contexto } from "./tipos.js";

const banco = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  participanteVisita: { findMany: vi.fn() },
  avaliacaoAlertas: { findUnique: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: banco }));

const q: Contexto = {
  usuario: {
    id: 7,
    nome: "Teste",
    status: "ATIVO",
    email: "",
    dono: false,
    papel: "consulta",
    areas: ["pecuaria"],
    abas: [],
    flags: ["pecuariaSomenteLeitura"],
  },
  propriedadeId: 5,
  limite: 40,
  inicio: "2026-11-01",
  fim: "2026-11-30",
};
const visita = {
  nome: "Visita A",
  data: new Date("2026-11-05"),
  responsavel: null,
  status: "ENCERRADA",
  encerradaEm: new Date("2026-11-06T01:20:00Z"),
};
const totais = { participacoes: 2, confirmados: 1, pendentes: 0, naoAtendidos: 1, adiados: 0, regularizacoes: 0 };
const atividade = { atividade: "Diagnóstico", ordem: 2, tipo: "AVALIACAO_REPRODUTIVA", extra: false };
beforeEach(() => {
  vi.resetAllMocks();
});

describe("Visitas e alertas no catálogo de Pecuária", () => {
  it("autoriza a consulta pessoal de Pecuária e rejeita área revogada ou campos internos", async () => {
    const p = provedorPecuaria(q.usuario);
    const semArea = { ...q, usuario: { ...q.usuario, areas: ["financeiro"] } };
    for (const f of fontesVisitas) {
      const fonte = p.fontes.find((v) => v.id === f.id);
      expect(fonte?.campos).toEqual(f.campos);
      expect(f.campos.every((c) => c.unidade !== "R$")).toBe(true);
      await expect(p.consultar(f.id, semArea, f.padrao)).rejects.toMatchObject({ status: 403 });
      await expect(p.consultar(f.id, q, ["snapshot"])).rejects.toMatchObject({ status: 403 });
    }
    expect(banco.$queryRaw).not.toHaveBeenCalled();
    expect(banco.participanteVisita.findMany).not.toHaveBeenCalled();
  });

  it("preserva visitas vazias, distingue animais de participações e aplica data civil ao encerramento", async () => {
    banco.$queryRaw.mockResolvedValueOnce([{ ...visita, ...totais, atividades: 2, animais: 1 }]);
    const resultado = await consultasVisitas("visitas", q);
    expect(resultado.linhas).toEqual([
      {
        data: "2026-11-05",
        visita: "Visita A",
        situacaoVisita: "Encerrada",
        encerramento: "2026-11-05",
        responsavel: null,
        animais: 1,
        atividades: 2,
        ...totais,
      },
    ]);
    const [sql] = banco.$queryRaw.mock.calls[0];
    expect(sql.sql).toContain('LEFT JOIN pecuaria."AtividadeVisita"');
    expect(sql.sql).toContain('COUNT(DISTINCT p."animalId")');
    expect(sql.values).toEqual([q.propriedadeId, q.inicio, q.fim, q.limite + 1]);
  });

  it("separa os totais por atividade da visita", async () => {
    banco.$queryRaw.mockResolvedValueOnce([{ ...visita, ...atividade, ...totais }]);
    const r = await consultasVisitas("atividadesVisita", q);
    expect(r.linhas).toMatchObject([
      { ...totais, atividade: "Diagnóstico", tipo: "Avaliação reprodutiva", extra: false },
    ]);
    expect(r.linhas[0]).not.toHaveProperty("animais");
    const [sql] = banco.$queryRaw.mock.calls[0];
    expect(sql.sql).toMatch(/GROUP BY v\.id\s*, a\.id/);
    expect(sql.sql).not.toMatch(/rascunho|contexto|snapshot/);
  });

  it("usa o sítio da visita, consulta o participante sem rascunhos e mantém o vínculo interno com o animal", async () => {
    const animalId = uid(12);
    banco.participanteVisita.findMany.mockResolvedValue([
      {
        animalId,
        Animal: { brinco: "008", nome: "Lua" },
        status: "PENDENTE",
        ordem: 1,
        regularizacaoPendente: false,
        AtividadeVisita: { ...atividade, nome: "Diagnóstico", VisitaVeterinaria: visita },
        tarefaId: null,
        fatoTipo: null,
        rascunho: { segredo: "Não exibir" },
      },
    ]);
    const r = await provedorPecuaria(q.usuario).consultar("participantesVisita", { ...q, animalId }, [
      "animal",
      "situacao",
      "fato",
    ]);
    expect(r.linhas).toEqual([{ animalId, animal: "008", situacao: "Pendente", fato: null, data: "2026-11-05" }]);
    const [args] = banco.participanteVisita.findMany.mock.calls[0];
    expect(args.where).toEqual({
      animalId,
      AtividadeVisita: {
        VisitaVeterinaria: {
          propriedadeId: q.propriedadeId,
          data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
        },
      },
    });
    expect(args.take).toBe(q.limite + 1);
    expect(JSON.stringify(args.select)).not.toMatch(/rascunho|snapshot|contexto|historicoRegularizacao|Usuario/);
  });

  it("mantém as quatro disposições visíveis, os alertas sem data e os avisos de cobertura", async () => {
    const animalId = uid(12),
      loteId = uid(13);
    banco.avaliacaoAlertas.findUnique.mockResolvedValueOnce({ estado: "FALHA" }).mockResolvedValueOnce(null);
    banco.$queryRaw.mockResolvedValue(
      ["ATENCAO", "PROXIMOS", "PROGRAMADOS", "HISTORICO"].map((disposicao) => ({
        disposicao,
        animalId,
        brinco: "008",
        animalNome: "Lua",
        produtor: "sanidade",
        tipo: "IDADE",
        ciclo: "ABERTO",
        situacaoAtual: "CONFERENCIA_INICIAL",
        dataAtencaoOperacional: null,
        prazo: null,
        dataReferencia: null,
        visivelDesde: null,
        revisao: 1,
        loteNome: "A",
        titulo: "Cuidado",
        motivo: "Idade",
        produtoNome: null,
        resumo: { segredo: "Não exibir" },
      })),
    );
    const r = await provedorPecuaria(q.usuario).consultar("alertas", { ...q, animalId, loteId }, [
      "disposicao",
      "animal",
      "prazo",
    ]);
    expect(r.linhas).toEqual(
      ["Demandam atenção", "Próximos", "Programados / adiados", "Histórico"].map((disposicao) => ({
        disposicao,
        animal: "008",
        animalId,
        atencao: null,
        prazo: null,
      })),
    );
    expect(r.avisos).toEqual([
      expect.stringContaining("Sanidade falhou"),
      expect.stringContaining("Reprodução ainda não"),
    ]);
    const [sql] = banco.$queryRaw.mock.calls[0];
    for (const regra of [
      'a."proprietario"',
      'a."visivelDesde"',
      'nr."convergidaParaId" IS NULL',
      'a."propriedadeId"=',
      'l."propriedadeId"=',
      "THEN 'ATENCAO'",
      "THEN 'PROXIMOS'",
      "THEN 'PROGRAMADOS'",
      "THEN 'HISTORICO'",
      '"disposicao" IS NOT NULL',
    ])
      expect(sql.sql).toContain(regra);
    expect(sql.values).toEqual(expect.arrayContaining([animalId, loteId, q.limite + 1]));
    expect(sql.values.filter((v: unknown) => v === q.propriedadeId)).toHaveLength(2);
    expect(sql.sql).not.toMatch(/snapshotInicial|custo|valor/i);
  });

  it("mantém a consulta comum limitada à aba solicitada e não publica TODAS como filtro da API", async () => {
    expect(consultaAlertasSchema.safeParse({ disposicao: "TODAS" }).success).toBe(false);
    banco.$queryRaw.mockResolvedValue([]);
    await consultarParticipantes(
      q.propriedadeId,
      "grupo",
      consultaAlertasSchema.parse({ disposicao: "HISTORICO" }),
    );
    for (const [sql] of banco.$queryRaw.mock.calls) {
      expect(sql.sql).toContain(`a."ciclo" <> 'ABERTO'`);
      expect(sql.sql).not.toContain('AS "disposicao"');
    }
  });
});
