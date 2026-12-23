import { comPropriedade } from "@/propriedadeScope";
import { getHojeISO } from "@/lib/hoje";
import { formatarCelula } from "@/pecuaria/relatorios/catalogo";
export type Valor = string | number | boolean | null;
export type Campo = { id: string; nome: string; grupo?: string; ajuda?: string; tipo?: string; unidade?: string };
export type Fonte = {
  id: string;
  nome: string;
  eixo: string;
  linha: string;
  campos: Campo[];
  padrao: string[];
  porAnimal: boolean;
  temData: boolean;
  periodo?: boolean;
  aviso?: string;
};
export type Agregacao = "ultimo" | "media" | "minimo" | "maximo" | "soma" | "contagem";
export const agregacoes = {
  ultimo: "Último registro",
  media: "Média",
  minimo: "Menor",
  maximo: "Maior",
  soma: "Soma",
  contagem: "Contagem",
};
export const operacoes = {
  igual: "é igual a",
  diferente: "é diferente de",
  contem: "contém",
  maior: "maior que",
  menor: "menor que",
  maiorIgual: "maior ou igual",
  menorIgual: "menor ou igual",
  vazio: "está vazio",
  informado: "está preenchido",
};
export type Coluna = { fonte: string; campo: string; titulo?: string; agregacao?: Agregacao };
export type Filtro = { indice: number; op: keyof typeof operacoes; valor: string };
export type Secao = {
  fonte: string;
  colunas: Coluna[];
  filtros: Filtro[];
  ordem?: { indice: number; direcao: "asc" | "desc" };
};
export type Definicao = {
  versao: 1;
  nome: string;
  descricao: string;
  inicio: string;
  fim: string;
  dias?: number;
  secoes: Secao[];
  modelo?: number;
  areaHa?: number;
  classeA?: number;
  classeB?: number;
  animalId?: string;
  loteId?: string;
};
type Regra = { campo: string; op: "igual" | "contem"; valor: string };
export type Variacao = {
  id: number;
  nome: string;
  aviso?: string;
  campos?: string[];
  filtro?: Regra;
  ordenar?: string;
};
export type Modelo = {
  id: number;
  nome: string;
  descricao: string;
  fonte: string;
  eixo?: string;
  campos: string[];
  agregacoes?: Record<string, Agregacao>;
  filtros?: Regra[];
  variacoes?: Variacao[];
  aviso?: string;
};
export type Salvo = { id: string; proprio: boolean; versao: number; compartilhado: boolean; definicao: Definicao };
export type Emissao = { id: string; criadoEm: string; definicao: Definicao };
export type Tabela = {
  somas?: { indice: number; valor: number }[];
  fazenda?: boolean;
  total: number;
  linhas: Valor[][];
  avisos: string[];
};
export type Resultado = Emissao & { tabelas: Tabela[] };
export type Catalogo = {
  sitios: { id: number; nome: string }[];
  propriedadeId: number | null;
  modelos: Modelo[];
  fontes: Fonte[];
  salvos: Salvo[];
  emissoes: Emissao[];
  podeExportar: boolean;
};
export type Item = {
  chave: string;
  def: Definicao;
  eixo: string;
  modelo?: Modelo;
  salvo?: Salvo;
  emissao?: Emissao;
  antigo?: boolean;
};
export const porLinha = (f: Fonte) => (/^([Uu]ma? |.*linha)/.test(f.linha) ? f.linha : "Uma linha por " + f.linha);
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
export const pt = (s: string) => s.split("-").reverse().join("/");
export const periodo = (dias: number, fim = getHojeISO()) => {
  const inicio = new Date(fim + "T00:00:00Z");
  inicio.setUTCDate(inicio.getUTCDate() - dias + 1);
  return { dias, inicio: inicio.toISOString().slice(0, 10), fim };
};
export const vazio = (): Definicao => ({
  nome: "Relatório sem título",
  versao: 1,
  descricao: "",
  secoes: [],
  ...periodo(30),
});
export function porFonte(c: Catalogo, id: string) {
  return c.fontes.find((f) => f.id === id)!;
}
export function campo(c: Catalogo, col: Coluna) {
  return porFonte(c, col.fonte).campos.find((k) => k.id === col.campo)!;
}
export const ref = (col: Coluna) => col.fonte + "." + col.campo;
export function sufixoUnidade({ nome, unidade }: Campo) {
  if (!unidade || nome.includes("(" + unidade + ")") || nome.split(/\s+/).includes(unidade)) return "";
  return " (" + unidade + ")";
}
export const titulo = (c: Catalogo, col: Coluna) => {
  const f = campo(c, col),
    ag = col.agregacao;
  const un = ag === "contagem" ? "" : sufixoUnidade(f);
  return col.titulo?.trim() || (ag && ag !== "ultimo" ? agregacoes[ag] + " · " : "") + f.nome + un;
};
export const valor = (v: Valor, k: Campo, col: Coluna) =>
  /^anotacao[1-6]$/.test(k.id)
    ? ""
    : v == null || v === ""
      ? "—"
      : formatarCelula(v, col.agregacao !== "contagem" && k.unidade === "R$" ? "R$" : undefined);
