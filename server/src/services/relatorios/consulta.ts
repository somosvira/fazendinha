import { z } from "zod";
import { ErroRelatorio } from "./tipos.js";
import { Prisma } from "@prisma/client";
import type { Fonte, Campo, Linha, Provedor, Valor, Resultado, Contexto, Agregacao } from "./tipos.js";
export type Definicao = z.infer<typeof definicaoSchema>;
type Coluna = Definicao["secoes"][number]["colunas"][number];
type Filtro = Definicao["secoes"][number]["filtros"][number];
type Catalogo = Map<string, { fonte: Fonte; provedor: Provedor }>;
export type Tabela = {
  somas?: { indice: number; valor: number }[];
  fazenda?: boolean;
  linhas: Valor[][];
  total: number;
  avisos: string[];
};
const chave = z.string().min(1).max(140);
const indice = z.number().int().nonnegative();
const coluna = z
  .object({
    fonte: chave,
    campo: chave,
    titulo: z.string().trim().max(100).optional(),
    agregacao: z.enum(["ultimo", "media", "soma", "minimo", "maximo", "contagem"]).optional(),
  })
  .strict();
const filtro = z
  .object({
    indice,
    op: z.enum([
      "igual",
      "diferente",
      "contem",
      "maior",
      "menor",
      "maiorIgual",
      "menorIgual",
      "vazio",
      "informado",
    ]),
    valor: z.string().trim().max(300),
  })
  .strict();
const secao = z
  .object({
    fonte: chave,
    colunas: z.array(coluna).min(1).max(200),
    filtros: z.array(filtro).max(50),
    ordem: z
      .object({ indice, direcao: z.enum(["asc", "desc"]) })
      .strict()
      .optional(),
  })
  .strict();
const definicaoSchema = z
  .object({
    versao: z.literal(1),
    nome: z.string().trim().min(1).max(120),
    descricao: z.string().trim().max(360),
    inicio: z.string().date(),
    fim: z.string().date(),
    dias: z.number().int().positive().max(36525).optional(),
    areaHa: z.number().finite().positive().optional(),
    classeA: z.number().min(1).max(98).optional(),
    classeB: z.number().min(2).max(99).optional(),
    animalId: z.string().uuid().optional(),
    loteId: z.string().uuid().optional(),
    modelo: z.number().int().optional(),
    secoes: z.array(secao).min(1).max(40),
  })
  .strict()
  .refine((d) => d.inicio <= d.fim, "Período inválido.")
  .refine((d) => (d.classeA ?? 80) < (d.classeB ?? 95), "A faixa A deve terminar antes da B.");
