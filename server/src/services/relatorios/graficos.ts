import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ErroRelatorio, textoPersistivel, type Campo, type Linha, type Valor } from "./tipos.js";

const indice = z.number().int().nonnegative();
export const graficoSchema = z
  .object({
    titulo: z.string().trim().min(1).max(100).refine(textoPersistivel).optional(),
    tipo: z.enum(["linha", "coluna", "area"]),
    eixo: indice,
    valores: z
      .array(indice)
      .min(1)
      .max(4)
      .refine((v) => new Set(v).size === v.length),
    calculo: z.enum(["soma", "media", "minimo", "maximo", "contagem"]),
    intervalo: z.enum(["dia", "mes", "ano"]).optional(),
  })
  .strict();

export type Grafico = z.infer<typeof graficoSchema>;
export type SerieGrafico = {
  pontos: { rotulo: string; valores: (number | null)[] }[];
  semEixo: number;
  aviso?: string;
};
type Tipo = NonNullable<Campo["tipo"]>;
type Chave = number | string;
type Medida = { historico: boolean; ler: (r: Linha) => number | null };
type Acumulador = { quantidade: number; valor: Prisma.Decimal | null };
type Grupo = { medidas: Acumulador[]; animais?: Set<Valor> };

// Os índices apontam somente para colunas já autorizadas da própria seção.
export function validarGraficos(graficos: Grafico[] | undefined, tipos: Tipo[]) {
  for (const g of graficos ?? []) {
    if (!tipos[g.eixo] || g.valores.some((i) => !tipos[i]))
      throw new ErroRelatorio("Escolha colunas desta tabela para o eixo e os valores do gráfico.");
    if (g.intervalo && tipos[g.eixo] !== "data")
      throw new ErroRelatorio("Escolha uma data para agrupar o gráfico por dia, mês ou ano.");
    if (g.calculo !== "contagem") {
      if (g.valores.includes(g.eixo)) throw new ErroRelatorio("Escolha um valor diferente do eixo do gráfico.");
      if (g.valores.some((i) => tipos[i] !== "numero"))
        throw new ErroRelatorio("Escolha valores numéricos para o gráfico ou use Contagem.");
    }
  }
}

function acumular(medida: Acumulador, n: number, calculo: Grafico["calculo"]) {
  medida.quantidade++;
  if (calculo === "contagem") return;
  if (medida.valor === null) medida.valor = new Prisma.Decimal(n);
  else if (calculo === "minimo") medida.valor = Prisma.Decimal.min(medida.valor, n);
  else if (calculo === "maximo") medida.valor = Prisma.Decimal.max(medida.valor, n);
  else medida.valor = medida.valor.plus(n);
}
function resultado({ quantidade, valor }: Acumulador, calculo: Grafico["calculo"]) {
  if (calculo === "contagem") return quantidade;
  if (valor === null) return null;
  const n = (calculo === "media" ? valor.div(quantidade) : valor).toNumber();
  if (!Number.isFinite(n))
    throw new ErroRelatorio("Um valor calculado no gráfico está fora do intervalo numérico.");
  return n;
}
function rotulo(chave: Chave, tipo: Tipo) {
  if (tipo === "data") return String(chave).split("-").reverse().join("/");
  if (tipo === "booleano") return chave ? "Sim" : "Não";
  return String(chave);
}

// Manter apenas os acumuladores por grupo. A página da tabela pode ter poucas
// linhas, mas a série deve considerar o recorte inteiro que passou nos filtros.
export function prepararGrafico(
  g: Grafico,
  opcoes: {
    tipo: Tipo;
    eixo: (r: Linha) => Chave | null;
    medidas: Medida[];
    animal: (r: Linha) => Valor;
    comparar: (a: Chave, b: Chave) => number;
    reservarPonto: (rotulo: string, medidas: number) => void;
  },
) {
  const { tipo, medidas } = opcoes;
  const historico = medidas.some((m) => m.historico);
  const grupos = new Map<Chave, Grupo>();
  const corte = g.intervalo === "ano" ? 4 : g.intervalo === "mes" ? 7 : 10;
  let semEixo = 0;
  function adicionar(r: Linha) {
    const eixo = opcoes.eixo(r);
    if (eixo === null) {
      semEixo++;
      return;
    }
    const chave = tipo === "data" ? String(eixo).slice(0, corte) : eixo;
    let grupo = grupos.get(chave);
    if (!grupo) {
      if (grupos.size >= 500)
        throw new ErroRelatorio("O gráfico ultrapassa 500 grupos. Agrupe as datas ou refine os filtros.", 413);
      opcoes.reservarPonto(rotulo(chave, tipo), medidas.length);
      grupo = {
        medidas: medidas.map(() => ({ quantidade: 0, valor: null })),
        animais: historico ? new Set() : undefined,
      };
      grupos.set(chave, grupo);
    }
    // Leituras de outras fontes são resumos por animal. Mesmo que a fonte
    // principal contenha vários eventos, cada resumo entra uma vez por grupo.
    const id = historico ? opcoes.animal(r) : null;
    const repetir = id === null || grupo.animais?.has(id);
    if (!repetir) grupo.animais?.add(id);
    for (let i = 0; i < medidas.length; i++) {
      const medida = medidas[i];
      if (medida.historico && repetir) continue;
      const n = medida.ler(r);
      if (n !== null) acumular(grupo.medidas[i], n, g.calculo);
    }
  }
  function concluir(): SerieGrafico {
    const pontos = [...grupos.keys()].sort(opcoes.comparar).map((chave) => ({
      rotulo: rotulo(chave, tipo),
      valores: grupos.get(chave)!.medidas.map((m) => resultado(m, g.calculo)),
    }));
    return {
      pontos,
      semEixo,
      ...(historico
        ? {
            aviso:
              "Cada histórico vinculado entra uma vez por animal em cada grupo. Um animal pode aparecer em grupos diferentes.",
          }
        : {}),
    };
  }
  return { adicionar, concluir };
}
