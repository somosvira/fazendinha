import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { uid } from '../../lib/uid.fixture.js';

const mocks = vi.hoisted(() => ({
  operacao: { findFirst: vi.fn() }, rascunho: { findFirst: vi.fn() },
  documento: { findUnique: vi.fn(), create: vi.fn() },
  putObject: vi.fn(), deleteObject: vi.fn(), auditar: vi.fn(),
  getSignedUploadUrl: vi.fn(), headObject: vi.fn(), copyObject: vi.fn(),
}));
vi.mock('../../env.js', () => ({ env: { STORAGE_NAMESPACE: 'test', R2_BUCKET_NOTAS: 'bucket-teste', JWT_SECRET: 'segredo-ficticio-teste' } }));
vi.mock('../../db.js', () => ({ prisma: {
  operacao: mocks.operacao, rascunhoOperacao: mocks.rascunho, documentoFinanceiro: mocks.documento,
  $transaction: async (fn: (tx: { documentoFinanceiro: typeof mocks.documento }) => unknown) => fn({ documentoFinanceiro: mocks.documento }),
} }));
vi.mock('../../lib/storage.js', () => ({ getStorage: async () => ({
  putObject: mocks.putObject, deleteObject: mocks.deleteObject, getSignedUploadUrl: mocks.getSignedUploadUrl, headObject: mocks.headObject, copyObject: mocks.copyObject,
}) }));
vi.mock('./regras.js', async importar => ({ ...await importar<typeof import('./regras.js')>(), auditar: mocks.auditar }));
import { anexarDocumentoOperacao, anexarDocumentoRascunho, confirmarUpload, solicitarUploadOperacao } from './documentos.js';

const arquivo = { propriedadeId: 1, tipo: 'OUTRO' as const, nome: 'Demonstrativo.xml', mimeType: 'application/xml', buffer: Buffer.from('<demonstrativo/>'), usuarioId: 7 };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.operacao.findFirst.mockResolvedValue({ id: uid(1) });
  mocks.rascunho.findFirst.mockResolvedValue({ id: uid(2) });
  mocks.documento.findUnique.mockResolvedValue(null);
  mocks.documento.create.mockImplementation(async ({ data }) => ({ id: uid(3), ...data }));
  mocks.putObject.mockImplementation(async ({ key }) => ({ storageKey: key, storageDriver: 'r2', bucket: 'bucket-teste' }));
  mocks.getSignedUploadUrl.mockResolvedValue('https://armazenamento.invalid/upload');
});
describe('isolamento dos documentos gravados pelo servidor', () => {
  it('anexa à operação somente dentro do namespace configurado', async () => {
    const documento = await anexarDocumentoOperacao({ ...arquivo, operacaoId: uid(1) });
    expect(documento.storageKey).toMatch(new RegExp(`^test/financeiro/operacoes/${uid(1)}/[a-f0-9]{64}\\.xml$`));
    expect(mocks.putObject).toHaveBeenCalledWith(expect.objectContaining({ key: documento.storageKey, contentType: 'application/xml' }));
    expect(mocks.auditar).toHaveBeenCalledTimes(1);
  });
  it('anexa ao rascunho somente dentro do namespace configurado', async () => {
    const documento = await anexarDocumentoRascunho({ ...arquivo, rascunhoId: uid(2) });
    expect(documento.storageKey).toMatch(new RegExp(`^test/financeiro/rascunhos/${uid(2)}/[a-f0-9]{64}\\.xml$`));
  });
  it('remove somente o objeto recém-gravado se a persistência falhar', async () => {
    mocks.documento.create.mockRejectedValue(new Error('Falha simulada'));
    await expect(anexarDocumentoRascunho({ ...arquivo, rascunhoId: uid(2) })).rejects.toThrow('Falha simulada');
    expect(mocks.deleteObject).toHaveBeenCalledWith({ key: mocks.putObject.mock.calls[0][0].key });
    expect(mocks.deleteObject.mock.calls[0][0].key).toMatch(/^test\//);
  });
  it('recupera o recibo da nota já confirmada para a mesma operação e mantém o conflito em outra', async () => {
    const nota = {
      tipo: 'NOTA_FISCAL' as const, nome: arquivo.nome, numero: '12', mimeType: arquivo.mimeType,
      tamanhoBytes: arquivo.buffer.length, sha256: createHash('sha256').update(arquivo.buffer).digest('hex'),
    };
    mocks.headObject.mockResolvedValue({ contentLength: nota.tamanhoBytes, contentType: nota.mimeType, metadata: { sha256: nota.sha256 } });
    mocks.deleteObject.mockRejectedValueOnce(new Error('Falha ao limpar temporário'));
    const intencao = await solicitarUploadOperacao(uid(1), 8, 7, nota);
    if (!('uploadToken' in intencao)) throw new Error('Era esperado um token para a primeira tentativa');
    const documento = await confirmarUpload(intencao.uploadToken, 8, 7);
    mocks.documento.findUnique.mockResolvedValue(documento);

    await expect(solicitarUploadOperacao(uid(1), 8, 7, nota)).resolves.toEqual({ documento });
    await expect(confirmarUpload(intencao.uploadToken, 8, 7)).resolves.toEqual(documento);
    await expect(solicitarUploadOperacao(uid(2), 8, 7, nota)).rejects.toMatchObject({ code: 'CONFLITO' });
    await expect(confirmarUpload(intencao.uploadToken, 3, 7)).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' });
    expect(mocks.documento.create).toHaveBeenCalledTimes(1);
    expect(mocks.auditar).toHaveBeenCalledTimes(1);
    expect(mocks.copyObject).toHaveBeenCalledTimes(1);
    expect(mocks.deleteObject.mock.calls.map(([objeto]) => objeto.key)).toEqual([expect.stringMatching(/^tmp\//)]);
  });
});
