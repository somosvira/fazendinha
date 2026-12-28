import { describe, expect, it } from "vitest";
import { destinoAcessivel, destinoComFoco, destinoDoAviso, montarAvisos, moeda, podeReceber, podeVerTipo, type Destinatario, type Fato } from "./mensagens.js";
import { PAPEIS } from "../auth/papeis.js";

const marco: Destinatario = { id: 1, dono: true, areas: [], flags: [], desligadas: [] };
const fato = (n: number, extra: Partial<Fato> = {}): Fato => ({
  chave: `auditoria:${n}`, tipo: "financeiro", autorId: 7, autorNome: "João",
  titulo: `Compra · ${moeda(100 * n)}`, corpo: `João lançou a operação #${n}`, url: `/financeiro/operacoes/${n}`, ...extra,
});

describe("quem recebe o aviso", () => {
  it("não avisa a pessoa do que ela mesma lançou", () => {
    expect(podeReceber(marco, fato(1))).toBe(true);
    expect(podeReceber(marco, fato(1, { autorId: 1 }))).toBe(false);
  });

  it("valores do financeiro só para quem tem o financeiro e vê valores", () => {
    const semValores = { id: 2, dono: false, areas: ["financeiro"], flags: [], desligadas: [] };
    const comValores = { ...semValores, flags: ["verValores"] };
    const pecuaria = { id: 3, dono: false, areas: ["pecuaria"], flags: ["verValores"], desligadas: [] };
    expect(podeReceber(semValores, fato(1))).toBe(false);
    expect(podeReceber(comValores, fato(1))).toBe(true);
    expect(podeReceber(pecuaria, fato(1))).toBe(false);
    expect(podeReceber(pecuaria, fato(1, { tipo: "estoque" }))).toBe(true);
  });

  it("respeita o tipo de aviso desligado", () => {
    expect(podeReceber({ ...marco, desligadas: ["estoque"] }, fato(1, { tipo: "estoque" }))).toBe(false);
    expect(podeReceber({ ...marco, desligadas: ["estoque"] }, fato(1))).toBe(true);
  });
});

it("abre um avulso no sítio certo conforme as abas da pessoa", () => {
  const f = fato(1, { avulsoGastos: { id: "abc", propriedadeId: 5, permiteBalanco: true } });
  expect(destinoDoAviso(f, { dono: false, abas: ["lancar", "caixinha"] })?.url).toBe("/financeiro/operacoes?visao=avulsos&transacao=abc&propriedadeId=5");
  expect(destinoDoAviso(f, { dono: false, abas: ["caixinha"] })?.url).toBe("/financeiro/balanco?lancamento=abc&propriedadeId=5");
  expect(destinoDoAviso(f, { dono: false, abas: [] })).toBeNull();
  expect(destinoDoAviso({ ...f, avulsoGastos: { ...f.avulsoGastos!, permiteBalanco: false } }, { dono: false, abas: ["caixinha"] })).toBeNull();
});

describe("rajadas", () => {
  it("escolhe o estoque no resumo e só mantém o sítio se os excedentes forem do mesmo local", () => {
    const lista = (ultimo: number) => montarAvisos([1, 1, 1, 1, 2, ultimo].map((id, i) =>
      fato(i, { tipo: "estoque", autorId: 100 + i, url: "/estoque/produtos/p?propriedadeId=" + id })));
    expect(lista(2).at(-1)?.url).toBe("/estoque?propriedadeId=2");
    expect(lista(1).at(-1)?.url).toBe("/estoque");
  });

  it("até dois lançamentos saem um a um", () => {
    expect(montarAvisos([fato(1), fato(2)]).map((a) => a.titulo)).toEqual(["Compra · R$ 100,00", "Compra · R$ 200,00"]);
  });

  it("três ou mais do mesmo autor viram um aviso só", () => {
    const [aviso, ...resto] = montarAvisos([1, 2, 3, 4].map((n) => fato(n)));
    expect(resto).toEqual([]);
    expect(aviso).toMatchObject({ titulo: "4 lançamentos no financeiro", url: "/financeiro/operacoes" });
    expect(aviso.corpo).toBe("João lançou: Compra · R$ 100,00, Compra · R$ 200,00, Compra · R$ 300,00 e mais 1");
  });

  it("mantém a visão de avulsos e o sítio nos avisos agrupados", () => {
    const fatos = [1, 2, 3].map(i => fato(i, { avulsoGastos: { id: String(i), propriedadeId: 4, permiteBalanco: true } }));
    const avisos = (aba: string) => montarAvisos(fatos.map(f => destinoDoAviso(f, { dono: false, abas: [aba] })!));
    expect(avisos("lancar")[0].url).toBe("/financeiro/operacoes?visao=avulsos&propriedadeId=4");
    expect(avisos("caixinha")[0].url).toBe("/financeiro/balanco?propriedadeId=4");
  });

  it("autores diferentes não se misturam", () => {
    const avisos = montarAvisos([fato(1), fato(2), fato(3, { autorId: 8, autorNome: "Ana" })]);
    expect(avisos).toHaveLength(3);
  });

  it("produtos abaixo do mínimo se juntam", () => {
    const minimo = (n: number, nome: string): Fato => ({ chave: `minimo:${n}`, tipo: "estoqueMinimo", autorId: null, autorNome: null, titulo: `Acabando: ${nome}`, corpo: "", url: `/estoque/produtos/${n}` });
    expect(montarAvisos([minimo(1, "Ração"), minimo(2, "Sal"), minimo(3, "Ureia")])).toEqual([
      { titulo: "3 produtos abaixo do mínimo", corpo: "Ração, Sal, Ureia", url: "/estoque", tag: "grupo:minimo:1", tipo: "estoqueMinimo" },
    ]);
  });

  it("limita a cinco avisos por rodada", () => {
    const fatos = [1, 2, 3, 4, 5, 6, 7].map((n) => fato(n, { autorId: 100 + n, autorNome: `P${n}` }));
    const avisos = montarAvisos(fatos);
    expect(avisos).toHaveLength(5);
    expect(avisos[4].titulo).toBe("Mais 3 avisos");
  });
});

