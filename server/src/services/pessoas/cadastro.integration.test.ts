import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import XLSX from "xlsx";
import { prisma } from "../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import { adicionarRemuneracao, adicionarVinculo, buscarPessoa, cadastrarPessoa, editarVinculo } from "./cadastro.js";
import { confirmarImportacao, preverImportacao } from "./importacao.js";
import { confirmarImportacaoSchema } from "./schemas.js";

const habilitado = process.env.FINANCE_DB_INTEGRATION === "1";
const sitios: number[] = [];
const autores: number[] = [];
const parceiros: string[] = [];

async function criarContexto() {
  exigirBancoIntegracaoPecuaria();
  const sufixo = randomUUID();
  const { id: propriedadeId } = await prisma.propriedade.create({ data: { nome: `Sítio sintético Pessoas ${sufixo}` } });
  sitios.push(propriedadeId);
  const { id: autorId } = await prisma.usuario.create({ data: {
    nome: "Autor sintético Pessoas", email: `${sufixo}@example.invalid`, papel: "personalizado",
    areas: ["financeiro"], abas: ["pessoas"], flags: ["lancar", "verValores", "verSalarios"], status: "ATIVO",
  } });
  autores.push(autorId);
  return { propriedadeId, autorId, sufixo };
}

afterEach(async () => {
  if (!sitios.length) return;
  const propriedadeId = { in: [...sitios] };
  const vinculos = await prisma.vinculoFuncionario.findMany({ where: { propriedadeId }, select: { id: true, funcionarioId: true } });
  await prisma.$transaction([
    prisma.registroPessoas.deleteMany({ where: { propriedadeId } }),
    prisma.remuneracaoFuncionario.deleteMany({ where: { vinculoId: { in: vinculos.map(v => v.id) } } }),
    prisma.vinculoFuncionario.deleteMany({ where: { propriedadeId } }),
    prisma.funcionario.deleteMany({ where: { id: { in: vinculos.map(v => v.funcionarioId) } } }),
    prisma.auditoriaFinanceira.deleteMany({ where: { entidade: "Parceiro", entidadeId: { in: [...parceiros] } } }),
    prisma.parceiro.deleteMany({ where: { id: { in: [...parceiros] } } }),
    prisma.usuario.deleteMany({ where: { id: { in: [...autores] } } }),
    prisma.propriedade.deleteMany({ where: { id: propriedadeId } }),
  ]);
  sitios.length = 0;
  autores.length = 0;
  parceiros.length = 0;
});

function arquivoPessoa(nome: string, admissao: string, valor: number) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([
    ["Nome", "Admissão", "Salário-base"], [nome, admissao, valor],
  ]), "Pessoas fictícias");
  return new Uint8Array(XLSX.write(pasta, { type: "array", bookType: "xlsx" }));
}

