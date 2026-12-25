import { describe, expect, it } from "vitest";
import {
  normalizarRotaPecuaria,
  entradaDeNovaOperacao,
  isCadastrosRebanho,
  isListaAnimaisRebanho,
  isListaLotesRebanho,
  isNovaOperacaoFinanceira,
  isNovoAnimalRebanho,
  isNovoRelatorioFinanceiro,
  isSubrotaFinanceira,
  isSubrotaPecuaria,
  isSubrotaRebanho,
  URL_NOVA_OPERACAO,
  parseAnimalId,
  parseLoteId,
  parseOperacaoFinanceiraId,
  parseContaFinanceiraId,
  parseProdutoEstoqueId,
  parseRelatorioFinanceiroId,
  parseRotaVisita,
  pathToTab,
  tabToPath,
  urlEtapaVisita,
} from "./router";
import { uid } from "./lib/uid.fixture";

describe("roteamento da produção de leite", () => {
  it("abre o módulo e seus percursos sem cair no rebanho legado", () => {
    expect(tabToPath("pec-leite")).toBe("/pecuaria/leite");
    expect(pathToTab("/pecuaria/leite")).toBe("pec-leite");
    expect(pathToTab("/pecuaria/leite/configuracoes")).toBe("pec-leite");
  });
});

describe("roteamento do estoque", () => {
  it("abre a ficha do produto sob o Estoque e preserva a identidade", () => {
    expect(parseProdutoEstoqueId(`/estoque/produtos/${uid(3)}`)).toBe(uid(3));
    expect(pathToTab(`/estoque/produtos/${uid(3)}`)).toBe("estoque");
    expect(parseProdutoEstoqueId("/estoque")).toBeNull();
    expect(parseProdutoEstoqueId(`/estoque/produtos/${uid(3)}/lotes`)).toBeNull();
  });
  it("mapeia a aba estoque para /estoque e volta", () => {
    expect(tabToPath("estoque")).toBe("/estoque");
    expect(pathToTab("/estoque")).toBe("estoque");
  });
});

describe("rotas do fluxo de visitas", () => {
  it("distingue a criação de visita de um id e interpreta as etapas", () => {
    expect(parseRotaVisita("/pecuaria/visitas/nova")).toEqual({ tipo: "nova" });
    expect(parseRotaVisita("/pecuaria/visitas/v-1", "?etapa=revisao&grupo=abc")).toEqual({ tipo: "visita", id: "v-1", etapa: "revisao", grupo: "abc", atividade: null });
    expect(parseRotaVisita("/pecuaria/visitas/v-1", "?etapa=atendimento&atividade=a-1")).toEqual({ tipo: "visita", id: "v-1", etapa: "atendimento", grupo: null, atividade: "a-1" });
    expect(parseRotaVisita("/pecuaria/visitas")).toEqual({ tipo: "lista" });
  });
  it("gera URLs diretas de etapa com identidade codificada", () => {
    expect(urlEtapaVisita("visita 1", "revisao", { grupo: "grupo/1" })).toBe("/pecuaria/visitas/visita%201?etapa=revisao&grupo=grupo%2F1");
  });
  it("preserva filtros auxiliares ao mudar etapa e substitui apenas os parâmetros do fluxo", () => {
    expect(urlEtapaVisita("v-1", "atendimento", { atividade: "a-2" }, "?busca=prenhe&status=ABERTA&etapa=revisao&grupo=g-1&q=rp"))
      .toBe("/pecuaria/visitas/v-1?busca=prenhe&status=ABERTA&q=rp&etapa=atendimento&atividade=a-2");
  });
});

