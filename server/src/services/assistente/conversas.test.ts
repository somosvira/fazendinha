import { createHmac } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../../env.js", () => ({ env: { JWT_SECRET: "segredo-unitario" } }));
const m = vi.hoisted(() => ({ query: vi.fn(), exec: vi.fn(), sitios: vi.fn() }));
vi.mock("../../db.js", () => ({
  prisma: { $queryRaw: m.query, $executeRaw: m.exec, propriedade: { findMany: m.sitios } },
}));
import { consultarAjuda } from "./ajuda.js";
import { ferramentaFinanceiro } from "./financeiro.js";
import {
  acessoHistorico,
  apresentarComProva,
  contextoHistorico,
  conversaSchema,
  listarConversas,
  obterConversa,
  salvarConversa,
} from "./conversas.js";
import { apresentar, type ConteudoAssistente, type ContextoAssistente } from "./tipos.js";
const ctx: ContextoAssistente = {
  usuario: {
    id: 4,
    dono: false,
    areas: ["pecuaria"],
    flags: ["lancar"],
    abas: [],
    nome: "Teste",
    email: "teste@local.test",
    papel: "gerente",
    status: "ATIVO",
  },
  propriedadeId: 7,
  nomeEscopo: "Sítio",
  agora: new Date(),
};
const ctxFinanceiro = { ...ctx, usuario: { ...ctx.usuario, dono: true } };
const id = "14f53533-e912-4fd3-8b08-d09024af5cde";
const emContas = { id: 7, ativo: true, modoFinanceiro: "CONTAS" };
const emGastos = { ...emContas, modoFinanceiro: "GASTOS" };
const saldo = {
  modo: "dados", resposta: "Banco privado: R$ 1.234,56", fontes: [{ titulo: "Ver conta privada", url: "/financeiro/contas" }],
  dados: { titulo: "Conta privada", contexto: "Sítio", numeros: [], tabela: {
    colunas: [{ titulo: "Provador" }], linhas: [{ celulas: ["Banco privado", "R$ 1.234,56"] }],
  } },
} satisfies ConteudoAssistente;
const linha = (mensagens: unknown) => ({ id, titulo: "Título bancário privado", atualizadoEm: new Date(), revisao: "1", mensagens });
beforeEach(() => {
  m.query.mockReset();
  m.sitios.mockReset().mockResolvedValue([emContas]);
});
it("conversa inexistente ou de outro acesso não retorna conteúdo e consulta é parametrizada por proprietário e sítio", async () => {
  m.query.mockResolvedValue([]);
  expect(await obterConversa("a", ctx)).toBeNull();
  const args = m.query.mock.calls.at(-1)!;
  expect(args.slice(1, 4)).toEqual(["a", 4, 7]);
  expect(args[0].join("")).toContain('"permissoes"');
});
it("isola as conversas antigas de perfis que podiam consultar valores sem Gastos", () => {
  const chaveAntiga = ({ id, dono, areas, abas, flags }: ContextoAssistente["usuario"]) => createHmac("sha256", "segredo-unitario")
    .update(JSON.stringify([id, ctx.propriedadeId, dono, [...areas].sort(), [...flags].sort(), [...abas].sort()])).digest("hex");
  const usuario = { ...ctx.usuario, areas: ["financeiro"], abas: ["dashboard", "caixinha"], flags: ["verValores", "verSalarios"] };
  expect(contextoHistorico({ ...ctx, usuario })).not.toBe(chaveAntiga(usuario));
  const autorizado = { ...usuario, abas: [...usuario.abas, "gastos"] };
  expect(contextoHistorico({ ...ctx, usuario: autorizado })).toBe(chaveAntiga(autorizado));
  expect(contextoHistorico(ctx)).toBe(chaveAntiga(ctx.usuario));
});
it("não aceita identidade no payload e não conserva tokens nem anexos", async () => {
  const input = {
    id: "14f53533-e912-4fd3-8b08-d09024af5cde",
    versaoBase: 0,
    contextoHistorico: (await acessoHistorico(ctx)).chave,
    mensagens: [
      {
        pergunta: "Pese 1058",
        anexo: { segredo: true },
        resposta: {
          proposta: { token: "TOKEN" },
          locucao: "LOCUCAO",
          modo: "proposta",
          resposta: "Confira",
          fontes: [],
          consultadoEm: new Date().toISOString(),
          escopo: { propriedadeId: 7, nome: "Sítio" },
        },
      },
    ],
  };
  expect(conversaSchema.safeParse({ ...input, usuarioId: 999 }).success).toBe(
    false,
  );
  const validado = conversaSchema.parse(input);
  expect(JSON.stringify(validado)).not.toMatch(/TOKEN|LOCUCAO|segredo/);
  m.query.mockResolvedValue([{ revisao: "1" }]);
  await salvarConversa(validado, ctx);
  const sql = m.query.mock.calls.at(-1)![0].join("");
  expect(sql).toContain('"revisao" = ');
  expect(sql).toContain('"usuarioId" = EXCLUDED."usuarioId"');
});
it("recusa versão-base desatualizada e contexto de permissão revogada", async () => {
  const input = conversaSchema.parse({
    id: "14f53533-e912-4fd3-8b08-d09024af5cde",
    versaoBase: 0,
    contextoHistorico: (await acessoHistorico(ctx)).chave,
    mensagens: [{ pergunta: "Teste" }],
  });
  m.query.mockResolvedValue([]);
  await expect(salvarConversa(input, ctx)).rejects.toMatchObject({
    code: "CONFLITO",
  });
  m.query.mockClear();
  await expect(
    salvarConversa(input, { ...ctx, usuario: { ...ctx.usuario, flags: [] } }),
  ).rejects.toMatchObject({ code: "CONFLITO" });
  expect(m.query).not.toHaveBeenCalled();
});

