/** Catálogo de destinos da busca global; revisar junto com páginas, fluxos e permissões. */
import { tabToPath } from "../router";
import type { Tab } from "../components/Shell";

export type GrupoComando =
  | "Financeiro"
  | "Pecuária"
  | "Leilões"
  | "Gestão"
  | "IA Terrano"
  | "Administração"
  | "Ações";

export interface Comando {
  id: string;
  tab: Tab;
  label: string;
  grupo: GrupoComando;
  sinonimos?: string[];
  acao?: boolean;
  descricao?: string;
  caminho: string;
  exigeLancamento?: boolean;
  exigeValores?: boolean;
}

// Resultado de entidade real vinda do backend (GET /api/busca?q=). Espelha o
// contrato do servidor: cada item aponta para uma aba de módulo (`tab`) e traz
export interface ResultadoBusca {
  tipo: string;
  entidadeId: string;
  label: string;
  sublabel: string;
  tab: string;
  grupo: string;
  caminho: string;
}

// ── O índice estático ───────────────────────────────────────────────────────
// Labels REAIS (mesmos do AppSidebar). O AppSidebar relabela "plano"→"Categorias";
// replicamos aqui para o usuário achar pelos dois nomes.
const comandosBase: (Omit<Comando, "caminho"> & { caminho?: string })[] = [
  { id: "assistente", tab: "assistente", label: "IA Terrano", grupo: "IA Terrano", caminho: "/assistente", sinonimos: ["assistente", "chat", "conversa", "inteligência artificial"], descricao: "Conversar sobre os dados e o uso do Terrano" },
  { id: "assistente-radar", tab: "assistente", label: "Radar da fazenda", grupo: "IA Terrano", caminho: "/assistente?aba=radar", sinonimos: ["insights", "análise diária", "avisos"], descricao: "Análises e avisos das áreas autorizadas" },
  { id: "metas", tab: "metas", label: "Metas da fazenda", grupo: "Gestão", caminho: "/metas", sinonimos: ["objetivos", "progresso", "indicadores"], descricao: "Acompanhar e cadastrar metas" },
  { id: "relatorios", tab: "relatorios", label: "Relatórios", grupo: "Gestão", sinonimos: ["central de relatórios", "modelos", "meus relatórios", "compartilhados", "favoritos", "emissões", "excel", "xlsx", "pdf", "csv", "gráficos", "imprimir"], descricao: "Encontrar modelos e consultar relatórios no sítio selecionado" },
  // — Financeiro (grupo "Visão & gestão" / abas do ABAS) —
  { id: "fin-dashboard", tab: "dashboard", label: "Visão geral", grupo: "Financeiro", sinonimos: ["dashboard", "painel", "início", "home", "executivo"], descricao: "Resultados, saldos e compromissos do período" },
  { id: "gestao-pessoas", tab: "pessoas", label: "Pessoas", grupo: "Financeiro", sinonimos: ["funcionários", "colaboradores", "trabalhadores", "admissão", "equipe"] },
  { id: "config-folha", tab: "config", label: "Configurar folha", caminho: "/configuracoes/financeiro/folha", grupo: "Financeiro", exigeLancamento: true, exigeValores: true, sinonimos: ["vencimento", "recorrência salarial"] },
  { id: "fin-recorrentes", tab: "recorrentes", label: "Folha de pagamento", grupo: "Financeiro", sinonimos: ["folha salarial", "gastos recorrentes", "pagamentos de pessoal"] },
  { id: "fin-gastos", tab: "gastos", label: "Compromissos", grupo: "Financeiro", sinonimos: ["gastos", "despesa", "despesas", "custo", "custos", "saída", "saídas", "lançamentos", "notas"], descricao: "Valores a pagar e a receber" },
  { id: "fin-lancar", tab: "lancar", label: "Operações", grupo: "Financeiro", sinonimos: ["lançar", "lançamento", "registrar", "entrada", "receita", "saída", "nova nota", "nova operação"], descricao: "Fatos de negócio e seus efeitos financeiros e físicos" },
  { id: "fin-balanco", tab: "balanco", label: "Balanço", grupo: "Financeiro", sinonimos: ["resultado de caixa", "recebimentos", "pagamentos", "banco de referência"], descricao: "Recebido, pago e resultado de caixa no modo Gastos", exigeValores: true },
  { id: "fin-caixinha", tab: "caixinha", label: "Contas e extratos", grupo: "Financeiro", sinonimos: ["caixinha", "fundo fixo", "dinheiro", "troco", "caixa pequeno", "vale"], descricao: "Saldos e movimentos das contas" },
  { id: "fin-relatorio", tab: "relatorio", label: "Relatórios financeiros em PDF", grupo: "Financeiro", sinonimos: ["relatório gerencial", "relatório financeiro", "saldo por conta", "compromissos", "fluxo de caixa", "exportar PDF"], descricao: "Consultar o histórico de PDFs financeiros" },
  { id: "estoque", tab: "estoque", label: "Estoque", grupo: "Financeiro", sinonimos: ["insumo", "insumos", "saldo", "almoxarifado", "medicamento", "produto", "defensivo", "fertilizante"], descricao: "Estoque de insumos — saldos, movimentos e ajustes" },
  { id: "acao-conferir-estoque", tab: "estoque", label: "Conferir estoque", grupo: "Ações", acao: true, exigeLancamento: true, caminho: "/estoque?conferir=1", sinonimos: ["ajustar estoque", "ajuste de estoque", "contagem", "inventário", "somar estoque", "retirar do estoque", "conciliação"], descricao: "Somar, retirar ou informar a contagem de vários produtos de uma vez" },
  { id: "estoque-reposicao", tab: "estoque", label: "Reposição de estoque", grupo: "Financeiro", caminho: "/estoque?aba=reposicao", sinonimos: ["reposição", "estoque mínimo", "repor materiais"], descricao: "Saldos com necessidade ou aviso de reposição" },

  // — Pecuária: cadastro individual único, independentemente da finalidade —
  { id: "pec-rebanho", tab: "pec-rebanho", label: "Rebanho", grupo: "Pecuária", sinonimos: ["rebanho", "pecuária", "vaca", "vacas", "boi", "gado", "bovino", "animais", "brinco", "ficha do animal", "geral", "histórico do animal", "auditoria do animal", "lote", "movimentar", "saída", "pesagem", "peso", "gmd", "manejo"], descricao: "Cadastro de animais do rebanho" },
  { id: "pec-sanidade", tab: "pec-sanidade", label: "Sanidade", grupo: "Pecuária", sinonimos: ["vacina", "tratamento", "protocolo", "exame"], descricao: "Agenda e registros sanitários" },
  { id: "pec-relatorios", tab: "pec-relatorios", caminho: "/pecuaria/relatorios?tipo=partos", label: "Relatórios da Pecuária", grupo: "Pecuária", sinonimos: ["partos", "indicadores", "emissões", "exportar", "reprodução"], descricao: "Consultar partos, indicadores e emissões anteriores" },
  { id: "pec-bezerreiro", tab: "pec-bezerreiro", label: "Bezerreiro", grupo: "Pecuária", sinonimos: ["bezerros", "colostragem", "aleitamento", "coleiras", "localização", "entrada no bezerreiro", "regularizar participação"], descricao: "Animais, alimentação e colostro" },
  { id: "pec-nutricao", tab: "pec-nutricao", label: "Nutrição", grupo: "Pecuária", sinonimos: ["dieta", "receita", "consumo"], descricao: "Dietas e consumo por lote" },
  // — Leilões —
  { id: "lei-arremates", tab: "lei-arremates", label: "Arremates e vendas", grupo: "Leilões", sinonimos: ["leilão", "leilões", "arremate", "lote", "lance", "leiloeira", "nota de leilão"], descricao: "Arremates registrados e nota cheia" },
  { id: "lei-condominios", tab: "lei-condominios", label: "Condomínios", grupo: "Leilões", sinonimos: ["condomínio", "sócios", "sociedade", "cota", "percentual", "parceria"], descricao: "Animais com mais de um dono e a nossa parte" },
  { id: "acao-novo-arremate", caminho: "/leiloes/arremates/novo", exigeLancamento: true, tab: "lei-arremates", label: "Registrar arremate", grupo: "Ações", acao: true, sinonimos: ["novo arremate", "comprei no leilão", "arrematei"] },
  { id: "acao-novo-animal", caminho: "/pecuaria/rebanho/animais/novo", exigeLancamento: true, tab: "pec-rebanho", label: "Novo animal", grupo: "Ações", acao: true, sinonimos: ["cadastrar animal", "novo animal", "cadastrar gado", "nova vaca", "registrar gado", "novo bovino"], descricao: "Cadastrar um novo animal no rebanho" },


  // O destino é a seleção de animais. A busca nunca cria lançamentos ou pré-seleciona o grupo.
  { id: "acao-manejo-leite", tab: "pec-leite", label: "Medições e secagem em grupo", grupo: "Ações", acao: true, exigeLancamento: true,
    caminho: "/pecuaria/leite?leiteSecao=ordenhas&leiteModo=individual", sinonimos: ["registrar medições", "registrar secagem", "secagem coletiva", "controle leiteiro", "planilha de produção", "ordenha"] },
  { id: "acao-manejo-sanitario", tab: "pec-sanidade", label: "Manejo sanitário em grupo", grupo: "Ações", acao: true, exigeLancamento: true,
    caminho: "/pecuaria/sanidade?aba=animais", sinonimos: ["animais da sanidade", "sanidade animais", "selecionar animais", "aplicação sanitária coletiva", "coleta coletiva", "protocolos coletivos", "planilha de sanidade"] },


  // — Administração (rodapé da sidebar) —
  { id: "adm-cadastros", tab: "cadastros", label: "Configurações financeiras", grupo: "Administração", sinonimos: ["cadastros", "produtos", "fornecedores", "clientes", "registro"] },
  { id: "adm-config", tab: "config", label: "Configurações", grupo: "Administração", sinonimos: ["config", "ajustes", "preferências", "setup"] },
  { id: "adm-sitios", tab: "sitios", label: "Sítios", grupo: "Administração", sinonimos: ["sítio", "propriedades", "propriedade", "fazendas", "unidades", "cadastrar sítio"] },
  { id: "adm-acessos", tab: "acessos", label: "Acessos", grupo: "Administração", sinonimos: ["permissões", "usuários", "perfis", "convidar", "permissão", "papéis"] },

  // — Ações (atalhos para a aba certa) —
  { id: "acao-lancar-gasto", tab: "lancar", label: "Abrir operações", grupo: "Ações", acao: true, sinonimos: ["nova despesa", "registrar saída", "novo lançamento", "lançar despesa", "registrar gasto"], descricao: "Consultar operações e iniciar um novo registro" },
  { id: "acao-relatorio", tab: "relatorios", caminho: "/relatorios/novo", label: "Criar relatório do zero", grupo: "Ações", acao: true, sinonimos: ["novo relatório", "montar relatório", "personalizar", "construtor", "selecionar campos", "criar gráfico", "exportar csv"], descricao: "Escolher campos e organizar as seções do relatório" },
  { id: "acao-cadastros", tab: "cadastros", label: "Cadastros", grupo: "Ações", acao: true, sinonimos: ["produtos", "fornecedores", "registrar cadastro"], descricao: "Abrir os cadastros" },
  { id: "avisos", tab: "avisos", label: "Avisos gerais", grupo: "Gestão", sinonimos: ["avisos gerenciais", "kanban", "agenda de avisos"] },
  { id: "estoque-avisos", tab: "estoque-avisos", label: "Avisos de estoque", grupo: "Financeiro", sinonimos: ["avisos estoque", "reposição", "mínimo", "conferência"] },
  { id: "financeiro-avisos", tab: "financeiro-avisos", label: "Avisos financeiros", grupo: "Financeiro", exigeValores: true, sinonimos: ["avisos financeiro", "vencimentos", "compromissos"] },
  { id: "pec-avisos", tab: "pec-avisos", label: "Avisos da pecuária", grupo: "Pecuária", sinonimos: ["avisos pecuária", "sanidade", "reprodução", "nutrição"] },
  { id: "gerencial", tab: "gerencial", label: "Painel administrativo", grupo: "Administração", sinonimos: ["gestão", "gerencial", "indicadores", "visão da fazenda"] },
  { id: "pec-animais", tab: "pec-rebanho", label: "Animais", grupo: "Pecuária", caminho: "/pecuaria/rebanho/animais", sinonimos: ["brinco", "sisbov", "cadastro", "rebanho"] },
  { id: "pec-lotes", tab: "pec-rebanho", label: "Lotes de animais", grupo: "Pecuária", caminho: "/pecuaria/rebanho/lotes" },
  { id: "pec-reproducao", tab: "pec-reproducao", label: "Reprodução", grupo: "Pecuária", sinonimos: ["inseminação", "cobertura", "gestação", "tentativas", "transferência de embrião", "ciclos"] },
  { id: "pec-visitas", tab: "pec-visitas", label: "Visitas veterinárias", grupo: "Pecuária", sinonimos: ["atendimento", "veterinário", "agenda", "planner"] },
  { id: "pec-leite", tab: "pec-leite", label: "Leite", grupo: "Pecuária", sinonimos: ["produção", "ordenha", "lactação"] },
  ...[
    ["ordenhas", "Ordenhas", "aferição controle leiteiro individual medição total diário planilha excel"],
    ["producao", "Produção de leite", "custo litro cobertura"],
    ["estoque", "Estoque de leite", "saldo origens parcelas"],
    ["coletas", "Coletas de leite", "retiradas entregas"],
    ["qualidade", "Qualidade do leite", "amostras laudos laboratório ccs cbt gordura proteína"],
    ["vendas", "Vendas de leite", "comercialização comprador fechamento preço"],
    ["destinos", "Alimentação e descarte do leite", "consumo fornecimento casa funcionários"],
    ["relatorios", "Relatórios do leite", "emissões exportação"],
    ["configuracoes", "Configurações de produção", "tanques recipientes ordenha posições vigência"],
  ].map(([secao, label, termos]) => ({ id: `leite-${secao}`, tab: "pec-leite" as Tab, label, grupo: "Pecuária" as GrupoComando, caminho: `/pecuaria/leite?leiteSecao=${secao}`, sinonimos: termos.split(" ") })),
  ...[
    ["ciclos", "Animais e acompanhamentos", "manejo reprodutivo matrizes pré-parto seleção tentativas avaliação gestação inseminação cobertura diagnóstico DG"],
    ["historico", "Histórico reprodutivo", "reprodução últimas movimentações eventos partos avaliações diagnósticos tentativas ciclos restrições"],
    ["geral", "Visão geral da reprodução", "painel reprodução"],
    ["programacoes", "Programações de protocolos", "iatf rodadas tarefas agenda etapas automação atendimento coletivo"],
    ["partos", "Partos", "nascimentos crias aborto natimorto"],
    // Aba oculta por ora; a busca leva aos Relatórios da Pecuária.
    // ["indicadores", "Indicadores reprodutivos", "fertilidade concepção iep"],
  ].map(([rotina, label, termos]) => ({ id: `repro-${rotina}`, tab: "pec-reproducao" as Tab, label, grupo: "Pecuária" as GrupoComando, caminho: `/pecuaria/reproducao?rotina=${rotina}`, sinonimos: termos.split(" ") })),
  { id: "repro-filas", tab: "pec-reproducao", label: "Filas de manejo reprodutivo", grupo: "Pecuária", caminho: "/pecuaria/reproducao?rotina=ciclos&visao=filas", sinonimos: ["aptidão", "pendências", "avaliações", "reconfirmação"] },
  ...[
    ["agenda", "Agenda sanitária", "tarefas protocolos rodadas"], ["ocorrencias", "Ocorrências sanitárias", "doenças tratamentos"],
    ["aplicacoes", "Aplicações sanitárias", "vacinas medicamentos"], ["exames", "Exames", "coletas resultados"], ["carencias", "Carências", "leite carne prazos"],
  ].map(([aba, label, termos]) => ({ id: `sanidade-${aba}`, tab: "pec-sanidade" as Tab, label, grupo: "Pecuária" as GrupoComando, caminho: `/pecuaria/sanidade?aba=${aba}`, sinonimos: termos.split(" ") })),
  { id: "nutricao-receitas", tab: "pec-nutricao", label: "Receitas nutricionais", grupo: "Pecuária", caminho: "/pecuaria/nutricao?aba=receitas", sinonimos: ["dietas", "ingredientes", "ração"] },
  { id: "nutricao-fechamentos", tab: "pec-nutricao", label: "Fechamentos nutricionais", grupo: "Pecuária", caminho: "/pecuaria/nutricao?aba=fechamentos", sinonimos: ["consumo", "conferência", "nutrição"] },
  { id: "config-estoque-fazenda", tab: "cadastros", label: "Estoque da fazenda", grupo: "Financeiro", caminho: "/financeiro/configuracoes?aba=modo#estoque-da-fazenda", sinonimos: ["controle de estoque", "estoque único", "saldo compartilhado", "estoque por sítio"] },
  ...[
    ["contas", "Contas financeiras", "cadastro conta bancária"],
    ["modo", "Modo de operação financeira", "gastos contas banco referência pagamentos configuração"],
    ["parceiros", "Clientes e fornecedores", "parceiros documento contato"], ["categorias", "Categorias financeiras", "classificação plano de contas"],
    ["centros", "Centros de custo", "centro gerencial"], ["grupos", "Grupos de categorias", "grupo financeiro"], ["produtos", "Cadastro de produtos", "insumos"],
  ].map(([aba, label, termos]) => ({ id: `cadastro-${aba}`, tab: "cadastros" as Tab, label, grupo: "Financeiro" as GrupoComando, caminho: `/financeiro/configuracoes?aba=${aba}`, sinonimos: termos.split(" ") })),
  ...[
    ["rebanho/categorias", "Categorias do rebanho", "regras animais"], ["rebanho/motivos", "Motivos de baixa", "baixas morte venda descarte"],
    ["genetica/racas", "Raças", "genética composição racial"], ["genetica/genitores", "Genitores externos", "touros doadoras filiação genética"],
    ["genetica/material-genetico", "Material genético", "sêmen embriões doadoras touros genética"],
    ["sanidade/protocolos", "Protocolos sanitários", "modelos etapas versão"], ["sanidade/doencas", "Doenças", "sanidade diagnósticos"],
    ["sanidade/tipos-exame", "Tipos de exame", "formatos resultados sanidade"], ["sanidade/tipos-aplicacao", "Tipos de aplicação", "vacinas medicamentos sanidade"],
    ["reproducao/protocolos", "Modelos de protocolos reprodutivos", "reprodução protocolos modelos IATF TETF etapas"],
    ["reproducao/previsao-parto", "Previsão de parto", "configuração parâmetros duração gestação idade embrião transferência"],
    ["reproducao/politica", "Política reprodutiva e acompanhamento", "reprodução aptidão idade peso PEV prazo diagnóstico reconfirmação"],
    ["reproducao/avaliacao", "Campos e encaminhamentos da avaliação", "reprodução catálogo avaliação exame útero ovários conduta"],
    ["reproducao/alertas", "Alertas operacionais da reprodução", "reprodução prazo atenção avaliação encaminhamento preparo aviso de secagem lactação"],
    ["reproducao/regras-sanitarias", "Regras sanitárias e impactos em protocolos", "reprodução doença procedimento bloqueio retirada impacto"],
  ].map(([rota, label, termos]) => ({ id: `config-pec-${rota}`, tab: "config" as Tab, label, grupo: "Pecuária" as GrupoComando, caminho: `/configuracoes/pecuaria/${rota}`, sinonimos: termos.split(" ") })),
  { id: "acao-nova-operacao", tab: "lancar", label: "Nova operação", grupo: "Ações", acao: true, exigeLancamento: true, caminho: "/financeiro/operacoes/nova", sinonimos: ["registrar compra", "registrar venda", "lançar despesa"] },
  { id: "acao-nova-visita", tab: "pec-visitas", label: "Planejar visita", grupo: "Ações", acao: true, exigeLancamento: true, caminho: "/pecuaria/visitas/nova", sinonimos: ["nova visita", "veterinário"] },

  { id: "tablet-registro", tab: "pec-sanidade", label: "Registrar aplicações no tablet", grupo: "Pecuária", caminho: "/pecuaria/sanidade/tablet", sinonimos: ["medicamentos", "tratamento", "vacas"] },
  { id: "tablet-aprovacao", tab: "pec-sanidade", label: "Aprovação de aplicações do tablet", grupo: "Pecuária", caminho: "/pecuaria/sanidade/tablet/aprovacao", sinonimos: ["conferir", "pendentes"] },
  { id: "tablet-templates", tab: "pec-sanidade", label: "Templates por doença no tablet", grupo: "Pecuária", caminho: "/pecuaria/sanidade/tablet/templates", sinonimos: ["modelo", "medicamentos"] },
];

