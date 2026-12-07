import { readFile } from "node:fs/promises";
import { z } from "zod";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { diagnosticarEmbalagensTx, entradaRegularizacaoEmbalagem, regularizarEmbalagemTx } from "../services/estoque/regularizacao-embalagem.js";
import { transacaoEstoque } from "../services/estoque/transacao.js";

async function executar() {
  const [modo, arquivo, ...extras] = process.argv.slice(2);
  if (extras.length || (modo !== "--diagnosticar" && modo !== "--prever" && modo !== "--aplicar")
    || (modo === "--diagnosticar" ? arquivo != null : !arquivo)) {
    throw new Error("Use --diagnosticar, --prever <manifesto.json> ou --aplicar <manifesto-revisado.json>.");
  }
  const conexao = new URL(env.DATABASE_URL);
  const [alvo] = await prisma.$queryRaw<{ banco: string; oid: string }[]>`
    SELECT current_database() AS banco, (SELECT oid::text FROM pg_catalog.pg_database WHERE datname = current_database()) AS oid`;
  if (!alvo) throw new Error("Não foi possível identificar o banco de destino.");
  // O endpoint distingue branches do Neon, e a identidade do banco protege a prévia
  // contra uso em outro destino. Usuário, senha e parâmetros da URL ficam fora da saída.
  const destino = `${conexao.hostname}:${conexao.port || "5432"}/${alvo.banco}#${alvo.oid}`;
  if (modo === "--diagnosticar") {
    const produtos = await prisma.$transaction(diagnosticarEmbalagensTx, { timeout: 30_000 });
    console.log(JSON.stringify({ destino, produtos }, null, 2));
    return;
  }
  const manifesto = z.array(entradaRegularizacaoEmbalagem).min(1).parse(JSON.parse(await readFile(arquivo!, "utf8")));
  if (new Set(manifesto.map(e => e.produtoId)).size !== manifesto.length) throw new Error("Informe cada produto uma só vez.");
  if (modo === "--aplicar" && manifesto.some(e => !e.revisaoEsperada)) throw new Error("Informe a revisão obtida na prévia de cada produto.");
  const resultados = [];
  const manifestoAplicavel = [];
  for (const entrada of manifesto) {
    try {
      const resultado = await transacaoEstoque(tx => regularizarEmbalagemTx(tx, entrada, modo === "--aplicar", destino));
      resultados.push(resultado);
      if (modo === "--prever") manifestoAplicavel.push({ ...entrada, revisaoEsperada: resultado.revisao });
    } catch (erro) {
      process.exitCode = 1;
      resultados.push({ produtoId: entrada.produtoId, pendencia: mensagemSegura(erro) });
    }
  }
  console.log(JSON.stringify({ destino, resultados, ...(modo === "--prever" && { manifestoAplicavel }) }, null, 2));
}

function mensagemSegura(erro: unknown) {
  if (!(erro instanceof Error)) return "Falha sem detalhes.";
  return erro.message.replace(/postgres(?:ql)?:\/\/[^\s'"\u0060]+/gi, "[conexão omitida]");
}

executar()
  .catch(erro => {
    console.error(mensagemSegura(erro));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
