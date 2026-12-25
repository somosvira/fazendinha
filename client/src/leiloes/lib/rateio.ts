// Espelho de server/src/services/leiloes/rateio.calc.ts para a prévia da tela; o servidor recalcula ao gravar.

export class RateioError extends Error {
  constructor(message: string, public readonly campo = "cotas") {
    super(message);
    this.name = "RateioError";
  }
}

export type CotaRateio = { percentual: string; propria: boolean };

/** O lance já está em centavos. A comissão aceita centésimos de ponto percentual. */
export function comissaoEmCentavos(lanceCentavos: number, parcelas: number, percentual: number) {
  const pontos = Math.round(percentual * 100);
  return Math.round((lanceCentavos * parcelas * pontos) / 10_000);
}

const CASAS = 10;
const ESCALA = 10n ** BigInt(CASAS);
/** 100% em unidades de 1e-10 ponto percentual. */
export const UM_INTEIRO = 100n * ESCALA;

export function percentualEmUnidades(percentual: string): bigint {
  const texto = String(percentual).trim().replace(",", ".");
  const casamento = /^(\d+)(?:\.(\d*))?$/.exec(texto);
  if (!casamento) throw new RateioError(`Percentual inválido: ${percentual}`);
  const [, inteiro, fracao = ""] = casamento;
  if (fracao.length > CASAS) throw new RateioError(`Use até ${CASAS} casas decimais no percentual`);
  return BigInt(inteiro) * ESCALA + BigInt(fracao.padEnd(CASAS, "0") || "0");
}

/** Texto canônico com 10 casas (ponto decimal), como o banco guarda. */
export function unidadesEmPercentual(unidades: bigint): string {
  return `${unidades / ESCALA}.${String(unidades % ESCALA).padStart(CASAS, "0")}`;
}

export function somaCotas(cotas: CotaRateio[]): bigint {
  return cotas.reduce((soma, cota) => soma + percentualEmUnidades(cota.percentual), 0n);
}

/** Divide 100% em `n` partes com 10 casas; a sobra vai para a primeira (a nossa, por convenção da tela). */
export function dividirIgualmente(n: number): string[] {
  if (!Number.isInteger(n) || n < 1) throw new RateioError("Informe ao menos um sócio");
  const total = BigInt(n);
  const cada = UM_INTEIRO / total;
  const sobra = UM_INTEIRO - cada * total;
  return Array.from({ length: n }, (_, i) => unidadesEmPercentual(cada + (i === 0 ? sobra : 0n)));
}

/**
 * Divide `centavos` pelas cotas, arredondando para baixo e distribuindo os centavos que sobram pelo
 * maior resto (empate: nossa cota primeiro, depois a ordem). Exige que as cotas fechem 100%.
 */
export function ratear(centavos: number, cotas: CotaRateio[]): number[] {
  if (!Number.isInteger(centavos) || centavos < 0) throw new RateioError("Valor inválido para rateio", "valor");
  const unidades = cotas.map((cota) => percentualEmUnidades(cota.percentual));
  if (unidades.reduce((s, u) => s + u, 0n) !== UM_INTEIRO) throw new RateioError("Os percentuais dos sócios precisam somar 100%");
  const valor = BigInt(centavos);
  const base = unidades.map((u) => (valor * u) / UM_INTEIRO);
  let sobra = valor - base.reduce((s, v) => s + v, 0n);
  const ordem = unidades
    .map((u, indice) => ({ indice, resto: (valor * u) % UM_INTEIRO, propria: cotas[indice].propria }))
    .sort((a, b) => (a.resto === b.resto ? Number(b.propria) - Number(a.propria) || a.indice - b.indice : a.resto > b.resto ? -1 : 1));
  for (const { indice } of ordem) {
    if (sobra <= 0n) break;
    base[indice] += 1n;
    sobra -= 1n;
  }
  return base.map(Number);
}

/**
 * Rateio acumulado das parcelas da nota: em cada parcela divide-se o acumulado até ali, e a parte do
 * sócio é a diferença para o acumulado anterior. Cada parcela fecha com a nota e o total de cada sócio
 * é o rateio da nota inteira. Retorna `[parcela][cota]` em centavos.
 */
export function ratearParcelasAcumulado(parcelasCentavos: number[], cotas: CotaRateio[]): number[][] {
  let acumulado = 0;
  let anterior = cotas.map(() => 0);
  return parcelasCentavos.map((parcela) => {
    acumulado += parcela;
    const atual = ratear(acumulado, cotas);
    const linha = atual.map((valor, i) => valor - anterior[i]);
    anterior = atual;
    return linha;
  });
}

/** Tolerância do arredondamento da tela (4 casas): 0,0001 ponto percentual. */
const TOLERANCIA = ESCALA / 10_000n;

/**
 * Só no cliente: a tela mostra 4 casas, mas o percentual vale com 10. Se a soma digitada difere de 100%
 * por até 0,0001%, a cota `indiceAjuste` absorve a diferença e a soma fecha exata. Diferença maior volta como está.
 */
export function fecharSoma(valores: string[], indiceAjuste: number): { fecha: boolean; valores: string[] } {
  let unidades: bigint[];
  try { unidades = valores.map((v) => percentualEmUnidades(v)); } catch { return { fecha: false, valores }; }
  const diferenca = UM_INTEIRO - unidades.reduce((s, u) => s + u, 0n);
  if (diferenca === 0n) return { fecha: true, valores };
  const ajustada = unidades[indiceAjuste] + diferenca;
  if ((diferenca < 0n ? -diferenca : diferenca) > TOLERANCIA || ajustada <= 0n) return { fecha: false, valores };
  return { fecha: true, valores: valores.map((v, i) => (i === indiceAjuste ? unidadesEmPercentual(ajustada) : v)) };
}