describe("roteamento da pecuária", () => {
  it("reconhece o detalhe de uma operação financeira", () => {
    expect(pathToTab(`/financeiro/operacoes/${uid(42)}`)).toBe("lancar");
    expect(parseOperacaoFinanceiraId(`/financeiro/operacoes/${uid(42)}`)).toBe(uid(42));
    expect(parseOperacaoFinanceiraId("/financeiro/operacoes")).toBeNull();
  });
  it("marca as entradas de histórico criadas pelo atalho de nova operação", () => {
    expect(isNovaOperacaoFinanceira(URL_NOVA_OPERACAO)).toBe(true);
    expect(entradaDeNovaOperacao({ novaOperacao: true })).toBe(true);
    expect(entradaDeNovaOperacao(null)).toBe(false);
    expect(entradaDeNovaOperacao({ novaOperacao: "sim" })).toBe(false);
  });
  it("reconhece a página independente de nova operação", () => {
    expect(pathToTab("/financeiro/operacoes/nova")).toBe("lancar");
    expect(isNovaOperacaoFinanceira("/financeiro/operacoes/nova")).toBe(true);
    expect(parseOperacaoFinanceiraId("/financeiro/operacoes/nova")).toBeNull();
  });
  it("mantém novo relatório e detalhe de relatório na aba de relatórios", () => {
    expect(pathToTab("/financeiro/relatorios/novo")).toBe("relatorio");
    expect(isNovoRelatorioFinanceiro("/financeiro/relatorios/novo/")).toBe(true);
    expect(pathToTab(`/financeiro/relatorios/${uid(12)}`)).toBe("relatorio");
    expect(parseRelatorioFinanceiroId(`/financeiro/relatorios/${uid(12)}`)).toBe(uid(12));
    expect(parseRelatorioFinanceiroId("/financeiro/relatorios/novo")).toBeNull();
  });
  it("preserva subpáginas financeiras só na aba dona delas", () => {
    expect(pathToTab("/configuracoes/financeiro")).toBe("config");
    expect(isSubrotaFinanceira("config", "/configuracoes/financeiro")).toBe(true);
    expect(isSubrotaFinanceira("config", "/configuracoes/financeiro/")).toBe(true);
    expect(isSubrotaFinanceira("relatorio", "/financeiro/relatorios/novo")).toBe(true);
    expect(isSubrotaFinanceira("relatorio", `/financeiro/relatorios/${uid(3)}`)).toBe(true);
    expect(isSubrotaFinanceira("lancar", "/financeiro/operacoes/nova")).toBe(true);
    expect(isSubrotaFinanceira("caixinha", `/financeiro/contas/${uid(2)}`)).toBe(true);
    expect(isSubrotaFinanceira("dashboard", `/financeiro/relatorios/${uid(3)}`)).toBe(false);
    expect(isSubrotaFinanceira("relatorio", "/financeiro/relatorios")).toBe(false);
  });
  it("publica contas e extratos como uma área financeira própria", () => {
    expect(tabToPath("balanco")).toBe("/financeiro/balanco");
    expect(pathToTab("/financeiro/balanco")).toBe("balanco");
    expect(tabToPath("caixinha")).toBe("/financeiro/contas");
    expect(pathToTab("/financeiro/contas")).toBe("caixinha");
    expect(pathToTab("/caixinha")).toBe("caixinha");
  });
  it("distingue a central e o editor dos PDFs financeiros", () => {
    expect(tabToPath("relatorios")).toBe("/relatorios");
    expect(pathToTab("/relatorios")).toBe("relatorios");
    expect(pathToTab("/relatorios/novo/")).toBe("relatorios");
    expect(pathToTab("/relatorios/modelos/1004")).toBe("relatorios");
    expect(pathToTab(`/relatorios/modelos/${uid(5)}`)).toBe("relatorios");
    expect(pathToTab("/relatorios/modelos/")).toBeNull();
    expect(pathToTab("/relatorios/modelos/1004/editar")).toBeNull();
    expect(tabToPath("relatorio")).toBe("/financeiro/relatorios");
    expect(pathToTab("/financeiro/relatorios")).toBe("relatorio");
    expect(pathToTab("/relatorio")).toBe("relatorio");
  });
  it("leva favoritos do editor anterior à central sem perder fonte, contexto, período e âncora", () => {
    const antigo = "/pecuaria/relatorios?tipo=builder&fonte=custos&sitio=7&inicio=2026-01-01&fim=2026-02-01&animalId=a#resultado";
    const destino = "/relatorios/novo?fonte=custos&inicio=2026-01-01&fim=2026-02-01&animalId=a&propriedadeId=7#resultado";
    expect(normalizarRotaPecuaria(antigo)).toBe(destino);
    expect(normalizarRotaPecuaria(destino)).toBe(destino);
    expect(normalizarRotaPecuaria("/pecuaria/relatorios?tipo=builder")).toBe("/relatorios/novo?fonte=partos");
    expect(normalizarRotaPecuaria("/pecuaria/relatorios")).toBe("/relatorios");
    const historico = "/pecuaria/relatorios?tipo=indicadores&sitio=7#emissoes";
    expect(normalizarRotaPecuaria(historico)).toBe(historico);
  });
  it("converte a aba do rebanho v1 para o pathname canônico", () => {
    expect(tabToPath("pec-rebanho")).toBe("/pecuaria/rebanho");
    expect(pathToTab("/pecuaria/rebanho")).toBe("pec-rebanho");
    expect(pathToTab("/pecuaria")).toBe("pec-rebanho");
  });

  it("redireciona os endereços do módulo legado (rebanho/corte) para o rebanho v1", () => {
    expect(pathToTab("/rebanho")).toBe("pec-rebanho");
    expect(pathToTab("/rebanho/reproducao")).toBe("pec-rebanho");
    expect(pathToTab("/corte/lote")).toBe("pec-rebanho");
    expect(pathToTab("/pecuaria/lotes/pesagens")).toBe("pec-rebanho");
    expect(pathToTab("/pecuaria/reproducao")).toBe("pec-reproducao");
  });

  it("leva o estoque antigo da pecuária para o Estoque único", () => {
    expect(pathToTab("/pecuaria/estoque")).toBe("estoque");
    expect(pathToTab("/rebanho/estoque")).toBe("estoque");
  });

  it("não transforma uma subrota desconhecida em uma aba válida", () => {
    expect(pathToTab("/equipe/admin")).toBeNull();
  });

  it("mantém filtros financeiros na aba financeira", () => {
    expect(pathToTab("/gastos")).toBe("gastos");
  });
});

