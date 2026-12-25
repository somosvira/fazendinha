import { coresGraficos, isolado, mostrarMarcadores, type GraficoPronto } from "./graficos";
import {
  abrirFolha,
  coluna,
  estilo,
  Faixas,
  linha,
  ns,
  numero,
  type Pacote,
  relacoes,
  texto,
  xml,
} from "./excel-xml";

export const nomeGraficos = "Gráficos";
export type GraficoExcel = GraficoPronto & { origem: string; moedas: boolean[] };

function tituloEixo(v: string) {
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${xml(v)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
}

// As únicas fórmulas são endereços gerados aqui. O cache permite pré-visualizar
// o documento e as referências fazem o Excel reagir à edição do resumo.
function referencia(endereco: string, valores: (string | number | null)[], numerica = false) {
  const tag = numerica ? "num" : "str";
  const pontos = valores
    .map((v, i) => (v == null ? "" : `<c:pt idx="${i}"><c:v>${xml(String(v))}</c:v></c:pt>`))
    .join("");
  return `<c:${tag}Ref><c:f>'${nomeGraficos}'!${endereco}</c:f><c:${tag}Cache>
    ${numerica ? "<c:formatCode>General</c:formatCode>" : ""}<c:ptCount val="${valores.length}"/>${pontos}
  </c:${tag}Cache></c:${tag}Ref>`;
}

// O gráfico de área do Excel não tem marcadores. Exibir o valor quando
// uma lacuna em ambos os lados impede formar um segmento de área.
function rotulosIsolados(g: GraficoExcel, serie: number) {
  const rotulos = g.pontos
    .map((_, i) => (isolado(g, serie, i) ? '<c:dLbl><c:idx val="' + i + '"/><c:showVal val="1"/></c:dLbl>' : ""))
    .join("");
  return rotulos ? "<c:dLbls>" + rotulos + '<c:showVal val="0"/></c:dLbls>' : "";
}

function grafico(g: GraficoExcel, cabecalho: number) {
  const tag = { linha: "lineChart", coluna: "barChart", area: "areaChart" }[g.tipo];
  const colunas = g.tipo === "coluna";
  const intervalo = (letra: string) => `$${letra}$${cabecalho + 1}:$${letra}$${cabecalho + g.pontos.length}`;
  const rotulos = referencia(
    intervalo("A"),
    g.pontos.map((p) => p.rotulo),
  );
  const series = g.series
    .map((nome, i) => {
      const letra = coluna(i + 1);
      const cor = coresGraficos[i % coresGraficos.length].slice(1);
      const valores = referencia(
        intervalo(letra),
        g.pontos.map((p) => p.valores[i]),
        true,
      );
      const fundo = `<a:solidFill><a:srgbClr val="${cor}">${g.tipo === "area" ? '<a:alpha val="42000"/>' : ""}</a:srgbClr></a:solidFill>`;
      const borda = `<a:ln w="25400"><a:solidFill><a:srgbClr val="${cor}"/></a:solidFill></a:ln>`;
      const marcador = mostrarMarcadores(g, i)
        ? `<c:symbol val="circle"/><c:size val="5"/><c:spPr>${fundo}</c:spPr>`
        : '<c:symbol val="none"/>';
      return `<c:ser>
      <c:idx val="${i}"/><c:order val="${i}"/>
      <c:tx>${referencia(`$${letra}$${cabecalho}`, [nome])}</c:tx>
      <c:spPr>${g.tipo === "linha" ? "" : fundo}${colunas ? "" : borda}</c:spPr>
      ${g.tipo === "linha" ? `<c:marker>${marcador}</c:marker>` : ""}
      ${g.tipo === "area" ? rotulosIsolados(g, i) : ""}
      <c:cat>${rotulos}</c:cat><c:val>${valores}</c:val>
      ${g.tipo === "linha" ? '<c:smooth val="0"/>' : ""}
    </c:ser>`;
    })
    .join("");
  return `<c:chartSpace xmlns:c="${ns.grafico}" xmlns:a="${ns.arte}"><c:lang val="pt-BR"/>
    <c:chart>${tituloEixo(g.titulo)}<c:plotArea>
      <c:${tag}>
        ${colunas ? '<c:barDir val="col"/><c:grouping val="clustered"/>' : '<c:grouping val="standard"/>'}
        ${series}<c:axId val="1"/><c:axId val="2"/>
      </c:${tag}>
      <c:catAx>
        <c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:axPos val="b"/>${tituloEixo(g.eixo)}<c:tickLblPos val="low"/>
        <c:crossAx val="2"/><c:crosses val="autoZero"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1"/><c:crosses val="autoZero"/>
      </c:valAx>
    </c:plotArea>
    <c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
    <c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>
    </c:chart></c:chartSpace>`;
}

function ancora(id: number, primeiraLinha: number) {
  // 824 × 360 px em EMU. A planilha deixa 16 linhas de 18 pt antes da tabela.
  return `<xdr:oneCellAnchor>
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${primeiraLinha - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:ext cx="${824 * 9525}" cy="${360 * 9525}"/>
    <xdr:graphicFrame>
      <xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Gráfico ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="${ns.grafico}"><c:chart r:id="rId${id}"/></a:graphicData></a:graphic>
    </xdr:graphicFrame><xdr:clientData/>
  </xdr:oneCellAnchor>`;
}

export function adicionarGraficos(pacote: Pacote, folha: number, itens: GraficoExcel[]) {
  const desenhos: { g: GraficoExcel; topo: number; cabecalho: number }[] = [];
  function* tabela() {
    const faixas = new Faixas(5);
    yield abrirFolha([25, 25, 25, 25, 25], 2);
    yield faixas.faixa(1, "Gráficos · Terrano", estilo.titulo, 29);
    yield faixas.faixa(
      2,
      "Edite o resumo abaixo de cada gráfico para atualizá-lo. Os resumos são independentes das abas de dados.",
      estilo.contexto,
      31,
    );
    let n = 4;
    for (const g of itens) {
      yield faixas.faixa(n++, g.origem + " · " + g.resumo, estilo.resumo, 33);
      for (const nota of g.notas) yield faixas.faixa(n++, nota, estilo.nota, 31);
      if (!g.pontos.length) {
        yield faixas.faixa(n++, g.titulo + " · Sem dados para exibir.", estilo.nota, 30);
        n++;
        continue;
      }
      if (!g.pontos.some((p) => p.valores.some((v) => v != null)))
        yield faixas.faixa(n++, "Sem valores para representar neste gráfico.", estilo.nota, 30);
      desenhos.push({ g, topo: n, cabecalho: n + 16 });
      n += 16;
      yield linha(
        n,
        [g.eixo, ...g.series].map((nome, i) => texto(coluna(i) + n, nome, estilo.cabecalho)).join(""),
        43,
      );
      n++;
      for (const p of g.pontos) {
        yield linha(
          n,
          texto("A" + n, p.rotulo) +
            p.valores
              .map((v, i) =>
                v === null ? "" : numero(coluna(i + 1) + n, v, g.moedas[i] ? estilo.moeda : estilo.normal),
              )
              .join(""),
        );
        n++;
      }
      n += 2;
    }
    yield faixas.fechar(undefined, desenhos.length > 0);
  }

  pacote.adicionar(`xl/worksheets/sheet${folha}.xml`, tabela());
  if (desenhos.length) {
    pacote.adicionar(
      `xl/worksheets/_rels/sheet${folha}.xml.rels`,
      relacoes([["drawing", "../drawings/drawing1.xml"]]),
    );
    pacote.adicionar(
      "xl/drawings/drawing1.xml",
      `<xdr:wsDr xmlns:xdr="${ns.desenho}" xmlns:a="${ns.arte}" xmlns:c="${ns.grafico}" xmlns:r="${ns.rel}">${desenhos.map(({ topo }, i) => ancora(i + 1, topo)).join("")}</xdr:wsDr>`,
    );
    pacote.adicionar(
      "xl/drawings/_rels/drawing1.xml.rels",
      relacoes(desenhos.map((_, i) => ["chart", `../charts/chart${i + 1}.xml`])),
    );
    desenhos.forEach(({ g, cabecalho }, i) =>
      pacote.adicionar(`xl/charts/chart${i + 1}.xml`, grafico(g, cabecalho)),
    );
  }
  return desenhos.length;
}