it("oculta todo o histórico bancário legado em Gastos sem reescrever suas mensagens", async () => {
  const original = [{ pergunta: "Qual o saldo do Banco privado?", resposta: apresentar(saldo, ctxFinanceiro) }];
  m.query.mockResolvedValue([linha(original)]);
  expect(await obterConversa(id, ctxFinanceiro)).toEqual({ mensagens: original, revisao: 1 });
  m.sitios.mockResolvedValue([emGastos]);
  expect(await listarConversas(ctxFinanceiro)).toEqual([]);
  expect(await obterConversa(id, ctxFinanceiro)).toBeNull();
  m.sitios.mockResolvedValue([emContas]);
  expect(await obterConversa(id, ctxFinanceiro)).toEqual({ mensagens: original, revisao: 1 });
});

it("mantém ajuda legada reconhecida e oculta conteúdo livre de origem incerta", async () => {
  const segura = [{ pergunta: "Onde encontro os animais?", resposta: apresentar(consultarAjuda("rebanho-navegacao", ctx), ctx) }];
  const incerta = [{ pergunta: "E aquele valor?", resposta: apresentar({ modo: "dados", resposta: "Reserva de R$ 1.234,56", fontes: [] }, ctx) }];
  m.sitios.mockResolvedValue([emGastos]);
  m.query.mockResolvedValue([linha(incerta), { ...linha(segura), id: "segura" }]);
  expect(await listarConversas(ctx)).toMatchObject([{ id: "segura", titulo: segura[0].pergunta }]);
});

it("preserva histórico pecuário legado com número do animal para quem nunca teve a consulta de saldo", async () => {
  const mensagens = [{
    pergunta: "Pese a novilha 1058",
    resposta: apresentar({
      modo: "dados", resposta: "Pesagem registrada: 440,50 kg em 01/12/2026.",
      fontes: [{ titulo: "Conferir ficha do animal", url: "/pecuaria/rebanho/animais/1058?sitio=7" }],
    }, ctx),
  }];
  m.query.mockResolvedValue([linha(mensagens)]);
  expect(await obterConversa(id, ctx)).toEqual({ mensagens, revisao: 1 });
});

it("não oculta conversa não bancária interrompida ao continuar em Gastos", async () => {
  const mensagens = [
    { pergunta: "Pese a novilha 1058", erro: "Solicitação interrompida. Envie novamente para continuar." },
    { pergunta: "Quanto gastamos?", resposta: apresentarComProva({ modo: "dados", resposta: "Energia: R$ 200,00", fontes: [] }, ctxFinanceiro) },
  ];
  m.sitios.mockResolvedValue([emGastos]);
  m.query.mockResolvedValue([linha(mensagens)]);
  expect(await obterConversa(id, ctxFinanceiro)).toEqual({ mensagens, revisao: 1 });
});

