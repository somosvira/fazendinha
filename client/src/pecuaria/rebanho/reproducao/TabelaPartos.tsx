import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { Undo2 } from "lucide-react";
import { AtalhosPlanilha } from "../manejo/CamposPlanilha";
import { navegarGrade } from "../manejo/navegarGrade";
import { useSelecaoPlanilha, type OperacoesGrade } from "../manejo/useSelecaoPlanilha";
import { colunasPosParto } from "./CelulasPosParto";

type Coluna = [titulo: string, largura: number, obrigatoria?: boolean];
const crias: Coluna[] = [
  ["Desfecho do parto", 165, true], ["Brinco", 110], ["Nome da cria", 134], ["Peso (kg)", 96],
  ["Finalidade", 134], ["Lote da cria", 148], ["Tentativa", 166, true],
];
function colunasCrias(naPagina: boolean): Coluna[] {
  return naPagina ? [["Crias", 78], ...crias] : crias;
}
const parto: Coluna[] = [
  ["Hora", 112], ["Estimada", 100], ["Induzido", 102], ["Dificuldade", 116],
  ["Assistência", 206], ["Observações do parto", 260],
];
const grupos = ["Crias", "Parto", "Pós-parto"];

export type Extras = { declaracao: boolean; secagem: boolean };
function colunasExtras(extras: Extras) {
  const colunas: Coluna[] = [];
  if (extras.declaracao) colunas.push(["Declaração", 230]);
  if (extras.secagem) colunas.push(["Lactação anterior", 215], ["Secagem", 154], ["Hora da secagem", 140], ["Sítio da secagem", 180], ["Motivo da secagem", 224]);
  return colunas;
}
export function TabelaPartos({ naPagina, coletivo, extras, children, aplicar, quantidade, desfazer, navegacao }: OperacoesGrade & { naPagina: boolean; coletivo: boolean; extras: Extras; children: ReactNode; quantidade?: number; navegacao?: ReactNode }) {
  const painel = useRef<HTMLDivElement>(null);
  // No seletor nativo personalizável, a opção recebe o foco. Deixe o navegador
  // fechar só a lista antes de o diálogo interceptar Escape no document.
  useEffect(() => {
    if (naPagina) return;
    function escapar(e: KeyboardEvent) {
      if (e.key === "Escape" && e.target instanceof HTMLOptionElement && painel.current?.contains(e.target))
        e.stopPropagation();
    }
    window.addEventListener("keydown", escapar, true);
    return () => window.removeEventListener("keydown", escapar, true);
  }, [naPagina]);
  const [grupo, setGrupo] = useState(0);
  const { coluna, eventos, aviso, alca, dica } = useSelecaoPlanilha({ aplicar, desfazer });
  const secoes: Coluna[][] = [colunasCrias(naPagina), [...(coletivo ? [["Data", 150, true] as Coluna] : []), ...colunasExtras(extras), ...parto], colunasPosParto];
  const colunas = secoes.flatMap(secao => secao.map(([nome, px, obrigatoria], i) => ({ nome, px, obrigatoria, inicio: i === 0 })));
  const largura = colunas.reduce((soma, { px }) => soma + px, 0);
  function posicoes(el: HTMLDivElement) {
    const inicio = el.querySelector<HTMLElement>("th[data-inicio]")!.offsetLeft;
    return Array.from(el.querySelectorAll<HTMLElement>("th[data-inicio]"), coluna =>
      Math.min(el.scrollWidth - el.clientWidth, coluna.offsetLeft - inicio));
  }
  function irPara(i: number) {
    const el = painel.current!;
    el.scrollLeft = posicoes(el)[i];
  }
  const atalhos = <div className="pm-atalhos">
      <nav aria-label="Ir para as colunas"><span>Ir para</span>
        {grupos.map((nome, i) => <button type="button" key={nome} aria-current={grupo === i ? "true" : undefined}
          onClick={() => irPara(i)}>{nome}</button>)}
      </nav>
      {dica ? <div role="status" className="pm-dica">{dica}</div> : desfazer ?
        <div className="pm-preenchimento">
          <span role="status">{quantidade === 1 ? "1 célula preenchida" : quantidade + " células preenchidas"}</span>
          <button type="button" onClick={desfazer}><Undo2 aria-hidden size={16}/>Desfazer</button>
        </div>
        : <AtalhosPlanilha arrastavel={coletivo && !!alca}/>}
      {navegacao}
    </div>;
  return <div className="pm-planilha">
    {naPagina && atalhos}
    <div className="pm-rolagem" hidden={!Children.count(children)} ref={painel} onScroll={e => {
      const el = e.currentTarget;
      setGrupo(Math.max(0, posicoes(el).filter(x => x <= el.scrollLeft + 2).length - 1));
    }}>
      <table aria-label="Registro de partos" className="pm-tabela" onKeyDown={navegarGrade}
        {...eventos}
        style={{ width: "calc(var(--pm-matriz) + var(--pm-status, 0px) + var(--pm-acoes) + " + largura + "px)" }}>
        <colgroup>
          <col style={{width:"var(--pm-matriz)"}}/>
          {naPagina && <col style={{width:"var(--pm-status)"}}/>}
          {colunas.map(({ nome, px }) => <col key={nome} style={{width:px}}/>)}
          <col style={{width:"var(--pm-acoes)"}}/>
        </colgroup>
        <thead><tr>
          <th scope="col" className="pm-matriz">Matriz</th>
          {naPagina && <th scope="col" className="pm-status">Status</th>}
          {colunas.map(({ nome, obrigatoria, inicio }, i) =>
            <th key={nome} scope="col" data-inicio={inicio || undefined} data-ativa={coluna === i + (naPagina ? 2 : 1) || undefined}>
              {nome}{obrigatoria && <b aria-hidden> *</b>}
            </th>)}
          <th scope="col" className="pm-acoes">Ações</th>
        </tr></thead>
        {children}
      </table>
    </div>
    {alca}
    {aviso && <p role="alert" className="pm-erro">{aviso}</p>}
    {!naPagina && atalhos}
  </div>;
}

export const totalColunas = (coletivo: boolean, extras: Extras, naPagina: boolean) => 2 + Number(naPagina) + colunasExtras(extras).length + colunasCrias(naPagina).length + Number(coletivo) + parto.length + colunasPosParto.length;