export const COMANDOS: Comando[] = comandosBase.map(c => ({ ...c,
  exigeValores: c.exigeValores ?? ["dashboard", "gastos", "caixinha", "relatorio"].includes(c.tab),
  caminho: c.caminho ?? tabToPath(c.tab),
}));

// IDs (do array COMANDOS) curados para a tela vazia — o primeiro Painel/Dashboard
// de cada módulo + os destinos-topo do Financeiro, em ordem de navegação.
const CURADORIA_IDS = [
  "fin-dashboard",
  "fin-gastos",
  "fin-lancar",
  "relatorios",
  "pec-rebanho",
];

// ── Normalização ────────────────────────────────────────────────────────────
// minúsculas + remove acentos (NFD) — busca tolerante: "nutricao" acha "Nutrição".
function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function tokens(q: string): string[] {
  return normalizar(q).split(/\s+/).filter(Boolean);
}

// Posições de rank (menor = melhor):
//  0 label começa com a query inteira
//  1 alguma palavra do label começa com a query inteira
//  2 label contém a query inteira (substring)
//  3 sinônimo OU grupo casa (fallback)
function rankComando(c: Comando, qFull: string): number {
  const label = normalizar(c.label);
  const grupo = normalizar(c.grupo);
  const sins = (c.sinonimos || []).map(normalizar);

  if (label.startsWith(qFull)) return 0;
  if (label.split(/\s+/).some((w) => w.startsWith(qFull))) return 1;
  if (label.includes(qFull)) return 2;
  if (sins.some((s) => s.includes(qFull)) || grupo.includes(qFull)) return 3;
  return 4; // não casou no full — só sobreviveu pelo filtro por tokens
}