it("consolidado misto só reabre saldos assinados de propriedades que continuam em Contas", async () => {
  const consolidado = { ...ctxFinanceiro, propriedadeId: null };
  m.sitios.mockResolvedValue([emGastos, { ...emContas, id: 8 }]);
  const balanco = (sitiosSaldoBancario: number[]) => [{ pergunta: "Saldo atual?", resposta: apresentarComProva({ ...saldo, sitiosSaldoBancario }, consolidado) }];
  m.query.mockResolvedValue([linha(balanco([8]))]);
  expect(await obterConversa(id, consolidado)).toMatchObject({ revisao: 1 });
  m.query.mockResolvedValue([linha(balanco([7, 8]))]);
  expect(await obterConversa(id, consolidado)).toBeNull();
  m.query.mockResolvedValue([linha([{ pergunta: "Saldo anterior?", resposta: apresentar(saldo, consolidado) }])]);
  expect(await obterConversa(id, consolidado)).toBeNull();
});

it("preserva o saldo assinado de um sítio em Contas apenas para perguntas genéricas no consolidado misto", async () => {
  const consolidado = { ...ctxFinanceiro, propriedadeId: null };
  const resposta = apresentarComProva({ ...saldo, sitiosSaldoBancario: [8] }, consolidado);
  const sitioContas = { ...emContas, id: 8 };
  const misto = [emGastos, sitioContas];
  m.sitios.mockResolvedValue(misto);
  for (const pergunta of ["Saldo?", "Saldo atual?", "Qual é o saldo atual?", "E o saldo de hoje?", "Me mostre o saldo no consolidado", "Quanto tenho na conta?"]) {
    const mensagens = [{ pergunta, resposta }];
    m.query.mockResolvedValue([linha(mensagens)]);
    await expect(listarConversas(consolidado)).resolves.toMatchObject([{ id, titulo: pergunta }]);
    await expect(obterConversa(id, consolidado)).resolves.toMatchObject({ mensagens });
  }

  for (const pergunta of ["Meu saldo no sítio A é de cinco mil reais. Qual o saldo atual?", "Quanto tenho na conta Projeto Azul?"]) {
    const mensagens = [{ pergunta, resposta }];
    m.query.mockResolvedValue([linha(mensagens)]);
    m.sitios.mockResolvedValue([emContas, sitioContas]);
    await expect(obterConversa(id, consolidado)).resolves.toMatchObject({ mensagens });
    m.sitios.mockResolvedValue(misto);
    await expect(listarConversas(consolidado)).resolves.toEqual([]);
    await expect(obterConversa(id, consolidado)).resolves.toBeNull();
  }
});

it("recusa snapshots antigos e impede regravar uma conversa oculta com o contexto novo", async () => {
  const mensagens = [{ pergunta: "Saldo atual?", resposta: apresentarComProva({ ...saldo, sitiosSaldoBancario: [7] }, ctxFinanceiro) }];
  const antes = (await acessoHistorico(ctxFinanceiro)).chave;
  m.sitios.mockResolvedValue([emGastos]);
  await expect(salvarConversa({ id, versaoBase: 0, mensagens, contextoHistorico: antes }, ctxFinanceiro))
    .rejects.toMatchObject({ code: "CONFLITO" });
  expect(m.query).not.toHaveBeenCalled();
  const agora = (await acessoHistorico(ctxFinanceiro)).chave;
  m.query.mockResolvedValue([linha(mensagens)]);
  await expect(salvarConversa({ id, versaoBase: 1, mensagens: [{ pergunta: "Outro assunto" }], contextoHistorico: agora }, ctxFinanceiro))
    .rejects.toMatchObject({ code: "CONFLITO" });
  expect(m.query).toHaveBeenCalledTimes(1);
});

it("mantém resposta nova de despesas em Gastos e não confia em prova copiada para conteúdo diferente", async () => {
  const despesa = apresentarComProva({ modo: "dados", resposta: "Energia: R$ 200,00", fontes: [] }, ctxFinanceiro);
  const segura = [{ pergunta: "Em qual despesa gastamos R$ 200,00?", resposta: despesa }];
  m.sitios.mockResolvedValue([emGastos]);
  m.query.mockResolvedValue([linha(segura)]);
  expect(await obterConversa(id, ctxFinanceiro)).toEqual({ mensagens: segura, revisao: 1 });
  m.query.mockResolvedValue([linha([{ ...segura[0], resposta: { ...despesa, resposta: saldo.resposta, dados: saldo.dados } }])]);
  expect(await obterConversa(id, ctxFinanceiro)).toBeNull();
});

