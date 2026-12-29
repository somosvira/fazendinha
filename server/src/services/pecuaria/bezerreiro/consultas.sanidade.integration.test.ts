import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { prisma } from '../../../db.js';
import { exigirBancoIntegracaoPecuaria } from '../../../lib/banco-pecuaria-integration.fixture.js';
import { consultarSanidade } from './consultas.js';
import { consultaSchema } from './schemas.js';

const suite = process.env.PECUARIA_DB_INTEGRATION === '1' ? describe : describe.skip;

suite('histórico sanitário do bezerreiro no PostgreSQL', () => {
  it('confere sítio no dia da transferência, filtros e total nas páginas das três origens', async () => {
    exigirBancoIntegracaoPecuaria();
    const rollback = new Error('Reverter fixture de sanidade');
    try {
      await prisma.$transaction(async tx => {
        const entrada = new Date('2026-10-01'), troca = new Date('2026-10-20'), depois = new Date('2026-10-21');
        const brinco = randomUUID();
        const animal = await tx.animal.create({ data: {
          brinco, nome: 'Lua', sexo: 'F', origem: 'COMPRADO', dataNascimento: entrada, dataEntrada: entrada,
        } });
        const animalId = animal.id;
        async function permanencia(desde: Date, ate: Date | null) {
          const nome = randomUUID(), propriedadeId = -randomInt(1, 2_000_000_000);
          await tx.propriedade.create({ data: { id: propriedadeId, nome } });
          const lote = await tx.lote.create({ data: { propriedadeId, nome } });
          const perfil = await tx.perfilBezerreiro.create({ data: { propriedadeId, loteId: lote.id } });
          await tx.localizacaoAnimal.create({ data: { animalId, propriedadeId, loteId: lote.id, desde, ate } });
          await tx.participacaoBezerreiro.create({ data: { animalId, perfilId: perfil.id, desde, ate } });
          return { propriedadeId, nome, perfilId: perfil.id };
        }
        const origem = await permanencia(entrada, troca), destino = await permanencia(troca, null);
        const escopo = { in: [origem.propriedadeId, destino.propriedadeId] };
        const doenca = await tx.doenca.create({ data: { nome: randomUUID() } });
        // Um fato antigo no sítio de saída é deliberadamente mantido na data da troca.
        await tx.ocorrenciaSanitaria.createMany({ data: escopo.in.map(propriedadeId => ({
          animalId, propriedadeId, doencaId: doenca.id, inicio: troca,
        })) });
        const tipo = await tx.tipoExame.create({ data: { nome: 'Amostra ' + brinco, tipoResultado: 'TEXTO' } });
        await tx.exameAnimal.create({ data: {
          animalId, propriedadeId: origem.propriedadeId, data: entrada, formatoSnapshot: {}, tipoExameId: tipo.id,
        } });
        await tx.aplicacaoProduto.create({ data: {
          animalId, propriedadeId: destino.propriedadeId, data: depois,
          origemInsumo: 'HISTORICO_IMPORTADO', nomeProdutoAplicado: 'Produto sem cadastro',
        } });
        const consultar = (params: Record<string, unknown>) => consultarSanidade(escopo, consultaSchema.parse(params), tx);
        const r = await consultar({ animalId, de: '2026-10-20', ate: '2026-10-20' });
        expect(r.total).toBe(1);
        expect(r.itens[0]).toMatchObject({
          propriedadeId: destino.propriedadeId, sitio: destino.nome, data: '2026-10-20', tipo: 'OCORRENCIA', brinco,
        });
        const primeira = await consultar({ porPagina: 2, busca: '  lUa  ' });
        expect(primeira.total).toBe(3);
        expect(primeira.itens.map(f => f.tipo)).toEqual(['APLICACAO', 'OCORRENCIA']);
        expect(primeira.itens[0].descricao).toBe('Aplicação sanitária');
        const segunda = await consultar({ pagina: 2, porPagina: 2, busca: brinco });
        expect(segunda.itens).toMatchObject([{ tipo: 'EXAME', descricao: tipo.nome, data: '2026-10-01' }]);
        expect(await consultar({ pagina: 3, porPagina: 2 })).toMatchObject({ total: 3, itens: [] });
        expect((await consultar({ perfilId: origem.perfilId, busca: 'amostra' })).total).toBe(1);
        expect((await consultar({ busca: '%' })).total).toBe(0);
        expect((await consultarSanidade(origem.propriedadeId, consultaSchema.parse({}), tx)).total).toBe(1);
        throw rollback;
      }, { timeout: 30_000 });
    } catch (e) {
      if (e !== rollback) throw e;
    }
  }, 35_000);
});
