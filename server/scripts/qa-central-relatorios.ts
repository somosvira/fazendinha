// Exercício completo do contrato HTTP (Hono + Prisma + definição usada pelo cliente).
// Uso, pré-condições e escopo de escrita em docs/relatorios.md.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { gerarExcel } from "../../client/src/relatorios/excel.js";
import { gerarPdf } from "../../client/src/relatorios/pdf.js";
import { app } from "../src/app.js";
import { env } from "../src/env.js";
import { prisma } from "../src/db.js";
import { aplicarPreset } from "../src/services/auth/papeis.js";
import { criarSessao } from "../src/services/auth/sessao.js";
import { hashSenha } from "../src/services/auth/hash.js";
import {
  definicaoModelo,
  secao,
  vazio,
  type Catalogo,
  type Definicao,
  type Resultado,
  type Tabela,
} from "../../client/src/relatorios/dados.js";

const banco = new URL(env.DATABASE_URL);
assert.equal(env.NODE_ENV, "test");
assert.equal(banco.hostname, "127.0.0.1");
assert.equal(banco.pathname, "/fazendinha_seedatev3");
assert.equal(banco.search, "");
const ids: number[] = [];
const tag = "qa-relatorios-" + randomUUID();
const ano = Number(process.argv[2] ?? new Date().getFullYear());
assert.ok(Number.isInteger(ano) && ano >= 2000 && ano <= 2100);
const periodo = { inicio: ano + "-01-01", fim: ano + "-12-31", dias: undefined };
async function conta(restrita = false) {
  const perfil = aplicarPreset("proprietario");
  const u = await prisma.usuario.create({
    data: {
      ...perfil,
      nome: "QA da central",
      status: "ATIVO",
      papel: "proprietario",
      dono: false,
      ...(restrita ? { areas: ["pecuaria"], abas: [], flags: [] } : {}),
      email: tag + "-" + ids.length + "@example.test",
      senhaHash: hashSenha(randomUUID()),
    },
  });
  ids.push(u.id);
  return { id: u.id, token: await criarSessao(u.id, tag) };
}
type Conta = Awaited<ReturnType<typeof conta>>;
let requisicoes = 0;
async function pedir<T>(
  u: Conta,
  sitio: number | null,
  rota: string,
  body?: unknown,
  status = 200,
  method = body ? "POST" : "GET",
  extras: Record<string, string> = {},
): Promise<T> {
  const r = await app.request("/api/relatorios/" + rota, {
    method,
    headers: {
      Authorization: "Bearer " + u.token,
      "X-Relatorio-Usuario": String(u.id),
      ...(sitio ? { "X-Propriedade-Id": String(sitio) } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...extras,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  requisicoes++;
  const v = (await r.json()) as T & { error?: string };
  assert.equal(r.status, status, method + " " + rota + " HTTP " + r.status + " " + (v.error ?? ""));
  assert.match(r.headers.get("Cache-Control") ?? "", /no-store/);
  return v;
}
const catalogo = (u: Conta, id: number | null) => pedir<Catalogo>(u, id, "catalogo");
async function validarCatalogo(u: Conta, id: number) {
  const c = await catalogo(u, id);
  assert.equal(c.propriedadeId, id);
  const definicoes = c.modelos.flatMap((m) => [
    definicaoModelo(m),
    ...(m.variacoes ?? []).map((v) => definicaoModelo(m, v)),
  ]);
  let comDados = 0,
    campos = 0;
  for (const d of [
    ...definicoes,
    ...c.fontes.map((f) => ({
      ...vazio(),
      nome: f.nome,
      secoes: [
        secao(
          f,
          f.campos.map((k) => k.id),
        ),
      ],
    })),
  ]) {
    const s = d.secoes[0];
    try {
      const {
        tabelas: [t],
      } = await pedir<{ tabelas: Tabela[] }>(u, id, "consulta", { definicao: { ...d, ...periodo }, porPagina: 3 });
      assert.equal(t.linhas.length, Math.min(3, t.total));
      assert.ok(t.linhas.every((r) => r.length === s.colunas.length));
      if (t.total) comDados++;
      if (!d.modelo) campos += s.colunas.length;
    } catch (erro) {
      throw new Error("Falha em " + s.fonte + " / " + (d.modelo ?? "todos os campos"), { cause: erro });
    }
  }
  console.log(
    "CATALOGO",
    JSON.stringify({ id, modelosVariacoes: definicoes.length, fontes: c.fontes.length, campos, comDados }),
  );
  return c;
}
async function fluxo() {
  const [info] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database()::text as db`;
  assert.equal(info.db, "fazendinha_seedatev3");
  const autor = await conta(),
    leitor = await conta(),
    restrito = await conta(true);
  const todos = await catalogo(autor, null);
  const [principal, outro] = todos.sitios;
  assert.ok(principal && outro, "É preciso ter dois sítios ativos para validar o isolamento.");
  const id = principal.id;
  const c = await validarCatalogo(autor, id);
  const limitados = await catalogo(restrito, id);
  assert.equal(limitados.podeExportar, false);
  assert.ok(!limitados.fontes.some((f) => f.id.startsWith("fin-") || f.id.startsWith("adm-")));
  const fonte = (nome: string) => {
    const f = c.fontes.find((f) => f.id === nome);
    assert.ok(f, nome);
    return f;
  };
  const animais = secao(fonte("animais"), ["animal", "categoria"]);
  assert.equal(animais.colunas.length, 2);
  animais.graficos = [{ tipo: "coluna", eixo: 1, valores: [0], calculo: "contagem" }];
  const d: Definicao = { ...vazio(), ...periodo, nome: tag, secoes: [animais, secao(fonte("adm-papeis"))] };
  const consulta = { definicao: d, porPagina: 1 };
  const { tabelas } = await pedir<{ tabelas: Tabela[] }>(autor, id, "consulta", consulta);
  assert.ok(tabelas[0].total > 1, "Selecione um ano com animais no principal.");
  assert.equal(tabelas[0].linhas.length, 1);
  assert.ok(tabelas[0].graficos?.[0].pontos.length);
  const cruzado = structuredClone(d);
  cruzado.secoes[0].colunas.push({ fonte: "pesagens", campo: "peso", agregacao: "ultimo" });
  cruzado.secoes.push(secao(fonte("est-saldos")));
  const misto = await pedir<{ tabelas: Tabela[] }>(autor, id, "consulta", { definicao: cruzado, porPagina: 2 });
  assert.equal(misto.tabelas.length, 3);
  assert.equal(misto.tabelas[0].total, tabelas[0].total);
  assert.equal(misto.tabelas[0].linhas[0].length, 3);
  const geral = await pedir<{ tabelas: Tabela[] }>(autor, null, "consulta", consulta);
  assert.equal(geral.tabelas.length, todos.sitios.length * 2);
  assert.equal(geral.tabelas.filter((t) => t.fazenda && t.total > 0).length, 1);
  await pedir(restrito, id, "consulta", consulta, 403);
  await pedir(autor, id, "consulta", consulta, 409, "POST", { "X-Relatorio-Sitios": String(outro.id) });
  const criar = { definicao: d, solicitacao: randomUUID() };
  await pedir(autor, null, "modelos", criar, 422);
  type Versao = { id: string; versao: number };
  const salvar = () => pedir<Versao>(autor, id, "modelos", criar, 201);
  const [a, b] = await Promise.all([salvar(), salvar()]);
  assert.equal(a.id, b.id);
  const url = "modelos/" + a.id;
  const encontrar = async (u: Conta, site: number) =>
    (await pedir<Catalogo>(u, site, "catalogo?incluir=" + a.id)).salvos.find((x) => x.id === a.id);
  assert.equal((await encontrar(autor, id))?.compartilhado, false);
  assert.ok(!(await encontrar(leitor, id)));
  const editar = { definicao: d, versao: a.versao, compartilhado: true };
  const nova = await pedir<Versao>(autor, id, url, editar, 200, "PUT");
  assert.equal((await encontrar(leitor, id))?.proprio, false);
  assert.ok(!(await encontrar(restrito, id)));
  assert.ok(!(await encontrar(autor, outro.id)));
  await pedir(autor, id, url, editar, 409, "PUT");
  await pedir(leitor, id, url, { ...editar, versao: nova.versao }, 409, "PUT");
  await pedir(leitor, id, url + "?versao=" + nova.versao, undefined, 409, "DELETE");
  const pedido = { definicao: d, solicitacao: randomUUID() };
  await pedir(restrito, id, "emissoes", { ...pedido, definicao: { ...d, secoes: [animais] } }, 403);
  const emitir = () => pedir<Resultado>(autor, id, "emissoes", pedido, 201);
  const [e, repetida] = await Promise.all([emitir(), emitir()]);
  assert.equal(e.id, repetida.id);
  const xlsx = gerarExcel(c, e);
  assert.equal(Buffer.from(xlsx.subarray(0, 2)).toString(), "PK");
  const pdf = gerarPdf(c, e);
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString(), "%PDF-");
  console.log("ARQUIVOS", JSON.stringify({ xlsx: xlsx.length, pdf: pdf.length }));
  assert.equal(e.tabelas[0].linhas.length, tabelas[0].total);
  assert.ok(JSON.stringify(e.tabelas[0].graficos) === JSON.stringify(repetida.tabelas[0].graficos));
  assert.deepEqual(e.tabelas[0].graficos, tabelas[0].graficos);
  await pedir(autor, id, "emissoes", { ...pedido, definicao: { ...d, nome: "Outra versão" } }, 409);
  const historico = "emissoes/" + e.id;
  await pedir(leitor, id, historico, undefined, 404);
  await pedir(autor, outro.id, historico, undefined, 404);
  await pedir(autor, id, url + "?versao=" + nova.versao, undefined, 200, "DELETE");
  assert.ok(!(await encontrar(leitor, id)));
  assert.equal((await pedir<Resultado>(autor, id, historico)).id, e.id);
  assert.equal((await catalogo(autor, id)).emissoes.length, 1);
  for (const sitio of todos.sitios.slice(1)) await validarCatalogo(autor, sitio.id);
  console.log("RESULTADO", JSON.stringify({ ano, sitios: todos.sitios.length, requisicoes }));
}
try {
  await fluxo();
} finally {
  try {
    const autorId = { in: ids };
    await prisma.$transaction([
      prisma.emissaoRelatorioCentral.deleteMany({ where: { autorId } }),
      prisma.modeloRelatorioCentral.deleteMany({ where: { autorId } }),
      prisma.sessao.deleteMany({ where: { usuarioId: autorId } }),
      prisma.usuario.deleteMany({ where: { id: autorId, email: { startsWith: tag } } }),
    ]);
    assert.equal(await prisma.usuario.count({ where: { id: autorId } }), 0);
    console.log("LIMPEZA", ids.length);
  } finally {
    await prisma.$disconnect();
  }
}
