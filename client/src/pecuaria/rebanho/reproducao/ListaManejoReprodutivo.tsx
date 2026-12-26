import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { abrirPreparacaoIatf } from "./preparar-iatf";
import { BuscaLista } from "@/components/BuscaLista";
import { Checkbox } from "@/components/ui/checkbox";
import { EsqueletoTabela } from "@/components/Esqueleto";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { Button, ErrorBox, Panel, TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import type { CampoOrdenacao, ControleOrdenacao } from "@/financeiro/OrdenarConsulta";
import { formatBRDateISO, getHojeISO } from "@/lib/hoje";
import { listarAnimais, listarLotes } from "../api";
import type { AnimalResumo, ListarFiltros, ListarResultado, Lote, SituacaoProdutivaFiltro, SituacaoReprodutivaFiltro } from "../types";
import { Paginacao } from "../ui";
import type { AnimalReprodutivo } from "./api";
import { obterSugestoesVisita } from "./visitas-api";
import { resumoReprodutivo } from "./resumo-reprodutivo";
import { IdentificacaoReproducao, LinkReproducao } from "./ConsultaReproducaoUI";
import { ModalPartoManejo, PlanilhaPartoColetivo, type MatrizPartoManejo } from "./ModalPartoManejo";

const situacoes: Record<SituacaoReprodutivaFiltro, string> = {
  VAZIA: "Vazia", GESTANTE: "Gestante", AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico", APTA: "Apta", DESCONHECIDA: "Desconhecida",
};
const producoes: Record<SituacaoProdutivaFiltro, string> = {
  LACTANTE: "Lactante", SECA: "Seca", SEM_LACTACAO: "Sem lactação", NAO_INFORMADA: "Não informada",
};
const tamanhos = [4, 10, 25, 50, 100];
const camposOrdenacao = {
  animal: { api: "brinco", rotulo: "Animal", tipo: "texto" },
  sitio: { api: "propriedade", rotulo: "Sítio", tipo: "texto" },
  lote: { api: "lote", rotulo: "Lote", tipo: "texto" },
  situacao: { api: "situacaoReprodutiva", rotulo: "Situação reprodutiva", tipo: "texto" },
  protocolo: { api: "emProtocolo", rotulo: "Em protocolo", tipo: "texto" },
  tentativa: { api: "ultimaTentativa", rotulo: "Tentativa", tipo: "data" },
  previsao: { api: "previsaoParto", rotulo: "Parto previsto", tipo: "data" },
} as const satisfies Record<string, { api: NonNullable<ListarFiltros["ordenar"]>; rotulo: string; tipo: CampoOrdenacao["tipo"] }>;
type CampoConsulta = keyof typeof camposOrdenacao;
type OrdemConsulta = CampoConsulta | `${CampoConsulta}-desc`;
function lerOrdem(valor: string | null): OrdemConsulta {
  return valor && Object.hasOwn(camposOrdenacao, valor.replace(/-desc$/, "")) ? valor as OrdemConsulta : "animal";
}
function campoDaOrdem(ordem: OrdemConsulta): CampoConsulta {
  return ordem.replace(/-desc$/, "") as CampoConsulta;
}
function direcaoDaOrdem(ordem: OrdemConsulta) {
  return ordem.endsWith("-desc") ? "desc" : "asc";
}
type Filtros = { q: string; lote: string; situacao: SituacaoReprodutivaFiltro | ""; producao: SituacaoProdutivaFiltro | ""; ordem: OrdemConsulta };
type Consulta = Filtros & { pagina: number; porPagina: number };
type CriteriosFiltro = Pick<Filtros, "lote" | "situacao" | "producao">;
const padrao: CriteriosFiltro = { lote: "", situacao: "", producao: "" };
function lerConsulta(): Consulta {
  const p = new URLSearchParams(window.location.search);
  const situacao = p.get("situacao") as SituacaoReprodutivaFiltro;
  const producao = p.get("producao") as SituacaoProdutivaFiltro;
  const pagina = Number(p.get("pagina"));
  const porPagina = Number(p.get("porPagina"));
  return { q: p.get("q") ?? "", lote: p.get("lote") ?? "", situacao: Object.hasOwn(situacoes, situacao) ? situacao : "", producao: Object.hasOwn(producoes, producao) ? producao : "", ordem: lerOrdem(p.get("ordem")), pagina: Number.isSafeInteger(pagina) && pagina > 0 ? pagina : 1, porPagina: tamanhos.includes(porPagina) ? porPagina : 25 };
}
function filtrosApi(consulta: Filtros): ListarFiltros {
  return { sexo: "F", situacao: "ATIVO", busca: consulta.q.trim(), loteId: consulta.lote || undefined,
    situacoesReprodutivas: consulta.situacao ? [consulta.situacao] : undefined,
    situacoesProdutivas: consulta.producao ? [consulta.producao] : undefined,
    ordenar: camposOrdenacao[campoDaOrdem(consulta.ordem)].api, direcao: direcaoDaOrdem(consulta.ordem) };
}
const mensagemGrupoMudou = "A consulta mudou durante a conferência do grupo. Confira os animais atualizados e tente novamente.";

const estiloSelecao = "size-6 align-middle [&_svg]:size-4";
type ContextoMatriz = Pick<AnimalReprodutivo, "situacao" | "ultimaTentativa" | "gestacao"> & { emProtocolo: boolean };

export function ListaManejoReprodutivo({ propriedadeId, podeLancar, marcadasIniciais, onPrepararProtocolo }: {
  propriedadeId: number | null;
  podeLancar: boolean;
  marcadasIniciais?: AnimalResumo[];
  onPrepararProtocolo?: (animais: AnimalResumo[]) => void;
}) {
  const [consulta, setConsulta] = useState(lerConsulta);
  const [resultado, setResultado] = useState<{ chave: string; dados: ListarResultado } | null>(null);
  const [reprodutivo, setReprodutivo] = useState<Map<string, ContextoMatriz>>(new Map());
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [erro, setErro] = useState("");
  const [erroContexto, setErroContexto] = useState("");
  const [erroAbertura, setErroAbertura] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [selecionados, setSelecionados] = useState(() => new Map(
    marcadasIniciais?.filter(a => podeLancar && a.propriedade?.id === propriedadeId).map(a => [a.id, a]),
  ));
  const [verGrupo, setVerGrupo] = useState(false);
  const [paginaGrupo, setPaginaGrupo] = useState(1);
  const [abertura, setAbertura] = useState<{ animais: MatrizPartoManejo[]; coletivo: boolean } | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [recibo, setRecibo] = useState<MatrizPartoManejo[]>([]);
  const pedido = useRef<AbortController | null>(null);
  const acionador = useRef<HTMLElement | null>(null);
  const chave = `${propriedadeId}:${revisao}:${JSON.stringify(consulta)}`;
  const dados = resultado?.chave === chave ? resultado.dados : null;
  const podeRegistrar = podeLancar && propriedadeId !== null;

  useEffect(() => {
    const restaurar = () => {
      pedido.current?.abort();
      setAbrindo(false);
      setAbertura(null);
      setPaginaGrupo(1);
      setConsulta(lerConsulta());
    };
    window.addEventListener("popstate", restaurar);
    return () => { pedido.current?.abort(); window.removeEventListener("popstate", restaurar); };
  }, []);
  useEffect(() => {
    if (podeRegistrar) return;
    pedido.current?.abort(); setAbrindo(false); setAbertura(null); setSelecionados(new Map()); setVerGrupo(false); setRecibo([]);
  }, [podeRegistrar]);
  useEffect(() => {
    const controller = new AbortController();
    setErro("");
    void listarAnimais({ ...filtrosApi(consulta), comContexto: true, page: consulta.pagina, pageSize: consulta.porPagina }, propriedadeId, controller.signal)
      .then(r => {
        if (controller.signal.aborted) return;
        const ultima = Math.max(1, Math.ceil(r.total / consulta.porPagina));
        if (consulta.pagina > ultima) { mudar({ pagina: ultima }); return; }
        setResultado({ chave, dados: r });
      })
      .catch(e => { if (!controller.signal.aborted) setErro(e instanceof Error ? e.message : "Não foi possível consultar os animais."); });
    return () => controller.abort();
  }, [chave]);
  useEffect(() => {
    let atual = true;
    setErroContexto("");
    void listarLotes(undefined, propriedadeId).then(r => { if (atual) setLotes(r.filter(l => l.ativo)); }).catch(e => { if (atual) setErroContexto(e instanceof Error ? e.message : "Não foi possível consultar os lotes."); });
    void obterSugestoesVisita(getHojeISO(), {}, propriedadeId ?? undefined)
      .then(dados => {
        if (!atual) return;
        const { animais, emProtocolo } = resumoReprodutivo(dados);
        setReprodutivo(new Map(animais.map(({ animalId, situacao, ultimaTentativa, gestacao }) =>
          [animalId, { situacao, ultimaTentativa, gestacao, emProtocolo: emProtocolo.has(animalId) }])));
      })
      .catch(() => {
        if (!atual) return;
        setReprodutivo(new Map());
        setErroContexto("Não foi possível consultar protocolos, previsões e tentativas.");
      });
    return () => { atual = false; };
  }, [propriedadeId, revisao]);

  function mudar(patch: Partial<Consulta>) {
    pedido.current?.abort(); setAbrindo(false); setErroAbertura("");
    const proxima = { ...consulta, ...patch, pagina: patch.pagina ?? 1 };
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(proxima)) {
      if (v === "") url.searchParams.delete(k); else url.searchParams.set(k, String(v));
    }
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsulta(proxima);
  }
  const edicao = useRascunhoConsulta({ lote: consulta.lote, situacao: consulta.situacao, producao: consulta.producao }, padrao, v => mudar(v));
  const criterios = [
    ...(consulta.lote ? [{ id: "lote", rotulo: `Lote: ${lotes.find(l => l.id === consulta.lote)?.nome ?? "Selecionado"}`, limpar: () => mudar({ lote: "" }) }] : []),
    ...(consulta.situacao ? [{ id: "situacao", rotulo: situacoes[consulta.situacao], limpar: () => mudar({ situacao: "" }) }] : []),
    ...(consulta.producao ? [{ id: "producao", rotulo: producoes[consulta.producao], limpar: () => mudar({ producao: "" }) }] : []),
  ];
  const campoAtual = campoDaOrdem(consulta.ordem);
  const camposVisiveis = (Object.keys(camposOrdenacao) as CampoConsulta[]).filter(campo => campo !== "sitio" || propriedadeId === null || campoAtual === "sitio");
  function mudarOrdem(ordem: OrdemConsulta) {
    setPaginaGrupo(1);
    mudar({ ordem });
  }
  const ordenacao: ControleOrdenacao = {
    campo: campoAtual,
    direcao: direcaoDaOrdem(consulta.ordem),
    campos: camposVisiveis.map(chave => ({ chave, rotulo: camposOrdenacao[chave].rotulo, tipo: camposOrdenacao[chave].tipo })),
    mudar: ({ campo, direcao }) => {
      if (Object.hasOwn(camposOrdenacao, campo)) mudarOrdem(`${campo as CampoConsulta}${direcao === "desc" ? "-desc" : ""}`);
    },
    restaurar: () => mudarOrdem("animal"),
  };
  function situacaoDaMatriz(animal: AnimalResumo) {
    const situacao = animal.contextoCartao?.situacaoReprodutiva ?? reprodutivo.get(animal.id)?.situacao;
    return situacao ? situacoes[situacao as SituacaoReprodutivaFiltro] : undefined;
  }
  function protocoloDaMatriz(animal: AnimalResumo) {
    const contexto = reprodutivo.get(animal.id);
    return contexto ? (contexto.emProtocolo ? "Sim" : "Não") : undefined;
  }
  function tentativaDaMatriz(animal: AnimalResumo) {
    return reprodutivo.get(animal.id)?.ultimaTentativa?.data;
  }
  function previsaoDaMatriz(animal: AnimalResumo) {
    const gestacao = reprodutivo.get(animal.id)?.gestacao;
    return gestacao?.status === "VALIDO" && !gestacao.encerradaEm ? gestacao.previsaoParto : undefined;
  }
  const valoresOrdenacao: Record<CampoConsulta, (animal: AnimalResumo) => string | null | undefined> = {
    animal: a => a.brinco,
    sitio: a => a.propriedade?.nome,
    lote: a => a.lote?.nome,
    situacao: situacaoDaMatriz,
    protocolo: protocoloDaMatriz,
    tentativa: tentativaDaMatriz,
    previsao: previsaoDaMatriz,
  };
  const grupo = [...selecionados.values()];
  const totalGrupo = grupo.length;
  useEffect(() => { if (!totalGrupo) setVerGrupo(false); }, [totalGrupo]);
  const paginaAtualGrupo = Math.min(paginaGrupo, Math.max(1, Math.ceil(totalGrupo / consulta.porPagina)));
  // A lista é ordenada e paginada pelo servidor. O grupo tem os IDs já selecionados
  // em todas as páginas e é ordenado por inteiro antes de paginar localmente.
  const grupoOrdenado = grupo.sort((a, b) => {
    const valorA = valoresOrdenacao[campoAtual](a), valorB = valoresOrdenacao[campoAtual](b);
    const desempate = a.brinco.localeCompare(b.brinco, "pt-BR") || a.id.localeCompare(b.id);
    if (!valorA || !valorB) return valorA ? -1 : valorB ? 1 : desempate;
    const direcao = ordenacao.direcao === "asc" ? 1 : -1;
    return direcao * valorA.localeCompare(valorB, "pt-BR") || desempate;
  });
  const linhas = verGrupo ? grupoOrdenado.slice((paginaAtualGrupo - 1) * consulta.porPagina, paginaAtualGrupo * consulta.porPagina) : dados?.itens ?? [];
  const marcadas = linhas.filter(a => selecionados.has(a.id)).length;
  const fora = grupo.filter(a => {
    const termo = consulta.q.trim().toLocaleLowerCase("pt-BR");
    return (termo && ![a.brinco, a.nome ?? ""].some(v => v.toLocaleLowerCase("pt-BR").includes(termo))) ||
      (consulta.lote && a.lote?.id !== consulta.lote) || (consulta.situacao && a.contextoCartao?.situacaoReprodutiva !== consulta.situacao) ||
      (consulta.producao && a.contextoCartao?.produtivo?.situacaoProdutiva !== consulta.producao);
  }).length;
  function marcar(animais: AnimalResumo[], valor: boolean) {
    setSelecionados(anterior => {
      const proximo = new Map(anterior);
      animais.forEach(a => { if (valor) proximo.set(a.id, a); else proximo.delete(a.id); });
      return proximo;
    });
  }
  function registrarSucessos(ids: string[]) {
    if (!abertura) return;
    const salvas = abertura.animais.filter(a => ids.includes(a.animalId));
    setRecibo(anterior => [...new Map([...anterior, ...salvas].map(a => [a.animalId, a])).values()]);
    setSelecionados(anterior => {
      const restantes = new Map(anterior);
      ids.forEach(id => restantes.delete(id));
      return restantes;
    });
    setRevisao(v => v + 1);
  }
  const lista = useRef<HTMLElement>(null);
  const rolagem = useRef(0);
  function fechar() {
    setAbertura(null);
    requestAnimationFrame(() => {
      if (!lista.current) return;
      const destino = acionador.current?.isConnected ? acionador.current : lista.current;
      destino.focus({ preventScroll: true });
      if (abertura?.coletivo && document.scrollingElement) document.scrollingElement.scrollTop = rolagem.current;
    });
  }
  async function abrir(acao: "parto" | "protocolo", individual?: AnimalResumo) {
    if (propriedadeId === null || !podeRegistrar || abrindo || (!individual && !totalGrupo)) return;
    const controller = new AbortController();
    pedido.current?.abort(); pedido.current = controller;
    acionador.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rolagem.current = document.scrollingElement?.scrollTop ?? 0;
    setErroAbertura("");
    setRecibo([]);
    setAbrindo(true);
    try {
      const escolhidas = individual ? [individual] : grupoOrdenado;
      // Conferir o sítio e os IDs escolhidos, inclusive os que ficaram fora da página atual.
      const conferidas = new Map<string, AnimalResumo>();
      for (let i = 0; i < escolhidas.length; i += 50) {
        const brincos = escolhidas.slice(i, i + 50).map(a => a.brinco);
        const parte = await listarAnimais({ sexo: "F", situacao: "ATIVO", brincos, page: 1, pageSize: 100 }, propriedadeId, controller.signal);
        if (controller.signal.aborted) return;
        for (const a of parte.itens) {
          if (a.propriedade?.id === propriedadeId) conferidas.set(a.id, a);
        }
      }
      const animais = escolhidas.flatMap(a => conferidas.get(a.id) ?? []);
      if (animais.length !== escolhidas.length) {
        if (!individual) setSelecionados(new Map(escolhidas.filter(a => conferidas.has(a.id)).map(a => [a.id, a])));
        throw new Error(mensagemGrupoMudou);
      }
      if (!controller.signal.aborted && animais.length) {
        if (acao === "protocolo") {
          await executarComGuardaNavegacao(() => {
            if (controller.signal.aborted) return;
            onPrepararProtocolo?.(animais);
            abrirPreparacaoIatf(animais.map(a => a.id), propriedadeId);
          });
          return;
        }
        setRecibo([]);
        setAbertura({
          coletivo: !individual,
          animais: animais.map(a => ({ animalId: a.id, brinco: a.brinco, nome: a.nome })),
        });
      }
    } catch (e) {
      if (!controller.signal.aborted) { setErroAbertura(e instanceof Error ? e.message : "Não foi possível conferir o grupo."); setRevisao(v => v + 1); }
    } finally {
      if (!controller.signal.aborted) setAbrindo(false);
    }
  }
  function retirarDaPlanilha(animalId: string) {
    if (!abertura?.coletivo || !abertura.animais.some(a => a.animalId === animalId)) return;
    const marcada = selecionados.get(animalId);
    if (marcada) marcar([marcada], false);
    const animais = abertura.animais.filter(a => a.animalId !== animalId);
    if (animais.length) setAbertura({ coletivo: true, animais });
    else fechar();
  }
  // A barra de seleção abre a página mesmo com uma só matriz. O comando da linha é individual.
  const registro = abertura && podeRegistrar && propriedadeId !== null
    ? { propriedadeId, animais: abertura.animais, onFechar: fechar, onSalvo: registrarSucessos }
    : null;
  return <>
    <section ref={lista} tabIndex={-1} hidden={abertura?.coletivo} aria-label="Animais e acompanhamentos" className="repro-lista-matrizes space-y-4">
    {recibo.length > 0 && <section aria-label="Partos registrados" className="rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center justify-between gap-2"><strong role="status">{recibo.length} {recibo.length === 1 ? "parto registrado" : "partos registrados"}</strong><Button secondary onClick={() => setRecibo([])}>Dispensar recibo</Button></div>
      <ul className="space-y-1">{recibo.map(a => <li key={a.animalId} className="flex flex-wrap items-center gap-2"><IdentificacaoReproducao id={a.animalId} brinco={a.brinco} nome={a.nome} sitio={propriedadeId ?? undefined}/><LinkReproducao href={`/pecuaria/rebanho/animais/${encodeURIComponent(a.animalId)}#producao`} sitio={propriedadeId ?? undefined}>Ver produção</LinkReproducao></li>)}</ul>
    </section>}
    <Panel className="overflow-hidden">
      <BarraConsulta
        criterios={criterios} edicaoFiltros={edicao} onLimpar={() => mudar(padrao)} ordenacao={ordenacao} adicionais={<>
        <CampoFiltro rotulo="Lote"><SelectCampo aria-label="Filtrar lote" value={edicao.rascunho.lote} onValueChange={v => edicao.editar("lote", v)}><option value="">Todos os lotes</option>{lotes.map(l => <option value={l.id} key={l.id}>{l.nome}</option>)}</SelectCampo></CampoFiltro>
        <CampoFiltro rotulo="Situação reprodutiva"><SelectCampo aria-label="Filtrar situação reprodutiva" value={edicao.rascunho.situacao} onValueChange={v => edicao.editar("situacao",v as Filtros["situacao"])}><option value="">Todas as situações</option>{Object.entries(situacoes).map(([v,r]) => <option key={v} value={v}>{r}</option>)}</SelectCampo></CampoFiltro>
        <CampoFiltro rotulo="Situação produtiva"><SelectCampo aria-label="Filtrar situação produtiva" value={edicao.rascunho.producao} onValueChange={v => edicao.editar("producao",v as Filtros["producao"])}><option value="">Todas as situações</option>{Object.entries(producoes).map(([v,r]) => <option key={v} value={v}>{r}</option>)}</SelectCampo></CampoFiltro>
      </>}>
        <BuscaLista rotulo="Buscar animal" placeholder="Brinco ou nome" valor={consulta.q} maxLength={120} onChange={q => mudar({ q })}/>
      </BarraConsulta>
      {podeRegistrar && totalGrupo > 0 && (
        <div className="repro-acoes-grupo flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
          <strong role="status" className="mr-auto">
            {totalGrupo} {totalGrupo === 1 ? "marcada" : "marcadas"}{fora ? ` · ${fora} fora do filtro` : ""}
          </strong>
          <Button secondary aria-pressed={verGrupo} disabled={abrindo} onClick={() => { setVerGrupo(v => !v); setPaginaGrupo(1); }}>
            {verGrupo ? "Ver lista" : "Ver grupo"}
          </Button>
          <Button secondary disabled={abrindo} onClick={() => void abrir("protocolo")}>Começar protocolo</Button>
          <Button disabled={abrindo} onClick={() => void abrir("parto")}><Plus size={16} aria-hidden/>Parto</Button>
        </div>
      )}
      {abrindo && <span className="sr-only" role="status">Conferindo animais…</span>}
      {propriedadeId === null && podeLancar && <p className="p-3 text-sm text-muted-foreground">Selecione um sítio para programar protocolos ou lançar partos.</p>}
      {erroAbertura && <ErrorBox erro={erroAbertura}/>}
      {erroContexto && <ErrorBox erro={erroContexto}/>}
      {erro && <div className="p-3"><ErrorBox erro={erro}/><Button secondary onClick={() => setRevisao(v => v + 1)}>Atualizar consulta</Button></div>}
      {!dados && !verGrupo && !erro ? <EsqueletoTabela label="Carregando animais"/> : (dados || verGrupo) && <>
        <TabelaFinanceira<AnimalResumo> rotulo="Fêmeas ativas" ordenacao={ordenacao} itens={linhas} chaveDe={a => a.id} colunas={[
          ...(podeRegistrar ? [{
            chave: "marcar", titulo: "", acoes: true, larguraMinima: 48, alinhamento: "centro" as const,
            cabecalho: <label className="repro-selecao">
              <Checkbox className={estiloSelecao} aria-label="Marcar animais da página"
                checked={marcadas > 0 && marcadas === linhas.length ? true : marcadas ? "indeterminate" : false}
                disabled={abrindo || !linhas.length} onCheckedChange={v => marcar(linhas, v === true)}/>
              <span className="sr-only" aria-hidden>Marcar animais da página</span>
            </label>,
            celula: (a: AnimalResumo) => <label className="repro-selecao">
              <Checkbox className={estiloSelecao} aria-label={`Marcar ${a.brinco}`}
                disabled={abrindo} checked={selecionados.has(a.id)} onCheckedChange={v => marcar([a], v === true)}/>
            </label>
          }] : []),
          { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 114, celula: a => <IdentificacaoReproducao id={a.id} brinco={a.brinco} nome={a.nome} sitio={a.propriedade?.id ?? propriedadeId ?? undefined}/> },
          ...(propriedadeId === null ? [{ chave: "sitio", titulo: "Sítio", celula: (a: AnimalResumo) => a.propriedade?.nome ?? "—" }] : []),
          { chave: "lote", titulo: "Lote", larguraMinima: 106, celula: a => a.lote?.nome ?? "—" },
          { chave: "situacao", titulo: "Situação reprodutiva", larguraMinima: 152, celula: a => situacaoDaMatriz(a) ?? "Desconhecida" },
          { chave: "protocolo", titulo: "Em protocolo", larguraMinima: 108, celula: a => protocoloDaMatriz(a) ?? "—" },
          { chave: "tentativa", titulo: "Tentativa", larguraMinima: 112, celula: a => { const data = tentativaDaMatriz(a); return data ? formatBRDateISO(data) : "—"; } },
          { chave: "previsao", titulo: "Parto previsto", larguraMinima: 122, celula: a => { const data = previsaoDaMatriz(a); return data ? formatBRDateISO(data) : "—"; } },
          ...(podeRegistrar ? [{ chave: "lancar", titulo: "Ação", larguraMinima: 148, acoes: true, celula: (a: AnimalResumo) => <Button secondary aria-label={`Registrar parto de ${a.brinco}`} disabled={abrindo} onClick={() => void abrir("parto", a)}>Lançar parto</Button> }] : []),
        ]} vazio="Nenhum animal corresponde à consulta."/>
        <Paginacao paginaAtual={verGrupo ? paginaAtualGrupo : consulta.pagina} totalPaginas={Math.ceil((verGrupo ? totalGrupo : dados?.total ?? 0)/consulta.porPagina)} totalItens={verGrupo ? totalGrupo : dados?.total ?? 0} itensPorPagina={consulta.porPagina} onPaginaChange={pagina => verGrupo ? setPaginaGrupo(pagina) : mudar({ pagina })} opcoesPorPagina={tamanhos} onItensPorPaginaChange={porPagina => { setPaginaGrupo(1); mudar({ porPagina }); }} rotulo="animais" idSelect="pagina-animais-reproducao"/>
      </>}
    </Panel>
    </section>
    {registro && (abertura?.coletivo
      ? <PlanilhaPartoColetivo {...registro} onRetirar={retirarDaPlanilha}/>
      : <ModalPartoManejo {...registro}/>)}
  </>;
}