export function definicaoModelo(m: Modelo, v?: Variacao): Definicao {
  const regras = [...(m.filtros ?? []), ...(v?.filtro ? [v.filtro] : [])];
  const ids = [...new Set([...(v?.campos ?? m.campos), ...regras.map((r) => r.campo)])];
  const colunas = ids.map((k) => {
    const [fonte, campo] = k.includes(".") ? k.split(".") : [m.fonte, k];
    return { fonte, campo, agregacao: m.agregacoes?.[k] };
  });
  const filtros = regras.map((r) => ({ indice: ids.indexOf(r.campo), op: r.op, valor: r.valor }));
  const i = v?.ordenar ? ids.indexOf(v.ordenar) : -1;
  return {
    ...vazio(),
    nome: v?.nome ?? m.nome,
    modelo: v?.id ?? m.id,
    descricao: m.descricao,
    secoes: [{ fonte: m.fonte, colunas, filtros, ordem: i < 0 ? undefined : { indice: i, direcao: "asc" } }],
  };
}
export function secao(f: Fonte, chaves: string[] = f.padrao): Secao {
  return {
    fonte: f.id,
    colunas: chaves.filter((k) => f.campos.some((x) => x.id === k)).map((campo) => ({ fonte: f.id, campo })),
    filtros: [],
  };
}
export function reorganizar(s: Secao, de: number, para?: number) {
  const indices = s.colunas.map((_, i) => i);
  indices.splice(de, 1);
  if (para !== undefined) indices.splice(para, 0, de);
  const ordem =
    s.ordem && indices.includes(s.ordem.indice)
      ? { ...s.ordem, indice: indices.indexOf(s.ordem.indice) }
      : undefined;
  return {
    ...s,
    colunas: indices.map((i) => s.colunas[i]),
    ordem,
    filtros: s.filtros
      .filter((x) => indices.includes(x.indice))
      .map((x) => ({ ...x, indice: indices.indexOf(x.indice) })),
  };
}
export function legados(c: Catalogo, usuarioId: number) {
  try {
    const itens: Item[] = [];
    const raw: unknown = JSON.parse(
      localStorage.getItem("terrano:relatorios:modelos:v1:" + usuarioId + ":" + (c.propriedadeId ?? "todos")) ??
        "[]",
    );
    if (Array.isArray(raw))
      for (const r of raw.slice(0, 30)) {
        const f = porFonte(c, r?.fonte);
        if (!f || !Array.isArray(r.campos) || typeof r.nome !== "string") continue;
        const s = secao(f, r.campos);
        if (s.colunas.length && s.colunas.length === r.campos.length)
          itens.push({
            chave: "antigo-" + itens.length,
            eixo: f.eixo,
            antigo: true,
            def: {
              ...vazio(),
              nome: r.nome.slice(0, 100),
              descricao: "Modelo salvo neste navegador",
              secoes: [s],
            },
          });
      }
    return itens;
  } catch {
    return [];
  }
}
export function itens(c: Catalogo, usuario: number): Item[] {
  return [
    ...c.modelos.map((m) => ({
      chave: "modelo-" + m.id,
      eixo: m.eixo ?? porFonte(c, m.fonte).eixo,
      def: definicaoModelo(m),
      modelo: m,
    })),
    ...c.salvos.map((s) => ({
      chave: s.id,
      eixo: porFonte(c, s.definicao.secoes[0].fonte).eixo,
      def: s.definicao,
      salvo: s,
    })),
    ...legados(c, usuario),
    ...c.emissoes.map((e) => ({
      chave: e.id,
      eixo: porFonte(c, e.definicao.secoes[0].fonte).eixo,
      def: e.definicao,
      emissao: e,
    })),
  ];
}
export async function api<T>(
  url: string,
  body?: unknown,
  signal?: AbortSignal,
  metodo = body ? "POST" : "GET",
): Promise<T> {
  const r = await fetch("/api/relatorios/" + url, {
    headers: comPropriedade(body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
    method: metodo,
    signal,
    cache: "no-store",
  });
  if (!r.ok)
    throw new Error((await r.json().catch(() => null))?.error ?? "Não foi possível carregar o relatório.");
  return r.json();
}
export function textoCSV(c: Catalogo, r: Resultado) {
  const d = r.definicao;
  const linhas = r.tabelas.flatMap((t, i) => {
    const s = d.secoes[i],
      f = porFonte(c, s.fonte);
    return [
      [
        d.nome,
        c.sitios[0].nome,
        pt(d.inicio) + " a " + pt(d.fim),
        f.linha,
        new Date(r.criadoEm).toLocaleString("pt-BR"),
      ],
      s.colunas.map((x) => titulo(c, x)),
      ...t.linhas.map((l) =>
        l.map((v, j) =>
          typeof v === "number" ? v.toString().replace(".", ",") : valor(v, campo(c, s.colunas[j]), s.colunas[j]),
        ),
      ),
      ...(t.somas ?? []).map(({ indice, valor }) => [
        "Total sem repetir animais",
        titulo(c, s.colunas[indice]),
        valor.toString().replace(".", ","),
      ]),
      [],
    ];
  });
  return (
    "\ufeff" +
    linhas
      .map((l) =>
        l
          .map(
            (s) =>
              '"' +
              String(s)
                .replace(/^(?!-\d+(?:,\d+)?$)(\s*[=+@-]|\s*[\t\r\n])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n")
  );
}
export function baixar(c: Catalogo, r: Resultado) {
  const url = URL.createObjectURL(new Blob([textoCSV(c, r)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "Terrano - " + r.definicao.nome.replace(/[/\\]/g, "-") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
