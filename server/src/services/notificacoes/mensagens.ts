// Regras puras dos avisos: quem recebe cada fato e como rajadas viram um aviso só.
import { temArea, temPermissao } from "../auth/papeis.js";

export const DIAS_CAIXA = 30;
export const TIPOS_NOTIFICACAO = ["financeiro", "estoque", "estoqueMinimo"] as const;
export type TipoNotificacao = (typeof TIPOS_NOTIFICACAO)[number];

export const ROTULOS_NOTIFICACAO: Record<TipoNotificacao, string> = {
  financeiro: "Lançamentos do financeiro",
  estoque: "Movimentações do estoque",
  estoqueMinimo: "Produto abaixo do mínimo",
};

/** Algo que aconteceu e pode virar aviso. `chave` identifica o fato para não avisar duas vezes. */
export type Fato = {
  chave: string;
  tipo: TipoNotificacao;
  autorId: number | null;
  autorNome: string | null;
  titulo: string;
  corpo: string;
  url: string;
  avulsoGastos?: { id: string; propriedadeId: number; permiteBalanco: boolean };
};

export type Destinatario = { id: number; dono: boolean; areas: string[]; flags: string[]; desligadas: string[] };
/** Endereço da tela do aviso com o item em foco: o cliente rola até ele e
 * mostra o anel de foco (client/src/lib/focoDaUrl.ts). */
export function destinoComFoco(caminho: string, foco: string, extra: Record<string, string> = {}): string {
  return `${caminho}?${new URLSearchParams({ ...extra, foco })}`;
}

export type Aviso = { titulo: string; corpo: string; url: string; tag: string };
/** Aviso com o tipo do fato: a caixa do sininho filtra pelo tipo na leitura. */
export type AvisoMontado = Aviso & { tipo: TipoNotificacao };

/** Quem pode ver um tipo de aviso: valores do financeiro só para quem vê valores.
 * Vale no envio e de novo na leitura da caixa, com as permissões de agora. */
export function podeVerTipo(u: { dono: boolean; areas: string[]; flags: string[] }, tipo: TipoNotificacao): boolean {
  if (tipo === "financeiro") return temArea(u, "financeiro") && temPermissao(u, "verValores");
  return temArea(u, "financeiro") || temArea(u, "pecuaria");
}

/** Ninguém é avisado do que ele mesmo fez; valores só para quem vê valores. */
export function podeReceber(u: Destinatario, fato: Fato): boolean {
  if (fato.autorId != null && fato.autorId === u.id) return false;
  if (u.desligadas.includes(fato.tipo)) return false;
  return podeVerTipo(u, fato.tipo);
}

const RAJADA = 3;
const MAX_AVISOS = 5;

function lista(nomes: string[], max = 3): string {
  const mostrados = nomes.slice(0, max).join(", ");
  return nomes.length > max ? `${mostrados} e mais ${nomes.length - max}` : mostrados;
}

/** Cada pessoa recebe o destino que pode consultar para o mesmo lançamento. */
export function destinoDoAviso(fato: Fato, pessoa: { dono: boolean; abas: string[] }): Fato | null {
  const avulso = fato.avulsoGastos;
  if (!avulso) return fato;
  const propriedadeId = String(avulso.propriedadeId);
  if (pessoa.dono || pessoa.abas.includes("lancar")) {
    return { ...fato, url: `/financeiro/operacoes?${new URLSearchParams({ visao: "avulsos", transacao: avulso.id, propriedadeId })}` };
  }
  if (avulso.permiteBalanco && pessoa.abas.includes("caixinha")) {
    return { ...fato, url: `/financeiro/balanco?${new URLSearchParams({ lancamento: avulso.id, propriedadeId })}` };
  }
  return null;
}

/** A permissão do conteúdo já foi verificada por podeVerTipo. A pessoa pode
 * ler valores sem ter a aba do detalhe. Reavaliar inclusive os avisos antigos. */
export function destinoAcessivel(aviso: { tipo: string; url: string }, pessoa: { dono: boolean; abas: string[] }): string | null {
  const { pathname, searchParams } = new URL(aviso.url, "https://terrano.local");
  const sitio = searchParams.get("propriedadeId");
  const escopo = sitio ? "?propriedadeId=" + encodeURIComponent(sitio) : "";
  if (pathname === "/estoque" || pathname.startsWith("/estoque/")) return aviso.url;
  // Resumos de estoque antigos apontavam sempre para a Visão geral financeira.
  if (aviso.tipo === "estoque" || aviso.tipo === "estoqueMinimo") return "/estoque" + escopo;

  const permite = (aba: string) => pessoa.dono || pessoa.abas.includes(aba);
  const contas = permite("caixinha") || permite("cadastros");
  if (pathname === "/financeiro/operacoes" || pathname.startsWith("/financeiro/operacoes/")) {
    if (permite("lancar")) return aviso.url;
    const parcela = searchParams.get("foco")?.match(/^compromisso-(.+)$/)?.[1];
    if (parcela && permite("gastos")) {
      const params = new URLSearchParams({ compromisso: parcela });
      if (sitio) params.set("propriedadeId", sitio);
      return "/financeiro/compromissos?" + params;
    }
  }
  if (pathname === "/financeiro/balanco" && permite("caixinha")) return aviso.url;
  if (pathname === "/financeiro/contas" && contas) return aviso.url;
  if (permite("dashboard")) return "/financeiro" + escopo;
  if (permite("lancar")) return "/financeiro/operacoes" + escopo;
  if (permite("gastos")) return "/financeiro/compromissos" + escopo;
  if (contas) return "/financeiro/contas" + escopo;
  if (permite("relatorio")) return "/financeiro/relatorios" + escopo;
  return null;
}

