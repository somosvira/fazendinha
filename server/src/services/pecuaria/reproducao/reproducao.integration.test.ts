import { exigirBancoIntegracaoPecuaria } from "../../../lib/banco-pecuaria-integration.fixture.js";
import { previaReversao, reverterGestacao, schemaReversao } from "./reversao-gestacao.js";
import { limparAlertasReprodutivosFixtureTx } from "../../../test/alertas-reprodutivos.fixture.js";
import { criarAptidaoFixture, limparAptidaoFixture } from "../../../test/aptidao-reprodutiva.fixture.js";
import { criarEntradaValorizadaFixture, limparMovimentosValorizadosFixture } from "../../../test/estoque-valorizado.fixture.js";
import { reverterAbertura } from "./lactacoes.js";
import { corrigirExame } from "../sanidade/exames.js";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as regras from "../rebanho/regras.js";
import { prisma } from "../../../db.js";
import { estornarOperacao } from "../../financeiro/operacoes.js";
import { cadastrar, editar, movimentar, darBaixa, mudarDestino, desfazerDestino, buscarFicha, listar } from "../rebanho/animais.js";
import {
  cadastrarAnimalSchema,
  editarAnimalSchema,
  movimentarSchema,
} from "../rebanho/schemas.js";
import {
  criarSituacaoInicial,
  criarTentativa,
  criarAvaliacao,
  criarParto,
  consultarVinculoParto,
  registrarPerda,
  criarRestricao,
  encerrarRestricao,
  configurarRegraSanitaria,
  criarExposicao,
  painelReproducao,
  completarIdentificacao,
  atualizarPrevisao,
  corrigirVinculoGestacao,
  corrigirLactacao,
  encerrarLactacao,
  obterEstadoReprodutivoTx,
} from "./registros.js";
import { previaAnulacao, anularFato } from "./correcoes.js";
import { totalAtribuidoServicoTx } from "./atribuicoes-servico.js";
import {
  criarVisita,
  adicionarAtividade,
  imprimirVisita,
  salvarRascunho,
  confirmarAtividade,
  detalheVisita,
  previaAtividade,
} from "./visitas.js";
import { criarTipoExame } from "../sanidade/exames.js";
import {
  criarProtocolo,
  publicarProtocolo,
  iniciarExecucao,
} from "../sanidade/protocolos.js";
const suite =
  process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;
const run = crypto.randomUUID().slice(0, 8);
let propriedadeId: number, propriedade2: number;
const animais: string[] = [],
  produtos: string[] = [],
  materiais: string[] = [],
  protocolos: string[] = [],
  tiposExame: string[] = [],
  doencas: string[] = [],
  operacoes: string[] = [];
