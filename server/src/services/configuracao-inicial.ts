// Configuração inicial (#412): o progresso por eixo é calculado dos próprios cadastros.
// Itens com padrão pronto (catálogos pré-carregados, ordenhas padrão) contam como concluídos
// quando alguém marca "conferido"; um sítio pode marcar que um eixo não se aplica a ele.
import { z } from "zod";
import { prisma } from "../db.js";
import { temArea, temPermissao } from "./auth/papeis.js";
import type { UsuarioContexto } from "./auth/sessao.js";
import { hojeFazendaDate } from "./pecuaria/rebanho/regras.js";

export type EixoId = "sitios" | "financeiro" | "rebanho" | "genetica" | "leite" | "reproducao" | "sanidade" | "nutricao";
export type SituacaoItem = "configurado" | "conferido" | "conferir" | "pendente" | "nao_se_aplica" | "opcional";

type DefinicaoItem = { id: string; essencial: boolean; conferivel?: boolean };
type DefinicaoEixo = { id: EixoId; porSitio: boolean; podeNaoSeAplicar?: boolean; itens: DefinicaoItem[] };

export const EIXOS: DefinicaoEixo[] = [
  { id: "sitios", porSitio: false, itens: [{ id: "sitios.cadastro", essencial: true, conferivel: true }, { id: "sitios.acessos", essencial: false }] },
  { id: "financeiro", porSitio: false, itens: [{ id: "financeiro.categorias", essencial: true, conferivel: true }] },
  { id: "rebanho", porSitio: false, itens: [{ id: "rebanho.cadastros", essencial: true, conferivel: true }] },
  { id: "leite", porSitio: true, podeNaoSeAplicar: true, itens: [
    { id: "leite.ordenhas", essencial: true, conferivel: true }, { id: "leite.tanques", essencial: true },
    { id: "leite.bezerreiro", essencial: true }, { id: "leite.coleta", essencial: false }] },
  { id: "reproducao", porSitio: true, itens: [
    { id: "reproducao.politica", essencial: true }, { id: "reproducao.protocolos", essencial: false },
    { id: "reproducao.avaliacao", essencial: false }, { id: "reproducao.alertas", essencial: false }, { id: "reproducao.regras", essencial: false }] },
  { id: "sanidade", porSitio: false, itens: [{ id: "sanidade.doencas", essencial: true, conferivel: true }, { id: "sanidade.protocolos", essencial: false }, { id: "sanidade.alertas", essencial: false }] },
  { id: "nutricao", porSitio: true, itens: [{ id: "nutricao.fechamento", essencial: true }] },
  { id: "genetica", porSitio: false, itens: [{ id: "genetica.racas", essencial: true }, { id: "genetica.genitores", essencial: false }, { id: "genetica.material", essencial: false }] },
];
const ITENS_CONFERIVEIS = new Set(EIXOS.flatMap((e) => e.itens.filter((i) => i.conferivel).map((i) => i.id)));
const EIXOS_NAO_SE_APLICA = new Set(EIXOS.filter((e) => e.podeNaoSeAplicar).map((e) => e.id));

/** Quem pode configurar: dono ou perfil com lançar + cadastros (mesma regra das configurações da Pecuária). */
export function podeConfigurar(u: UsuarioContexto) {
  return u.dono || (u.flags.includes("lancar") && u.abas.includes("cadastros"));
}
/** Eixos que o perfil enxerga: Sítios só para quem administra, Financeiro com Categorias, o resto com a Pecuária. */
export function eixoVisivel(u: UsuarioContexto, eixo: EixoId) {
  if (eixo === "sitios") return temPermissao(u, "gerenciarAcessos");
  if (eixo === "financeiro") return temArea(u, "financeiro") && (u.dono || u.abas.includes("cadastros"));
  return temArea(u, "pecuaria");
}

