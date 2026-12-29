import type { Prisma } from '@prisma/client';
import { distribuirQuantidade } from './aleitamento.calc.js';

/** Saídas individuais já baixadas pelo Leite. O aleitamento exclui o colostro.
 * O vínculo com FornecimentoNutricionalLeite reserva a saída à oferta coletiva. */
export async function destinosIndividuaisTx(tx: Prisma.TransactionClient, propriedadeId: number,
  animalIds: string[], de?: Date, ate?: Date, { incluirColostro = false } = {}) {
  if (!animalIds.length) return [];
  const naturezas = ['LEITE_COMUM', 'LEITE_NAO_COMERCIAL'];
  if (incluirColostro) naturezas.push('COLOSTRO');
  return tx.destinoInternoLeite.findMany({
    where: {
      propriedadeId, status: 'CONFIRMADO', natureza: { in: naturezas },
      data: { ...(de && { gte: de }), ...(ate && { lte: ate }) },
      movimento: {
        propriedadeId, tipo: 'SAIDA', origem: 'NUTRICAO', status: 'CONFIRMADO',
        reversaoDeId: null, MovimentoFornecimentoNutricionalLeite: null,
      },
      parcelas: { some: { ativo: true, animalId: { in: animalIds } } },
    },
    select: {
      id: true, data: true, versao: true, movimentoId: true, quantidadeLitros: true, natureza: true,
      // Mesmo filtrando uma única cria, o denominador do custo é a saída inteira.
      parcelas: { where: { ativo: true }, select: { animalId: true, quantidadeLitros: true, fornecimentoColostroId: true } },
    },
    orderBy: { id: 'asc' },
  });
}

type Permanencia = { animalId: string; desde: Date; ate: Date | null; perfil: { loteId: string } };
type Destinos = Awaited<ReturnType<typeof destinosIndividuaisTx>>;
type Valores = ReadonlyMap<string, { valorTotal: Prisma.Decimal | null }>;
type CustoAnimal = { litros: Prisma.Decimal; custo: Prisma.Decimal; pendencias: number; pendenciasR07: number };

/** Rateia os centavos sobre todas as parcelas da saída, antes do recorte por animal. */
export function custosPorAnimal(saida: {
  quantidadeLitros: Prisma.Decimal;
  parcelas: { animalId: string; quantidadeLitros: Prisma.Decimal }[];
}, total: Prisma.Decimal | null | undefined) {
  const custos = new Map<string, Prisma.Decimal>();
  if (total == null || !saida.quantidadeLitros.gt(0)) return custos;
  const saldo = saida.parcelas.reduce((s, p) => s.minus(p.quantidadeLitros), saida.quantidadeLitros);
  if (!saldo.isZero()) return custos;
  const pesos = saida.parcelas.map(p => ({ id: p.animalId, peso: p.quantidadeLitros }));
  for (const p of distribuirQuantidade(total, pesos, 2)) custos.set(p.id, p.quantidade);
  return custos;
}

export async function somarDestinosIndividuaisTx(tx: Prisma.TransactionClient, propriedadeId: number,
  destinos: Destinos, permanencias: Permanencia[], valores: Valores, animais: ReadonlyMap<string, CustoAnimal>) {
  if (!destinos.length) return false;
  const porAnimal = new Map<string, Permanencia[]>();
  for (const p of permanencias) {
    const lista = porAnimal.get(p.animalId) ?? [];
    lista.push(p);
    porAnimal.set(p.animalId, lista);
  }
  const locais = await tx.localizacaoAnimal.findMany({
    where: { propriedadeId, animalId: { in: [...porAnimal.keys()] },
      loteId: { in: [...new Set(permanencias.map(p => p.perfil.loteId))] } },
    select: { animalId: true, loteId: true, desde: true, ate: true },
  });
  const locaisPorAnimal = new Map<string, typeof locais>();
  for (const l of locais) {
    const lista = locaisPorAnimal.get(l.animalId) ?? [];
    lista.push(l);
    locaisPorAnimal.set(l.animalId, lista);
  }
  let atribuido = false;
  for (const d of destinos) {
    const vigente = (p: { desde: Date; ate: Date | null }) => p.desde <= d.data && (!p.ate || p.ate > d.data);
    const total = valores.get(d.movimentoId)?.valorTotal;
    const custos = custosPorAnimal(d, total);
    for (const p of d.parcelas) {
      const a = animais.get(p.animalId);
      if (!a || !porAnimal.get(p.animalId)?.some(v => vigente(v) &&
        locaisPorAnimal.get(p.animalId)?.some(l => l.loteId === v.perfil.loteId && vigente(l)))) continue;
      atribuido = true;
      a.litros = a.litros.plus(p.quantidadeLitros);
      const custo = custos.get(p.animalId);
      if (custo == null) a.pendencias++;
      else a.custo = a.custo.plus(custo);
      // A referência comercial de uma oferta não se transfere a outro movimento.
      a.pendenciasR07++;
    }
  }
  return atribuido;
}
