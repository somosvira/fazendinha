import { z } from "zod";
import { prisma } from "../../db.js";

const MAX_COLUNAS = 40;

export const configuracaoColunasSchema = z.object({
  colunas: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, "Coluna inválida")).min(1, "Escolha ao menos uma coluna").max(MAX_COLUNAS)
    .refine(colunas => new Set(colunas).size === colunas.length, "Coluna repetida"),
}).strict();

export const tabelaColunasValida = (tabela: string) => /^[a-z0-9-]+\.[a-z0-9-]+$/.test(tabela);

export type ConfiguracaoColunasDTO = { tabela: string; colunas: string[]; alteradoPorNome: string; alteradoEm: string };

type Registro = { tabela: string; colunas: string[]; alteradoPorNome: string; alteradoEm: Date };
const paraDTO = (r: Registro): ConfiguracaoColunasDTO => ({ tabela: r.tabela, colunas: r.colunas, alteradoPorNome: r.alteradoPorNome, alteradoEm: r.alteradoEm.toISOString() });

export async function listarConfiguracoesColunas(): Promise<ConfiguracaoColunasDTO[]> {
  const registros = await prisma.configuracaoColunasTabela.findMany({ orderBy: { tabela: "asc" } });
  return registros.map(paraDTO);
}

export async function salvarConfiguracaoColunas(tabela: string, colunas: string[], autor: { id: number | null; nome: string }): Promise<ConfiguracaoColunasDTO> {
  const dados = { colunas, alteradoPorId: autor.id, alteradoPorNome: autor.nome };
  return paraDTO(await prisma.configuracaoColunasTabela.upsert({ where: { tabela }, create: { tabela, ...dados }, update: dados }));
}

export async function restaurarConfiguracaoColunas(tabela: string): Promise<void> {
  await prisma.configuracaoColunasTabela.deleteMany({ where: { tabela } });
}
