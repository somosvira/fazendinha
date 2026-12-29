import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FonteCusto } from '../custos/custos.calc.js';

const f = vi.hoisted(() => ({ tx: {} as Record<string, unknown>, sitios: vi.fn(), fontes: vi.fn(), colostros: vi.fn(), valores: vi.fn() }));
vi.mock('../../../db.js', () => ({ prisma: { propriedade: { findMany: f.sitios }, $transaction: (executar: (tx: unknown) => unknown) => executar(f.tx) } }));
vi.mock('../../../env.js', async (original) => ({
  env: { ...(await original<typeof import('../../../env.js')>()).env, NUTRICAO_MENSAL_ENABLED: true },
}));
vi.mock('../leite/nutricao.js', () => ({ consultarFornecimentosNutricionaisTx: async () => new Map() }));
vi.mock('../custos/custos.js', () => ({ carregarFontesCustoTx: f.fontes }));
vi.mock('./colostro.js', () => ({ custosFornecimentosColostroTx: f.colostros, brixOrigem: vi.fn() }));
vi.mock('../../estoque/leite.js', () => ({ valoresMovimentosLeiteTx: f.valores }));

import { consultarCustosBezerreiro, consultarCustosBezerreiroConsolidado, consultarSanidade } from './consultas.js';
import { consultaSchema } from './schemas.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const data = new Date('2026-10-20T00:00:00Z');
const filtro = consultaSchema.parse({ de: '2026-10-01', ate: '2026-10-28' });
const participacao = (animalId = id(1)) => ({ animalId, perfil: { loteId: id(70) }, desde: data, ate: null, animal: { brinco: animalId, nome: null } });
function fonte(opcoes: Partial<FonteCusto> = {}): FonteCusto {
  return { id: id(2), tipo: 'NUTRICAO', animalId: id(1), propriedadeId: 7, data: '2026-10-20', descricao: 'Ingrediente real',
    estadoFato: 'CONFIRMADO', participacaoId: null, origemMaterial: 'NUTRICAO', movimentoEstoqueId: id(3),
    operacaoServicoId: null, valorMaterial: '10.00', valorServico: null, classificacao: null, componenteId: id(4), ...opcoes };
}
const sanidade: FonteCusto['classificacao'] = { finalidade: 'SANIDADE', materialNaoAplicavel: false,
  servicoNaoAplicavel: true, coberturaServico: 'PROCEDIMENTO', valorMaterialDocumentado: null };
function banco() {
  return { destinoInternoLeite: { findMany: vi.fn() }, localizacaoAnimal: { findMany: vi.fn() }, participacaoBezerreiro: { findMany: vi.fn() }, ofertaBezerreiro: { findMany: vi.fn() }, participacaoConsumoAnimal: { findMany: vi.fn() } };
}
let tx: ReturnType<typeof banco>;
beforeEach(() => {
  vi.clearAllMocks(); tx = banco(); f.tx = tx;
  tx.participacaoBezerreiro.findMany.mockResolvedValue([participacao()]);
  tx.destinoInternoLeite.findMany.mockResolvedValue([]);
  tx.localizacaoAnimal.findMany.mockResolvedValue([{ animalId: id(1), loteId: id(70), desde: data, ate: null }]);
  tx.ofertaBezerreiro.findMany.mockResolvedValue([]);
  tx.participacaoConsumoAnimal.findMany.mockResolvedValue([]);
  f.fontes.mockResolvedValue([]); f.colostros.mockResolvedValue([]); f.valores.mockResolvedValue(new Map());
});

