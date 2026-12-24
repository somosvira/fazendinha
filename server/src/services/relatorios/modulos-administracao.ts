import { prisma } from "../../db.js";
import {
  gestaoRestrita,
  normalizarAreas,
  PAPEIS,
  pecuariaSomenteLeitura,
  temArea,
  temPermissao,
} from "../auth/papeis.js";
import { podeVerDadosSalariais } from "../financeiro/visibilidade.js";
import { podeVerValoresFinanceiros } from "../pecuaria/custos/permissoes.js";
import { lista, rotulo, simNao, texto, type Acesso, type ConsultaModulo } from "./modulos-comum.js";

const papeis: Record<string, [string, string]> = {
  proprietario: ["Proprietário", "Administra os acessos e acompanha todas as áreas."],
  secretaria: ["Secretária / Administrativo", "Registra operações e organiza os cadastros financeiros."],
  contador: ["Contador / BPO", "Consulta, concilia e exporta relatórios financeiros."],
  gestor: ["Gerente da fazenda", "Acompanha a operação e o desempenho da fazenda."],
  consulta: ["Sócio / Consulta", "Consulta a visão geral e os relatórios financeiros."],
};
const abas: Record<string, string> = {
  dashboard: "Visão geral",
  lancar: "Operações",
  gastos: "Compromissos",
  caixinha: "Contas e extratos",
  cadastros: "Configurações financeiras",
  relatorio: "Relatórios",
  pessoas: "Pessoas (legada)",
  ia: "IA (suspensa)",
};
const flags = {
  gerenciarAcessos: "Gerencia acessos",
  exportar: "Pode exportar",
  lancar: "Pode lançar",
  verValores: "Vê valores",
  verSalarios: "Permite análise salarial",
  pecuariaSomenteLeitura: "Pecuária somente para consulta",
  restringirGestao: "Restringe gestão",
  enviarAplicacoesTablet: "Envia aplicações pelo tablet",
  revisarAplicacoesTablet: "Revisa aplicações do tablet",
  gerenciarTemplatesTablet: "Gerencia modelos do tablet",
};
const camposAcesso = [
  simNao("financeiro", "Área Financeiro"),
  simNao("pecuaria", "Área Pecuária"),
  texto("abas", "Abas configuradas"),
  ...Object.entries(flags).map(([id, nome]) => simNao(id, nome)),
];
const iguais = (a: string[], b: string[]) => a.every((v) => b.includes(v)) && b.every((v) => a.includes(v));
type Configuracao = { areas: string[]; abas: string[]; flags: string[] };
const abasConfiguradas = (p: Configuracao) => lista(p.abas.map((a) => abas[a] ?? a));
function configuracao(p: Configuracao) {
  const areas = normalizarAreas(p.areas);
  return {
    financeiro: areas.includes("financeiro"),
    pecuaria: areas.includes("pecuaria"),
    abas: abasConfiguradas(p),
    ...Object.fromEntries(Object.keys(flags).map((k) => [k, p.flags.includes(k)])),
  };
}

function acessoConta(u: Configuracao & { id: number; dono: boolean }) {
  // As áreas e ações de uma conta concreta incluem os privilégios do dono
  // e as condições de cada ação, mesmo quando as flags isoladas divergem.
  const pecuaria = temArea(u, "pecuaria");
  return {
    financeiro: temArea(u, "financeiro"),
    pecuaria,
    abas: abasConfiguradas(u),
    gerenciarAcessos: temPermissao(u, "gerenciarAcessos"),
    exportar: temPermissao(u, "exportar"),
    lancar: temPermissao(u, "lancar"),
    verValores: podeVerValoresFinanceiros(u),
    verSalarios: podeVerDadosSalariais(u),
    pecuariaSomenteLeitura: pecuaria && pecuariaSomenteLeitura(u),
    restringirGestao: gestaoRestrita(u),
    enviarAplicacoesTablet: pecuaria && temPermissao(u, "enviarAplicacoesTablet"),
    revisarAplicacoesTablet: pecuaria && temPermissao(u, "revisarAplicacoesTablet"),
    gerenciarTemplatesTablet: pecuaria && temPermissao(u, "gerenciarTemplatesTablet"),
  };
}