it("mantém despesas → orientação sobre saldo → despesas acessíveis e permite continuar a conversa em Gastos", async () => {
  m.sitios.mockResolvedValue([emGastos]);
  const orientacao = await ferramentaFinanceiro.executar({ visao: "saldo", inicio: null, fim: null }, ctxFinanceiro);
  expect(orientacao).toMatchObject({ modo: "esclarecimento", fontes: [] });
  const despesas = [{ pergunta: "Quanto gastamos com ração?", resposta: apresentarComProva({ modo: "dados", resposta: "Ração: R$ 200,00", fontes: [] }, ctxFinanceiro) }];
  const conversa = [...despesas, { pergunta: "Qual é o saldo atual?", resposta: apresentarComProva(orientacao, ctxFinanceiro) }];
  const mensagens = [...conversa, { pergunta: "E com energia?", resposta: apresentarComProva({ modo: "dados", resposta: "Energia: R$ 85,00", fontes: [] }, ctxFinanceiro) }];

  m.query.mockResolvedValueOnce([linha(conversa)]).mockResolvedValueOnce([{ revisao: "2" }]);
  const contexto = (await acessoHistorico(ctxFinanceiro)).chave;
  await expect(salvarConversa({ id, versaoBase: 1, mensagens, contextoHistorico: contexto }, ctxFinanceiro)).resolves.toEqual({ revisao: 2 });
  m.query.mockResolvedValue([{ ...linha(mensagens), revisao: "2" }]);
  await expect(obterConversa(id, ctxFinanceiro)).resolves.toEqual({ mensagens, revisao: 2 });
  await expect(listarConversas(ctxFinanceiro)).resolves.toMatchObject([{ id, titulo: despesas[0].pergunta }]);

  m.query.mockResolvedValue([linha([...despesas, { pergunta: "Saldo atual da conta 1234-5?", resposta: conversa[1].resposta }])]);
  await expect(obterConversa(id, ctxFinanceiro)).resolves.toBeNull();
  m.query.mockResolvedValue([linha([...despesas, { pergunta: "Qual é o saldo atual?", resposta: apresentar({ ...orientacao, resposta: saldo.resposta }, ctxFinanceiro) }])]);
  await expect(obterConversa(id, ctxFinanceiro)).resolves.toBeNull();
});

it.each([
  "Meu saldo atual é de cinco mil reais. O que faço?",
  "Qual o saldo da conta Projeto Azul?",
  "Qual o saldo de Ana da Silva?",
  "Minha agência é Central Azul. Qual é o saldo atual?",
  "Conta Casa Norte, você consegue consultar?",
])("protege dados digitados mesmo com uma orientação assinada ao lado (%s)", async pergunta => {
  m.sitios.mockResolvedValue([emGastos]);
  const orientacao = await ferramentaFinanceiro.executar({ visao: "saldo", inicio: null, fim: null }, ctxFinanceiro);
  const mensagens = [{ pergunta, resposta: apresentarComProva(orientacao, ctxFinanceiro) }];
  m.query.mockResolvedValue([linha(mensagens)]);
  await expect(listarConversas(ctxFinanceiro)).resolves.toEqual([]);
  await expect(obterConversa(id, ctxFinanceiro)).resolves.toBeNull();
});

it("exige orientação reconhecida e conserva perguntas operacionais sobre despesas", async () => {
  m.sitios.mockResolvedValue([emGastos]);
  const perguntas = [{ pergunta: "Qual é o saldo a pagar das despesas?", resposta: apresentarComProva({ modo: "dados", resposta: "Restam R$ 110,00", fontes: [] }, ctxFinanceiro) }];
  m.query.mockResolvedValue([linha(perguntas)]);
  await expect(obterConversa(id, ctxFinanceiro)).resolves.toMatchObject({ mensagens: perguntas });

  const mensagens = [{ pergunta: "Qual é o saldo atual?", resposta: apresentarComProva({ modo: "esclarecimento", resposta: "A conta selecionada é Projeto Azul.", fontes: [] }, ctxFinanceiro) }];
  m.query.mockResolvedValue([linha(mensagens)]);
  await expect(obterConversa(id, ctxFinanceiro)).resolves.toBeNull();
});

it("oculta valor bancário digitado na pergunta mesmo quando a resposta assinada é uma ajuda", async () => {
  const mensagens = [{
    pergunta: "Como registro uma compra? Tenho R$ 1.234,56 na minha conta.",
    resposta: apresentarComProva(consultarAjuda("financeiro-compra-prazo", ctxFinanceiro), ctxFinanceiro),
  }];
  m.sitios.mockResolvedValue([emGastos]);
  m.query.mockResolvedValue([linha(mensagens)]);
  expect(await listarConversas(ctxFinanceiro)).toEqual([]);
  expect(await obterConversa(id, ctxFinanceiro)).toBeNull();
});
