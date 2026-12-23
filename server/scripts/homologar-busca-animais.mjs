// Execução local opt-in com tsx. Não imprime identificadores, nomes ou respostas individuais.
import assert from "node:assert/strict";
import { Hono } from "hono";
import { campos } from "../src/services/pecuaria/rebanho/busca-catalogo.ts";
import { hojeFazenda } from "../src/services/pecuaria/rebanho/regras.ts";

const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/fazendinha_seedatev3");
url.searchParams.set("options", "-c default_transaction_read_only=on");
process.env.DATABASE_URL = url.href;
const { prisma } = await import("../src/db.ts");
const { exigeAcessoRebanho } = await import("../src/middleware/permissao.ts");
const { rebanhoRouter } = await import("../src/routes/pecuaria/rebanho.ts");
const prefixo = "/api/pecuaria/rebanho";
const rota = prefixo + "/animais/consulta";
const usuario = {
  id: 1,
  areas: ["pecuaria"],
  abas: [],
  flags: ["pecuariaSomenteLeitura"],
  dono: false,
  status: "ATIVO",
};
const app = new Hono()
  .use("*", async (c, next) => {
    const perfil = c.req.header("perfil");
    if (perfil !== "anonimo") c.set("usuario", perfil === "outro" ? { ...usuario, areas: ["financeiro"] } : usuario);
    return next();
  })
  .use(prefixo + "/*", exigeAcessoRebanho)
  .route(prefixo, rebanhoRouter);

const data = hojeFazenda();
const base = { versao: 1, data, filtros: {}, colunas: [], page: 1, pageSize: 200 };
const erros = [];
let requisicoes = 0;
function verificar(ok, caso) {
  if (!ok) {
    erros.push(caso);
    console.error("Divergência", caso);
  }
}

async function consulta(params, status = 200, cabecalhos = {}) {
  const r = await app.request(rota, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cabecalhos },
    body: JSON.stringify({ ...base, ...params }),
  });
  requisicoes++;
  assert.equal(r.status, status, "HTTP " + r.status + " em " + Object.keys(params.filtros ?? params).join(","));
  if (status !== 200) return;
  assert.match(r.headers.get("cache-control"), /no-store/);
  return r.json();
}

async function listar(params, cabecalhos) {
  const { itens, total } = await consulta(params, 200, cabecalhos);
  for (let page = 2; itens.length < total; page++) {
    const lote = await consulta({ ...params, page }, 200, cabecalhos);
    assert.ok(lote.itens.length && lote.total === total, "O rebanho mudou durante a leitura");
    itens.push(...lote.itens);
  }
  assert.equal(itens.length, total);
  assert.equal(new Set(itens.map((a) => a.id)).size, total);
  return itens;
}
const comparar = (a, b) => a.length === b.length && a.every((v, i) => v.id === b[i].id);
const lista = (v) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
const texto = (v) => v.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("pt-BR");
const tipos = new Set();
const vazios = [];
const preenchidos = {};
async function conferirCampo({ chave: k, tipo }, animais) {
  const presentes = animais.filter((a) => lista(a.valores[k]).length);
  const valores = presentes.flatMap((a) => lista(a.valores[k]));
  preenchidos[k] = presentes.length;
  if (!presentes.length) vazios.push(k);
  async function testar(f, aceita) {
    const ref = animais.filter((a) => aceita(lista(a.valores[k]), a));
    const retorno = await listar({ filtros: { [k]: f }, colunas: [k] });
    const caso = k + "/" + (f.op ?? "opção");
    tipos.add(caso);
    verificar(comparar(retorno, ref), caso + " " + retorno.length + " vs " + ref.length);
  }
  await testar({ op: "has" }, (vs) => vs.length > 0);
  await testar({ op: "none" }, (vs) => !vs.length);
  if (tipo === "set") {
    const { opcoes } = await consulta({ opcoes: k, pageSize: 1 });
    const op = opcoes[k];
    const exemplos = [
      ...new Set([op.find((v) => v.includes("\u001f")) ?? op[0], op.at(-1), "Sem informação"].filter(Boolean)),
    ];
    for (const v of exemplos) {
      const [, id] = v.split("\u001f");
      await testar([v], (vs, a) =>
        id
          ? (k === "lot" ? a.lote : a.categoria)?.id === id
          : (k === "cat" && v === "Manual" && a.categoriaOrigem === "MANUAL") ||
            (vs.length ? vs.includes(v) : v === "Sem informação"),
      );
    }
  } else if (tipo === "text") {
    const a = valores[0] ?? "sem dado de teste";
    for (const op of ["contains", "starts", "exact"]) {
      const parte = op === "exact" ? a : a.slice(0, 3);
      await testar({ op, a: parte }, (vs) =>
        vs.some((v) =>
          op === "exact"
            ? texto(v) === texto(parte)
            : op === "starts"
              ? texto(v).startsWith(texto(parte))
              : texto(v).includes(texto(parte)),
        ),
      );
    }
  } else {
    valores.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    const a = valores[Math.floor(valores.length / 2)] ?? (tipo === "date" ? data : 0);
    await testar({ op: "eq", a }, (vs) => vs.includes(a));
    await testar({ op: "min", a }, (vs) => vs.some((v) => v >= a));
    await testar({ op: "max", b: a }, (vs) => vs.some((v) => v <= a));
    await testar({ op: "range", a, b: a }, (vs) => vs.includes(a));
  }
}

