import { describe, expect, it } from "vitest";
import { compararIdentidadeBancaria, identidadeBancaria, identidadeBancariaDaAlteracao } from "./contas-semelhantes.calc.js";

const conta = {
  tipo: "BANCO", instituicao: "Banco Horizonte", agencia: "0001", numeroConta: "0012345", digito: "X",
  tipoBancario: "CORRENTE", ativo: true,
} as const;

function comparar(dados: Partial<Parameters<typeof identidadeBancaria>[0]>, base = identidadeBancaria(conta)) {
  const outra = identidadeBancaria({ ...conta, ...dados });
  if (!base || !outra) throw new Error("Identidade bancária incompleta na fixture");
  return compararIdentidadeBancaria(base, outra);
}

describe("identidade bancária para aviso de contas semelhantes", () => {
  it("compara caixa, espaços e pontos de agrupamento sem alterar os dados da conta", () => {
    expect(comparar({ instituicao: "  BANCO   Horizonte  ", agencia: "0.001", numeroConta: "0.012. 345", digito: " x " })).toBe("MESMA_IDENTIDADE");
    expect(comparar({ agencia: "1" })).toBeNull();
    expect(comparar({ numeroConta: "12345" })).toBeNull();
    expect(comparar({ instituicao: "Banco Horizonte Cooperativo" })).toBeNull();
  });

  it("distingue dígitos divergentes e não divide um dígito embutido no número", () => {
    expect(comparar({ digito: "Y" })).toBeNull();
    expect(comparar({ numeroConta: "0012345-X", digito: null })).toBeNull();
    expect(comparar({ numeroConta: "001234.5", digito: null })).toBeNull();
    expect(comparar({ digito: null })).toBe("DIGITO_AUSENTE");
    const semDigito = identidadeBancaria({ ...conta, digito: null });
    expect(comparar({}, semDigito)).toBe("DIGITO_AUSENTE");
    expect(comparar({ digito: " " }, semDigito)).toBe("DIGITO_AUSENTE");
  });

  it("distingue tipos bancários informados e compara cadastro legado sem subtipo", () => {
    expect(comparar({ tipoBancario: "POUPANCA" })).toBeNull();
    expect(comparar({ tipoBancario: null })).toBe("MESMA_IDENTIDADE");
  });

  it("prioriza ISPB apenas quando as duas contas já têm um vínculo", () => {
    const vinculada = identidadeBancaria({ ...conta, instituicaoIspb: "00000001" });
    expect(comparar({ instituicao: "Horizonte S.A.", instituicaoIspb: "00000001" }, vinculada)).toBe("MESMA_IDENTIDADE");
    expect(comparar({ instituicaoIspb: "00000002" }, vinculada)).toBeNull();
    expect(comparar({}, vinculada)).toBe("MESMA_IDENTIDADE");
    expect(comparar({ instituicao: "Horizonte S.A." }, vinculada)).toBeNull();
  });

  it.each([
    { tipo: "CAIXA" }, { tipo: "APLICACAO" }, { instituicao: null }, { agencia: " " }, { numeroConta: "-" },
  ])("exclui identidades não bancárias ou incompletas %j", (dados) => {
    expect(identidadeBancaria({ ...conta, ...dados })).toBeNull();
  });

  it("compara alteração efetiva e reativação sem bloquear a manutenção rotineira", () => {
    expect(identidadeBancariaDaAlteracao(conta, { ...conta, agencia: "0.001" })).toBeNull();
    expect(identidadeBancariaDaAlteracao(conta, { ...conta, ativo: false })).toBeNull();
    expect(identidadeBancariaDaAlteracao({ ...conta, agencia: null }, conta)).toMatchObject({ agencia: "0001" });
    expect(identidadeBancariaDaAlteracao({ ...conta, ativo: false }, conta)).toMatchObject({ agencia: "0001" });
    const vinculada = { ...conta, instituicaoIspb: "00000001" };
    expect(identidadeBancariaDaAlteracao(vinculada, { ...vinculada, instituicao: "Horizonte S.A." })).toBeNull();
    expect(identidadeBancariaDaAlteracao(conta, vinculada)).toMatchObject({ instituicaoIspb: "00000001" });
  });
});
