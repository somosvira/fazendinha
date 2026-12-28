import { z } from "zod";
import { ErroRelatorio, textoPersistivel } from "./tipos.js";
import { Prisma } from "@prisma/client";
import { graficoSchema, prepararGrafico, validarGraficos, type SerieGrafico } from "./graficos.js";
import type { Fonte, Campo, Linha, Provedor, Valor, Resultado, Contexto, Agregacao } from "./tipos.js";
export type Definicao = z.infer<typeof definicaoSchema>;
type Coluna = Definicao["secoes"][number]["colunas"][number];
type Filtro = Definicao["secoes"][number]["filtros"][number];
type Catalogo = Map<string, { fonte: Fonte; provedor: Provedor }>;
export type Tabela = {
  graficos?: SerieGrafico[];
  somas?: { indice: number; valor: number }[];
  fazenda?: boolean;
  linhas: Valor[][];
  total: number;
  avisos: string[];
};
const chave = z.string().min(1).max(140).refine(textoPersistivel);
const dataPeriodo = z
  .string()
  .date()
  .refine((s) => !s.startsWith("0000"));
const indice = z.number().int().nonnegative();
const coluna = z
  .object({
    fonte: chave,
    campo: chave,
    titulo: z.string().trim().max(100).refine(textoPersistivel).optional(),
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
    valor: z.string().trim().max(300).refine(textoPersistivel),
  })
  .strict();
const secao = z
  .object({
    fonte: chave,
    colunas: z.array(coluna).min(1).max(200),
    filtros: z.array(filtro).max(50),
    graficos: z.array(graficoSchema).max(4).optional(),
    ordem: z
      .object({ indice, direcao: z.enum(["asc", "desc"]) })
      .strict()
      .optional(),
  })
  .strict();
