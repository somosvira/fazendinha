import { comPropriedade } from "@/propriedadeScope";
import { getHojeISO } from "@/lib/hoje";
import { formatarCelula } from "@/pecuaria/relatorios/catalogo";
import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import {
  ROTULO_PAPEL_REPRODUTIVO,
  ROTULO_SITUACAO,
  ROTULO_TIPO_BAIXA,
  ROTULO_CLASSE_MOTIVO,
} from "@/pecuaria/rebanho/lib/rotulos";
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
  ultimo: "Último valor informado",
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
export type Grafico = {
  titulo?: string;
  tipo: "linha" | "coluna" | "area";
  eixo: number;
  valores: number[];
  calculo: "soma" | "media" | "minimo" | "maximo" | "contagem";
  intervalo?: "dia" | "mes" | "ano";
};
export type SerieGrafico = {
  pontos: { rotulo: string; valores: (number | null)[] }[];
  semEixo: number;
  aviso?: string;
};
export type Secao = {
  graficos?: Grafico[];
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
  graficos?: SerieGrafico[];
  somas?: { indice: number; valor: number }[];
  fazenda?: boolean;
  total: number;
  linhas: Valor[][];
  avisos: string[];
};
export type Resultado = Emissao & { tabelas: Tabela[] };
export type Catalogo = {
  usuarioId?: number;
  sitios: { id: number; nome: string }[];
  propriedadeId: number | null;
  modelos: Modelo[];
  fontes: Fonte[];
  salvos: Salvo[];
  emissoes: Emissao[];
  proxima?: string | null;
  proximosModelos?: string | null;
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
  const un = ag === "contagem" ? "" : ag === "soma" && ref(col) === "controles.litros" ? " (L)" : sufixoUnidade(f);
  if (col.titulo?.trim()) return col.titulo.trim();
  const prefixo =
    ag === "ultimo" && !porFonte(c, col.fonte).temData ? "Primeiro valor informado" : ag && agregacoes[ag];
  return (prefixo ? prefixo + " · " : "") + f.nome + un;
};
export function tituloComUnidade(c: Catalogo, col: Coluna) {
  const nome = titulo(c, col);
  if (!col.titulo?.trim() || col.agregacao === "contagem") return nome;
  const k = campo(c, col);
  const unidade = col.agregacao === "soma" && ref(col) === "controles.litros" ? "L" : k.unidade;
  return nome + sufixoUnidade({ ...k, nome, unidade });
}
// Traduza códigos somente nos campos que de fato usam aquele domínio.
// Um brinco, nome ou produto pode se chamar "VENDA" ou até parecer uma data.
const rotulos: Record<string, Record<string, string>> = {
  "animais.situacao": ROTULO_SITUACAO,
  "animais.papel": { ...ROTULO_PAPEL_REPRODUTIVO, NENHUM: "Nenhum" },
  "baixas.tipo": ROTULO_TIPO_BAIXA,
  "baixas.classe": ROTULO_CLASSE_MOTIVO,
  "carencias.estado": {
    NENHUMA: "Nenhuma",
    NAO_INFORMADO: "Não informado",
    NAO_APLICAVEL: "Não aplicável",
    CONHECIDO: "Conhecido",
  },
};
export const opcoesFiltro = (col: Coluna) => (col.agregacao !== "contagem" ? rotulos[ref(col)] : undefined);
const custoUnitario = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 4,
});
const moedaTotal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
export const horarioFazenda = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function casasMoeda(k: Campo, col: Coluna) {
  if (col.agregacao === "contagem" || k.unidade !== "R$") return null;
  return k.id === "unitario" || k.id === "medio" ? 4 : 2;
}
export function valor(v: Valor, k: Campo, col: Coluna) {
  if (/^anotacao[1-6]$/.test(k.id)) return "";
  if (v == null || (typeof v === "string" && !v.trim())) return "—";
  const moeda = casasMoeda(k, col);
  if (moeda === 4 && (typeof v === "number" || (typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v))))
    return custoUnitario.format(Number(v));
  // Uma medição pode ter mais casas em exames com vários parâmetros. Mantenha a precisão da origem.
  if (typeof v === "number" && k.id === "resultado" && k.tipo === "texto") return String(v).replace(".", ",");
  // Tabelas, impressão e PDF podem formatar milhares de medições em sequência.
  if (typeof v === "number") return (moeda ? moedaTotal : numero).format(v);
  if (typeof v === "string" && k.tipo !== "data" && !moeda) {
    const opcoes = opcoesFiltro(col);
    return opcoes && Object.hasOwn(opcoes, v) ? opcoes[v] : textoIdeagri(v);
  }
  return formatarCelula(v, moeda ? "R$" : undefined);
}
// Consultas da Pecuária e modelos antigos aceitam também datas brasileiras e
// booleanos codificados. Os controles nativos precisam de uma opção válida.
export function valorDoFiltro(tipo: string | undefined, filtro: Filtro) {
  const { op, valor } = filtro;
  if (tipo === "data" && op !== "contem")
    return valor.trim().replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1");
  if (tipo === "booleano" && op !== "contem") {
    const codigo = norm(valor);
    if (["sim", "true", "1"].includes(codigo)) return "Sim";
    if (["nao", "false", "0"].includes(codigo)) return "Não";
  }
  return valor;
}
export function resumoFiltro(c: Catalogo, s: Secao, x: Filtro) {
  const col = s.colunas[x.indice];
  const k = campo(c, col);
  const tipo = col.agregacao === "contagem" ? "numero" : k.tipo;
  const texto = x.op === "vazio" || x.op === "informado" ? "" : " " + valor(valorDoFiltro(tipo, x), k, col);
  return titulo(c, col) + " · " + operacoes[x.op] + texto;
}
export function usaPeriodo(c: Catalogo, d: Definicao) {
  return (
    !d.secoes.length ||
    d.secoes.some(
      (s) =>
        porFonte(c, s.fonte).periodo !== false ||
        s.colunas.some((col) => porFonte(c, col.fonte).periodo !== false),
    )
  );
}
export function contextoPeriodo(c: Catalogo, d: Definicao) {
  const fontes = d.secoes.flatMap((s) => [s.fonte, ...s.colunas.map((col) => col.fonte)]);
  const atuais = fontes.filter((id) => porFonte(c, id).periodo === false);
  if (!usaPeriodo(c, d)) return "Posição atual · sem filtro de período";
  return pt(d.inicio) + " a " + pt(d.fim) + (atuais.length ? " · cadastros na posição atual" : "");
}
export function criterios(c: Catalogo, d: Definicao, s: Secao, t: Tabela) {
  const modelo = c.modelos.find((m) => m.id === d.modelo || m.variacoes?.some((v) => v.id === d.modelo));
  const aviso = modelo?.variacoes?.find((v) => v.id === d.modelo)?.aviso ?? modelo?.aviso;
  return [
    ...new Set([
      ...s.filtros.map((x) => resumoFiltro(c, s, x)),
      ...(d.animalId ? ["Animal selecionado"] : []),
      ...(d.loteId ? ["Lote selecionado"] : []),
      ...(d.areaHa ? ["Área considerada (ha) · " + d.areaHa.toLocaleString("pt-BR")] : []),
      ...(s.fonte.includes("abc")
        ? ["Classe A até " + (d.classeA ?? 80) + "%, classe B até " + (d.classeB ?? 95) + "%"]
        : []),
      ...(aviso ? [aviso] : []),
      ...t.avisos,
    ]),
  ];
}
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
export const requerSecao = (base: Fonte, fonte: Fonte) =>
  fonte.id !== base.id && !(fonte.porAnimal && base.porAnimal);