describe("destino por permissão", () => {
  const url = "/financeiro/operacoes/abc?propriedadeId=5&foco=operacao";
  const destino = (rota: string, ...abas: string[]) => destinoAcessivel({ tipo: "financeiro", url: rota }, { dono: false, abas });
  it("o gestor consulta a visão geral no sítio de origem e quem tem operações mantém o foco", () => {
    expect(destino(url, ...PAPEIS.gestor.abas)).toBe("/financeiro?propriedadeId=5");
    expect(destino(url, "lancar")).toBe(url);
    expect(destinoAcessivel({ tipo: "financeiro", url }, { dono: true, abas: [] })).toBe(url);
    expect(destino(url, "gastos")).toBe("/financeiro/compromissos?propriedadeId=5");
    expect(destino(url, "caixinha")).toBe("/financeiro/contas?propriedadeId=5");
    expect(destino(url, "relatorio")).toBe("/financeiro/relatorios?propriedadeId=5");
    expect(destino(url)).toBeNull();
  });
  it("mantém o vínculo do avulso autorizado e evita um resumo financeiro sem acesso à visão geral", () => {
    const balanco = "/financeiro/balanco?lancamento=abc&propriedadeId=2";
    expect(destino(balanco, "caixinha")).toBe(balanco);
    expect(destino(balanco, "dashboard")).toBe("/financeiro?propriedadeId=2");
    expect(destino("/financeiro?propriedadeId=3", "lancar")).toBe("/financeiro/operacoes?propriedadeId=3");
    expect(destino("/financeiro/contas?propriedadeId=4", "dashboard")).toBe("/financeiro?propriedadeId=4");
  });
});

describe("tipo do aviso na caixa", () => {
  it("cada aviso leva o tipo do fato; o resumo dos excedentes fica com o mais restrito", () => {
    const fatos = [
      fato(1, { tipo: "estoque", autorId: 1 }),
      fato(2, { tipo: "estoque", autorId: 2 }),
      fato(3, { tipo: "estoque", autorId: 3 }),
      fato(4, { tipo: "estoque", autorId: 4 }),
      fato(5, { tipo: "financeiro", autorId: 5 }),
      fato(6, { tipo: "estoque", autorId: 6 }),
    ];
    const avisos = montarAvisos(fatos);
    expect(avisos.slice(0, 4).map((a) => a.tipo)).toEqual(["estoque", "estoque", "estoque", "estoque"]);
    expect(avisos.at(-1)).toMatchObject({ titulo: "Mais 2 avisos", tipo: "financeiro" });
  });

  it("valores do financeiro só para quem vê valores", () => {
    expect(podeVerTipo({ dono: false, areas: ["financeiro"], flags: ["verValores"] }, "financeiro")).toBe(true);
    expect(podeVerTipo({ dono: false, areas: ["financeiro"], flags: [] }, "financeiro")).toBe(false);
    expect(podeVerTipo({ dono: false, areas: ["financeiro"], flags: [] }, "estoque")).toBe(true);
    expect(podeVerTipo({ dono: false, areas: [], flags: [] }, "estoqueMinimo")).toBe(false);
  });
});

it("abre a tela do aviso com o item em foco", () => {
  expect(destinoComFoco("/financeiro/operacoes/abc", "compromisso-9")).toBe("/financeiro/operacoes/abc?foco=compromisso-9");
  expect(destinoComFoco("/estoque/produtos/p1", "movimento-3", { aba: "movimentos" })).toBe("/estoque/produtos/p1?aba=movimentos&foco=movimento-3");
});

it("não mistura sítios numa rajada e preserva o escopo na lista de destino", () => {
  const fatos = [1, 1, 1, 2].map((id, i) => fato(i, {
    url: destinoComFoco(`/financeiro/operacoes/${i}`, "operacao", { propriedadeId: String(id) }),
  }));
  expect(montarAvisos(fatos).map(a => a.url)).toEqual([
    "/financeiro/operacoes?propriedadeId=1",
    "/financeiro/operacoes/3?propriedadeId=2&foco=operacao",
  ]);
});
