import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "../auth/sessao.js";
import { criarCatalogo, executar } from "./consulta.js";
import { consumoRecente, reposicao } from "./modulos-reposicao.js";
import { composicaoItem, composicaoOperacao } from "./modulos-comercial.js";
import { provedorModulos } from "./modulos.js";
import { curvaABC } from "./modulos-compras.js";
import { custoDireto } from "./modulos-movimentos.js";
import type { Contexto } from "./tipos.js";

const banco = vi.hoisted(() => ({
  centroCusto: { findMany: vi.fn() },
  movimentoEstoque: { findMany: vi.fn(), groupBy: vi.fn() },
  itemFolhaSalarial: { findMany: vi.fn() },
  remuneracaoFuncionario: { findMany: vi.fn() },
  contaFinanceira: { findMany: vi.fn() },
  movimentoConta: { groupBy: vi.fn() },
  operacao: { findMany: vi.fn() },
  alocacaoPartidaEstoque: { findMany: vi.fn() },
  baixaManualEstoque: { findMany: vi.fn() },
  propriedade: { findMany: vi.fn() },
  $transaction: vi.fn(),
  transacaoFinanceira: { findMany: vi.fn() },
  usuario: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("../../db.js", () => ({ prisma: banco }));
vi.mock("../propriedade.js", () => ({ propriedadePrincipalId: vi.fn(async () => 1) }));
beforeEach(() => vi.clearAllMocks());

const pessoa = (dados: Partial<UsuarioContexto> = {}): UsuarioContexto => ({
  id: 7,
  nome: "Teste",
  email: "",
  dono: false,
  status: "ATIVO",
  papel: "personalizado",
  abas: ["relatorio", "gastos", "caixinha", "cadastros"],
  areas: ["financeiro", "pecuaria"],
  flags: ["verValores", "verSalarios", "exportar", "gerenciarAcessos"],
  ...dados,
});
const contexto = (usuario = pessoa()): Contexto => ({
  usuario,
  propriedadeId: 2,
  inicio: "2026-12-01",
  fim: "2026-12-31",
  limite: 100,
});
const campos = (usuario: UsuarioContexto, id: string) =>
  provedorModulos(usuario, "CONTAS")
    .fontes.find((f) => f.id === id)
    ?.campos.map((c) => c.id) ?? [];
const D = (x: string | number) => new Prisma.Decimal(x);

describe("catálogo de relatórios por área e ação", () => {
  it("mantém seis originais e uma variação, sem modelos pendentes ou referências a campos inexistentes", () => {
    const p = provedorModulos(pessoa({ dono: true, abas: [], areas: [], flags: [] }), "CONTAS");
    expect(p.modelos.map((m) => m.id).sort()).toEqual([1006, 1007, 1015, 1026, 1027, 1030]);
    expect(p.modelos.flatMap((m) => m.variacoes ?? [])).toMatchObject([{ id: 1063, ordenar: "produto" }]);
    expect(new Set(p.fontes.map((f) => f.id)).size).toBe(p.fontes.length);
    for (const f of p.fontes) {
      const ids = new Set(f.campos.map((c) => c.id));
      expect(ids.size).toBe(f.campos.length);
      expect(f.padrao.every((k) => ids.has(k))).toBe(true);
      expect(f.campos.every((k) => k.tipo && k.ajuda)).toBe(true);
      if (f.dataEvento) expect(ids.has(f.dataEvento)).toBe(true);
      for (const m of p.modelos.filter((m) => m.fonte === f.id)) {
        expect(m.campos.every((k) => ids.has(k))).toBe(true);
        for (const filtro of m.filtros ?? []) expect(m.campos).toContain(filtro.campo);
        for (const v of m.variacoes ?? []) expect(v.campos?.every((k) => ids.has(k))).toBe(true);
      }
    }
  });
  it("não confunde área, aba de relatórios, gestão e permissão de valores", () => {
    for (const u of [pessoa({ id: 0, dono: true }), pessoa({ status: "INATIVO" })])
      expect(provedorModulos(u).fontes).toEqual([]);
    const pecuaria = pessoa({ areas: ["pecuaria"], flags: ["verValores"] });
    expect(provedorModulos(pecuaria).fontes.every((f) => f.eixo === "Estoque")).toBe(true);
    expect(campos(pecuaria, "est-saldos")).toContain("saldo");
    expect(campos(pecuaria, "est-saldos")).not.toContain("valor");
    expect(campos(pecuaria, "est-movimentos")).not.toContain("operacao");
    expect(campos(pecuaria, "est-movimentos")).toContain("brinco");
    expect(campos(pessoa({ areas: ["financeiro"] }), "est-movimentos")).not.toContain("brinco");
    for (const u of [pessoa({ flags: [] }), pessoa({ abas: [], flags: ["verValores"] })]) {
      expect(provedorModulos(u).modelos).toEqual([]);
      expect(campos(u, "fin-compras")).toEqual([]);
      expect(campos(u, "est-saldos")).toContain("saldo");
    }
  });
  it("oculta contas, vínculos bancários, análises salariais e administração sem permissão", () => {
    const u = pessoa({ flags: ["verValores"] });
    for (const p of [
      provedorModulos(u),
      provedorModulos(u, "GASTOS"),
      provedorModulos(pessoa({ abas: ["relatorio"] }), "CONTAS"),
    ]) {
      expect(p.fontes.some((f) => ["fin-contas", "fin-extrato"].includes(f.id))).toBe(false);
      expect(p.fontes.find((f) => f.id === "fin-caixa")?.campos.some((c) => c.id === "conta")).toBe(false);
    }
    expect(campos(u, "adm-acessos")).toEqual([]);
    expect(campos(u, "fin-folha")).toContain("situacao");
    expect(campos(u, "fin-folha")).toContain("devido");
    expect(campos(u, "fin-remuneracoes")).toContain("valor");
    expect(campos(pessoa({ flags: [] }), "fin-remuneracoes")).toEqual([]);
    expect(campos(pessoa(), "fin-folha")).toContain("devido");
  });
  it("rejeita campos ocultos, fontes revogadas, terceiros e sítio inválido antes do banco", async () => {
    const p = provedorModulos(pessoa(), "CONTAS");
    const ctx = contexto();
    for (const q of [
      p.consultar("fin-centros", ctx, ["senhaHash"]),
      p.consultar("fin-centros", contexto(pessoa({ flags: [] })), ["centro"]),
      p.consultar("fin-centros", contexto(pessoa({ id: 9 })), ["centro"]),
      provedorModulos(pessoa(), "GASTOS").consultar("fin-contas", ctx, ["nome"]),
    ])
      await expect(q).rejects.toMatchObject({ status: 403 });
    await expect(p.consultar("fin-centros", { ...ctx, propriedadeId: 0 }, ["centro"])).rejects.toMatchObject({
      status: 422,
    });
    expect(banco.centroCusto.findMany).not.toHaveBeenCalled();
  });
  it("usa o preset real e identifica exceções em separado, sem ler senha ou tokens", async () => {
    const p = provedorModulos(pessoa());
    const papeis = await p.consultar("adm-papeis", contexto(), ["papel", "gerenciarAcessos", "exportar"]);
    expect(papeis.linhas).toContainEqual({ papel: "Contador / BPO", gerenciarAcessos: false, exportar: true });
    banco.usuario.findMany.mockResolvedValue([pessoa({ papel: "contador", abas: [] })]);
    const usuarios = await p.consultar("adm-acessos", contexto(), ["nome", "personalizado"]);
    expect(usuarios.linhas).toEqual([{ nome: "Teste", personalizado: true }]);
    expect(banco.usuario.findMany.mock.calls[0][0].select).not.toHaveProperty("senhaHash");
  });
  it("mostra as ações autorizadas mesmo que as flags da conta dona estejam incompletas", async () => {
    banco.usuario.findMany.mockResolvedValueOnce([
      pessoa({ dono: true, areas: [], abas: [], flags: ["pecuariaSomenteLeitura", "restringirGestao"] }),
      pessoa({
        areas: ["financeiro"],
        abas: ["relatorio"],
        flags: ["verSalarios", "verValores", "enviarAplicacoesTablet"],
      }),
    ]);
    const { linhas } = await provedorModulos(pessoa()).consultar("adm-acessos", contexto(), [
      "financeiro",
      "pecuaria",
      "gerenciarAcessos",
      "verValores",
      "verSalarios",
      "pecuariaSomenteLeitura",
      "restringirGestao",
      "enviarAplicacoesTablet",
      "abas",
    ]);
    expect(linhas).toEqual([
      {
        financeiro: true,
        pecuaria: true,
        gerenciarAcessos: true,
        verValores: true,
        verSalarios: true,
        pecuariaSomenteLeitura: false,
        restringirGestao: false,
        enviarAplicacoesTablet: true,
        abas: null,
      },
      {
        financeiro: true,
        pecuaria: false,
        gerenciarAcessos: false,
        verValores: true,
        verSalarios: false,
        pecuariaSomenteLeitura: false,
        restringirGestao: false,
        enviarAplicacoesTablet: false,
        abas: "Relatórios",
      },
    ]);
  });
});

describe("compras, gastos e custos diretos", () => {
  it("não recorta uma página sem antes sinalizar o excesso ao motor", async () => {
    banco.centroCusto.findMany.mockResolvedValue([
      { nome: "A", ativo: false, _count: { produtos: 2 } },
      { nome: "B", ativo: true, _count: { produtos: 0 } },
    ]);
    const r = await provedorModulos(pessoa()).consultar("fin-centros", { ...contexto(), limite: 1 }, [
      "centro",
      "situacao",
      "produtos",
    ]);
    expect(r.linhas).toEqual([
      { centro: "A", situacao: "Inativo", produtos: 2 },
      { centro: "B", situacao: "Ativo", produtos: 0 },
    ]);
    expect(banco.centroCusto.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 2 }));
  });
  it("elege itens confirmados do sítio, exclui pagamentos, folha, ajustes e inventário", async () => {
    banco.$queryRaw.mockResolvedValue([]);
    const u = pessoa({ flags: ["verValores"] });
    for (const id of ["fin-abc", "fin-compras"]) await provedorModulos(u).consultar(id, contexto(u), []);
    for (const [q] of banco.$queryRaw.mock.calls) {
      expect(q.sql).toContain("o.status = 'CONFIRMADA'");
      expect(q.sql).toContain("COMPRA_ESTOQUE");
      expect(q.sql).toContain("NOT EXISTS");
      expect(q.sql).not.toMatch(/INVENTARIO_INICIAL|AJUSTE_ESTOQUE|Liquidacao/);
      expect(q.values).toContain(2);
      expect(q.values).toContain("2026-12-01");
      expect(q.values).toContain("2026-12-31");
    }
  });
  const grupo = (item: string, valor: number) => ({ chave: item, item, valor: D(valor), quantidade: 1 });
  it("curva ABC usa centavos, desempate estável e o acumulado anterior para o item de fronteira", () => {
    const r = curvaABC([grupo("D", 1), grupo("C", 10), grupo("A", 79), grupo("B", 10)]);
    expect(r.map((i) => [i.item, i.acumulado, i.classe])).toEqual([
      ["A", 79, "A"],
      ["B", 89, "A"],
      ["C", 99, "B"],
      ["D", 100, "C"],
    ]);
    const limiares = curvaABC([grupo("X", 0.08), grupo("Y", 0.01), grupo("Z", 0.01)], 80, 90);
    expect(limiares.map((i) => i.classe)).toEqual(["A", "B", "C"]);
    expect(curvaABC([grupo("X", 0)])[0]).toMatchObject({ parcela: null, acumulado: null, classe: null });
    expect(() => curvaABC([], 90, 70)).toThrow();
  });
  it("preserva zero e ausência de destino ou valor", () => {
    expect(custoDireto(D(0), "Leite")).toEqual({ cobertura: "Identificado", custo: 0 });
    expect(custoDireto(null, "Leite").custo).toBeNull();
    expect(custoDireto(D(25), null).custo).toBeNull();
  });
  it("distingue estoque único de sítio do consumo e não repete um movimento por partida", async () => {
    banco.movimentoEstoque.findMany.mockResolvedValue([
      {
        seq: 8,
        data: new Date("2026-12-01"),
        tipo: "SAIDA",
        origem: "SANIDADE",
        quantidade: D(2),
        valorTotal: D(12),
        produto: { nome: "Insumo", unidade: "DOSE" },
        centroCusto: { nome: "Leite" },
        estoqueUnico: true,
        createdAt: new Date("2026-12-01"),
        aplicacaoProduto: { status: "VALIDO", propriedadeId: 2, animalId: "a", animal: { brinco: "114" } },
        alocacaoPartidaEstoques: [{ partida: { codigo: "A" } }, { partida: { codigo: "B" } }],
      },
    ]);
    const r = await provedorModulos(pessoa()).consultar("cus-consumos", contexto(), [
      "quantidade",
      "custo",
      "partidas",
    ]);
    expect(r.linhas).toEqual([{ animalId: "a", data: "2026-12-01", quantidade: 2, custo: 12, partidas: "A, B" }]);
    const { where } = banco.movimentoEstoque.findMany.mock.calls[0][0];
    expect(where).toMatchObject({ status: "CONFIRMADO", reversaoDeId: null, revertidoPor: null });
    expect(where.AND).toContainEqual({ propriedadeId: 2 });
    expect(where.AND).toContainEqual({ NOT: { estoqueUnico: true, baixaManual: { isNot: null } } });
  });
});

describe("valores e reconciliação nas consultas de caixa", () => {
  it("aplica os centavos do estorno na categoria e centro da parcela original e ignora transferências", async () => {
    const movimento = (
      id: string,
      seq: number,
      valor: number,
      tipo: string,
      status: string,
      reversaoDeId: string | null,
    ) => ({ id, seq, valorTotal: D(valor), tipo, status, reversaoDeId });
    const transacoes = [
      movimento("a", 1, 50, "PAGAMENTO", "CONFIRMADA", null),
      movimento("b", 2, 50, "PAGAMENTO", "REVERTIDA", null),
      movimento("c", 3, 50, "REVERSAO", "CONFIRMADA", "b"),
      movimento("d", 4, 80, "TRANSFERENCIA", "CONFIRMADA", null),
    ];
    const operacao = {
      numero: 4,
      transacoes,
      valorTotal: D(100),
      itens: [33.34, 33.33, 33.33].map((v, i) => ({
        categoriaId: String(i),
        categoriaNome: "Categoria " + i,
        centroCustoId: String(i),
        centroCustoNome: "Centro " + i,
        ordem: i + 1,
        valorTotal: D(v),
      })),
    };
    banco.transacaoFinanceira.findMany.mockResolvedValue(
      transacoes.map((t) => ({
        ...t,
        operacao,
        propriedade: { modoFinanceiro: "CONTAS" },
        data: new Date("2026-12-03"),
        documentos: [],
        reversaoDe: t.tipo === "REVERSAO" ? { tipo: "PAGAMENTO" } : null,
        movimentos: [
          {
            id: "m-" + t.id,
            direcao: t.tipo === "REVERSAO" ? "ENTRADA" : "SAIDA",
            valor: t.valorTotal,
            conta: { nome: "Conta", propriedadeId: 2, propriedade: { modoFinanceiro: "CONTAS" } },
          },
        ],
      })),
    );
    const r = await provedorModulos(pessoa(), "CONTAS").consultar("fin-caixa", contexto(), [
      "valor",
      "categoria",
      "centro",
      "resultado",
      "numero",
    ]);
    expect(r.linhas).toHaveLength(9);
    for (const i of [0, 1, 2]) {
      const linhas = r.linhas.filter((l) => l.categoria === "Categoria " + i && l.centro === "Centro " + i);
      expect(linhas.map((l) => l.numero)).toEqual(["#1", "#2", "#3"]);
      expect(linhas[1].valor).toBe(-Number(linhas[2].valor));
    }
    expect(r.linhas.reduce((s, l) => s.plus(Number(l.resultado)), D(0)).toFixed(2)).toBe("-50.00");
  });
  it("calcula a situação individual da folha ignorando baixas revogadas, sem expor valores no modo restrito", async () => {
    const baixa = (valor: number, status = "CONFIRMADA", revogadoEm: Date | null = null) => ({
      valor: D(valor),
      revogadoEm,
      transacao: { status, data: new Date("2026-12-05") },
    });
    banco.itemFolhaSalarial.findMany.mockResolvedValue([
      {
        nome: "Colaborador",
        funcao: "Operador",
        valorDevido: D(100),
        folha: { competencia: new Date("2026-12-01"), operacaoId: "a", operacao: { numero: 4 } },
        liquidacoes: [baixa(30), baixa(60, "REVERTIDA"), baixa(20, "CONFIRMADA", new Date())],
        compromisso: {
          seq: 19,
          status: "PARCIAL",
          operacaoId: "b",
          dataVencimento: new Date("2027-01-05"),
          liquidacoes: [baixa(10)],
        },
      },
    ]);
    const r = await provedorModulos(pessoa()).consultar("fin-folha", contexto(), [
      "situacao",
      "adotado",
      "devido",
      "pago",
      "aberto",
    ]);
    expect(r.linhas).toEqual([{ situacao: "Parcial", adotado: true, devido: 100, pago: 40, aberto: 60 }]);
    const u = pessoa({ flags: [] });
    const leitura = await provedorModulos(u).consultar("fin-folha", contexto(u), ["nome", "situacao"]);
    expect(leitura.linhas).toEqual([{ nome: "Colaborador", situacao: "Parcial" }]);
    await expect(provedorModulos(u).consultar("fin-folha", contexto(u), ["devido"])).rejects.toMatchObject({
      status: 403,
    });
  });
  it("encerra a remuneração na saída e preserva versões com fim anterior ou vínculo ainda aberto", async () => {
    const versao = (fim: string | null, saida: string | null) => ({
      vinculo: { funcionario: { nome: "Pessoa" }, saida: saida && new Date(saida) },
      fim: fim && new Date(fim),
    });
    banco.remuneracaoFuncionario.findMany.mockResolvedValueOnce([
      versao(null, "2026-12-20"),
      versao("2026-12-12", "2026-12-20"),
      versao(null, null),
    ]);
    const { linhas } = await provedorModulos(pessoa()).consultar("fin-remuneracoes", contexto(), ["fim"]);
    expect(linhas).toEqual([{ fim: "2026-12-20" }, { fim: "2026-12-12" }, { fim: null }]);
    expect(banco.remuneracaoFuncionario.findMany.mock.calls[0][0].where.vinculo).toMatchObject({
      propriedadeId: 2,
      admissao: { lte: new Date("2026-12-31") },
      OR: [{ saida: null }, { saida: { gte: new Date("2026-12-01") } }],
    });
  });
  it("limita as pendências às adesões atuais sem item na mesma competência, antes de paginar", async () => {
    banco.$queryRaw.mockResolvedValueOnce([
      {
        nome: "Pessoa",
        funcao: null,
        motivo: "VIGENCIA_PARCIAL",
        competencia: new Date("2026-12-01"),
        vencimento: new Date("2027-01-05"),
      },
    ]);
    const { linhas } = await provedorModulos(pessoa()).consultar(
      "fin-pendencias-folha",
      {
        ...contexto(),
        inicio: "2026-12-14",
      },
      ["nome", "competencia", "vencimento", "motivo"],
    );
    expect(linhas).toEqual([
      {
        nome: "Pessoa",
        motivo: "Vigência parcial",
        competencia: "2026-12-01",
        vencimento: "2027-01-05",
      },
    ]);
    const [q] = banco.$queryRaw.mock.calls[0];
    expect(q.sql).toContain("cfg.habilitada");
    expect(q.sql).toContain("ORDER BY r.vigencia DESC LIMIT 1");
    expect(q.sql).toContain("NOT EXISTS");
    expect(q.sql).toContain(
      'i."vinculoId" = v.id AND f."propriedadeId" = p.id AND f.competencia = pend.competencia',
    );
    expect(q.values).toMatchObject([
      2,
      "2026-12-01",
      "2026-12-31",
      expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      101,
    ]);
    const u = pessoa({ flags: [] });
    await expect(
      provedorModulos(u).consultar("fin-pendencias-folha", contexto(u), ["motivo"]),
    ).rejects.toMatchObject({ status: 403 });
    expect(banco.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("cadastros bancários e balanço em Gastos", () => {
  it("oferece o modelo 1007 somente a quem vê o cadastro de contas correntes, sem saldos ou caixas", () => {
    const modelo = provedorModulos(pessoa(), "CONTAS").modelos.find((m) => m.id === 1007);
    expect(modelo).toMatchObject({
      nome: "Contas correntes cadastradas",
      fonte: "fin-contas",
      campos: ["nome", "tipo", "tipoBanco", "instituicao", "numero", "agencia"],
      filtros: [
        { campo: "tipo", op: "igual", valor: "Banco" },
        { campo: "tipoBanco", op: "igual", valor: "Corrente" },
      ],
    });
    for (const p of [
      provedorModulos(pessoa(), "GASTOS"),
      provedorModulos(pessoa()),
      provedorModulos(pessoa({ flags: [] }), "CONTAS"),
      provedorModulos(pessoa({ abas: ["caixinha", "relatorio"] }), "CONTAS"),
      provedorModulos(pessoa({ abas: ["cadastros", "relatorio"] }), "CONTAS"),
      provedorModulos(pessoa({ abas: ["cadastros", "caixinha"] }), "CONTAS"),
    ])
      expect(p.modelos.some((m) => m.id === 1007)).toBe(false);
  });
  it("aplica os dois filtros de contas no motor e conserva zeros à esquerda no número e na agência", async () => {
    const p = provedorModulos(pessoa(), "CONTAS");
    const m = p.modelos.find((m) => m.id === 1007)!;
    const corrente = {
      nome: "Conta do sítio",
      tipo: "BANCO",
      tipoBancario: "CORRENTE",
      instituicao: "Banco do campo",
      numeroConta: "00100",
      agencia: "0001",
      saldoAbertura: D(50),
      ativo: true,
    };
    banco.$transaction.mockImplementationOnce((callback) => callback(banco));
    banco.movimentoConta.groupBy.mockResolvedValueOnce([]);
    banco.$queryRaw.mockResolvedValueOnce([]);
    banco.contaFinanceira.findMany.mockResolvedValueOnce([
      { ...corrente, id: "corrente" },
      { ...corrente, id: "caixa", tipo: "CAIXA" },
      { ...corrente, id: "poupanca", tipoBancario: "POUPANCA" },
      { ...corrente, id: "pagamento", tipoBancario: "PAGAMENTO" },
      { ...corrente, id: "sem-tipo", tipoBancario: null },
    ]);
    const [tabela] = await executar(
      {
        versao: 1,
        nome: m.nome,
        descricao: m.descricao,
        inicio: contexto().inicio,
        fim: contexto().fim,
        secoes: [
          {
            fonte: m.fonte,
            colunas: m.campos.map((campo) => ({ campo, fonte: m.fonte })),
            filtros: m.filtros!.map((f) => ({ indice: m.campos.indexOf(f.campo), op: f.op, valor: f.valor })),
          },
        ],
      },
      criarCatalogo([p]),
      contexto(),
    );
    expect(tabela.linhas).toEqual([["Conta do sítio", "Banco", "Corrente", "Banco do campo", "00100", "0001"]]);
    expect(banco.contaFinanceira.findMany.mock.calls[0][0].where).toMatchObject({
      propriedadeId: 2,
      propriedade: { modoFinanceiro: "CONTAS" },
    });
  });
  it("oculta o Balanço sem modo Gastos, caixinha, relatorio ou valores e impede consultar contas em Gastos", async () => {
    for (const p of [
      provedorModulos(pessoa()),
      provedorModulos(pessoa(), "CONTAS"),
      provedorModulos(pessoa({ flags: [] }), "GASTOS"),
      provedorModulos(pessoa({ abas: ["relatorio"] }), "GASTOS"),
      provedorModulos(pessoa({ abas: ["caixinha"] }), "GASTOS"),
    ]) {
      expect(p.fontes.some((f) => f.id === "fin-balanco")).toBe(false);
      await expect(p.consultar("fin-balanco", contexto(), ["bancoReferencia"])).rejects.toMatchObject({
        status: 403,
      });
    }
    const gastos = provedorModulos(pessoa(), "GASTOS");
    expect(gastos.fontes.find((f) => f.id === "fin-balanco")?.campos.map((c) => c.id)).toContain(
      "bancoReferencia",
    );
    for (const campo of ["conta", "contaId", "agencia", "titular", "numero"]) {
      await expect(gastos.consultar("fin-balanco", contexto(), [campo])).rejects.toMatchObject({ status: 403 });
    }
    expect(banco.$transaction).not.toHaveBeenCalled();
  });
  it("usa só o banco do lançamento original e conserva o sinal do estorno", async () => {
    banco.$transaction.mockImplementationOnce((callback) => callback(banco));
    banco.propriedade.findMany.mockResolvedValueOnce([{ id: 2, modoFinanceiro: "GASTOS" }]);
    const origem = {
      seq: 1,
      data: new Date("2026-12-12"),
      tipo: "PAGAMENTO",
      status: "REVERTIDA",
      valorTotal: D(24),
      propriedadeId: 2,
      bancoReferencia: "Banco A",
      liquidacoes: [],
      operacao: null,
    };
    banco.transacaoFinanceira.findMany.mockResolvedValueOnce([
      origem,
      { ...origem, seq: 2, tipo: "REVERSAO", status: "CONFIRMADA", bancoReferencia: null, reversaoDe: origem },
    ]);
    const resposta = await provedorModulos(pessoa(), "GASTOS").consultar("fin-balanco", contexto(), [
      "bancoReferencia",
      "resultado",
      "estorno",
    ]);
    expect(resposta.linhas).toEqual([
      { bancoReferencia: "Banco A", resultado: -24, estorno: false },
      { bancoReferencia: "Banco A", resultado: 24, estorno: true },
    ]);
    expect(banco.transacaoFinanceira.findMany.mock.calls[0][0].where).toMatchObject({
      propriedadeId: 2,
      propriedade: { modoFinanceiro: "GASTOS" },
    });
  });
});

describe("reposição e rastreio do estoque", () => {
  const saldo = {
    saldoDisponivel: 6,
    saldoParaContagem: 12,
    saldoVencido: 4,
    saldoValidadeDesconhecida: 2,
    controlePorCaixa: false,
    permiteFracionamento: true,
    rotuloRetirada: null,
    fatorCaixa: null,
    temMovimentacao: true,
    minimoEstoque: 5,
    avisoReposicao: 8,
  };
  it("usa o disponível e diferencia a faixa de aviso da falta de uma caixa ou de estoque", () => {
    expect(reposicao(saldo, 12)).toEqual({
      reposicao: "Próximo do mínimo",
      repor: false,
      consumo30Dias: 12,
      coberturaDias: 15,
    });
    expect(reposicao({ ...saldo, saldoDisponivel: 5 }, 0)).toMatchObject({
      reposicao: "No mínimo",
      repor: true,
      coberturaDias: null,
    });
    expect(reposicao({ ...saldo, saldoDisponivel: 2 }, 0).reposicao).toBe("Abaixo do mínimo");
    const semSaldo = {
      ...saldo,
      saldoDisponivel: 0,
      controlePorCaixa: true,
      permiteFracionamento: false,
      fatorCaixa: "10",
    };
    expect(reposicao(semSaldo, 7)).toMatchObject({
      reposicao: "Sem caixa inteira",
      repor: true,
      coberturaDias: null,
    });
    expect(reposicao({ ...semSaldo, saldoParaContagem: 6 }, 7).reposicao).toBe("Sem saldo");
    expect(reposicao({ ...semSaldo, saldoParaContagem: -1 }, 7).reposicao).toBe("Saldo negativo");
    expect(reposicao({ ...semSaldo, saldoParaContagem: 0, temMovimentacao: false }, 0)).toMatchObject({
      repor: false,
      reposicao: "Sem movimentação",
    });
  });
  it("soma em lote os 30 dias corridos de consumo sem vendas e respeita o modo físico", async () => {
    for (const modo of ["UNICO", "POR_SITIO"]) {
      banco.$queryRaw.mockResolvedValueOnce([{ modo }]);
      banco.movimentoEstoque.groupBy.mockResolvedValueOnce([{ produtoId: "p", _sum: { quantidade: D(4.5) } }]);
      expect((await consumoRecente(2, ["p", "q"])).get("p")).toEqual(4.5);
      const { where } = banco.movimentoEstoque.groupBy.mock.lastCall![0];
      expect(where).toMatchObject({
        tipo: "SAIDA",
        status: "CONFIRMADO",
        reversaoDeId: null,
        produtoId: { in: ["p", "q"] },
      });
      expect(where.AND).toContainEqual(modo === "UNICO" ? { estoqueUnico: true } : { propriedadeId: 2 });
      expect(where.AND).toContainEqual({ OR: [{ operacaoId: null }, { operacao: { tipo: { not: "VENDA" } } }] });
      expect(where.data.lte.getTime() - where.data.gte.getTime()).toBe(29 * 86400000);
    }
  });
  it("conta cada alocação pela quantidade da partida e separa a baixa manual sem sítio do fato", async () => {
    const u = pessoa({ areas: ["pecuaria"], flags: [] });
    const p = provedorModulos(u);
    const movimentoEstoque = {
      data: new Date("2026-12-12"),
      seq: 7,
      quantidade: D(8),
      produto: { nome: "A", unidade: "KG" },
      tipo: "SAIDA",
    };
    banco.alocacaoPartidaEstoque.findMany.mockResolvedValueOnce(
      [2, 6].map((v) => ({ movimentoEstoque, partida: { codigo: String(v) }, quantidade: D(v) })),
    );
    const r = await p.consultar("est-alocacoes", contexto(u), ["quantidade"]);
    expect(r.linhas.map((l) => l.quantidade)).toEqual([2, 6]);
    expect(banco.alocacaoPartidaEstoque.findMany.mock.calls[0][0].where.movimentoEstoque.AND).toContainEqual({
      propriedadeId: 2,
    });
    banco.baixaManualEstoque.findMany.mockResolvedValueOnce([]);
    await p.consultar("est-baixas-fazenda", contexto(u), ["centro", "quantidade"]);
    expect(banco.baixaManualEstoque.findMany.mock.calls[0][0].where.movimento).toMatchObject({
      estoqueUnico: true,
      status: "CONFIRMADO",
    });
    await expect(p.consultar("est-baixas-fazenda", contexto(u), ["valor"])).rejects.toMatchObject({ status: 403 });
  });
});

describe("composição comercial e cancelamentos", () => {
  it("conserva o desconto gravado e isola o item de logística sem ratear o frete", () => {
    const dados = {
      versao: 1,
      descontoComercial: "3.00",
      logistica: { valor: "1.20", descricao: "Frete" },
      itens: [
        { ordem: 1, bruto: "10.00", desconto: "3.00", elegivel: true },
        { ordem: 2, bruto: "6.00", desconto: "0.00", elegivel: false },
      ],
    };
    expect(composicaoOperacao(dados)).toEqual({ desconto: 3, logistica: 1.2, descricaoLogistica: "Frete" });
    expect(composicaoItem(dados, 1)).toEqual({ bruto: 10, desconto: 3, elegivel: true, logistica: false });
    expect(composicaoItem(dados, 2)).toEqual({ bruto: 6, desconto: 0, elegivel: false, logistica: false });
    expect(composicaoItem(dados, 3)).toEqual({ bruto: null, desconto: null, elegivel: null, logistica: true });
    expect(composicaoItem(null, 1)).toEqual({ bruto: null, desconto: null, elegivel: null, logistica: null });
  });
  it("mantém cancelamentos fora do valor contratado e filtra pelo mesmo sítio e acesso salarial", async () => {
    const u = pessoa({ flags: ["verValores"] });
    banco.operacao.findMany.mockResolvedValue([]);
    for (const fonte of ["fin-operacoes", "fin-cancelamentos"]) {
      await provedorModulos(u).consultar(fonte, contexto(u), ["situacao", "valor"]);
      const { where } = banco.operacao.findMany.mock.lastCall![0];
      expect(where).toMatchObject({
        propriedadeId: 2,
        status: fonte === "fin-operacoes" ? "CONFIRMADA" : "CANCELADA",
      });
      expect(where.AND[0]).toHaveProperty("compromissos.none.itensFolha");
    }
  });
});
