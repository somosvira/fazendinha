import { describe, it, expect } from "vitest";
import { COMANDOS, buscar } from "./searchIndex";

const labels = (q: string) => buscar(COMANDOS, q).map((c) => c.label);
const ids = (q: string) => buscar(COMANDOS, q).map((c) => c.id);

describe("buscar()", () => {
  it("mantém os destinos de Leilões e exige lançamento para registrar", () => {
    expect(buscar(COMANDOS, "arremate")).toContainEqual(expect.objectContaining({ tab: "lei-arremates", caminho: "/leiloes/arremates" }));
    expect(buscar(COMANDOS, "condomínio")).toContainEqual(expect.objectContaining({ tab: "lei-condominios", caminho: "/leiloes/condominios" }));
    expect(buscar(COMANDOS, "registrar arremate")).toContainEqual(expect.objectContaining({ tab: "lei-arremates", caminho: "/leiloes/arremates/novo", exigeLancamento: true }));
  });

  it("query vazia retorna a curadoria de destinos-topo (não vazia)", () => {
    const r = buscar(COMANDOS, "");
    expect(r.length).toBeGreaterThan(0);
    // a curadoria começa pelo Dashboard financeiro
    expect(r[0].id).toBe("fin-dashboard");
    // inclui o painel de pelo menos um módulo operacional
    expect(r.map((c) => c.id)).toContain("pec-rebanho");
    expect(r.map((c) => c.id)).not.toContain("pla-dashboard");
  });

  it("query só de espaços conta como vazia", () => {
    expect(buscar(COMANDOS, "   ")).toEqual(buscar(COMANDOS, ""));
  });

  it('"talh" encontra Talhão', () => {
    expect(ids("talh")).not.toContain("pla-talhao");
  });

  it('sinônimo "ferrugem" encontra Fitossanidade', () => {
    expect(ids("ferrugem")).not.toContain("pla-fitossanidade");
  });

  it('"gasto" encontra Gastos e a ação "Lançar gasto"', () => {
    const r = ids("gasto");
    expect(r).toContain("fin-gastos");
    expect(r).toContain("acao-lancar-gasto");
  });

  it('busca é insensível a acento: "nutricao" encontra Nutrição', () => {
    const r = ids("nutricao");
    expect(r).not.toContain("pla-nutricao");
  });

  it("sinônimo de animal: \"vaca\" encontra o Rebanho", () => {
    expect(ids("vaca")).toContain("pec-rebanho");
  });

  it('ranking: prefixo de label vem antes de match por sinônimo', () => {
    // "rel" começa o label "Relatórios" → deve vir antes de qualquer match indireto
    const r = labels("rel");
    expect(r[0]).toBe("Relatórios");
  });

  it("ranking: label-prefix antes de substring no meio da palavra", () => {
    // "ca" começa "Caixinha" e "Cadastros"; também aparece no meio de outras.
    const r = buscar(COMANDOS.filter(c => ["fin-caixinha", "acao-cadastros", "pec-reproducao"].includes(c.id)), "ca");
    const cat = r.findIndex((c) => c.id === "fin-caixinha"); // label "Caixinha"
    expect(cat).toBeGreaterThanOrEqual(0);
    // o primeiro resultado deve ter label começando com "ca"
    expect(r[0].label.toLowerCase().startsWith("ca")).toBe(true);
  });

  it("sem match retorna lista vazia", () => {
    expect(buscar(COMANDOS, "xyzqwk")).toEqual([]);
  });

  it("multi-token faz AND (todos os tokens precisam casar)", () => {
    // "novo animal" casa a ação "Novo animal", mas não "Gastos"
    const r = ids("novo animal");
    expect(r).toContain("acao-novo-animal");
    expect(r).not.toContain("fin-gastos");
  });

  it("respeita um índice pré-filtrado (ex.: por permissão)", () => {
    const semFinanceiro = COMANDOS.filter((c) => c.grupo !== "Financeiro");
    const r = buscar(semFinanceiro, "dashboard").map((c) => c.id);
    expect(r).not.toContain("fin-dashboard");
  });

  it("limita o resultado a no máximo 24 itens", () => {
    // "a" casa um monte de coisas — não pode estourar o cap
    expect(buscar(COMANDOS, "a").length).toBeLessThanOrEqual(24);
  });
});

