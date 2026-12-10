import { DOMParser, type Document, type Element } from "@xmldom/xmldom";
import { unzipSync } from "fflate";
import { dataPessoa, diaISO, LIMITE_BYTES_PLANILHA, LIMITE_LINHAS_IMPORTACAO, nomePessoa, PessoasError, valorPessoa } from "./entrada.js";

const ARQUIVOS = /^(?:xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[\w.-]+\.xml))$/;
const MAX_XML = 2 * 1024 * 1024;
const MAX_XML_TOTAL = 6 * 1024 * 1024;
const MAX_LINHAS = 5_000;
const MAX_ARQUIVOS = 200;
const MAX_ABAS = 20;
const MS_DIA = 86_400_000;

type Celula = { tipo: string; valor: string; totalizador: boolean };
type OrigemLinha = {
  id: string;
  aba: string;
  linha: number;
  nome: string;
  admissao: string | null;
  valor: string | null;
};
export type LinhaPlanilha = OrigemLinha & { erros: string[] };
type Campo = "nome" | "admissao" | "valor";
type Colunas = Record<Campo, string>;

export function origemLinha(linha: OrigemLinha): OrigemLinha {
  const { id, aba, linha: numero, nome, admissao, valor } = linha;
  return { id, aba, linha: numero, nome, admissao, valor };
}

const cabecalhos: Record<Campo, Set<string>> = {
  nome: new Set(["nome", "funcionario", "funcionarios", "nome funcionario", "nome do funcionario", "colaborador", "nome do colaborador", "empregado", "nome do empregado"]),
  admissao: new Set(["admissao", "data admissao", "data de admissao", "dt admissao", "data de entrada"]),
  valor: new Set(["salario base", "salario contratual", "salario nominal", "valor salario base", "salario base r", "salario"]),
};
const campos: Campo[] = ["nome", "admissao", "valor"];
const normalizarCabecalho = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function erroPlanilha(mensagem: string): never {
  throw new PessoasError("VALIDACAO", mensagem, "arquivo");
}

function xml(dados: Uint8Array): Document {
  const texto = new TextDecoder("utf-8", { fatal: true }).decode(dados);
  if (/<!DOCTYPE|<!ENTITY/i.test(texto)) erroPlanilha("A planilha contém um XML incompatível");
  return new DOMParser({
    onError: nivel => { if (nivel !== "warning") erroPlanilha("A planilha contém um XML inválido"); },
  }).parseFromString(texto, "application/xml");
}

function extrairXml(dados: Uint8Array) {
  if (dados.byteLength > LIMITE_BYTES_PLANILHA) erroPlanilha("Envie uma planilha de até 2 MB");
  let total = 0;
  let entradas = 0;
  const nomes = new Set<string>();
  const arquivos = unzipSync(dados, { filter: arquivo => {
    if (++entradas > MAX_ARQUIVOS) erroPlanilha("A planilha tem arquivos internos demais");
    if (!ARQUIVOS.test(arquivo.name)) return false;
    if (nomes.has(arquivo.name)) erroPlanilha("A planilha contém arquivos internos repetidos");
    nomes.add(arquivo.name);
    const tamanho = Math.max(arquivo.originalSize, arquivo.size);
    total += tamanho;
    if (tamanho > MAX_XML || total > MAX_XML_TOTAL) erroPlanilha("O conteúdo interno da planilha é grande demais");
    return true;
  }});
  if (!arquivos["xl/workbook.xml"] || !arquivos["xl/_rels/workbook.xml.rels"]) {
    erroPlanilha("Não foi possível abrir o XLSX. Confira o formato do arquivo.");
  }
  return arquivos;
}

function elementos(no: Document | Element, tag: string): Element[] {
  return Array.from(no.getElementsByTagNameNS("*", tag));
}

function textoDaCelula(elemento: Element) {
  return elementos(elemento, "t").filter(no => (no.parentNode as Element | null)?.localName !== "rPh")
    .map(no => no.textContent ?? "").join("");
}

