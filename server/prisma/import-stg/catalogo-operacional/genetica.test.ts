import { randomInt, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { prisma } from "../../../src/db.js";
import { exigirBancoIntegracaoPecuaria } from "../../../src/lib/banco-pecuaria-integration.fixture.js";
import { manifestoGeneticaSchema, type ManifestoGenetica } from "./genetica-manifesto.js";
import { gerarSqlGenetica } from "./genetica-sql.js";

type Dose = Extract<ManifestoGenetica["linhas"][number], { decisao: "DOSE" }>;
type Estado = { codigo: string; estado: string; produto_id: string | null; material_id: string | null; genitor_id: string | null };

function manifesto(linhas: ManifestoGenetica["linhas"], categoriaId: string = randomUUID()): ManifestoGenetica {
  return {
    versao: 1,
    fonte: "IDEAGRI_DADOS777", hashPrevia: "a".repeat(64), hashOrigem: "b".repeat(64),
    autor: "Executor automatizado de teste", usuarioId: null,
    destino: {
      projeto: "projeto-teste", branch: "br-sintetico", endpoint: "ep-sintetico",
      banco: "neondb", tenant: "e".repeat(32), timeline: "f".repeat(32),
      categoriaId, categoriaNome: "Genética de teste",
    },
    linhas,
  };
}

function dose(codigo: number, variante: string, racaId: string, ideagriRacaId: number): Dose {
  return {
    codigo: String(codigo), decisao: "DOSE", motivo: "Composição e apresentação documentadas em teste.",
    evidencias: { origem: "Documento sintético com apóstrofo d'origem" },
    nome: `Sêmen teste ${variante}`, tipoSemen: "SEXADO_FEMEA", materialId: null,
    genitor: {
      cdanimal: codigo, id: null, nome: `Touro teste ${variante}`, codigo: `REG-${variante}`,
      fornecedor: null, identificadores: [`REG-${variante}`, `Touro teste ${variante}`],
      racas: [{ id: racaId, ideagriId: ideagriRacaId, fracao64: 64 }],
    },
  };
}

describe("manifesto do catálogo genético", () => {
  it("preserva a decisão histórica, identifica a origem e rejeita nomes desconhecidos em genitores novos", () => {
    const documentado = dose(2401, "alfa", randomUUID(), 71);
    const historico = {
      codigo: "999999", decisao: "HISTORICO" as const, motivo: "Sentinela aprovada para histórico.",
      evidencias: { cdanimal: "999999", ia: "1" },
      legado: {
        id: randomUUID(), nome: "Marcador histórico sintético", codigo: null, ativo: true, sexo: "M" as const,
        hashVinculo: "b".repeat(64), pedigrees: [randomUUID()], tentativas: [randomUUID()],
      },
    };
    expect(manifestoGeneticaSchema.safeParse(manifesto([documentado, historico])).success).toBe(true);
    expect(manifestoGeneticaSchema.safeParse(manifesto([{ ...documentado, codigo: "999999" }])).success).toBe(false);
    expect(manifestoGeneticaSchema.safeParse(manifesto([
      { ...documentado, genitor: { ...documentado.genitor, nome: "Não informado" } },
    ])).success).toBe(false);
    expect(manifestoGeneticaSchema.safeParse(manifesto([
      { ...documentado, genitor: { ...documentado.genitor, racas: [{ ...documentado.genitor.racas[0], fracao64: 63 }] } },
    ])).success).toBe(false);
    const sql = gerarSqlGenetica(manifesto([documentado, historico]));
    expect(sql.aplicacao[0]).toContain("neon.timeline_id");
    expect(sql.previa).toContain("Documento sintético com apóstrofo d'origem");
  });
});

async function executar(tx: Prisma.TransactionClient, aplicacao: string[]) {
  for (const instrucao of aplicacao.slice(0, -1)) await tx.$executeRawUnsafe(instrucao);
  await tx.$queryRawUnsafe(aplicacao[aplicacao.length - 1]);
}

const ativarCI = process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true"
  && process.env.PECUARIA_DB_INTEGRATION === "1";

describe.runIf(ativarCI)("conciliação genética na base efêmera do CI", () => {
  it("retoma após interrupção, reaproveita a identidade exata e preserva IDs e auditorias na segunda aplicação", async () => {
    exigirBancoIntegracaoPecuaria();
    const identificador = randomInt(700_000_000, 800_000_000);
    const token = randomUUID();
    const rollback = new Error("Desfazer as fixtures genéticas");
    await expect(prisma.$transaction(async (tx) => {
      const categoria = await tx.categoria.create({ data: { nome: `Genética de teste ${token}` } });
      const raca = await tx.raca.create({
        data: { ideagriId: identificador, nome: `Raça de teste ${token}`, sigla: `T${token.slice(0, 5)}` },
      });
      const novo = dose(identificador + 1, `${token} A`, raca.id, identificador);
      const materialExistente = dose(identificador + 2, `${token} B`, raca.id, identificador);
      const g = await tx.genitorExterno.create({
        data: {
          ideagriId: materialExistente.genitor.cdanimal, sexo: "M", nome: materialExistente.genitor.nome,
          codigo: materialExistente.genitor.codigo,
          composicao: { create: { racaId: raca.id, fracao64: 64 } },
        },
      });
      await tx.vinculoImportacaoPecuaria.create({ data: {
        bancoOrigem: "IDEAGRI:FAZENDA:777", tabelaOrigem: "ANIMAL", chaveOrigem: String(g.ideagriId),
        entidadeDestino: "GenitorExterno", destinoId: g.id, hashOrigem: "1".repeat(64),
      } });
      const m = await tx.materialGenetico.create({ data: {
        nome: materialExistente.nome, tipo: "SEMEN", tipoSemen: materialExistente.tipoSemen, touroExternoId: g.id,
      } });
      materialExistente.genitor.id = g.id;
      materialExistente.materialId = m.id;
      const entrada = manifesto([novo, materialExistente], categoria.id);
      entrada.destino.categoriaNome = categoria.nome;
      const sql = gerarSqlGenetica(entrada, "CI");

      const previa = await tx.$queryRawUnsafe<Estado[]>(sql.previa);
      expect(previa.map(row => row.estado)).toEqual(["PRONTO", "PRONTO"]);

      const historicoComMaterial = gerarSqlGenetica({
        ...entrada,
        linhas: [...entrada.linhas, {
          codigo: String(identificador + 3), decisao: "HISTORICO", motivo: "Marcador reservado ao histórico.",
          evidencias: { cdanimal: String(g.ideagriId), ia: "1" },
          legado: {
            id: g.id, nome: g.nome, codigo: g.codigo, sexo: g.sexo, ativo: g.ativo,
            hashVinculo: "1".repeat(64), tentativas: [randomUUID()], pedigrees: [],
          },
        }],
      }, "CI");
      await tx.$executeRawUnsafe("SAVEPOINT antes_do_historico_divergente");
      await expect(executar(tx, historicoComMaterial.aplicacao)).rejects.toThrow("HISTORICO_COM_CADASTRO_OPERACIONAL");
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT antes_do_historico_divergente");
      expect(await tx.produto.count({ where: { categoriaId: categoria.id } })).toBe(0);

      await tx.$executeRawUnsafe("SAVEPOINT antes_do_ensaio");
      await executar(tx, sql.aplicacao);
      expect(await tx.produto.count({ where: { categoriaId: categoria.id } })).toBe(2);
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT antes_do_ensaio");
      expect(await tx.produto.count({ where: { categoriaId: categoria.id } })).toBe(0);
      expect(await tx.genitorExterno.count({ where: { ideagriId: novo.genitor.cdanimal } })).toBe(0);

      await executar(tx, sql.aplicacao);
      const recebido = await tx.$queryRawUnsafe<Estado[]>(sql.recibo);
      expect(recebido.map(row => row.estado)).toEqual(["JA_APLICADO", "JA_APLICADO"]);
      expect(recebido[1]).toMatchObject({ genitor_id: g.id, material_id: m.id });
      expect(await tx.materialGenetico.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ produtoId: null });
      const produtos = recebido.map(row => row.produto_id!);
      expect(await tx.movimentoEstoque.count({ where: { produtoId: { in: produtos } } })).toBe(0);
      expect(await tx.partidaProduto.count({ where: { produtoId: { in: produtos } } })).toBe(0);
      const chaves = produtos.map((_, index) => `IDEAGRI_DADOS777/${entrada.linhas[index].codigo}`);
      const trilha = { entidade: "ImportacaoCatalogoGenetico", entidadeId: { in: chaves }, acao: "CONCILIADO" };
      expect(await tx.auditoriaPecuaria.count({ where: trilha })).toBe(2);

      await tx.$executeRawUnsafe("DROP TABLE pg_temp.previa_carga_genetica, pg_temp.manifesto_carga_genetica");
      await executar(tx, sql.aplicacao);
      expect(await tx.$queryRawUnsafe<Estado[]>(sql.recibo)).toEqual(recebido);
      expect(await tx.auditoriaPecuaria.count({ where: trilha })).toBe(2);
      expect(await tx.auditoriaFinanceira.count({ where: { entidade: "Produto", entidadeId: { in: produtos } } })).toBe(2);
      throw rollback;
    }, { timeout: 45_000 })).rejects.toBe(rollback);
  }, 50_000);
});