async function conferirBanco(animais) {
  const dia = new Date(data);
  const [cadastros, partos, lactacoes] = await Promise.all([
    prisma.animal.findMany({
      where: { dataEntrada: { lte: dia } },
      select: {
        id: true,
        sexo: true,
        brinco: true,
        nome: true,
        dataNascimento: true,
        baixas: { where: { estornadaEm: null, data: { lte: dia } }, select: { data: true } },
        localizacoes: {
          where: { desde: { lte: dia }, OR: [{ ate: null }, { ate: { gt: dia } }] },
          select: { loteId: true, propriedadeId: true },
        },
      },
    }),
    prisma.partoAnimal.findMany({
      where: { status: "VALIDO", data: { lte: dia } },
      select: { id: true, animalId: true, data: true },
      orderBy: { data: "desc" },
    }),
    prisma.lactacaoAnimal.findMany({
      where: { inicio: { lte: dia }, OR: [{ encerradaEm: null }, { encerradaEm: { gt: dia } }] },
      select: { animalId: true, inicio: true, partoId: true },
    }),
  ]);
  const ativos = cadastros.filter((a) => !a.baixas.length && a.localizacoes.length);
  const porId = new Map(animais.map((a) => [a.id, a.valores]));
  verificar(ativos.length === animais.length, "total de ativos");
  const dias = (d) => (d ? (dia - d) / 86400000 : null);
  for (const a of ativos) {
    const v = porId.get(a.id);
    verificar(
      v?.id === a.brinco && v.name === a.nome && v.sex === (a.sexo === "F" ? "Fêmea" : "Macho"),
      "identificação",
    );
    const n = a.dataNascimento;
    const idade =
      (dia.getUTCFullYear() - n.getUTCFullYear()) * 12 +
      dia.getUTCMonth() -
      n.getUTCMonth() -
      Number(dia.getUTCDate() < n.getUTCDate());
    verificar(v?.age === Math.max(0, idade), "meses completos");
    const fatos = partos.filter((p) => p.animalId === a.id);
    const ls = lactacoes.filter((l) => l.animalId === a.id);
    const inicio =
      ls.length === 1 && (!ls[0].partoId || fatos.some((p) => p.id === ls[0].partoId)) ? ls[0].inicio : null;
    verificar(v?.dpp === dias(fatos[0]?.data), "dias desde o último parto válido");
    verificar(v?.del === dias(inicio), "dias desde início de lactação vigente");
  }
  for (const sitio of new Set(ativos.flatMap((a) => a.localizacoes.map((l) => l.propriedadeId)))) {
    const esperados = new Set(
      ativos.filter((a) => a.localizacoes.some((l) => l.propriedadeId === sitio)).map((a) => a.id),
    );
    const itens = await listar({ somenteAtivos: true }, { "X-Propriedade-Id": String(sitio) });
    verificar(itens.length === esperados.size && itens.every((a) => esperados.has(a.id)), "sítio");
  }
  console.log("Ativos conferidos com cadastros, partos e lactações", ativos.length);
}

try {
  assert.equal((await prisma.$queryRawUnsafe("SHOW transaction_read_only"))[0].transaction_read_only, "on");
  await consulta({}, 401, { perfil: "anonimo" });
  await consulta({}, 403, { perfil: "outro" });
  await consulta({ filtros: { desconhecido: ["X"] } }, 422);
  const geral = await listar({ colunas: campos.map((c) => c.chave) });
  assert.ok(geral.length, "Não há animais para conferir");
  const ativos = geral.filter((a) => a.situacao === "ATIVO");
  console.log({ data, total: geral.length, ativos: ativos.length });
  await conferirBanco(ativos);
  for (const c of campos) {
    await conferirCampo(c, geral);
    console.log(c.chave, preenchidos[c.chave]);
  }
  const dois = geral.slice(0, 2).map((a) => a.brinco);
  const recorte = await listar({ filtros: { id: { op: "list", a: dois.join(";") } }, pageSize: 1 });
  verificar(
    comparar(
      recorte,
      geral.filter((a) => dois.includes(a.brinco)),
    ),
    "brincos e paginação",
  );
  const cruzados = await listar({
    filtros: { status: ["Ativo"], del: { op: "has" }, dpp: { op: "has" } },
    pageSize: 2,
  });
  verificar(
    comparar(
      cruzados,
      ativos.filter((a) => a.valores.del != null && a.valores.dpp != null),
    ),
    "ativos × DEL × DPP",
  );
  console.log(
    JSON.stringify({
      data,
      campos: campos.length,
      combinacoes: tipos.size,
      requisicoes,
      preenchidos,
      vazios,
      cruzados: cruzados.length,
      erros,
    }),
  );
  assert.equal(erros.length, 0);
} finally {
  await prisma.$disconnect();
}