export type ItemStatus = { id: string; essencial: boolean; situacao: SituacaoItem; detalhe?: string; conferidoEm?: string; conferidoPor?: string | null };
export type EscopoStatus = { sitio: { id: number; nome: string } | null; naoSeAplica: boolean; itens: ItemStatus[]; concluido: boolean };
export type EixoStatus = { id: EixoId; porSitio: boolean; podeNaoSeAplicar: boolean; escopos: EscopoStatus[]; concluido: boolean };
export type StatusConfiguracaoInicial = { podeConfigurar: boolean; dispensado: boolean; eixos: EixoStatus[]; concluidos: number; total: number; pendente: boolean };

const CONCLUIDO = new Set<SituacaoItem>(["configurado", "conferido", "nao_se_aplica", "opcional"]);

async function fatosPorSitio(sitios: number[]) {
  if (!sitios.length) return null;
  const [ordenhas, tanques, bezerreiro, fases, coleta, elegibilidade, acompanhamento, nutricao] = await Promise.all([
    // Mesma vigência da folha de produção. Uma troca agendada para amanhã
    // não dispensa o tanque de hoje nem substitui o padrão a conferir.
    prisma.configuracaoOrdenha.findMany({
      where: { propriedadeId: { in: sitios }, vigenteDesde: { lte: hojeFazendaDate() } },
      select: { propriedadeId: true, inicial: true, fonteProducao: true },
      orderBy: [{ propriedadeId: "asc" }, { vigenteDesde: "desc" }],
      distinct: ["propriedadeId"],
    }),
    prisma.tanqueLeite.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios }, ativo: true }, _count: true }),
    prisma.configuracaoBezerreiro.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios } }, _count: true }),
    prisma.faseBezerreiroVersao.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios } }, _count: true }),
    prisma.programacaoRetiradaLeite.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios } }, _count: true }),
    prisma.politicaElegibilidadeReprodutiva.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios } }, _count: true }),
    prisma.politicaAcompanhamentoReprodutivo.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios } }, _count: true }),
    prisma.configuracaoNutricao.groupBy({ by: ["propriedadeId"], where: { propriedadeId: { in: sitios }, loteId: null }, _count: true }),
  ]);
  const tem = (lista: { propriedadeId: number }[]) => new Set(lista.map((l) => l.propriedadeId));
  return {
    vigente: new Map(ordenhas.map(o => [o.propriedadeId, o])),
    tanques: tem(tanques), bezerreiro: new Set([...tem(bezerreiro), ...tem(fases)]), coleta: tem(coleta),
    elegibilidade: tem(elegibilidade), acompanhamento: tem(acompanhamento), nutricao: tem(nutricao),
  };
}