it("reconhece URLs de contas", () => {
  expect(pathToTab(`/financeiro/contas/${uid(21)}`)).toBe("caixinha");
  expect(parseContaFinanceiraId(`/financeiro/contas/${uid(21)}/`)).toBe(uid(21));
  expect(parseContaFinanceiraId("/financeiro/contas/0")).toBe("0");
  expect(parseContaFinanceiraId("/financeiro/contas/abc")).toBe("abc");
});

describe("subrotas do Rebanho v1", () => {
  const uuid = "3fa85f64-5717-4562-b3fc-2c963f66afa6";

  it("reconhece a lista de animais", () => {
    expect(isListaAnimaisRebanho("/pecuaria/rebanho/animais")).toBe(true);
    expect(isListaAnimaisRebanho("/pecuaria/rebanho/animais/")).toBe(true);
    expect(isListaAnimaisRebanho("/pecuaria/rebanho")).toBe(false);
    expect(isListaAnimaisRebanho(`/pecuaria/rebanho/animais/${uuid}`)).toBe(false);
  });

  it("reconhece o cadastro de novo animal", () => {
    expect(isNovoAnimalRebanho("/pecuaria/rebanho/animais/novo")).toBe(true);
    expect(isNovoAnimalRebanho("/pecuaria/rebanho/animais/novo/")).toBe(true);
    expect(isNovoAnimalRebanho(`/pecuaria/rebanho/animais/${uuid}`)).toBe(false);
  });

  it("reconhece os cadastros (lotes/raças/motivos/sítios)", () => {
    expect(isCadastrosRebanho("/pecuaria/rebanho/cadastros")).toBe(true);
    expect(isCadastrosRebanho("/pecuaria/rebanho")).toBe(false);
  });

  it("extrai o id do animal e rejeita 'novo' e ids inválidos", () => {
    expect(parseAnimalId(`/pecuaria/rebanho/animais/${uuid}`)).toBe(uuid);
    expect(parseAnimalId(`/pecuaria/rebanho/animais/${uuid}/`)).toBe(uuid);
    expect(parseAnimalId("/pecuaria/rebanho/animais/novo")).toBeNull();
    expect(parseAnimalId("/pecuaria/rebanho/animais/abc")).toBeNull();
    expect(parseAnimalId("/pecuaria/rebanho/animais")).toBeNull();
  });

  it("preserva as subrotas do rebanho só na aba pec-rebanho", () => {
    expect(isSubrotaRebanho("pec-rebanho", "/pecuaria/rebanho/animais")).toBe(true);
    expect(isSubrotaRebanho("pec-rebanho", "/pecuaria/rebanho/animais/novo")).toBe(true);
    expect(isSubrotaRebanho("pec-rebanho", `/pecuaria/rebanho/animais/${uuid}`)).toBe(true);
    expect(isSubrotaRebanho("pec-rebanho", "/pecuaria/rebanho/cadastros")).toBe(true);
    expect(isSubrotaRebanho("pec-rebanho", "/pecuaria/rebanho/lotes")).toBe(true);
    expect(isSubrotaRebanho("pec-rebanho", `/pecuaria/rebanho/lotes/${uuid}`)).toBe(true);
    expect(isSubrotaRebanho("pec-rebanho", "/pecuaria/rebanho")).toBe(false);
    expect(isSubrotaRebanho("dashboard", "/pecuaria/rebanho/animais")).toBe(false);
  });

  it("reconhece a lista de lotes", () => {
    expect(isListaLotesRebanho("/pecuaria/rebanho/lotes")).toBe(true);
    expect(isListaLotesRebanho("/pecuaria/rebanho/lotes/")).toBe(true);
    expect(isListaLotesRebanho("/pecuaria/rebanho")).toBe(false);
    expect(isListaLotesRebanho(`/pecuaria/rebanho/lotes/${uuid}`)).toBe(false);
  });

  it("extrai o id do lote e rejeita ids inválidos", () => {
    expect(parseLoteId(`/pecuaria/rebanho/lotes/${uuid}`)).toBe(uuid);
    expect(parseLoteId(`/pecuaria/rebanho/lotes/${uuid}/`)).toBe(uuid);
    expect(parseLoteId("/pecuaria/rebanho/lotes/abc")).toBeNull();
    expect(parseLoteId("/pecuaria/rebanho/lotes")).toBeNull();
  });
});