function criarCatalogo(provedores: Provedor[]) {
  const fontes: Catalogo = new Map();
  for (const provedor of provedores)
    for (const fonte of provedor.fontes) {
      if (fontes.has(fonte.id)) throw new Error("Fonte duplicada: " + fonte.id);
      if (fonte.campos.length) fontes.set(fonte.id, { fonte, provedor });
    }
  return fontes;
}
function obterFonte(catalogo: Catalogo, id: string) {
  const entrada = catalogo.get(id);
  if (!entrada) throw new ErroRelatorio("Fonte indisponível para o seu acesso.", 403);
  return entrada.fonte;
}
function campoPermitido(c: Catalogo, base: Fonte, col: Coluna) {
  const f = obterFonte(c, col.fonte),
    campo = f.campos.find((x) => x.id === col.campo);
  if (!campo) throw new ErroRelatorio("Uma coluna não está disponível para o seu acesso.", 403);
  if (f.id !== base.id && (!f.chaveAnimal || !base.chaveAnimal))
    throw new ErroRelatorio("Estas fontes exigem tabelas separadas.");
  if (f.id === base.id && col.agregacao) throw new ErroRelatorio("Use o resumo apenas ao combinar históricos.");
  if (col.agregacao && !["ultimo", "contagem"].includes(col.agregacao) && campo.tipo !== "numero")
    throw new ErroRelatorio("Resumo incompatível com o campo.");
  return campo;
}
function validar(def: Definicao, c: Catalogo) {
  for (const id of new Set(def.secoes.flatMap((s) => [s.fonte, ...s.colunas.map((col) => col.fonte)]))) {
    const f = obterFonte(c, id);
    if (def.animalId && !f.chaveAnimal && f.id !== "consumos")
      throw new ErroRelatorio("Retire o filtro de animal para incluir " + f.nome + ".");
    if (def.loteId && !f.aceitaLote)
      throw new ErroRelatorio("Retire o filtro de lote para incluir " + f.nome + ".");
  }
  for (const s of def.secoes) {
    const base = obterFonte(c, s.fonte);
    const campos = s.colunas.map((col) => campoPermitido(c, base, col));
    if (s.ordem && !campos[s.ordem.indice]) throw new ErroRelatorio("Coluna de ordenação inválida.");
    for (const regra of s.filtros) {
      const i = regra.indice;
      if (!campos[i]) throw new ErroRelatorio("Coluna de filtro inválida.");
      if (["vazio", "informado"].includes(regra.op)) continue;
      if (!regra.valor) throw new ErroRelatorio("Preencha os valores dos filtros.");
      if (
        regra.op !== "contem" &&
        (campos[i].tipo === "numero" || s.colunas[i].agregacao === "contagem") &&
        !Number.isFinite(numero(regra.valor))
      )
        throw new ErroRelatorio("Informe um número válido para " + campos[i].nome + ".");
    }
  }
}
function acessivel(def: unknown, c: Catalogo): def is Definicao {
  const r = definicaoSchema.safeParse(def);
  if (!r.success) return false;
  try {
    validar(r.data, c);
    return true;
  } catch (e) {
    if (e instanceof ErroRelatorio) return false;
    throw e;
  }
}
const numero = (s: string) => Number(s.includes(",") ? s.replaceAll(".", "").replace(",", ".") : s);
const normalizar = (v: Valor) =>
  String(v ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const data = (v: Valor) => (typeof v === "string" ? v.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1") : v);
const dataLocal = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const colacao = new Intl.Collator("pt-BR", { numeric: true });
function comparar(x: Valor, y: Valor) {
  if (typeof x === "number") return x - (typeof y === "number" ? y : numero(String(y)));
  if (typeof x === "boolean") return Number(x) - Number(["sim", "true", "1"].includes(normalizar(y)));
  return colacao.compare(normalizar(data(x)), normalizar(data(y)));
}
function atende(v: Valor, f: Filtro) {
  const vazio = v == null || v === "";
  if (f.op === "vazio") return vazio;
  if (f.op === "informado") return !vazio;
  if (vazio) return false;
  const texto = typeof v === "boolean" ? (v ? "Sim" : "Não") : v;
  if (f.op === "contem") return normalizar(texto).includes(normalizar(f.valor));
  // A célula exibe um horário local, e o seletor de datas filtra o dia inteiro.
  const x =
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\dT/.test(v) &&
    /^\d{4}-\d\d-\d\d$/.test(f.valor) &&
    Number.isFinite(Date.parse(v))
      ? dataLocal.format(new Date(v))
      : v;
  const n = comparar(x, f.valor);
  switch (f.op) {
    case "igual":
      return n === 0;
    case "diferente":
      return n !== 0;
    case "maior":
      return n > 0;
    case "menor":
      return n < 0;
    case "maiorIgual":
      return n >= 0;
    case "menorIgual":
      return n <= 0;
  }
}

// A chave é a identidade do animal no sítio. Agregar cada histórico antes de juntar evita multiplicar eventos.
function consolidar(registros: Linha[], f: Fonte, campo: Campo, modo: Agregacao) {
  type Grupo = { q: number; soma: Prisma.Decimal; valor: Valor; data: Valor };
  const grupos = new Map<Valor, Grupo>();
  const k = f.chaveAnimal!;
  for (const r of registros) {
    const id = r[k];
    if (id == null || id === "") continue;
    const valor = r[campo.id],
      dt = f.dataEvento ? data(r[f.dataEvento]) : null;
    if (valor == null || valor === "") continue;
    const g = grupos.get(id) ?? { q: 0, soma: new Prisma.Decimal(0), valor: null, data: null };
    if (modo === "ultimo") {
      if (g.q === 0 || (dt != null && (g.data == null || comparar(dt, g.data) > 0))) {
        g.valor = valor;
        g.data = dt;
      }
    } else if (modo !== "contagem") {
      const n = typeof valor === "number" ? valor : numero(String(valor));
      if (!Number.isFinite(n)) continue;
      if (modo === "soma" || modo === "media") g.soma = g.soma.plus(n);
      if (g.valor === null || (modo === "minimo" ? n < Number(g.valor) : n > Number(g.valor))) g.valor = n;
    }
    g.q++;
    grupos.set(id, g);
  }
  return (id: Valor) => {
    if (id == null || id === "") return null;
    const g = grupos.get(id);
    if (modo === "contagem") return g?.q ?? 0;
    if (!g) return null;
    if (modo === "media" || modo === "soma") return g.soma.div(modo === "media" ? g.q : 1).toNumber();
    return g.valor;
  };
}
async function executar(
  def: Definicao,
  catalogo: Catalogo,
  ctx: Contexto,
  paginas?: number[],
  porPagina = 25,
): Promise<Tabela[]> {
  validar(def, catalogo);
  const campos = new Map<string, Set<string>>();
  const incluir = (id: string, k?: string) => {
    const set = campos.get(id) ?? new Set<string>();
    if (k) set.add(k);
    campos.set(id, set);
  };
  for (const s of def.secoes) {
    const base = obterFonte(catalogo, s.fonte);
    incluir(base.id, base.chaveAnimal);
    for (const col of s.colunas) {
      incluir(col.fonte, col.campo);
      if (col.fonte !== base.id) {
        const f = obterFonte(catalogo, col.fonte);
        incluir(f.id, f.chaveAnimal);
        incluir(f.id, f.dataEvento);
      }
    }
  }
  // Limites por requisição no Worker. Recusar o recorte inteiro evita resultados parciais.
  let celulasLidas = 0,
    celulasExportadas = 0;
  const dados = new Map<string, Resultado>();
  for (const [id, set] of campos) {
    const { provedor, fonte } = catalogo.get(id)!;
    const r = await provedor.consultar(id, ctx, [...set]);
    if (r.linhas.length > ctx.limite || (r.total ?? 0) > r.linhas.length)
      throw new ErroRelatorio(
        "O recorte de " + fonte.nome + " é grande demais. Reduza o período para consultar todos os registros.",
        413,
      );
    celulasLidas += r.linhas.length * Math.max(1, set.size);
    if (celulasLidas > 2_000_000)
      throw new ErroRelatorio("Muitos dados para uma consulta. Reduza o período ou o número de colunas.", 413);
    dados.set(id, r);
  }
  return def.secoes.map((s, i) => {
    const base = obterFonte(catalogo, s.fonte);
    const avisos = new Set<string>();
    for (const id of new Set([base.id, ...s.colunas.map((x) => x.fonte)])) {
      const mensagem = obterFonte(catalogo, id).aviso;
      if (mensagem) avisos.add(mensagem);
      for (const a of dados.get(id)!.avisos ?? []) avisos.add(a);
    }
    const agregados = new Map<string, ReturnType<typeof consolidar>>();
    const leitores = s.colunas.map((col) => {
      const campo = campoPermitido(catalogo, base, col);
      if (col.fonte === base.id) return (r: Linha) => r[col.campo] ?? null;
      const f = obterFonte(catalogo, col.fonte);
      const modo = col.agregacao ?? "ultimo",
        chave = JSON.stringify([f.id, campo.id, modo]);
      const ler = agregados.get(chave) ?? consolidar(dados.get(f.id)!.linhas, f, campo, modo);
      agregados.set(chave, ler);
      return (r: Linha) => ler(r[base.chaveAnimal!]);
    });
    const offset = ((paginas?.[i] ?? 1) - 1) * porPagina;
    const linhas: Valor[][] = [];
    // Ordenação e filtros usam apenas os campos necessários. Materializar todas as
    // colunas somente para as linhas da página, ou para a emissão solicitada.
    const selecionadas: { r: Linha; chave: Valor }[] = [];
    const ordem = s.ordem;
    function projetar(r: Linha) {
      if (!paginas) {
        celulasExportadas += leitores.length;
        if (celulasExportadas > 1_000_000)
          throw new ErroRelatorio(
            "A emissão excede um milhão de células. Reduza o período ou a quantidade de colunas.",
            413,
          );
      }
      linhas.push(leitores.map((ler) => ler(r)));
    }
    // Um animal pode ter mais de uma linha na fonte principal. Cada histórico
    // somado contribui uma vez por animal que passou pelos filtros, em todas as páginas.
    const somas = s.colunas.flatMap((col, indice) =>
      col.agregacao === "soma" ? [{ indice, valor: null as Prisma.Decimal | null }] : [],
    );
    const contados = new Set<Valor>();
    let total = 0;
    for (const r of dados.get(base.id)!.linhas) {
      if (!s.filtros.every((f) => atende(leitores[f.indice](r), f))) continue;
      if (somas.length && base.chaveAnimal) {
        const animal = r[base.chaveAnimal];
        if (animal != null && animal !== "" && !contados.has(animal)) {
          contados.add(animal);
          for (const soma of somas) {
            const n = leitores[soma.indice](r);
            if (typeof n === "number") soma.valor = (soma.valor ?? new Prisma.Decimal(0)).plus(n);
          }
        }
      }
      if (ordem) selecionadas.push({ r, chave: leitores[ordem.indice](r) });
      else if (!paginas || (total >= offset && total < offset + porPagina)) projetar(r);
      total++;
    }
    if (ordem) {
      const fator = ordem.direcao === "asc" ? 1 : -1;
      selecionadas.sort(({ chave: a }, { chave: b }) =>
        a == null ? (b == null ? 0 : 1) : b == null ? -1 : comparar(a, b) * fator,
      );
      for (const { r } of paginas ? selecionadas.slice(offset, offset + porPagina) : selecionadas) projetar(r);
    }
    return {
      linhas,
      total,
      ...(somas.length
        ? {
            somas: somas.flatMap(({ indice, valor }) =>
              valor == null ? [] : [{ indice, valor: valor.toNumber() }],
            ),
          }
        : {}),
      avisos: [...avisos],
    };
  });
}
export { acessivel, criarCatalogo, definicaoSchema, executar, obterFonte, validar };
