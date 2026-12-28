import { describe, expect, it, vi } from "vitest";
import { definirModoAppParaTeste } from "./lib/modoApp";
import type { UsuarioSessao } from "./lib/auth";
import { destinoDepoisDoLogin, interpretarRotaAuth, paginaInicialAutorizada, podeAcessarCaminho, podeAcessarTab, returnToInterna, urlSigninPara } from "./navegacaoAuth";

const usuarioPecuaria: UsuarioSessao = {
  id: 20,
  nome: "Usuário Teste",
  email: "usuario.fixture@example.test",
  papel: "personalizado",
  abas: [],
  areas: ["pecuaria"],
  flags: [],
  status: "ATIVO",
  dono: false,
};

const usuarioFinanceiro: UsuarioSessao = {
  ...usuarioPecuaria,
  abas: ["gastos", "lancar"],
  areas: ["financeiro"],
};

describe("rotas públicas de autenticação", () => {
  it("reconhece rotas canônicas e aliases temporários", () => {
    expect(interpretarRotaAuth("/signin", "?returnTo=%2Ffinanceiro%2Foperacoes")).toEqual({
      kind: "signin",
      returnTo: "/financeiro/operacoes",
    });
    expect(interpretarRotaAuth("/forgot-password")).toEqual({ kind: "forgot-password" });
    expect(interpretarRotaAuth("/invite/abc")).toEqual({ kind: "invite", token: "abc", alias: false });
    expect(interpretarRotaAuth("/convite/abc")).toEqual({ kind: "invite", token: "abc", alias: true });
    expect(interpretarRotaAuth("/senha/abc")).toEqual({ kind: "reset-password", token: "abc", alias: true });
  });

  it("preserva caminho e query ao montar o redirecionamento anônimo", () => {
    expect(urlSigninPara("/financeiro/operacoes", "?status=aberta")).toBe(
      "/signin?returnTo=%2Ffinanceiro%2Foperacoes%3Fstatus%3Daberta",
    );
  });
});

describe("returnTo", () => {
  it.each(["https://site-externo.example", "//site-externo.example/x", "/%2Fsite-externo.example", "\\site-externo.example", "/signin", "/forgot-password"])(
    "rejeita destino inseguro ou público: %s",
    (destino) => expect(returnToInterna(destino)).toBeNull(),
  );

  it("retorna à rota interna quando o usuário tem permissão", () => {
    expect(destinoDepoisDoLogin("/financeiro/operacoes?origem=teste", usuarioFinanceiro)).toBe(
      "/financeiro/operacoes?origem=teste",
    );
  });

  it("substitui rota inexistente ou não autorizada pela home permitida", () => {
    expect(destinoDepoisDoLogin("/financeiro/operacoes", usuarioPecuaria)).toBe("/pecuaria/rebanho");
    expect(destinoDepoisDoLogin("/milho/nao-existe", usuarioPecuaria)).toBe("/pecuaria/rebanho");
    expect(paginaInicialAutorizada(usuarioFinanceiro)).toBe("/financeiro/operacoes");
  });

  it("mantém compatibilidade de acesso para sessões antigas sem áreas", () => {
    const usuarioLegado = { ...usuarioPecuaria, areas: undefined } as unknown as UsuarioSessao;
    expect(podeAcessarTab(usuarioLegado, "pec-rebanho")).toBe(true);
  });

  it("Configurações > Sítios é só de quem administra a fazenda", () => {
    expect(podeAcessarTab(usuarioPecuaria, "sitios")).toBe(false);
    expect(podeAcessarTab({ ...usuarioPecuaria, flags: ["gerenciarAcessos"] }, "sitios")).toBe(true);
    expect(podeAcessarTab({ ...usuarioPecuaria, dono: true }, "sitios")).toBe(true);
    expect(destinoDepoisDoLogin("/configuracoes/sitios", usuarioPecuaria)).toBe("/pecuaria/rebanho");
  });
});

