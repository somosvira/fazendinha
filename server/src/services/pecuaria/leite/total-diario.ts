import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auditar, hojeFazendaDate, RebanhoError } from "../rebanho/regras.js";
import { operacaoIdempotenteTx } from "../reproducao/operacoes.js";
import { transacaoPecuaria } from "../transacao.js";
import { conferirSitioLeiteTx, travarRotinaLeiteTx } from "./configuracoes.js";
import { dataLeiteSchema, propriedadeLeiteSchema } from "./schemas.js";
import { consultarPlantelLeiteTx } from "./indicadores-plantel.js";
import { calcularMediaPlantelDia } from "./indicadores-plantel.calc.js";

const litros = z.number().finite().min(0).lt(1e11).refine(n => new Prisma.Decimal(n).decimalPlaces() <= 3,
  "Use até três casas decimais para os litros.");
export const totalDiarioSchema = z.object({
  chave: z.string().uuid(), propriedadeId: propriedadeLeiteSchema, data: dataLeiteSchema,
  litros, litrosBezerreiro: litros.nullish(), referencia: z.string().trim().max(200).nullish(),
  versaoEsperada: z.number().int().min(0), motivo: z.string().trim().min(5).max(500).optional(),
}).strict().superRefine((v, ctx) => {
  if (v.litrosBezerreiro != null && v.litrosBezerreiro > v.litros)
    ctx.addIssue({ code: "custom", path: ["litrosBezerreiro"], message: "O volume do bezerreiro já está incluído no total e não pode excedê-lo." });
  if (v.versaoEsperada && !v.motivo)
    ctx.addIssue({ code: "custom", path: ["motivo"], message: "Justifique a alteração do total diário." });
});
type Entrada = z.infer<typeof totalDiarioSchema>;
type Tx = Prisma.TransactionClient;

/** Um único fato por dia/sítio. O Excel exclui colostro e inclui leite fornecido às crias.
 * O volume sem turno não tem natureza comercial presumida nem movimenta o estoque. */
export async function lerTotalDiarioTx(tx: Tx, propriedadeId: number, data: string) {
  await conferirSitioLeiteTx(tx, propriedadeId);
  const registro = await tx.totalDiarioLeite.findUnique({ where: { propriedadeId_data: { propriedadeId, data: new Date(data) } } });
  const plantel = await consultarPlantelLeiteTx(tx, [propriedadeId], data, data);
  const litros = registro?.litros.toNumber() ?? null;
  return {
    propriedadeId, data, versao: registro?.versao ?? 0, litros, litrosBezerreiro: registro?.litrosBezerreiro?.toNumber() ?? null,
    referencia: registro?.referencia ?? null, plantel: calcularMediaPlantelDia(plantel.get(data)!, litros),
  };
}
export const consultarTotalDiario = (propriedadeId: number, data: string) =>
  transacaoPecuaria(tx => lerTotalDiarioTx(tx, propriedadeId, data));

export async function gravarTotalDiarioTx(tx: Tx, entrada: Entrada, usuarioId: number | null) {
  if (!usuarioId) throw new RebanhoError("VALIDACAO", "Identifique o responsável pelo lançamento.");
  const input = totalDiarioSchema.parse(entrada);
  const { propriedadeId, versaoEsperada, motivo } = input;
  const data = new Date(input.data);
  if (data > hojeFazendaDate()) throw new RebanhoError("VALIDACAO", "Não é possível registrar produção futura.", "data");
  await travarRotinaLeiteTx(tx, propriedadeId);
  await conferirSitioLeiteTx(tx, propriedadeId, true);
  await operacaoIdempotenteTx(tx, input, usuarioId, "TOTAL_DIARIO_LEITE", async () => {
    const antes = await tx.totalDiarioLeite.findUnique({ where: { propriedadeId_data: { propriedadeId, data } } });
    if ((antes?.versao ?? 0) !== versaoEsperada)
      throw new RebanhoError("CONFLITO", "O total desse dia mudou. Consulte a versão atual antes de corrigir.", "versaoEsperada");
    const campos = { litros: input.litros, litrosBezerreiro: input.litrosBezerreiro ?? null,
      referencia: input.referencia || null, atualizadoPorId: usuarioId };
    const depois = antes
      ? await tx.totalDiarioLeite.update({ where: { id: antes.id, versao: versaoEsperada }, data: { ...campos, versao: { increment: 1 } } })
      : await tx.totalDiarioLeite.create({ data: { ...campos, propriedadeId, data } });
    await auditar(tx, { entidade: "TotalDiarioLeite", entidadeId: depois.id, propriedadeId, usuarioId,
      acao: antes ? "CORRECAO" : "REGISTRO", antes, depois: { ...depois, motivo } });
    return { id: depois.id };
  });
  // Mesmo em reenvio, a data de secagem pode ter sido corrigida depois do lançamento.
  return lerTotalDiarioTx(tx, propriedadeId, input.data);
}
export const salvarTotalDiario = (input: Entrada, usuarioId: number | null) =>
  transacaoPecuaria(tx => gravarTotalDiarioTx(tx, input, usuarioId));