function celulas(linha: Element, compartilhados: string[]) {
  const lidas = new Map<string, Celula>();
  for (const celula of elementos(linha, "c")) {
    const coluna = /^([A-Z]{1,3})[1-9][0-9]*$/.exec(celula.getAttribute("r") ?? "")?.[1];
    if (!coluna) continue;
    const tipo = celula.getAttribute("t") || "n";
    const valorXml = elementos(celula, "v")[0]?.textContent ?? "";
    const valor = tipo === "s" ? (compartilhados[parseInt(valorXml, 10)] ?? "")
      : tipo === "inlineStr" ? textoDaCelula(celula) : valorXml;
    const formula = elementos(celula, "f")[0]?.textContent ?? "";
    lidas.set(coluna, { tipo, valor: valor.trim(), totalizador: /^(?:SUM|SUBTOTAL)\s*\(/i.test(formula.trim()) });
  }
  return lidas;
}

function localizarCabecalho(celulasLinha: Map<string, Celula>): Colunas | null {
  const rotulos = [...celulasLinha.entries()].map(([coluna, celula]) => [coluna, normalizarCabecalho(celula.valor)] as const);
  const achadas = campos.map(campo => rotulos.find(([, rotulo]) => cabecalhos[campo].has(rotulo))?.[0]);
  if (!achadas[0] || !achadas[1] || !achadas[2]) return null;
  return { nome: achadas[0], admissao: achadas[1], valor: achadas[2] };
}

function dataAdmissao(celula: Celula | undefined, calendario1904: boolean) {
  if (!celula?.valor) return null;
  const texto = celula.valor;
  if (celula.tipo === "n" && /^\d+(?:\.0+)?$/.test(texto)) {
    const numero = Number(texto);
    if (numero > 2_958_000 || (!calendario1904 && (numero === 0 || numero === 60))) return null;
    const dias = !calendario1904 && numero > 60 ? numero - 1 : numero;
    const base = calendario1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
    const dia = diaISO(new Date(base + dias * MS_DIA));
    return dataPessoa.safeParse(dia).success ? dia : null;
  }
  const brasileira = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(texto);
  const dia = brasileira ? `${brasileira[3]}-${brasileira[2].padStart(2, "0")}-${brasileira[1].padStart(2, "0")}`
    : celula.tipo === "d" ? texto.slice(0, 10) : texto;
  return dataPessoa.safeParse(dia).success ? dia : null;
}

function salarioBase(celula: Celula | undefined) {
  if (!celula?.valor || ["e", "b", "d"].includes(celula.tipo)) return null;
  let valor = celula.valor.replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(valor) && celula.tipo !== "n") {
    valor = valor.replace(/\./g, "");
  }
  valor = valor.replace(",", ".");
  return valorPessoa.safeParse(valor).success ? Number(valor).toFixed(2) : null;
}

const rodape = /^(?:sub ?total|total|resumo|assinatura|responsavel|emitido em|gerado em|observacoes|pagina)(?: |$)/;

function linhaFuncionario(lidas: Map<string, Celula>, colunas: Colunas, contexto: Pick<LinhaPlanilha, "id" | "linha" | "aba">, calendario1904: boolean): LinhaPlanilha | null {
  const nome = lidas.get(colunas.nome)?.valor ?? "";
  const celulaAdmissao = lidas.get(colunas.admissao);
  const celulaSalario = lidas.get(colunas.valor);
  if (!nome && !celulaAdmissao?.valor && (!celulaSalario?.valor || celulaSalario.totalizador)) return null;
  if (rodape.test(normalizarCabecalho(nome)) && !celulaAdmissao?.valor) return null;
  const admissao = dataAdmissao(celulaAdmissao, calendario1904);
  const valor = salarioBase(celulaSalario);
  const erros: string[] = [];
  if (!nomePessoa.safeParse(nome).success) erros.push("Informe o nome do funcionário");
  if (!admissao) erros.push("Informe uma data de admissão válida");
  if (!valor) erros.push("Informe um salário-base positivo com até dois centavos");
  return { ...contexto, nome: nome.slice(0, 180), admissao, valor, erros };
}

