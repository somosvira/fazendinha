import { describe, expect, it } from "vitest";
import { prisma } from "../../db.js";
import { ferramentaConsultaLivre } from "./consulta-livre.js";
import type { ContextoAssistente } from "./tipos.js";

// Roda contra o banco local com a camada "ia" e o papel terrano_ia com login.
describe.skipIf(process.env.IA_DB_INTEGRATION !== "1")("consulta livre no PostgreSQL", () => {
  const ctx = async (usuario: Partial<ContextoAssistente["usuario"]>, todos = false) => {
    const principal = await prisma.propriedade.findFirstOrThrow({ where: { principal: true } });
    return { canal: "app", usuario: { id: 0, dono: false, areas: [], abas: [], flags: [], ...usuario }, propriedadeId: todos ? null : principal.id, nomeEscopo: principal.nome, agora: new Date() } as unknown as ContextoAssistente;
  };
  const rodar = async (sql: string, c: ContextoAssistente) => (await ferramentaConsultaLivre.executar({ sql }, c)).resposta;

  it("lê as visões no recorte do usuário e apaga o escopo no fim", async () => {
    const dono = await ctx({ dono: true });
    expect(await rodar("select count(*) as n from ia.animais where ativo", dono)).toMatch(/\nn\n\d+$/);
    const [{ n }] = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM ia_interno.escopo`;
    expect(Number(n)).toBe(0);
  });

  it("quem não tem a área não vê as linhas dela", async () => {
    const estoque = await ctx({ areas: ["financeiro"] });
    expect(await rodar("select count(*) as n from ia.animais", estoque)).toMatch(/\nn\n0$/);
    expect(await rodar("select count(*) as n from ia.lancamentos", estoque)).toMatch(/\nn\n0$/);
    expect(await rodar("select nome, valor_em_estoque from ia.produtos where valor_em_estoque is not null", estoque)).toMatch(/^Nenhuma linha/);
    const pecuaria = await ctx({ areas: ["pecuaria"], flags: ["verValores"] });
    expect(await rodar("select count(*) as n from ia.parceiros where telefone is not null or email is not null", pecuaria)).toMatch(/\nn\n0$/);
    expect(await rodar("select count(*) as n from ia.tratamentos where custo is not null", pecuaria)).toMatch(/\nn\n0$/);
  });

  it("condição da IA não roda antes do filtro de escopo (security_barrier)", async () => {
    // Sem a barreira, a divisão por zero em linha fora da área estouraria erro e revelaria que ela existe.
    const semFinanceiro = await ctx({ areas: ["pecuaria"] }, true);
    expect(await rodar("select count(*) as n from ia.lancamentos where 1 / (case when valor > 0 then 0 else 1 end) = 1", semFinanceiro)).toMatch(/\nn\n0$/);
  });

  it("não lê tabelas, não escreve e não troca de papel", async () => {
    const dono = await ctx({ dono: true }, true);
    expect(await rodar('select * from public."Usuario"', dono)).toMatch(/^Erro do banco: permission denied/);
    expect(await rodar("select * from ia_interno.escopo", dono)).toMatch(/^Erro do banco: permission denied/);
    expect(await rodar("select set_config('role', 'fazendinha', true)", dono)).toMatch(/^Erro do banco: permission denied/);
    expect(await rodar("with x as (delete from ia.sitios returning 1) select * from x", dono)).toMatch(/^Erro do banco/);
    expect(await rodar("select 1; select 2", dono)).toMatch(/^Erro: Mande uma consulta só/);
  });
});
