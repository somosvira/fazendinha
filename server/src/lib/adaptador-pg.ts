import { PrismaPg } from "@prisma/adapter-pg";

export function criarAdaptadorPg(connectionString: string) {
  // Em Node, uma transação ocupa uma conexão. O pipeline do pg envia em ordem
  // as consultas já solicitadas juntas, sem depender da fila implícita obsoleta.
  // O Prisma continua aguardando BEGIN e definindo o encerramento da transação.
  return new PrismaPg({ connectionString, pipeline: true });
}
