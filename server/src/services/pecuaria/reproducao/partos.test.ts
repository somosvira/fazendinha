import { describe, it, expect, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { partoAmpliadoSchema, correcaoPartoAmpliadaSchema } from "./partos.schemas.js";
vi.mock("../rebanho/animais.js", () => ({ registrarPesagemTx: vi.fn() }));
vi.mock("../sanidade/ocorrencias.js", () => ({ criarOcorrenciaOperacionalTx: vi.fn() }));
import { criarOcorrenciaOperacionalTx } from "../sanidade/ocorrencias.js";
import { normalizarDetalhesParto, aplicarRetencaoPartoTx, aplicarPesoPartoTx, corrigirPesosCriasTx } from "./partos.js";
const id = "7e59821f-4c09-4e95-8d4e-699f32738c2b";
const base = { chave: id, animalId: id, propriedadeId: 1, data: "2026-01-01", tipo: "ABORTO",observacao:"Aborto observado; causa clínica desconhecida" };
const parto = (extra = {}) => ({ id, animalId: id, propriedadeId: 1, data: new Date("2026-01-01"), tipo: "NORMAL", desfecho: "NASCIMENTO", dificuldade: false, retencaoPlacenta: null, ocorridoEm: null, horarioEstimado: false, ...extra } as Prisma.PartoAnimalGetPayload<Record<string, never>>);
const tx = (extra = {}) => ({ ocorrenciaSanitaria: { count: vi.fn().mockResolvedValue(0) }, ...extra } as unknown as Prisma.TransactionClient);
describe("contrato e precisão do parto", () => {
  it("preserva entrada legada e valida a decisão da lactação anterior com identidade e versão", () => {
    const referencia = { id, versaoEsperada: 2 };
    const secagem = { ...referencia, decisao: "SECAGEM_REAL", data: "2025-12-10", horario: "16:00", motivo: "Secagem registrada", propriedadeId: 2 };
    for (const lactacaoAnterior of [null, secagem, { ...referencia, decisao: "DATA_DESCONHECIDA" }, { ...referencia, decisao: "SEM_PERIODO_SECO", motivo: "Não houve período seco" }])
      expect(partoAmpliadoSchema.parse({ ...base, lactacaoAnterior }).lactacaoAnterior).toEqual(lactacaoAnterior);
    for (const lactacaoAnterior of [{ ...secagem, versaoEsperada: undefined }, { ...secagem, horario: "25:00" }, { ...secagem, data: undefined },
      { ...referencia, decisao: "SEM_PERIODO_SECO" }, { ...referencia, decisao: "DATA_DESCONHECIDA", data: "2025-12-10" }])
      expect(partoAmpliadoSchema.safeParse({ ...base, lactacaoAnterior }).success).toBe(false);
  });
  it("aceita entrada antiga e mantém desconhecidos sem inventar indução ou horário", () => {
    const input = partoAmpliadoSchema.parse(base);
    expect(normalizarDetalhesParto(input, input.data)).toMatchObject({ tipo: "ABORTO", desfecho: "ABORTO", induzido: null, dificuldade: null, ocorridoEm: null, retencaoPlacenta: null });
  });
  it("não transforma nascimento sem dificuldade informada em normal", () => {
    const input = partoAmpliadoSchema.parse({ ...base, tipo: undefined, desfecho: "NASCIMENTO" });
    expect(normalizarDetalhesParto(input, input.data)).toMatchObject({ tipo: "NASCIMENTO", dificuldade: null });
  });
  it("recusa campos desconhecidos e estimado sem horário na criação", () => {
    expect(partoAmpliadoSchema.safeParse({ ...base, colostro: true }).success).toBe(false);
    expect(partoAmpliadoSchema.safeParse({ ...base, horarioEstimado: true }).success).toBe(false);
  });
  it("confere dia de São Paulo e o instante futuro", () => {
    expect(() => normalizarDetalhesParto({ tipo: "NORMAL", ocorridoEm: "2026-01-02T01:30:00Z" }, "2026-01-01")).not.toThrow();
    expect(() => normalizarDetalhesParto({ tipo: "NORMAL", ocorridoEm: "2026-01-02T03:30:00Z" }, "2026-01-01")).toThrow(/São Paulo/);
    expect(() => normalizarDetalhesParto({ tipo: "NORMAL", ocorridoEm: "2099-01-01T12:00:00-03:00" }, "2099-01-01")).toThrow(/futuro/);
  });
  it("preserva horário estimado existente na correção parcial e exige removê-lo ao apagar horário", () => {
    const anterior = parto({ ocorridoEm: new Date("2026-01-01T12:00:00Z"), horarioEstimado: true });
    expect(normalizarDetalhesParto({}, "2026-01-01", anterior)).toMatchObject({ horarioEstimado: true, ocorridoEm: anterior.ocorridoEm });
    expect(() => normalizarDetalhesParto({ ocorridoEm: null }, "2026-01-01", anterior)).toThrow(/estimado/);
  });
  it("corrige natimorto para aborto atualizando ambos códigos e não altera natimorto por anotação", () => {
    expect(normalizarDetalhesParto({ desfecho: "ABORTO" }, "2026-01-01", parto({ tipo: "NATIMORTO" }))).toMatchObject({ tipo: "ABORTO", desfecho: "ABORTO" });
    expect(normalizarDetalhesParto({}, "2026-01-01", parto({ tipo: "NATIMORTO" }))).toMatchObject({ tipo: "NATIMORTO" });
  });
  it("recusa declarações contraditórias e aceita chave/versão na correção", () => {
    expect(() => normalizarDetalhesParto({ tipo: "ABORTO", desfecho: "NASCIMENTO" }, "2026-01-01")).toThrow(/incompatíveis/);
    expect(() => normalizarDetalhesParto({ tipo: "NORMAL", dificuldade: true }, "2026-01-01")).toThrow(/incompatíveis/);
    expect(correcaoPartoAmpliadaSchema.parse({ propriedadeId: 1, motivo: "Conferência", chave: id, versaoEsperada: 2 }).versaoEsperada).toBe(2);
  });
});
describe("vínculos atômicos do parto", () => {
  it("exige revisão explícita se RP false/null contradiz ocorrência válida", async () => {
    const db = tx({ ocorrenciaSanitaria: { count: vi.fn().mockResolvedValue(1) } });
    await expect(aplicarRetencaoPartoTx(db, parto(), {}, null)).rejects.toThrow(/Desvincule explicitamente/);
    await expect(aplicarRetencaoPartoTx(db, parto({ retencaoPlacenta: false }), { ocorrenciaRetencao: { acao: "VINCULAR", ocorrenciaId: id } }, null)).rejects.toThrow(/Sim/);
  });
  it("RP histórica true pode permanecer sem ocorrência, inclusive após tratamento encerrado", async () => {
    await expect(aplicarRetencaoPartoTx(tx(), parto({ retencaoPlacenta: true }), {}, null)).resolves.toBeUndefined();
  });
  it("recusa vincular ocorrência de outro animal sem sobrescrever o fato", async () => {
    const update = vi.fn();
    const db = tx({ ocorrenciaSanitaria: { findUnique: vi.fn().mockResolvedValue({ id, animalId: "outro", propriedadeId: 1, status: "VALIDO", inicio: new Date("2026-01-02") }), update } });
    await expect(aplicarRetencaoPartoTx(db, parto({ retencaoPlacenta: true }), { ocorrenciaRetencao: { acao: "VINCULAR", ocorrenciaId: id } }, null)).rejects.toThrow(/incompatível/);
    expect(update).not.toHaveBeenCalled();
  });
  it("peso da cria natimorta não cria animal ou pesagem", async () => {
    await expect(aplicarPesoPartoTx(tx(), parto(), { acao: "VINCULAR", pesagemId: id }, null, { id, animalId: null })).rejects.toThrow(/sem animal/);
  });
  it("recusa usar snapshot para corrigir peso de cria viva", async () => {
    const db = tx({ criaParto: { findFirst: vi.fn().mockResolvedValue({ id, animalId: id }) } });
    await expect(corrigirPesosCriasTx(db, parto(), { propriedadeId: 1, motivo: "Conferência", pesosCrias: [{ criaId: id, pesoKg: 32 }] }, null)).rejects.toThrow(/pesagem vinculada/);
  });
});

it("grau de RP é opcional, restrito a RP presente e preservado na correção parcial", () => {
  for (const grau of [1, 2, 3]) expect(partoAmpliadoSchema.parse({ ...base, retencaoPlacenta: true, grauRetencaoPlacenta: grau }).grauRetencaoPlacenta).toBe(grau);
  for (const rp of [false, null, undefined]) expect(partoAmpliadoSchema.safeParse({ ...base, retencaoPlacenta: rp, grauRetencaoPlacenta: 1 }).success).toBe(false);
  expect(partoAmpliadoSchema.safeParse({ ...base, retencaoPlacenta: true, grauRetencaoPlacenta: 4 }).success).toBe(false);
  const anterior = parto({ retencaoPlacenta: true, grauRetencaoPlacenta: 2 });
  expect(normalizarDetalhesParto({}, "2026-01-01", anterior).grauRetencaoPlacenta).toBe(2);
  expect(() => normalizarDetalhesParto({ retencaoPlacenta: false }, "2026-01-01", anterior)).toThrow(/remova explicitamente/);
  expect(normalizarDetalhesParto({ retencaoPlacenta: false, grauRetencaoPlacenta: null }, "2026-01-01", anterior).grauRetencaoPlacenta).toBeNull();
});

it("RP nova compartilha conferência de impactos e recusa prévia obsoleta antes de vincular fato", async () => {
  const impacto={revisao:"a".repeat(64),motivo:"Efeitos conferidos para a ocorrência RP"};
  const criar=vi.mocked(criarOcorrenciaOperacionalTx);criar.mockClear();criar.mockRejectedValueOnce(new Error("Prévia de impactos obsoleta"));
  const update=vi.fn(),db=tx({ocorrenciaSanitaria:{update}});
  const input=partoAmpliadoSchema.parse({...base,retencaoPlacenta:true,ocorrenciaRetencao:{acao:"CRIAR",doencaId:id,inicio:"2026-01-02",impacto}});
  await expect(aplicarRetencaoPartoTx(db,parto({retencaoPlacenta:true}),input,7)).rejects.toThrow("obsoleta");
  expect(criar).toHaveBeenCalledWith(db,expect.objectContaining({chave:id,animalId:id,propriedadeId:1,doencaId:id,inicio:"2026-01-02",impacto}),7);
  expect(update).not.toHaveBeenCalled();
});
