/* Rio Novo — controle de acesso e permissões.
 * Port de src/dataAcessos.js do handoff de design. Dado estático (frontend-only):
 * o backend ainda não modela usuários/papéis. App.tsx mantém isto em estado.
 */

export type Aba = { id: string; label: string; desc: string };
export type Flag = { id: string; label: string; desc: string };
export type Area = { id: string; label: string; desc: string };
export type Papel = { nome: string; desc: string; abas: string[]; areas: string[]; flags: string[] };
export type User = {
  id: string;
  nome: string;
  email: string;
  inicial: string;
  papel: string; // chave de PAPEIS ou "personalizado"
  status: "ativo" | "pendente" | "inativo";
  ultimoAcesso: string;
  abas: string[];
  areas?: string[];
  flags: string[];
  dono?: boolean;
};

export const UPDATED_AT = "04/mai/2026, recebido do BPO";

// Abas do sistema (ordem de exibição na navegação)
export const ABAS: Aba[] = [
  { id: "dashboard", label: "Visão geral", desc: "Saldos, realizado e compromissos" },
  { id: "lancar", label: "Operações", desc: "Compras, vendas, serviços e demais fatos de negócio" },
  { id: "gastos", label: "Compromissos", desc: "Valores futuros a pagar e a receber" },
  { id: "caixinha", label: "Contas e extratos", desc: "Saldos, extratos e transferências entre contas" },
  { id: "cadastros", label: "Configurações financeiras", desc: "Contas, caixas, clientes e fornecedores" },
  // "plano" (Categorias) e "ia" (IA financeira) ocultos até terem backend real —
  // as telas ainda usam dados mock. Reversível: reinserir aqui religa a aba.
  { id: "relatorio", label: "Relatórios financeiros", desc: "Consultar relatórios de Financeiro, Pessoas e Folha conforme as permissões de valores" },
];

export const AREAS: Area[] = [
  { id: "financeiro", label: "Financeiro", desc: "Inclui Pessoas e Folha de pagamento. A permissão de valores também libera salários." },
  { id: "pecuaria", label: "Pecuária", desc: "Rebanho, lotes, genética, sanidade, pesagens e nutrição" },
  { id: "leiloes", label: "Leilões", desc: "Arremates, vendas e condomínios de animais" },
];

// Permissões sensíveis (além da visibilidade de abas)
export const FLAGS: Flag[] = [
  { id: "pecuariaSomenteLeitura", label: "Pecuária somente para consulta", desc: "Bloquear alterações na Pecuária sem impedir lançamentos no Financeiro e no Estoque" },
  { id: "restringirGestao", label: "Restringir gestão", desc: "Bloquear Painel administrativo e Configurações gerais para quem não administra acessos" },
  { id: "enviarAplicacoesTablet", label: "Enviar aplicações pelo tablet", desc: "Registrar aplicações para revisão em Sanidade" },
  { id: "revisarAplicacoesTablet", label: "Revisar aplicações do tablet", desc: "Aprovar com baixa de estoque ou devolver com motivo" },
  { id: "gerenciarTemplatesTablet", label: "Gerenciar templates do tablet", desc: "Escolher os produtos de cada template por sítio" },
  { id: "verValores", label: "Ver valores em R$", desc: "Sem isso, vê estrutura e categorias mas com valores ocultos" },
  { id: "verSalarios", label: "Análises financeiras com salários", desc: "Permite incluir dados salariais no painel gerencial, em metas e no assistente" },
  { id: "lancar", label: "Registrar operações", desc: "Criar compras, vendas, serviços e seus efeitos financeiros" },
  { id: "exportar", label: "Exportar / baixar", desc: "Gerar relatórios e baixar Excel, PDF e CSV" },
  { id: "gerenciarAcessos", label: "Gerenciar acessos", desc: "Convidar pessoas e definir permissões (admin)" },
];

