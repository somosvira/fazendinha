import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { manifestoGeneticaSchema } from "./genetica-manifesto.js";
import { gerarSqlGenetica } from "./genetica-sql.js";

const [arquivo, diretorio] = process.argv.slice(2);
if (!arquivo || !diretorio || !isAbsolute(arquivo) || !isAbsolute(diretorio)) {
  throw new Error("Informe os caminhos absolutos do manifesto privado e do diretório privado de saída");
}

const manifesto = manifestoGeneticaSchema.parse(JSON.parse(await readFile(arquivo, "utf8")));
const { previa, aplicacao, recibo } = gerarSqlGenetica(manifesto);
await mkdir(diretorio, { recursive: true, mode: 0o700 });
const arquivos = {
  "previa-genetica.sql": `${previa};\n`,
  "executar-genetica.sql": ["BEGIN", ...aplicacao, "COMMIT"].join(";\n\n") + ";\n",
  "transacao-genetica.json": JSON.stringify(aplicacao) + "\n",
  "recibo-genetica.sql": `${recibo};\n`,
};
await Promise.all(Object.entries(arquivos).map(([nome, conteudo]) =>
  writeFile(join(diretorio, nome), conteudo, { mode: 0o600, flag: "wx" }),
));
