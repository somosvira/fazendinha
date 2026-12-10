import { Check } from "lucide-react";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { Button as BotaoUI } from "../../../components/ui/button";
import { useEffect, useRef, type ReactNode } from "react";
import { PainelCadastro, classeInput } from "../../../financeiro/PainelCadastro";
import { Button, ErrorBox, Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { SecaoRecolhivel } from "../components/SecaoRecolhivel";
import { Paginacao } from "../ui";
import "./protocolos.css";
import { Empty } from "@/financeiro/financeiro-ui";
import { EsqueletoLista } from "../../../components/Esqueleto";

export type EtapaApresentacao = { id: string; nome: string; referencia: string; previsao: string; resumo: string; concluida?: boolean };
export type LinhaProtocolo = { id: string; identificacao: string; href: string; situacao: string; situacaoRotulo?: string; realizada: string; excecaoPrevisao?: string; resultado?: string; pendencia?: string };
export type PaginaProtocolo<T> = { itens: T[]; total: number; pagina: number; porPagina: number };
type Props<T extends LinhaProtocolo> = {
  compacta?: boolean; individual?: boolean; conectada?: boolean; ocultarNavegacao?: boolean; referencia: string; etapas: PaginaProtocolo<EtapaApresentacao> | null;
  etapaId: string; aoSelecionarEtapa: (id: string) => void; aoPaginarEtapas: (pagina: number) => void;
  tarefas: PaginaProtocolo<T> | null; aoPaginar: (pagina: number) => void;
  busca: string; aoBuscar: (busca: string) => void; pendentes: boolean; aoFiltrarPendentes: (valor: boolean) => void;
  atendidos?: boolean; aoFiltrarAtendidos?: () => void; atendidosEtapa?: number; acompanhamentos?: boolean; aoFiltrarAcompanhamentos?: () => void; acompanhamentosEtapa?: number;
  totalEtapa?: number; pendentesEtapa?: number; erro?: string | null; aoTentarNovamente: () => void;
  cabecalhoEtapa?: ReactNode; tituloDetalhe?: string; acoes?: ReactNode; acoesLinha: (tarefa: T) => ReactNode; detalhesLinha: (tarefa: T) => ReactNode;
  expandida?: string | null; atendimento?: ReactNode; selecaoLinha?: (tarefa: T) => ReactNode; selecaoPagina?: ReactNode; aoFecharDetalhe?: () => void; detalheBloqueado?: boolean; rodapeDetalhe?: (tarefa: T, fechar: () => void) => ReactNode;
};

/** Uma única tabela consulta a etapa selecionada; filtros e paginação pertencem ao servidor. */
export function EtapasProtocolo<T extends LinhaProtocolo>({ compacta, individual, conectada, ocultarNavegacao, referencia, etapas, etapaId, aoSelecionarEtapa, aoPaginarEtapas, tarefas, aoPaginar, busca, aoBuscar, pendentes, aoFiltrarPendentes, atendidos, aoFiltrarAtendidos, atendidosEtapa, acompanhamentos, aoFiltrarAcompanhamentos, acompanhamentosEtapa, totalEtapa, pendentesEtapa, erro, aoTentarNovamente, cabecalhoEtapa, tituloDetalhe, acoes, acoesLinha, detalhesLinha, expandida, atendimento, selecaoLinha, selecaoPagina, aoFecharDetalhe, detalheBloqueado, rodapeDetalhe }: Props<T>) {
  const faixa=useRef<HTMLDivElement>(null);
  useEffect(()=>{const grupo=faixa.current;const selecionada=grupo?.querySelector<HTMLElement>('[aria-pressed="true"]');if(grupo && selecionada && grupo.scrollWidth>grupo.clientWidth) grupo.scrollTo?.({left:selecionada.offsetLeft-(grupo.clientWidth-selecionada.offsetWidth)/2});},[etapaId,etapas]);
  return <SecaoRecolhivel recolhivel={!conectada} titulo={individual ? "Etapas desta participação" : "Etapas e animais"} resumo={referencia} acoes={acoes} recolherAposAcoes className={`protocolo-operacao${compacta ? " protocolo-operacao-compacta" : ""}${conectada ? " protocolo-operacao-conectada" : ""}`}>
    {erro && <div className="p-4"><ErrorBox erro={erro} /><Button secondary onClick={aoTentarNovamente}>Tentar novamente</Button></div>}
    {!etapas && !erro && <EsqueletoLista label="Carregando etapas" />}
    {etapas && !ocultarNavegacao && <><div ref={faixa} className="protocolo-etapas" role="group" aria-label="Etapas do protocolo">{etapas.itens.map((e, indice) => <button type="button" key={e.id} aria-label={`${e.referencia} ${e.nome} · ${e.previsao} · ${e.resumo}`} aria-pressed={e.id === etapaId} aria-current={conectada && e.id === etapaId ? "step" : undefined} onClick={() => aoSelecionarEtapa(e.id)}>{conectada ? <><span className={`protocolo-etapa-marca${e.concluida ? " concluida" : ""}`} aria-hidden="true">{e.concluida ? <Check size={18}/> : indice + 1 + (etapas.pagina - 1) * etapas.porPagina}</span><span className="protocolo-etapa-corpo"><span>{e.referencia} · {e.previsao}</span><strong className="protocolo-etapa-titulo">{e.nome}</strong><small>{e.resumo}</small></span></> : <><strong className="protocolo-etapa-titulo"><span>{e.referencia}</span> {e.nome}</strong><span>{e.previsao}</span><small>{e.resumo}</small></>}</button>)}</div>{etapas.total > etapas.porPagina && <Paginacao paginaAtual={etapas.pagina} totalPaginas={Math.ceil(etapas.total / etapas.porPagina)} totalItens={etapas.total} itensPorPagina={etapas.porPagina} onPaginaChange={aoPaginarEtapas} rotulo="etapas" idSelect="protocolo-pagina-etapas" />}{!etapas.total && <Empty>Nenhuma etapa disponível neste contexto.</Empty>}</>}
    {etapaId && <SecaoRecolhivel recolhivel={!compacta} className={compacta ? "ficha-geral-secao protocolo-etapa-ficha" : ""} titulo={(() => { const e = etapas?.itens.find(e=>e.id===etapaId); return e ? conectada ? <span className="grid gap-1"><span>{e.referencia} · {e.nome}</span><span className="text-sm font-normal text-muted-foreground">{e.previsao}</span></span> : e.nome : "Etapa selecionada"; })()} acoes={cabecalhoEtapa}><div className="protocolo-filtros">{compacta && !conectada ? <SelectCampo aria-label="Situação" value={acompanhamentos ? "acompanhamentos" : pendentes ? "pendentes" : "todos"} onValueChange={v => v === "acompanhamentos" ? aoFiltrarAcompanhamentos?.() : aoFiltrarPendentes(v === "pendentes")}><option value="todos">Todos ({totalEtapa ?? 0})</option><option value="pendentes">Pendentes ({pendentesEtapa ?? 0})</option>{aoFiltrarAcompanhamentos && <option value="acompanhamentos">Acompanhamentos ({acompanhamentosEtapa ?? 0})</option>}</SelectCampo> : <div role="group" aria-label="Filtrar tarefas da etapa" className="protocolo-situacoes flex flex-wrap gap-2">
        <BotaoUI variant={pendentes || acompanhamentos || atendidos ? "outline" : "default"} onClick={() => aoFiltrarPendentes(false)} aria-pressed={!pendentes && !acompanhamentos && !atendidos}>Todos{totalEtapa != null ? ` (${totalEtapa})` : ""}</BotaoUI>
        <BotaoUI variant={!pendentes || acompanhamentos ? "outline" : "default"} onClick={() => aoFiltrarPendentes(true)} aria-pressed={pendentes && !acompanhamentos}>Pendentes{pendentesEtapa != null ? ` (${pendentesEtapa})` : ""}</BotaoUI>
        {aoFiltrarAtendidos && <BotaoUI variant={atendidos ? "default" : "outline"} aria-pressed={!!atendidos} onClick={aoFiltrarAtendidos}>Atendidos{atendidosEtapa != null ? ` (${atendidosEtapa})` : ""}</BotaoUI>}
        {aoFiltrarAcompanhamentos && <BotaoUI variant={!acompanhamentos ? "outline" : "default"} aria-pressed={!!acompanhamentos} onClick={aoFiltrarAcompanhamentos}>Acompanhamentos{acompanhamentosEtapa != null ? ` (${acompanhamentosEtapa})` : ""}</BotaoUI>}
      </div>}{!individual && <label className="text-sm"><span className={compacta ? "sr-only" : undefined}>Buscar animal</span><input className={classeInput} type="search" value={busca} onChange={e => aoBuscar(e.target.value)} placeholder="Brinco ou nome" /></label>}{compacta && acoes}{conectada && <span className="protocolo-etapa-total">{totalEtapa ?? 0} {individual ? "tarefas" : "animais"} na etapa</span>}</div>
      {!tarefas && !erro && <p role="status">Consultando tarefas da etapa…</p>}
      {tarefas && <><div className="protocolo-tabela-padrao protocolo-tarefas"><TabelaFinanceira compacta rotulo={individual ? "Tarefas da participação" : "Animais da etapa selecionada"} itens={tarefas.itens} chaveDe={t => t.id}
        detalhe={{ conteudo: detalhesLinha, aberto: t => expandida === t.id && !aoFecharDetalhe, semAlternador: true }}
        colunas={[
          ...(selecaoLinha ? [{ chave: "selecao", titulo: "Selecionar", cabecalho: selecaoPagina ?? <span className="sr-only">Selecionar</span>, acoes: true, alinhamento: "esquerda" as const, larguraMinima: 48, celula: (t: T) => selecaoLinha(t) }] : []),
          { chave: "identificacao", titulo: individual ? "Etapa" : "Animal", principal: true, larguraMinima: 200, celula: t => <><a href={t.href}>{t.identificacao}</a>{t.excecaoPrevisao && <small className="block">Previsão individual: {t.excecaoPrevisao}</small>}</> },
          { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 160, celula: t => <><Pill tone={(t.situacaoRotulo ?? t.situacao) === "Atendido" ? "green" : ["Não atendido", "Adiado"].includes(t.situacaoRotulo ?? t.situacao) ? "amber" : (t.situacaoRotulo ?? t.situacao) === "A regularizar" ? "red" : "neutral"}>{t.situacaoRotulo ?? t.situacao}</Pill>{t.resultado && <span className="mt-1 block text-sm">{t.resultado}</span>}{t.pendencia && <span className="mt-1 block text-sm text-amber-800">{t.pendencia}</span>}</> },
          { chave: "realizada", titulo: compacta && !conectada ? "Data prevista / realizada" : "Data realizada", resumo: true, larguraMinima: 160, celula: t => t.realizada },
          { chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: 200, celula: t => <div className="flex flex-wrap justify-end gap-2">{acoesLinha(t)}</div> },
        ]} /></div>{!tarefas.total && <p className="p-4">{busca ? "Nenhum animal corresponde à busca." : acompanhamentos ? "Nenhum acompanhamento pendente nesta etapa." : pendentes ? "Nenhuma pendência nesta etapa." : "Nenhuma tarefa nesta etapa."}</p>}<Paginacao paginaAtual={tarefas.pagina} totalPaginas={Math.max(1, Math.ceil(tarefas.total / tarefas.porPagina))} totalItens={tarefas.total} itensPorPagina={tarefas.porPagina} onPaginaChange={aoPaginar} rotulo={individual ? "tarefas" : "animais"} idSelect="protocolo-pagina-tarefas" /></>}
    </SecaoRecolhivel>}{atendimento}{aoFecharDetalhe && tarefas?.itens.filter(t => t.id === expandida).map(t => <PainelCadastro key={t.id} aberto titulo={tituloDetalhe ? `${tituloDetalhe} · ${t.identificacao}` : t.identificacao} bloqueado={detalheBloqueado} rodape={fechar => rodapeDetalhe?.(t, fechar) ?? <Button secondary disabled={detalheBloqueado} onClick={fechar}>Fechar</Button>} onFechar={aoFecharDetalhe}>{detalhesLinha(t)}</PainelCadastro>)}
  </SecaoRecolhivel>;
}
