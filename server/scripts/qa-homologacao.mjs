// Execução manual do CI, sempre com o PostgreSQL efêmero e os usuários da seed.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { prisma } from "../src/db.ts";
import { validarDestino } from "../prisma/seed/contexto.ts";

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.DATABASE_URL, process.env.DIRECT_URL);
validarDestino(process.env.DATABASE_URL, process.env.NODE_ENV);
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
const base = "http://127.0.0.1:41875";
const pasta = join(process.env.RUNNER_TEMP, "homologacao");
await mkdir(pasta, { recursive: true });
const navegador = await chromium.launch({ channel: "chrome" });
const desktop = { width: 1366, height: 900 };
const contexto = await navegador.newContext({ locale: "pt-BR", timezoneId: "America/Sao_Paulo", viewport: desktop, hasTouch: true });
const page = await contexto.newPage();
page.setDefaultTimeout(10_000);
const resultados = [];
let contador = 0;
let gravacao = Promise.resolve();
function acompanhar(page) {
  const erros = [];
  page.on("pageerror", e => erros.push(e.message));
  page.on("response", r => {
    const caminho = new URL(r.url()).pathname;
    if (r.status() >= 500 && caminho.startsWith("/api/")) erros.push(r.status() + " " + caminho);
  });
  return async function verificar(nome, teste, fotografar = false) {
    const numero = ++contador;
    const resultado = { nome, passou: false };
    const inicio = Date.now();
    try {
      await teste();
      assert.deepEqual(erros, []);
      resultado.passou = true;
    } catch (e) {
      resultado.falha = (e.stack ?? String(e)).replaceAll(/\b[a-f0-9]{64}\b/gi, "[oculto]");
      console.error("FALHOU", nome, resultado.falha);
      process.exitCode = 1;
    }
    if (!resultado.passou || fotografar) {
      resultado.tela = String(numero).padStart(3, "0") + "-" + nome.replace(/[^a-z0-9]+/gi, "-").slice(0, 80) + ".png";
      await page.screenshot({
        path: join(pasta, resultado.tela), animations: "disabled",
        mask: [page.locator('input[aria-label="Link de acesso"], input[autocomplete="new-password"], input[autocomplete="current-password"]')],
      });
    }
    erros.length = 0;
    resultado.ms = Date.now() - inicio;
    resultados.push(resultado);
    gravacao = gravacao.then(() => writeFile(join(pasta, "resultado.json"), JSON.stringify(resultados, null, 2)));
    await gravacao;
    if (resultado.passou) console.log("OK", nome);
  };
}
const verificar = acompanhar(page);

try {
  const sitio = await prisma.propriedade.findFirstOrThrow({ where: { ativo: true, principal: true } });
  assert.equal(sitio.modoFinanceiro, "CONTAS");
  await page.goto(base);
  await page.locator("#login-email").fill("fellipe@test.com");
  await page.locator("#login-senha").fill("test1234");
  const resposta = page.waitForResponse(r => r.url() === base + "/api/auth/login");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const { usuario, token } = await (await resposta).json();
  assert.ok(usuario?.dono && token);
  await page.waitForFunction(() => !!localStorage.getItem("rionovo:auth-token"));
  await page.evaluate(({ chave, id }) => {
    localStorage.setItem(chave, id);
    sessionStorage.setItem(chave, id);
  }, { chave: "terrano:sitio-ativo:" + usuario.id, id: String(sitio.id) });
  for (const eixo of ["financeiro", "pecuaria", "relatorios", "avisos", "interface", "telas", "nutricao", "gestao"]) {
    await page.setViewportSize(desktop);
    const { executar } = await import("./qa-eixos-" + eixo + ".mjs");
    await executar({ page, prisma, verificar, acompanhar, base, sitio, usuario, contexto, token });
  }
} finally {
  console.log(resultados.filter(r => r.passou).length, "de", resultados.length, "verificações concluídas com sucesso");
  await navegador.close();
  await prisma.$disconnect();
}
