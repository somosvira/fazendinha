import { Zip, ZipDeflate, strToU8 } from "fflate";

export const ns = {
  folha: "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  rel: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  pacote: "http://schemas.openxmlformats.org/package/2006/relationships",
  desenho: "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
  grafico: "http://schemas.openxmlformats.org/drawingml/2006/chart",
  arte: "http://schemas.openxmlformats.org/drawingml/2006/main",
};

// Somente texto descritivo passa por aqui. Os caminhos e as referências de
// gráfico são internos e nunca usam uma expressão enviada pelo usuário.
export function xml(v: string) {
  return v
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, "�")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
    .replaceAll("\r", "&#13;");
}

export function coluna(i: number): string {
  return (i >= 26 ? coluna(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
}

export function relacoes(itens: [tipo: string, destino: string][]) {
  return `<Relationships xmlns="${ns.pacote}">${itens
    .map(([tipo, destino], i) => `<Relationship Id="rId${i + 1}" Type="${ns.rel}/${tipo}" Target="${destino}"/>`)
    .join("")}</Relationships>`;
}

// Compacta o XML por partes. Uma emissão pode ter um milhão de células e o
// texto de todas as folhas descompactadas não precisa caber de uma vez na RAM.
export class Pacote {
  private partes: Uint8Array[] = [];
  private zip = new Zip((erro, parte) => {
    if (erro) throw erro;
    this.partes.push(parte);
  });

  adicionar(caminho: string, conteudo: string | Iterable<string>) {
    const entrada = new ZipDeflate(caminho, { level: 4 });
    this.zip.add(entrada);
    let bloco = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    if (typeof conteudo === "string") bloco += conteudo;
    else
      for (const trecho of conteudo) {
        bloco += trecho;
        if (bloco.length >= 65536) {
          entrada.push(strToU8(bloco));
          bloco = "";
        }
      }
    entrada.push(strToU8(bloco), true);
  }

  concluir() {
    this.zip.end();
    const arquivo = new Uint8Array(this.partes.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const p of this.partes) {
      arquivo.set(p, offset);
      offset += p.length;
    }
    return arquivo;
  }
}

export const estilo = {
  normal: 0,
  titulo: 1,
  contexto: 2,
  cabecalho: 3,
  nota: 4,
  moeda: 5,
  data: 6,
  dataHora: 7,
  resumo: 8,
  custoUnitario: 9,
} as const;

export function estilos() {
  const fontes = [
    [11, "203C39", false],
    [14, "FFFFFF", true],
    [10, "315951", false],
    [11, "FFFFFF", true],
    [11, "006F68", true],
  ].map(
    ([tamanho, cor, negrito]) =>
      `<font>${negrito ? "<b/>" : ""}<sz val="${tamanho}"/><color rgb="FF${cor}"/><name val="Calibri"/></font>`,
  );
  const fundos = ["005C56", "E5F2EF", "006F68"].map(
    (cor) =>
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${cor}"/><bgColor indexed="64"/></patternFill></fill>`,
  );
  function xf(fonte: number, fundo: number, formato = 0, quebrar = false) {
    return `<xf numFmtId="${formato}" fontId="${fonte}" fillId="${fundo}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1" applyNumberFormat="1"><alignment vertical="center" wrapText="${quebrar ? 1 : 0}"/></xf>`;
  }
  const formatos = [
    xf(0, 0),
    xf(1, 2, 0, true),
    xf(2, 3, 0, true),
    xf(3, 4, 0, true),
    xf(2, 0, 0, true),
    xf(0, 0, 164),
    xf(0, 0, 165),
    xf(0, 0, 166),
    xf(4, 3, 0, true),
    xf(0, 0, 167),
  ];
  return `<styleSheet xmlns="${ns.folha}">
    <numFmts count="4">
      <numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00;-&quot;R$&quot; #,##0.00"/>
      <numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>
      <numFmt numFmtId="166" formatCode="dd/mm/yyyy hh:mm:ss"/>
      <numFmt numFmtId="167" formatCode="&quot;R$&quot; #,##0.00##;-&quot;R$&quot; #,##0.00##"/>
    </numFmts>
    <fonts count="${fontes.length}">${fontes.join("")}</fonts>
    <fills count="${fundos.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fundos.join("")}</fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="${formatos.length}">${formatos.join("")}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;
}

export function texto(ref: string, conteudo: string, formato: number = estilo.normal) {
  if (conteudo.length > 32767)
    throw new Error(
      "Há um texto com mais de 32.767 caracteres, o limite por célula do Excel. Use o CSV ou retire essa coluna.",
    );
  // inlineStr preserva zeros à esquerda e nunca interpreta o texto como fórmula.
  const seguro = xml(conteudo.replace(/_x(?=[0-9a-fA-F]{4}_)/g, "_x005F_x"));
  return `<c r="${ref}" s="${formato}" t="inlineStr"><is><t xml:space="preserve">${seguro}</t></is></c>`;
}
export function numero(ref: string, n: number, formato: number = estilo.normal) {
  if (!Number.isFinite(n)) throw new Error("A planilha contém um valor numérico inválido.");
  return `<c r="${ref}" s="${formato}"><v>${n}</v></c>`;
}
export function linha(i: number, celulas: string, altura?: number) {
  return `<row r="${i}"${altura ? ` ht="${altura}" customHeight="1"` : ""}>${celulas}</row>`;
}

export function abrirFolha(larguras: number[], congelar: number) {
  const cols = larguras
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");
  return `<worksheet xmlns="${ns.folha}" xmlns:r="${ns.rel}"><sheetViews><sheetView workbookViewId="0" showGridLines="1">
    <pane ySplit="${congelar}" topLeftCell="A${congelar + 1}" activePane="bottomLeft" state="frozen"/>
    <selection pane="bottomLeft" activeCell="A${congelar + 1}" sqref="A${congelar + 1}"/>
  </sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${cols}</cols><sheetData>`;
}

export class Faixas {
  private mesclas: string[] = [];
  constructor(private quantidade: number) {}
  faixa(i: number, rotulo: string, formato: number, altura: number) {
    if (this.quantidade > 1) this.mesclas.push(`A${i}:${coluna(this.quantidade - 1)}${i}`);
    return linha(i, texto("A" + i, rotulo, formato), altura);
  }
  fechar(filtro?: string, desenho = false) {
    return `</sheetData>${filtro ? `<autoFilter ref="${filtro}"/>` : ""}
      ${this.mesclas.length ? `<mergeCells count="${this.mesclas.length}">${this.mesclas.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : ""}
      ${desenho ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
  }
}
