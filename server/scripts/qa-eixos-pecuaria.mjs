import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const raiz = "/api/pecuaria/rebanho";
const botao = (tela, name) => tela.getByRole("button", { name, exact: true });
const dialogo = pagina => pagina.getByRole("dialog").last();
const dataFazenda = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
const deslocar = (dia, dias) => new Date(Date.parse(dia) + dias * 86_400_000).toISOString().slice(0, 10);

async function selecionar(page, campo, valor) {
  await campo.click();
  await page.locator(`[role="option"][data-value="${valor}"]`).click();
}

// A API autentica as fixtures com a mesma sessão da navegação. O fato em
// verificação sempre parte do formulário, com confirmação pela resposta e pelo banco.
export async function executar({ page, prisma, verificar, base, sitio, token }) {
  assert.equal(process.env.CI, "true", "Exclusivo do banco descartável da CI");
  assert.ok(sitio.id && sitio.ativo, "Sítio ativo necessário");
  const propriedadeId = sitio.id;
  const hoje = dataFazenda();
  const sufixo = randomUUID().slice(0, 8);
  const ir = caminho => page.goto(base + "/pecuaria" + caminho, { waitUntil: "domcontentloaded" });
  const ficha = (id, hash = "geral") => ir(`/rebanho/animais/${id}#${hash}`);
  const preparar = async (caminho, dados) => {
    const resposta = await page.request.post(base + raiz + caminho, {
      headers: { Authorization: `Bearer ${token}`, "X-Propriedade-Id": String(propriedadeId) }, data: { propriedadeId, ...dados },
    });
    if (!resposta.ok()) throw new Error(`Fixture ${caminho} HTTP ${resposta.status()} · ${await resposta.text()}`);
    return resposta.json();
  };
  const criarAnimal = (marca, dados = {}) => preparar("/animais", {
    chaveCadastro: randomUUID(), brinco: `QA-${marca}-${sufixo}`, sexo: "F", origem: "COMPRADO",
    dataNascimento: deslocar(hoje, -1100), dataEntrada: deslocar(hoje, -8), aptidao: "LEITE", ...dados,
  });
  const gravar = async (acao, caminho, metodo = "POST") => {
    const [resposta] = await Promise.all([
      page.waitForResponse(r => r.request().method() === metodo && new URL(r.url()).pathname === raiz + caminho, { timeout: 15_000 }),
      acao.click(),
    ]);
    if (!resposta.ok()) throw new Error(`${metodo} ${caminho} HTTP ${resposta.status()} · ${await resposta.text()}`);
    return resposta.json();
  };

  await verificar("Rebanho · editar dados e reabrir a ficha", async () => {
    const animal = await criarAnimal("identidade");
    const nome = "Estrela " + sufixo;
    await ficha(animal.id);
    await botao(page, "Editar dados").click();
    await page.locator("#animal-nome").fill(nome);
    await gravar(botao(dialogo(page), "Salvar dados"), "/animais/" + animal.id, "PATCH");
    const salvo = await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } });
    assert.equal(salvo.nome, nome);
    assert.equal(salvo.brinco, animal.brinco);
    await page.reload();
    await page.getByText(nome, { exact: false }).first().waitFor({ state: "visible" });
  });

  await verificar("Rebanho · mudar de lote e conservar a localização anterior", async () => {
    const animal = await criarAnimal("lote");
    const lote = await preparar("/lotes", { nome: "Lote de conferência " + sufixo });
    await ficha(animal.id);
    await page.locator("#acoes-animal-trigger").click();
    await botao(page.locator("#acoes-secundarias-animal"), "Movimentar").click();
    await selecionar(page, page.locator("#movimentar-lote"), lote.id);
    await page.locator("#movimentar-motivo").fill("Conferência de transferência " + sufixo);
    const resultado = await gravar(botao(dialogo(page), "Movimentar"), "/animais/movimentar");
    assert.equal(resultado.movidos, 1);
    const linhas = await prisma.localizacaoAnimal.findMany({ where: { animalId: animal.id }, orderBy: { desde: "asc" } });
    assert.equal(linhas.length, 2);
    assert.equal(linhas[0].loteId, null);
    assert.equal(linhas[0].ate.toISOString().slice(0, 10), hoje);
    assert.equal(+linhas[0].ate, +linhas[1].desde);
    assert.equal(linhas[1].propriedadeId, propriedadeId);
    assert.equal(linhas[1].loteId, lote.id);
    assert.equal(linhas[1].ate, null);
  });

  await verificar("Pesagem · peso com duas casas decimais na ficha", async () => {
    const animal = await criarAnimal("peso");
    await ficha(animal.id, "peso");
    await botao(page, "Registrar pesagem").click();
    await page.locator("#pesagem-peso").fill("387.25");
    const observacao = "Balança da fazenda " + sufixo;
    await page.locator("#pesagem-observacao").fill(observacao);
    await gravar(botao(dialogo(page), "Registrar pesagem"), `/animais/${animal.id}/pesagens`);
    const pesos = await prisma.pesagem.findMany({ where: { animalId: animal.id, observacao } });
    assert.equal(pesos.length, 1);
    assert.equal(pesos[0].pesoKg.toString(), "387.25");
    assert.equal(pesos[0].data.toISOString().slice(0, 10), hoje);
    assert.equal(pesos[0].propriedadeId, propriedadeId);
  });

  await verificar("Sanidade · abrir ocorrência pela ficha no sítio do animal", async () => {
    const animal = await criarAnimal("ocorrencia");
    const doenca = await prisma.doenca.findFirstOrThrow({
      where: { ativo: true, RegraSanitariaReprodutiva: { none: {} } }, orderBy: { nome: "asc" },
    });
    await ficha(animal.id, "sanidade");
    await botao(page, "Nova ocorrência").click();
    const formulario = page.locator("#novo-fato-sanitario");
    await selecionar(page, formulario.getByRole("combobox", { name: "Doença" }), doenca.id);
    const observacao = "Ocorrência em acompanhamento " + sufixo;
    await formulario.locator("textarea").fill(observacao);
    await gravar(page.locator('button[form="novo-fato-sanitario"]'), "/sanidade/ocorrencias");
    const ocorrencias = await prisma.ocorrenciaSanitaria.findMany({ where: { animalId: animal.id, propriedadeId, doencaId: doenca.id } });
    assert.equal(ocorrencias.length, 1);
    assert.equal(ocorrencias[0].observacao, observacao);
    assert.equal(ocorrencias[0].inicio.toISOString().slice(0, 10), hoje);
    assert.equal(ocorrencias[0].fim, null);
  });
}