it("redireciona a rota do assistente enquanto a feature está inativa", () => {
  expect(pathToTab("/ia")).toBe("dashboard");
});

it.each(["/plantio", "/plantio/talhao", "/milho", "/milho/safras", "/equipe", "/equipe/ponto"])("módulo removido não resolve %s", (path) => {
  expect(pathToTab(path)).toBeNull();
});

describe("navegação operacional V4", () => {
  it("abre reprodução e visita em deep links sem cair no Rebanho", () => {
    expect(tabToPath("pec-reproducao")).toBe("/pecuaria/reproducao");
    expect(pathToTab("/pecuaria/reproducao/animais/abc")).toBe("pec-reproducao");
    expect(tabToPath("pec-visitas")).toBe("/pecuaria/visitas");
    expect(pathToTab("/pecuaria/visitas/abc")).toBe("pec-visitas");
  });
});

describe("percursos da visita",()=>{
 it("lê entrada, seleção e atividade, preservando modo e contexto",()=>{
  expect(parseRotaVisita("/pecuaria/visitas/v","?etapa=selecao&modo=livre")).toMatchObject({etapa:"selecao",modo:"livre"});
  expect(parseRotaVisita("/pecuaria/visitas/v","?etapa=atividade&modo=livre&grupo=g")).toMatchObject({etapa:"atividade",grupo:"g",modo:"livre"});
  expect(urlEtapaVisita("v","entrada",{},"?modo=livre&grupo=g&filtro=x")).toBe("/pecuaria/visitas/v?filtro=x&etapa=entrada");
  expect(urlEtapaVisita("v","planejamento",{modo:"agenda"})).toBe("/pecuaria/visitas/v?etapa=planejamento&modo=agenda");
 });
});