describe("Relatórios", () => {
  it("oferece o editor a contas pessoais com ao menos uma fonte sem liberar os PDFs financeiros", () => {
    const semArea = { ...usuarioPecuaria, areas: [] };
    for (const u of [usuarioPecuaria, usuarioFinanceiro, { ...semArea, flags: ["gerenciarAcessos"] },
      { ...usuarioPecuaria, flags: ["pecuariaSomenteLeitura", "restringirGestao"] }]) {
      for (const caminho of ["/relatorios", "/relatorios/novo", "/relatorios/modelos/1004?propriedadeId=2"]) {
        expect(podeAcessarCaminho(u, caminho)).toBe(true);
        expect(destinoDepoisDoLogin(caminho, u)).toBe(caminho);
      }
      expect(podeAcessarCaminho(u, "/financeiro/relatorios")).toBe(false);
    }
    for (const u of [semArea, { ...usuarioPecuaria, id: 0, dono: true }, { ...usuarioFinanceiro, status: "INATIVO" }]) {
      expect(podeAcessarTab(u, "relatorios")).toBe(false);
      expect(podeAcessarCaminho(u, "/relatorios/novo")).toBe(false);
    }
  });
  it("reserva os históricos à área de origem e a criação de PDF a quem pode exportar", () => {
    const u = { ...usuarioFinanceiro, abas: ["relatorio"], flags: ["verValores"] };
    expect(paginaInicialAutorizada(u)).toBe("/relatorios");
    expect(podeAcessarCaminho(u, "/financeiro/relatorios")).toBe(true);
    expect(podeAcessarCaminho(u, "/financeiro/relatorios/pdf-salvo")).toBe(true);
    expect(podeAcessarCaminho({ ...u, flags: [] }, "/financeiro/relatorios")).toBe(false);
    expect(podeAcessarCaminho({ ...u, abas: [] }, "/financeiro/relatorios/pdf-salvo")).toBe(false);
    expect(podeAcessarCaminho(u, "/financeiro/relatorios/novo")).toBe(false);
    expect(podeAcessarCaminho({ ...u, flags: ["verValores", "exportar"] }, "/financeiro/relatorios/novo")).toBe(true);
    expect(podeAcessarCaminho(u, "/pecuaria/relatorios?tipo=partos")).toBe(false);
    expect(podeAcessarCaminho(usuarioPecuaria, "/pecuaria/relatorios?tipo=partos")).toBe(true);
    expect(destinoDepoisDoLogin("/pecuaria/relatorios?tipo=builder&fonte=iep", usuarioPecuaria)).toBe("/relatorios/novo?fonte=iep");
  });
});

describe("aba Estoque", () => {
  const base: UsuarioSessao = { ...usuarioPecuaria, areas: [] };
  it("libera para dono e para quem tem pecuária, agricultura ou financeiro", () => {
    expect(podeAcessarTab({ ...base, dono: true }, "estoque")).toBe(true);
    expect(podeAcessarTab({ ...base, areas: ["pecuaria"] }, "estoque")).toBe(true);
    expect(podeAcessarTab({ ...base, areas: ["agricultura"] }, "estoque")).toBe(false);
    expect(podeAcessarTab({ ...base, areas: ["financeiro"] }, "estoque")).toBe(true);
  });
  it("bloqueia quem só tem a área equipe", () => {
    expect(podeAcessarTab({ ...base, areas: ["equipe"] }, "estoque")).toBe(false);
  });
});

it("autoriza destinos do tablet por ação e mantém o Financeiro fora do perfil de operação", () => {
  const operador = { ...usuarioPecuaria, flags: ["enviarAplicacoesTablet"] };
  const revisor = { ...usuarioPecuaria, flags: ["revisarAplicacoesTablet"] };
  const tablet = "/pecuaria/sanidade/tablet";
  expect(podeAcessarCaminho(operador, tablet)).toBe(true);
  expect(podeAcessarCaminho(operador, tablet + "/aprovacao")).toBe(false);
  expect(podeAcessarCaminho(operador, "/financeiro/operacoes")).toBe(false);
  expect(podeAcessarCaminho(revisor, tablet + "/aprovacao?envio=registro&sitio=2")).toBe(true);
  expect(podeAcessarCaminho(revisor, tablet + "/templates")).toBe(false);
});