async function animal(sexo: "F" | "M" = "F", loteId?: string, papelReprodutivo?: "NENHUM" | "DOADORA" | "RECEPTORA") {
  const a = await cadastrar(
    cadastrarAnimalSchema.parse({
      brinco: `V4-${run}-${animais.length}`,
      sexo,
      origem: "COMPRADO",
      aptidao: "LEITE",
      papelReprodutivo,
      dataNascimento: "2024-01-01",
      dataEntrada: "2026-01-01",
      propriedadeId,
      loteId,
    }),
    null,
  );
  animais.push(a.id);
  if (sexo === "F") await criarAptidaoFixture(prisma, a.id, propriedadeId, new Date("2026-01-01"));
  return a.id;
}
async function material(
  tipo: "SEMEN" | "EMBRIAO" = "SEMEN",
  doadoraId?: string,
  comPartida = false,
) {
  const touro = await animal("M"),
    produto = await prisma.produto.create({
      data: {
        nome: `Gen V4 ${run}-${produtos.length}`,
        usoGenetico: true,
        unidade: "DOSE",
        rastrearPartidas: comPartida,
      },
    });
  produtos.push(produto.id);
  const partida = comPartida ? await prisma.partidaProduto.create({ data: { produtoId: produto.id, codigo: `LOTE-${run}`, validade: new Date("2027-01-01") } }) : null;
  await criarEntradaValorizadaFixture({
    data: {
      propriedadeId,
      produtoId: produto.id,
      tipo: "ENTRADA",
      origem: "INVENTARIO_INICIAL",
      data: new Date("2026-01-01"),
      quantidade: 3,
      custoUnitario: 10,
      valorTotal: 30,
      ...(partida ? { alocacaoPartidaEstoques: { create: { partidaId: partida.id, quantidade: 3 } } } : {}),
    },
  });
  const material = await prisma.materialGenetico.create({
    data: { nome: produto.nome, produtoId: produto.id, tipo, touroId: touro, doadoraId },
  });
  materiais.push(material.id);
  return { ...material, produtoId: produto.id, partidaFixtureId: partida?.id };
}
const base = (animalId: string, data = "2026-09-01") => ({
  animalId,
  data,
  propriedadeId,
  chave: crypto.randomUUID(),
});
afterAll(async () => {
  if (!propriedadeId) return;
  const props = { in: [propriedadeId, propriedade2].filter(Boolean) },
    ids = { in: animais },
    ps = { in: produtos };
  await limparAlertasReprodutivosFixtureTx(prisma, animais);
  const visitas = await prisma.visitaVeterinaria.findMany({
      where: { propriedadeId: props },
    }),
    atividades = await prisma.atividadeVisita.findMany({
      where: { visitaId: { in: visitas.map((v) => v.id) } },
    });
  await prisma.participanteVisita.deleteMany({
    where: { atividadeId: { in: atividades.map((a) => a.id) } },
  });
  await prisma.atividadeVisita.deleteMany({
    where: { id: { in: atividades.map((a) => a.id) } },
  });
  await prisma.impressaoVisita.deleteMany({
    where: { visitaId: { in: visitas.map((v) => v.id) } },
  });
  await prisma.visitaVeterinaria.deleteMany({
    where: { propriedadeId: props },
  });
  await prisma.interpretacaoReprodutiva.deleteMany({
    where: { exame: { propriedadeId: props } },
  });
  const partos = await prisma.partoAnimal.findMany({
    where: { propriedadeId: props },
  });
  await prisma.criaParto.deleteMany({
    where: { partoId: { in: partos.map((p) => p.id) } },
  });
  await prisma.lactacaoAnimal.deleteMany({ where: { propriedadeId: props } });
  await prisma.partoAnimal.deleteMany({ where: { propriedadeId: props } });
  const gs = await prisma.gestacaoAnimal.findMany({
    where: { propriedadeId: props },
  });
  await prisma.historicoPrevisaoParto.deleteMany({
    where: { gestacaoId: { in: gs.map((g) => g.id) } },
  });
  await prisma.gestacaoAnimal.deleteMany({ where: { propriedadeId: props } });
  await limparAptidaoFixture(prisma, animais);
  await prisma.vinculoTarefaProtocolo.deleteMany({ where: { tentativa: { propriedadeId: props } } }); await prisma.tentativaReprodutiva.deleteMany({
    where: { propriedadeId: props },
  });
  await prisma.situacaoInicialReprodutiva.deleteMany({
    where: { propriedadeId: props },
  });
  await prisma.restricaoReprodutiva.deleteMany({
    where: { propriedadeId: props },
  });
  await prisma.regraSanitariaReprodutiva.deleteMany({
    where: { propriedadeId: props },
  });
  const exps = await prisma.exposicaoTouro.findMany({
    where: { propriedadeId: props },
  });
  await prisma.participacaoExposicao.deleteMany({
    where: { exposicaoId: { in: exps.map((e) => e.id) } },
  });
  await prisma.exposicaoTouro.deleteMany({ where: { propriedadeId: props } });
  await prisma.vinculoTarefaProtocolo.deleteMany({ where: { aplicacao: { propriedadeId: props } } }); await prisma.aplicacaoProduto.deleteMany({ where: { propriedadeId: props } });
  await prisma.vinculoTarefaProtocolo.deleteMany({ where: { exame: { propriedadeId: props } } }); await prisma.exameAnimal.deleteMany({ where: { propriedadeId: props } });
  await prisma.ocorrenciaSanitaria.deleteMany({
    where: { propriedadeId: props },
  });
  await prisma.tarefaProtocolo.deleteMany({
    where: { execucao: { propriedadeId: props } },
  });
  await prisma.participacaoProtocolo.deleteMany({
    where: { propriedadeId: props },
  });
  await prisma.protocolo.deleteMany({
    where: { id: { in: protocolos } },
  });
  await prisma.tipoExame.deleteMany({ where: { id: { in: tiposExame } } });
  await prisma.doenca.deleteMany({ where: { id: { in: doencas } } });
  await limparMovimentosValorizadosFixture(produtos);
  await prisma.partidaProduto.deleteMany({ where: { produtoId: ps } });
  await prisma.produto.deleteMany({ where: { id: ps } });
  await prisma.materialGenetico.deleteMany({ where: { id: { in: materiais } } });
  await prisma.requisicaoPecuaria.deleteMany({
    where: { propriedadeId: props },
  });
  // Auditorias de movimentação não recebem animalId nem propriedadeId.
  const movimentos = await prisma.movimentacao.findMany({
    where: { propriedadeDestinoId: props }, select: { id: true },
  });
  await prisma.auditoriaPecuaria.deleteMany({
    where: {
      OR: [
        { propriedadeId: props },
        { animalId: ids },
        { entidade: "Movimentacao", entidadeId: { in: movimentos.map(m => m.id) } },
        { entidadeId: { in: [...protocolos, ...tiposExame] } },
      ],
    },
  });
  await prisma.movimentacaoAnimal.deleteMany({ where: { animalId: ids } });
  await prisma.baixaAnimal.deleteMany({ where: { animalId: ids } });
  await prisma.localizacaoAnimal.deleteMany({ where: { animalId: ids } });
  await prisma.periodoReprodutivoAnimal.deleteMany({ where: { animalId: ids } }); await prisma.finalidadeAnimal.deleteMany({ where: { animalId: ids } });
  await prisma.pesagem.deleteMany({ where: { animalId: ids } });
  await prisma.composicaoRacial.deleteMany({ where: { animalId: ids } });
  await prisma.animal.updateMany({
    where: { id: ids },
    data: { maeId: null, paiId: null },
  });
  await prisma.animal.deleteMany({ where: { id: ids } });
  await prisma.movimentacao.deleteMany({
    where: { propriedadeDestinoId: props },
  });
  await prisma.lote.deleteMany({ where: { propriedadeId: props } });
  await prisma.operacao.deleteMany({ where: { id: { in: operacoes } } });
  await prisma.periodoFinanceiro.deleteMany({ where: { propriedadeId: props } });
  await prisma.propriedade.deleteMany({ where: { id: props } });
});
suite("reprodução V4 integra fatos, estoque e visita sem duplicação", () => {
  beforeAll(async () => {
    exigirBancoIntegracaoPecuaria();
    propriedadeId = (
      await prisma.propriedade.create({
        data: { nome: `V4 reprodução ${run}` },
      })
    ).id;
    propriedade2 = (
      await prisma.propriedade.create({ data: { nome: `V4 outro ${run}` } })
    ).id;
  });
  const diagnosticoEntrada = (animalId: string, data = "2026-03-10") => ({
    ...base(animalId, data), resultado: "POSITIVO" as const, situacaoInicial: true as const,
    motivoVinculoDesconhecido: "Matriz comprada sem informação da tentativa",
  });
  const confirmarReversao = (gestacaoId: string, entrada: Parameters<typeof previaReversao>[1], fingerprint: string) => {
    const pedido = schemaReversao.parse({
      ...entrada, fingerprint, chave: crypto.randomUUID(),
      motivo: "Erro de lançamento", justificativa: "Conferido na ficha da veterinária",
    });
    return () => reverterGestacao(gestacaoId, pedido, null);
  };

  describe.each(["RESTAURAR", "VAZIA"] as const)("reversão para %s", destino => {
    it.each(["IA", "TE", "COBERTURA", "SEM_TENTATIVA"] as const)("preserva genética e estoque em %s e aceita reenvio", async tipo => {
      const animalId = await animal();
      const m = tipo === "IA" ? await material() : tipo === "TE" ? await material("EMBRIAO", await animal()) : null;
      const tentativa = tipo === "SEM_TENTATIVA" ? null : await criarTentativa(
        tipo === "COBERTURA"
          ? { ...base(animalId), tipo, origem: "DOCUMENTADA", touroId: await animal("M"), justificativaSemOrigem: "Cobertura observada no pasto" }
          : { ...base(animalId), tipo, origem: "ESTOQUE", materialId: m!.id, quantidade: 1 }, null);
      const dg = await criarAvaliacao(tentativa
        ? { ...base(animalId, "2026-10-01"), resultado: "POSITIVO", tentativaId: tentativa.id }
        : diagnosticoEntrada(animalId, "2026-10-01"), null);
      const gestacaoId = dg.gestacaoId!;
      const estoque = () => prisma.movimentoEstoque.findMany({ where: { propriedadeId }, orderBy: { id: "asc" } });
      const movimentos = await estoque();
      if (m) expect(movimentos).toContainEqual(expect.objectContaining({ produtoId: m.produtoId, tipo: "SAIDA", id: tentativa!.movimentoEstoqueId }));
      const entrada = { propriedadeId, destino, ...(destino === "VAZIA" ? { dataAvaliacao: "2026-10-02" } : {}) };
      const previa = await previaReversao(gestacaoId, entrada, null);
      const anterior = tentativa ? "AGUARDANDO_DIAGNOSTICO" : "DESCONHECIDA";
      const esperada = destino === "VAZIA" ? destino : anterior;
      expect(previa).toMatchObject({ impedimentos: [], situacaoAnterior: anterior, situacaoDepois: esperada, avaliacaoId: dg.id });
      const confirmar = confirmarReversao(gestacaoId, entrada, previa.fingerprint);
      expect(await confirmar()).toEqual(previa);
      expect(await confirmar()).toEqual(previa);
      expect(await prisma.auditoriaPecuaria.count({ where: { animalId, acao: "REVERSAO_GESTACAO" } })).toBe(1);
      expect(await prisma.gestacaoAnimal.findUniqueOrThrow({ where: { id: gestacaoId } })).toMatchObject({ status: "ANULADO" });
      expect(await prisma.avaliacaoReprodutiva.findUniqueOrThrow({ where: { id: dg.id } })).toMatchObject({
        status: "ANULADO", resultado: "POSITIVO", tentativaId: tentativa?.id ?? null,
      });
      const validas = await prisma.avaliacaoReprodutiva.findMany({ where: { animalId, status: "VALIDO" } });
      expect(validas).toMatchObject(destino === "VAZIA"
        ? [{ resultado: "NEGATIVO", tentativaId: tentativa?.id ?? null, data: new Date("2026-10-02") }] : []);
      expect((await obterEstadoReprodutivoTx(prisma, animalId, new Date("2026-10-02"))).situacao).toBe(esperada);
      if (tentativa) {
        expect(await prisma.tentativaReprodutiva.findUniqueOrThrow({ where: { id: tentativa.id } })).toMatchObject({
          status: "VALIDO", geneticaSnapshot: tentativa.geneticaSnapshot, movimentoEstoqueId: tentativa.movimentoEstoqueId,
        });
        if (destino === "RESTAURAR") {
          const novo = await criarAvaliacao({ ...base(animalId, "2026-10-03"), resultado: "POSITIVO", tentativaId: tentativa.id }, null);
          expect(novo.gestacaoId).not.toBe(gestacaoId);
          expect(await prisma.gestacaoAnimal.findUniqueOrThrow({ where: { id: novo.gestacaoId! } })).toMatchObject({ status: "VALIDO", tentativaId: tentativa.id });
        }
      }
      expect(await estoque()).toEqual(movimentos);
    }, 30000);
  });

  it("reversão para vazia recusa diagnóstico negativo anterior ao positivo", async () => {
    const animalId = await animal();
    const dg = await criarAvaliacao(diagnosticoEntrada(animalId), null);
    const entrada = { propriedadeId, destino: "VAZIA" as const, dataAvaliacao: "2026-03-09" };
    const previa = await previaReversao(dg.gestacaoId!, entrada, null);
    expect(previa.impedimentos.join(" ")).toMatch(/anteceder/);
    await expect(confirmarReversao(dg.gestacaoId!, entrada, previa.fingerprint)()).rejects.toThrow(/anteceder/);
    expect((await obterEstadoReprodutivoTx(prisma, animalId, new Date("2026-03-10"))).situacao).toBe("GESTANTE");
  }, 30000);

  it.each(["RECONFIRMACAO", "SEXAGEM", "PERDA", "PARTO"] as const)("reversão bloqueada após %s rejeita também prévia desatualizada", async fato => {
    const animalId = await animal();
    const dg = await criarAvaliacao({ ...diagnosticoEntrada(animalId), previsaoParto: "2026-10-02" }, null);
    const gestacaoId = dg.gestacaoId!;
    const entrada = { propriedadeId, destino: "RESTAURAR" as const };
    const antes = await previaReversao(gestacaoId, entrada, null);
    expect(antes.impedimentos).toEqual([]);
    const dados = { ...base(animalId, "2026-10-01"), gestacaoId };
    if (fato === "PERDA") await registrarPerda({ ...dados, motivo: "Perda confirmada pelo exame" }, null);
    else if (fato === "PARTO") await criarParto({ ...dados, tipo: "NATIMORTO", previsaoPartoConferida: "2026-10-02",
      semTentativa: true, iniciarLactacao: false, crias: [] }, null);
    else await criarAvaliacao({ ...dados, resultado: fato, ...(fato === "SEXAGEM" ? { sexoFetal: "F" as const } : {}) }, null);
    await expect(confirmarReversao(gestacaoId, entrada, antes.fingerprint)()).rejects.toThrow(/nova prévia/);
    const atual = await previaReversao(gestacaoId, entrada, null);
    const bloqueio = fato === "PARTO" ? /parto/ : fato === "PERDA" ? /encerramento/ : /outra avaliação/;
    expect(atual.impedimentos.join(" ")).toMatch(bloqueio);
    await expect(confirmarReversao(gestacaoId, entrada, atual.fingerprint)()).rejects.toThrow(bloqueio);
    expect(await prisma.avaliacaoReprodutiva.findUniqueOrThrow({ where: { id: dg.id } })).toMatchObject({ status: "VALIDO" });
  }, 30000);

  it("situação inicial admite vazia e diagnóstico positivo de entrada somente se desconhecida, inclusive ao retroagir", async () => {
    const vazia = await animal(), gestante = await animal();
    await criarSituacaoInicial({ ...base(vazia, "2026-03-10"), situacao: "VAZIA" }, null);
    await criarAvaliacao(diagnosticoEntrada(gestante), null);
    for (const animalId of [vazia, gestante]) {
      for (const data of ["2026-03-11", "2026-02-01"]) {
        await expect(criarSituacaoInicial({ ...base(animalId, data), situacao: "VAZIA" }, null)).rejects.toThrow(/desconhecida/);
        await expect(criarAvaliacao(diagnosticoEntrada(animalId, data), null)).rejects.toThrow(/desconhecida/);
      }
      expect((await obterEstadoReprodutivoTx(prisma, animalId, new Date("2026-03-11"))).situacao).toBe(animalId === vazia ? "VAZIA" : "GESTANTE");
    }
  }, 30000);

  it("usa a declaração mais recente ao resolver a situação desconhecida no mesmo dia", async () => {
    const animalId = await animal();
    for (const situacao of ["DESCONHECIDA", "VAZIA"] as const)
      await criarSituacaoInicial({ ...base(animalId, "2026-03-10"), situacao }, null);
    expect((await painelReproducao(propriedadeId, animalId)).animais[0].situacao).toBe("VAZIA");
    await expect(criarAvaliacao(diagnosticoEntrada(animalId), null)).rejects.toThrow(/desconhecida/);
  }, 30000);

  it("restaura o diagnóstico negativo anterior sem duplicá-lo", async () => {
    const animalId = await animal();
    const anterior = await criarAvaliacao({ ...base(animalId, "2026-03-01"), resultado: "NEGATIVO" }, null);
    const dg = await criarAvaliacao({ ...base(animalId, "2026-03-10"), resultado: "POSITIVO",
      motivoVinculoDesconhecido: "Diagnóstico sem tentativa comprovada" }, null);
    const entrada = { propriedadeId, destino: "RESTAURAR" as const };
    const previa = await previaReversao(dg.gestacaoId!, entrada, null);
    expect(previa.situacaoDepois).toBe("VAZIA");
    await confirmarReversao(dg.gestacaoId!, entrada, previa.fingerprint)();
    expect(await prisma.avaliacaoReprodutiva.findMany({ where: { animalId, status: "VALIDO" } })).toMatchObject([{ id: anterior.id }]);
  }, 30000);

  it("duas correções simultâneas geram um único negativo e uma reversão na ficha", async () => {
    const animalId = await animal();
    const dg = await criarAvaliacao(diagnosticoEntrada(animalId), null);
    const entrada = { propriedadeId, destino: "VAZIA" as const, dataAvaliacao: "2026-03-11" };
    const previa = await previaReversao(dg.gestacaoId!, entrada, null);
    const confirmar = () => confirmarReversao(dg.gestacaoId!, entrada, previa.fingerprint)();
    const resultados = await Promise.allSettled([confirmar(), confirmar()]);
    expect(resultados.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const validas = await prisma.avaliacaoReprodutiva.findMany({ where: { animalId, status: "VALIDO" } });
    expect(validas).toMatchObject([{ resultado: "NEGATIVO" }]);
    const painel = await painelReproducao(propriedadeId, animalId);
    expect(painel.reversoes).toMatchObject([{ gestacaoId: dg.gestacaoId, avaliacaoId: dg.id, novaAvaliacaoId: validas[0].id, situacaoDepois: "VAZIA" }]);
    expect(painel.reversoes[0]).not.toHaveProperty("fingerprint");
  }, 30000);

  it("desfaz a correção inteira se falhar a auditoria final", async () => {
    const animalId = await animal();
    const dg = await criarAvaliacao(diagnosticoEntrada(animalId), null);
    const entrada = { propriedadeId, destino: "VAZIA" as const, dataAvaliacao: "2026-03-11" };
    const previa = await previaReversao(dg.gestacaoId!, entrada, null);
    const auditar = regras.auditar;
    const falha = vi.spyOn(regras, "auditar").mockImplementation(async (tx, dados) => {
      if (dados.acao === "REVERSAO_GESTACAO") throw new Error("Falha simulada na auditoria");
      return auditar(tx, dados);
    });
    try {
      await expect(confirmarReversao(dg.gestacaoId!, entrada, previa.fingerprint)()).rejects.toThrow(/Falha simulada/);
    } finally {
      falha.mockRestore();
    }
    expect(await prisma.avaliacaoReprodutiva.findMany({ where: { animalId } })).toMatchObject([{ id: dg.id, status: "VALIDO" }]);
    expect(await prisma.gestacaoAnimal.findUniqueOrThrow({ where: { id: dg.gestacaoId! } })).toMatchObject({ status: "VALIDO" });
    expect(await prisma.auditoriaPecuaria.count({ where: { animalId, acao: "ANULACAO" } })).toBe(0);
  }, 30000);

  it("reverte a secagem se o parto falhar e reenvia uma única virada concorrente da gestação", async () => {
    const matriz = await animal();
    const anterior = await criarParto({ ...base(matriz, "2026-01-05"), tipo: "NATIMORTO", semTentativa: true, iniciarLactacao: false, crias: [] }, null);
    const lactacao = await prisma.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: anterior.id } });
    const dg = await criarAvaliacao({ ...base(matriz, "2026-03-10"), resultado: "POSITIVO", previsaoParto: "2026-10-02",
      motivoVinculoDesconhecido: "Gestação confirmada pela veterinária sem tentativa conhecida" }, null);
    const primeiro = { ...base(matriz, "2026-10-01"), gestacaoId: dg.gestacaoId, tipo: "NATIMORTO" as const,
      previsaoPartoConferida: "2026-10-02", semTentativa: true as const, iniciarLactacao: false, crias: [],
      lactacaoAnterior: { id: lactacao.id, versaoEsperada: lactacao.versao, decisao: "SECAGEM_REAL" as const,
        data: "2026-08-01", motivo: "Secagem feita e conferida" } };
    const auditar = regras.auditar;
    const falha = vi.spyOn(regras, "auditar").mockImplementation(async (tx, dados) => {
      if (dados.entidade === "PartoAnimal" && dados.acao === "REGISTRO") throw new Error("Falha simulada na auditoria do parto");
      return auditar(tx, dados);
    });
    try {
      await expect(criarParto(primeiro, null)).rejects.toThrow(/Falha simulada/);
    } finally {
      falha.mockRestore();
    }
    expect(await prisma.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({ encerradaEm: null, versao: lactacao.versao });
    expect(await prisma.partoAnimal.count({ where: { animalId: matriz, status: "VALIDO" } })).toBe(1);
    expect(await prisma.auditoriaPecuaria.count({ where: { entidadeId: lactacao.id, acao: "ENCERRAMENTO" } })).toBe(0);
    const segundo = { ...primeiro, chave: crypto.randomUUID() };
    const entradas = [primeiro, segundo];
    const resultados = await Promise.allSettled(entradas.map(entrada => criarParto(entrada, null)));
    expect(resultados.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const vencedora = resultados.findIndex(r => r.status === "fulfilled");
    const repetido = await criarParto(entradas[vencedora], null);
    expect(repetido.gestacaoId).toBe(dg.gestacaoId);
    expect(repetido.lactacaoAberta).toMatchObject({ inicio: "2026-10-01" });
    expect(await prisma.partoAnimal.count({ where: { animalId: matriz, status: "VALIDO" } })).toBe(2);
    expect(await prisma.lactacaoAnimal.count({ where: { animalId: matriz } })).toBe(2);
    expect(await prisma.auditoriaPecuaria.count({ where: { entidadeId: lactacao.id, acao: "ENCERRAMENTO" } })).toBe(1);
    await expect(criarParto({ ...entradas[vencedora], lactacaoAnterior: { ...primeiro.lactacaoAnterior, motivo: "Alteração no reenvio" } }, null)).rejects.toThrow(/outros dados/);
  }, 30000);
  it("IA concorrente mesma chave consome uma vez; chaves diferentes disputam saldo", async () => {
    const a = await animal(),
      m = await material("SEMEN", undefined, true);
    await prisma.produto.update({ where: { id: m.produtoId }, data: { materialGeneticoId: m.id } });
    const input = {
      ...base(a),
      tipo: "IA" as const,
      produtoId: m.produtoId,
      partidaId: m.partidaFixtureId!,
      origem: "ESTOQUE" as const,
      quantidade: 2,
    };
    await expect(criarTentativa(input, null)).rejects.toMatchObject({ campo: "motivoQuantidadeExcepcional" });
    expect(await prisma.tentativaReprodutiva.count({ where: { animalId: a } })).toBe(0);
    const justificado = { ...input, motivoQuantidadeExcepcional: "Duas doses aplicadas no atendimento" };
    const feitos = await Promise.all([
      criarTentativa(justificado, null),
      criarTentativa(justificado, null),
    ]);
    expect(feitos[0].id).toBe(feitos[1].id);
    expect(feitos[0].quantidade?.toString()).toBe("2");
    expect(
      await prisma.movimentoEstoque.count({
        where: { produtoId: m.produtoId, tipo: "SAIDA" },
      }),
    ).toBe(1);
    const movimento = await prisma.movimentoEstoque.findFirstOrThrow({ where: { produtoId: m.produtoId, tipo: "SAIDA" } });
    expect(movimento.quantidade.toString()).toBe("2");
    expect(feitos[0].movimentoEstoqueId).toBe(movimento.id);
    expect(feitos[0].partidaId).toBe(m.partidaFixtureId);
    expect(feitos[0].geneticaSnapshot).toMatchObject({ material: { produtoId: m.produtoId, partida: { id: m.partidaFixtureId } } });
    const alocacao = await prisma.alocacaoPartidaEstoque.findFirstOrThrow({ where: { movimentoEstoqueId: movimento.id } });
    expect(alocacao.partidaId).toBe(m.partidaFixtureId);
    expect(alocacao.quantidade.toString()).toBe("2");
    const insuficiente = await animal();
    await expect(criarTentativa({ ...justificado, ...base(insuficiente) }, null)).rejects.toThrow(/saldo/i);
    expect(await prisma.tentativaReprodutiva.count({ where: { animalId: insuficiente } })).toBe(0);
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: m.produtoId, tipo: "SAIDA" } })).toBe(1);
    const a2 = await animal(),
      a3 = await animal();
    const resultados = await Promise.allSettled([
      criarTentativa({ ...input, ...base(a2), quantidade: 1 }, null),
      criarTentativa({ ...input, ...base(a3), quantidade: 1 }, null),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(
      criarTentativa({ ...justificado, quantidade: 1 }, null),
    ).rejects.toMatchObject({ code: "CONFLITO" });
  }, 30000);
  it("escolhe entre produtos da mesma genética sem transferir a baixa ao produto legado", async () => {
    const a = await animal(), m = await material();
    const produto = await prisma.produto.create({ data: {
      nome: `Produto alternativo ${run}`, usoGenetico: true, unidade: "DOSE", materialGeneticoId: m.id,
    } });
    produtos.push(produto.id);
    await criarEntradaValorizadaFixture({ data: {
      produtoId: produto.id, propriedadeId, tipo: "ENTRADA", origem: "INVENTARIO_INICIAL",
      data: new Date("2026-01-01"), quantidade: 1, custoUnitario: 23, valorTotal: 23,
    } });
    const tentativa = await criarTentativa({ ...base(a), tipo: "IA", origem: "ESTOQUE", produtoId: produto.id }, null);
    expect(tentativa.geneticaSnapshot).toMatchObject({ material: { id: m.id, produtoId: produto.id, nomeProduto: produto.nome } });
    expect(tentativa.valorProdutoAtribuido?.toString()).toBe("23");
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: m.produtoId, tipo: "SAIDA" } })).toBe(0);
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: produto.id, tipo: "SAIDA" } })).toBe(1);
  });
  it("P+, OK e sexagem produzem avaliações da mesma gestação e perda não apaga consumo", async () => {
    const a = await animal(),
      m = await material();
    const t = await criarTentativa(
      {
        ...base(a),
        tipo: "IA",
        materialId: m.id,
        origem: "ESTOQUE",
        quantidade: 1,
      },
      null,
    );
    const p = await criarAvaliacao(
      { ...base(a, "2026-09-20"), resultado: "POSITIVO", tentativaId: t.id },
      null,
    );
    expect(p.gestacaoId).toBeTruthy();
    await criarAvaliacao(
      {
        ...base(a, "2026-09-21"),
        resultado: "RECONFIRMACAO",
        gestacaoId: p.gestacaoId,
      },
      null,
    );
    await criarAvaliacao(
      {
        ...base(a, "2026-09-22"),
        resultado: "SEXAGEM",
        gestacaoId: p.gestacaoId,
        sexoFetal: "F",
      },
      null,
    );
    expect(await prisma.gestacaoAnimal.count({ where: { animalId: a } })).toBe(
      1,
    );
    await expect(
      criarTentativa(
        {
          ...base(a, "2026-09-25"),
          tipo: "IA",
          materialId: m.id,
          origem: "ESTOQUE",
          quantidade: 1,
        },
        null,
      ),
    ).rejects.toThrow(/gestação/);
    await registrarPerda(
      {
        ...base(a, "2026-09-24"),
        gestacaoId: p.gestacaoId!,
        motivo: "Perda constatada pelo exame",
      },
      null,
    );
    expect(
      (
        await prisma.tentativaReprodutiva.findUniqueOrThrow({
          where: { id: t.id },
        })
      ).status,
    ).toBe("VALIDO");
    expect((await painelReproducao(propriedadeId, a)).animais[0].situacao).toBe(
      "VAZIA",
    );
  });
  it("P+ retroativo não abre intervalo sobre gestação fechada e não produz avaliação parcial", async () => {
    const a = await animal();
    const p = await criarAvaliacao({ ...base(a, "2026-06-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Histórico comprovado sem tentativa" }, null);
    await registrarPerda({ ...base(a, "2026-07-01"), gestacaoId: p.gestacaoId!, motivo: "Perda clínica" }, null);
    const antes = await prisma.avaliacaoReprodutiva.count({ where: { animalId: a } });
    await expect(criarAvaliacao({ ...base(a, "2026-05-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Registro retroativo" }, null)).rejects.toThrow(/sobrepõe/);
    expect(await prisma.avaliacaoReprodutiva.count({ where: { animalId: a } })).toBe(antes);
    expect(await prisma.gestacaoAnimal.count({ where: { animalId: a } })).toBe(1);
  });
  it("cobertura histórica anterior à gestação documentada conserva a origem de ambos os fatos", async () => {
    const a = await animal(), touro = await animal("M");
    const dg = await criarAvaliacao({ ...base(a, "2026-10-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Gestação com origem não identificada" }, null);
    const cobertura = await criarTentativa({ ...base(a, "2026-09-03"), tipo: "COBERTURA", origem: "DOCUMENTADA",
      touroId: touro, justificativaSemOrigem: "Cobertura observada no pasto" }, null);
    expect(cobertura.geneticaSnapshot).toMatchObject({ pai: { id: touro }, mae: { id: a }, material: null, justificativaSemOrigem: "Cobertura observada no pasto" });
    expect(await prisma.gestacaoAnimal.findUnique({ where: { id: dg.gestacaoId! } })).toMatchObject({ tentativaId: null });
    await expect(criarTentativa({ ...base(a, "2026-10-02"), tipo: "COBERTURA", origem: "DOCUMENTADA",
      touroId: touro, justificativaSemOrigem: "Cobertura observada no pasto" }, null)).rejects.toThrow(/gestação/);
  }, 30000);
  it("perda permite diagnóstico negativo no mesmo dia, mantendo bloqueio para data anterior e nova intervenção no dia", async () => {
    const a = await animal(), m = await material();
    const p = await criarAvaliacao({ ...base(a, "2026-08-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Tentativa desconhecida" }, null);
    await registrarPerda({ ...base(a, "2026-09-01"), gestacaoId: p.gestacaoId!, motivo: "Perda observada antes do diagnóstico" }, null);
    await criarAvaliacao({ ...base(a, "2026-09-01"), resultado: "NEGATIVO" }, null);
    await expect(criarAvaliacao({ ...base(a, "2026-08-31"), resultado: "NEGATIVO" }, null)).rejects.toThrow(/gestação/);
    await expect(criarTentativa({ ...base(a), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1 }, null)).rejects.toThrow(/gestação/);
    expect((await obterEstadoReprodutivoTx(prisma, a, new Date("2026-09-01"))).situacao).toBe("VAZIA");
  });
  it("anular parto antigo não reabre gestação sobre ciclo posterior documentado sem tentativas", async () => {
    const a = await animal();
    const p = await criarAvaliacao({ ...base(a, "2026-02-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Sem vínculo de tentativa" }, null);
    const parto = await criarParto({ ...base(a, "2026-04-01"), gestacaoId: p.gestacaoId!, tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [] }, null);
    const posterior = await criarAvaliacao({ ...base(a, "2026-06-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Novo ciclo sem vínculo de tentativa" }, null);
    await criarParto({ ...base(a, "2026-09-01"), gestacaoId: posterior.gestacaoId!, tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [] }, null);
    const previa = await previaAnulacao("partos", parto.id, propriedadeId);
    expect(previa.impedimentos.join(" ")).toMatch(/gestação ou parto/);
    await expect(anularFato("partos", parto.id, { propriedadeId, motivo: "Correção retroativa", chave: crypto.randomUUID(), fingerprint: previa.fingerprint }, null)).rejects.toThrow(/cronologia/);
    expect((await prisma.gestacaoAnimal.findUniqueOrThrow({ where: { id: p.gestacaoId! } })).encerradaEm).toEqual(new Date("2026-04-01"));
    expect((await prisma.partoAnimal.findUniqueOrThrow({ where: { id: parto.id } })).status).toBe("VALIDO");
  });
  it("lactação histórica não se sobrepõe a lactação posterior encerrada", async () => {
    const a = await animal();
    const parto = await criarParto({ ...base(a, "2026-09-01"), semTentativa: true, tipo: "NATIMORTO", iniciarLactacao: true, crias: [] }, null);
    const lactacao = await prisma.lactacaoAnimal.findFirstOrThrow({ where: { partoId: parto.id } });
    await encerrarLactacao(lactacao.id, propriedadeId, "2026-10-01", "Secagem observada", null);
    await expect(criarParto({ ...base(a, "2026-08-01"), semTentativa: true, tipo: "NATIMORTO", iniciarLactacao: true, crias: [] }, null)).rejects.toThrow(/sobrepõe/);
    expect(await prisma.partoAnimal.count({ where: { animalId: a } })).toBe(1);
    expect(await prisma.lactacaoAnimal.count({ where: { animalId: a } })).toBe(1);
  });
  it("projeção clínica e paridade acompanham transferência sem expor fatos ou custos do sítio anterior", async () => {
    const a = await animal();
    const p = await criarAvaliacao({ ...base(a, "2026-02-01"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Histórico clínico" }, null);
    await criarParto({ ...base(a, "2026-08-01"), gestacaoId: p.gestacaoId!, tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [] }, null);
    await criarRestricao({ ...base(a, "2026-08-10"), tipo: "DESCARTE", motivo: "Restrição que acompanha matriz", acoes: ["IA", "IATF"] }, null);
    const atual = await criarAvaliacao({ ...base(a, "2026-08-20"), resultado: "POSITIVO", motivoVinculoDesconhecido: "Gestação constatada" }, null);
    await movimentar(movimentarSchema.parse({ animalIds: [a], propriedadeId: propriedade2, data: "2026-09-01", motivo: "Transferência autorizada" }), null);
    const painel = await painelReproducao(propriedade2, a);
    expect(painel.animais[0]).toMatchObject({ situacao: "GESTANTE", partos: 1, restricoes: [{ motivo: "Restrição que acompanha matriz" }] });
    expect(painel.gestacoes).toEqual([]);
    expect(painel.avaliacoes).toEqual([]);
    expect(painel.partos).toEqual([]);
    expect(painel.restricoes).toEqual([]);
    expect(painel.animais[0].gestacao).not.toHaveProperty("propriedadeId");
    expect(painel.animais[0].gestacao).not.toHaveProperty("valorServicoAtribuido");
    expect((await painelReproducao(propriedadeId, a)).animais).toEqual([]);
    expect((await obterEstadoReprodutivoTx(prisma, a, new Date("2026-07-01"))).situacao).toBe("GESTANTE");
    expect((await obterEstadoReprodutivoTx(prisma, a, new Date("2026-08-01"))).partos).toBe(1);
    await expect(criarAvaliacao({ ...base(a, "2026-09-15"), resultado: "RECONFIRMACAO", gestacaoId: atual.gestacaoId! }, null)).rejects.toThrow(/não estava neste sítio/);
    const ok = await criarAvaliacao({ ...base(a, "2026-09-15"), propriedadeId: propriedade2, resultado: "RECONFIRMACAO", gestacaoId: atual.gestacaoId! }, null);
    expect(ok.propriedadeId).toBe(propriedade2);
    const partoDestino = await criarParto({ ...base(a, "2026-09-20"), propriedadeId: propriedade2, gestacaoId: atual.gestacaoId!, tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [] }, null);
    expect(partoDestino.propriedadeId).toBe(propriedade2);
    const aposParto = await painelReproducao(propriedade2, a);
    expect(aposParto.animais[0]).toMatchObject({ situacao: "VAZIA", partos: 2 });
    expect(aposParto.partos.map((p) => p.id)).toEqual([partoDestino.id]);
  });
  it("atribuição mantida após anulação disputa o mesmo limite do Serviço na criação da próxima tentativa", async () => {
    const a = await animal(), b = await animal(), m = await material();
    const servico = await prisma.operacao.create({ data: { propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: new Date("2026-09-01"), valorTotal: "100" } });
    operacoes.push(servico.id);
    const t = await criarTentativa({ ...base(a), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 60 }, null);
    const previa = await previaAnulacao("tentativas", t.id, propriedadeId);
    await anularFato("tentativas", t.id, { propriedadeId, chave: crypto.randomUUID(), motivo: "Material usado com identificação corrigida", fingerprint: previa.fingerprint, destinoConsumo: "MANTER_CONSUMO" }, null);
    await expect(estornarOperacao(servico.id, "Revisão de cobrança", { propriedadeId })).rejects.toThrow(/tentativa/);
    await expect(criarTentativa({ ...base(b), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 60 }, null)).rejects.toThrow(/valor confirmado/);
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: m.produtoId, tipo: "SAIDA" } })).toBe(1);
    const nova = await criarTentativa({ ...base(b), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 40 }, null);
    expect(nova.valorServicoAtribuido?.toString()).toBe("40");
  });
  it("responsável da tentativa: pessoa da fazenda grava vínculo e nome; de fora só o nome; inativa é recusada (#404)", async () => {
    const pessoa = await prisma.usuario.create({ data: { nome: `Responsável ${run}`, email: `responsavel-${run}@example.invalid`, papel: "operador", areas: ["pecuaria"], status: "ATIVO" } });
    const inativa = await prisma.usuario.create({ data: { nome: `Inativa ${run}`, email: `inativa-${run}@example.invalid`, papel: "operador", areas: ["pecuaria"], status: "INATIVO" } });
    try {
      const a = await animal(), b = await animal(), c = await animal(), m = await material();
      const comVinculo = await criarTentativa({ ...base(a), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1, responsavelUsuarioId: pessoa.id, responsavel: "ignorado" }, null);
      expect(comVinculo).toMatchObject({ responsavelUsuarioId: pessoa.id, responsavel: pessoa.nome });
      const deFora = await criarTentativa({ ...base(b), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1, responsavel: " Dr. Paulo " }, null);
      expect(deFora).toMatchObject({ responsavelUsuarioId: null, responsavel: "Dr. Paulo" });
      await expect(criarTentativa({ ...base(c), tipo: "IA", origem: "ESTOQUE", materialId: m.id, quantidade: 1, responsavelUsuarioId: inativa.id }, null)).rejects.toThrow(/pessoa ativa da fazenda/);
      await prisma.tentativaReprodutiva.updateMany({ where: { responsavelUsuarioId: pessoa.id }, data: { responsavelUsuarioId: null } });
    } finally {
      await prisma.usuario.deleteMany({ where: { id: { in: [pessoa.id, inativa.id] } } });
    }
  });
  it("origem Serviço conserva filiação parcial, atribuição e consumo mantido sem movimento físico fictício", async () => {
    const a = await animal(), b = await animal(), m = await material("EMBRIAO");
    const servico = await prisma.operacao.create({ data: { propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: new Date("2026-09-01"), valorTotal: "100" } });
    operacoes.push(servico.id);
    const t = await criarTentativa({ ...base(a), tipo: "TE", origem: "SERVICO", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 60 }, null);
    expect(t.movimentoEstoqueId).toBeNull();
    expect(t.geneticaSnapshot).toMatchObject({ pai: { id: m.touroId }, mae: null, receptoraId: a, material: { id: m.id, produtoId: null } });
    const previa = await previaAnulacao("tentativas", t.id, propriedadeId);
    const input = { propriedadeId, chave: crypto.randomUUID(), motivo: "Dose aplicada pelo prestador com animal informado incorretamente", fingerprint: previa.fingerprint, destinoConsumo: "MANTER_CONSUMO" as const };
    await anularFato("tentativas", t.id, input, null);
    await anularFato("tentativas", t.id, input, null);
    expect(await prisma.tentativaReprodutiva.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ status: "ANULADO", consumoMantido: true, movimentoEstoqueId: null, operacaoServicoId: servico.id });
    expect((await totalAtribuidoServicoTx(prisma, servico.id, propriedadeId)).toString()).toBe("60");
    await expect(estornarOperacao(servico.id, "Revisar cobrança", { propriedadeId })).rejects.toThrow(/consumo mantido/);
    await expect(criarTentativa({ ...base(b), tipo: "TE", origem: "SERVICO", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 60 }, null)).rejects.toThrow(/valor confirmado/);
    await criarTentativa({ ...base(b), tipo: "TE", origem: "SERVICO", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 40 }, null);
    expect((await totalAtribuidoServicoTx(prisma, servico.id, propriedadeId)).toString()).toBe("100");
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: m.produtoId } })).toBe(1);
    expect(await prisma.requisicaoPecuaria.count({ where: { chave: input.chave } })).toBe(1);
  });
  it.each([
    { mes: 1, destinoConsumo: "MANTER_CONSUMO" as const },
    { mes: 1, destinoConsumo: "DEVOLVER_ESTOQUE" as const },
    { mes: 2, destinoConsumo: "MANTER_CONSUMO" as const },
    { mes: 2, destinoConsumo: "DEVOLVER_ESTOQUE" as const },
  ])("anulação por Serviço rejeita período $mes fechado e destino $destinoConsumo sem efeitos em retry", async ({ mes, destinoConsumo }) => {
    const a = await animal(), m = await material();
    const servico = await prisma.operacao.create({ data: { propriedadeId, tipo: "SERVICO", status: "CONFIRMADA", data: new Date("2026-01-01"), valorTotal: "100" } });
    operacoes.push(servico.id);
    const t = await criarTentativa({ ...base(a, "2026-02-01"), tipo: "IA", origem: "SERVICO", materialId: m.id, quantidade: 1, operacaoServicoId: servico.id, valorServicoAtribuido: 60 }, null);
    const previa = await previaAnulacao("tentativas", t.id, propriedadeId);
    const input = { propriedadeId, chave: crypto.randomUUID(), motivo: "Correção de identificação do prestador", fingerprint: previa.fingerprint, destinoConsumo };
    const periodo = await prisma.periodoFinanceiro.create({ data: { propriedadeId, ano: 2026, mes, status: "FECHADO", fechadoEm: new Date() } });
    try {
      await expect(anularFato("tentativas", t.id, input, null)).rejects.toMatchObject({ code: "PERIODO_FECHADO" });
      await expect(anularFato("tentativas", t.id, input, null)).rejects.toMatchObject({ code: "PERIODO_FECHADO" });
      expect(await prisma.tentativaReprodutiva.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ status: "VALIDO", consumoMantido: false, anuladoEm: null, movimentoEstoqueId: null });
      expect((await totalAtribuidoServicoTx(prisma, servico.id, propriedadeId)).toString()).toBe("60");
      expect(await prisma.requisicaoPecuaria.count({ where: { chave: input.chave } })).toBe(0);
      expect(await prisma.auditoriaPecuaria.count({ where: { entidadeId: t.id, acao: "ANULACAO" } })).toBe(0);
      expect(await prisma.movimentoEstoque.count({ where: { produtoId: m.produtoId } })).toBe(1);
      await prisma.periodoFinanceiro.update({ where: { id: periodo.id }, data: { status: "ABERTO" } });
      await anularFato("tentativas", t.id, input, null);
      await anularFato("tentativas", t.id, input, null);
      expect(await prisma.requisicaoPecuaria.count({ where: { chave: input.chave } })).toBe(1);
      expect((await totalAtribuidoServicoTx(prisma, servico.id, propriedadeId)).toString()).toBe(destinoConsumo === "MANTER_CONSUMO" ? "60" : "0");
      expect(await prisma.movimentoEstoque.count({ where: { produtoId: m.produtoId } })).toBe(1);
    } finally {
      await prisma.periodoFinanceiro.delete({ where: { id: periodo.id } });
    }
  });
  it("ocorrência acompanha transferência e indicação IATF aplica regra do sítio na data com ciência auditada", async () => {
    const a = await animal();
    const doenca = await prisma.doenca.create({ data: { nome: `Alerta transferida ${run}` } });
    doencas.push(doenca.id);
    await prisma.ocorrenciaSanitaria.create({ data: { animalId: a, propriedadeId, doencaId: doenca.id, inicio: new Date("2026-07-01") } });
    await movimentar(movimentarSchema.parse({ animalIds: [a], propriedadeId: propriedade2, data: "2026-08-01", motivo: "Transferência autorizada" }), null);
    await configurarRegraSanitaria({ propriedadeId: propriedade2, doencaId: doenca.id, acao: "IATF", efeito: "ALERTAR", motivo: "Avaliar condição antes da indicação", ativo: true }, null);
    const input = { ...base(a), propriedadeId: propriedade2, resultado: "NEGATIVO" as const, conduta: "IATF" as const };
    await expect(criarAvaliacao(input, null)).rejects.toThrow(/ciência/);
    expect(await prisma.avaliacaoReprodutiva.count({ where: { animalId: a } })).toBe(0);
    const avaliacao = await criarAvaliacao({ ...input, cienciaSanitaria: true }, null);
    const auditoria = await prisma.auditoriaPecuaria.findFirstOrThrow({ where: { entidadeId: avaliacao.id, acao: "REGISTRO" } });
    expect(auditoria.depois).toMatchObject({ cienciaSanitaria: true });
    await configurarRegraSanitaria({ propriedadeId: propriedade2, doencaId: doenca.id, acao: "IATF", efeito: "BLOQUEAR", motivo: "Intervenção suspensa por condição vigente", ativo: true }, null);
    await expect(criarAvaliacao({ ...input, chave: crypto.randomUUID(), cienciaSanitaria: true }, null)).rejects.toThrow(/sanitária/);
  });
  it("TE cria provisória atomicamente, mãe genética distinta da receptora; corrige identificação", async () => {
    const doadora = await animal(), receptora = await animal(), touro = await animal("M");
    const outroTouro = await animal("M");
    const m = await prisma.materialGenetico.create({ data: {
      nome: `Embrião documentado ${run}`, tipo: "EMBRIAO", doadoraId: doadora, touroId: touro,
    } });
    materiais.push(m.id);
    const t = await criarTentativa(
      {
        ...base(receptora),
        tipo: "TE",
        materialId: m.id,
        origem: "DOCUMENTADA",
        justificativaSemOrigem: "Embrião identificado na ficha da central",
      },
      null,
    );
    expect(t).toMatchObject({ quantidade: null, movimentoEstoqueId: null, valorProdutoAtribuido: null });
    expect(t.geneticaSnapshot).toMatchObject({
      mae: { id: doadora }, pai: { id: touro }, receptoraId: receptora,
      material: { id: m.id, nome: m.nome, produtoId: null },
      justificativaSemOrigem: "Embrião identificado na ficha da central",
    });
    await prisma.materialGenetico.update({ where: { id: m.id }, data: { nome: "Nome revisado", touroId: outroTouro } });
    const av = await criarAvaliacao(
      {
        ...base(receptora, "2026-09-20"),
        resultado: "POSITIVO",
        tentativaId: t.id,
      },
      null,
    );
    expect(av.tentativaId).toBe(t.id);
    expect(await prisma.gestacaoAnimal.findUnique({ where: { id: av.gestacaoId! } })).toMatchObject({ tentativaId: t.id });
    expect((await painelReproducao(propriedadeId, receptora)).tentativas[0].geneticaSnapshot).toEqual(t.geneticaSnapshot);
    const contexto = await consultarVinculoParto(receptora, propriedadeId, "2026-10-01");
    expect(contexto.tentativas).toMatchObject([{
      id: t.id, origemMaterial: "DOCUMENTADA", movimentoEstoqueId: null,
      geneticaSnapshot: { material: { nome: m.nome, produtoId: null }, mae: { id: doadora }, pai: { id: touro } },
    }]);
    const input = {
      ...base(receptora, "2026-10-01"),
      tipo: "NORMAL" as const,
      gestacaoId: av.gestacaoId,
      tentativaConfirmadaId: t.id,
      iniciarLactacao: true,
      crias: [
        { viva: true, sexo: "F" as const, aptidao: "LEITE" as const },
        { viva: false, sexo: "M" as const, aptidao: "LEITE" as const },
      ],
    };
    const p = await criarParto(input, null),
      a = await prisma.animal.findUniqueOrThrow({
        where: { id: p.crias[0].animalId! },
      });
    animais.push(a.id);
    expect(p.tentativaConfirmadaId).toBe(t.id);
    expect(a.maeId).toBe(doadora);
    expect(a.paiId).toBe(touro);
    expect(p.crias[0].filiacaoSnapshot).toMatchObject({ tentativaId: t.id, receptoraId: receptora, maeId: doadora, paiId: touro });
    expect(a.maeId).not.toBe(receptora);
    expect(a.identificacaoProvisoria).toBe(true);
    expect(a.brinco.length).toBeLessThan(40);
    expect(p.crias[1].animalId).toBeNull();
    expect((await criarParto(input, null)).id).toBe(p.id);
    const completo = await completarIdentificacao(
      a.id,
      propriedadeId,
      `CRIA-${run}`,
      null,
      null,
    );
    expect(completo.identificacaoProvisoria).toBe(false);
    expect(completo.codigoProvisorio).toBe(a.codigoProvisorio);
    await expect(
      editar(a.id, editarAnimalSchema.parse({ sexo: "M" }), null),
    ).rejects.toMatchObject({ code: "CONFLITO" });
  });
  it("aborto e natimorto contam parto, somente o natimorto abre por padrão e nenhum cria animal ativo", async () => {
    const a = await animal();
    const p = await criarParto(
      { ...base(a), semTentativa: true, tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [] },
      null,
    );
    expect(p.crias).toHaveLength(0);
    expect(await prisma.lactacaoAnimal.count({ where: { animalId: a } })).toBe(0);
    const p2 = await criarParto(
      {
        ...base(a, "2026-09-10"),
        semTentativa: true,
        tipo: "NATIMORTO",
        iniciarLactacao: false,
        crias: [{ viva: false, sexo: "F", aptidao: "LEITE" }],
      },
      null,
    );
    expect(p2.crias[0].animalId).toBeNull();
    expect(await prisma.lactacaoAnimal.findMany({ where: { animalId: a } })).toMatchObject([
      { partoId: p2.id, inicio: new Date("2026-09-10"), encerradaEm: null, origem: "PARTO_AUTOMATICO" },
    ]);
    expect((await painelReproducao(propriedadeId, a)).animais[0].partos).toBe(
      2,
    );
    await expect(
      criarParto(
        {
          ...base(a, "2026-09-15"),
          semTentativa: true,
          tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação",
          iniciarLactacao: false,
          crias: [{ viva: true, sexo: "F", aptidao: "LEITE" }],
        },
        null,
      ),
    ).rejects.toThrow(/cria viva/);
  });
  it("restrição descarte preserva cuidados e lactação; doença só bloqueia após regra explícita", async () => {
    const a = await animal(),
      m = await material(),
      doenca = await prisma.doenca.create({
        data: { nome: `Doença V4 ${run}` },
      });
    doencas.push(doenca.id);
    await prisma.ocorrenciaSanitaria.create({
      data: {
        animalId: a,
        propriedadeId,
        doencaId: doenca.id,
        inicio: new Date("2026-08-01"),
        observacao: "Condição observada",
      },
    });
    const t = await criarTentativa(
      {
        ...base(a),
        tipo: "IA",
        materialId: m.id,
        origem: "ESTOQUE",
        quantidade: 1,
      },
      null,
    );
    expect(t.id).toBeTruthy();
    await configurarRegraSanitaria(
      {
        propriedadeId,
        doencaId: doenca.id,
        acao: "IA",
        efeito: "BLOQUEAR",
        motivo: "Regra definida pela propriedade",
        ativo: true,
      },
      null,
    );
    await expect(
      criarTentativa(
        {
          ...base(a, "2026-09-02"),
          tipo: "IA",
          materialId: m.id,
          origem: "ESTOQUE",
          quantidade: 1,
        },
        null,
      ),
    ).rejects.toThrow(/sanitária/);
    const r = await criarRestricao(
      {
        ...base(a, "2026-09-03"),
        tipo: "DESCARTE",
        acoes: ["IA", "TE", "COBERTURA", "IATF"],
        motivo: "Não realizar nova reprodução",
      },
      null,
    );
    expect(await prisma.baixaAnimal.count({ where: { animalId: a } })).toBe(0);
    await encerrarRestricao(
      r.id,
      propriedadeId,
      "2026-09-04",
      "Decisão reavaliada expressamente",
      null,
    );
  });
  it("visita confirma subconjunto P+/OK/M; falha numa linha desfaz todas e impressão preserva lista", async () => {
    const a = await animal(),
      b = await animal(),
      c = await animal();
    const vb = await criarAvaliacao(
      {
        ...base(b, "2026-08-01"),
        resultado: "POSITIVO",
        motivoVinculoDesconhecido: "Tentativa anterior sem documento",
      },
      null,
    );
    const vc = await criarAvaliacao(
      {
        ...base(c, "2026-08-01"),
        resultado: "POSITIVO",
        motivoVinculoDesconhecido: "Gestação comprovada sem tentativa",
      },
      null,
    );
    const v = await criarVisita(
      { propriedadeId, data: "2026-09-01", nome: "Avaliação mista" },
      null,
    );
    const atividade = await adicionarAtividade(
      v.id,
      {
        propriedadeId,
        tipo: "AVALIACAO_REPRODUTIVA",
        nome: "Toque",
        extra: false,
        contexto: { filtro: "fêmeas" },
        participantes: [{ animalId: a }, { animalId: b }, { animalId: c }],
      },
      null,
    );
    const impressao = await imprimirVisita(v.id, propriedadeId, null);
    await salvarRascunho(
      v.id,
      atividade.participantes[0].id,
      propriedadeId,
      {
        resultado: "POSITIVO",
        motivoVinculoDesconhecido: "Tentativa não identificada",
      },
      null,
      0,
    );
    const entrada = {
      propriedadeId,
      chave: crypto.randomUUID(),
      itens: [
        {
          participanteId: atividade.participantes[0].id,
          status: "CONFIRMADO" as const,
        },
        {
          participanteId: atividade.participantes[1].id,
          status: "CONFIRMADO" as const,
          dados: { resultado: "RECONFIRMACAO", gestacaoId: vc.gestacaoId },
        },
      ],
    };
    await expect(
      confirmarAtividade(v.id, atividade.id, entrada, null),
    ).rejects.toThrow(/Nenhuma linha/);
    expect(
      await prisma.avaliacaoReprodutiva.count({ where: { animalId: a } }),
    ).toBe(0);
    const correto = {
      ...entrada,
      chave: crypto.randomUUID(),
      itens: [
        {
          participanteId: atividade.participantes[0].id,
          status: "CONFIRMADO" as const,
        },
        {
          participanteId: atividade.participantes[1].id,
          status: "CONFIRMADO" as const,
          dados: { resultado: "RECONFIRMACAO", gestacaoId: vb.gestacaoId },
        },
      ],
    };
    const resposta = await confirmarAtividade(
      v.id,
      atividade.id,
      correto,
      null,
    );
    expect(resposta.status).toBe("PARCIAL");
    expect(
      (await confirmarAtividade(v.id, atividade.id, correto, null))
        .participantes,
    ).toHaveLength(2);
    await confirmarAtividade(
      v.id,
      atividade.id,
      {
        propriedadeId,
        chave: crypto.randomUUID(),
        itens: [
          {
            participanteId: atividade.participantes[2].id,
            status: "CONFIRMADO",
            dados: {
              resultado: "SEXAGEM",
              gestacaoId: vc.gestacaoId,
              sexoFetal: "M",
            },
          },
        ],
      },
      null,
    );
    const extra = await adicionarAtividade(
      v.id,
      {
        propriedadeId,
        tipo: "AVALIACAO_REPRODUTIVA",
        nome: "Extra",
        extra: true,
        contexto: {},
        participantes: [{ animalId: a }],
      },
      null,
    );
    expect(extra.extra).toBe(true);
    const detalhe = await detalheVisita(v.id, propriedadeId);
    expect(detalhe.atividades).toHaveLength(2);
    expect(JSON.stringify(impressao.snapshot)).not.toContain(extra.id);
    expect(
      await prisma.gestacaoAnimal.count({
        where: { animalId: { in: [a, b, c] } },
      }),
    ).toBe(3);
  });
  it("atividade sanitária usa a aplicação V3 e consome uma vez; exame aponta ao fato V3", async () => {
    const a = await animal();
    const produto = await prisma.produto.create({
      data: { nome: `San V4 ${run}`, usoSanitario: true, unidade: "ML" },
    });
    produtos.push(produto.id);
    await criarEntradaValorizadaFixture({
      data: {
        produtoId: produto.id,
        propriedadeId,
        tipo: "ENTRADA",
        origem: "INVENTARIO_INICIAL",
        data: new Date("2026-01-01"),
        quantidade: 10,
        custoUnitario: 2,
        valorTotal: 20,
      },
    });
    const tipoAplicacao = await prisma.tipoAplicacaoSanitaria.findFirstOrThrow({
      where: { ativo: true },
    });
    const p = await criarProtocolo(
      {
        nome: `Protocolo visita ${run}`,
        etapas: [
          {
            tipo: "APLICACAO",
            produtoId: produto.id,
            tipoAplicacaoId: tipoAplicacao.id,
            dose: 1,
            unidade: "ML",
            diaRelativo: 0,
          },
        ],
      },
      null,
    );
    protocolos.push(p.id);
    await publicarProtocolo(p.id, null);
    const execucao = await iniciarExecucao(
      { animalId: a, propriedadeId, protocoloId: p.id, inicio: "2026-09-01" },
      null,
    );
    const v = await criarVisita(
        { propriedadeId, data: "2026-09-01", nome: "Sanidade e reprodução" },
        null,
      ),
      atividade = await adicionarAtividade(
        v.id,
        {
          propriedadeId,
          tipo: "APLICACAO_SANITARIA",
          nome: "Dose",
          extra: false,
          contexto: {},
          participantes: [
            { animalId: a, tarefaSanitariaId: execucao.tarefas[0].id },
          ],
        },
        null,
      );
    const input = {
      propriedadeId,
      chave: crypto.randomUUID(),
      itens: [
        {
          participanteId: atividade.participantes[0].id,
          status: "CONFIRMADO" as const,
          dados: {
            aplicadaEm: "2026-09-01T10:00:00-03:00",
            tipoAplicacaoId: tipoAplicacao.id,
            nomeProdutoAplicado: produto.nome,
            produtoId: produto.id,
            dose: "1",
            unidadeDose: "ML",
            origemInsumo: "BAIXA_ESTOQUE",
          },
        },
      ],
    };
    await confirmarAtividade(v.id, atividade.id, input, null);
    await confirmarAtividade(v.id, atividade.id, input, null);
    expect(
      await prisma.aplicacaoProduto.count({ where: { animalId: a } }),
    ).toBe(1);
    expect(
      await prisma.movimentoEstoque.count({
        where: { produtoId: produto.id, tipo: "SAIDA" },
      }),
    ).toBe(1);
    const tipoExame = await criarTipoExame(
      { nome: `Exame visita ${run}`, tipoResultado: "NUMERO", unidade: "mg" },
      null,
    );
    tiposExame.push(tipoExame.id);
    const exame = await adicionarAtividade(
      v.id,
      {
        propriedadeId,
        tipo: "EXAME_SANITARIO",
        nome: "Exame extra",
        extra: true,
        contexto: {},
        participantes: [{ animalId: a }],
      },
      null,
    );
    const r = await confirmarAtividade(
      v.id,
      exame.id,
      {
        propriedadeId,
        chave: crypto.randomUUID(),
        itens: [
          {
            participanteId: exame.participantes[0].id,
            status: "CONFIRMADO",
            dados: { tipoExameId: tipoExame.id, resultadoNumero: 0 },
          },
        ],
      },
      null,
    );
    expect(r.participantes[0].fatoTipo).toBe("ExameAnimal");
    expect(
      (
        await prisma.exameAnimal.findUniqueOrThrow({
          where: { id: r.participantes[0].fatoId! },
        })
      ).resultadoNumero!.toString(),
    ).toBe("0");
  });
  it("exposição recalcula participantes reais quando entram/saem do lote; não inventa coberturas", async () => {
    const lote = await prisma.lote.create({
        data: { propriedadeId, nome: `Exposto ${run}` },
      }),
      a = await animal("F", lote.id),
      b = await animal(),
      touro = await animal("M");
    const exp = await criarExposicao(
      {
        chave: crypto.randomUUID(),
        propriedadeId,
        loteId: lote.id,
        touroId: touro,
        inicio: "2026-08-01",
      },
      null,
    );
    await movimentar(
      movimentarSchema.parse({
        animalIds: [b],
        propriedadeId,
        loteId: lote.id,
        data: "2026-08-10",
      }),
      null,
    );
    await movimentar(
      movimentarSchema.parse({
        animalIds: [a],
        propriedadeId,
        data: "2026-08-20",
      }),
      null,
    );
    const painel = await painelReproducao(propriedadeId);
    const participantes = painel.exposicoes.find(
      (e) => e.id === exp.id,
    )!.participantes;
    expect(participantes.find((p) => p.animalId === b)!.inicio).toEqual(
      new Date("2026-08-10"),
    );
    expect(participantes.find((p) => p.animalId === a)!.fim).toEqual(
      new Date("2026-08-20"),
    );
    expect(
      await prisma.tentativaReprodutiva.count({
        where: { animalId: { in: [a, b] }, tipo: "COBERTURA" },
      }),
    ).toBe(0);
  });
  it("prévia de anulação protege vínculos; anulação de tentativa estorna insumo sem apagar fato", async () => {
    const a = await animal(),
      m = await material(),
      t = await criarTentativa(
        {
          ...base(a),
          tipo: "IA",
          materialId: m.id,
          origem: "ESTOQUE",
          quantidade: 1,
        },
        null,
      );
    const previa = await previaAnulacao("tentativas", t.id, propriedadeId);
    expect(previa.impedimentos).toHaveLength(0);
    const input = {
      propriedadeId,
      chave: crypto.randomUUID(),
      motivo: "Tentativa lançada indevidamente",
      fingerprint: previa.fingerprint,
      destinoConsumo: "DEVOLVER_ESTOQUE" as const,
    };
    await anularFato("tentativas", t.id, input, null);
    await anularFato("tentativas", t.id, input, null);
    expect(
      (
        await prisma.tentativaReprodutiva.findUniqueOrThrow({
          where: { id: t.id },
        })
      ).status,
    ).toBe("ANULADO");
    expect(
      await prisma.movimentoEstoque.count({
        where: { produtoId: m.produtoId },
      }),
    ).toBe(3);
  });
  it("anular sem devolução preserva dose usada e não duplica estorno", async () => {
    const a = await animal(),
      m = await material(),
      t = await criarTentativa(
        {
          ...base(a),
          tipo: "IA",
          materialId: m.id,
          origem: "ESTOQUE",
          quantidade: 1,
        },
        null,
      );
    const previa = await previaAnulacao("tentativas", t.id, propriedadeId);
    const input = {
      propriedadeId,
      chave: crypto.randomUUID(),
      motivo: "Registro errado mas dose já utilizada",
      fingerprint: previa.fingerprint,
      destinoConsumo: "MANTER_CONSUMO" as const,
    };
    await anularFato("tentativas", t.id, input, null);
    await anularFato("tentativas", t.id, input, null);
    expect(
      (
        await prisma.tentativaReprodutiva.findUniqueOrThrow({
          where: { id: t.id },
        })
      ).consumoMantido,
    ).toBe(true);
    expect(
      await prisma.movimentoEstoque.count({
        where: { produtoId: m.produtoId },
      }),
    ).toBe(2);
  });
  it("mudança após folha exige ciência da prévia atual, e alteração após revisão rejeita confirmação", async () => {
    const a = await animal(),
      v = await criarVisita(
        { propriedadeId, data: "2026-09-01", nome: "Revalidar identidade" },
        null,
      );
    const atividade = await adicionarAtividade(
      v.id,
      {
        propriedadeId,
        tipo: "AVALIACAO_REPRODUTIVA",
        nome: "Exame",
        extra: false,
        contexto: {},
        participantes: [{ animalId: a, motivos: ["Revisão registrada"] }],
      },
      null,
    );
    await imprimirVisita(v.id, propriedadeId, null);
    await editar(
      a,
      editarAnimalSchema.parse({ nome: "Nome revisado após papel" }),
      null,
    );
    const input = {
      propriedadeId,
      chave: crypto.randomUUID(),
      itens: [
        {
          participanteId: atividade.participantes[0].id,
          status: "CONFIRMADO" as const,
          dados: { resultado: "NEGATIVO" },
        },
      ],
    };
    await expect(
      confirmarAtividade(v.id, atividade.id, input, null),
    ).rejects.toMatchObject({
      code: "CONFLITO",
      campo: expect.stringContaining("cienciaAlteracoes"),
    });
    const previa = await previaAtividade(v.id, atividade.id, propriedadeId);
    expect(previa.participantes[0].alteracoes).toContain(
      "identidade do animal alterada",
    );
    await editar(
      a,
      editarAnimalSchema.parse({ nome: "Nova alteração depois da revisão" }),
      null,
    );
    await expect(
      confirmarAtividade(
        v.id,
        atividade.id,
        {
          ...input,
          cienciaAlteracoes: true,
          fingerprintPrevia: previa.fingerprint,
        },
        null,
      ),
    ).rejects.toMatchObject({ code: "CONFLITO", campo: "fingerprintPrevia" });
    const atual = await previaAtividade(v.id, atividade.id, propriedadeId);
    await confirmarAtividade(
      v.id,
      atividade.id,
      {
        ...input,
        cienciaAlteracoes: true,
        fingerprintPrevia: atual.fingerprint,
      },
      null,
    );
    expect(
      await prisma.avaliacaoReprodutiva.count({ where: { animalId: a } }),
    ).toBe(1);
  });
  it("correção de previsão/vínculo preserva gêmeas e permite corrigir lactação antes de anular parto", async () => {
    const a = await animal();
    const av = await criarAvaliacao(
      {
        ...base(a, "2026-08-01"),
        resultado: "POSITIVO",
        motivoVinculoDesconhecido: "Gestação com referência desconhecida",
      },
      null,
    );
    await atualizarPrevisao(
      av.gestacaoId!,
      propriedadeId,
      "2026-10-01",
      "Previsão informada pelo responsável",
      "INFORMADA",
      null,
    );
    await atualizarPrevisao(
      av.gestacaoId!,
      propriedadeId,
      "2026-10-02",
      "Previsão revisada em atendimento",
      "AVALIACAO",
      null,
    );
    const p = await criarParto(
      {
        ...base(a, "2026-09-01"),
        tipo: "NORMAL",
        gestacaoId: av.gestacaoId,
        iniciarLactacao: true,
        crias: [
          { viva: true, sexo: "F", aptidao: "LEITE" },
          { viva: true, sexo: "F", aptidao: "LEITE" },
        ],
      },
      null,
    );
    const crias = await prisma.animal.findMany({
      where: { id: { in: p.crias.map((c) => c.animalId!) } },
    });
    animais.push(...crias.map((c) => c.id));
    await corrigirVinculoGestacao(
      av.gestacaoId!,
      propriedadeId,
      null,
      "Origem segue desconhecida sem inventar pedigree",
      null,
    );
    expect(
      await prisma.historicoPrevisaoParto.count({
        where: { gestacaoId: av.gestacaoId! },
      }),
    ).toBe(2);
    const previo = await previaAnulacao("partos", p.id, propriedadeId);
    expect(previo.impedimentos).toContain(
      "Lactação vinculada deve ser corrigida antes de anular o parto",
    );
    const lactacao = await prisma.lactacaoAnimal.findFirstOrThrow({
      where: { partoId: p.id },
    });
    await expect(corrigirLactacao(lactacao.id, {
      propriedadeId, partoId: null, motivo: "Tentativa de remover o vínculo com o parto",
    }, null)).rejects.toMatchObject({ code: "VALIDACAO", campo: "partoId" });
    await reverterAbertura(lactacao.id, {
      chave: crypto.randomUUID(), animalId: a, propriedadeId, motivo: "Abertura incorreta do parto em revisão",
    }, null);
    expect(await prisma.partoAnimal.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ status: "VALIDO" });
    const previa = await previaAnulacao("partos", p.id, propriedadeId);
    await anularFato(
      "partos",
      p.id,
      {
        propriedadeId,
        chave: crypto.randomUUID(),
        motivo: "Parto registrado com vínculo incorreto",
        fingerprint: previa.fingerprint,
        cienciaPreservacaoCrias: true,
      },
      null,
    );
    expect(
      await prisma.animal.count({
        where: { id: { in: crias.map((c) => c.id) } },
      }),
    ).toBe(2);
    expect(await prisma.lactacaoAnimal.findUnique({ where: { id: lactacao.id } })).toBeNull();
    expect(await prisma.auditoriaPecuaria.count({ where: { entidadeId: lactacao.id, acao: "REVERSAO_ABERTURA" } })).toBe(1);
  });
  it("ausência de papel não vira nenhum e mudar apenas aptidão preserva desconhecimento", async () => {
    const a = await animal();
    expect(await buscarFicha(a, propriedadeId)).toMatchObject({ papelReprodutivo:null, papelReprodutivoEstado:"DESCONHECIDO" });
    await mudarDestino({ animalId:a, aptidao:"CORTE", data:"2026-08-01" }, null, propriedadeId);
    expect(await prisma.periodoReprodutivoAnimal.count({where:{animalId:a}})).toBe(0);
  });

  it("papel canônico preserva alteração, desfazer e evidência histórica sem duplicar aptidão", async () => {
    const a = await animal("F", undefined, "NENHUM");
    await mudarDestino({ animalId: a, data: "2026-08-01", aptidao: "LEITE", papelReprodutivo: "RECEPTORA" }, null, propriedadeId);
    expect((await buscarFicha(a, propriedadeId)).papelReprodutivo).toBe("RECEPTORA");
    const antes = await prisma.periodoReprodutivoAnimal.findMany({ where: { animalId: a } });
    expect(antes).toHaveLength(2);
    expect((await desfazerDestino(a, (await prisma.finalidadeAnimal.findFirstOrThrow({ where: { animalId: a, ate: null } })).id, null, propriedadeId)).papelReprodutivo).toBe("NENHUM");
    const depois = await prisma.periodoReprodutivoAnimal.findMany({ where: { animalId: a } });
    expect(depois).toHaveLength(2);
    expect(depois.find(p => p.tipo === "RECEPTORA")?.revogadoEm).toBeTruthy();
    expect(depois.find(p => p.tipo === "NENHUM")?.fim).toBeNull();
  });
  it.each(["NENHUM", "RECEPTORA", "DOADORA", undefined] as const)("mudar para Reprodução e desfazer preserva o papel %s e a auditoria", async papel => {
    const a = await animal("F", undefined, papel);
    const papeisAntes = await prisma.periodoReprodutivoAnimal.findMany({ where: { animalId: a }, orderBy: { id: "asc" } });
    await mudarDestino({ animalId: a, data: "2026-08-01", aptidao: "REPRODUCAO" }, null, propriedadeId);
    expect(await buscarFicha(a, propriedadeId)).toMatchObject({ aptidao: "REPRODUCAO", papelReprodutivo: papel ?? null });
    const destinos = await prisma.finalidadeAnimal.findMany({ where: { animalId: a }, orderBy: { desde: "asc" } });
    expect(destinos.map(d => [d.aptidao, d.desde.toISOString().slice(0, 10), d.ate?.toISOString().slice(0, 10) ?? null])).toEqual([
      ["LEITE", "2026-01-01", "2026-08-01"], ["REPRODUCAO", "2026-08-01", null],
    ]);
    expect(await prisma.periodoReprodutivoAnimal.findMany({ where: { animalId: a }, orderBy: { id: "asc" } })).toEqual(papeisAntes);
    expect(await desfazerDestino(a, (await prisma.finalidadeAnimal.findFirstOrThrow({ where: { animalId: a, ate: null } })).id, null, propriedadeId)).toMatchObject({ aptidao: "LEITE", papelReprodutivo: papel ?? null });
    expect(await prisma.periodoReprodutivoAnimal.findMany({ where: { animalId: a }, orderBy: { id: "asc" } })).toEqual(papeisAntes);
    const auditorias = await prisma.auditoriaPecuaria.findMany({ where: { animalId: a, entidade: "FinalidadeAnimal" } });
    expect(auditorias.map(auditoria => auditoria.acao)).toEqual(expect.arrayContaining(["MUDANCA_DESTINO", "DESFAZER"]));
  });
  it("receptora importada sem tentativa não se torna mãe genética por falta de FinalidadeAnimal", async () => {
    const a = await animal();
    await prisma.periodoReprodutivoAnimal.deleteMany({ where: { animalId: a } });
    await prisma.periodoReprodutivoAnimal.create({ data: { animalId: a, tipo: "RECEPTORA", inicio: new Date("2026-01-01"), origem: "IDEAGRI" } });
    expect((await buscarFicha(a, propriedadeId)).papelReprodutivo).toBe("RECEPTORA");
    const parto = await criarParto({ ...base(a, "2026-09-01"), semTentativa: true, tipo: "NORMAL", iniciarLactacao: false, crias: [{ viva: true, sexo: "F", aptidao: "LEITE" }] }, null);
    const cria = await prisma.animal.findUniqueOrThrow({ where: { id: parto.crias[0].animalId! } });
    animais.push(cria.id);
    expect(cria.maeId).toBeNull();
    expect(cria.maeExternaId).toBeNull();
  });
  it("conflito de papel fica explícito e não escolhe automaticamente a filiação nem o filtro", async () => {
    const a = await animal("F", undefined, "NENHUM");
    await prisma.periodoReprodutivoAnimal.create({ data: { animalId: a, tipo: "RECEPTORA", inicio: new Date("2026-01-01"), origem: "IDEAGRI" } });
    expect(await buscarFicha(a, propriedadeId)).toMatchObject({ papelReprodutivo: null, papelReprodutivoEstado: "CONFLITO" });
    const consulta = await listar({ situacao: "ATIVO", papelReprodutivo: "RECEPTORA", page: 1, pageSize: 100 }, propriedadeId);
    expect(consulta.itens.some(item => item.id === a)).toBe(false);
    await expect(criarParto({ ...base(a, "2026-09-01"), semTentativa: true, tipo: "NORMAL", iniciarLactacao: false, crias: [{ viva: true, sexo: "F", aptidao: "LEITE" }] }, null)).rejects.toThrow(/conflitante/);
    expect(await prisma.partoAnimal.count({ where: { animalId: a } })).toBe(0);
  });

  it("confirmação e sexo fetal compartilham um exame e a anulação revisa sua interpretação", async () => {
    const a = await animal();
    const avaliacao = await criarAvaliacao({ ...base(a, "2026-09-01"), resultado: "POSITIVO", sexoFetal: "F", motivoVinculoDesconhecido: "Tentativa desconhecida documentada na visita" }, null);
    const interpretacao = await prisma.interpretacaoReprodutiva.findUniqueOrThrow({ where: { id: avaliacao.id }, include: { exame: { include: { resultados: true } } } });
    expect(await prisma.exameAnimal.count({ where: { animalId: a, finalidadePrincipal: { not: "APTIDAO_REPRODUTIVA" } } })).toBe(1);
    expect(interpretacao.exame.finalidades).toEqual(["DIAGNOSTICO", "SEXAGEM"]);
    expect(interpretacao.exame.resultados).toEqual(expect.arrayContaining([expect.objectContaining({ campo: "CONCLUSAO_GESTACIONAL", valor: "POSITIVO" }), expect.objectContaining({ campo: "SEXO_FETAL", valor: "F" })]));
    await expect(corrigirExame(interpretacao.exameId, propriedadeId, { anular: true, motivo: "Correção exige revisar gestação" }, null)).rejects.toMatchObject({ code: "CONFLITO" });
    const previa = await previaAnulacao("avaliacoes", avaliacao.id, propriedadeId);
    await anularFato("avaliacoes", avaliacao.id, { propriedadeId, chave: crypto.randomUUID(), motivo: "Diagnóstico original invalidado após revisão", fingerprint: previa.fingerprint }, null);
    expect((await prisma.exameAnimal.findUniqueOrThrow({ where: { id: interpretacao.exameId } })).status).toBe("ANULADO");
    expect(await prisma.resultadoExame.count({ where: { exameId: interpretacao.exameId } })).toBe(2);
  });

});