// Papéis (presets de permissão)
export const PAPEIS: Record<string, Papel> = {
  proprietario: {
    nome: "Proprietário",
    desc: "Acesso total. Gerencia quem entra e o que cada um vê.",
    abas: ["dashboard", "gastos", "lancar", "caixinha", "cadastros", "relatorio"],
    areas: AREAS.map((a) => a.id),
    flags: ["verValores", "verSalarios", "lancar", "exportar", "gerenciarAcessos"],
  },
  secretaria: {
    nome: "Secretária / Administrativo",
    desc: "Opera o dia a dia: lança gastos e organiza categorias.",
    abas: ["gastos", "lancar", "caixinha", "cadastros"],
    areas: ["financeiro"],
    flags: ["verValores", "verSalarios", "lancar"],
  },
  contador: {
    nome: "Contador / BPO",
    desc: "Lê e concilia. Exporta relatórios. Não lança no operacional.",
    abas: ["dashboard", "gastos", "caixinha", "cadastros", "relatorio"],
    areas: ["financeiro"],
    flags: ["verValores", "verSalarios", "exportar"],
  },
  gestor: {
    nome: "Gerente da fazenda",
    desc: "Acompanha operação e desempenho, sem dados de folha.",
    abas: ["dashboard", "gastos", "ia", "relatorio"],
    areas: AREAS.map((a) => a.id),
    flags: ["verValores", "verInvestimento"],
  },
  consulta: {
    nome: "Sócio / Consulta",
    desc: "Apenas leitura do panorama. Não vê detalhe operacional.",
    abas: ["dashboard", "relatorio"],
    areas: ["financeiro"],
    flags: ["verValores", "verInvestimento"],
  },
};

export const usuarios: User[] = [
  {
    id: "marco",
    nome: "Marco Antônio",
    email: "marco@rionovo.agr.br",
    inicial: "M",
    papel: "proprietario",
    status: "ativo",
    ultimoAcesso: "agora",
    abas: ["dashboard", "gastos", "lancar", "caixinha", "plano", "ia", "relatorio"],
    flags: ["verValores", "verSalarios", "lancar", "exportar", "gerenciarAcessos"],
    dono: true,
  },
  {
    id: "sandra",
    nome: "Sandra Oliveira",
    email: "sandra.adm@rionovo.agr.br",
    inicial: "S",
    papel: "secretaria",
    status: "ativo",
    ultimoAcesso: "há 12 min",
    abas: ["gastos", "lancar", "caixinha", "plano", "ia"],
    flags: ["verValores", "verSalarios", "lancar"],
  },
  {
    id: "aline",
    nome: "Aline Souza",
    email: "aline@contabilidadesouza.com.br",
    inicial: "A",
    papel: "contador",
    status: "ativo",
    ultimoAcesso: "há 2 dias",
    abas: ["dashboard", "gastos", "plano", "relatorio"],
    flags: ["verValores", "verSalarios", "exportar"],
  },
  {
    id: "roberto",
    nome: "Roberto Dias",
    email: "roberto.capataz@rionovo.agr.br",
    inicial: "R",
    papel: "gestor",
    status: "ativo",
    ultimoAcesso: "há 5 h",
    abas: ["dashboard", "gastos", "ia", "relatorio"],
    flags: ["verValores", "verInvestimento"],
  },
  {
    id: "joaopedro",
    nome: "João Pedro (filho)",
    email: "jp@rionovo.agr.br",
    inicial: "J",
    papel: "consulta",
    status: "ativo",
    ultimoAcesso: "há 1 semana",
    abas: ["dashboard", "relatorio"],
    flags: ["verValores", "verInvestimento"],
  },
  {
    id: "convite1",
    nome: "Dr. Henrique Vasconcelos",
    email: "henrique@vetvale.com.br",
    inicial: "H",
    papel: "gestor",
    status: "pendente",
    ultimoAcesso: "convite enviado há 1 dia",
    abas: ["dashboard", "ia"],
    flags: ["verValores"],
  },
];