const definicaoSchema = z
  .object({
    versao: z.literal(1),
    nome: z.string().trim().min(1).max(120).refine(textoPersistivel),
    descricao: z.string().trim().max(360).refine(textoPersistivel),
    inicio: dataPeriodo,
    fim: dataPeriodo,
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
  return def.secoes.map((s) => {
    const base = obterFonte(c, s.fonte);
    const campos = s.colunas.map((col) => campoPermitido(c, base, col));
    const tipos = campos.map((campo, i) =>
      s.colunas[i].agregacao === "contagem" ? "numero" : (campo.tipo ?? "texto"),
    );
    validarGraficos(s.graficos, tipos);
    if (s.ordem && !campos[s.ordem.indice]) throw new ErroRelatorio("Coluna de ordenação inválida.");
    const filtros = s.filtros.map((regra) => {
      const i = regra.indice;
      if (!campos[i]) throw new ErroRelatorio("Coluna de filtro inválida.");
      return { indice: i, atende: prepararFiltro(regra, tipos[i], campos[i]) };
    });
    return { tipos, filtros };
  });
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
type Tipo = NonNullable<Campo["tipo"]>;
const vazio = (v: Valor) => v == null || (typeof v === "string" && !v.trim());
function numero(v: Valor) {
  if (typeof v === "number") return v;
  const s = String(v).trim();
  // Aceitar decimal com ponto e a notação brasileira, sem transformar "1.2,3" em "12,3".
  if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:\.\d{3})+),\d+|\d+(?:\.\d+)?|[.,]\d+)$/.test(s)) return NaN;
  return Number(s.includes(",") ? s.replaceAll(".", "").replace(",", ".") : s);
}
const normalizar = (v: Valor) =>
  String(v ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const rotuloBooleano = (v: Valor) => typeof v === "boolean" ? (v ? "Sim" : "Não") : v;
const dataLocal = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
// O filtro usa o dia exibido. Na ordenação e no último valor, desempatar pelo
// instante real mesmo quando os registros vierem com fusos diferentes.
function data(v: Valor, apenasDia = false) {
  if (typeof v !== "string") return null;
  if (/^\d{4}-\d\d-\d\dT/.test(v)) {
    const ts = Date.parse(v);
    if (!Number.isFinite(ts)) return null;
    const dia = dataLocal.format(ts);
    return apenasDia ? dia : dia + "T" + new Date(ts).toISOString();
  }
  const dia = v.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1");
  return /^\d{4}-\d\d-\d\d$/.test(dia) ? dia : null;
}
function chaveComparacao(v: Valor, tipo: Tipo, apenasDia = false) {
  if (vazio(v)) return null;
  switch (tipo) {
    case "data":
      return data(v, apenasDia);
    case "numero": {
      const n = numero(v);
      return Number.isFinite(n) ? n : null;
    }
    case "booleano": {
      if (typeof v === "boolean") return Number(v);
      const texto = normalizar(v);
      return ["sim", "true", "1"].includes(texto) ? 1 : ["nao", "false", "0"].includes(texto) ? 0 : null;
    }
    case "texto":
      return normalizar(v);
  }
}
type ChaveComparacao = ReturnType<typeof chaveComparacao>;
const colacao = new Intl.Collator("pt-BR", { numeric: true });
function comparar(x: NonNullable<ChaveComparacao>, y: NonNullable<ChaveComparacao>, tipo: Tipo) {
  if (x === y) return 0;
  // Resultado pode reunir medições numéricas e opções textuais. Agrupar por
  // tipo mantém uma ordem transitiva sem transformar o código "001" em 1.
  if (tipo === "texto" && (typeof x === "number" || typeof y === "number")) {
    if (typeof x !== typeof y) return typeof x === "number" ? -1 : 1;
    return x < y ? -1 : 1;
  }
  // A ordem natural mantém “Brinco 2” antes de “Brinco 10”, mas "001" e "1" são identificadores distintos.
  if (tipo === "texto") return colacao.compare(String(x), String(y)) || (x < y ? -1 : 1);
  return x < y ? -1 : 1;
}
function prepararFiltro(f: Filtro, tipo: Tipo, campo: Campo): (v: Valor) => boolean {
  if (f.op === "vazio") return vazio;
  if (f.op === "informado") return (v) => !vazio(v);
  if (!f.valor.trim()) throw new ErroRelatorio("Preencha os valores dos filtros.");
  // A coluna Resultado admite medições e opções. Só converter a busca em linhas com número real.
  const resultadoMisto = tipo === "texto" && campo.id === "resultado";
  if (f.op === "contem") {
    const busca = normalizar(f.valor);
    return (v) => {
      if (vazio(v)) return false;
      if (tipo === "data") {
        const dia = data(v, true);
        return dia != null && (dia.includes(busca) || dia.split("-").reverse().join("/").includes(busca));
      }
      if (tipo === "numero" || (resultadoMisto && typeof v === "number"))
        return String(v).replace(",", ".").includes(busca.replace(",", "."));
      return normalizar(rotuloBooleano(v)).includes(busca);
    };
  }
  const alvo = chaveComparacao(f.valor, tipo, true);
  if (alvo === null || (tipo === "data" && !z.string().date().safeParse(alvo).success)) {
    const esperado = tipo === "numero" ? "um número válido" : tipo === "data" ? "uma data válida" : "Sim ou Não";
    throw new ErroRelatorio("Informe " + esperado + " para " + campo.nome + ".");
  }
  const medida = resultadoMisto ? chaveComparacao(f.valor, "numero") : null;
  const respostaSimNao = resultadoMisto && alvo !== "true" && alvo !== "false";
  return (v) => {
    const numerico = resultadoMisto && typeof v === "number";
    const tipoLinha = numerico ? "numero" : tipo;
    const x = chaveComparacao(respostaSimNao ? rotuloBooleano(v) : v, tipoLinha, true);
    if (x === null) return false;
    const esperado = numerico ? medida : alvo;
    if (f.op === "diferente") return x !== esperado;
    if (esperado === null) return false;
    if (f.op === "igual") return x === esperado;
    const n = comparar(x, esperado, tipoLinha);
    switch (f.op) {
      case "maior":
        return n > 0;
      case "menor":
        return n < 0;
      case "maiorIgual":
        return n >= 0;
      case "menorIgual":
        return n <= 0;
      default:
        return false;
    }
  };
}

// Um índice por fonte. Só resumir um animal quando um filtro, a ordem, o total
// ou uma célula visível precisar dele, sem multiplicar históricos independentes.
function indexar(registros: Linha[], chave: string) {
  const indice = new Map<Valor, Linha[]>();
  for (const r of registros) {
    const id = r[chave];
    if (vazio(id)) continue;
    const grupo = indice.get(id);
    if (grupo) grupo.push(r);
    else indice.set(id, [r]);
  }
  return indice;
}
function valorFinito(n: number) {
  if (!Number.isFinite(n))
    throw new ErroRelatorio("Um valor calculado no relatório está fora do intervalo numérico.");
  return n;
}
function consolidar(registros: Linha[], f: Fonte, campo: string, modo: Agregacao) {
  let valor: Valor = null,
    ultimaData = "",
    q = 0,
    soma: Prisma.Decimal | undefined;
  for (const r of registros) {
    const v = r[campo];
    if (vazio(v)) continue;
    if (modo === "ultimo") {
      if (!f.dataEvento || registros.length === 1) return v;
      const dt = data(r[f.dataEvento]) ?? "";
      if (valor === null || dt > ultimaData) {
        valor = v;
        ultimaData = dt;
      }
    } else if (modo !== "contagem") {
      const n = numero(v);
      if (!Number.isFinite(n)) continue;
      if (registros.length === 1) return n;
      if (modo === "soma" || modo === "media") soma = soma ? soma.plus(n) : new Prisma.Decimal(n);
      else if (valor === null || (modo === "minimo" ? n < Number(valor) : n > Number(valor))) valor = n;
    }
    q++;
  }
  if (modo === "contagem") return q;
  if (soma) return valorFinito((modo === "media" ? soma.div(q) : soma).toNumber());
  return valor;
}
function leitorHistorico(
  indice: ReturnType<typeof indexar>,
  f: Fonte,
  campo: string,
  modo: Agregacao,
  trabalho: (quantidade: number) => void,
  reservarCache: () => boolean,
) {
  const cache = new Map<Valor, Valor>();
  return (id: Valor) => {
    if (vazio(id)) return null;
    const grupo = indice.get(id);
    if (!grupo) return modo === "contagem" ? 0 : null;
    const anterior = cache.get(id);
    if (anterior !== undefined) return anterior;
    trabalho(grupo.length);
    const valor = consolidar(grupo, f, campo, modo);
    if (reservarCache()) cache.set(id, valor);
    return valor;
  };
}
// Orçamento único da resposta, inclusive quando o consolidado chama executar
// para vários sítios. Medir o JSON em UTF-8 por célula evita alocar uma segunda
// cópia de todo o relatório só para descobrir que ultrapassou o limite.
export function criarOrcamento() {
  let disponiveis = 8_000_000 - 2,
    operacoes = 10_000_000,
    celulas = 0,
    tabelas = 0; // [ ... ] da resposta
  const excesso = () =>
    new ErroRelatorio("O resultado excede 8 MB. Reduza o período ou a quantidade de colunas.", 413);
  function bytes(n: number) {
    disponiveis -= n;
    if (disponiveis < 0) throw excesso();
  }
  // A página pode ter uma única linha e ainda exigir milhões de avaliações.
  // O orçamento de processamento é compartilhado por todas as seções e sítios.
  function trabalho(quantidade: number) {
    operacoes -= quantidade;
    if (operacoes < 0)
      throw new ErroRelatorio(
        "A consulta exige muitos cálculos. Reduza o período, os filtros ou o número de seções.",
        413,
      );
  }
  function reservarCelulas(quantidade: number) {
    celulas += quantidade;
    if (celulas > 1_000_000)
      throw new ErroRelatorio(
        "O resultado excede um milhão de células. Reduza o período ou a quantidade de colunas.",
        413,
      );
  }
  // Medir o conteúdo em blocos para não alocar o texto escapado inteiro se
  // uma única célula ultrapassar o limite. Preservar pares UTF-16 na divisão.
  function texto(s: string) {
    if (s.length > disponiveis) throw excesso();
    for (let inicio = 0; inicio < s.length; ) {
      let fim = Math.min(s.length, inicio + 16_384);
      if (s.codePointAt(fim - 1)! > 0xffff) fim++;
      bytes(Buffer.byteLength(JSON.stringify(s.slice(inicio, fim))) - 2);
      inicio = fim;
    }
  }
  // Reservar o rótulo ao criar o grupo, antes de acumular ou ordenar os pontos.
  function reservarPonto(rotulo: string, medidas: number) {
    reservarCelulas(1 + medidas);
    texto(rotulo);
  }
  function tabela(t: Tabela) {
    // Os colchetes das listas de linhas e pontos já estão incluídos nos metadados.
    const graficos = t.graficos?.map((g) => {
      g.pontos.forEach((p, i) => {
        bytes(Buffer.byteLength(JSON.stringify({ ...p, rotulo: "" })) + (i ? 1 : 0));
      });
      return { ...g, pontos: [] };
    });
    bytes(Buffer.byteLength(JSON.stringify({ ...t, graficos, linhas: [] })) + (tabelas ? 1 : 0));
    tabelas++;
  }
  function linha(valores: Valor[], indice: number) {
    reservarCelulas(valores.length);
    // Colchetes da linha, separadores das células e vírgula entre linhas.
    bytes(2 + Math.max(0, valores.length - 1) + (indice ? 1 : 0));
    for (const valor of valores) {
      if (typeof valor === "number") valorFinito(valor);
      if (typeof valor === "string") {
        bytes(2); // aspas
        texto(valor);
      } else bytes(Buffer.byteLength(JSON.stringify(valor)));
    }
  }
  return { bytes, tabela, linha, trabalho, reservarPonto };
}

async function executar(
  def: Definicao,
  catalogo: Catalogo,
  ctx: Contexto,
  paginas?: number[],
  porPagina = 25,
  orcamento = criarOrcamento(),
): Promise<Tabela[]> {
  const planos = validar(def, catalogo);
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
  let celulasLidas = 0;
  const dados = new Map<string, Resultado>();
  const leitores = new Map<Provedor, Provedor["consultar"]>();
  for (const [id, set] of campos) {
    const { provedor, fonte } = catalogo.get(id)!;
    // Os provedores também devolvem as chaves internas. Limitar a leitura antes de alocar as linhas.
    const projetadas = new Set(set);
    if (fonte.dataEvento) projetadas.add(fonte.dataEvento);
    const largura = Math.max(1, projetadas.size);
    const limite = Math.min(ctx.limite, Math.floor((2_000_000 - celulasLidas) / largura));
    if (limite < 1)
      throw new ErroRelatorio("Muitos dados para uma consulta. Reduza o período ou o número de colunas.", 413);
    let ler = leitores.get(provedor);
    if (!ler) {
      ler = provedor.abrirLeitura?.(new Set(campos.keys())) ?? provedor.consultar;
      leitores.set(provedor, ler);
    }
    const r = await ler(id, { ...ctx, limite }, [...set]);
    if (r.linhas.length > limite || (r.total ?? 0) > r.linhas.length)
      throw new ErroRelatorio(
        "O recorte de " + fonte.nome + " é grande demais. Reduza o período para consultar todos os registros.",
        413,
      );
    if (r.total != null && r.total < r.linhas.length)
      throw new ErroRelatorio("A quantidade de registros mudou durante a leitura. Consulte novamente.", 409);
    // A leitura é única por fonte, mas cada seção percorre a base com suas
    // próprias regras e totais. Reservar esse custo antes de aplicar qualquer filtro.
    for (const s of def.secoes) {
      if (s.fonte !== id) continue;
      const somas = s.colunas.filter((col) => col.agregacao === "soma").length;
      const graficos = s.graficos?.reduce((n, g) => n + 1 + g.valores.length, 0) ?? 0;
      orcamento.trabalho(r.linhas.length * (1 + s.filtros.length + somas + graficos));
    }
    celulasLidas += r.linhas.length * largura;
    dados.set(id, r);
  }
  const indices = new Map<string, ReturnType<typeof indexar>>();
  // O resumo de um animal independe da seção que o exibe. Conservar no máximo
  // 200 mil resultados por sítio. Depois disso, o cálculo segue sob demanda.
  const agregados = new Map<string, ReturnType<typeof leitorHistorico>>();
  let restantes = 200_000;
  const reservarCache = () => restantes-- > 0;
  return def.secoes.map((s, i) => {
    const { filtros, tipos } = planos[i];
    const base = obterFonte(catalogo, s.fonte);
    const avisos = new Set<string>();
    for (const id of new Set([base.id, ...s.colunas.map((x) => x.fonte)])) {
      const mensagem = obterFonte(catalogo, id).aviso;
      if (mensagem) avisos.add(mensagem);
      for (const a of dados.get(id)!.avisos ?? []) avisos.add(a);
    }
    const leitores = s.colunas.map((col) => {
      if (col.fonte === base.id) return (r: Linha) => r[col.campo] ?? null;
      const f = obterFonte(catalogo, col.fonte);
      const modo = col.agregacao ?? "ultimo",
        chave = JSON.stringify([f.id, col.campo, modo]);
      const indice = indices.get(f.id) ?? indexar(dados.get(f.id)!.linhas, f.chaveAnimal!);
      indices.set(f.id, indice);
      const ler =
        agregados.get(chave) ?? leitorHistorico(indice, f, col.campo, modo, orcamento.trabalho, reservarCache);
      agregados.set(chave, ler);
      return (r: Linha) => ler(r[base.chaveAnimal!]);
    });
    const offset = ((paginas?.[i] ?? 1) - 1) * porPagina;
    const graficos = s.graficos?.map((g) => {
      const tipo = tipos[g.eixo];
      return prepararGrafico(g, {
        tipo,
        reservarPonto: orcamento.reservarPonto,
        eixo(r) {
          const v = leitores[g.eixo](r);
          if (vazio(v)) return null;
          // Conservar o rótulo original dos textos, inclusive códigos como "001".
          return tipo === "texto" ? String(v) : chaveComparacao(v, tipo, true);
        },
        animal(r) {
          const id = base.chaveAnimal ? r[base.chaveAnimal] : null;
          return vazio(id) ? null : id;
        },
        comparar: (a, b) => comparar(a, b, tipo),
        medidas: g.valores.map((j) => ({
          historico: s.colunas[j].fonte !== base.id,
          ler(r) {
            const v = leitores[j](r);
            if (vazio(v)) return null;
            if (g.calculo === "contagem") return 1;
            const n = numero(v);
            return Number.isFinite(n) ? n : null;
          },
        })),
      });
    });
    const linhas: Valor[][] = [];
    // Ordenação e filtros usam apenas os campos necessários. Materializar todas as
    // colunas somente para as linhas da página, ou para a emissão solicitada.
    const selecionadas: { r: Linha; chave: ChaveComparacao }[] = [];
    const ordem = s.ordem;
    const ordenarResposta = ordem && tipos[ordem.indice] === "texto" && s.colunas[ordem.indice].campo === "resultado";
    function projetar(r: Linha) {
      const linha = leitores.map((ler) => ler(r));
      orcamento.linha(linha, linhas.length);
      linhas.push(linha);
    }
    // Um animal pode ter mais de uma linha na fonte principal. Cada histórico
    // somado contribui uma vez por animal que passou pelos filtros, em todas as páginas.
    const somas = s.colunas.flatMap((col, indice) =>
      col.agregacao === "soma" ? [{ indice, valor: null as Prisma.Decimal | null }] : [],
    );
    const contados = new Set<Valor>();
    let total = 0;
    for (const r of dados.get(base.id)!.linhas) {
      if (!filtros.every((f) => f.atende(leitores[f.indice](r)))) continue;
      if (graficos) for (const grafico of graficos) grafico.adicionar(r);
      if (somas.length && base.chaveAnimal) {
        const animal = r[base.chaveAnimal];
        if (!vazio(animal) && !contados.has(animal)) {
          contados.add(animal);
          for (const soma of somas) {
            const n = leitores[soma.indice](r);
            if (typeof n === "number") soma.valor = (soma.valor ?? new Prisma.Decimal(0)).plus(n);
          }
        }
      }
      if (ordem) {
        const v = leitores[ordem.indice](r);
        const chave = ordenarResposta && typeof v === "number"
          ? v
          : chaveComparacao(ordenarResposta ? rotuloBooleano(v) : v, tipos[ordem.indice]);
        selecionadas.push({ r, chave });
      } else if (!paginas || (total >= offset && total < offset + porPagina)) projetar(r);
      total++;
    }
    if (ordem) {
      if (total > 1) orcamento.trabalho(total * Math.ceil(Math.log2(total)));
      const fator = ordem.direcao === "asc" ? 1 : -1;
      selecionadas.sort(({ chave: a }, { chave: b }) =>
        a == null ? (b == null ? 0 : 1) : b == null ? -1 : comparar(a, b, tipos[ordem.indice]) * fator,
      );
      for (const { r } of paginas ? selecionadas.slice(offset, offset + porPagina) : selecionadas) projetar(r);
    }
    const tabela = {
      linhas,
      total,
      ...(graficos?.length ? { graficos: graficos.map((grafico) => grafico.concluir()) } : {}),
      ...(somas.length
        ? {
            somas: somas.flatMap(({ indice, valor }) =>
              valor == null ? [] : [{ indice, valor: valorFinito(valor.toNumber()) }],
            ),
          }
        : {}),
      avisos: [...avisos],
    };
    orcamento.tabela(tabela);
    return tabela;
  });
}
export { acessivel, criarCatalogo, definicaoSchema, executar, obterFonte, validar };
