import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Paginacao, TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { listarAnimais, listarCategorias, obterCatalogos } from "../api";
import { linkFichaAnimal } from "../lib/navegacao";
import { rotuloLactacao } from "../lib/lactacao";
import { ROTULO_SITUACAO } from "../lib/rotulos";
import type { AnimalResumo, Catalogos, CategoriaRef, ListarFiltros, ListarResultado } from "../types";
import { CampoBuscaAnimais, DialogoBuscaAnimais } from "./DialogoBuscaAnimais";
import { FiltrosBuscaAnimais } from "./FiltrosBuscaAnimais";
import { ResumoAnimalBusca } from "./ResumoAnimalBusca";
import { FILTROS_AVANCADOS_VAZIOS, consultaFiltrosAvancados, type FiltrosAvancadosAnimais } from "./busca-animais-filtros";

const POR_PAGINA = 20;
const REPRODUCAO: Record<string, string> = { GESTANTE: "Gestante", VAZIA: "Vazia", APTA: "Apta", AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico" };
type Filtros = { situacao: "TODOS" | "ATIVO" | "BAIXADO"; sexo: "" | "F" | "M"; loteId: string };
const VAZIOS: Filtros = { situacao: "TODOS", sexo: "", loteId: "" };
type Retorno = { chave: string; dados?: ListarResultado; erro?: string };
type Props = {
  aberto: boolean; escopo: string; podeConsultar: boolean;
  podeVerCaminho?: (caminho: string) => boolean;
  onFechar: () => void; onAbrir: (id: string, caminho: string) => void;
};

function caminhoAnimal(animal: AnimalResumo): string {
  const url = new URL(linkFichaAnimal(animal.id), window.location.origin);
  if (animal.propriedade) {
    url.searchParams.set("propriedadeId", String(animal.propriedade.id));
    url.searchParams.set("sitio", String(animal.propriedade.id));
  }
  return url.pathname + url.search;
}

export function BuscaAnimais({ aberto, escopo, podeConsultar, podeVerCaminho, onFechar, onAbrir }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const corpoTabela = useRef<HTMLDivElement>(null);
  const linhaDe = (indice: number) => corpoTabela.current?.querySelectorAll<HTMLElement>("[data-ancora]")[indice];
  const id = useId();
  const sitioDoShell = getPropriedadeAtiva();
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState<Filtros>(VAZIOS);
  const [avancados, setAvancados] = useState<FiltrosAvancadosAnimais>(FILTROS_AVANCADOS_VAZIOS);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(POR_PAGINA);
  const [selecionado, setSelecionado] = useState(0);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [categorias, setCategorias] = useState<CategoriaRef[]>([]);
  const [erroCatalogos, setErroCatalogos] = useState(false);
  const [tentativaCatalogos, setTentativaCatalogos] = useState(0);
  const [tentativa, setTentativa] = useState(0);
  const [retorno, setRetorno] = useState<Retorno | null>(null);
  const sitio = sitioDoShell ?? (avancados.propriedadeId ? Number(avancados.propriedadeId) : undefined);
  const consulta = useMemo<ListarFiltros>(() => ({
    ...consultaFiltrosAvancados(avancados, filtros.situacao),
    busca: busca.trim() || undefined, situacao: filtros.situacao, sexo: filtros.sexo || undefined,
    loteId: filtros.loteId || undefined, propriedadeId: sitio,
    page: pagina, pageSize: porPagina, ordenar: "brinco", direcao: "asc", comContexto: true,
  }), [busca, filtros, avancados, pagina, porPagina, sitio]);
  const chave = JSON.stringify(consulta);
  const consultaRef = useRef(consulta);
  consultaRef.current = consulta;
  const aguardandoTermo = texto.trim() !== busca.trim();
  const atual = retorno?.chave === chave && !aguardandoTermo && podeConsultar ? retorno : null;
  const dados = atual?.dados;
  const erro = atual?.erro;
  const carregando = podeConsultar && !dados && !erro;
  const itens = dados?.itens ?? [];

  useEffect(() => {
    if (!aberto || !podeConsultar || texto.trim() === busca) return;
    const timer = window.setTimeout(() => { setBusca(texto.trim()); setPagina(1); }, 200);
    return () => window.clearTimeout(timer);
  }, [texto, busca, aberto, podeConsultar]);

  useEffect(() => {
    if (!aberto || !podeConsultar) return;
    const controller = new AbortController();
    let vivo = true;
    setRetorno(null);
    const paginaConsultada = consultaRef.current.page ?? 1;
    const tamanhoConsultado = consultaRef.current.pageSize ?? POR_PAGINA;
    listarAnimais(consultaRef.current, undefined, controller.signal).then(dados => {
      if (!vivo) return;
      const ultimaPagina = Math.max(1, Math.ceil(dados.total / tamanhoConsultado));
      if (paginaConsultada > ultimaPagina) { setPagina(ultimaPagina); return; }
      setRetorno({ chave, dados });
    }).catch(() => { if (vivo) setRetorno({ chave, erro: "Não foi possível carregar os animais" }); });
    return () => { vivo = false; controller.abort(); };
  }, [aberto, podeConsultar, chave, tentativa]);

  useEffect(() => {
    if (!aberto || !podeConsultar) return;
    const controller = new AbortController();
    let vivo = true;
    setErroCatalogos(false);
    Promise.all([obterCatalogos(controller.signal), listarCategorias(undefined, controller.signal)]).then(([catalogos, categorias]) => {
      if (vivo) { setCatalogos(catalogos); setCategorias(categorias.itens); }
    }).catch(() => { if (vivo) setErroCatalogos(true); });
    return () => { vivo = false; controller.abort(); };
  }, [aberto, podeConsultar, tentativaCatalogos]);

  useEffect(() => {
    if (!aberto) { setTexto(""); setBusca(""); setFiltros(VAZIOS); setAvancados(FILTROS_AVANCADOS_VAZIOS); setPagina(1); setRetorno(null); setMaisFiltros(false); setEscolhido(null); }
  }, [aberto]);
  useEffect(() => { setSelecionado(0); }, [chave]);
  useEffect(() => { linhaDe(selecionado)?.scrollIntoView?.({ block: "nearest" }); }, [selecionado]);

  const mudar = <K extends keyof Filtros>(campo: K, valor: Filtros[K]) => {
    setFiltros(atuais => ({ ...atuais, [campo]: valor }));
    setPagina(1);
  };
  const [escolhido, setEscolhido] = useState<AnimalResumo | null>(null);
  const permitido = (animal: AnimalResumo) => !(podeVerCaminho && !podeVerCaminho(caminhoAnimal(animal)));
  /** Escolher mostra o resumo do animal; a ficha completa abre pelo "Ver ficha completa". */
  const abrir = (animal: AnimalResumo | undefined) => {
    if (!animal || !podeConsultar || !dados || !permitido(animal)) return;
    setEscolhido(animal);
  };
  const verFicha = (animal: AnimalResumo) => onAbrir(animal.id, caminhoAnimal(animal));
  const navegar = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !itens.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const proximo = Math.max(0, Math.min(itens.length - 1, selecionado + (e.key === "ArrowDown" ? 1 : -1)));
      setSelecionado(proximo);
      if (e.target !== input.current) linhaDe(proximo)?.querySelector<HTMLButtonElement>("button")?.focus();
    } else if (e.key === "Enter" && e.target === input.current) { e.preventDefault(); abrir(itens[selecionado]); }
  };
  const limpar = () => { setTexto(""); setBusca(""); setFiltros(VAZIOS); setAvancados(FILTROS_AVANCADOS_VAZIOS); setPagina(1); input.current?.focus(); };
  const propriedades = (catalogos?.propriedades ?? []).filter(p => sitioDoShell == null || p.id === sitioDoShell);
  const lotes = (catalogos?.lotes ?? []).filter(l => sitio == null || l.propriedadeId === sitio);
  const escopoVisivel = sitioDoShell == null ? escopo : propriedades.find(p => p.id === sitioDoShell)?.nome ?? escopo;

  return <DialogoBuscaAnimais aberto={aberto} titulo="Buscar animais" contexto={escopoVisivel} campo={input} onFechar={onFechar}>
      {!podeConsultar ? <p className="busca-animais-estado" role="alert">Acesso restrito ao Rebanho</p> : <>
        {escolhido ? <ResumoAnimalBusca animal={escolhido} onVoltar={() => setEscolhido(null)} onVerMais={() => verFicha(escolhido)} /> : <>
        <div className="busca-animais-filtros">
          <CampoBuscaAnimais campo={input} aria-label="Buscar animal" aria-controls={`${id}-tabela`} aria-describedby={`${id}-teclas`} value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={navegar} />
          <label>Situação<SelectCampo aria-label="Situação" value={filtros.situacao} onValueChange={v => mudar("situacao", v as Filtros["situacao"])}><option value="TODOS">Todos</option><option value="ATIVO">Ativos</option><option value="BAIXADO">Baixados</option></SelectCampo></label>
          <label>Sexo<SelectCampo aria-label="Sexo" value={filtros.sexo} onValueChange={v => mudar("sexo", v as Filtros["sexo"])}><option value="">Todos</option><option value="F">Fêmeas</option><option value="M">Machos</option></SelectCampo></label>
          <label>Lote<SelectCampo aria-label="Lote" value={filtros.loteId} onValueChange={v => mudar("loteId", v)} disabled={!catalogos}><option value="">Todos</option>{lotes.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</SelectCampo></label>
          <FiltrosBuscaAnimais aberto={maisFiltros} onAbertoChange={setMaisFiltros} valor={avancados} catalogos={catalogos} categorias={categorias} sitioDoShell={sitioDoShell} situacao={filtros.situacao} onAplicar={valor => {
            if (valor.propriedadeId !== avancados.propriedadeId) setFiltros(f => ({...f,loteId:""}));
            setAvancados(valor);setPagina(1);
          }}/>
        </div>
        {erroCatalogos && <div className="busca-animais-aviso" role="status">Não foi possível carregar as opções de lote, sítio e categoria. <Button variant="link" onClick={() => setTentativaCatalogos(v => v + 1)}>Tentar carregar filtros</Button></div>}
        <div className="busca-animais-resultados" aria-busy={carregando}>
          {carregando ? <p className="busca-animais-estado" role="status">Consultando animais…</p> : erro ? <div className="busca-animais-estado" role="alert"><h3>{erro}</h3><p>Confira sua conexão e tente novamente.</p><Button variant="outline" onClick={() => setTentativa(v => v + 1)}>Tentar novamente</Button></div> : dados && !itens.length ? <div className="busca-animais-estado"><h3>Nenhum animal encontrado</h3><p>Altere o termo ou os filtros para tentar novamente.</p><Button variant="outline" onClick={limpar}>Limpar busca e filtros</Button></div> : <div id={`${id}-tabela`} ref={corpoTabela}><TabelaFinanceira compacta rotulo="Animais encontrados" itens={itens} chaveDe={animal => animal.id} ancoraDe={animal => `busca-animal-${animal.id}`} onAbrir={abrir} classeLinha={animal => itens[selecionado]?.id === animal.id ? "busca-animais-selecionada" : ""} colunas={[
            { chave: "animal", titulo: "Brinco / nome", principal: true, larguraMinima: 180, celula: animal => { const i = itens.indexOf(animal); return <span className="busca-animais-identidade"><button type="button" data-animal-id={animal.id} onFocus={() => setSelecionado(i)} onKeyDown={navegar} onClick={e => { e.stopPropagation(); abrir(animal); }} disabled={podeVerCaminho && !podeVerCaminho(caminhoAnimal(animal))} aria-label={`Ver resumo de ${animal.brinco}${animal.nome ? ` — ${animal.nome}` : ""}`}>{animal.brinco}</button><small>{animal.nome ?? "Nome não informado"}</small></span>; } },
            { chave: "situacao", titulo: "Situação", noTitulo: true, celula: animal => <span className={`busca-animais-situacao ${animal.situacao === "ATIVO" ? "ativa" : ""}`}>{ROTULO_SITUACAO[animal.situacao]}</span> },
            { chave: "categoria", titulo: "Categoria", resumo: true, celula: animal => animal.categoria?.nome ?? "Não informada" },
            { chave: "reproducao", titulo: "Reprodução", celula: animal => animal.sexo === "M" ? "Não se aplica" : REPRODUCAO[animal.contextoCartao?.situacaoReprodutiva ?? ""] ?? "Não informada" },
            { chave: "producao", titulo: "Produção", celula: animal => animal.sexo === "M" ? "Não se aplica" : rotuloLactacao(animal.contextoCartao?.produtivo?.situacaoProdutiva) },
            { chave: "lote", titulo: "Lote", resumo: true, celula: animal => animal.lote?.nome ?? "Sem lote" },
            ...(sitioDoShell == null ? [{ chave: "sitio", titulo: "Sítio", celula: (animal: (typeof itens)[number]) => animal.propriedade?.nome ?? "Não informado" }] : []),
          ]} /></div>}
        </div>
        <footer className="busca-animais-rodape">
          {itens[selecionado] && <span className="sr-only" role="status" aria-atomic="true">{dados?.total} animais encontrados. Selecionado: {itens[selecionado].brinco}{itens[selecionado].nome ? ` — ${itens[selecionado].nome}` : ""}.</span>}
          <p id={`${id}-teclas`} className="busca-animais-teclas"><kbd>↑</kbd><kbd>↓</kbd> navegar <kbd>Enter</kbd> ver resumo <kbd>Esc</kbd> fechar <span><kbd>Ctrl/⌘ K</kbd> buscar em tudo</span></p>
          {dados && dados.total > 0 && <Paginacao pagina={pagina} totalPaginas={Math.max(1,Math.ceil(dados.total/porPagina))} total={dados.total} porPagina={porPagina} onPorPagina={valor => { setPorPagina(valor); setPagina(1); }} rotulo="Paginação dos animais" substantivo="animais" idSelect={`${id}-pagina`} onPagina={setPagina}/>}
          {dados?.total === 0 && <p className="busca-animais-contagem" role="status">0 animais</p>}
        </footer>
        </>}
      </>}
  </DialogoBuscaAnimais>;
}
