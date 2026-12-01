// Herança de participação: a cria (ou o ativo gerado) herda a composição vigente de onde veio.
// Funções puras; o serviço (heranca.ts) aplica o resultado como condomínio com origem HERANCA, sem lançamento financeiro.
import { percentualEmUnidades, RateioError, UM_INTEIRO } from "./rateio.calc.js";
import { LeiloesError, type CotaInput } from "./schemas.js";

export type CotaOrigem = { propria: boolean; parceiroId: string | null; percentual: string };
export type DecisaoDono = { modo: "HERDAR" | "NOS" | "AJUSTAR"; cotas?: CotaInput[]; motivo?: string | null };

const soNos = (cotas: CotaInput[]) => cotas.every((c) => "propria" in c);

/** Cotas da cria; `null` = só nós (nenhum condomínio). */
export function cotasHerdadas(origem: CotaOrigem[] | null, decisao: DecisaoDono): CotaInput[] | null {
  if (decisao.modo === "NOS") return null;
  if (decisao.modo === "HERDAR") {
    if (!origem?.length) return null;
    const cotas: CotaInput[] = origem.map((c) => (c.propria ? { propria: true as const, percentual: c.percentual } : { parceiroId: c.parceiroId!, percentual: c.percentual }));
    return soNos(cotas) ? null : cotas;
  }
  const cotas = decisao.cotas ?? [];
  if ((decisao.motivo?.trim().length ?? 0) < 5) throw new LeiloesError("VALIDACAO", "Explique o motivo do ajuste", "donoCria.motivo");
  if (!cotas.length) throw new LeiloesError("VALIDACAO", "Informe os sócios da cria", "donoCria.cotas");
  let soma = 0n;
  for (const c of cotas) {
    let u: bigint;
    try { u = percentualEmUnidades(c.percentual); } catch (e) { throw new LeiloesError("VALIDACAO", e instanceof RateioError ? e.message : "Percentual inválido", "donoCria.cotas"); }
    if (u <= 0n) throw new LeiloesError("VALIDACAO", "O percentual precisa ser maior que zero", "donoCria.cotas");
    soma += u;
  }
  if (soma !== UM_INTEIRO) throw new LeiloesError("VALIDACAO", "Os percentuais dos sócios precisam somar 100%", "donoCria.cotas");
  if (cotas.filter((c) => "propria" in c).length > 1) throw new LeiloesError("VALIDACAO", "A nossa cota aparece mais de uma vez", "donoCria.cotas");
  return soNos(cotas) ? null : cotas;
}

const DIA = 86_400_000;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA);

/** Prenhez atrasada = passou da previsão de parto além da tolerância. */
export function situacaoPrenhez(previsao: string | null, hoje: string, toleranciaDias = 15) {
  if (!previsao) return { atrasada: false, diasAtraso: 0, diasParaParto: null as number | null };
  const diasParaParto = diasEntre(hoje, previsao);
  const diasAtraso = Math.max(0, -diasParaParto);
  return { atrasada: diasAtraso > toleranciaDias, diasAtraso, diasParaParto };
}