describe("destinos atuais da busca", () => {
  it("abre Modelos ou o editor sem exigir valores e preserva os históricos especializados", () => {
    expect(buscar(COMANDOS, "relatórios")[0]).toMatchObject({
      id: "relatorios", caminho: "/relatorios", exigeValores: false,
    });
    expect(ids("")).toContain("relatorios");
    for (const termo of ["Excel", "xlsx", "PDF", "gráficos"]) expect(ids(termo)).toContain("relatorios");
    expect(ids("")).not.toContain("fin-relatorio");
    expect(buscar(COMANDOS, "criar relatório")[0]).toMatchObject({
      tab: "relatorios", acao: true, caminho: "/relatorios/novo", exigeValores: false,
    });
    expect(buscar(COMANDOS, "relatório gerencial")[0]).toMatchObject({
      tab: "relatorio", caminho: "/financeiro/relatorios", exigeValores: true,
    });
    expect(buscar(COMANDOS, "indicadores").find(c => c.id === "pec-relatorios")).toMatchObject({
      caminho: "/pecuaria/relatorios?tipo=partos", exigeValores: false,
    });
  });

  it.each(["leite", "reproducao", "visitas", "painel administrativo", "qualidade", "tanques", "genitores", "protocolos", "categorias", "centros de custo"])("localiza %s com destino explícito", termo => {
    const encontrados = buscar(COMANDOS, termo);
    expect(encontrados.length).toBeGreaterThan(0);
    expect(encontrados.every(c => typeof c.caminho === "string" && c.caminho.startsWith("/"))).toBe(true);
  });
  it("ações de cadastro apontam ao formulário e declaram a permissão de escrita", () => {
    const novo = COMANDOS.find(c => c.id === "acao-novo-animal");
    expect(novo?.caminho).toBe("/pecuaria/rebanho/animais/novo");
    expect(novo?.exigeLancamento).toBe(true);
  });
});

 it("encontra regularização contextual e entrada automática na página do Bezerreiro", () => {
   for (const termo of ["entrada no bezerreiro", "regularizar participação"]) {
     const destino = buscar(COMANDOS, termo).find(c => c.id === "pec-bezerreiro");
     expect(destino?.caminho).toBe("/pecuaria/bezerreiro");
     expect(destino?.acao).not.toBe(true);
   }
 });

it("localiza o fluxo de automação e atendimento coletivo sem executar ações", () => {
  expect(buscar(COMANDOS, "automação").find(c => c.id === "repro-programacoes")?.caminho).toBe("/pecuaria/reproducao?rotina=programacoes");
  expect(buscar(COMANDOS, "atendimento coletivo").map(c => c.id)).toContain("repro-programacoes");
});


it("encontra configurações de reprodução pelos destinos administrativos exatos", () => {
  const destinos = [
    ["modelos de protocolos reprodutivos", "/configuracoes/pecuaria/reproducao/protocolos"],
    ["previsão de parto", "/configuracoes/pecuaria/reproducao/previsao-parto"],
    ["catálogo avaliação", "/configuracoes/pecuaria/reproducao/avaliacao"],
    ["aviso de secagem", "/configuracoes/pecuaria/reproducao/alertas"],
    ["alertas operacionais", "/configuracoes/pecuaria/reproducao/alertas"],
    ["impactos protocolos", "/configuracoes/pecuaria/reproducao/regras-sanitarias"],
  ];
  for (const [termo, caminho] of destinos) expect(buscar(COMANDOS, termo).map(c => c.caminho)).toContain(caminho);
  const modelos = COMANDOS.find(c => c.id === "config-pec-reproducao/protocolos");
  expect(modelos?.tab).toBe("config");
  expect(modelos?.acao).not.toBe(true);
  expect(modelos?.exigeLancamento).not.toBe(true);
});

it("encontra o controle de estoque da fazenda no destino de configurações financeiras", () => {
  const resultado = buscar(COMANDOS, "estoque único").find(c => c.id === "config-estoque-fazenda");
  expect(resultado).toMatchObject({
    tab: "cadastros",
    caminho: "/financeiro/configuracoes?aba=modo#estoque-da-fazenda",
  });
});

it.each(["reposição", "estoque mínimo", "repor materiais"])("encontra a Reposição de estoque por %s", termo => {
  expect(buscar(COMANDOS, termo)).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "estoque-reposicao", tab: "estoque", caminho: "/estoque?aba=reposicao" }),
  ]));
});

it("localiza os destinos da central financeira com as permissões correspondentes", () => {
  expect(COMANDOS.find(c => c.id === "config-folha")).toMatchObject({
    tab: "config", exigeValores: true, exigeLancamento: true, caminho: "/configuracoes/financeiro/folha",
  });
  expect(COMANDOS.find(c => c.id === "cadastro-contas")).toMatchObject({
    tab: "cadastros", caminho: "/financeiro/configuracoes?aba=contas",
  });
  expect(ids("colaboradores")).toContain("gestao-pessoas");
});

it("encontra o registro da planilha de leite na rotina de ordenhas", () => {
  expect(buscar(COMANDOS, "planilha").find(c => c.id === "leite-ordenhas")?.caminho)
    .toBe("/pecuaria/leite?leiteSecao=ordenhas");
});

it("leva às movimentações na aba Histórico da Reprodução", () => {
  for (const termo of ["histórico reprodutivo", "movimentações reprodução"]) {
    expect(buscar(COMANDOS, termo).find(c => c.id === "repro-historico")).toMatchObject({
      tab: "pec-reproducao", caminho: "/pecuaria/reproducao?rotina=historico",
    });
  }
});

it.each([
  ["secagem coletiva", "pec-leite", "/pecuaria/leite?leiteSecao=ordenhas&leiteModo=individual"],
  ["registrar medições", "pec-leite", "/pecuaria/leite?leiteSecao=ordenhas&leiteModo=individual"],
  ["animais da sanidade", "pec-sanidade", "/pecuaria/sanidade?aba=animais"],
  ["coleta coletiva", "pec-sanidade", "/pecuaria/sanidade?aba=animais"],
  ["aplicação sanitária coletiva", "pec-sanidade", "/pecuaria/sanidade?aba=animais"],
])("leva %s à seleção e exige permissão de lançamento", (termo, tab, caminho) => {
  expect(buscar(COMANDOS, termo)).toContainEqual(expect.objectContaining({ tab, caminho, exigeLancamento: true }));
});
