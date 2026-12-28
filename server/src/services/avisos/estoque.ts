import { prisma } from "../../db.js";
import { consultarPosicao } from "./saldos.js";
import { avisoSaldo, avisosValidade } from "./saldos.calc.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

export async function avisosEstoque(ctx: ContextoAvisos): Promise<Aviso[]> {
  const { saldos } = await consultarPosicao(ctx);
  const avisos: Aviso[] = [];
  const ids = new Set<string>();
  const ate = new Date(ctx.ate);
  for (const saldo of saldos.values()) {
    const aviso = avisoSaldo(saldo);
    if (aviso) avisos.push(aviso);
    for (const lote of saldo.partidas) if (lote.validade && lote.validade <= ate) ids.add(lote.id);
  }
  if (!ids.size) return avisos;
  const lotes = await prisma.partidaProduto.findMany({
    where: { id: { in: [...ids] } }, select: { id: true, codigo: true },
  });
  const codigos = new Map(lotes.map(lote => [lote.id, lote.codigo]));
  return avisos.concat(avisosValidade(ctx, saldos.values(), codigos));
}