it("protege o Balanço pela área, aba financeira e permissão de valores", () => {
  const autorizado = { ...usuarioFinanceiro, abas: ["caixinha"], flags: ["verValores"] };
  const caminho = "/financeiro/balanco?inicio=2026-12-01&fim=2026-12-31";
  expect(podeAcessarCaminho(autorizado, caminho)).toBe(true);
  expect(destinoDepoisDoLogin(caminho, autorizado)).toBe(caminho);
  expect(podeAcessarCaminho({ ...autorizado, flags: [] }, caminho)).toBe(false);
  expect(podeAcessarCaminho({ ...autorizado, abas: ["cadastros"] }, caminho)).toBe(false);
  expect(podeAcessarCaminho({ ...autorizado, areas: ["pecuaria"] }, caminho)).toBe(false);
});

describe("Pessoas e gastos recorrentes", () => {
  it("inclui as duas páginas no Financeiro sem liberar outras abas", () => {
    const perfil = { ...usuarioFinanceiro, abas: [], flags: [] };
    for (const caminho of ["/gestao/pessoas", "/gestao/pessoas/funcionario-1", "/financeiro/gastos-recorrentes?competencia=2026-12"]) {
      expect(podeAcessarCaminho(perfil, caminho)).toBe(true);
      expect(destinoDepoisDoLogin(caminho, perfil)).toBe(caminho);
      expect(podeAcessarCaminho(usuarioPecuaria, caminho)).toBe(false);
      expect(podeAcessarCaminho({ ...perfil, id: 0, dono: true }, caminho)).toBe(false);
      expect(podeAcessarCaminho({ ...perfil, status: "INATIVO" }, caminho)).toBe(false);
    }
    expect(podeAcessarTab(perfil, "gastos")).toBe(false);
    expect(podeAcessarTab(perfil, "lancar")).toBe(false);
    const config = "/configuracoes/financeiro/folha?competencia=2026-12&compromissoId=cp-1&propriedadeId=7";
    const legado = "/financeiro/gastos-recorrentes?aba=configuracao&competencia=2026-12&compromissoId=cp-1&propriedadeId=7";
    const lancador = { ...perfil, flags: ["verValores", "lancar"] };
    for (const caminho of [config, legado]) {
      expect(podeAcessarCaminho(perfil, caminho)).toBe(false);
      expect(podeAcessarCaminho(lancador, caminho)).toBe(true);
      expect(destinoDepoisDoLogin(caminho, lancador)).toBe(config);
      expect(podeAcessarCaminho({ ...lancador, flags: ["verValores"] }, caminho)).toBe(false);
      expect(podeAcessarCaminho({ ...lancador, flags: ["lancar"] }, caminho)).toBe(false);
      expect(podeAcessarCaminho({ ...lancador, flags: [...lancador.flags, "restringirGestao"] }, caminho)).toBe(false);
      expect(podeAcessarCaminho({ ...lancador, areas: ["pecuaria"] }, caminho)).toBe(false);
    }
  });
});

it("preserva operações e estoque sem abrir IA, metas ou configurações pela URL ou busca", () => {
  const restrito = { ...usuarioFinanceiro, flags: ["lancar", "verValores", "restringirGestao"] };
  for (const caminho of ["/assistente", "/assistente?aba=radar", "/metas", "/configuracoes", "/financeiro/configuracoes", "/configuracoes/sitios"]) {
    expect(podeAcessarCaminho(restrito, caminho)).toBe(false);
    expect(destinoDepoisDoLogin(caminho, restrito)).toBe(paginaInicialAutorizada(restrito));
  }
  expect(podeAcessarTab(restrito, "estoque")).toBe(true);
  expect(podeAcessarTab(restrito, "lancar")).toBe(true);
  expect(podeAcessarTab(usuarioFinanceiro, "config")).toBe(true);
  expect(podeAcessarTab({ ...restrito, flags: [...restrito.flags, "gerenciarAcessos"] }, "config")).toBe(true);
});