describe('custos do bezerreiro: identidade e categorias exclusivas', () => {
  it('soma apenas a parcela da cria na diária efetivada durante sua permanência', async () => {
    const servico = await vi.importActual<typeof import('../custos/custos.js')>('../custos/custos.js');
    f.fontes.mockImplementationOnce(servico.carregarFontesCustoTx);
    const vazio = () => ({ findMany: vi.fn().mockResolvedValue([]) });
    const diaria = (dia: number, custoLiquido: string) => ({
      data: new Date(Date.UTC(2026, 9, dia)), situacao: 'EFETIVADO',
      participantes: [1, 9].map(n => ({ id: id(dia * 10 + n), animalId: id(n), classificacaoCusto: null })),
      itens: [{ id: id(dia), produtoId: id(4), nome: 'Ração', unidade: 'kg', confirmada: '8', custoLiquido, movimentos: [] }],
    });
    const consumoDiario = { findMany: vi.fn().mockResolvedValue([diaria(19, '100.00'), diaria(20, '40.01')]) };
    const fechamentoConsumo = vazio();
    f.tx = { ...tx, tentativaReprodutiva: vazio(), aplicacaoProduto: vazio(), exameAnimal: vazio(),
      participacaoProtocolo: vazio(), manejoAnimal: vazio(), fechamentoConsumo, consumoDiario };

    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.totalConhecido).toBe('20.01');
    expect(r.alimentacao).toMatchObject({ custoConhecido: '20.01', pendencias: 0 });
    expect(r.porAnimal).toMatchObject([{ animalId: id(1), custoAlimentarAtribuido: '20.01' }]);
    expect(fechamentoConsumo.findMany.mock.calls[0][0].where).toMatchObject({
      propriedadeId: 7, status: 'CONFIRMADO', inicio: { lt: new Date('2026-10-29') }, fim: { gte: new Date('2026-10-01') },
    });
    expect(consumoDiario.findMany.mock.calls[0][0].where).toMatchObject({
      mes: { propriedadeId: 7 }, situacao: 'EFETIVADO', participantes: { some: { animalId: { in: [id(1)] } } },
      data: { gte: new Date('2026-10-01'), lt: new Date('2026-10-29') },
    });
  });

  it('conta R$10 de Nutrição classificada SANIDADE uma única vez na sanidade', async () => {
    f.fontes.mockResolvedValue([fonte({ classificacao: sanidade })]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.alimentacao.custoConhecido).toBe('0.00');
    expect(r.sanidade.custoConhecido).toBe('10.00');
    expect(r.totalConhecido).toBe('10.00');
    expect(r.porAnimal[0]).toMatchObject({ custoAlimentarAtribuido: '0.00', custoSanitario: '10.00' });
  });

  it('conserva ingredientes distintos da mesma participação e deduplica somente o mesmo componente', async () => {
    const primeiro = fonte({ valorMaterial: '7.11' });
    const segundo = fonte({ componenteId: id(5), movimentoEstoqueId: id(6), valorMaterial: '2.22' });
    f.fontes.mockResolvedValue([primeiro, segundo, primeiro]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.alimentacao.custoConhecido).toBe('9.33');
    expect(r.totalConhecido).toBe('9.33');
    expect(r.alimentacao.pendencias).toBe(0);
  });

  it('preserva material e serviço da mesma fonte sanitária como componentes distintos', async () => {
    const aplicacao = fonte({ tipo: 'APLICACAO', classificacao: { ...sanidade!, servicoNaoAplicavel: false },
      operacaoServicoId: id(8), valorMaterial: '10.01', valorServico: '3.02' });
    f.fontes.mockResolvedValue([aplicacao, aplicacao]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.sanidade.custoConhecido).toBe('13.03');
    expect(r.totalConhecido).toBe('13.03');
  });

  it('mantém custos desconhecidos pendentes uma única vez na categoria correspondente', async () => {
    f.fontes.mockResolvedValue([fonte({ valorMaterial: null, classificacao: sanidade }),
      fonte({ componenteId: id(5), valorMaterial: '0.01' }), fonte({ componenteId: id(6), valorMaterial: null })]);
    f.colostros.mockResolvedValue([{ animalId: id(1), data: '2026-10-20', quantidadeLitros: D(2), valorTotal: null, pendente: true }]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.alimentacao).toMatchObject({ custoConhecido: '0.01', pendencias: 2, custoCompleto: null });
    expect(r.sanidade).toEqual({ custoConhecido: '0.00', pendencias: 1 });
    expect(r.totalConhecido).toBe('0.01');
    expect(r.porAnimal[0].pendencias).toBe(3);
    expect(r.custoCompleto).toBeNull();
  });

  it('conserva centavos do leite atribuído e deixa R07 fora do custo real', async () => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([participacao(), participacao(id(9))]);
    tx.ofertaBezerreiro.findMany.mockResolvedValue([{ grupos: [{ itemConsumo: { FornecimentoNutricionalLeite: {
      data, status: 'CONFIRMADO', quantidadeLitros: D(2), movimentos: [{ movimentoId: id(10), quantidadeLitros: D(2) }], parcelas: [{ animalId: id(1), quantidadeLitros: D(1) }, { animalId: id(9), quantidadeLitros: D(1) }],
      referencias: [{ valorTotal: D('900.01') }],
    } } }] }]);
    f.valores.mockResolvedValue(new Map([[id(10), { valorTotal: D('0.03') }]]));
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.alimentacao).toMatchObject({ quantidadeLitros: '2.000', custoConhecido: '0.03', referenciaR07: '900.01' });
    expect(r.porAnimal.map(a => a.custoAlimentarAtribuido).sort()).toEqual(['0.01', '0.02']);
    expect(r.porAnimal.reduce((s, a) => s.plus(a.custoAlimentarAtribuido!), D(0)).toFixed(2)).toBe(r.totalConhecido);
    expect(tx.ofertaBezerreiro.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'CONFIRMADO' }) }));
  });

  it('não expõe valores no agregado ou por animal sem verValores', async () => {
    f.fontes.mockResolvedValue([fonte({ valorMaterial: '9876.54' }), fonte({ componenteId: id(5), valorMaterial: '4321.09', classificacao: sanidade })]);
    const r = await consultarCustosBezerreiro(7, filtro, false);
    expect(r).toMatchObject({ totalConhecido: null, custoCompleto: null, cobertura: 'OCULTO',
      alimentacao: { custoConhecido: null, custoCompleto: null, referenciaR07: null }, sanidade: { custoConhecido: null } });
    expect(r.porAnimal[0]).toMatchObject({ custoAlimentarAtribuido: null, custoSanitario: null, referenciaR07: null });
    expect(JSON.stringify(r)).not.toContain('9876.54');
    expect(JSON.stringify(r)).not.toContain('4321.09');
  });

  it('respeita período do fato e permanência sem incluir fonte após saída ou de outro animal', async () => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: new Date('2026-10-22T00:00:00Z') }]);
    f.fontes.mockResolvedValue([fonte(), fonte({ componenteId: id(5), data: '2026-10-22', valorMaterial: '100.00' }),
      fonte({ componenteId: id(6), animalId: id(9), valorMaterial: '1000.00' }), fonte({ componenteId: id(7), data: '2026-10-19', valorMaterial: '50.00' })]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.totalConhecido).toBe('10.00');
  });

  it('inclui custo já atribuído aos dias comprovados de permanência mesmo com fechamento posterior à saída', async () => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: new Date('2026-10-22T00:00:00Z') }]);
    f.fontes.mockResolvedValue([fonte({ data: '2026-10-28', periodoConsumo: { inicio: '2026-10-20', fim: '2026-10-28' } })]);
    tx.participacaoConsumoAnimal.findMany.mockResolvedValue([{ id: id(2), animalId: id(1), dias: 2,
      SegmentoConsumoAnimal: [{ desde: data, ate: new Date('2026-10-22T00:00:00Z') }] }]);
    const r = await consultarCustosBezerreiro(7, consultaSchema.parse({ de: '2026-10-20', ate: '2026-10-21' }), true);
    expect(r.alimentacao).toMatchObject({ custoConhecido: '10.00', pendencias: 0 });
    expect(r.totalConhecido).toBe('10.00');
    expect(tx.participacaoConsumoAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
      id: { in: [id(2)] }, fechamento: { propriedadeId: 7, status: 'CONFIRMADO' },
    } }));
  });

  it.each([false, true])('registra pendência explícita sem rateio quando só parte dos dias pertence ao recorte (SANIDADE=%s)', async sanitária => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: new Date('2026-10-22T00:00:00Z') }]);
    f.fontes.mockResolvedValue([fonte({ data: '2026-10-28', periodoConsumo: { inicio: '2026-10-20', fim: '2026-10-28' },
      valorMaterial: '90.00', classificacao: sanitária ? sanidade : null })]);
    tx.participacaoConsumoAnimal.findMany.mockResolvedValue([{ id: id(2), animalId: id(1), dias: 4,
      SegmentoConsumoAnimal: [{ desde: data, ate: new Date('2026-10-24T00:00:00Z') }] }]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.totalConhecido).toBe('0.00');
    expect(r.alimentacao.pendencias).toBe(sanitária ? 0 : 1);
    expect(r.sanidade.pendencias).toBe(sanitária ? 1 : 0);
    expect(r.cobertura).toBe('PARCIAL'); expect(r.custoCompleto).toBeNull();
    expect(r.lacunas.join(' ')).toContain('sem dias comprovados');
    expect(JSON.stringify(r)).not.toContain('90.00');
  });

  it('não omite silenciosamente fechamento legado sem prova dos dias de permanência', async () => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: new Date('2026-10-22T00:00:00Z') }]);
    f.fontes.mockResolvedValue([fonte({ data: '2026-10-28', periodoConsumo: { inicio: '2026-10-01', fim: '2026-10-28' } })]);
    const r = await consultarCustosBezerreiro(7, filtro, false);
    expect(r.alimentacao.pendencias).toBe(1); expect(r.porAnimal[0].pendencias).toBe(1);
    expect(r.totalConhecido).toBeNull(); expect(r.cobertura).toBe('OCULTO');
    expect(r.lacunas.join(' ')).toContain('valor do recorte permanece pendente');
  });

  it('exclui custo comprovadamente fora da permanência mesmo quando o período do fechamento se sobrepõe', async () => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: new Date('2026-10-22T00:00:00Z') }]);
    f.fontes.mockResolvedValue([fonte({ data: '2026-10-28', periodoConsumo: { inicio: '2026-10-20', fim: '2026-10-28' } })]);
    tx.participacaoConsumoAnimal.findMany.mockResolvedValue([{ id: id(2), animalId: id(1), dias: 2,
      SegmentoConsumoAnimal: [{ desde: new Date('2026-10-24T00:00:00Z'), ate: new Date('2026-10-26T00:00:00Z') }] }]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.totalConhecido).toBe('0.00'); expect(r.alimentacao.pendencias).toBe(0);
  });

  it('conserva ingredientes e centavos já atribuídos em permanências descontínuas comprovadas', async () => {
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: new Date('2026-10-22T00:00:00Z') },
      { ...participacao(), desde: new Date('2026-10-25T00:00:00Z'), ate: new Date('2026-10-27T00:00:00Z') }]);
    const primeiro = fonte({ data: '2026-10-28', periodoConsumo: { inicio: '2026-10-20', fim: '2026-10-28' }, valorMaterial: '7.11' });
    f.fontes.mockResolvedValue([primeiro, { ...primeiro, componenteId: id(5), valorMaterial: '2.22' }, primeiro]);
    tx.participacaoConsumoAnimal.findMany.mockResolvedValue([{ id: id(2), animalId: id(1), dias: 4, SegmentoConsumoAnimal: [
      { desde: data, ate: new Date('2026-10-22T00:00:00Z') }, { desde: new Date('2026-10-25T00:00:00Z'), ate: new Date('2026-10-27T00:00:00Z') },
    ] }]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.totalConhecido).toBe('9.33'); expect(r.alimentacao.pendencias).toBe(0);
    expect(tx.participacaoConsumoAnimal.findMany.mock.calls[0][0].where.id.in).toEqual([id(2)]);
  });

  it.each([false, true])('permanência 1–9, saída 10 e fechamento 1–20: preserva custo ou pendência conforme prova (segmentos=%s)', async comSegmentos => {
    const entrada = new Date('2026-10-01T00:00:00Z'), saida = new Date('2026-10-10T00:00:00Z');
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), desde: entrada, ate: saida }]);
    f.fontes.mockResolvedValue([fonte({ data: '2026-10-20', periodoConsumo: { inicio: '2026-10-01', fim: '2026-10-20' }, valorMaterial: '45.67' })]);
    tx.participacaoConsumoAnimal.findMany.mockResolvedValue([{ id: id(2), animalId: id(1), dias: 9,
      SegmentoConsumoAnimal: comSegmentos ? [{ desde: entrada, ate: saida }] : [] }]);
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.totalConhecido).toBe(comSegmentos ? '45.67' : '0.00');
    expect(r.alimentacao.pendencias).toBe(comSegmentos ? 0 : 1);
    if (!comSegmentos) expect(r.lacunas.join(' ')).toContain('valor do recorte permanece pendente');
  });
});