// Um comando "casa" o token se ele aparece (substring) em label, grupo ou sinônimo.
function casaToken(c: Comando, t: string): boolean {
  if (normalizar(c.label).includes(t)) return true;
  if (normalizar(c.grupo).includes(t)) return true;
  if (c.descricao && normalizar(c.descricao).includes(t)) return true;
  return (c.sinonimos || []).some((s) => normalizar(s).includes(t));
}

/**
 * Busca pura sobre `comandos`. Query vazia → curadoria de destinos-topo
 * (na ordem de navegação). Senão filtra por TODOS os tokens (AND) e ranqueia,
 * mantendo a ordem original como desempate estável. Limita a ~24 resultados.
 */
export function buscar(comandos: Comando[], q: string): Comando[] {
  const ts = tokens(q);

  // Query vazia → curadoria (na ordem do CURADORIA_IDS, só o que existe na lista).
  if (ts.length === 0) {
    const out: Comando[] = [];
    for (const id of CURADORIA_IDS) {
      const c = comandos.find((x) => x.id === id);
      if (c) out.push(c);
    }
    return out;
  }

  const qFull = normalizar(q).replace(/\s+/g, " ").trim();

  // Filtra: precisa casar TODOS os tokens.
  const candidatos = comandos
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => ts.every((t) => casaToken(c, t)));

  // Ordena por rank; desempate pela ordem original (estável).
  candidatos.sort((a, b) => {
    const ra = rankComando(a.c, qFull);
    const rb = rankComando(b.c, qFull);
    if (ra !== rb) return ra - rb;
    return a.i - b.i;
  });

  return candidatos.slice(0, 24).map(({ c }) => c);
}