it("suspende IA, Radar e Metas inclusive para administradores e o dono", () => {
  for (const usuario of [usuarioFinanceiro, usuarioPecuaria, { ...usuarioFinanceiro, flags: ["gerenciarAcessos"] }, { ...usuarioFinanceiro, dono: true }]) {
    for (const caminho of ["/assistente", "/assistente?aba=radar", "/assistente?aba=metas", "/metas"]) {
      expect(podeAcessarCaminho(usuario, caminho)).toBe(false);
      expect(destinoDepoisDoLogin(caminho, usuario)).toBe(paginaInicialAutorizada(usuario));
    }
    expect(podeAcessarTab(usuario, "config")).toBe(true);
  }
});

it("restringir gestão bloqueia o painel sem tirar a visão geral financeira", () => {
  const usuario = { ...usuarioFinanceiro, areas: ["financeiro", "pecuaria"], abas: ["dashboard"], flags: ["restringirGestao"] };
  expect(podeAcessarCaminho(usuario, "/gerencial")).toBe(false);
  expect(destinoDepoisDoLogin("/gerencial", usuario)).toBe("/financeiro");
  expect(podeAcessarTab(usuario, "dashboard")).toBe(true);
  expect(podeAcessarTab({ ...usuario, flags: ["gerenciarAcessos"] }, "gerencial")).toBe(true);
});

it("consulta da Pecuária mantém relatórios financeiros e recusa atalhos de lançamento", () => {
  const u = { ...usuarioFinanceiro, areas: ["financeiro", "pecuaria"], abas: ["dashboard", "lancar", "relatorio"], flags: ["restringirGestao", "lancar", "pecuariaSomenteLeitura", "verValores"] };
  for (const path of ["/pecuaria/rebanho", "/pecuaria/rebanho/animais", "/pecuaria/reproducao", "/pecuaria/sanidade", "/financeiro/relatorios", "/financeiro/operacoes/nova"]) {
    expect(podeAcessarCaminho(u, path), path).toBe(true);
  }
  for (const path of ["/gerencial", "/pecuaria/rebanho/animais/novo", "/pecuaria/visitas/nova", "/configuracoes/pecuaria", "/metas", "/assistente"]) {
    expect(podeAcessarCaminho(u, path), path).toBe(false);
  }
});

it("abre arremates para uma conta restrita a Leilões", () => {
  const usuario = { ...usuarioPecuaria, areas: ["leiloes"], flags: ["restringirGestao"] } satisfies UsuarioSessao;
  expect(destinoDepoisDoLogin("/financeiro/operacoes", usuario)).toBe("/leiloes/arremates");
  const novo = "/leiloes/arremates/novo";
  expect(destinoDepoisDoLogin(novo, usuario)).toBe("/leiloes/arremates");
  expect(podeAcessarCaminho(usuario, novo)).toBe(false);
  expect(podeAcessarCaminho({ ...usuario, flags: ["lancar"] }, novo)).toBe(true);
  expect(podeAcessarCaminho({ ...usuarioFinanceiro, flags: ["lancar"] }, novo)).toBe(false);
});

it("resolve o link antigo de Categorias com os filtros e a permissão de cadastros", () => {
  const antigo = "/financeiro/configuracoes/categorias?busca=Sal";
  expect(podeAcessarCaminho(usuarioFinanceiro, antigo)).toBe(false);
  const cadastro = { ...usuarioFinanceiro, abas: ["cadastros"] };
  expect(podeAcessarCaminho(cadastro, antigo)).toBe(true);
  expect(destinoDepoisDoLogin(antigo, cadastro)).toBe("/financeiro/configuracoes?busca=Sal&aba=categorias");
});

