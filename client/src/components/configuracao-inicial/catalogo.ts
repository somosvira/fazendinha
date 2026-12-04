// Textos da configuração inicial (#412): o que é, por que existe e onde é usado.
import type { EixoId } from "./api";

export type TextoEixo = { nome: string; descricao: string };
export type TextoItem = { nome: string; porque: string; usadoEm?: string[]; acao: string; href: (sitio: number | null) => string };

export const ROTA_CONFIGURACAO_INICIAL = "/configuracoes/inicial";
const comSitio = (href: string, sitio: number | null) => sitio == null ? href : `${href}?${new URLSearchParams({ sitio: String(sitio) })}`;

export const EIXOS_TEXTO: Record<EixoId, TextoEixo> = {
  sitios: { nome: "Sítios e acessos", descricao: "Os sítios separam animais, estoque e lançamentos. Confira nome e situação de cada um antes de lançar." },
  financeiro: { nome: "Financeiro", descricao: "Categorias, grupos e centros de custo classificam cada gasto e receita e montam os relatórios do Financeiro." },
  rebanho: { nome: "Rebanho", descricao: "Categorias de animais e motivos de baixa organizam a lista do rebanho, os lotes e a contagem nos relatórios." },
  leite: { nome: "Produção de leite", descricao: "Define quantas ordenhas há por dia e de onde vem o volume produzido. Essas escolhas organizam o Registro de ordenha, o estoque de leite e a conferência com o laticínio." },
  reproducao: { nome: "Reprodução", descricao: "A política reprodutiva define quando uma fêmea fica apta e como ela é acompanhada depois do parto e da inseminação." },
  sanidade: { nome: "Sanidade", descricao: "As doenças cadastradas aparecem ao registrar ocorrências e exames. Protocolos e alertas automatizam a rotina sanitária." },
  nutricao: { nome: "Nutrição", descricao: "O modelo de fechamento define como o consumo de ração é baixado do estoque e conferido no mês." },
  genetica: { nome: "Genética", descricao: "Raças, genitores externos e materiais genéticos aparecem no cadastro dos animais e nas inseminações." },
};