// ── Famílias de registros (mini abas da busca global) ───────────────────────
// Agrupa os `tipo` devolvidos pelo servidor em famílias de leitura. A ordem é a
// de exibição: o animal vem antes dos fatos e documentos ligados a ele.
export const FAMILIAS_REGISTRO = ["Animais", "Reprodução", "Sanidade", "Leite", "Nutrição", "Financeiro", "Estoque", "Cadastros", "Administração", "Outros"] as const;
export type FamiliaRegistro = typeof FAMILIAS_REGISTRO[number];
const FAMILIA_POR_TIPO: Record<string, FamiliaRegistro> = {
  animal: "Animais", lote: "Animais",
  tentativa: "Reprodução", parto: "Reprodução", visita: "Reprodução",
  ocorrencia: "Sanidade", aplicacao: "Sanidade", exame: "Sanidade",
  "producao-leite": "Leite", "amostra-leite": "Leite", "coleta-leite": "Leite", "venda-leite": "Leite", "emissao-leite": "Leite", tanque: "Leite",
  dieta: "Nutrição", "fechamento-nutricao": "Nutrição",
  "transacao-avulsa": "Financeiro", operacao: "Financeiro", conta: "Financeiro", compromisso: "Financeiro", "relatorio-financeiro": "Financeiro", documento: "Financeiro", parceiro: "Financeiro",
  produto: "Estoque", partida: "Estoque", "movimento-estoque": "Estoque",
  categoria: "Cadastros", centro: "Cadastros", grupo: "Cadastros", protocolo: "Cadastros", genitor: "Cadastros", raca: "Cadastros",
  "categoria-animal": "Cadastros", doenca: "Cadastros", "tipo-exame": "Cadastros", "tipo-aplicacao": "Cadastros", material: "Cadastros",
  sitio: "Administração", usuario: "Administração",
};
/** Família de um registro; programações seguem a aba de destino (sanitária ou reprodutiva). */
export function familiaDoRegistro(r: Pick<ResultadoBusca, "tipo" | "tab">): FamiliaRegistro {
  if (r.tipo === "programacao") return r.tab === "pec-sanidade" ? "Sanidade" : "Reprodução";
  return FAMILIA_POR_TIPO[r.tipo] ?? "Outros";
}
/** Registros agrupados por família, na ordem de FAMILIAS_REGISTRO, preservando a ordem do servidor dentro de cada uma. */
export function agruparPorFamilia(itens: ResultadoBusca[]): { familia: FamiliaRegistro; itens: ResultadoBusca[] }[] {
  const mapa = new Map<FamiliaRegistro, ResultadoBusca[]>();
  for (const r of itens) { const f = familiaDoRegistro(r); mapa.set(f, [...(mapa.get(f) ?? []), r]); }
  return FAMILIAS_REGISTRO.filter(f => mapa.has(f)).map(f => ({ familia: f, itens: mapa.get(f)! }));
}
