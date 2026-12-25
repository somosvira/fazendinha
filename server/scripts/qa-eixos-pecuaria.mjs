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

// A API autentica as fixtures e o teste negativo com a sessão da navegação.
// As demais operações partem do formulário e conferem o efeito no banco.
export async function executar({ page, prisma, verificar, base, sitio, token }) {
  assert.equal(process.env.CI, "true", "Exclusivo do banco descartável da CI");
  assert.ok(sitio.id && sitio.ativo, "Sítio ativo necessário");
  const propriedadeId = sitio.id;
  const hoje = dataFazenda();
  const sufixo = randomUUID().slice(0, 8);
  const ir = caminho => page.goto(base + "/pecuaria" + caminho, { waitUntil: "domcontentloaded" });
  const ficha = (id, hash = "geral") => ir(`/rebanho/animais/${id}#${hash}`);
  const headers = { Authorization: `Bearer ${token}`, "X-Propriedade-Id": String(propriedadeId) };
  const enviar = (caminho, dados) => page.request.post(base + raiz + caminho, {
    headers, data: { propriedadeId, ...dados },
  });
  const consultar = async (caminho, params) => {
    const resposta = await page.request.get(base + raiz + caminho, { headers, params });
    if (!resposta.ok()) throw new Error(`GET ${caminho} HTTP ${resposta.status()} · ${await resposta.text()}`);
    return resposta.json();
  };
  const preparar = async (caminho, dados) => {
    const resposta = await enviar(caminho, dados);
    if (!resposta.ok()) throw new Error(`Fixture ${caminho} HTTP ${resposta.status()} · ${await resposta.text()}`);
    return resposta.json();
  };
  const criarAnimal = (marca, dados = {}) => preparar("/animais", {
    chaveCadastro: randomUUID(), brinco: `QA-${marca}-${sufixo}`, sexo: "F", origem: "COMPRADO",
    dataNascimento: deslocar(hoje, -1100), dataEntrada: deslocar(hoje, -8), aptidao: "LEITE", ...dados,
  });
  const gravarNaTela = async (acao, pedidos, metodo = "POST") => {
    const esperas = pedidos.map(({ caminho, animalId }) => page.waitForResponse(r =>
      r.request().method() === metodo && new URL(r.url()).pathname === raiz + caminho &&
      (!animalId || r.request().postDataJSON().animalId === animalId), { timeout: 20_000 }));
    const [, ...respostas] = await Promise.all([acao.click(), ...esperas]);
    for (const [i, r] of respostas.entries()) {
      if (!r.ok()) throw new Error(`${metodo} ${pedidos[i].caminho} HTTP ${r.status()} · ${await r.text()}`);
    }
    return respostas;
  };
  const gravar = async (acao, caminho, metodo) => {
    const [resposta] = await gravarNaTela(acao, [{ caminho }], metodo);
    return resposta.json();
  };

  // Os oito envios das planilhas devem poder ser repetidos mesmo depois da
  // baixa total do produto ou do avanço da versão da folha. A conferência no
  // banco e a reabertura em cada percurso acontecem depois desse reenvio.
  const confirmarPlanilha = async (acao, destino) => {
    const pedidos = typeof destino === "string" ? [{ caminho: destino }] : destino;
    const respostas = await gravarNaTela(acao, pedidos);
    const recibos = [];
    for (const [i, resposta] of respostas.entries()) {
      const { caminho } = pedidos[i];
      const original = await resposta.json();
      const data = resposta.request().postDataJSON();
      assert.ok(data.chave, "Sem chave de reenvio em " + caminho);
      const repeticao = await page.request.post(base + raiz + caminho, { headers, data });
      if (!repeticao.ok()) throw new Error(`Reenvio ${caminho} HTTP ${repeticao.status()} · ${await repeticao.text()}`);
      const repetido = await repeticao.json();
      if (original.resultados || original.aplicacoes) {
        assert.deepEqual(repetido, original);
      } else {
        assert.ok(original.id, "Sem identificação no recibo de " + caminho);
        assert.equal(repetido.id, original.id);
        if (caminho === "/leite/folha") assert.equal(repetido.versao, original.versao);
      }
      recibos.push(original);
    }
    return recibos[0];
  };

  const abrirClassificacao = async (animalId, fonte) => {
    await ficha(animalId, "reproducao");
    await botao(page.getByRole("navigation", { name: "Consultas da matriz" }), "Custos diretos").click();
    await botao(page, "Ajustar custos").click();
    const editor = page.locator(".custos-classificacao");
    await selecionar(page, editor.getByRole("combobox").first(), fonte);
    return editor;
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

  await verificar("Reprodução · revisar e registrar restrição temporária", async () => {
    const animal = await criarAnimal("reproducao");
    const motivo = "Aguardar nova avaliação da matriz " + sufixo;
    await ficha(animal.id, "reproducao");
    await page.getByRole("navigation", { name: "Consultas da matriz" }).waitFor();
    await page.locator("#acoes-animal-trigger").click();
    await botao(page.locator("#acoes-secundarias-animal"), "Registrar restrição").click();
    await page.locator("#rep-motivo").fill(motivo);
    await botao(dialogo(page), "Revisar registro").click();
    await gravar(botao(dialogo(page), "Confirmar registro"), "/reproducao/restricoes");
    const registros = await prisma.restricaoReprodutiva.findMany({ where: { animalId: animal.id, propriedadeId, status: "VALIDO" } });
    assert.equal(registros.length, 1);
    assert.equal(registros[0].data.toISOString().slice(0, 10), hoje);
    assert.equal(registros[0].tipo, "TEMPORARIA");
    assert.equal(registros[0].motivo, motivo);
    assert.deepEqual(registros[0].acoes.sort(), ["COBERTURA", "IA", "IATF", "TE"]);
  });

  await verificar("Nutrição · criar receita com um ingrediente sem publicar ou consumir estoque", async () => {
    const nome = "Dieta em conferência " + sufixo;
    await ir("/nutricao?aba=receitas&formReceita=nova");
    await page.getByLabel("Nome da dieta").fill(nome);
    await botao(page, "Ingrediente 1").click();
    const produto = page.getByRole("radiogroup", { name: "Produtos encontrados" }).locator("label").first();
    const nomeProduto = (await produto.locator("strong").innerText()).trim();
    assert.ok(nomeProduto, "O seed precisa de um ingrediente nutricional ativo");
    await produto.getByRole("radio").check();
    await botao(page, "Confirmar seleção").click();
    await page.locator('.nutricao-ingrediente-form input[type="number"]').fill("2.375");
    await gravar(botao(page, "Criar rascunho"), "/nutricao/dietas");
    const dietas = await prisma.dieta.findMany({ where: { nome }, include: { itens: { include: { produto: true } }, vigencias: true } });
    assert.equal(dietas.length, 1);
    const [dieta] = dietas;
    assert.equal(dieta.publicadaEm, null);
    assert.equal(dieta.vigencias.length, 0);
    assert.equal(dieta.itens.length, 1);
    assert.equal(dieta.itens[0].produto.nome, nomeProduto);
    assert.equal(dieta.itens[0].quantidadeCabecaDia.toString(), "2.375");
  });

  await verificar("Leite · registrar aferição de referência vinculada à lactação da ficha", async () => {
    const animal = await criarAnimal("leite", { partosAntesDaEntrada: 1 });
    await preparar("/reproducao/lactacoes", {
      chave: randomUUID(), animalId: animal.id, inicio: deslocar(hoje, -30), motivo: "Lactação em andamento na aquisição",
    });
    const lactacao = await prisma.lactacaoAnimal.findFirstOrThrow({ where: { animalId: animal.id, propriedadeId, encerradaEm: null } });
    await ficha(animal.id, "producao");
    await botao(page.locator("#lactacao-atual-animal"), "Registrar aferição").click();
    await page.getByPlaceholder("Informe os litros").fill("13,275");
    await gravar(botao(page, "Salvar aferição"), `/leite/animais/${animal.id}/afericoes`);
    const afericoes = await prisma.afericaoReferenciaLeite.findMany({ where: { animalId: animal.id, propriedadeId } });
    assert.equal(afericoes.length, 1);
    assert.equal(afericoes[0].litros.toString(), "13.275");
    assert.equal(afericoes[0].lactacaoId, lactacao.id);
    assert.equal(afericoes[0].dataOperacional.toISOString().slice(0, 10), hoje);
  });

  await verificar("Ciclo da matriz · abrir lactação no parto e secar com a pesagem da data", async () => {
    const animal = await criarAnimal("secagem");
    const dataParto = deslocar(hoje, -6);
    const parto = await preparar("/reproducao/partos", {
      chave: randomUUID(), animalId: animal.id, data: dataParto, semTentativa: true, tipo: "NATIMORTO", crias: [],
    });
    const lactacoes = await prisma.lactacaoAnimal.findMany({ where: { animalId: animal.id } });
    assert.equal(lactacoes.length, 1);
    const [lactacao] = lactacoes;
    assert.equal(lactacao.propriedadeId, propriedadeId);
    assert.equal(lactacao.partoId, parto.id);
    assert.equal(lactacao.origem, "PARTO_AUTOMATICO");
    assert.equal(lactacao.inicio.toISOString().slice(0, 10), dataParto);
    assert.equal(lactacao.encerradaEm, null);
    await ficha(animal.id, "producao");
    const situacao = page.locator("#lactacao-atual-animal");
    const datas = botao(situacao, "Ver datas da lactação");
    await datas.getByText("6", { exact: true }).waitFor();
    await datas.click();
    await botao(page, "Registrar secagem").click();
    const motivo = "Secagem conferida na fazenda " + sufixo;
    await page.locator("#secagem-motivo").fill(motivo);
    await selecionar(page, page.locator("#peso-secagem-acao"), "REGISTRAR");
    await page.locator("#peso-secagem-data").fill(hoje.split("-").reverse().join("/"));
    await page.locator("#peso-secagem-pesoKg").fill("512.75");
    await gravar(page.locator('button[form="form-encerrar-lactacao"]'), `/reproducao/lactacoes/${lactacao.id}/encerramento`);
    const seca = await prisma.lactacaoAnimal.findUniqueOrThrow({
      where: { id: lactacao.id },
      include: { vinculosPesagemSecagem: { where: { revogadoEm: null }, include: { pesagem: true } } },
    });
    assert.equal(seca.encerramentoPropriedadeId, propriedadeId);
    assert.equal(seca.encerradaEm.toISOString().slice(0, 10), hoje);
    assert.equal(seca.motivoEncerramento, motivo);
    assert.equal(seca.vinculosPesagemSecagem.length, 1);
    const [{ pesagem }] = seca.vinculosPesagemSecagem;
    assert.equal(pesagem.animalId, animal.id);
    assert.equal(pesagem.propriedadeId, propriedadeId);
    assert.equal(pesagem.pesoKg.toString(), "512.75");
    assert.equal(pesagem.data.toISOString().slice(0, 10), hoje);
    await botao(situacao, "Ver datas da secagem").waitFor();
    await page.reload();
    await botao(situacao, "Ver datas da secagem").getByText("0", { exact: true }).waitFor();
    assert.equal(await prisma.lactacaoAnimal.count({ where: { animalId: animal.id, encerradaEm: null } }), 0);
  });

  await verificar("Custo da matriz e do leite · distinguir exame sem valor de procedimento não aplicável", async () => {
    const animal = await criarAnimal("custo", { partosAntesDaEntrada: 1 });
    await preparar("/reproducao/lactacoes", {
      chave: randomUUID(), animalId: animal.id, inicio: deslocar(hoje, -30), motivo: "Lactação em curso na entrada",
    });
    const tipo = await preparar("/sanidade/tipos-exame", { nome: "Exame para custo " + sufixo, tipoResultado: "NUMERO", unidade: "kg" });
    await preparar("/sanidade/exames/coletivos", { chave: randomUUID(), itens: [{
      animalId: animal.id, propriedadeId, tipoExameId: tipo.id, data: hoje, resultadoNumero: 4.125,
    }] });
    const exame = await prisma.exameAnimal.findFirstOrThrow({ where: { animalId: animal.id, propriedadeId, tipoExameId: tipo.id, status: "VALIDO" } });
    const periodo = { animalId: animal.id, inicio: hoje, fim: hoje };
    const antes = await consultar("/custos", periodo);
    assert.equal(antes.totalConhecido, null);
    assert.equal(antes.componentesPendentes, 1);
    assert.equal(antes.componentes[0].fonteId, exame.id);
    const editor = await abrirClassificacao(animal.id, "EXAME:" + exame.id);
    await selecionar(page, editor.locator("label").filter({ hasText: "Finalidade gerencial" }).getByRole("combobox"), "REPRODUCAO");
    await editor.getByRole("checkbox", { name: "Serviço/procedimento não aplicável" }).click();
    await editor.getByLabel("Motivo da classificação").fill("Exame sem serviço cobrado " + sufixo);
    await gravar(botao(page, "Salvar classificação"), "/custos/classificacao", "PUT");
    const classe = await prisma.classificacaoCustoPecuaria.findUniqueOrThrow({ where: { exameId: exame.id } });
    assert.equal(classe.finalidade, "REPRODUCAO");
    assert.equal(classe.servicoNaoAplicavel, true);
    const depois = await consultar("/custos", periodo);
    assert.equal(depois.totalConhecido, "0.00");
    assert.equal(depois.componentesPendentes, 0);
    const leite = await consultar("/leite/custos", periodo);
    assert.equal(leite.animais.length, 1);
    assert.equal(leite.animais[0].animalId, animal.id);
    assert.equal(leite.consolidado.custos.totalConhecido, depois.totalConhecido);
    assert.equal(leite.consolidado.producao.litros, null);
    assert.equal(leite.consolidado.custoPorLitro, null);
    assert.equal(leite.consolidado.situacao, "NAO_APURADO");
    const resumo = await consultar("/leite/custos", { ...periodo, formato: "resumo" });
    assert.equal(resumo.consolidado.custos.totalConhecido, "0.00");
    assert.equal(resumo.consolidado.custoPorLitro, null);
    assert.deepEqual(resumo.consolidado.motivos, leite.consolidado.motivos);
    assert.ok(!("animais" in resumo) && !("componentes" in resumo.consolidado.custos));
  });

  await verificar("Visitas · criar uma visita veterinária e abrir a seleção livre", async () => {
    const nome = "Visita de conferência " + sufixo;
    await ir("/visitas");
    await botao(page, "Nova visita").click();
    await page.getByLabel("Nome da visita", { exact: true }).fill(nome);
    await page.locator('label[for="entrada-livre"]').click();
    const visita = await gravar(botao(page, "Continuar para os filtros"), "/visitas");
    const registro = await prisma.visitaVeterinaria.findUniqueOrThrow({ where: { id: visita.id } });
    assert.equal(registro.propriedadeId, propriedadeId);
    assert.equal(registro.nome, nome);
    assert.equal(registro.status, "ABERTA");
    assert.equal(registro.data.toISOString().slice(0, 10), hoje);
    await page.getByRole("heading", { name: "Selecionar animais por filtros" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/pecuaria/visitas/" + visita.id);
    await page.reload();
    await page.getByRole("heading", { name: "Selecionar animais por filtros" }).waitFor();
    assert.equal(await prisma.visitaVeterinaria.count({ where: { nome, propriedadeId } }), 1);
  });

  await verificar("Sanidade coletiva · conservar duas medições precisas e reabrir a terceira coleta pendente", async () => {
    const prefixo = "QA-exame-" + sufixo;
    const tipo = await preparar("/sanidade/tipos-exame", { nome: "Exame de conferência " + sufixo, tipoResultado: "NUMERO", unidade: "kg" });
    assert.equal(tipo.ativo, true);
    assert.equal(tipo.contexto, "SANITARIO");
    const a = await criarAnimal("A", { brinco: prefixo + "-A" });
    const b = await criarAnimal("B", { brinco: prefixo + "-B" });
    const pendente = await criarAnimal("C", { brinco: prefixo + "-C" });
    const valores = [[a, "7,1253"], [b, "7,1254"]];
    await ir("/sanidade?aba=animais&busca=" + encodeURIComponent(prefixo));
    // A ordem dos cliques não pode inverter a associação animal-resultado.
    for (const { brinco } of [b, pendente, a]) await page.getByRole("checkbox", { name: "Selecionar " + brinco, exact: true }).check();
    await botao(page, "Coleta").click();
    await selecionar(page, page.locator("#coleta-tipo"), tipo.id);
    for (const [animal, valor] of valores) {
      const linha = page.locator(`tbody[aria-label="${animal.brinco}"]`);
      await linha.getByLabel("Resultado (kg)", { exact: true }).fill(valor);
    }
    await botao(page, "Revisar coletas").click();
    for (const [animal, valor] of valores) {
      await page.locator(`summary[aria-label="${animal.brinco}"]`).getByText(valor + " kg", { exact: true }).waitFor();
    }
    await page.locator(`summary[aria-label="${pendente.brinco}"]`).getByText("Aguardando resultado", { exact: true }).waitFor();
    const recibo = await confirmarPlanilha(botao(page, "Confirmar coletas"), "/sanidade/exames/coletivos");
    assert.equal(recibo.resultados.length, valores.length + 1);
    const exames = await prisma.exameAnimal.findMany({ where: { tipoExameId: tipo.id } });
    assert.equal(exames.length, valores.length + 1);
    assert.ok(exames.every(e => e.tarefaId === null));
    for (const [animal, valor] of valores) {
      const exame = exames.find(e => e.animalId === animal.id);
      assert.ok(exame, "Sem coleta para " + animal.brinco);
      assert.equal(exame.propriedadeId, propriedadeId);
      assert.equal(exame.status, "VALIDO");
      assert.equal(exame.data.toISOString().slice(0, 10), hoje);
      assert.equal(exame.resultadoNumero.toString(), valor.replace(",", "."));
    }
    const aguardando = exames.find(e => e.animalId === pendente.id);
    assert.ok(aguardando);
    assert.deepEqual([aguardando.propriedadeId, aguardando.status, aguardando.resultadoNumero], [propriedadeId, "VALIDO", null]);
    const filtros = { buscaAnimal: prefixo, situacao: "AGUARDANDO_RESULTADO" };
    const emAberto = await consultar("/sanidade/exames", filtros);
    assert.deepEqual(emAberto.map(e => e.id), [aguardando.id]);
    await ir("/sanidade?aba=exames&" + new URLSearchParams(filtros));
    await page.locator(`a[href*="/animais/${pendente.id}"]`).filter({ hasText: pendente.brinco }).first().waitFor();
  });

  await verificar("Rebanho e Nutrição · recusar entrada em consumo fechado sem cadastrar o animal", async () => {
    const fechamento = await prisma.fechamentoConsumo.findFirstOrThrow({
      where: { propriedadeId, status: "CONFIRMADO", lote: { ativo: true, propriedadeId }, fim: { lte: new Date(hoje) } },
      orderBy: [{ fim: "desc" }, { id: "asc" }],
    });
    const brinco = "QA-bloqueio-" + sufixo;
    const dataEntrada = fechamento.fim.toISOString().slice(0, 10);
    const resposta = await enviar("/animais", {
      chaveCadastro: randomUUID(), brinco, sexo: "F", origem: "COMPRADO", aptidao: "LEITE",
      dataNascimento: deslocar(dataEntrada, -18), dataEntrada, loteId: fechamento.loteId,
    });
    assert.equal(resposta.status(), 409, await resposta.text());
    const erro = await resposta.json();
    assert.equal(erro.code, "CONFLITO");
    assert.match(erro.error, /fechamento de consumo confirmado/);
    assert.ok(!erro.error.includes(fechamento.id));
    assert.equal(await prisma.animal.count({ where: { brinco } }), 0);
  });

  await verificar("Bezerreiro · vincular automaticamente pelo lote e iniciar fase publicada", async () => {
    // O lote de crias do seed já tem consumo fechado. Uma entrada ali
    // mudaria animal-dias de um período protegido pelo banco.
    const lote = await preparar("/lotes", { nome: "Crias para conferência " + sufixo });
    const perfil = await preparar("/bezerreiro/perfis", { chave: randomUUID(), loteId: lote.id });
    assert.equal(perfil.loteId, lote.id);
    assert.equal(perfil.propriedadeId, propriedadeId);
    assert.equal(perfil.ativo, true);
    const fase = await prisma.faseBezerreiroVersao.findFirstOrThrow({ where: { propriedadeId, publicada: true }, orderBy: { criadoEm: "desc" } });
    const animal = await criarAnimal("cria", { dataNascimento: deslocar(hoje, -18), dataEntrada: hoje, loteId: perfil.loteId });
    const participacao = await prisma.participacaoBezerreiro.findFirstOrThrow({
      where: { animalId: animal.id, perfilId: perfil.id, ate: null }, include: { fases: true },
    });
    assert.equal(participacao.fases.length, 0);
    await ficha(animal.id, "bezerreiro");
    await botao(page, "Alterar fase").click();
    const formulario = page.locator("#alterar-participacao");
    await selecionar(page, formulario.getByRole("combobox"), fase.id);
    const motivo = "Programação individual de alimentação " + sufixo;
    await formulario.locator("textarea").fill(motivo);
    await gravar(page.locator('button[form="alterar-participacao"]'), `/bezerreiro/participantes/${participacao.id}/fase`);
    const salvo = await prisma.participacaoBezerreiro.findUniqueOrThrow({ where: { id: participacao.id }, include: { fases: true } });
    assert.equal(salvo.versao, participacao.versao + 1);
    assert.equal(salvo.fases.length, 1);
    assert.equal(salvo.fases[0].faseVersaoId, fase.id);
    assert.equal(salvo.fases[0].motivo, motivo);
    assert.equal(salvo.fases[0].desde.toISOString().slice(0, 10), hoje);
    assert.equal(salvo.fases[0].ate, null);
  });

  const prepararCobertura = async rotulo => {
    const dataEntrada = deslocar(hoje, -310);
    const animal = await criarAnimal(rotulo, { dataEntrada });
    const touro = await criarAnimal("touro-" + rotulo, { sexo: "M", dataEntrada });
    const animalId = animal.id;
    const fato = dias => ({ chave: randomUUID(), animalId, data: deslocar(hoje, dias) });
    const conferirFase = async (situacao, rotulo, tentativasCiclo) => {
      const painel = await consultar("/reproducao/animais/" + animalId, {});
      assert.equal(painel.animais.length, 1);
      const [matriz] = painel.animais;
      assert.equal(matriz.animalId, animalId);
      assert.equal(matriz.situacao, situacao);
      assert.equal(matriz.contextoTemporal.situacaoReprodutiva, situacao);
      assert.equal(matriz.tentativasCiclo, tentativasCiclo);
      // A escrita ocorreu pela API. Repetir goto na mesma URL com hash
      // preserva o documento anterior no Chromium e não refaz a consulta.
      if (new URL(page.url()).pathname.endsWith("/animais/" + animalId)) {
        await page.reload({ waitUntil: "domcontentloaded" });
      } else {
        await ficha(animalId, "reproducao");
      }
      await page.locator("#ficha-painel-reproducao .miolo").getByText(rotulo, { exact: true }).waitFor();
      return matriz;
    };
    await preparar("/reproducao/situacoes-iniciais", {
      ...fato(-309), situacao: "VAZIA", classeReprodutiva: "NOVILHA", observacao: "Novilha sem parto no histórico de entrada",
    });
    await preparar("/reproducao/toques-aptidao", { ...fato(-297), resultado: "APTO", responsavel: "Veterinária de teste" });
    await conferirFase("VAZIA", "Vazia", 0);
    const cobertura = { animalId, data: deslocar(hoje, -296), tipo: "COBERTURA" };
    const sanidade = await consultar("/reproducao/tentativas/situacao-sanitaria", cobertura);
    assert.equal(sanidade.aptidao, "APTA");
    assert.equal(sanidade.avaliacao, "SEM_ALERTAS");
    const tentativa = await preparar("/reproducao/tentativas", {
      ...cobertura, chave: randomUUID(), origem: "DOCUMENTADA", touroId: touro.id,
      justificativaSemOrigem: "Cobertura observada no pasto", revisaoSanitaria: sanidade.revisaoSanitaria,
    });
    const aguardando = await conferirFase("AGUARDANDO_DIAGNOSTICO", "Aguardando diagnóstico", 1);
    assert.equal(aguardando.ultimaTentativa.id, tentativa.id);
    const diagnostico = resultado => preparar("/reproducao/avaliacoes", {
      ...fato(-262), resultado, tentativaId: tentativa.id, responsavel: "Veterinária de teste",
    });
    return { animalId, touro, fato, tentativa, conferirFase, diagnostico };
  };

  await verificar("Ciclo da matriz · anular o DG negativo e voltar a aguardar o diagnóstico da mesma cobertura", async () => {
    const { animalId, tentativa, conferirFase, diagnostico } = await prepararCobertura("dgneg");
    const dg = await diagnostico("NEGATIVO");
    const vazia = await conferirFase("VAZIA", "Vazia", 1);
    assert.equal(vazia.gestacao, null);
    const evidencia = await prisma.interpretacaoReprodutiva.findUniqueOrThrow({
      where: { id: dg.id }, include: { exame: { include: { resultados: true } } },
    });
    assert.equal(evidencia.tentativaId, tentativa.id);
    assert.equal(evidencia.exame.status, "VALIDO");
    assert.ok(evidencia.exame.resultados.some(r => r.campo === "CONCLUSAO_GESTACIONAL" && r.valor === "NEGATIVO" && r.vigente));
    const caminho = "/reproducao/avaliacoes/" + dg.id + "/anulacao";
    const previa = await consultar(caminho + "/previa", { propriedadeId });
    assert.equal(previa.animalId, animalId);
    assert.deepEqual(previa.impedimentos, []);
    const recibo = await preparar(caminho, {
      chave: randomUUID(), motivo: "Laudo divergente na conferência do DG", fingerprint: previa.fingerprint,
    });
    assert.deepEqual([recibo.id, recibo.status], [dg.id, "ANULADO"]);
    const exame = await prisma.exameAnimal.findUniqueOrThrow({ where: { id: evidencia.exameId } });
    assert.deepEqual([exame.animalId, exame.propriedadeId, exame.status], [animalId, propriedadeId, "ANULADO"]);
    assert.equal(await prisma.gestacaoAnimal.count({ where: { animalId } }), 0);
    const aguardando = await conferirFase("AGUARDANDO_DIAGNOSTICO", "Aguardando diagnóstico", 1);
    assert.equal(aguardando.ultimaTentativa.id, tentativa.id);
  });

  await verificar("Ciclo da matriz · impedir DG negativo durante a gestação e registrar perda pela ficha", async () => {
    const { animalId, tentativa, fato, conferirFase, diagnostico } = await prepararCobertura("perda");
    const dg = await diagnostico("POSITIVO");
    const gestante = await conferirFase("GESTANTE", "Gestante", 1);
    assert.equal(gestante.gestacao.id, dg.gestacaoId);
    const recusa = await enviar("/reproducao/avaliacoes", {
      ...fato(-1), resultado: "NEGATIVO", responsavel: "Veterinária de teste",
    });
    assert.equal(recusa.status(), 422);
    const erro = await recusa.json();
    assert.equal(erro.campo, "resultado");
    assert.match(erro.error, /registre a perda ou corrija o diagnóstico/i);
    await botao(page.getByRole("navigation", { name: "Consultas da matriz" }), "Gestação").click();
    await botao(page.getByRole("dialog", { name: "Gestação", exact: true }), "Registrar perda").click();
    const modal = page.getByRole("dialog", { name: "Registrar perda gestacional" });
    const motivo = "Perda confirmada na avaliação de teste " + sufixo;
    await modal.getByLabel("Motivo", { exact: true }).fill(motivo);
    const perda = await gravar(botao(modal, "Registrar perda"), "/reproducao/perdas");
    assert.equal(perda.id, dg.gestacaoId);
    const registro = await prisma.gestacaoAnimal.findUniqueOrThrow({ where: { id: dg.gestacaoId } });
    assert.deepEqual([registro.animalId, registro.propriedadeId, registro.tentativaId], [animalId, propriedadeId, tentativa.id]);
    assert.deepEqual([registro.tipoEncerramento, registro.motivoEncerramento, registro.encerradaEm.toISOString().slice(0, 10)], ["PERDA", motivo, hoje]);
    assert.equal(await prisma.partoAnimal.count({ where: { animalId } }), 0);
    assert.equal(await prisma.lactacaoAnimal.count({ where: { animalId } }), 0);
    const vazia = await conferirFase("VAZIA", "Vazia", 1);
    assert.equal(vazia.partos, 0);
    assert.equal(vazia.contextoTemporal.lactacaoVigente, null);
  });

  await verificar("Ciclo da matriz · conferir cobertura, gestação, filiação, lactação e ordenha na mesma ficha", async () => {
    const { animalId, touro, fato, tentativa, conferirFase, diagnostico } = await prepararCobertura("ciclo");
    const dg = await diagnostico("POSITIVO");
    assert.ok(dg.gestacaoId);
    const gestante = await conferirFase("GESTANTE", "Gestante", 1);
    assert.equal(gestante.gestacao.id, dg.gestacaoId);
    assert.equal(gestante.idadeGestacionalDias, 296);
    assert.equal(gestante.diasDesdeConfirmacao, 262);
    const parto = await preparar("/reproducao/partos", {
      ...fato(-11), gestacaoId: dg.gestacaoId, tipo: "NORMAL",
      crias: [{ viva: true, sexo: "F", aptidao: "LEITE", brinco: "QA-filha-" + sufixo }],
    });
    const gestacao = await prisma.gestacaoAnimal.findUniqueOrThrow({ where: { id: dg.gestacaoId } });
    assert.equal(gestacao.tentativaId, tentativa.id);
    assert.equal(gestacao.encerradaEm.toISOString().slice(0, 10), deslocar(hoje, -11));
    assert.equal(gestacao.tipoEncerramento, "PARTO");
    const cria = await prisma.criaParto.findFirstOrThrow({ where: { partoId: parto.id } });
    const filha = await prisma.animal.findUniqueOrThrow({ where: { id: cria.animalId } });
    assert.equal(filha.maeId, animalId);
    assert.equal(filha.paiId, touro.id);
    const posParto = await conferirFase("VAZIA", "Vazia", 0);
    assert.equal(posParto.gestacao, null);
    assert.equal(posParto.partos, 1);
    assert.equal(posParto.del, 11);
    assert.equal(posParto.situacaoProdutiva, "LACTANTE");
    const lactacao = posParto.contextoTemporal.lactacaoVigente;
    assert.equal(lactacao.partoId, parto.id);

    // A folha mede produção. A aferição de referência da ficha não deve somar
    // outro volume à folha nem ao denominador usado para apurar custo por litro.
    const dataOperacional = hoje;
    const folha = await consultar("/leite/folha", { dataOperacional });
    assert.ok(folha.sessoes.length);
    const incluir = !folha.animais.some(a => a.animalId === animalId);
    const medicoes = folha.sessoes.map(({ posicaoId }) => ({ animalId, posicaoId, estado: "MEDIDO", litros: 7.125 }));
    await preparar("/leite/folha", {
      chave: randomUUID(), dataOperacional, versaoEsperada: folha.versao, medicoes,
      ...(incluir ? { animaisAdicionar: [animalId], motivoCorrecao: "Lactação iniciada após o fechamento da população" } : {}),
    });
    const medidas = await prisma.medicaoLeite.findMany({ where: { participante: { animalId }, sessao: { dia: { propriedadeId, dataOperacional: new Date(dataOperacional) } } } });
    assert.equal(medidas.length, medicoes.length);
    for (const medida of medidas) {
      assert.equal(medida.lactacaoId, lactacao.id);
      assert.equal(medida.litros.toString(), "7.125");
    }
    await ficha(animalId, "producao");
    await page.reload({ waitUntil: "domcontentloaded" });
    const atual = page.locator("#lactacao-atual-animal");
    await botao(atual, "Ver datas da lactação").getByText("11", { exact: true }).waitFor();
    await botao(atual, "Registrar aferição").click();
    await page.getByPlaceholder("Informe os litros").fill("17,5");
    const salvar = botao(page, "Salvar aferição");
    await page.getByRole("checkbox", { name: "Registrar outra aferição nesta data" }).waitFor();
    assert.equal(await salvar.isDisabled(), true);
    await page.getByRole("checkbox", { name: "Registrar outra aferição nesta data" }).check();
    await gravar(salvar, `/leite/animais/${animalId}/afericoes`);
    const referencia = await prisma.afericaoReferenciaLeite.findFirstOrThrow({ where: { propriedadeId, animalId } });
    assert.equal(referencia.lactacaoId, lactacao.id);
    assert.equal(referencia.litros.toString(), "17.5");
    const leite = await consultar("/leite/custos", { animalId, inicio: dataOperacional, fim: dataOperacional });
    assert.equal(leite.consolidado.producao.litros, 7.125 * medicoes.length);
    assert.equal(leite.consolidado.producao.pendentes, 0);
  });

  const diaIndividualLivre = async deslocamento => {
    // Na V5 o último mês é GERAL. Aqui usamos um dia livre da janela
    // INDIVIDUAL, sem sobrescrever as folhas ou entradas de estoque da seed.
    const rotina = await prisma.configuracaoOrdenha.findFirstOrThrow({
      where: { propriedadeId, fonteProducao: "INDIVIDUAL", dias: { some: {} } },
      orderBy: { vigenteDesde: "desc" },
    });
    const data = deslocar(rotina.vigenteDesde.toISOString().slice(0, 10), deslocamento);
    const vigente = await prisma.configuracaoOrdenha.findFirstOrThrow({
      where: { propriedadeId, vigenteDesde: { lte: new Date(data) } }, orderBy: { vigenteDesde: "desc" },
    });
    assert.equal(vigente.id, rotina.id);
    assert.equal(await prisma.diaProducaoLeite.count({ where: { propriedadeId, dataOperacional: new Date(data) } }), 0);
    return { rotina, data };
  };

  await verificar("Custo por litro · rastrear despesa e produção da mesma matriz na folha individual", async () => {
    const { rotina, data } = await diaIndividualLivre(3);
    const animal = await criarAnimal("litro", { dataEntrada: deslocar(data, -8), partosAntesDaEntrada: 1 });
    const animalId = animal.id;
    const lactacao = await preparar("/reproducao/lactacoes", {
      chave: randomUUID(), animalId, inicio: deslocar(data, -30), motivo: "Lactação em curso na entrada",
    });
    const aplicacao = await preparar("/sanidade/aplicacoes", {
      chave: randomUUID(), animalId, data, aplicadaEm: data + "T12:00:00Z", finalidade: "TRATAMENTO",
      origemInsumo: "SEM_ORIGEM_JUSTIFICADA", justificativaSemOrigem: "Comprovante avulso da simulação",
      nomeProdutoAplicado: "Material QA " + sufixo, dose: "2", unidadeDose: "ML",
      estadoCarenciaLeite: "INFORMADO", estadoCarenciaCarne: "INFORMADO", carenciaLeiteHoras: 0, carenciaCarneHoras: 0,
    });
    const periodo = { animalId, inicio: data, fim: data };
    const folha = await consultar("/leite/folha", { dataOperacional: data });
    assert.ok(folha.sessoes.length > 1);
    assert.ok(folha.animais.some(a => a.animalId === animalId && a.lactacaoId === lactacao.id));
    const medicoes = folha.sessoes.map(({ posicaoId }) => ({ animalId, posicaoId, estado: "MEDIDO", litros: 8 }));
    await preparar("/leite/folha", { chave: randomUUID(), dataOperacional: data, versaoEsperada: folha.versao, medicoes });
    const medidas = await prisma.medicaoLeite.findMany({
      where: { participante: { animalId }, sessao: { dia: { propriedadeId, dataOperacional: new Date(data), configuracaoId: rotina.id } } },
    });
    assert.equal(medidas.length, medicoes.length);
    assert.ok(medidas.every(m => m.lactacaoId === lactacao.id && m.litros.toString() === "8"));
    const litros = 8 * medicoes.length;
    const custo = (12 * medicoes.length).toFixed(2);
    const pendente = await consultar("/leite/custos", periodo);
    assert.equal(pendente.consolidado.producao.litros, litros);
    assert.equal(pendente.consolidado.custoPorLitro, null);
    assert.ok(pendente.consolidado.motivos.includes("CUSTO_PENDENTE"));
    const editor = await abrirClassificacao(animalId, "APLICACAO:" + aplicacao.id);
    await selecionar(page, editor.locator("label").filter({ hasText: "Finalidade gerencial" }).getByRole("combobox"), "SANIDADE");
    await editor.getByRole("checkbox", { name: "Serviço/procedimento não aplicável" }).click();
    await editor.getByRole("spinbutton").fill(custo);
    const referencia = "QA-" + sufixo;
    await editor.getByLabel("Referência da comprovação").fill(referencia);
    await editor.getByLabel("Evidência do valor").fill("Comprovante sintético do material atribuído à matriz");
    await editor.getByLabel("Motivo da classificação").fill("Conferido na simulação de custo individual");
    await gravar(botao(page, "Salvar classificação"), "/custos/classificacao", "PUT");
    const classe = await prisma.classificacaoCustoPecuaria.findUniqueOrThrow({ where: { aplicacaoId: aplicacao.id } });
    assert.equal(classe.valorMaterialDocumentado.toFixed(2), custo);
    assert.equal(classe.documentoMaterial.referencia, referencia);
    const direto = await consultar("/custos", periodo);
    assert.equal(direto.totalConhecido, custo);
    assert.equal(direto.componentesPendentes, 0);
    const leite = await consultar("/leite/custos", periodo);
    assert.equal(leite.coberturaPeriodo.completa, true);
    assert.equal(leite.animais.length, 1);
    assert.equal(leite.animais[0].animalId, animalId);
    for (const total of [leite.animais[0], leite.consolidado]) {
      assert.equal(total.custos.totalConhecido, custo);
      assert.equal(total.custos.cobertura, "COMPLETO");
      const material = total.custos.componentes.filter(c => c.natureza === "MATERIAL");
      assert.equal(material.length, 1);
      assert.equal(material[0].fonteId, aplicacao.id);
      assert.equal(material[0].valor, custo);
      assert.equal(total.producao.litros, litros);
      assert.equal(total.producao.completa, true);
      assert.equal(total.situacao, "APURADO");
      assert.equal(total.custoPorLitro, "1.50");
    }
    const resumo = await consultar("/leite/custos", { ...periodo, formato: "resumo" });
    assert.equal(resumo.consolidado.custoPorLitro, "1.50");
    const umaOrdenha = await consultar("/leite/custos", { ...periodo, posicaoId: medicoes[0].posicaoId });
    assert.equal(umaOrdenha.consolidado.producao.litros, 8);
    assert.equal(umaOrdenha.consolidado.custoPorLitro, null);
    assert.ok(umaOrdenha.consolidado.motivos.includes("ORDENHA_SEM_RATEIO"));
  });

  // As três planilhas usam as mesmas matrizes. As referências são obtidas no
  // banco a cada etapa e cada tela é reaberta depois da confirmação.
  const prefixoLactantes = "QA-plan-" + sufixo;
  const dataPartos = deslocar(hoje, -6);
  const dataManejo = deslocar(hoje, -1);
  const grupo = [
    { brinco: prefixoLactantes + "-A", cria: "QA-criaA-" + sufixo, peso: "32.75", litros: "13.2", hora: "21:00" },
    { brinco: prefixoLactantes + "-B", cria: "QA-criaB-" + sufixo, peso: "34.25", litros: "0", hora: "22:00" },
  ];
  const linhaManejo = brinco => page.getByRole("rowgroup", { name: brinco, exact: true });
  const marcarMatrizes = async () => {
    for (const { brinco } of grupo) await page.getByLabel("Marcar " + brinco, { exact: true }).click();
  };
  const consultarMatrizes = async () => {
    const matrizes = await prisma.animal.findMany({
      where: { brinco: { in: grupo.map(m => m.brinco) }, localizacoes: { some: { propriedadeId } } },
      orderBy: { brinco: "asc" },
    });
    assert.equal(matrizes.length, grupo.length);
    return Promise.all(matrizes.map(async (matriz, i) => {
      assert.equal(matriz.brinco, grupo[i].brinco);
      const partos = await prisma.partoAnimal.findMany({
        where: { animalId: matriz.id, propriedadeId, status: "VALIDO" },
        include: { LactacaoAnimal: true, CriaParto: { include: { Animal: true, vinculosPesagem: { where: { revogadoEm: null }, include: { pesagem: true } } } } },
      });
      assert.equal(partos.length, 1);
      const [parto] = partos;
      assert.equal(parto.data.toISOString().slice(0, 10), dataPartos);
      assert.equal(parto.CriaParto.length, 1);
      const [cria] = parto.CriaParto;
      assert.equal(cria.Animal.brinco, grupo[i].cria);
      // O parto prova quem gestou a cria. Sem tentativa ou declaração de
      // genética, a mãe genética precisa continuar desconhecida.
      assert.deepEqual([parto.animalId, cria.partoId, cria.animalId], [matriz.id, parto.id, cria.Animal.id]);
      assert.deepEqual([cria.Animal.maeId, cria.Animal.maeExternaId], [null, null]);
      assert.equal(cria.vinculosPesagem.length, 1);
      const [{ pesagem }] = cria.vinculosPesagem;
      assert.equal(pesagem.animalId, cria.animalId);
      assert.equal(pesagem.pesoKg.toFixed(2), grupo[i].peso);
      assert.equal(parto.LactacaoAnimal.origem, "PARTO_AUTOMATICO");
      assert.equal(parto.LactacaoAnimal.inicio.toISOString().slice(0, 10), dataPartos);
      return { ...grupo[i], animalId: matriz.id, lactacaoId: parto.LactacaoAnimal.id };
    }));
  };
  await verificar("Planilha de partos · confirmar as crias, as pesagens e a abertura das duas lactações", async () => {
    const matrizes = [];
    for (const m of grupo) matrizes.push(await criarAnimal("parto", { brinco: m.brinco }));
    await ir("/reproducao?rotina=ciclos&q=" + encodeURIComponent(prefixoLactantes));
    await marcarMatrizes();
    await botao(page, "Parto").click();
    const dataComum = page.getByLabel("Data comum", { exact: true });
    await dataComum.fill(dataPartos.split("-").reverse().join("/"));
    await dataComum.press("Tab");
    for (const m of grupo) {
      const linha = linhaManejo(m.brinco);
      await linha.getByLabel("Tentativa compatível").selectOption("sem-tentativa");
      await linha.getByLabel("Desfecho do parto").selectOption("F_VIVA");
      await linha.getByLabel("Brinco", { exact: true }).fill(m.cria);
      await linha.getByLabel("Peso ao nascer (kg)").fill(m.peso.replace(".", ","));
      await linha.getByLabel("Lote da cria").selectOption("sem-lote");
    }
    await botao(page, "Revisar partos").click();
    await confirmarPlanilha(botao(page, "Salvar 2 partos"), matrizes.map(a => ({ caminho: "/reproducao/partos", animalId: a.id })));
    await page.getByRole("region", { name: "Partos registrados" }).waitFor();
    for (const m of await consultarMatrizes()) {
      await ficha(m.animalId, "producao");
      await botao(page.locator("#lactacao-atual-animal"), "Ver datas da lactação").getByText("6", { exact: true }).waitFor();
    }
  });

  const abrirFolhaGrupo = () => ir("/leite?leiteSecao=ordenhas&leiteModo=individual&dataOperacional=" + dataManejo + "&leiteBusca=" + encodeURIComponent(prefixoLactantes));
  await verificar("Planilha de medições · salvar volume e zero na mesma ordenha e preservar os turnos pendentes", async () => {
    const matrizes = await consultarMatrizes();
    const folha = await consultar("/leite/folha", { dataOperacional: dataManejo });
    assert.ok(folha.sessoes.length > 1);
    const adicionar = matrizes.filter(m => !folha.animais.some(a => a.animalId === m.animalId)).map(m => m.animalId);
    if (adicionar.length) await preparar("/leite/folha", {
      chave: randomUUID(), dataOperacional: dataManejo, versaoEsperada: folha.versao,
      medicoes: [], animaisAdicionar: adicionar, motivoCorrecao: "Partos informados depois da criação da folha",
    });
    await abrirFolhaGrupo();
    await marcarMatrizes();
    await botao(page, "Registrar medições").click();
    for (const m of matrizes) await linhaManejo(m.brinco).getByLabel("Litros (L)").fill(m.litros.replace(".", ","));
    await botao(page, "Revisar medições").click();
    await confirmarPlanilha(botao(page, "Salvar 2 medições"), "/leite/folha");
    await page.reload({ waitUntil: "domcontentloaded" });
    for (const m of matrizes) {
      const salvas = await prisma.medicaoLeite.findMany({
        where: { participante: { animalId: m.animalId }, sessao: { dia: { propriedadeId, dataOperacional: new Date(dataManejo) } } },
        include: { sessao: true },
      });
      assert.equal(salvas.length, folha.sessoes.length);
      const [medida] = salvas.filter(i => i.estado === "MEDIDO");
      assert.equal(medida.sessao.posicaoId, folha.sessoes[0].posicaoId);
      assert.equal(medida.lactacaoId, m.lactacaoId);
      assert.equal(medida.litros.toString(), m.litros);
      assert.equal(salvas.filter(i => i.estado === "PENDENTE" && i.litros === null).length, salvas.length - 1);
      const visivel = await page.getByLabel("Litros de brinco " + m.brinco, { exact: true }).inputValue();
      assert.ok(visivel.length);
      assert.equal(Number(visivel.replace(",", ".")), Number(m.litros));
    }
  });

  await verificar("Planilha de secagens · conservar horários distintos e pesar somente a primeira vaca", async () => {
    const matrizes = await consultarMatrizes();
    await abrirFolhaGrupo();
    await marcarMatrizes();
    await botao(page, "Registrar secagem").click();
    for (const m of matrizes) {
      const linha = linhaManejo(m.brinco);
      await linha.getByLabel("Motivo da secagem").fill("Secagem registrada no manejo coletivo " + m.brinco);
      await linha.getByLabel("Horário").fill(m.hora);
    }
    await linhaManejo(matrizes[0].brinco).getByLabel("Peso (kg)").fill("421,5");
    await botao(page, "Revisar secagens").click();
    await confirmarPlanilha(botao(page, "Salvar 2 secagens"), matrizes.map(m => ({ caminho: `/reproducao/lactacoes/${m.lactacaoId}/encerramento` })));
    for (const [i, m] of matrizes.entries()) {
      const lactacao = await prisma.lactacaoAnimal.findUniqueOrThrow({
        where: { id: m.lactacaoId },
        include: { vinculosPesagemSecagem: { where: { revogadoEm: null }, include: { pesagem: true } } },
      });
      assert.equal(lactacao.animalId, m.animalId);
      assert.equal(lactacao.encerramentoPropriedadeId, propriedadeId);
      assert.equal(lactacao.encerradaEm.toISOString().slice(0, 10), dataManejo);
      assert.equal(lactacao.encerramentoHorario, m.hora);
      assert.equal(lactacao.vinculosPesagemSecagem.length, i === 0 ? 1 : 0);
      if (!i) {
        const [{ pesagem }] = lactacao.vinculosPesagemSecagem;
        assert.equal(pesagem.pesoKg.toString(), "421.5");
        assert.equal(pesagem.animalId, m.animalId);
        assert.equal(pesagem.data.toISOString().slice(0, 10), dataManejo);
      }
      await ficha(m.animalId, "producao");
      await botao(page.locator("#lactacao-atual-animal"), "Ver datas da secagem").getByText("1", { exact: true }).waitFor();
    }
  });

  const abrirSelecaoSanitaria = async (rotulo, acao) => {
    const prefixo = "QA-" + rotulo + "-" + sufixo;
    const animais = [];
    for (const letra of ["A", "B"]) animais.push(await criarAnimal(rotulo, { brinco: prefixo + "-" + letra }));
    await ir("/sanidade?aba=animais&busca=" + encodeURIComponent(prefixo));
    for (const a of animais) await page.getByRole("checkbox", { name: "Selecionar " + a.brinco, exact: true }).check();
    await botao(page, acao).click();
    return animais;
  };

  await verificar("Planilha de protocolo · conservar o início individual e gerar os exames de D0 e D7", async () => {
    const nome = "Ciclo QA " + sufixo;
    const tipo = await preparar("/sanidade/tipos-exame", { nome: "Exame do ciclo QA " + sufixo, tipoResultado: "NUMERO", unidade: "kg" });
    const cadastro = await page.request.post(base + raiz + "/sanidade/protocolos", {
      headers, data: {
        publicado: true, nome: "Protocolo QA " + sufixo, finalidade: "SANITARIO",
        etapas: [0, 7].map(diaRelativo => ({ nome: "Conferência D" + diaRelativo, diaRelativo, tipo: "EXAME", tipoExameId: tipo.id })),
      },
    });
    if (!cadastro.ok()) throw new Error(`Cadastro do protocolo HTTP ${cadastro.status()} · ${await cadastro.text()}`);
    const protocolo = await cadastro.json();
    assert.ok(protocolo.publicadoEm);
    const [a, b] = await abrirSelecaoSanitaria("prot", "Iniciar protocolo");
    await page.locator("#rodada-nome").fill(nome);
    await page.getByRole("combobox", { name: "Protocolo publicado" }).click();
    await page.getByPlaceholder("Buscar protocolo publicado").fill(protocolo.nome);
    await page.getByRole("option", { name: protocolo.nome + " · v" + protocolo.versao }).click();
    const ontem = deslocar(hoje, -1);
    const motivo = "Início individual antecipado na conferência QA";
    const inicio = linhaManejo(b.brinco).getByLabel("Início", { exact: true });
    await inicio.fill(ontem.split("-").reverse().join("/"));
    await inicio.press("Tab");
    await linhaManejo(b.brinco).getByLabel("Motivo da data diferente").fill(motivo);
    await botao(page, "Revisar ciclo").click();
    const recibo = await confirmarPlanilha(botao(page, "Confirmar ciclo"), "/sanidade/rodadas");
    assert.equal(recibo.protocoloId, protocolo.id);
    assert.equal(recibo.propriedadeId, propriedadeId);
    const programacoes = await prisma.programacaoProtocolo.findMany({ where: { propriedadeId, protocoloId: protocolo.id } });
    assert.equal(programacoes.length, 1);
    assert.equal(programacoes[0].id, recibo.id);
    assert.equal(programacoes[0].inicioReferencia.toISOString().slice(0, 10), hoje);
    const participantes = await prisma.participacaoProtocolo.findMany({
      where: { rodadaId: recibo.id, propriedadeId, protocoloId: protocolo.id },
      include: { tarefas: { orderBy: { previstaPara: "asc" } } },
    });
    assert.equal(participantes.length, 2);
    for (const [animal, data] of [[a, hoje], [b, ontem]]) {
      const p = participantes.find(x => x.animalId === animal.id);
      assert.ok(p);
      assert.equal(p.inicio.toISOString().slice(0, 10), data);
      assert.deepEqual(p.tarefas.map(t => t.previstaPara.toISOString().slice(0, 10)), [data, deslocar(data, 7)]);
      assert.ok(p.tarefas.every(t => t.parametros.tipo === "EXAME" && t.parametros.tipoExameId === tipo.id));
      const auditoria = await prisma.auditoriaPecuaria.findFirstOrThrow({
        where: { entidadeId: p.id, acao: "INCLUSAO_RODADA", propriedadeId, animalId: animal.id },
      });
      assert.equal(auditoria.depois.justificativaInicio, animal.id === b.id ? motivo : null);
    }
    await ir("/sanidade?aba=agenda&visaoAgenda=rodadas&rodadaId=" + recibo.id);
    const detalhe = page.locator(".sanidade-ciclo-detalhe");
    await detalhe.getByText(nome, { exact: true }).waitFor();
    for (const dia of [0, 7]) {
      const etapa = detalhe.getByRole("button", { name: new RegExp("Conferência D" + dia + ".*2 pendentes") });
      if (dia) await etapa.click();
      else await etapa.waitFor();
      for (const [animal, data] of [[a, hoje], [b, ontem]]) {
        const prevista = deslocar(data, dia).split("-").reverse().join("/");
        const linha = detalhe.locator(".protocolo-tarefas tr").filter({ hasText: animal.brinco });
        await linha.getByText(prevista, { exact: true }).waitFor();
      }
    }
  });

  await verificar("Planilha de aplicação · baixar 1 e 2 mL, zerar o estoque e reabrir as carências das duas matrizes", async () => {
    const criarNoEstoque = async (rota, data) => {
      const resposta = await page.request.post(base + "/api/estoque/" + rota, { headers, data });
      if (!resposta.ok()) throw new Error(`Fixture de estoque ${rota} HTTP ${resposta.status()} · ${await resposta.text()}`);
      return resposta.json();
    };
    const tipo = await prisma.tipoAplicacaoSanitaria.findFirstOrThrow({ where: { nome: "Tratamento", ativo: true } });
    const categoria = await prisma.categoria.findFirstOrThrow({ where: { nome: "Medicamentos veterinários", ativo: true } });
    const centro = await prisma.centroCusto.findFirstOrThrow({ where: { nome: "Produção leiteira", ativo: true } });
    const produto = await criarNoEstoque("produtos", {
      nome: "Medicamento QA " + sufixo, unidade: "ML", categoriaId: categoria.id, centroCustoIds: [centro.id],
      usoSanitario: true, rastrearPartidas: false,
      perfilSanitario: { tipoAplicacaoId: tipo.id, viaPadrao: "Demonstrativa", carenciaLeiteHoras: 48, carenciaCarneHoras: 96 },
    });
    const ajuste = await criarNoEstoque("ajustes", {
      produtoId: produto.id, centroCustoId: centro.id, propriedadeId, data: deslocar(hoje, -1),
      quantidadeContada: 3, saldoEsperado: 0, custoUnitario: 1.5, referenciaValor: "QA",
      evidenciaValor: "Valor sintético para a conferência da aplicação", observacao: "Saldo inicial sintético da planilha",
    });
    assert.equal(ajuste.saldoAnterior, 0);
    assert.equal(ajuste.diferenca, 3);
    const [a, b] = await abrirSelecaoSanitaria("dose", "Aplicação");
    const comuns = page.locator(".san-aplicacao-comum");
    await selecionar(page, comuns.locator("#san-tipo"), tipo.id);
    await comuns.getByRole("button", { name: /Medicamento do estoque/ }).click();
    const produtos = page.getByRole("dialog", { name: "Selecionar produto" });
    await produtos.getByRole("searchbox", { name: "Buscar produto" }).fill(produto.nome);
    await produtos.getByRole("radio", { name: new RegExp(produto.nome) }).click();
    await botao(produtos, "Confirmar seleção").click();
    await comuns.locator("#san-hora").fill("00:00");
    await comuns.locator("#san-dose").fill("2");
    await linhaManejo(a.brinco).getByLabel(/^Quantidade/).fill("1");
    await botao(page, "Revisar aplicações").click();
    const recibo = await confirmarPlanilha(botao(page, "Salvar 2 aplicações"), "/sanidade/aplicacoes/coletivas");
    assert.equal(recibo.aplicacoes.length, 2);
    const where = { produtoId: produto.id, propriedadeId };
    const aplicacoes = await prisma.aplicacaoProduto.findMany({ where, include: { movimentoEstoque: true } });
    assert.equal(aplicacoes.length, 2);
    assert.equal(await prisma.movimentoEstoque.count({ where: { ...where, tipo: "SAIDA" } }), 2);
    for (const [animal, dose] of [[a, 1], [b, 2]]) {
      const fato = aplicacoes.find(x => x.animalId === animal.id);
      assert.ok(fato);
      assert.ok(recibo.aplicacoes.some(x => x.id === fato.id && x.animalId === animal.id));
      assert.deepEqual([fato.status, fato.origemInsumo, fato.tipoAplicacaoId], ["VALIDO", "BAIXA_ESTOQUE", tipo.id]);
      assert.deepEqual([Number(fato.dose), Number(fato.quantidadeUtilizada), fato.unidadeDose], [dose, dose, "ML"]);
      assert.deepEqual([fato.carenciaLeiteHoras, fato.carenciaCarneHoras], [48, 96]);
      const saida = fato.movimentoEstoque;
      assert.deepEqual([saida.status, saida.tipo, saida.origem], ["CONFIRMADO", "SAIDA", "SANIDADE"]);
      assert.deepEqual([saida.produtoId, saida.propriedadeId, Number(saida.quantidade)], [produto.id, propriedadeId, dose]);
    }
    const saldo = await page.request.get(base + "/api/estoque/produtos/" + produto.id, { headers });
    assert.ok(saldo.ok());
    assert.equal(Number((await saldo.json()).saldo), 0);
    const buscaAnimal = "QA-dose-" + sufixo;
    const carencias = await consultar("/sanidade/carencias", { buscaAnimal, paginado: true });
    assert.deepEqual([carencias.total, carencias.vigentes], [2, 2]);
    await ir("/sanidade?aba=carencias&buscaAnimal=" + encodeURIComponent(buscaAnimal));
    for (const fato of aplicacoes) {
      const linha = carencias.itens.find(x => x.animal.id === fato.animalId);
      assert.ok(linha);
      for (const [destino, horas] of [["leite", 48], ["carne", 96]]) {
        assert.equal(linha[destino].estado, "CONHECIDO");
        assert.equal(Date.parse(linha[destino].ate) - fato.aplicadaEm.getTime(), horas * 3_600_000);
      }
      await page.locator(`.sanidade-carencias-tabela a[href$="animalId=${fato.animalId}"]`).filter({ hasText: linha.animal.brinco }).first().waitFor();
    }
  });

  await verificar("Leite · impedir a venda de uma origem com carência retroativa mesmo após anular o documento", async () => {
    const { data } = await diaIndividualLivre(4);
    const animal = await criarAnimal("origem", { dataEntrada: deslocar(data, -8), partosAntesDaEntrada: 1 });
    const animalId = animal.id;
    const lactacao = await preparar("/reproducao/lactacoes", {
      chave: randomUUID(), animalId, inicio: deslocar(data, -30), motivo: "Lactação comprovada na aquisição",
    });
    const produto = await prisma.produto.create({ data: {
      nome: "Leite com origem QA " + sufixo, unidade: "L", rastrearPartidas: false,
      categoria: { create: { nome: "Ordenha QA " + sufixo } },
    } });
    const comprador = await prisma.parceiro.create({ data: {
      nome: "Comprador QA " + sufixo, papeis: { create: [{ papel: "CLIENTE" }] },
    } });
    const folha = await consultar("/leite/folha", { dataOperacional: data });
    assert.ok(folha.animais.some(a => a.animalId === animalId && a.lactacaoId === lactacao.id));
    const medicoes = folha.sessoes.slice(0, 2).map(({ posicaoId }) => ({ animalId, posicaoId, estado: "MEDIDO", litros: 9 }));
    assert.equal(medicoes.length, 2);
    const salva = await preparar("/leite/folha", { chave: randomUUID(), dataOperacional: data, versaoEsperada: folha.versao, medicoes });
    const matriz = salva.animais.find(a => a.animalId === animalId);
    const confirmarOrigem = indice => {
      const sessao = salva.sessoes[indice];
      const medicao = matriz.medicoes.find(m => m.posicaoId === sessao.posicaoId);
      assert.equal(medicao.litros, 9);
      return page.request.post(base + raiz + "/leite/estoque/confirmacoes", {
        headers, data: {
          chave: randomUUID(), produtoId: produto.id, sessaoId: sessao.id, versaoEsperada: sessao.versao,
          natureza: "COMERCIAL", medicaoIds: [medicao.id], motivoNatureza: "Leite destinado à venda",
          motivoParcial: "Somente a matriz de controle desta ordenha",
        },
      });
    };
    const entrada = await confirmarOrigem(0);
    if (!entrada.ok()) throw new Error(`Confirmação de origem HTTP ${entrada.status()} · ${await entrada.text()}`);
    const recibo = await entrada.json();
    const origem = await prisma.entradaProducaoLeite.findUniqueOrThrow({
      where: { id: recibo.id }, include: { vinculosMedicoes: { where: { ativo: true } } },
    });
    assert.deepEqual(origem.vinculosMedicoes.map(v => v.medicaoId), [matriz.medicoes.find(m => m.posicaoId === salva.sessoes[0].posicaoId).id]);
    assert.equal(origem.snapshot.carencia.animais[0].estado, "SEM_RESTRICAO_REGISTRADA");
    const saldo = () => consultar("/leite/estoque", { produtoId: produto.id });
    const inicial = await saldo();
    assert.deepEqual([inicial.comercial.confiavel, Number(inicial.comercial.quantidadeLitros)], [true, 9]);

    // O produto só tem esta origem. Quando a aplicação chega depois da entrada,
    // a venda precisa reavaliar a ordenha, mesmo que a carência já tenha vencido hoje.
    const anterior = deslocar(data, -1);
    const aplicacao = await preparar("/sanidade/aplicacoes", {
      chave: randomUUID(), animalId, data: anterior, aplicadaEm: anterior + "T12:00:00Z", finalidade: "TRATAMENTO",
      origemInsumo: "SEM_ORIGEM_JUSTIFICADA", justificativaSemOrigem: "Documento de manejo lançado posteriormente",
      nomeProdutoAplicado: "Aplicação retroativa QA " + sufixo, dose: "2", unidadeDose: "ML",
      estadoCarenciaLeite: "INFORMADO", estadoCarenciaCarne: "INFORMADO", carenciaLeiteHoras: 72, carenciaCarneHoras: 96,
    });
    const segunda = await confirmarOrigem(1);
    assert.equal(segunda.status(), 409);
    const restricao = await segunda.json();
    assert.deepEqual([restricao.code, restricao.campo], ["CONFLITO", "natureza"]);
    assert.match(restricao.error, /carência de venda/i);
    await preparar("/sanidade/aplicacoes/" + aplicacao.id + "/anulacao", {
      motivo: "Documento incorreto, administração e consumo confirmados", destinoConsumo: "MANTER_CONSUMO", administracaoMantida: true,
    });
    const anulada = await prisma.aplicacaoProduto.findUniqueOrThrow({ where: { id: aplicacao.id } });
    assert.deepEqual([anulada.status, anulada.consumoMantido, anulada.administracaoMantida], ["ANULADO", true, true]);

    await ir("/leite?leiteSecao=vendas");
    await botao(page, "Venda avulsa").click();
    const venda = page.getByRole("dialog", { name: "Venda avulsa", exact: true });
    await botao(venda, "Produto de leite").click();
    const selecao = page.getByRole("dialog", { name: "Selecionar produto" });
    await selecao.getByRole("searchbox", { name: "Buscar produto" }).fill(produto.nome);
    await selecao.getByRole("radio", { name: new RegExp(produto.nome) }).click();
    await page.route(u => u.pathname === raiz + "/leite/estoque" && u.searchParams.get("produtoId") === produto.id,
      route => route.abort(), { times: 1 });
    await botao(selecao, "Confirmar seleção").click();
    await selecionar(page, venda.locator("label").filter({ hasText: "Comprador" }).getByRole("combobox"), comprador.id);
    await venda.getByLabel("Litros retirados").fill("1");
    await venda.getByLabel("Valor total acordado (R$)").fill("3");
    const repetir = botao(venda, "Consultar saldo novamente");
    await repetir.waitFor();
    assert.ok(await botao(venda, "Confirmar retirada e venda").isDisabled());
    await repetir.click();
    await venda.getByText("Saldo comercial de 9 L.", { exact: true }).waitFor();
    assert.equal(await venda.getByLabel("Litros retirados").inputValue(), "1");
    assert.equal(await venda.getByLabel("Valor total acordado (R$)").inputValue(), "3");
    const [bloqueio] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === raiz + "/leite/estoque/vendas"),
      botao(venda, "Confirmar retirada e venda").click(),
    ]);
    assert.equal(bloqueio.status(), 409);
    const falha = await bloqueio.json();
    assert.equal(falha.code, "CONFLITO");
    assert.match(falha.error, /carência histórica/i);
    await venda.getByRole("alert").filter({ hasText: /carência histórica/i }).waitFor();
    assert.equal(await venda.getByLabel("Litros retirados").inputValue(), "1");
    assert.equal(await prisma.operacao.count({ where: { propriedadeId, parceiroId: comprador.id } }), 0);
    const movimentos = await prisma.movimentoEstoque.findMany({ where: { propriedadeId, produtoId: produto.id } });
    assert.deepEqual(movimentos.map(m => [m.id, m.tipo, m.status, Number(m.quantidade)]), [[origem.movimentoId, "ENTRADA", "CONFIRMADO", 9]]);
    assert.equal(Number((await saldo()).quantidadeLitros), 9);
  });
}