function lerPlanilha(dados: Uint8Array) {
  const arquivos = extrairXml(dados);
  const pasta = xml(arquivos["xl/workbook.xml"]);
  const relacoes = xml(arquivos["xl/_rels/workbook.xml.rels"]);
  const destinos = new Map(elementos(relacoes, "Relationship").filter(item => item.getAttribute("TargetMode") !== "External")
    .map(item => [item.getAttribute("Id"), item.getAttribute("Target") ?? ""]));
  const calendario1904 = ["1", "true"].includes(elementos(pasta, "workbookPr")[0]?.getAttribute("date1904") ?? "");
  const compartilhados = arquivos["xl/sharedStrings.xml"]
    ? elementos(xml(arquivos["xl/sharedStrings.xml"]), "si").map(textoDaCelula) : [];
  const abas = elementos(pasta, "sheet");
  if (abas.length > MAX_ABAS) erroPlanilha(`A planilha deve ter até ${MAX_ABAS} abas`);
  const linhas: LinhaPlanilha[] = [];
  let ignoradas = 0;
  let percorridas = 0;
  let encontrouCabecalho = false;
  for (const [indice, folha] of abas.entries()) {
    const aba = (folha.getAttribute("name") || `Aba ${indice + 1}`).slice(0, 60);
    const relacionamento = folha.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")
      || folha.getAttribute("r:id");
    const destino = destinos.get(relacionamento);
    const caminho = destino?.startsWith("/") ? destino.slice(1) : `xl/${destino ?? ""}`;
    const dadosAba = arquivos[caminho];
    if (!dadosAba || !/^xl\/worksheets\//.test(caminho)) continue;
    let colunas: Colunas | null = null;
    const documento = xml(dadosAba);
    const mescladas = new Set(elementos(documento, "mergeCell").map(c => c.getAttribute("ref")));
    let anterior = new Map<string, Celula>();
    for (const [posicao, elemento] of elementos(documento, "row").entries()) {
      if (++percorridas > MAX_LINHAS) erroPlanilha(`A planilha deve ter até ${MAX_LINHAS} linhas no total`);
      const lidas = celulas(elemento, compartilhados);
      const numero = Number(elemento.getAttribute("r") || posicao + 1);
      const rotulos = new Map(lidas);
      for (const [coluna, celula] of anterior) {
        if (mescladas.has(`${coluna}${numero - 1}:${coluna}${numero}`)) rotulos.set(coluna, celula);
      }
      anterior = lidas;
      const cabecalho = localizarCabecalho(rotulos);
      if (cabecalho) {
        colunas = cabecalho;
        encontrouCabecalho = true;
        continue;
      }
      if (!colunas) continue;
      const linha = numero;
      if (!Number.isInteger(linha) || linha < 1 || linha > 1_048_576) erroPlanilha("A planilha contém numeração de linhas inválida");
      const resultado = linhaFuncionario(lidas, colunas, { aba, linha, id: `${indice + 1}:${linha}` }, calendario1904);
      if (resultado) linhas.push(resultado);
      else ignoradas++;
      if (linhas.length > LIMITE_LINHAS_IMPORTACAO) erroPlanilha(`Separe a importação em arquivos de até ${LIMITE_LINHAS_IMPORTACAO} pessoas`);
    }
  }
  if (!encontrouCabecalho) erroPlanilha("Não encontramos juntos os cabeçalhos Nome, Admissão e Salário-base");
  if (!linhas.length) erroPlanilha("Não encontramos linhas de funcionários na planilha");
  if (new Set(linhas.map(linha => linha.id)).size !== linhas.length) erroPlanilha("A planilha contém numeração de linhas repetida");
  return { linhas, ignoradas };
}

export function lerPlanilhaPessoas(dados: Uint8Array) {
  try {
    return lerPlanilha(dados);
  } catch (erro) {
    if (erro instanceof PessoasError) throw erro;
    return erroPlanilha("Não foi possível ler o XLSX. Confira o arquivo e tente novamente.");
  }
}
