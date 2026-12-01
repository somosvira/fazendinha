import type { TipoBancario } from "@prisma/client";

type DadosBancarios = {
  tipo: string;
  instituicao?: string | null;
  instituicaoIspb?: string | null;
  tipoBancario?: TipoBancario | null;
  agencia?: string | null;
  numeroConta?: string | null;
  digito?: string | null;
};

export type IdentidadeBancaria = {
  instituicao: string;
  instituicaoIspb: string | null;
  tipoBancario: TipoBancario | null;
  agencia: string;
  numeroConta: string;
  digito: string | null;
};

export type Correspondencia = "MESMA_IDENTIDADE" | "DIGITO_AUSENTE";

function normalizarNumero(valor?: string | null) {
  const texto = valor?.normalize("NFC").toUpperCase().replace(/\s+/gu, "") ?? "";
  // Pontos em grupos de três são formatação. Outros separadores podem identificar um dígito.
  return /^\d{1,3}(?:\.\d{3})+$/.test(texto) ? texto.replaceAll(".", "") : texto;
}

export function identidadeBancaria(conta: DadosBancarios): IdentidadeBancaria | null {
  if (conta.tipo !== "BANCO") return null;
  const instituicao = conta.instituicao?.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("pt-BR");
  const agencia = normalizarNumero(conta.agencia);
  const numeroConta = normalizarNumero(conta.numeroConta);
  if (!instituicao || ![instituicao, agencia, numeroConta].every((valor) => /[\p{L}\p{N}]/u.test(valor))) return null;
  return {
    instituicao,
    instituicaoIspb: conta.instituicaoIspb ?? null,
    tipoBancario: conta.tipoBancario ?? null,
    agencia,
    numeroConta,
    digito: conta.digito?.normalize("NFC").trim().toUpperCase() || null,
  };
}

export function compararIdentidadeBancaria(a: IdentidadeBancaria, b: IdentidadeBancaria): Correspondencia | null {
  const mesmaInstituicao = a.instituicaoIspb && b.instituicaoIspb
    ? a.instituicaoIspb === b.instituicaoIspb
    : a.instituicao === b.instituicao;
  if (!mesmaInstituicao || a.agencia !== b.agencia || a.numeroConta !== b.numeroConta) return null;
  if (a.tipoBancario && b.tipoBancario && a.tipoBancario !== b.tipoBancario) return null;
  if (a.digito === null || b.digito === null) return "DIGITO_AUSENTE";
  return a.digito === b.digito ? "MESMA_IDENTIDADE" : null;
}

function mesmaIdentidadeCompleta(a: IdentidadeBancaria, b: IdentidadeBancaria) {
  const mesmaInstituicao = a.instituicaoIspb === b.instituicaoIspb && (a.instituicaoIspb !== null || a.instituicao === b.instituicao);
  return mesmaInstituicao && a.tipoBancario === b.tipoBancario && a.agencia === b.agencia && a.numeroConta === b.numeroConta && a.digito === b.digito;
}

export function identidadeBancariaDaAlteracao(
  anterior: DadosBancarios & { ativo: boolean },
  efetiva: DadosBancarios & { ativo: boolean },
) {
  const identidade = identidadeBancaria(efetiva);
  if (!identidade || (!anterior.ativo && efetiva.ativo)) return identidade;
  const identidadeAnterior = identidadeBancaria(anterior);
  return identidadeAnterior && mesmaIdentidadeCompleta(identidadeAnterior, identidade) ? null : identidade;
}