/** Junta os fatos de um destinatário: 3 ou mais do mesmo tipo e autor viram um aviso só. */
export function montarAvisos(fatos: Fato[]): AvisoMontado[] {
  const grupos = new Map<string, Fato[]>();
  for (const f of fatos) {
    const destino = new URL(f.url, "https://terrano.local");
    const sitio = destino.searchParams.get("propriedadeId") ?? "todos";
    const k = `${f.tipo}:${f.autorId ?? "sistema"}:${destino.pathname === "/financeiro/contas" ? "contas" : f.avulsoGastos ? "avulsos" : "geral"}:${sitio}`;
    grupos.set(k, [...(grupos.get(k) ?? []), f]);
  }
  const avisos: AvisoMontado[] = [];
  for (const grupo of grupos.values()) {
    const [primeiro] = grupo;
    if (grupo.length < RAJADA) {
      for (const f of grupo) avisos.push({ titulo: f.titulo, corpo: f.corpo, url: f.url, tag: f.chave, tipo: f.tipo });
      continue;
    }
    const quem = primeiro.autorNome ?? "O sistema";
    const destino = new URL(primeiro.url, "https://terrano.local");
    const sitio = destino.searchParams.get("propriedadeId");
    const escopo = sitio ? `?propriedadeId=${encodeURIComponent(sitio)}` : "";
    const tag = `grupo:${primeiro.chave}`;
    if (primeiro.tipo === "estoqueMinimo") {
      avisos.push({ titulo: `${grupo.length} produtos abaixo do mínimo`, corpo: lista(grupo.map((f) => f.titulo.replace(/^Acabando: /, ""))), url: "/estoque" + escopo, tag, tipo: primeiro.tipo });
    } else if (primeiro.tipo === "estoque") {
      avisos.push({ titulo: `${grupo.length} movimentações no estoque`, corpo: `${quem} registrou: ${lista(grupo.map((f) => f.titulo.replace(/^Estoque · /, "")))}`, url: "/estoque" + escopo, tag, tipo: primeiro.tipo });
    } else {
      let destinoGrupo = (destino.pathname === "/financeiro/contas" ? destino.pathname : "/financeiro/operacoes") + escopo;
      if (primeiro.avulsoGastos) {
        destino.searchParams.delete("transacao");
        destino.searchParams.delete("lancamento");
        destinoGrupo = destino.pathname + destino.search;
      }
      avisos.push({ titulo: `${grupo.length} lançamentos no financeiro`, corpo: `${quem} lançou: ${lista(grupo.map((f) => f.titulo))}`, url: destinoGrupo, tag, tipo: primeiro.tipo });
    }
  }
  if (avisos.length <= MAX_AVISOS) return avisos;
  const resto = avisos.slice(MAX_AVISOS - 1);
  // O resumo leva os títulos de todos: fica com o tipo mais restrito entre eles.
  const tipoResto: TipoNotificacao = resto.some((a) => a.tipo === "financeiro") ? "financeiro" : "estoque";
  const sitios = new Set(resto.map(a => new URL(a.url, "https://terrano.local").searchParams.get("propriedadeId")));
  const [sitio] = sitios;
  const url = (tipoResto === "financeiro" ? "/financeiro" : "/estoque")
    + (sitios.size === 1 && sitio ? "?propriedadeId=" + encodeURIComponent(sitio) : "");
  return [...avisos.slice(0, MAX_AVISOS - 1), { titulo: `Mais ${resto.length} avisos`, corpo: lista(resto.map((a) => a.titulo)), url, tag: `resto:${resto[0].tag}`, tipo: tipoResto }];
}

const moedaFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const moeda = (valor: number | string | { toString(): string }) => moedaFmt.format(Number(valor.toString())).replace(/ /g, " ");

const qtdFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
export const quantidade = (valor: number | { toString(): string }, unidade: string) => `${qtdFmt.format(Number(valor.toString()))} ${unidade}`;

export const ROTULO_OPERACAO: Record<string, string> = {
  COMPRA_ESTOQUE: "Compra",
  COMPRA_CONSUMO_DIRETO: "Compra",
  COMPRA_ANIMAIS: "Compra de animais",
  SERVICO: "Serviço",
  VENDA: "Venda",
  APORTE: "Aporte",
  RETIRADA: "Retirada",
  TRANSFERENCIA_FINANCEIRA: "Transferência",
  AJUSTE_ESTOQUE: "Ajuste de estoque",
  TRANSFERENCIA_ESTOQUE: "Transferência de estoque",
  INVENTARIO_INICIAL: "Inventário inicial",
  BONIFICACAO: "Bonificação",
  DEVOLUCAO: "Devolução",
  PRODUCAO: "Produção",
};

export const ROTULO_TRANSACAO: Record<string, string> = {
  PAGAMENTO: "Pagamento",
  RECEBIMENTO: "Recebimento",
  TRANSFERENCIA: "Transferência",
  APORTE: "Aporte",
  RETIRADA: "Retirada",
  AJUSTE: "Ajuste de saldo",
  REVERSAO: "Estorno",
};

export const ROTULO_ORIGEM_ESTOQUE: Record<string, string> = {
  RETIRADA_LEITE: "retirada de leite",
  RETIRADA_CAIXA: "retirada de caixas",
  COMPRA: "compra",
  CONSUMO_DIRETO: "consumo",
  TRANSFERENCIA: "transferência",
  PRODUCAO: "produção",
  DEVOLUCAO: "devolução",
  BONIFICACAO: "bonificação",
  INVENTARIO_INICIAL: "inventário inicial",
  APLICACAO: "aplicação",
  PERDA: "perda",
  AJUSTE_INVENTARIO: "ajuste de inventário",
  SANIDADE: "sanidade",
  REPRODUCAO: "reprodução",
  NUTRICAO: "nutrição",
};
