import {
  campo,
  casasMoeda,
  contextoPeriodo,
  criterios,
  porFonte,
  porLinha,
  tituloComUnidade,
  valor,
  type Campo,
  type Catalogo,
  type Coluna,
  type Resultado,
  type Secao,
  type Tabela,
  type Valor,
} from "./dados";
import { graficosDaTabela } from "./graficos";
import { adicionarGraficos, nomeGraficos, type GraficoExcel } from "./excel-graficos";
import {
  abrirFolha,
  coluna,
  estilo,
  estilos,
  Faixas,
  linha,
  ns,
  numero,
  Pacote,
  relacoes,
  texto,
  xml,
} from "./excel-xml";

const civil = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const diaMs = 86_400_000;

function dataExcel(ref: string, v: string) {
  const hora = /^\d{4}-\d\d-\d\dT/.test(v);
  const str = v.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1");
  if (!hora && !/^\d{4}-\d\d-\d\d$/.test(str)) return texto(ref, v);
  let instante = Date.parse(str);
  if (!Number.isFinite(instante)) return texto(ref, v);
  // Date.parse aceita, por exemplo, 31/04 e desloca o dia para maio.
  // Preserve o texto da origem se a data não existir no calendário civil.
  const dia = str.slice(0, 10);
  if (Number(dia.slice(8)) > 28 && new Date(dia).toISOString().slice(0, 10) !== dia) return texto(ref, v);
  if (hora) {
    // O serial do Excel não tem fuso. Grave a mesma hora civil da tela.
    const p = Object.fromEntries(civil.formatToParts(instante).map((x) => [x.type, Number(x.value)]));
    instante = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  if (instante < Date.UTC(1900, 0, 1) || instante >= Date.UTC(10000, 0, 1)) return texto(ref, v);
  // Calendário Excel 1900, que reserva o serial 60 ao dia fictício 29/02/1900.
  const serial = instante / diaMs + (instante < Date.UTC(1900, 2, 1) ? 25568 : 25569);
  return numero(ref, serial, hora ? estilo.dataHora : estilo.data);
}

function estiloNumero(campo: Campo, col: Coluna) {
  const casas = casasMoeda(campo, col);
  return casas === 4 ? estilo.custoUnitario : casas === 2 ? estilo.moeda : estilo.normal;
}

function celula(ref: string, v: Valor, k: Campo, col: Coluna) {
  if (v == null || v === "" || /^anotacao[1-6]$/.test(k.id)) return "";
  if (typeof v === "boolean") return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`;
  if (typeof v === "number") return numero(ref, v, estiloNumero(k, col));
  if (k.tipo === "data") return dataExcel(ref, v);
  if (k.tipo === "numero" && /^-?\d+(?:\.\d+)?$/.test(v))
    return numero(ref, Number(v), estiloNumero(k, col));
  return texto(ref, valor(v, k, col));
}

function nomeFolha(n: number, fonte: string) {
  const limpo = fonte
    .replace(/[\\/*?:\[\]'\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // O prefixo permanece único mesmo para seções da mesma fonte ou títulos longos.
  return `${String(n).padStart(2, "0")} · ${limpo || "Dados"}`
    .slice(0, 31)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
}

function* dados(c: Catalogo, r: Resultado, s: Secao, t: Tabela, escopo: string, emissao: string) {
  const nomes = s.colunas.map((col) => tituloComUnidade(c, col));
  const campos = s.colunas.map((col) => campo(c, col));
  const faixa = new Faixas(nomes.length);
  const letras = nomes.map((_, i) => coluna(i));
  const larguras = nomes.map((nome, i) => {
    let largura = Math.max(nome.length + 6, campos[i].tipo === "data" ? 23 : 18, Math.ceil(90 / nomes.length));
    for (let j = 0; j < Math.min(t.linhas.length, 200); j++) {
      const v = t.linhas[j][i];
      if (typeof v === "string") largura = Math.max(largura, v.length + 2);
    }
    return Math.min(largura, nomes.length === 1 ? 76 : nomes.length === 2 ? 45 : 38);
  });
  const fonte = porFonte(c, s.fonte);
  const periodo = contextoPeriodo(c, { ...r.definicao, secoes: [s] });
  const notas = criterios(c, r.definicao, s, t);
  const alturaTitulo = Math.max(...nomes.map((nome, i) => Math.ceil(nome.length / (larguras[i] - 5)) * 16));
  yield abrirFolha(larguras, 4);
  yield faixa.faixa(1, r.definicao.nome, estilo.titulo, r.definicao.nome.length > 65 ? 50 : 30);
  yield faixa.faixa(2, `${escopo} · ${periodo} · Emitido em ${emissao}`, estilo.contexto, 36);
  yield faixa.faixa(
    3,
    `${fonte.nome} · ${porLinha(fonte)} · ${t.total.toLocaleString("pt-BR")} ${t.total === 1 ? "registro" : "registros"}${notas.length ? " · Notas no fim da aba" : ""}`,
    estilo.nota,
    36,
  );
  yield linha(
    4,
    nomes.map((v, i) => texto(letras[i] + "4", v, estilo.cabecalho)).join(""),
    Math.max(30, alturaTitulo),
  );
  let n = 5;
  for (const valores of t.linhas) {
    let conteudo = "";
    for (let j = 0; j < nomes.length; j++) {
      conteudo += celula(letras[j] + n, valores[j], campos[j], s.colunas[j]);
    }
    yield linha(n++, conteudo);
  }

  // Totais da emissão já deduplicados pelo motor. Uma SOMA de todas as linhas
  // brutas repetiria valores quando o mesmo animal aparece em vários eventos.
  n++;
  if (t.somas?.length) {
    yield faixa.faixa(n++, "Totais da emissão · cada animal contado uma vez", estilo.resumo, 30);
    for (const soma of t.somas) {
      const i = soma.indice;
      yield faixa.faixa(n++, nomes[i], estilo.nota, 30);
      yield linha(n, celula(letras[i] + n, soma.valor, campos[i], s.colunas[i]));
      n++;
    }
  }
  if (notas.length) {
    yield faixa.faixa(n++, "Filtros e notas da emissão", estilo.resumo, 26);
    for (const nota of notas)
      yield faixa.faixa(n++, nota, estilo.nota, Math.min(400, Math.max(25, Math.ceil(nota.length / 69) * 16)));
  }
  yield faixa.fechar(`A4:${letras[letras.length - 1]}${4 + t.linhas.length}`);
}

function tipos(folhas: number, graficos: number) {
  function tipo(caminho: string, tipo: string) {
    return `<Override PartName="/xl/${caminho}.xml" ContentType="application/vnd.openxmlformats-officedocument.${tipo}+xml"/>`;
  }
  return `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    ${tipo("workbook", "spreadsheetml.sheet.main")}
    ${tipo("styles", "spreadsheetml.styles")}
    ${Array.from({ length: folhas }, (_, i) => tipo("worksheets/sheet" + (i + 1), "spreadsheetml.worksheet")).join("")}
    ${graficos ? tipo("drawings/drawing1", "drawing") : ""}
    ${Array.from({ length: graficos }, (_, i) => tipo("charts/chart" + (i + 1), "drawingml.chart")).join("")}
  </Types>`;
}

/** Gera um arquivo .xlsx sem proteção, a partir da emissão completa autorizada. */
export function gerarExcel(c: Catalogo, r: Resultado) {
  const pacote = new Pacote();
  const abas: string[] = [];
  const graficos: GraficoExcel[] = [];
  const d = r.definicao;
  const emissao = civil.format(new Date(r.criadoEm));
  if (!d.secoes.length || d.secoes.length !== r.tabelas.length)
    throw new Error("As seções da emissão estão incompletas.");
  for (const [i, s] of d.secoes.entries()) {
    const t = r.tabelas[i];
    if (!s.colunas.length || t.total !== t.linhas.length || t.linhas.some((l) => l.length !== s.colunas.length))
      throw new Error("A emissão está incompleta. Gere o relatório antes de baixar o Excel.");
    const nome = nomeFolha(i + 1, porFonte(c, s.fonte).nome);
    const escopo = t.fazenda ? "Toda a fazenda" : c.sitios[0].nome;
    abas.push(nome);
    pacote.adicionar(`xl/worksheets/sheet${abas.length}.xml`, dados(c, r, s, t, escopo, emissao));
    graficosDaTabela(c, s, t).forEach((g, j) => {
      const definicao = s.graficos![j];
      const estilosValores = definicao.valores.map((k) =>
        definicao.calculo === "contagem" ? estilo.normal : estiloNumero(campo(c, s.colunas[k]), s.colunas[k]),
      );
      graficos.push({ ...g, origem: nome + " · " + escopo, estilosValores });
    });
  }
  let desenhos = 0;
  if (graficos.length) {
    abas.push(nomeGraficos);
    desenhos = adicionarGraficos(pacote, abas.length, graficos);
  }
  pacote.adicionar("[Content_Types].xml", tipos(abas.length, desenhos));
  pacote.adicionar("_rels/.rels", relacoes([["officeDocument", "xl/workbook.xml"]]));
  pacote.adicionar(
    "xl/workbook.xml",
    `<workbook xmlns="${ns.folha}" xmlns:r="${ns.rel}">
    <bookViews><workbookView activeTab="0"/></bookViews>
    <sheets>${abas.map((nome, i) => `<sheet name="${xml(nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
    </workbook>`,
  );
  const destinos: [string, string][] = abas.map((_, i) => ["worksheet", `worksheets/sheet${i + 1}.xml`]);
  pacote.adicionar("xl/_rels/workbook.xml.rels", relacoes([...destinos, ["styles", "styles.xml"]]));
  pacote.adicionar("xl/styles.xml", estilos());
  return pacote.concluir();
}
