import { ArrowDownRight, ArrowUpRight, CalendarDays, CalendarRange, ChartLine, Check, ChevronDown, ChevronRight, ClipboardCheck, History, Minus, Table2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBRDateISO } from "@/lib/hoje";
import type { LactacaoReprodutiva } from "../reproducao/api";
import { afericaoMedida, afericoesComparaveis, diferencaDias, identidadeAfericao, litrosFicha, referenciasAfericoesRepetidas, valorComSinal, variacaoAfericoes, type AfericaoFicha } from "./afericoes-ficha";
import { DialogoProducaoFicha, estadoAfericaoFicha } from "./ModalAfericaoFicha";

type AbrirAfericao = (afericao: AfericaoFicha, grupo?: AfericaoFicha[]) => void;
export const HISTORICO_TOTAL = "total";

export function tituloLactacaoFicha(lactacao: LactacaoReprodutiva, indice: number) {
  if (indice === 0) return lactacao.encerradaEm ? "Última lactação" : "Lactação atual";
  return indice === 1 ? "Lactação anterior" : `Lactação de ${formatBRDateISO(lactacao.inicio)}`;
}

export const revisaoLactacaoFicha = (lactacao: LactacaoReprodutiva) => Boolean(lactacao.revisaoSecagemPendente || lactacao.encerramentoPorPartoId);

const datasLactacao = (lactacao: LactacaoReprodutiva) =>
  `${formatBRDateISO(lactacao.inicio)} até ${lactacao.encerradaEm ? formatBRDateISO(lactacao.encerradaEm) : "hoje"}`;
const podePlotar = (itens: AfericaoFicha[]) => itens.filter(afericaoMedida).length >= 2;

function ResumoAfericoes({ ultima, anterior, abrir }: {
  ultima: AfericaoFicha & { litros: number }; anterior?: AfericaoFicha & { litros: number }; abrir: AbrirAfericao;
}) {
  const variacao = anterior && afericoesComparaveis(ultima, anterior) ? variacaoAfericoes(ultima.litros, anterior.litros) : null;
  const tendencia = variacao && Math.sign(variacao.diferenca);
  const Seta = tendencia === 1 ? ArrowUpRight : tendencia === -1 ? ArrowDownRight : Minus;
  const metrica = (item: AfericaoFicha & { litros: number }, rotulo: string) => <button type="button" onClick={() => abrir(item)}>
    <span>{rotulo}</span><strong>{litrosFicha(item.litros)} <em>L</em></strong>
    <time dateTime={item.data}>{formatBRDateISO(item.data).slice(0, 6)}<span className="ficha-producao-seculo">{item.data.slice(0, 2)}</span>{item.data.slice(2, 4)}</time>
  </button>;
  return <div className="ficha-producao-resumo" data-sem-anterior={!anterior}>
    {metrica(ultima, "Última aferição")}
    {anterior && metrica(anterior, "Anterior")}
    {variacao ? <div data-tendencia={tendencia}>
      <span>Variação</span><strong><Seta size={21} aria-hidden="true"/>{valorComSinal(variacao.diferenca)} <em>L</em></strong>
      <small>{variacao.percentual === null ? "Base de 0 L" : `${valorComSinal(variacao.percentual)} %`}</small>
    </div> : <div className="ficha-producao-sem-comparacao">
      <span>Variação</span><b>{anterior ? "Sem comparação equivalente" : "Primeira aferição"}</b>
      {!anterior && <small>Sem comparação disponível.</small>}
    </div>}
  </div>;
}