// Limites da definição no servidor. Uma fonte sem vínculo abre seção nova,
// portanto ainda pode entrar quando a seção atual já tem 200 colunas.
export function limiteInclusao(c: Catalogo, d: Definicao, indice: number, fonte: Fonte) {
  const s = d.secoes[indice];
  if (!s) return;
  const base = porFonte(c, s.fonte);
  if (requerSecao(base, fonte)) {
    if (d.secoes.length >= 40) return "O relatório já tem 40 seções. Remova uma seção para incluir outra.";
  } else if (s.colunas.length >= 200) {
    return "Esta seção já tem 200 colunas. Remova uma coluna para incluir outra.";
  }
}
export function reorganizar(s: Secao, de: number, para?: number) {
  const indices = s.colunas.map((_, i) => i);
  indices.splice(de, 1);
  if (para !== undefined) indices.splice(para, 0, de);
  const ordem =
    s.ordem && indices.includes(s.ordem.indice)
      ? { ...s.ordem, indice: indices.indexOf(s.ordem.indice) }
      : undefined;
  // Colunas referenciadas precisam acompanhar a reordenação. Um índice
  // removido jamais deve passar a apontar para a coluna que ocupou seu lugar.
  const graficos = s.graficos?.flatMap((g) => {
    const eixo = indices.indexOf(g.eixo);
    const valores = g.valores.map((i) => indices.indexOf(i)).filter((i) => i >= 0);
    return eixo < 0 || !valores.length ? [] : [{ ...g, eixo, valores }];
  });
  return {
    ...s,
    ...(graficos ? { graficos: graficos.length ? graficos : undefined } : {}),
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
      for (const [indice, r] of raw.slice(0, 30).entries()) {
        const f = porFonte(c, r?.fonte);
        if (!f || !Array.isArray(r.campos) || typeof r.nome !== "string" || !r.nome.trim()) continue;
        const campos = [...new Set<string>(r.campos)];
        if (campos.length > 200) continue;
        const s = secao(f, campos);
        if (s.colunas.length && s.colunas.length === campos.length)
          itens.push({
            chave: "antigo-" + indice,
            eixo: f.eixo,
            antigo: true,
            def: {
              ...vazio(),
              nome: r.nome.trim().slice(0, 100),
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
  escopo: Catalogo | number,
  url: string,
  body?: unknown,
  signal?: AbortSignal,
  metodo = body ? "POST" : "GET",
): Promise<T> {
  const r = await fetch("/api/relatorios/" + url, {
    headers: comPropriedade({
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(typeof escopo === "number"
        ? { "X-Relatorio-Usuario": String(escopo) }
        : {
            ...(escopo.usuarioId != null ? { "X-Relatorio-Usuario": String(escopo.usuarioId) } : {}),
            "X-Relatorio-Sitios": escopo.sitios.map((s) => s.id).join(","),
          }),
    }),
    body: body ? JSON.stringify(body) : undefined,
    method: metodo,
    signal,
    cache: "no-store",
  });
  if (!r.ok)
    throw new Error((await r.json().catch(() => null))?.error ?? "Não foi possível carregar o relatório.");
  return r.json();
}
function linhaCSV(valores: string[]) {
  return valores.map((s) => {
    // Não interpretar dados livres como fórmulas. Preserve os números negativos.
    const protegido = s.replace(/^(?!-\d+(?:,\d+)?$)(\s*[=+@-]|\s*[\t\r\n])/, "'$1");
    return '"' + protegido.replaceAll('"', '""') + '"';
  }).join(";");
}

export function textoCSV(c: Catalogo, r: Resultado) {
  const d = r.definicao;
  const emissao = horarioFazenda.format(new Date(r.criadoEm));
  const linhas: string[] = [];
  for (const [i, t] of r.tabelas.entries()) {
    const s = d.secoes[i];
    const campos = s.colunas.map((col) => campo(c, col));
    const titulos = s.colunas.map((col) => tituloComUnidade(c, col));
    linhas.push(linhaCSV([
      d.nome,
      t.fazenda ? "Toda a fazenda" : c.sitios[0].nome,
      contextoPeriodo(c, { ...d, secoes: [s] }),
      porFonte(c, s.fonte).linha,
      emissao,
    ]));
    for (const texto of criterios(c, d, s, t)) linhas.push(linhaCSV([texto]));
    linhas.push(linhaCSV(titulos));
    // Uma linha pronta por vez, sem uma segunda matriz de células em memória.
    for (const l of t.linhas) {
      const celulas = l.map((v, j) =>
        typeof v === "number" ? v.toString().replace(".", ",") : valor(v, campos[j], s.colunas[j]),
      );
      linhas.push(linhaCSV(celulas));
    }
    for (const { indice, valor: total } of t.somas ?? [])
      linhas.push(linhaCSV(["Total sem repetir animais", titulos[indice], total.toString().replace(".", ",")]));
    linhas.push("");
  }
  return "\ufeff" + linhas.join("\r\n");
}