describe('custos do leite fornecido individualmente', () => {
  const destino = { id: id(75), versao: 1, movimentoId: id(76), data, quantidadeLitros: D(6), parcelas: [
    { animalId: id(1), quantidadeLitros: D(2) }, { animalId: id(2), quantidadeLitros: D(4) },
  ] };
  it('usa todos os litros da saída no rateio, inclusive quando só uma cria pertence ao recorte', async () => {
    tx.destinoInternoLeite.findMany.mockResolvedValue([destino]);
    f.valores.mockResolvedValue(new Map([[id(76), { valorTotal: D('10.01') }]]));
    const r = await consultarCustosBezerreiro(7, { ...filtro, animalId: id(1) }, true);
    expect(r.alimentacao).toMatchObject({ quantidadeLitros: '2.000', custoConhecido: '3.34', pendencias: 0, referenciaR07: null });
    expect(r.porAnimal).toMatchObject([{ animalId: id(1), litrosAtribuidos: '2.000', custoAlimentarAtribuido: '3.34', referenciaR07: null }]);
    expect(f.valores).toHaveBeenCalledWith(tx, [id(76)]);
    expect(tx.destinoInternoLeite.findMany.mock.calls[0][0]).toMatchObject({
      where: { propriedadeId: 7, status: 'CONFIRMADO', data: { gte: new Date('2026-10-01'), lte: new Date('2026-10-28') },
        parcelas: { some: { animalId: { in: [id(1)] }, ativo: true } } },
      select: { parcelas: { where: { ativo: true } } },
    });
  });
  it('preserva o volume, a pendência e o sigilo quando o movimento não foi valorizado', async () => {
    tx.destinoInternoLeite.findMany.mockResolvedValue([destino]);
    const r = await consultarCustosBezerreiro(7, filtro, false);
    expect(r.alimentacao).toMatchObject({ quantidadeLitros: '2.000', custoConhecido: null, custoCompleto: null, pendencias: 1, referenciaR07: null });
    expect(r.porAnimal[0]).toMatchObject({ pendencias: 1, custoAlimentarAtribuido: null, referenciaR07: null });
    expect(r.cobertura).toBe('OCULTO');
  });
  it('exclui o dia da saída, datas anteriores à entrada e lotação em outro lote', async () => {
    const saida = new Date('2026-10-22');
    tx.participacaoBezerreiro.findMany.mockResolvedValue([{ ...participacao(), ate: saida }]);
    tx.localizacaoAnimal.findMany.mockResolvedValue([
      { animalId: id(1), loteId: id(70), desde: new Date('2026-10-01'), ate: new Date('2026-10-21') },
      { animalId: id(1), loteId: id(71), desde: new Date('2026-10-21'), ate: saida },
      { animalId: id(1), loteId: id(70), desde: saida, ate: null },
    ]);
    tx.destinoInternoLeite.findMany.mockResolvedValue([19, 20, 21, 22].map(n => ({
      ...destino, id: id(100 + n), movimentoId: id(200 + n), data: new Date(Date.UTC(2026, 9, n)),
    })));
    const r = await consultarCustosBezerreiro(7, filtro, true);
    expect(r.alimentacao).toMatchObject({ quantidadeLitros: '2.000', pendencias: 1, referenciaR07: null });
    expect(r.porAnimal[0].litrosAtribuidos).toBe('2.000');
  });
});

