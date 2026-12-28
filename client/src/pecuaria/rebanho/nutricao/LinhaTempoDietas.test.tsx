// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LinhaTempoDietas } from "./LinhaTempoDietas";
import { situacaoDoLote } from "./situacaoFechamento";
import type { ResumoNutricional } from "./api";

afterEach(() => { cleanup(); vi.useRealTimers(); });

const vigente = { id: "v", desde: "2026-10-29T00:00:00.000Z", ate: null, dieta: { id: "d", nome: "Dieta atual", versao: 1 } };
const resumo: ResumoNutricional = {
  lote: { id: "l", nome: "Matrizes", propriedadeId: 1, propriedade: { id: 1, nome: "Principal" }, ativo: true, animaisAtivos: 2, observacao: null },
  vigente, programada: null, verValores: false,
  custos: { fechamentos: 0, animalDias: 0, custoConhecido: null, custoPorAnimalDia: null, coberturaCustoCompleta: false },
};

it.each([
  ["2026-11-01T02:59:59Z", "31/10/2026", "2026-10-30"],
  ["2026-11-01T03:00:00Z", "01/11/2026", "2026-10-31"],
])("usa o mesmo dia da fazenda na linha de dietas e nos dias a fechar em %s", (instante, hoje, ontem) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instante));
  const { container } = render(<LinhaTempoDietas itens={[vigente]} vigenteId="v" programada={null} escrever={false} loteId="l" />);
  expect(Array.from(container.querySelectorAll("time"), e => e.textContent)).toEqual(["29/10/2026", hoje]);
  expect(situacaoDoLote(resumo, null, []).fim).toBe(ontem);
});