describe("acesso aos avisos gerenciais", () => {
  it("permite consultar sem Gestão e preserva os eixos do perfil", () => {
    const perfil = { ...usuarioPecuaria, flags: ["restringirGestao"] };
    expect(podeAcessarTab(perfil, "gerencial")).toBe(false);
    for (const rota of ["/avisos", "/pecuaria/avisos", "/estoque/avisos"]) {
      expect(podeAcessarCaminho(perfil, rota)).toBe(true);
    }
    expect(podeAcessarCaminho(perfil, "/financeiro/avisos")).toBe(false);
    expect(podeAcessarCaminho(perfil, "/avisos?filtro=financeiro")).toBe(false);
    expect(podeAcessarCaminho(perfil, "/pecuaria/avisos?filtro=estoque")).toBe(false);
  });

  it("respeita a área de Leilões no retorno dos links de avisos e relatórios", () => {
    const leiloes = { ...usuarioPecuaria, areas: ["leiloes"], flags: ["restringirGestao"] };
    for (const caminho of ["/avisos", "/estoque/avisos", "/financeiro/avisos", "/pecuaria/avisos", "/relatorios"]) {
      expect(podeAcessarCaminho(leiloes, caminho)).toBe(false);
      expect(destinoDepoisDoLogin(caminho, leiloes)).toBe("/leiloes/arremates");
    }
    const misto = { ...leiloes, areas: ["leiloes", "pecuaria"] };
    const aviso = "/avisos?filtro=pecuaria&visao=kanban";
    expect(destinoDepoisDoLogin(aviso, misto)).toBe(aviso);
    expect(destinoDepoisDoLogin("/relatorios", misto)).toBe("/relatorios");
    expect(destinoDepoisDoLogin("/leiloes/arremates", misto)).toBe("/leiloes/arremates");
  });

  it("volta para Estoque ao negar avisos pecuários no app de quem só tem Pecuária", () => {
    vi.stubGlobal("window", {});
    definirModoAppParaTeste(true);
    try {
      expect(destinoDepoisDoLogin("/pecuaria/avisos", usuarioPecuaria)).toBe("/estoque");
      expect(destinoDepoisDoLogin("/avisos?filtro=pecuaria", usuarioPecuaria)).toBe("/estoque");
      expect(destinoDepoisDoLogin("/estoque/avisos", usuarioPecuaria)).toBe("/estoque/avisos");
    } finally {
      definirModoAppParaTeste(null);
      vi.unstubAllGlobals();
    }
  });

  it("exige aba Compromissos e valores para os avisos financeiros", () => {
    const perfil = { ...usuarioFinanceiro, flags: ["verValores"] };
    expect(podeAcessarCaminho(usuarioFinanceiro, "/estoque/avisos")).toBe(true);
    expect(podeAcessarCaminho(usuarioFinanceiro, "/financeiro/avisos")).toBe(false);
    expect(podeAcessarCaminho({ ...perfil, abas: [] }, "/financeiro/avisos")).toBe(false);
    expect(podeAcessarCaminho(perfil, "/financeiro/avisos")).toBe(true);
    expect(podeAcessarCaminho(perfil, "/avisos?filtro=financeiro")).toBe(true);
    expect(podeAcessarCaminho(perfil, "/pecuaria/avisos")).toBe(false);
  });

  it("recusa a ponte compartilhada, conta inativa e perfil sem fonte", () => {
    for (const perfil of [{ ...usuarioPecuaria, id: 0, dono: true }, { ...usuarioPecuaria, status: "INATIVO" }, { ...usuarioPecuaria, areas: [] }]) {
      expect(podeAcessarCaminho(perfil, "/avisos")).toBe(false);
      expect(podeAcessarCaminho(perfil, "/estoque/avisos")).toBe(false);
    }
  });
});