it('conta colostro de destino e de fornecimento avulso, com a parcela conhecida e a pendente separadas', async () => {
  tx.destinoInternoLeite.findMany.mockResolvedValue([{
    id: id(75), movimentoId: id(76), data, natureza: 'COLOSTRO', quantidadeLitros: D(3),
    parcelas: [{ animalId: id(1), quantidadeLitros: D(3), fornecimentoColostroId: id(77) }],
  }]);
  f.colostros.mockResolvedValue([{ animalId: id(1), data: '2026-10-20', quantidadeLitros: D(2),
    fornecimentoId: id(78), valorTotal: D(5), pendente: true }]);
  const custo = await consultarCustosBezerreiro(7, filtro, true);
  expect(tx.destinoInternoLeite.findMany.mock.calls[0][0].where.natureza.in).toContain('COLOSTRO');
  expect(custo.alimentacao).toMatchObject({ quantidadeLitros: '5.000', custoConhecido: '5.00', pendencias: 2, referenciaR07: null });
  expect(custo.porAnimal[0]).toMatchObject({ litrosAtribuidos: '5.000', pendenciasAlimentacao: 2, pendenciasSanidade: 0 });
});

it('pula as fontes e as ofertas quando a consulta não encontra permanências', async () => {
  tx.participacaoBezerreiro.findMany.mockResolvedValue([]);
  const custo = await consultarCustosBezerreiro(7, filtro, true);
  expect(custo.porAnimal).toEqual([]);
  expect(tx.ofertaBezerreiro.findMany).not.toHaveBeenCalled();
  expect(f.colostros).not.toHaveBeenCalled();
  expect(f.fontes).not.toHaveBeenCalled();
});

