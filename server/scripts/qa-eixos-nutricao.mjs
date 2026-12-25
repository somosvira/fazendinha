import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hojeFazenda } from "../src/services/pecuaria/rebanho/regras.ts";

// Dados exclusivos da seed descartável. Prepara a dieta e o fechamento pela API
// e confronta a consulta, a devolução e a nova confirmação com o estoque real.
export async function executar({ page, verificar, base, sitio, prisma, token }) {
  const propriedadeId = sitio.id;
  const headers = { Authorization: "Bearer " + token, "X-Propriedade-Id": String(propriedadeId) };
  const prefixo = "/pecuaria/rebanho/nutricao";
  const consulta = async (path, data) => {
    const resposta = await page.request.fetch(base + "/api" + path, {
      headers, method: data ? "POST" : "GET", data,
    });
    if (!resposta.ok()) throw new Error(path + " HTTP " + resposta.status() + " " + (await resposta.text()).slice(0, 240));
    return resposta.json();
  };

  await verificar("Nutrição · custo individual, confirmação repetida, devolução no estoque e novo fechamento", async () => {
    const marca = randomUUID().slice(0, 8);
    const hoje = hojeFazenda();
    const centro = await prisma.centroCusto.create({ data: { nome: "Alimentação " + marca } });
    const lote = await prisma.lote.create({ data: { nome: "Novilhas " + marca, propriedadeId, centroCustoId: centro.id } });
    const animal = await consulta("/pecuaria/rebanho/animais", {
      chaveCadastro: randomUUID(), brinco: "QA-NU-" + marca, sexo: "F", origem: "COMPRADO", aptidao: "LEITE",
      dataNascimento: new Date(Date.parse(hoje) - 410 * 86_400_000).toISOString().slice(0, 10),
      dataEntrada: hoje, propriedadeId, loteId: lote.id,
    });
    const produto = await prisma.produto.create({ data: {
      nome: "Ração " + marca, unidade: "KG", usoNutricional: true, rastrearPartidas: false,
      categoria: { create: { nome: "Nutrição " + marca, usoNutricional: true } },
    } });
    const produtoId = produto.id;
    await consulta("/estoque/ajustes", {
      chave: randomUUID(), propriedadeId, produtoId, diferenca: 50, saldoEsperado: 0, custoUnitario: 2,
      referenciaValor: "Teste de campo", evidenciaValor: "Nota simulada de R$ 100", observacao: "Entrada da ração",
    });
    const dieta = await consulta(prefixo + "/dietas", {
      nome: "Dieta " + marca, itens: [{ produtoId, quantidadeCabecaDia: 3 }],
    });
    await consulta(prefixo + "/dietas/" + dieta.id + "/publicacao", {});
    await consulta(prefixo + "/vigencias", { propriedadeId, loteId: lote.id, desde: hoje, dietaId: dieta.id });
    const contexto = { loteId: lote.id, propriedadeId, inicio: hoje, fim: hoje };
    const previa = await consulta(prefixo + "/consumo/previa", contexto);
    assert.equal(previa.animalDias, 1);
    assert.equal(Number(previa.itens[0].quantidadePrevista), 3);
    const dados = { ...contexto, chave: randomUUID(), itens: [{
      produtoId, quantidadeConfirmada: 2.8, motivoAjuste: "Sobra pesada no cocho", modoEstoque: "BAIXA_ESTOQUE",
    }] };
    const salvar = carga => consulta(prefixo + "/consumo/confirmacao", carga);
    const recebido = await salvar(dados);
    assert.ok(recebido.id);
    assert.equal((await salvar(dados)).id, recebido.id);
    const rota = prefixo + "/consumo/fechamentos/" + recebido.id;
    const f = await consulta(rota);
    assert.equal(Number(f.custoConhecido), 5.6);
    assert.equal(f.participacoes.length, 1);
    assert.equal(Number(f.participacoes[0].itens[0].quantidadeAtribuida), 2.8);
    const individual = await consulta(prefixo + "/consumo/animais/" + animal.id);
    assert.equal(individual.total, 1);
    assert.equal(Number(individual.itens[0].custoConhecido), 5.6);

    const movimentos = () => prisma.movimentoEstoque.findMany({ where: { produtoId }, select: { tipo: true, quantidade: true } });
    assert.equal((await movimentos()).length, 2);
    await page.goto(base + "/pecuaria/nutricao?aba=fechamentos&fechamentoId=" + recebido.id);
    await page.getByText("Estornar fechamento", { exact: true }).click();
    const justificativa = page.getByRole("textbox", { name: "Motivo do estorno", exact: true });
    const estornar = page.getByRole("button", { name: "Confirmar estorno com motivo" });
    await justificativa.fill("x");
    await page.getByText("Informe pelo menos 5 caracteres.").waitFor();
    assert.ok(await estornar.isDisabled());
    await justificativa.fill("Refazer após conferência do cocho");
    const devolucao = page.waitForResponse(r => new URL(r.url()).pathname === "/api" + rota + "/estorno");
    await estornar.click();
    assert.ok((await devolucao).ok());
    await justificativa.waitFor({ state: "hidden" });
    assert.equal((await consulta(rota)).status, "ESTORNADO");
    await page.getByText(/excluído dos custos atuais/).waitFor();
    const fechar = page.getByRole("dialog").getByRole("button", { name: "Fechar", exact: true });
    await fechar.click();
    await page.waitForURL(url => !url.searchParams.has("acao"));
    await fechar.click();
    await page.waitForURL(url => !url.searchParams.has("fechamentoId"));
    assert.equal(await page.getByText("Descartar alterações?", { exact: true }).count(), 0);
    const lancamentos = await movimentos();
    assert.equal(lancamentos.length, 3);
    assert.equal(lancamentos.filter(m => Number(m.quantidade) === 2.8).length, 2);
    const novo = await salvar({ ...dados, chave: randomUUID() });
    assert.notEqual(novo.id, recebido.id);
    assert.equal((await movimentos()).length, 4);
    const historico = await consulta(prefixo + "/consumo/animais/" + animal.id);
    assert.deepEqual(historico.itens.filter(f => f.status === "CONFIRMADO").map(f => f.id), [novo.id]);
  });
}
