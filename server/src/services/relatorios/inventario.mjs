// Na raiz, use pnpm --dir server exec tsx src/services/relatorios/inventario.mjs [--check].
import { readFileSync, writeFileSync } from "node:fs";

// Os provedores importam a configuração do servidor. O inventário usa só os
// metadados e nunca abre escopo, consulta registros ou precisa de um .env.
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://127.0.0.1:1/inventario",
  STORAGE_NAMESPACE: "test",
  R2_ACCOUNT_ID: "test",
  R2_ACCESS_KEY_ID: "test",
  R2_SECRET_ACCESS_KEY: "test",
  R2_BUCKET_NOTAS: "test",
});
const { criarCatalogo } = await import("./consulta.ts");
const { provedorModulos } = await import("./modulos.ts");
const { provedorPecuaria } = await import("./pecuaria.ts");

const arquivo = new URL("../../../../docs/relatorios-campos.md", import.meta.url);
const usuario = { id: 1, status: "ATIVO", dono: true, areas: [], abas: [], flags: [] };
const modos = { CONTAS: "Contas", GASTOS: "Gastos" };
const tipos = { numero: "Número", texto: "Texto", data: "Data", booleano: "Sim ou não" };
const numero = (n) => n.toLocaleString("pt-BR");
const codigo = (nome) => "`" + nome + "`";
const linha = (...celulas) =>
  "| " + celulas.map((v) => String(v).replaceAll("|", "\\|").replace(/\r?\n/g, " ")).join(" | ") + " |";

// Preserva a redação por extenso do guia nas frases abreviadas do catálogo.
// A substituição só vale enquanto o trecho original continuar presente.
function redacao(texto) {
  return texto
    .replace("; fim exclusivo", ", com fim exclusivo")
    .replace("; não comprova", ". O cadastro não comprova")
    .replace("; estornos preservados", ", com estornos preservados")
    .replace("; lactação não comprova", ". A lactação não comprova")
    .replace("; fato separado", " em registro separado")
    .replace("; inclui preço pendente", ", inclusive com preço pendente")
    .replace("; não infere localização perdida", ". Exige localização documentada")
    .replace("; efetivo de", ". O efetivo considera")
    .replace("Data da movimentação; itens", "O período considera a data de cada movimentação")
    .replace(
      "Previsão no período: DIA usa calendário UTC, HORA usa data civil de São Paulo; núcleo comum sanitário e reprodutivo.",
      "No período previsto, as etapas por dia usam o calendário UTC e as etapas por hora usam a data civil de São Paulo. A regra vale para Sanidade e Reprodução.",
    )
    .replace("; autorização considera", " e a autorização considera")
    .replace("; encerramento e situação", ". O encerramento e a situação")
    .replace("; sem resultado conserva a coleta pendente", ", inclusive coletas pendentes sem resultado");
}

// Uma fonte comum pode ter colunas extras em apenas um dos modos.
const fontes = new Map();
const resumos = [];
for (const [modo, nome] of Object.entries(modos)) {
  const catalogo = criarCatalogo([provedorPecuaria(usuario), provedorModulos(usuario, modo)]);
  let total = 0;
  for (const { fonte } of catalogo.values()) {
    const registro = fontes.get(fonte.id) ?? { ...fonte, modos: [], campos: new Map() };
    fontes.set(fonte.id, registro);
    registro.modos.push(nome);
    for (const campo of fonte.campos) {
      const anterior = registro.campos.get(campo.id);
      if (anterior?.modos.includes(nome)) throw new Error("Campo duplicado em " + fonte.id + "." + campo.id);
      if (anterior && ["nome", "tipo", "unidade"].some((chave) => anterior[chave] !== campo[chave]))
        throw new Error("Metadados divergentes entre modos em " + fonte.id + "." + campo.id);
      registro.campos.set(campo.id, { ...campo, modos: [...(anterior?.modos ?? []), nome] });
      total++;
    }
  }
  resumos.push(`No modo ${nome} há ${numero(catalogo.size)} fontes e ${numero(total)} campos.`);
}

const comparar = new Intl.Collator("pt-BR").compare;
const eixos = Map.groupBy([...fontes.values()], (f) => f.eixo);
const nomes = [...eixos.keys()].sort(comparar);
const contar = (grupo) => numero(grupo.reduce((s, f) => s + f.campos.size, 0));
const resumo = `Os ${eixos.size} eixos reúnem ${fontes.size} fontes e ${contar([...fontes.values()])} pares de fonte e campo entre os dois modos financeiros. ${resumos.join(" ")}`;
const linhas = [
  "# Campos do construtor de relatórios",
  "",
  "Inventário dos [relatórios do Terrano](relatorios.md) para uma conta pessoal com todos os acessos. Cada linha de negócio pode ceder vários campos. A mesma medida em duas fontes conta uma vez em cada uma. O nome da coluna pode ser personalizado sem trocar o seu identificador.",
  "",
  resumo +
    " As permissões individuais reduzem esses conjuntos. A referência definitiva de um perfil é a resposta autenticada a `GET /api/relatorios/catalogo`.",
  "",
  "| Eixo | Fontes | Campos | Fontes com vínculo por animal |",
  "|---|---:|---:|---:|",
];
for (const eixo of nomes) {
  const grupo = eixos.get(eixo);
  linhas.push(linha(eixo, grupo.length, contar(grupo), grupo.filter((f) => f.chaveAnimal).length));
}
for (const eixo of nomes) {
  if (eixo !== nomes[0]) linhas.push("");
  linhas.push("", "## " + eixo);
  const grupo = eixos.get(eixo).sort((a, b) => comparar(a.nome, b.nome) || comparar(a.id, b.id));
  for (const f of grupo) {
    const vinculo = f.chaveAnimal ? "Vínculo por animal" : "Tabela própria";
    const alcance = f.modos.length === 2 ? "Ambos os modos" : f.modos[0];
    linhas.push("", "### " + f.nome, "", [codigo(f.id), redacao(f.linha), vinculo, alcance].join(" · "), "");
    if (f.aviso) linhas.push(redacao(f.aviso), "");
    for (const campo of f.campos.values()) {
      if (campo.modos.length !== f.modos.length)
        linhas.push("O campo " + codigo(campo.id) + " está disponível apenas no modo " + campo.modos[0] + ".", "");
    }
    linhas.push("| Campo | Chave | Tipo | Unidade |", "|---|---|---|---|");
    for (const c of f.campos.values()) {
      const tipo = tipos[c.tipo ?? "texto"];
      if (!tipo) throw new Error("Tipo desconhecido em " + f.id + "." + c.id);
      linhas.push(linha(c.nome, codigo(c.id), tipo, c.unidade || "—"));
    }
  }
}
const markdown = linhas.join("\n") + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(arquivo, "utf8") !== markdown)
    throw new Error("Atualize docs/relatorios-campos.md com inventario.mjs");
} else writeFileSync(arquivo, markdown);
console.log(resumo);