export function consultasAdministracao(acesso: Acesso): ConsultaModulo[] {
  const eixo = "Administração";
  return [
    {
      id: "adm-papeis",
      eixo,
      nome: "Papéis e permissões padrão",
      linha: "papel",
      periodo: false,
      aviso:
        "As permissões individuais podem ser diferentes do padrão de cada papel. Consulte Acessos personalizados para conferir as exceções.",
      campos: [texto("papel", "Papel padrão"), texto("descricao", "Descrição"), ...camposAcesso],
      padrao: ["papel", "descricao", "gerenciarAcessos", "exportar"],
      modelo: { id: 1015, descricao: "Confira as áreas, abas e permissões previstas em cada papel de acesso." },
      consultar: async () => ({
        linhas: Object.entries(PAPEIS).map(([id, p]) => ({
          papel: papeis[id]?.[0] ?? id,
          descricao: papeis[id]?.[1] ?? null,
          ...configuracao(p),
        })),
      }),
    },
    {
      id: "adm-acessos",
      eixo,
      nome: "Acessos personalizados",
      linha: "conta de usuário",
      periodo: false,
      aviso:
        "Áreas e ações consideram as regras de acesso, inclusive o acesso integral da conta dona. As abas e a personalização mostram o cadastro. Contas inativas ou pendentes não têm acesso até a ativação.",
      campos: [
        texto("nome", "Usuário"),
        texto("papel", "Papel cadastrado"),
        texto("status", "Situação do acesso"),
        simNao(
          "personalizado",
          "Permissões personalizadas",
          "Compara as áreas, abas e permissões cadastradas com o padrão atual do papel.",
        ),
        simNao("dono", "Conta dona"),
        texto("ultimo", "Último acesso (UTC)"),
        ...camposAcesso,
      ],
      padrao: ["nome", "papel", "status", "dono", "personalizado"],
      async consultar(c) {
        const registros = await prisma.usuario.findMany({
          select: {
            id: true,
            nome: true,
            papel: true,
            abas: true,
            areas: true,
            flags: true,
            status: true,
            dono: true,
            ultimoAcesso: true,
          },
          orderBy: [{ nome: "asc" }, { id: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: registros.map((u) => {
            const p = Object.hasOwn(PAPEIS, u.papel) ? PAPEIS[u.papel] : null;
            return {
              nome: u.nome,
              papel: papeis[u.papel]?.[0] ?? u.papel,
              status: rotulo(u.status),
              dono: u.dono,
              personalizado:
                !p ||
                !iguais(normalizarAreas(u.areas), p.areas) ||
                !iguais(u.abas, p.abas) ||
                !iguais(u.flags, p.flags),
              ultimo: u.ultimoAcesso?.toISOString() ?? null,
              ...acessoConta(u),
            };
          }),
        };
      },
    },
    {
      id: "adm-sitio",
      eixo,
      nome: "Cadastro do sítio",
      linha: "sítio",
      periodo: false,
      campos: [
        texto("nome", "Sítio"),
        texto("apelido", "Apelido histórico"),
        texto("cidade", "Cidade"),
        texto("uf", "UF"),
        simNao("principal", "Sítio principal"),
        simNao("ativo", "Sítio ativo"),
        ...(acesso.financeiro ? [texto("modo", "Modo financeiro")] : []),
      ],
      padrao: ["nome", "cidade", "uf", "principal"],
      async consultar(c) {
        const sitios = await prisma.propriedade.findMany({
          where: { id: c.propriedadeId, ativo: true },
          select: {
            nome: true,
            apelido: true,
            cidade: true,
            uf: true,
            principal: true,
            ativo: true,
            modoFinanceiro: acesso.financeiro,
          },
        });
        return { linhas: sitios.map(({ modoFinanceiro, ...s }) => ({ ...s, modo: rotulo(modoFinanceiro) })) };
      },
    },
  ];
}