describe.runIf(habilitado)("Pessoas com PostgreSQL", () => {
  it("cria um único colaborador com contato e restringe os dados à ficha autorizada", async () => {
    const { propriedadeId, autorId, sufixo } = await criarContexto();
    const entrada = { nome: "Pessoa " + sufixo, admissao: "2026-12-01", chave: randomUUID(),
      cadastro: { telefone: "32999999999", telefoneWhatsapp: true, cidade: "Juiz de Fora", cep: "36000000" } };
    const pessoa = await cadastrarPessoa({ propriedadeId, autorId }, entrada, true);
    parceiros.push(pessoa.parceiroId!);
    const repetida = await cadastrarPessoa({ propriedadeId, autorId }, entrada, true);
    expect(repetida.id).toBe(pessoa.id);
    expect(repetida.vinculos).toHaveLength(1);
    expect(await prisma.parceiro.count({ where: { nome: entrada.nome, tipo: "FUNCIONARIO" } })).toBe(1);
    expect(await buscarPessoa(pessoa.id, propriedadeId, true)).not.toHaveProperty("cadastro");
    expect(await buscarPessoa(pessoa.id, propriedadeId, false, false, true)).toMatchObject({ cadastro: entrada.cadastro });
  }, 30_000);

  it("conserva vigências, acesso por sítio, alteração do vínculo e reenvio idempotente", async () => {
    const { propriedadeId, autorId, sufixo } = await criarContexto();
    const contexto = { propriedadeId, autorId };
    const outro = await criarContexto();
    const entrada = { nome: `Funcionária sintética ${sufixo}`, funcao: "Ordenha", admissao: "2026-02-01",
      valor: "2300.00", unidade: "MES" as const, chave: randomUUID() };
    const [pessoa, reenvio] = await Promise.all([
      cadastrarPessoa(contexto, entrada, true), cadastrarPessoa(contexto, entrada, true),
    ]);
    expect(pessoa.id).toBe(reenvio.id);
    expect(await buscarPessoa(pessoa.id, propriedadeId, false)).toMatchObject({ vinculos: [{ remuneracoes: null }] });
    await expect(buscarPessoa(pessoa.id, outro.propriedadeId, true)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    const vinculoId = pessoa.vinculos[0].id;
    await adicionarRemuneracao(contexto, pessoa.id, vinculoId, { chave: randomUUID(), inicio: "2026-05-01", valor: "2700.00", unidade: "MES" });
    const atualizada = await adicionarRemuneracao(contexto, pessoa.id, vinculoId, { chave: randomUUID(), inicio: "2026-03-01", valor: "2400.00", unidade: "MES" });
    expect(atualizada.vinculos[0].remuneracoes).toMatchObject([
      { inicio: "2026-05-01", fim: null, valor: "2700.00" },
      { inicio: "2026-03-01", fim: "2026-04-30", valor: "2400.00" },
      { inicio: "2026-02-01", fim: "2026-02-28", valor: "2300.00" },
    ]);
    await expect(editarVinculo(contexto, pessoa.id, vinculoId, { saida: "2026-04-30", anterior: { saida: null } }, false))
      .rejects.toMatchObject({ code: "CONFLITO" });
    await editarVinculo(contexto, pessoa.id, vinculoId, { saida: "2026-08-01", anterior: { saida: null } }, false);
    await expect(editarVinculo(contexto, pessoa.id, vinculoId, { saida: "2026-08-03", anterior: { saida: null } }, false))
      .rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("enquanto você editava") });
    const resposta = await editarVinculo(contexto, pessoa.id, vinculoId, { funcao: "Manejo", anterior: { funcao: "Ordenha" } }, false);
    expect(resposta.vinculos[0]).toMatchObject({ funcao: "Manejo", saida: "2026-08-01" });
    await expect(adicionarVinculo(contexto, pessoa.id, { admissao: "2026-08-01", chave: randomUUID() }, true))
      .rejects.toMatchObject({ code: "CONFLITO" });
    const readmitida = await adicionarVinculo(contexto, pessoa.id, { admissao: "2026-08-02", chave: randomUUID() }, true);
    expect(readmitida.vinculos).toMatchObject([
      { admissao: "2026-08-02", saida: null },
      { id: vinculoId, admissao: "2026-02-01", saida: "2026-08-01" },
    ]);
  }, 30_000);

  it("vincula parceiro por confirmação, preserva salário na carga repetida e nunca lança caixa", async () => {
    const { propriedadeId, autorId, sufixo } = await criarContexto();
    const contexto = { propriedadeId, autorId };
    const nome = `Parceiro fictício ${sufixo}`;
    const parceiro = await prisma.parceiro.create({ data: { nome, tipo: "FUNCIONARIO" } });
    parceiros.push(parceiro.id);
    const previa = await preverImportacao(contexto, arquivoPessoa(nome, "2026-01-15", 2200));
    expect(previa.linhas[0].sugestoes).toMatchObject([{ parceiroId: parceiro.id, funcionarioId: null }]);
    const primeira = confirmarImportacaoSchema.parse({
      chave: randomUUID(), linhas: [{ ...previa.linhas[0], decisao: "VINCULAR", parceiroId: parceiro.id }],
    });
    for (const resultado of await Promise.all([confirmarImportacao(contexto, primeira), confirmarImportacao(contexto, primeira)])) {
      expect(resultado).toEqual({ criados: 0, vinculados: 1, ignorados: 0 });
    }
    const novaPrevia = await preverImportacao(contexto, arquivoPessoa(nome, "2026-01-15", 2280));
    const linha = novaPrevia.linhas[0];
    const funcionarioId = linha.sugestoes[0].funcionarioId!;
    expect(linha.avisos).toEqual([expect.stringContaining("será preservado")]);
    const segunda = confirmarImportacaoSchema.parse({
      chave: randomUUID(), linhas: [{ ...linha, decisao: "VINCULAR", funcionarioId }],
    });
    await expect(confirmarImportacao(contexto, { ...segunda, linhas: [{ ...segunda.linhas[0], valor: "2281.00" }] }))
      .rejects.toMatchObject({ code: "CONFLITO" });
    await confirmarImportacao(contexto, segunda);
    expect(await buscarPessoa(funcionarioId, propriedadeId, true)).toMatchObject({
      parceiroId: parceiro.id,
      vinculos: [{ admissao: "2026-01-15", remuneracoes: [{ valor: "2200.00" }] }],
    });
    expect(await prisma.operacao.count({ where: { propriedadeId } })).toBe(0);
    expect(await prisma.transacaoFinanceira.count({ where: { propriedadeId } })).toBe(0);
  }, 30_000);

  it("sugere o cadastro pelo nome do parceiro vinculado e impede duplicação por abreviação", async () => {
    const { propriedadeId, autorId, sufixo } = await criarContexto();
    const contexto = { propriedadeId, autorId };
    const sobrenome = `Silva${sufixo.split("-")[0]}`;
    const nome = `Amália Maria ${sobrenome}`;
    const parceiro = await prisma.parceiro.create({ data: { nome, tipo: "FUNCIONARIO" } });
    parceiros.push(parceiro.id);
    const pessoa = await cadastrarPessoa(contexto, {
      nome: "Apelido antigo", parceiroId: parceiro.id, admissao: "2026-01-15", chave: randomUUID(),
    }, true);
    const previa = await preverImportacao(contexto, arquivoPessoa(`A. ${sobrenome}`, "2026-01-15", 2200));
    const linha = previa.linhas[0];
    expect(linha).toMatchObject({ podeCriar: false, decisaoSugerida: null, sugestoes: [
      { funcionarioId: pessoa.id, parceiroId: parceiro.id, nome: "Apelido antigo" },
    ] });
    const criar = confirmarImportacaoSchema.parse({
      chave: randomUUID(), linhas: [{ ...linha, decisao: "CRIAR" }],
    });
    await expect(confirmarImportacao(contexto, criar)).rejects.toMatchObject({ code: "CONFLITO" });
    const vincular = confirmarImportacaoSchema.parse({
      chave: randomUUID(), linhas: [{ ...linha, decisao: "VINCULAR", funcionarioId: pessoa.id }],
    });
    await expect(confirmarImportacao(contexto, vincular)).resolves.toMatchObject({ vinculados: 1 });
    expect(await prisma.vinculoFuncionario.count({ where: { propriedadeId } })).toBe(1);
  }, 30_000);
});