export async function consultarStatus(u: UsuarioContexto): Promise<StatusConfiguracaoInicial> {
  const pode = podeConfigurar(u);
  const visiveis = EIXOS.filter((e) => eixoVisivel(u, e.id));
  const acessos = visiveis.some(e => e.id === "sitios");
  const porSitio = visiveis.some(e => e.porSitio);
  const genetica = visiveis.some(e => e.id === "genetica");
  const marcacoes = visiveis.flatMap(e => [
    ...e.itens.filter(i => i.conferivel).map(i => i.id),
    ...(e.podeNaoSeAplicar ? [e.id] : []),
  ]);
  const [sitios, conferencias, usuarios, racas, genitores, materiais, dispensa] = await Promise.all([
    acessos || porSitio ? prisma.propriedade.findMany({ where: { ativo: true }, orderBy: [{ ordem: "asc" }, { id: "asc" }], select: { id: true, nome: true } }) : [],
    marcacoes.length ? prisma.conferenciaConfiguracaoInicial.findMany({
      where: { item: { in: marcacoes } },
      select: { item: true, escopo: true, tipo: true, usuarioId: true, criadoEm: true },
    }) : [],
    acessos ? prisma.usuario.count({ where: { status: "ATIVO" } }) : 0,
    genetica ? prisma.raca.count() : 0,
    genetica ? prisma.genitorExterno.count() : 0,
    genetica ? prisma.materialGenetico.count() : 0,
    u.id > 0 ? prisma.usuario.findUnique({ where: { id: u.id }, select: { configuracaoInicialDispensadaEm: true } }) : null,
  ]);
  const idsAutores = [...new Set(conferencias.flatMap(c => c.tipo === "CONFERIDO" && c.usuarioId != null ? [c.usuarioId] : []))];
  const [pessoas, fatos] = await Promise.all([
    idsAutores.length ? prisma.usuario.findMany({ where: { id: { in: idsAutores } }, select: { id: true, nome: true } }) : [],
    fatosPorSitio(porSitio ? sitios.map(s => s.id) : []),
  ]);
  const autores = new Map(pessoas.map(p => [p.id, p.nome]));
  const porItem = new Map(conferencias.map(c => [c.item + ":" + c.escopo, c]));
  const naoSeAplica = (eixo: string, escopo: string) => porItem.get(eixo + ":" + escopo)?.tipo === "NAO_SE_APLICA";

  function situacao(item: DefinicaoItem, sitio: number | null): Omit<ItemStatus, "id" | "essencial"> {
    if (!item.essencial) {
      const feito = item.id === "sitios.acessos" ? usuarios > 1 : item.id === "leite.coleta" ? fatos?.coleta.has(sitio!) : item.id === "genetica.genitores" ? genitores > 0 : item.id === "genetica.material" ? materiais > 0 : false;
      return { situacao: feito ? "configurado" : "opcional" };
    }
    const escopo = sitio == null ? "geral" : String(sitio);
    const conferido = porItem.get(item.id + ":" + escopo);
    const comConferencia = (base: SituacaoItem, detalhe?: string): Omit<ItemStatus, "id" | "essencial"> => conferido?.tipo === "CONFERIDO" && base === "conferir"
      ? { situacao: "conferido", conferidoEm: conferido.criadoEm.toISOString(), conferidoPor: conferido.usuarioId == null ? null : autores.get(conferido.usuarioId) ?? null, detalhe }
      : { situacao: base, detalhe };
    switch (item.id) {
      case "sitios.cadastro": return comConferencia("conferir", `${sitios.length} ${sitios.length === 1 ? "sítio ativo" : "sítios ativos"}`);
      case "financeiro.categorias": case "rebanho.cadastros": case "sanidade.doencas": return comConferencia("conferir");
      case "genetica.racas": return { situacao: racas > 0 ? "configurado" : "pendente", detalhe: `${racas} ${racas === 1 ? "raça" : "raças"}` };
      case "leite.ordenhas": {
        return fatos?.vigente.get(sitio!)?.inicial === false ? { situacao: "configurado" } : comConferencia("conferir", "Padrão: 2 ordenhas, produção pelos tanques");
      }
      case "leite.tanques": {
        const fonte = fatos?.vigente.get(sitio!)?.fonteProducao ?? "GERAL";
        if (fonte !== "GERAL") return { situacao: "nao_se_aplica", detalhe: "A produção vem do controle individual" };
        return { situacao: fatos?.tanques.has(sitio!) ? "configurado" : "pendente" };
      }
      case "leite.bezerreiro": return { situacao: fatos?.bezerreiro.has(sitio!) ? "configurado" : "pendente" };
      case "reproducao.politica": {
        const faltam = [!fatos?.elegibilidade.has(sitio!) && "elegibilidade", !fatos?.acompanhamento.has(sitio!) && "acompanhamento"].filter(Boolean);
        return faltam.length ? { situacao: "pendente", detalhe: `Falta ${faltam.join(" e ")}` } : { situacao: "configurado" };
      }
      case "nutricao.fechamento": return { situacao: fatos?.nutricao.has(sitio!) ? "configurado" : "pendente" };
      default: return { situacao: "pendente" };
    }
  }

  const eixos: EixoStatus[] = visiveis.map((e) => {
    const escopos: EscopoStatus[] = (e.porSitio ? sitios : [null]).map((sitio) => {
      const fora = e.podeNaoSeAplicar && sitio != null && naoSeAplica(e.id, String(sitio.id));
      const itens = e.itens.map((i) => ({ id: i.id, essencial: i.essencial, ...(fora ? { situacao: "nao_se_aplica" as const } : situacao(i, sitio?.id ?? null)) }));
      return { sitio, naoSeAplica: !!fora, itens, concluido: itens.every((i) => CONCLUIDO.has(i.situacao)) };
    });
    return { id: e.id, porSitio: e.porSitio, podeNaoSeAplicar: !!e.podeNaoSeAplicar, escopos, concluido: escopos.every((s) => s.concluido) };
  });
  const concluidos = eixos.filter((e) => e.concluido).length;
  return { podeConfigurar: pode, dispensado: !!dispensa?.configuracaoInicialDispensadaEm, eixos, concluidos, total: eixos.length, pendente: pode && concluidos < eixos.length };
}