export const ITENS_TEXTO: Record<string, TextoItem> = {
  "sitios.cadastro": { nome: "Sítios da fazenda", porque: "Confira o nome e se cada sítio está ativo. O sítio aparece no seletor do menu e em todos os lançamentos.", usadoEm: ["Seletor de sítio", "Rebanho", "Estoque"], acao: "Abrir sítios", href: () => "/configuracoes/sitios" },
  "sitios.acessos": { nome: "Pessoas e acessos", porque: "Convide quem vai lançar ou consultar e defina o que cada perfil pode ver.", acao: "Abrir acessos", href: () => "/acessos" },
  "financeiro.categorias": { nome: "Categorias, grupos e centros de custo", porque: "A fazenda começa com um conjunto padrão. Ajuste nomes e remova o que não usa.", usadoEm: ["Lançamentos", "Relatórios do Financeiro"], acao: "Abrir", href: () => "/financeiro/configuracoes" },
  "rebanho.cadastros": { nome: "Categorias de animais e motivos de baixa", porque: "Vêm pré-carregados. Confira se representam como a fazenda separa e baixa os animais.", usadoEm: ["Lista do rebanho", "Baixa de animais"], acao: "Abrir", href: () => "/configuracoes/pecuaria/rebanho/categorias" },
  "leite.ordenhas": { nome: "Ordenhas e fonte da produção", porque: "Quantas ordenhas por dia, horários e se a produção vem da medição dos tanques ou do controle individual.", usadoEm: ["Registro de ordenha", "Estoque de leite", "Curva de lactação"], acao: "Abrir", href: () => "/configuracoes/pecuaria/producao/leite" },
  "leite.tanques": { nome: "Tanques", porque: "Com a produção vindo dos tanques, cadastre ao menos um com capacidade e tabela de conversão, se houver.", usadoEm: ["Medição geral", "Retirada pelo laticínio"], acao: "Cadastrar tanque", href: () => "/configuracoes/pecuaria/producao/leite" },
  "leite.bezerreiro": { nome: "Bezerreiro e colostro", porque: "Fases do aleitamento com a oferta diária de leite e a referência de qualidade do colostro.", usadoEm: ["Alimentação do bezerreiro", "Colostragem"], acao: "Configurar", href: () => "/configuracoes/pecuaria/producao/bezerreiro" },
  "leite.coleta": { nome: "Rotina de coleta", porque: "Dias e horários em que o laticínio retira o leite, para conferir o saldo do tanque.", acao: "Abrir", href: () => "/configuracoes/pecuaria/producao/coleta" },
  "reproducao.politica": { nome: "Política reprodutiva e acompanhamento", porque: "Critérios de aptidão, período de espera e o acompanhamento após parto e inseminação.", usadoEm: ["Aptidão reprodutiva", "Alertas da Reprodução"], acao: "Configurar", href: (s) => comSitio("/configuracoes/pecuaria/reproducao/politica", s) },
  "reproducao.protocolos": { nome: "Protocolos reprodutivos", porque: "Protocolos de IATF com as etapas e os produtos de cada dia.", acao: "Abrir", href: (s) => comSitio("/configuracoes/pecuaria/reproducao/protocolos", s) },
  "reproducao.avaliacao": { nome: "Campos e encaminhamentos da avaliação", porque: "O que registrar na avaliação ginecológica e o que fazer com cada resultado.", acao: "Abrir", href: (s) => comSitio("/configuracoes/pecuaria/reproducao/avaliacao", s) },
  "reproducao.alertas": { nome: "Alertas operacionais", porque: "Quando avisar sobre partos, retornos e diagnósticos.", acao: "Abrir", href: (s) => comSitio("/configuracoes/pecuaria/reproducao/alertas", s) },
  "reproducao.regras": { nome: "Regras sanitárias e impactos em protocolos", porque: "Avisos ao inseminar ou protocolar animais com pendência sanitária.", acao: "Abrir", href: (s) => comSitio("/configuracoes/pecuaria/reproducao/regras-sanitarias", s) },
  "sanidade.doencas": { nome: "Doenças", porque: "A fazenda começa com 28 doenças de referência. Desative as que não fazem sentido e inclua as que faltarem.", usadoEm: ["Ocorrências", "Exames"], acao: "Abrir", href: () => "/configuracoes/pecuaria/sanidade/doencas" },
  "sanidade.protocolos": { nome: "Protocolos sanitários", porque: "Vacinações e tratamentos com doses e intervalos.", acao: "Abrir", href: () => "/configuracoes/pecuaria/sanidade/protocolos" },
  "sanidade.alertas": { nome: "Alertas sanitários", porque: "Programações e avisos de vacinas e carências.", acao: "Abrir", href: () => "/configuracoes/pecuaria/sanidade/alertas" },
  "nutricao.fechamento": { nome: "Modelo e prazo de fechamento", porque: "Baixa diária ou conferência mensal do consumo, com o dia de fechamento.", usadoEm: ["Nutrição", "Estoque de ração"], acao: "Configurar", href: () => "/configuracoes/pecuaria/nutricao/fechamento" },
  "genetica.racas": { nome: "Raças", porque: "Já vêm pré-carregadas; inclua as que faltarem.", usadoEm: ["Cadastro de animais"], acao: "Abrir", href: () => "/configuracoes/pecuaria/genetica/racas" },
  "genetica.genitores": { nome: "Genitores externos", porque: "Touros e doadoras de fora da fazenda usados em inseminações e no pedigree.", acao: "Abrir", href: () => "/configuracoes/pecuaria/genetica/genitores" },
  "genetica.material": { nome: "Materiais genéticos", porque: "Sêmen e embriões em estoque.", acao: "Abrir", href: () => "/configuracoes/pecuaria/genetica/material-genetico" },
};

/** Grupos da Central de Configurações da Pecuária → eixo do assistente. */
export const EIXO_DO_GRUPO: Record<string, EixoId> = { producao: "leite", genetica: "genetica", sanidade: "sanidade", reproducao: "reproducao", rebanho: "rebanho", nutricao: "nutricao" };

// Faixa "Voltar à configuração inicial" nas telas abertas pelo assistente.
const CHAVE_RETORNO = "terrano:configuracao-inicial:retorno";
export type Retorno = { eixo: EixoId; sitio: number | null; sitioNome?: string };
export function lembrarRetorno(r: Retorno) { try { sessionStorage.setItem(CHAVE_RETORNO, JSON.stringify(r)); } catch { /* sem armazenamento, sem faixa */ } }
export function lerRetorno(): Retorno | null { try { const v = sessionStorage.getItem(CHAVE_RETORNO); return v ? JSON.parse(v) as Retorno : null; } catch { return null; } }
export function esquecerRetorno() { try { sessionStorage.removeItem(CHAVE_RETORNO); } catch { /* nada a limpar */ } }
