// A partir de server/ execute pnpm exec tsx --tsconfig ../client/tsconfig.json src/services/relatorios/pecuaria-gerar.mjs
// O Worker consome um catálogo estático sem dependências de apresentação do cliente.
import { readFileSync, writeFileSync } from "node:fs";
import { fontesRelatorio } from "../../../../client/src/pecuaria/relatorios/catalogo.ts";
const arquivo = new URL("./pecuaria-catalogo.json", import.meta.url);
const fontes = Object.entries(fontesRelatorio).map(
  ([id, { nome, linha, padrao, campos, area, referencia, criterio }]) => {
    const dados = { id, nome, linha, padrao, area, referencia, criterio };
    return (
      JSON.stringify(dados).slice(0, -1) +
      ',\n "campos":[\n' +
      campos.map((c) => "  " + JSON.stringify(c)).join(",\n") +
      "\n ]}"
    );
  },
);
const json = "[\n" + fontes.join(",\n") + "\n]\n";
if (process.argv.includes("--check")) {
  if (readFileSync(arquivo, "utf8") !== json)
    throw new Error("Atualize o catálogo de Pecuária com pecuaria-gerar.mjs");
} else writeFileSync(arquivo, json);