export class ConfiguracaoInicialError extends Error {
  constructor(public code: "VALIDACAO" | "SEM_PERMISSAO" | "NAO_ENCONTRADO", m: string) { super(m); }
}

export const marcacaoSchema = z.object({
  tipo: z.enum(["CONFERIDO", "NAO_SE_APLICA"]),
  /** Item conferido ou, em NAO_SE_APLICA, o eixo. */
  item: z.string().min(1).max(60),
  propriedadeId: z.number().int().positive().max(2147483647).nullable(),
  marcado: z.boolean(),
});
export type MarcacaoInput = z.infer<typeof marcacaoSchema>;

function eixoDaMarcacao(m: MarcacaoInput): DefinicaoEixo {
  const eixo = m.tipo === "NAO_SE_APLICA" ? EIXOS.find((e) => e.id === m.item) : EIXOS.find((e) => e.itens.some((i) => i.id === m.item));
  if (!eixo) throw new ConfiguracaoInicialError("VALIDACAO", "Item de configuração desconhecido");
  if (m.tipo === "NAO_SE_APLICA" && !EIXOS_NAO_SE_APLICA.has(eixo.id)) throw new ConfiguracaoInicialError("VALIDACAO", "Este eixo vale para todos os sítios");
  if (m.tipo === "CONFERIDO" && !ITENS_CONFERIVEIS.has(m.item)) throw new ConfiguracaoInicialError("VALIDACAO", "Este item é concluído pelo próprio cadastro");
  if (eixo.porSitio !== (m.propriedadeId != null)) throw new ConfiguracaoInicialError("VALIDACAO", eixo.porSitio ? "Informe o sítio" : "Este item vale para a fazenda toda");
  return eixo;
}

/** Marca ou desfaz uma conferência ou um "não se aplica". Idempotente. */
export async function marcar(u: UsuarioContexto, input: MarcacaoInput) {
  const m = marcacaoSchema.parse(input);
  const eixo = eixoDaMarcacao(m);
  if (!podeConfigurar(u) || !eixoVisivel(u, eixo.id)) throw new ConfiguracaoInicialError("SEM_PERMISSAO", "Seu perfil não pode alterar esta configuração");
  if (m.propriedadeId != null && !(await prisma.propriedade.findFirst({ where: { id: m.propriedadeId, ativo: true }, select: { id: true } }))) {
    throw new ConfiguracaoInicialError("NAO_ENCONTRADO", "Sítio não encontrado ou inativo");
  }
  const escopo = m.propriedadeId == null ? "geral" : String(m.propriedadeId);
  if (m.marcado) {
    await prisma.conferenciaConfiguracaoInicial.upsert({ where: { item_escopo: { item: m.item, escopo } }, update: {}, create: { item: m.item, escopo, tipo: m.tipo, usuarioId: u.id > 0 ? u.id : null } });
  } else {
    await prisma.conferenciaConfiguracaoInicial.deleteMany({ where: { item: m.item, escopo, tipo: m.tipo } });
  }
  return consultarStatus(u);
}

/** "Sair e continuar depois": o assistente não abre mais sozinho para esta pessoa. */
export async function dispensar(u: UsuarioContexto) {
  if (u.id > 0) await prisma.usuario.update({ where: { id: u.id }, data: { configuracaoInicialDispensadaEm: new Date() } });
}