function GraficoAfericoes({ itens, abrir }: { itens: (AfericaoFicha & { litros: number })[]; abrir: AbrirAfericao }) {
  const gradiente = useId();
  const pontos = [...itens].reverse();
  const maior = Math.max(4, Math.ceil(Math.max(...pontos.map(p => p.litros)) * 1.08 / 4)) * 4;
  const amplitude = diferencaDias(pontos[0].data, pontos.at(-1)!.data);
  const posicoes = pontos.map((ponto, i) => ({
    x: amplitude ? 100 * diferencaDias(pontos[0].data, ponto.data) / amplitude : 100 * i / (pontos.length - 1),
    y: 100 - ponto.litros * 100 / maior,
  }));
  const linha = posicoes.map(({ x, y }, i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const porData = new Map<string, AfericaoFicha[]>();
  for (const ponto of pontos) {
    const grupo = porData.get(ponto.data) ?? [];
    grupo.push(ponto);
    porData.set(ponto.data, grupo);
  }
  const rotulos = (espaco: number) => {
    const mostrar = new Set([0, pontos.length - 1]);
    let ultimoX = 0;
    for (let i = 1; i < posicoes.length - 1; i++) {
      const { x } = posicoes[i];
      if (x - ultimoX < espaco || 100 - x < espaco) continue;
      mostrar.add(i);
      ultimoX = x;
    }
    return mostrar;
  };
  const rotulosAmplo = rotulos(13);
  const rotulosEstreito = rotulos(30);
  return <div className="ficha-producao-grafico" role="group" aria-label="Volume por aferição em litros">
    <div className="ficha-producao-plot">
      {[0, 25, 50, 75, 100].map(p => <div className="ficha-producao-grade" key={p} style={{ top: `${p}%` }}>
        <span>{(100 - p) * maior / 100} L</span>
      </div>)}
      <svg className="ficha-producao-curva" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={gradiente} x1="0" x2="0" y1="0" y2="1"><stop stopColor="currentColor" stopOpacity=".15"/><stop offset="1" stopColor="currentColor" stopOpacity=".01"/></linearGradient></defs>
        <path d={`${linha} L100,100 L0,100 Z`} fill={`url(#${gradiente})`} />
        <path d={linha} vectorEffect="non-scaling-stroke" stroke="currentColor" strokeLinejoin="round" strokeWidth="2.5" fill="none" />
      </svg>
      {pontos.map((ponto, i) => {
        const { x, y } = posicoes[i];
        return <div key={identidadeAfericao(ponto)} className="ficha-producao-ponto" style={{ left: `${x}%`, top: `${y}%` }}
          data-rotulo={rotulosAmplo.has(i)} data-rotulo-estreito={rotulosEstreito.has(i)} data-borda={x === 0 ? "inicio" : x === 100 ? "fim" : undefined}>
          <button type="button" onClick={() => abrir(ponto, amplitude ? porData.get(ponto.data) : undefined)}
            aria-label={`${formatBRDateISO(ponto.data)} · ${litrosFicha(ponto.litros)} litros · Ver aferição`}>
            <span aria-hidden="true">{litrosFicha(ponto.litros)}</span>
          </button>
        </div>;
      })}
      {pontos.map((ponto, i) => {
        const { x } = posicoes[i];
        if (!rotulosAmplo.has(i) && !rotulosEstreito.has(i)) return null;
        return <time key={identidadeAfericao(ponto)} dateTime={ponto.data} aria-hidden="true" style={{ left: `${x}%` }}
          data-rotulo={rotulosAmplo.has(i)} data-rotulo-estreito={rotulosEstreito.has(i)}>{formatBRDateISO(ponto.data).slice(0, 5)}</time>;
      })}
    </div>
  </div>;
}

function RelatorioAfericoes({ itens, abrir, titulo, grafico, contexto }: {
  itens: AfericaoFicha[]; abrir: AbrirAfericao; titulo: string; grafico: boolean; contexto?: string;
}) {
  const pontos = itens.filter(afericaoMedida);
  const emGrafico = grafico && pontos.length >= 2;
  const linhas = emGrafico ? itens.filter(item => !afericaoMedida(item)) : itens;
  const referencias = referenciasAfericoesRepetidas(itens);
  return <section className="ficha-producao-relatorio" aria-label={titulo}>
    {contexto && <header><strong>{titulo}</strong><span>{contexto}</span></header>}
    {!itens.length && <div className="ficha-producao-vazio" role="status"><ClipboardCheck size={30} aria-hidden="true"/><h3>Sem aferições nesta lactação</h3></div>}
    {emGrafico && <GraficoAfericoes itens={pontos} abrir={abrir} />}
    {!!linhas.length && <div className="ficha-producao-tabela">
      <table aria-label={`Aferições · ${titulo}`}><thead><tr><th scope="col">Data</th><th scope="col">DEL</th><th scope="col">Volume</th></tr></thead>
        <tbody>{linhas.map(item => {
          const identidade = identidadeAfericao(item);
          const referencia = referencias.get(identidade);
          const data = formatBRDateISO(item.data);
          return <tr key={identidade} onClick={() => abrir(item)}>
            <td><button type="button" aria-label={referencia ? `${data} Ref. ${referencia}` : undefined} onClick={e => { e.stopPropagation(); abrir(item); }}>
              {data}{referencia && <small>Ref. {referencia}</small>}
            </button></td>
            <td>{item.del ?? "—"}</td>
            <td><span>{afericaoMedida(item) ? `${litrosFicha(item.litros)} L` : estadoAfericaoFicha(item)}<ChevronRight size={16} aria-hidden="true"/></span></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}

export function AfericoesHistoricoFicha({ lactacoes, periodo, selecionar, itens, abrir, erro, carregando, tentarNovamente, contexto }: {
  lactacoes: LactacaoReprodutiva[]; periodo: string; selecionar: (id: string) => void; itens: AfericaoFicha[];
  abrir: AbrirAfericao; erro: string | null; carregando: boolean; tentarNovamente: () => void; contexto?: string;
}) {
  const [modo, setModo] = useState<"grafico" | "tabela">("grafico");
  const [escolhendo, setEscolhendo] = useState(false);
  const filtro = useRef<HTMLButtonElement>(null);
  const total = periodo === HISTORICO_TOTAL;
  const indice = lactacoes.findIndex(l => l.id === periodo);
  const selecionada = lactacoes[indice];
  const titulo = selecionada ? tituloLactacaoFicha(selecionada, indice) : "Histórico total";
  const conhecidos = new Set(lactacoes.map(l => l.id));
  const grupos = new Map<string | null, AfericaoFicha[]>();
  for (const item of itens) {
    const chave = item.lactacaoId;
    const grupo = grupos.get(chave) ?? [];
    grupo.push(item);
    grupos.set(chave, grupo);
  }
  const lactacoesSemDatas = [...grupos.entries()].filter(([id]) => id !== null && !conhecidos.has(id));
  const podeGrafico = total ? [...grupos.entries()].some(([id, afericoes]) => id !== null && podePlotar(afericoes)) : podePlotar(itens);
  const grafico = modo === "grafico" && podeGrafico;
  const [ultima, anterior] = total ? [] : itens.filter(afericaoMedida);
  return <section className="ficha-producao-afericoes" aria-label="Aferições individuais">
    <header className="ficha-producao-barra">
      <h2>Aferições individuais</h2>
      <div className="ficha-producao-filtros">
        <Button ref={filtro} className="ficha-producao-periodo" type="button" variant="outline" aria-haspopup="dialog" title={titulo}
          onClick={() => setEscolhendo(true)}><CalendarRange size={17} aria-hidden="true"/><span>{titulo}</span><ChevronDown size={16} aria-hidden="true"/></Button>
        {!!itens.length && <div className="ficha-producao-modos" role="group" aria-label="Visualização">
          <Button type="button" variant="ghost" size="icon" title={podeGrafico ? "Gráfico" : "Disponível a partir da segunda aferição da lactação"} aria-label="Gráfico"
            aria-pressed={grafico} disabled={!podeGrafico} onClick={() => setModo("grafico")}><ChartLine size={19}/></Button>
          <Button type="button" variant="ghost" size="icon" title="Tabela" aria-label="Tabela"
            aria-pressed={!grafico} onClick={() => setModo("tabela")}><Table2 size={18}/></Button>
        </div>}
      </div>
    </header>
    {selecionada?.encerradaEm && <div className="ficha-producao-contexto">
      {datasLactacao(selecionada)}{revisaoLactacaoFicha(selecionada) && " · Encerramento em revisão"}
      {indice > 0 && lactacoes[0] && <Button variant="ghost" onClick={() => selecionar(lactacoes[0].id)}>Voltar à atual</Button>}
    </div>}
    {erro && <div className="ficha-producao-carga"><p role="alert">{erro}</p><Button variant="outline" onClick={tentarNovamente}>Tentar novamente</Button></div>}
    {carregando && <p className="ficha-producao-carga" role="status">{itens.length ? "Carregando mais aferições…" : "Consultando aferições…"}</p>}
    {ultima && <ResumoAfericoes ultima={ultima} anterior={anterior} abrir={abrir}/>}
    {(itens.length > 0 || !carregando && !erro) && (total ? <div className="ficha-producao-relatorios">
      {lactacoes.map((l, i) => (!carregando && !erro || grupos.has(l.id)) && <RelatorioAfericoes key={l.id} itens={grupos.get(l.id) ?? []} abrir={abrir} grafico={grafico} titulo={tituloLactacaoFicha(l, i)} contexto={datasLactacao(l)}/>)}
      {lactacoesSemDatas.map(([id, afericoes], i) => {
        const pontoComDel = afericoes.find(a => a.del !== null);
        const inicio = pontoComDel && new Date(pontoComDel.data + "T00:00:00Z");
        if (inicio && pontoComDel?.del != null) inicio.setUTCDate(inicio.getUTCDate() - pontoComDel.del);
        const rotulo = inicio ? `Lactação de ${formatBRDateISO(inicio.toISOString())}` : `Lactação histórica ${i + 1}`;
        return <RelatorioAfericoes key={id} itens={afericoes} abrir={abrir} grafico={grafico} titulo={rotulo} contexto="Histórico de aferições"/>;
      })}
      {grupos.has(null) && <RelatorioAfericoes itens={grupos.get(null)!} abrir={abrir} grafico={false} titulo="Sem lactação identificada" contexto="Registros para conferência"/>}
      {!carregando && !erro && !lactacoes.length && grupos.size === 0 && <div className="ficha-producao-vazio" role="status"><ClipboardCheck size={30} aria-hidden="true"/><h3>Sem aferições registradas</h3></div>}
    </div> : <RelatorioAfericoes itens={itens} abrir={abrir} grafico={grafico} titulo={titulo}/>)}
    {escolhendo && <DialogoProducaoFicha titulo="Período das aferições" contexto={contexto} icone={CalendarRange} retornoFoco={filtro.current} onFechar={() => setEscolhendo(false)}>
      <div className="ficha-producao-opcoes">{[...lactacoes.map((l, i) => ({ id: l.id, titulo: tituloLactacaoFicha(l, i), descricao: datasLactacao(l) + (revisaoLactacaoFicha(l) ? " · Secagem em revisão" : ""), Icone: CalendarDays })),
        { id: HISTORICO_TOTAL, titulo: "Histórico total", descricao: "Aferições por lactação", Icone: History },
      ].map(({ id, titulo: rotulo, descricao, Icone }) => <button key={id} type="button" aria-pressed={id === periodo}
        onClick={() => { selecionar(id); setEscolhendo(false); }}><Icone aria-hidden="true" size={20}/><span><b>{rotulo}</b><small>{descricao}</small></span>
        {id === periodo ? <Check aria-hidden="true" size={19}/> : <ChevronRight aria-hidden="true" size={19}/>}
      </button>)}</div>
    </DialogoProducaoFicha>}
  </section>;
}