it("relatórios pecuários têm área própria e política antiga mantém filtros no destino de configurações", () => {
  expect(pathToTab("/pecuaria/relatorios")).toBe("pec-relatorios");
  expect(tabToPath("pec-relatorios")).toBe("/pecuaria/relatorios");
  expect(normalizarRotaPecuaria("/pecuaria/reproducao?rotina=configuracao&sitio=7#historico")).toBe("/configuracoes/pecuaria/reproducao/politica?sitio=7#historico");
});


describe("rotas individuais dos protocolos", () => {
  it("mantém a área sanitária e reprodutiva no detalhe da participação", () => {
    expect(pathToTab(`/pecuaria/sanidade/participacoes/${uid(601)}`)).toBe("pec-sanidade");
    expect(pathToTab(`/pecuaria/reproducao/participacoes/${uid(602)}`)).toBe("pec-reproducao");
    expect(isSubrotaPecuaria("pec-sanidade", `/pecuaria/sanidade/participacoes/${uid(601)}`)).toBe(true);
  });
});

it("unifica links antigos da Nutrição preservando contexto e detalhes", () => {
 expect(normalizarRotaPecuaria("/pecuaria/nutricao?aba=mensal&mesId=m&propriedadeId=1#dias")).toBe("/pecuaria/nutricao?aba=fechamentos&mesId=m&propriedadeId=1#dias");
 expect(normalizarRotaPecuaria("/pecuaria/rebanho/nutricao?aba=configuracao&propriedadeId=2")).toBe("/configuracoes/pecuaria/nutricao/fechamento?propriedadeId=2");
 expect(pathToTab("/configuracoes/pecuaria/nutricao/fechamento")).toBe("config");
});

import { isNovoArremate, isSubrotaLeiloes, parseCondominioId, parsePropostaId, urlConferirProposta } from "./router";
describe("roteamento de Leilões", () => {
  it("abas e caminhos canônicos", () => {
    expect(tabToPath("lei-arremates")).toBe("/leiloes/arremates");
    expect(tabToPath("lei-condominios")).toBe("/leiloes/condominios");
    expect(pathToTab("/leiloes")).toBe("lei-arremates");
    expect(pathToTab("/leiloes/arremates/novo")).toBe("lei-arremates");
    expect(pathToTab("/leiloes/condominios/0b7a2f1e-4c1d-4b6e-9a3f-2d5c8e9f0a1b")).toBe("lei-condominios");
  });
  it("subrotas preservadas: novo arremate e detalhe do condomínio", () => {
    const id = "0b7a2f1e-4c1d-4b6e-9a3f-2d5c8e9f0a1b";
    expect(isNovoArremate("/leiloes/arremates/novo")).toBe(true);
    expect(parseCondominioId(`/leiloes/condominios/${id}`)).toBe(id);
    expect(parseCondominioId("/leiloes/condominios")).toBeNull();
    expect(isSubrotaLeiloes("lei-condominios", `/leiloes/condominios/${id}`)).toBe(true);
    expect(isSubrotaLeiloes("lei-arremates", "/leiloes/arremates/novo")).toBe(true);
    expect(isSubrotaLeiloes("lei-arremates", "/leiloes/arremates")).toBe(false);
  });
  it("conferência de proposta da caixa de arremates", () => {
    const id = "0b7a2f1e-4c1d-4b6e-9a3f-2d5c8e9f0a1b";
    expect(urlConferirProposta(id)).toBe(`/leiloes/arremates/conferir/${id}`);
    expect(parsePropostaId(`/leiloes/arremates/conferir/${id}`)).toBe(id);
    expect(parsePropostaId("/leiloes/arremates/conferir/xyz")).toBeNull();
    expect(pathToTab(`/leiloes/arremates/conferir/${id}`)).toBe("lei-arremates");
    expect(isSubrotaLeiloes("lei-arremates", `/leiloes/arremates/conferir/${id}`)).toBe(true);
  });
});
