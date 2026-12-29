import { Prisma } from "@prisma/client";
import { valoresMovimentosLeiteTx } from "../../estoque/leite.js";
import { custosFornecimentosColostroTx } from "../bezerreiro/colostro.js";
import { custosPorAnimal, destinosIndividuaisTx } from "../bezerreiro/destinos-individuais.js";
import type { FonteCusto } from "./custos.calc.js";

type Periodo = { inicio?: string; fim?: string };
const dataFato = (data: Date) => data.toISOString().slice(0, 10);
const litros = (quantidade: Prisma.Decimal | null) => quantidade == null ? "" : ` · ${quantidade.toFixed(3).replace(".", ",")} L`;

/**
 * Consumos sem ParticipacaoConsumoAnimal. Pertencem à ficha do destinatário,
 * sem classificação editável, serviço ou custo presumido da matriz produtora.
 */
export async function alimentacaoIndividualTx(
  tx: Prisma.TransactionClient, propriedadeId: number, animalId: string, periodo: Periodo,
): Promise<FonteCusto[]> {
  const de = periodo.inicio ? new Date(periodo.inicio) : undefined;
  const ate = periodo.fim ? new Date(periodo.fim) : undefined;
  const data = { ...(de && { gte: de }), ...(ate && { lte: ate }) };
  const [destinos, ofertas, colostros] = await Promise.all([
    destinosIndividuaisTx(tx, propriedadeId, [animalId], de, ate, { incluirColostro: true }),
    // A oferta do Bezerreiro tem parcelas em litros. Um item de fechamento
    // normal já foi atribuído por animal-dias e não pode entrar de novo.
    tx.fornecimentoNutricionalLeite.findMany({
      where: {
        propriedadeId, status: "CONFIRMADO", data,
        ItemFechamentoConsumo: { fechamentoId: null, grupoOferta: { oferta: { propriedadeId, status: "CONFIRMADO" } } },
        parcelas: { some: { animalId, quantidadeLitros: { gt: 0 } } },
      },
      select: {
        id: true, data: true, quantidadeLitros: true,
        parcelas: { select: { animalId: true, quantidadeLitros: true } },
        movimentos: {
          where: { MovimentoEstoque: { propriedadeId, tipo: "SAIDA", origem: "NUTRICAO", status: "CONFIRMADO", reversaoDeId: null } },
          select: { movimentoId: true, quantidadeLitros: true },
        },
      },
      orderBy: { id: "asc" },
    }),
    custosFornecimentosColostroTx(tx, propriedadeId, { de: periodo.inicio, ate: periodo.fim, animalIds: [animalId] }),
  ]);

  const valores = await valoresMovimentosLeiteTx(tx, [
    ...destinos.map(d => d.movimentoId),
    ...ofertas.flatMap(o => o.movimentos.map(m => m.movimentoId)),
  ]);
  const fontes: FonteCusto[] = [];
  function acrescentar(id: string, componente: string, dia: string, descricao: string, quantidade: Prisma.Decimal | null,
    valorMaterial: Prisma.Decimal | null, movimentoEstoqueId: string | null = null) {
    fontes.push({
      id, componenteId: `${componente}:${animalId}`, tipo: "NUTRICAO", animalId, propriedadeId, data: dia,
      descricao: descricao + litros(quantidade), periodoConsumo: { inicio: dia, fim: dia },
      estadoFato: componente.startsWith("colostro") ? "VALIDO" : "CONFIRMADO",
      participacaoId: null, origemMaterial: "NUTRICAO", movimentoEstoqueId, operacaoServicoId: null,
      valorMaterial, valorServico: null, classificacao: null,
    });
  }

  for (const d of destinos) {
    const parcela = d.parcelas.find(p => p.animalId === animalId);
    if (!parcela) continue;
    const nome = d.natureza === "COLOSTRO" ? "Colostro" : d.natureza === "LEITE_NAO_COMERCIAL" ? "Leite não comercial" : "Leite";
    const custo = custosPorAnimal(d, valores.get(d.movimentoId)?.valorTotal).get(animalId);
    acrescentar(parcela.fornecimentoColostroId ?? d.id, "destino", dataFato(d.data), `${nome} · destino individual`, parcela.quantidadeLitros, custo ?? null, d.movimentoId);
  }
  for (const o of ofertas) {
    const parcela = o.parcelas.find(p => p.animalId === animalId);
    if (!parcela || !parcela.quantidadeLitros.gt(0)) continue;
    let saldo = o.quantidadeLitros;
    let total: Prisma.Decimal | null = new Prisma.Decimal(0);
    for (const m of o.movimentos) {
      saldo = saldo.minus(m.quantidadeLitros);
      const valor = valores.get(m.movimentoId)?.valorTotal;
      total = valor == null || total == null ? null : total.plus(valor);
    }
    const custo = custosPorAnimal(o, saldo.isZero() ? total : null).get(animalId);
    acrescentar(o.id, "oferta", dataFato(o.data), "Leite · oferta do bezerreiro", parcela.quantidadeLitros,
      custo ?? null, o.movimentos.length === 1 ? o.movimentos[0].movimentoId : null);
  }

  for (const c of colostros) {
    acrescentar(c.fornecimentoId, "colostro", c.data, "Fornecimento de colostro", c.quantidadeLitros, c.valorTotal);
    if (c.pendente && c.valorTotal != null) {
      acrescentar(c.fornecimentoId, "colostro-pendente", c.data, "Colostro · parcela a apurar", null, null);
    }
  }
  return fontes;
}