it('limita a duas apurações simultâneas e mantém o sítio, a ordem e o sigilo de cada animal', async () => {
  const sitios = [7, 8, 9, 10, 11].map(id => ({ id, nome: 'Sítio ' + id }));
  f.sitios.mockResolvedValue(sitios);
  let simultaneas = 0, pico = 0;
  tx.participacaoBezerreiro.findMany.mockImplementation(async ({ where }) => {
    pico = Math.max(pico, ++simultaneas);
    await Promise.resolve();
    simultaneas--;
    return [participacao(id(where.perfil.propriedadeId))];
  });
  const r = await consultarCustosBezerreiroConsolidado(filtro, false);
  expect(f.sitios).toHaveBeenCalledWith({ where: { ativo: true }, select: { id: true, nome: true } });
  expect(pico).toBe(2);
  expect(r.totalConhecido).toBeNull();
  expect(r.porAnimal).toMatchObject(sitios.map(s => ({
    sitio: s.nome, propriedadeId: s.id, animalId: id(s.id), custoAlimentarAtribuido: null, custoSanitario: null,
  })));
});

it('não consulta fatos sanitários quando o consolidado não tem sítios ativos', async () => {
  const r = await consultarSanidade({ in: [] }, filtro);
  expect(r).toEqual({ itens: [], total: 0, pagina: 1, porPagina: 20 });
});

it('distingue um componente documentado a zero de uma categoria sem registro', async () => {
  f.fontes.mockResolvedValue([fonte({ valorMaterial: '0.00' })]);
  const custo = await consultarCustosBezerreiro(7, filtro, true);
  expect(custo.porAnimal[0]).toMatchObject({
    custoAlimentarAtribuido: '0.00', temAlimentacao: true, temSanidade: false, pendencias: 0,
  });
});
