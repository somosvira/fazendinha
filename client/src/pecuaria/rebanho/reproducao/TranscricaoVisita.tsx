import { nomeExame, camposExameParaExibicao } from "../sanidade/nomeExame";
import { CampoResponsavel, nomeResponsavel, responsavelDoRegistro, type Responsavel, podeEscolherResponsavel } from "../components/CampoResponsavel";
import { AvaliacaoContextualVisita, limparCamposContextuais } from "./AvaliacaoContextualVisita";
import { PreviaAvaliacaoContextual } from "./PreviaAvaliacaoContextual";
import type { PreviaAvaliacaoContextual as PreviaContextual } from "./avaliacao-contextual-api";
import { DatePicker } from "../../../components/DatePicker";
import {ListaAnimaisVisita} from "./ListaAnimaisVisita";
import { ListChecks, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button as BotaoInterface } from "@/components/ui/button";
import { FiltrosAtendimentoVisita } from "./FiltrosAtendimentoVisita";
import "./visitas-fluxo.css";
import { nomeAtividadeVisita, lotesAtividadeVisita,origemAtividadeVisita } from "./apresentacao-visita";
import { enumerados } from "./EditorSelecaoVisita";
import { motivosComunsFolha } from "./folha-regras";
import { CampoDataIatf } from "./CampoDataIatf";
import { CamposResultadoExame } from "../sanidade/CamposExame";
import type { TipoExame } from "../sanidade/CadastrosSanitarios";
import { CamposAvaliacao } from "./CamposAvaliacao";
import { CamposAptidao, rotulosAptidaoExame } from "./CamposAptidao";
import { RegularizarOrigem, consumoMantidoUltimaAnulacao } from "./RegularizarOrigem";
import type { TentativaInput } from "./api";
import { AlertasSanitarios } from "./AlertasSanitarios";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  dataBR,
  ErrorBox,
  Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import {
  classeInput, PainelCadastro,
} from "../../../financeiro/PainelCadastro";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { FormAplicacaoServico } from "../sanidade/FormAplicacaoServico";
import { FormFatoSanitario } from "../sanidade/FormFatoSanitario";
import { reqV4, type PainelReprodutivo } from "./api";
import {
  confirmarVisita,
  obterVisita,
  listarParticipantesVisita, obterParticipanteVisita, type PaginaParticipantesVisita,
  salvarRascunhoVisita,
  obterSugestoesVisita,
  type SugestoesVisita,
  type SugestaoTarefa,
  type Visita,
  type AtividadeVisita,
  type RascunhoVisita,
  type ParticipanteVisita,
} from "./visitas-api";
import {
  filtrarParticipantes,
  pendenciaRascunho,
  motivosParticipante,
} from "./visitas-regras";
import { RebanhoApiError } from "../api";
import {
  dadosConfirmacaoVisita,
  ehAvaliacaoTarefa,
  pendenciaAvaliacaoTarefa,
  rotulosCondutaAvaliacao,
  resultadoPrincipalVisita,
} from "./visitas-transcricao";
import { Iatf } from "./Iatf";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { FormReproducao } from "./FormReproducao";
import { ContextoInlineVisita, colunasContextoVisita } from "./ContextoTabelaVisita";
import { Empty } from "@/financeiro/financeiro-ui";
import { EsqueletoFormulario } from "../../../components/Esqueleto";
import { SelectCampo } from "@/financeiro/SelectCampo";
type PreviaContextualVisita =
  | ({ estado: "CONFERIDA" } & PreviaContextual)
  | { estado: "DADOS_PENDENTES"; erro: string };
type PreviaVisita = {
  fingerprint: string;
  participantes: Array<{
    participanteId: string;
    animalId: string;
    alteracoes: string[];
    avaliacaoContextual?: PreviaContextualVisita;
  }>;
  total?: number;
  pagina?: number;
  porPagina?: number;
  totalComAlteracoes?: number;
  execucaoProtocolos?: {
    estado: "CONFERIDA" | "DADOS_PENDENTES";
    erro?: string;
    consumos?: Array<{
      produtoNome?: string;
      quantidade?: string;
      unidade?: string;
    }>;
    avaliacoes?: Array<
      PreviaContextual & { tarefaId: string; animalId: string }
    >;
    totalConsumos?: number;
    paginaConsumos?: number;
    porPaginaConsumos?: number;
  } | null;
};

export function Transcricao({
  visita,
  atividade: atividadeOriginal,
  podeLancar,
  podeRegularizar = podeLancar,
  onMudou,
  registrarGuardaSaida,
}: {
  visita: Visita;
  atividade: AtividadeVisita;
  podeLancar: boolean;
  podeRegularizar?: boolean;
  onMudou: () => Promise<void>;
  registrarGuardaSaida?: (guarda: (() => Promise<boolean>) | null) => void;
}) {
  const [cacheParticipantes, setCacheParticipantes] = useState<Record<string, ParticipanteVisita>>(() => Object.fromEntries(atividadeOriginal.participantes.map(p => [p.id, p])));
  const atividade = useMemo(() => ({...atividadeOriginal, participantes: atividadeOriginal.totais ? Object.values(cacheParticipantes).sort((a,b)=>a.ordem-b.ordem) : atividadeOriginal.participantes}), [atividadeOriginal, cacheParticipantes]);
  const paginada = !!atividadeOriginal.totais;
  const [paginaParticipantes, setPaginaParticipantes] = useState<PaginaParticipantesVisita | null>(null);
  const [consultandoParticipantes, setConsultandoParticipantes] = useState(false);
  const [revisaoParticipantes, setRevisaoParticipantes] = useState(0);
  const totalParticipantes = atividadeOriginal.totais?.totalParticipantes ?? atividade.participantes.length;
  const integrarParticipantes = (itens: ParticipanteVisita[]) => setCacheParticipantes(atual => ({...atual,...Object.fromEntries(itens.map(p=>[p.id,p]))}));
  const [tiposExame, setTiposExame] = useState<TipoExame[]>([]);
  useEffect(() => {
    let ativo = true;
    if (atividade.tipo === "AVALIACAO_REPRODUTIVA" || atividade.tipo === "TAREFA_IATF") reqV4<TipoExame[]>("/reproducao/tipos-exame?incluirInativos=true", undefined, "GET", visita.propriedadeId).then(t => { if (ativo) setTiposExame(t); }).catch(e => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [atividade.tipo, visita.propriedadeId]);
  const [cienciaAlteracoes, setCienciaAlteracoes] = useState(false);
  const [alteracoes, setAlteracoes] = useState<
    Array<{ participanteId: string; animalId: string; alteracoes: string[] }>
  >([]);
  const [previaConferencia, setPreviaConferencia] = useState<PreviaVisita | null>(null);
  const [recibo, setRecibo] = useState<(PaginaParticipantesVisita & {chave:string}) | null>(null);
  async function paginarRecibo(pagina:number) { if(!recibo)return;setOcupado(true);try{const p=await reqV4<PaginaParticipantesVisita>(`/visitas/${visita.id}/atividades/${atividade.id}/confirmacoes/${recibo.chave}?pagina=${pagina}&porPagina=10`,undefined,"GET",visita.propriedadeId);setRecibo({...p,chave:recibo.chave});}catch(e){setErro(e instanceof Error?e.message:String(e));}finally{setOcupado(false);}}
  const [idsPrevia, setIdsPrevia] = useState<string[]>([]);
  async function consultarPrevia(ids: string[], pagina = 1, paginaConsumos = 1): Promise<PreviaVisita> {
    const query = new URLSearchParams({ propriedadeId: String(visita.propriedadeId), pagina: String(pagina), porPagina: "10", paginaConsumos: String(paginaConsumos) });
    ids.forEach(id => query.append("participanteId", id));
    return reqV4<PreviaVisita>(`/visitas/${visita.id}/atividades/${atividade.id}/previa?${query}`, undefined, "GET", visita.propriedadeId);
  }
  async function paginarPrevia(pagina: number, paginaConsumos = previaConferencia?.execucaoProtocolos?.paginaConsumos ?? 1) {
    setOcupado(true);
    try {
      const previa = await consultarPrevia(idsPrevia, pagina, paginaConsumos);
      const mesma = previa.fingerprint === previaConferencia?.fingerprint;
      if (!mesma) { setCienciaAlteracoes(false); setErro("O contexto mudou. Confira novamente a prévia antes de confirmar."); }
      setPreviaConferencia(previa);
      setAlteracoes(previa.participantes.filter(p => p.alteracoes.length));
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setOcupado(false); }
  }
  const [painel, setPainel] = useState<PainelReprodutivo | null>(null);
  const [sugestoes, setSugestoes] = useState<SugestoesVisita | null>(null);
  const sugestoesAtuais = useRef<SugestoesVisita | null>(null);
  useEffect(() => {
    Promise.all([
      reqV4<PainelReprodutivo>(`/reproducao?propriedadeId=${visita.propriedadeId}`, undefined, "GET", visita.propriedadeId),
      obterSugestoesVisita(visita.data.slice(0, 10), {}, visita.propriedadeId),
    ])
      .then(([p, s]) => {
        setPainel(p);
        setSugestoes(s);
        sugestoesAtuais.current = s;
      })
      .catch((e) => setErro(e.message));
  }, [visita.data, visita.propriedadeId]);
  const [rascunhos, setRascunhos] = useState<Record<string, RascunhoVisita>>(
    () =>
      Object.fromEntries(
        atividade.participantes.map((p) => [p.id, p.rascunho ?? {}]),
      ),
  );
  const [selecionados, setSelecionados] = useState<string[]>([]);
  // Escolha do responsável em andamento (ex.: "Pessoa de fora" antes de digitar o nome); o rascunho guarda só nome e vínculo.
  const [responsaveisEmEdicao, setResponsaveisEmEdicao] = useState<Record<string, Responsavel>>({});
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [revisao, setRevisao] = useState<string[]>([]);
  const [paginaRevisao, setPaginaRevisao] = useState(1);
  useEffect(() => setPaginaRevisao(1), [revisao]);
  const [focoPendencia, setFocoPendencia] = useState<string | null>(null);
  const [confirmadosLocais, setConfirmadosLocais] = useState<string[]>([]);
  const [programarIatf, setProgramarIatf] = useState(false);
  const [avisoConfirmacao, setAvisoConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const prefixo = `atividade-${atividade.id}-`;
  const [q, setQ] = useState(
    () => new URLSearchParams(window.location.search).get(prefixo + "q") ?? "",
  );
  const [status, setStatus] = useState(
    () =>
      new URLSearchParams(window.location.search).get(prefixo + "status") ?? "",
  );
  const [motivos, setMotivos] = useState<string[]>(() =>
    new URLSearchParams(window.location.search).getAll(prefixo + "motivo"),
  );
  const [pagina, setPagina] = useState(1);
  useEffect(() => {
    if (!paginada) return;
    let vivo = true; setConsultandoParticipantes(true); setErro(null);
    listarParticipantesVisita(visita.id, atividade.id, visita.propriedadeId, {pagina,busca:q,status,motivos}).then(p => {
      if(!vivo)return; integrarParticipantes(p.itens); setPaginaParticipantes(p); if(p.pagina!==pagina)setPagina(p.pagina);
    }).catch(e=>{if(vivo)setErro(e instanceof Error?e.message:String(e));}).finally(()=>{if(vivo)setConsultandoParticipantes(false);});
    return ()=>{vivo=false;};
  }, [paginada, visita.id, visita.propriedadeId, atividadeOriginal, pagina, q, status, motivos, revisaoParticipantes]);
  const livre=origemAtividadeVisita(atividade)==="livre";
  const [individual,setIndividual]=useState<string|null>(()=>new URLSearchParams(window.location.search).get(prefixo+"animal"));
  const avaliacaoIndividual = livre && atividade.tipo === "AVALIACAO_REPRODUTIVA";
  const fechandoIndividual = useRef(false);
  const [validarAtendimento, setValidarAtendimento] = useState(false);
  const [erroAnimal, setErroAnimal] = useState<string | null>(null);
  const animalCarregado = !!(individual && cacheParticipantes[individual]);
  useEffect(() => {
    setErroAnimal(null);
    if (!paginada || !individual || animalCarregado) return;
    let vigente = true;
    obterParticipanteVisita(visita.id, individual, visita.propriedadeId)
      .then(p => {
        if (vigente) integrarParticipantes([p]);
      })
      .catch(e => {
        if (!vigente) return;
        const mensagem = e instanceof Error ? e.message : String(e);
        setErroAnimal(mensagem);
        if (!avaliacaoIndividual) setErro(mensagem);
      });
    return () => { vigente = false; };
  }, [individual, paginada, visita.id, visita.propriedadeId, animalCarregado, avaliacaoIndividual]);
  const retornoIndividual=useRef<{scroll:number;rotulo:string}|null>(null);
  const abrirIndividual=(id:string)=>{
    const p=atividade.participantes.find(p=>p.id===id);if(!p)return;
    retornoIndividual.current={scroll:window.scrollY,rotulo:`Abrir atendimento de ${p.snapshot.brinco??p.ordem}${p.snapshot.nome?` · ${p.snapshot.nome}`:""}`};
    setValidarAtendimento(false);setErro(null);setIndividual(id);setRevisao([]);setDetalheId(null);
    const url=new URL(window.location.href);url.searchParams.set(prefixo+"animal",id);window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
    if (!avaliacaoIndividual) requestAnimationFrame(()=>document.querySelector(`[data-ancora="linha-${id}"]`)?.querySelector<HTMLElement>("input,select,button")?.focus());
  };
  async function voltarListaIndividual(){
    if (fechandoIndividual.current) return;
    fechandoIndividual.current = true;
    try {
      if (guardaAtual.current && !(await guardaAtual.current())) return;
    } finally {
      fechandoIndividual.current = false;
    }
    if (avaliacaoIndividual) { setValidarAtendimento(false); setErro(null); }
    setIndividual(null);setPreparar(null);setDetalheId(null);setRevisao([]);
    const url=new URL(window.location.href);url.searchParams.delete(prefixo+"animal");window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
    requestAnimationFrame(()=>{const retorno=retornoIndividual.current;if(!retorno)return;const botao=Array.from(document.getElementById(`lista-livre-${atividade.id}`)?.querySelectorAll<HTMLButtonElement>("button")??[]).find(b=>b.getAttribute("aria-label")===retorno.rotulo);botao?.focus({preventScroll:true});window.scrollTo({top:retorno.scroll});});
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    for (const [k, v] of [
      ["q", q],
      ["status", status],
    ])
      v
        ? url.searchParams.set(prefixo + k, v)
        : url.searchParams.delete(prefixo + k);
    url.searchParams.delete(prefixo + "motivo");
    motivos.forEach((m) => url.searchParams.append(prefixo + "motivo", m));
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
  }, [prefixo, q, status, motivos]);
  useEffect(() => {
    const pop = () => {
      const p = new URLSearchParams(window.location.search);
      setQ(p.get(prefixo + "q") ?? "");
      setStatus(p.get(prefixo + "status") ?? "");
      setMotivos(p.getAll(prefixo + "motivo"));
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [prefixo]);
  const envioPendente = useRef<{
    payload: string;
    input: Parameters<typeof confirmarVisita>[2];
  } | null>(null);
  const conciliadoRemoto = (esperado: { participanteId: string; status?: string; motivo?: string }, remoto: ParticipanteVisita | undefined) => {
    if (!remoto) return false;
    const status = esperado.status ?? "CONFIRMADO";
    if (status === "ADIADO" || status === "NAO_ATENDIDO")
      return remoto.status === status && remoto.motivo === esperado.motivo;
    return remoto.status === "CONFIRMADO" || !!remoto.fatoId;
  };
  const [preparar, setPreparar] = useState<ParticipanteVisita | null>(null);
  const rascunhosAtuais = useRef(rascunhos);
  const versoes = useRef<Record<string, number>>(Object.fromEntries(atividade.participantes.map(p => [p.id, p.versaoRascunho ?? 0])));
  const conflitos = useRef(new Set<string>());
  const gravações = useRef<Record<string, Promise<unknown>>>({});
  const rascunhosSujos = useRef(new Set<string>());
  const guardaAtual = useRef<() => Promise<boolean>>(async () => true);
  const guardaEstavel = useCallback(() => guardaAtual.current(), []);
  useEffect(() => {
    registrarGuardaSaida?.(guardaEstavel);
    return () => registrarGuardaSaida?.(null);
  }, [registrarGuardaSaida, guardaEstavel]);
  useEffect(() => {
    const protegerRascunho = (evento: BeforeUnloadEvent) => {
      if (!rascunhosSujos.current.size && !Object.keys(gravações.current).length && !envioPendente.current && !ocupado) return;
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", protegerRascunho);
    return () => window.removeEventListener("beforeunload", protegerRascunho);
  }, [ocupado]);
  useEffect(() => {
    for (const p of atividade.participantes) {
      if (conflitos.current.has(p.id)) continue;
      const remoto = p.rascunho ?? {};
      if (rascunhosSujos.current.has(p.id)) {
        if (JSON.stringify(rascunhosAtuais.current[p.id] ?? {}) !== JSON.stringify(remoto)) continue;
        rascunhosSujos.current.delete(p.id);
      }
      if (!gravações.current[p.id]) {
        rascunhosAtuais.current[p.id] = remoto;
        versoes.current[p.id] = p.versaoRascunho ?? 0;
      }
    }
    setRascunhos({ ...rascunhosAtuais.current });
  }, [atividade.participantes]);
  const [tarefaPreparada, setTarefaPreparada] = useState<SugestaoTarefa | null>(null);
  const [carregandoTarefa, setCarregandoTarefa] = useState(false);
  useEffect(() => {
    let atual = true;
    setTarefaPreparada(null);
    if (!preparar || (!preparar.tarefaIatfId && !preparar.tarefaSanitariaId)) { setCarregandoTarefa(false); return; }
    setCarregandoTarefa(true);
    setErro(null);
    const participante = preparar;
    reqV4<{ origem: "REPRODUTIVA" | "SANITARIA"; tarefa: SugestaoTarefa }>(
      `/visitas/${visita.id}/participantes/${participante.id}/tarefa`, undefined, "GET", visita.propriedadeId,
    ).then(resultado => {
      if (atual) setTarefaPreparada(resultado.tarefa);
    }).catch(e => {
      if (!atual) return;
      const preservada = e instanceof RebanhoApiError && e.status < 500 ? null
        : participante.snapshot.tarefaPlanejada?.tarefa
          ?? sugestoesAtuais.current?.tarefasIatf.find(t => t.id === participante.tarefaIatfId)
          ?? sugestoesAtuais.current?.tarefasSanitarias.find(t => t.id === participante.tarefaSanitariaId);
      if (preservada) setTarefaPreparada(preservada);
      else setPreparar(null);
      setErro(`${e instanceof Error ? e.message : String(e)}${preservada
        ? " Os parâmetros preservados na preparação estão disponíveis para revisão." : " Não foi possível carregar o procedimento desta tarefa. Tente abrir novamente."}`);
    }).finally(() => { if (atual) setCarregandoTarefa(false); });
    return () => { atual = false; };
  }, [preparar, atividade.tipo, visita.id, visita.propriedadeId]);
  async function guardarProcedimento(dados: { data?: string; [campo: string]: unknown }) {
    if (!preparar) return;
    const p = preparar;
    const anterior = rascunhosAtuais.current[p.id];
    const mudouData = atividade.tipo === "TAREFA_IATF" && dados.data && anterior?.realizadaEm?.slice(0, 10) !== dados.data;
    rascunhosAtuais.current[p.id] = {
      ...anterior,
      ...(mudouData ? { realizadaEm: dados.data, cienciaRecalendarioLegado: false } : {}),
      dados: {
        ...(atividade.contexto?.finalidade === "APTIDAO_REPRODUTIVA" ? { retornoEm: anterior?.dados?.retornoEm } : {}),
        ...(p.tarefaSanitariaId ? { desvio: anterior?.dados?.desvio } : {}),
        ...dados,
      },
      status: "CONFIRMADO",
    };
    rascunhosSujos.current.add(p.id);
    setRascunhos({ ...rascunhosAtuais.current });
    if (!(await persistir(p))) throw new Error("Não foi possível salvar o procedimento. Revise o rascunho.");
  }
  const confirmado = (p: ParticipanteVisita) => p.status === "CONFIRMADO" || confirmadosLocais.includes(p.id);
  const selecionadosPendentes = selecionados.filter(id => {
    const p = atividade.participantes.find(item => item.id === id);
    return p && !confirmado(p);
  });
  const indicadosIatf = atividade.participantes.filter(p => confirmado(p) && !p.regularizacaoPendente &&
    (ehAvaliacaoTarefa(p) ? (rascunhos[p.id]?.dados?.conduta ?? p.rascunho?.dados?.conduta) : (rascunhos[p.id]?.conduta ?? p.rascunho?.conduta)) === "IATF");
  const selecionado=atividade.participantes.find(p=>p.id===individual);
  const itensListaLivre=paginada ? paginaParticipantes?.itens ?? [] : filtrarParticipantes(atividade.participantes,{q:"",status,motivos});
  const itens = livre&&selecionado?atividade.participantes.filter(p=>p.animalId===selecionado.animalId):paginada ? (paginaParticipantes?.itens ?? []).map(p=>cacheParticipantes[p.id]??p) : filtrarParticipantes(atividade.participantes,{q,status,motivos});
  const itensPagina = livre ? selecionado ? itens : [] : paginada ? (paginaParticipantes?.itens ?? []).map(p => cacheParticipantes[p.id] ?? p) : itens.slice((pagina - 1) * 10, pagina * 10);
  useEffect(() => { setPagina(1); }, [q, status, motivos]);
  useEffect(() => {
    if (!focoPendencia) return;
    const indice = itens.findIndex(p => p.id === focoPendencia);
    const paginaAlvo = indice >= 0 ? Math.floor(indice / 10) + 1 : pagina;
    if (!paginada && paginaAlvo !== pagina) { setPagina(paginaAlvo); return; }
    const linha = document.querySelector(`[data-ancora="linha-${focoPendencia}"]`);
    linha?.querySelector<HTMLSelectElement>("select")?.focus();
    setFocoPendencia(null);
  }, [focoPendencia, pagina, itens]);
  function paginacaoAtendimento() {
    if(livre)return null;
    const total = paginada ? paginaParticipantes?.total ?? 0 : itens.length;
    const paginas = Math.max(1, Math.ceil(total / 10));
    return <nav aria-label="Paginação dos participantes" className="visita-paginacao">
      <span>{total ? (pagina - 1) * 10 + 1 : 0}–{Math.min(pagina * 10, total)} de {total} participantes filtrados · 10 por página</span>
      <div className="flex items-center gap-2"><Button secondary disabled={pagina <= 1} onClick={() => setPagina(p => Math.max(1, p - 1))}>Anterior</Button><span>Página {pagina} de {paginas}</span><Button secondary disabled={pagina >= paginas} onClick={() => setPagina(p => Math.min(paginas, p + 1))}>Próxima</Button></div>
    </nav>;
  }
  async function selecionarPendentes() {
    if(ocupado)return; setOcupado(true); setErro(null);
    try {
      const carregados:ParticipanteVisita[]=[]; let proxima=1;
      do {
        const p=await listarParticipantesVisita(visita.id,atividade.id,visita.propriedadeId,{pagina:proxima,busca:q,status:"PENDENTE",motivos});
        carregados.push(...p.itens); if(p.pagina*10>=p.total || carregados.length>=100)break; proxima++;
      } while(proxima<=10);
      integrarParticipantes(carregados);
      setSelecionados(atual=>[...new Set([...atual,...carregados.filter(p=>!p.regularizacaoPendente).map(p=>p.id)])].slice(0,100));
      setAvisoConfirmacao("Seleção explícita carregou até 100 participantes pendentes. Confira os rascunhos antes de confirmar.");
    } catch(e) {setErro(e instanceof Error?e.message:String(e));} finally {setOcupado(false);}
  }
  const motivosDisponiveis = Array.from(
    new Set(atividade.participantes.flatMap(motivosParticipante)),
  );
  const atualizar = <K extends keyof RascunhoVisita,>(
    p: ParticipanteVisita,
    campo: K,
    valor: RascunhoVisita[K],
  ) => {
    rascunhosAtuais.current[p.id] = { ...rascunhosAtuais.current[p.id], ...(["conduta", "participanteIatfId", "inicioEfetivo"].includes(campo) ? { cienciaSanitaria: false } : {}), [campo]: valor };
    rascunhosSujos.current.add(p.id);
    setRascunhos({ ...rascunhosAtuais.current });
    setAvisos((r) => ({ ...r, [p.id]: "Alterações não salvas" }));
  };
  function atualizarDados(p: ParticipanteVisita, mudanca: Record<string, unknown>) {
    rascunhosAtuais.current[p.id] = { ...rascunhosAtuais.current[p.id], dados: { ...(rascunhosAtuais.current[p.id]?.dados ?? {}), ...("conduta" in mudanca ? { cienciaSanitaria: false } : {}), ...mudanca }, status: "CONFIRMADO" };
    rascunhosSujos.current.add(p.id);
    setRascunhos({ ...rascunhosAtuais.current });
    setAvisos(a => ({ ...a, [p.id]: "Alterações não salvas" }));
  }
  function mudarContextualVisita(
    p: ParticipanteVisita,
    patch: Partial<RascunhoVisita>,
    procedimento = false,
  ) {
    const atual = rascunhosAtuais.current[p.id] ?? {};
    const clinicos = limparCamposContextuais({
      ...(procedimento ? (atual.dados ?? {}) : atual),
      ...patch,
    });
    rascunhosAtuais.current[p.id] = procedimento
      ? { ...atual, dados: clinicos, status: "CONFIRMADO" }
      : { ...clinicos, status: "CONFIRMADO" };
    rascunhosSujos.current.add(p.id);
    setRascunhos({ ...rascunhosAtuais.current });
    setAvisos((v) => ({ ...v, [p.id]: "Alterações não salvas" }));
    setPreviaConferencia(null);
  }
  async function persistir(p: ParticipanteVisita) {
    if (!rascunhosSujos.current.has(p.id) && !gravações.current[p.id]) return true;
    const anterior = gravações.current[p.id] ?? Promise.resolve();
    const proxima = anterior
      .catch(() => {})
      .then(async () => {
        if (!rascunhosSujos.current.has(p.id)) return;
        if (conflitos.current.has(p.id)) throw new Error("Rascunho alterado em outra sessão. Reabra a visita para revisar antes de salvar.");
        const snapshot = { ...rascunhosAtuais.current[p.id] };
        try {
          const salvo = await salvarRascunhoVisita(visita.id, p.id, visita.propriedadeId,
            snapshot, versoes.current[p.id] ?? 0);
          versoes.current[p.id] = salvo?.versaoRascunho ?? (versoes.current[p.id] ?? 0) + 1;
          if(paginada)integrarParticipantes([{...p,...salvo,rascunho:snapshot,versaoRascunho:versoes.current[p.id]}]);
          if (JSON.stringify(rascunhosAtuais.current[p.id] ?? {}) === JSON.stringify(snapshot)) rascunhosSujos.current.delete(p.id);
        } catch (e) {
          if (e instanceof RebanhoApiError && e.status === 409) conflitos.current.add(p.id);
          else {
            // A escrita pode ter sido aceita mesmo que a resposta não tenha chegado.
            const remoto = paginada ? await obterParticipanteVisita(visita.id,p.id,visita.propriedadeId) : (await obterVisita(visita.id)).atividades.flatMap(a => a.participantes).find(item => item.id === p.id);
            if (remoto && JSON.stringify(remoto.rascunho ?? {}) === JSON.stringify(snapshot)) {
              versoes.current[p.id] = remoto.versaoRascunho ?? versoes.current[p.id] ?? 0;
              if (JSON.stringify(rascunhosAtuais.current[p.id] ?? {}) === JSON.stringify(snapshot)) rascunhosSujos.current.delete(p.id);
              return;
            }
          }
          throw e;
        }
      });
    gravações.current[p.id] = proxima;
    try {
      await proxima;
      setAvisos((a) => ({ ...a, [p.id]: "Rascunho salvo" }));
      return true;
    } catch (e) {
      setAvisos((a) => ({
        ...a,
        [p.id]: e instanceof Error ? e.message : String(e),
      }));
      return false;
    } finally {
      if (gravações.current[p.id] === proxima) delete gravações.current[p.id];
    }
  }
  guardaAtual.current = async () => {
    if (ocupado) return false;
    let idsJaConciliados = new Set<string>();
    if (envioPendente.current) {
      try {
        const itensPendentes = envioPendente.current.input.itens;
        const confirmada = paginada ? (await reqV4<{total:number}>(`/visitas/${visita.id}/atividades/${atividade.id}/confirmacoes/${envioPendente.current.input.chave}?pagina=1&porPagina=10`,undefined,"GET",visita.propriedadeId)).total === itensPendentes.length : await obterVisita(visita.id).then(v=>itensPendentes.every(item=>conciliadoRemoto(item,v.atividades.flatMap(a=>a.participantes).find(p=>p.id===item.participanteId))));
        if (!confirmada) {
          setErro("Há uma confirmação sem resposta. A visita foi consultada e a confirmação precisa ser retomada nesta atividade antes de sair.");
          return false;
        }
        idsJaConciliados = new Set(itensPendentes.map(item => item.participanteId));
        for (const item of itensPendentes) {
          const p = atividade.participantes.find(participante => participante.id === item.participanteId);
          if (p) {
            rascunhosAtuais.current[p.id] = { ...rascunhosAtuais.current[p.id], status: item.status ?? "CONFIRMADO" };
            rascunhosSujos.current.delete(p.id);
          }
        }
        setRascunhos({ ...rascunhosAtuais.current });
        setConfirmadosLocais(prev => [...new Set([...prev, ...itensPendentes.filter(item => (item.status ?? "CONFIRMADO") === "CONFIRMADO").map(item => item.participanteId)])]);
        envioPendente.current = null;
        await onMudou();
      } catch {
        setErro("Não foi possível consultar a confirmação pendente. Permaneça nesta atividade e tente novamente.");
        return false;
      }
    }
    const ids = new Set([...rascunhosSujos.current, ...Object.keys(gravações.current)]);
    const participantes = [...ids].filter(id => !idsJaConciliados.has(id)).map(id => atividade.participantes.find(p => p.id === id)).filter((p): p is ParticipanteVisita => !!p && !confirmado(p));
    const resultados = await Promise.all(participantes.map(p => persistir(p)));
    return resultados.every(Boolean) && participantes.every(p => !conflitos.current.has(p.id) && !rascunhosSujos.current.has(p.id));
  };
  async function confirmar(ids: string[]) {
    if(livre)ids=ids.filter(id=>!!selecionado&&atividade.participantes.some(p=>p.id===id&&p.animalId===selecionado.animalId));
    if (!ids.length) return;
    if (ids.length > 100) { setErro("Selecione até 100 participantes para uma confirmação única. Os demais rascunhos permanecem preservados."); return; }
    setOcupado(true);
    try { await confirmarBloco(ids); } finally { setOcupado(false); }
  }

  async function confirmarBloco(ids: string[]): Promise<boolean> {
    const pendencias = ids
      .map((id) => ({
        id,
        erro:
          atividade.tipo === "TAREFA_IATF" && rascunhosAtuais.current[id]?.status === "ADIADO" && !rascunhosAtuais.current[id]?.previstaPara
            ? "Informe nova previsão para a tarefa adiada."
            : atividade.tipo === "TAREFA_IATF" && ["ADIADO", "NAO_ATENDIDO"].includes(rascunhosAtuais.current[id]?.status ?? "")
              ? pendenciaRascunho(rascunhosAtuais.current[id])
              : atividade.tipo === "AVALIACAO_REPRODUTIVA"
            ? pendenciaAvaliacao(atividade.participantes.find(p => p.id === id)!, rascunhosAtuais.current[id])
            : atividade.tipo === "TAREFA_IATF" && ehAvaliacaoTarefa(atividade.participantes.find(p => p.id === id)!)
              ? ["ADIADO", "NAO_ATENDIDO"].includes(rascunhosAtuais.current[id]?.status ?? "")
                ? pendenciaRascunho(rascunhosAtuais.current[id])
                : pendenciaAvaliacaoTarefa(rascunhosAtuais.current[id]?.dados, gestacoesDoAnimal(atividade.participantes.find(p => p.id === id)!).length > 0)
              : null,
      }))
      .filter((p) => p.erro);
    if (pendencias.length) {
      setAvisos((a) => ({
        ...a,
        ...Object.fromEntries(pendencias.map((p) => [p.id, p.erro!])),
      }));
      setRevisao([]);
      if (!individual || atividade.tipo !== "AVALIACAO_REPRODUTIVA") setDetalheId(pendencias[0].id);
      setFocoPendencia(pendencias[0].id);
      setErro("Revise as pendências individuais antes de confirmar.");
      return false;
    }
    setErro(null);
    let payloadAtual: string | null = null;
    try {
      const itens = ids.map((id) => {
        const r = rascunhosAtuais.current[id] ?? {};
        return {
          participanteId: id,
          status: r.status || "CONFIRMADO",
          motivo: r.motivo || undefined,
          dados: dadosConfirmacaoVisita(atividade.tipo, r),
        };
      });
      const payload = JSON.stringify(itens);
      payloadAtual = payload;
      if (envioPendente.current && envioPendente.current.payload !== payload) {
        setErro("Existe uma confirmação anterior sem resposta. Consulte a visita antes de alterar e reenviar os dados deste bloco.");
        return false;
      }
      let entrada =
        envioPendente.current?.payload === payload
          ? envioPendente.current.input
          : null;
      // Uma resposta perdida pode ter confirmado os fatos: reenvie exatamente o envelope anterior,
      // sem tentar sobrescrever os rascunhos de participantes já confirmados.
      if (!entrada) {
        const salvos = await Promise.all(
          ids.map((id) =>
            persistir(atividade.participantes.find((p) => p.id === id)!),
          ),
        );
        if (salvos.some((v) => !v))
          throw new Error(
            "Não foi possível salvar todos os rascunhos. Tente novamente.",
          );
        const previa = await consultarPrevia(ids);
        const mesma = previa.fingerprint === previaConferencia?.fingerprint && JSON.stringify(ids) === JSON.stringify(idsPrevia);
        const mudancas = previa.participantes.filter(p => ids.includes(p.participanteId) && p.alteracoes.length);
        const totalMudancas = previa.totalComAlteracoes ?? mudancas.length;
        setPreviaConferencia(previa); setIdsPrevia(ids);  setAlteracoes(mudancas);
        if (!mesma) setCienciaAlteracoes(false);
        if (previa.execucaoProtocolos?.estado === "DADOS_PENDENTES") throw new Error(previa.execucaoProtocolos.erro ?? "Complete os dados dos procedimentos antes de confirmar.");
        const contextuais=previa.participantes.filter(p=>p.avaliacaoContextual);
        const incompleta=contextuais.find(p=>p.avaliacaoContextual?.estado==="DADOS_PENDENTES");
        if(incompleta?.avaliacaoContextual?.estado==="DADOS_PENDENTES")throw new Error(incompleta.avaliacaoContextual.erro);
        if (!mesma && (previa.execucaoProtocolos || contextuais.length)) { setErro(contextuais.length||previa.execucaoProtocolos?.avaliacoes?.length?"Confira as avaliações e os cuidados projetados antes de confirmar o conjunto.":"Confira os procedimentos e os materiais previstos antes de confirmar o conjunto."); return false; }
        if (totalMudancas > 0 && (!mesma || !cienciaAlteracoes)) {
          setErro("Revise as mudanças desde a preparação e confirme ciência antes de registrar.");
          return false;
        }
        entrada = {
          propriedadeId: visita.propriedadeId,
          chave: crypto.randomUUID(),
          cienciaAlteracoes,
          fingerprintPrevia: previa.fingerprint,
          itens: itens.map(item => ({ ...item, ...(atividade.participantes.find(p => p.id === item.participanteId)?.versaoRascunho != null ? { versaoRascunho: versoes.current[item.participanteId] } : {}) })),
        };
        envioPendente.current = { payload, input: entrada };
      }
      const resposta=await confirmarVisita(visita.id, atividade.id, entrada);
      if(resposta?.itens)setRecibo({itens:resposta.itens,total:resposta.total??resposta.itens.length,pagina:resposta.pagina??1,porPagina:10,chave:entrada.chave});
      envioPendente.current = null;
      setConfirmadosLocais(anteriores => [...new Set([...anteriores, ...ids.filter(id =>
        !["ADIADO", "NAO_ATENDIDO"].includes(rascunhosAtuais.current[id]?.status ?? ""),
      )])]);
      setSelecionados(anteriores => anteriores.filter(id => !ids.includes(id)));
      setRevisao([]);
      setAvisoConfirmacao(`${ids.length} atendimento(s) confirmado(s). Os demais rascunhos permanecem disponíveis.`);
      setCienciaAlteracoes(false);
      setAlteracoes([]); setPreviaConferencia(null);  setIdsPrevia([]);
      setRevisaoParticipantes(v=>v+1);
      await onMudou();
      return true;
    } catch (e) {
      if (e instanceof RebanhoApiError && e.status < 500) {
        envioPendente.current = null;
        if (e.code === "CONFLITO") setCienciaAlteracoes(false);
      } else if (payloadAtual != null && envioPendente.current?.payload === payloadAtual) {
        try {
          const entradaPendente = envioPendente.current.input;
          const confirmada = paginada ? (await reqV4<{total:number}>(`/visitas/${visita.id}/atividades/${atividade.id}/confirmacoes/${entradaPendente.chave}?pagina=1&porPagina=10`,undefined,"GET",visita.propriedadeId)).total === entradaPendente.itens.length : await obterVisita(visita.id).then(v=>entradaPendente.itens.every(item=>conciliadoRemoto(item,v.atividades.flatMap(a=>a.participantes).find(p=>p.id===item.participanteId))));
          if (confirmada) {
            const itensConciliados = envioPendente.current.input.itens;
            envioPendente.current = null;
            for (const item of itensConciliados) {
              const p = atividade.participantes.find(participante => participante.id === item.participanteId);
              if (p) {
                rascunhosAtuais.current[p.id] = { ...rascunhosAtuais.current[p.id], status: item.status ?? "CONFIRMADO" };
                rascunhosSujos.current.delete(p.id);
              }
            }
            setRascunhos({ ...rascunhosAtuais.current });
            setConfirmadosLocais(prev => [...new Set([...prev, ...itensConciliados.filter(item => (item.status ?? "CONFIRMADO") === "CONFIRMADO").map(item => item.participanteId)])]);
            setSelecionados(prev => prev.filter(id => !itensConciliados.some(item => item.participanteId === id)));
            setRevisao([]);
            setAvisoConfirmacao(`${ids.length} atendimento(s) confirmado(s), conciliados após consultar a visita.`);
            await onMudou();
            return true;
          }
        } catch { /* A guarda preservará o envelope para nova consulta. */ }
      }
      setErro(e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  const input = (
    p: ParticipanteVisita,
    campo: keyof RascunhoVisita,
    label: string,
    type = "text",
    maxLength?: number,
  ) => (
    <input
      aria-label={`${label} · ${p.snapshot.brinco ?? p.ordem}`}
      type={type}
      maxLength={maxLength}
      className={classeInput}
      disabled={!podeLancar || ocupado || confirmado(p)}
      value={String(rascunhos[p.id]?.[campo] ?? "")}
      onChange={(e) => atualizar(p, campo, e.target.value)}
      onBlur={() => void persistir(p)}
    />
  );
  const select = (
    p: ParticipanteVisita,
    campo: keyof RascunhoVisita,
    label: string,
    opcoes: [string, string][],
  ) => (
    <label>{label}<SelectCampo
      aria-label={`${label} · ${p.snapshot.brinco ?? p.ordem}`}
      className={classeInput}
      disabled={!podeLancar || ocupado || confirmado(p)}
      value={String(rascunhos[p.id]?.[campo] ?? "")}
      onValueChange={(valor) => atualizar(p, campo, valor)}
      onBlur={() => void persistir(p)}
    >
      <option value="">Selecione</option>
      {opcoes.map(([v, r]) => (
        <option key={v} value={v}>
          {r}
        </option>
      ))}
    </SelectCampo></label>
  );
  const selectDados = (p: ParticipanteVisita, campo: string, label: string, opcoes: [string, string][]) => (
    <label>{label}<SelectCampo aria-label={`${label} · ${p.snapshot.brinco ?? p.ordem}`} className={classeInput} disabled={!podeLancar || ocupado || confirmado(p)} value={String(rascunhos[p.id]?.dados?.[campo] ?? "")} onValueChange={(valor) => atualizarDados(p, { [campo]: valor })} onBlur={() => void persistir(p)}>
      <option value="">Selecione</option>{opcoes.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
    </SelectCampo></label>
  );
  function gestacoesDoAnimal(p: ParticipanteVisita) {
    const animal = painel?.animais.find(a => a.animalId === p.animalId);
    return [...(painel?.gestacoes ?? []), ...(animal?.gestacao ? [{ ...animal.gestacao, animalId: p.animalId }] : [])]
      .filter((g, indice, lista) => g.animalId === p.animalId && g.status === "VALIDO"
        && (!g.confirmadaEm || g.confirmadaEm.slice(0, 10) <= visita.data.slice(0, 10))
        && (!g.encerradaEm || g.encerradaEm.slice(0, 10) > visita.data.slice(0, 10))
        && lista.findIndex(item => item.id === g.id) === indice);
  }
  function pendenciaAvaliacao(p: ParticipanteVisita, r: RascunhoVisita | undefined) {
    const pendencia = pendenciaRascunho(r);
    if (pendencia || !r || ["ADIADO", "NAO_ATENDIDO"].includes(r.status ?? "")) return pendencia;
    if (r.resultadoAptidao && podeEscolherResponsavel() && r.responsavelUsuarioId == null && (r.responsavel?.trim().length ?? 0) < 2)
      return "Informe o responsável pela avaliação de aptidão.";
    if ((["RECONFIRMACAO", "SEXAGEM"].includes(r.resultado ?? "") ||
      (r.sexoFetal && r.resultado !== "POSITIVO")) && !r.gestacaoId)
      return "Vincule a gestação conhecida para esta avaliação.";
    if (r.resultado === "NEGATIVO" && gestacoesDoAnimal(p).length)
      return "Há gestação conhecida: registre a perda ou corrija o diagnóstico antes de confirmar.";
    return null;
  }
  function mudarAvaliacao(p: ParticipanteVisita, mudanca: Record<string, unknown>) {
    rascunhosAtuais.current[p.id] = {
      ...rascunhosAtuais.current[p.id],
      ...Object.fromEntries(Object.entries(mudanca).map(([k, v]) => [k, v ?? ""])),
      cienciaSanitaria: false,
    };
    rascunhosSujos.current.add(p.id);
    setRascunhos({ ...rascunhosAtuais.current });
    setAvisos(anteriores => ({ ...anteriores, [p.id]: "Alterações não salvas" }));
    // Os seletores salvam imediatamente; o restante mantém o salvamento ao sair do campo.
    void persistir(p);
  }
  function acaoAtendimento(p: ParticipanteVisita, status: string) {
    atualizar(p, "status", status);
    if (!individual || atividade.tipo !== "AVALIACAO_REPRODUTIVA") setDetalheId(p.id);
    void persistir(p);
  }
  function tabelaAvaliacao() {
    const editaveis = itens.filter(p => !confirmado(p));
    return <div className="visita-tabela-padrao visita-tabela-atendimento">
      <TabelaFinanceira compacta rotulo="Avaliação coletiva na ordem da folha de campo" vazio="Nenhum participante com estes filtros." itens={itensPagina.map(p => {
          const r = rascunhos[p.id] ?? {};
          const bloqueado = !podeLancar || ocupado || confirmado(p);
          const ausente = ["ADIADO", "NAO_ATENDIDO"].includes(r.status ?? "");
          return { p, r, bloqueado, ausente };
        })} chaveDe={({ p }) => p.id} ancoraDe={({ p }) => `linha-${p.id}`} colunas={[
          { chave: "selecao", titulo: "Selecionar", cabecalho: <input type="checkbox" aria-label="Selecionar todos os participantes filtrados"
            disabled={!podeLancar || ocupado || !editaveis.length}
            checked={editaveis.length > 0 && editaveis.every(p => selecionados.includes(p.id))}
            onChange={e => setSelecionados(anteriores => e.target.checked
              ? [...new Set([...anteriores, ...editaveis.map(p => p.id)])]
              : anteriores.filter(id => !editaveis.some(p => p.id === id)))} />, acoes: true, alinhamento: "esquerda", larguraMinima: 48, celula: ({ p, bloqueado }) => <input type="checkbox" aria-label={`Selecionar ${p.snapshot.brinco ?? p.ordem}`}
                disabled={bloqueado} checked={confirmado(p) || selecionados.includes(p.id)}
                onChange={e => setSelecionados(anteriores => e.target.checked ? [...new Set([...anteriores, p.id])] : anteriores.filter(id => id !== p.id))} /> },
          ...colunasContextoVisita<{ p: ParticipanteVisita }>(({ p }) => p.snapshot, { dataReferencia: visita.data, compacto: true }),
          { chave: "resultado", titulo: "Resultado do atendimento", larguraMinima: 220, celula: ({ p, r, bloqueado }) => <div className="visita-resultado"><fieldset disabled={bloqueado} onBlur={()=>void persistir(p)}>
                {r.avaliacaoContextual?<span>{resultadoPrincipalVisita(atividade.tipo,p,r)??"Avaliação contextual em preenchimento"}</span>:<CamposAvaliacao secao="resultado" identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={r}
                  administrativo={{status:r.status,onChange:valor=>acaoAtendimento(p,valor)}}
                  onChange={mudanca=>mudarAvaliacao(p,{...mudanca,status:"CONFIRMADO"})}/>}
              </fieldset>{r.sexoFetal && <small>Sexo fetal: {r.sexoFetal === "F" ? "Fêmea" : "Macho"}</small>}{confirmado(p) && <small className="visita-confirmado">Confirmado</small>}</div> },
          { chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: 150, celula: ({ p }) => <div className="grid justify-items-end gap-2"><button type="button" className="visita-link h-auto" aria-label={"Detalhes · " + (p.snapshot.brinco ?? p.ordem)} aria-haspopup="dialog" onClick={() => setDetalheId(p.id)}>Detalhes</button>
                <p role="status" className="text-sm">{avisos[p.id]}</p>
                {podeRegularizar && p.regularizacaoPendente && <RegularizarOrigem path={`/visitas/${visita.id}/participantes/${p.id}/regularizacao`} propriedadeId={visita.propriedadeId} reabrirPermitido={visita.status !== "ENCERRADA"} consumoMantido={consumoMantidoUltimaAnulacao(p.historicoRegularizacao)} onMudou={onMudou} />}</div> },
        ]} />
        {itensPagina.filter(p => p.id === detalheId).map(p => {
          const r = rascunhos[p.id] ?? {};
          const bloqueado = !podeLancar || ocupado || confirmado(p);
          const ausente = ["ADIADO", "NAO_ATENDIDO"].includes(r.status ?? "");
          return <Fragment key={p.id}>{true && !revisao.length && <PainelCadastro aberto={!preparar} titulo={"Detalhes · " + (p.snapshot.brinco ?? p.ordem)} rascunhoPersistido bloqueado={ocupado} onFechar={() => setDetalheId(null)} rodape={<Button secondary disabled={ocupado} onClick={() => setDetalheId(null)}>Fechar detalhes</Button>}>
              <ContextoInlineVisita contexto={p.snapshot} dataReferencia={visita.data} />
              {detalhesAvaliacao(p, r, bloqueado, ausente)}
            </PainelCadastro>}</Fragment>;
        })}

    </div>;
  }
  function detalhesAvaliacao(p: ParticipanteVisita, r: RascunhoVisita, bloqueado: boolean, ausente: boolean, emModalIndividual = false) {
    const animal = painel?.animais.find(a => a.animalId === p.animalId);
    const tentativas = [...(painel?.tentativas ?? []), ...(animal?.ultimaTentativa ? [{ ...animal.ultimaTentativa, animalId: p.animalId }] : [])]
      .filter((t, indice, lista) => t.animalId === p.animalId && t.status !== "ANULADO"
        && t.data.slice(0, 10) <= visita.data.slice(0, 10) && lista.findIndex(item => item.id === t.id) === indice);
    const gestacoes = gestacoesDoAnimal(p);
    const perdaPendente = r.resultado === "NEGATIVO" && gestacoes.length > 0;
    const camposExame = camposExameParaExibicao(r.tipoExameId, tiposExame.find(t => t.id === r.tipoExameId)?.campos ?? []).filter(c => !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo));
    const exameRealizado = !!r.resultado && r.resultado !== "NAO_AVALIADO";
    const podeVincular = !!r.avaliacaoContextual || exameRealizado;
    const exigeJustificativa = r.resultado === "POSITIVO" && !r.tentativaId && !r.gestacaoId;
    const temTentativas = tentativas.length > 0;
    const temGestacoes = gestacoes.length > 0;
    const mostrarVinculos = podeVincular && (!emModalIndividual || temTentativas || temGestacoes || exigeJustificativa);
    const mostrarConduta = !r.avaliacaoContextual || r.conduta === "DESCARTE" || r.conduta === "AGUARDAR" ||
      r.conduta === "IATF" || r.resultado === "INCONCLUSIVO" || !!r.retornoEm;

    const campoResponsavel = <CampoResponsavel id={`visita-responsavel-${p.id}`} rotulo={`Responsável pela avaliação de aptidão · ${p.snapshot.brinco ?? p.ordem}`} classeInput={classeInput} obrigatorio={!!r.resultadoAptidao}
      valor={responsaveisEmEdicao[p.id] ?? responsavelDoRegistro({ responsavel: r.responsavel, responsavelUsuarioId: r.responsavelUsuarioId })}
      onChange={(v) => { setResponsaveisEmEdicao((atual) => ({ ...atual, [p.id]: v })); atualizar(p, "responsavelUsuarioId", v.tipo === "usuario" ? v.id : null); atualizar(p, "responsavel", nomeResponsavel(v)); void persistir(p); }} />;
    const exame = <div className={emModalIndividual ? "visita-form-exame" : "grid min-w-0 gap-3 sm:grid-cols-2"}>
          <label>Tipo de exame<SelectCampo aria-label={`Tipo de exame · ${p.snapshot.brinco ?? p.ordem}`} className={classeInput}
            value={r.tipoExameId ?? ""} onValueChange={(valor) => {
              const tipo = tiposExame.find(t => t.id === valor);
              mudarAvaliacao(p, { tipoExameId: tipo?.id, formatoExameHash: tipo?.formatoExameHash, resultados: [], avaliacaoContextual:undefined,vinculosConclusao:undefined,realizadoSemDG:undefined });
            }}>
            <option value="">Avaliação reprodutiva padrão</option>
            {tiposExame.filter(t => t.ativo || t.id === r.tipoExameId).map(t => <option disabled={!t.ativo} key={t.id} value={t.id}>{nomeExame(t.id, t.nome)} · v{t.versaoFormato ?? 1}{t.ativo ? "" : " (inativo)"}</option>)}
          </SelectCampo></label>
      {!r.avaliacaoContextual && exameRealizado && <CamposAvaliacao secao="detalhes" incluirAptidao={!emModalIndividual}
        identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={r} onChange={mudanca => mudarAvaliacao(p, mudanca)} />}
          {!r.avaliacaoContextual && r.resultado !== "NAO_AVALIADO" && camposExame.length > 0 && <div className="sm:col-span-2">
            <CamposResultadoExame campos={camposExame} valores={r.resultados ?? []} onChange={resultados => mudarAvaliacao(p, { resultados })} />
          </div>}
          <AvaliacaoContextualVisita participante={p} propriedadeId={visita.propriedadeId} dados={r} tiposExame={tiposExame}
            onChange={patch => mudarContextualVisita(p, patch)} disabled={bloqueado} ocultarSemCatalogo={emModalIndividual} />
    </div>;
    const vinculos = <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {(!emModalIndividual || temTentativas) && select(p, "tentativaId", "Tentativa comprovada", tentativas.map(t => [t.id, `${t.data.slice(0, 10)} · ${t.tipo}`]))}
      {temGestacoes && select(p, "gestacaoId", "Gestação conhecida · confirmar vínculo", gestacoes.map(g => [g.id, `Confirmada ${g.confirmadaEm?.slice(0, 10) ?? "sem data informada"}`]))}
      {exigeJustificativa && <label className={emModalIndividual && temTentativas && !temGestacoes ? undefined : "col-span-full"} data-campo="motivoVinculoDesconhecido">{emModalIndividual ? "Motivo para não vincular a tentativa" : "Justificativa do vínculo desconhecido"}
        {input(p, "motivoVinculoDesconhecido", "Motivo da tentativa não comprovada")}
      </label>}
    </div>;
    const encaminhamentos = <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {!r.avaliacaoContextual && <label>Conduta<CamposAvaliacao secao="conduta" identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={r} onChange={mudanca => mudarAvaliacao(p, mudanca)} /></label>}
          {r.conduta === "DESCARTE" && <label>Motivo do descarte{input(p, "motivo", "Motivo do descarte")}</label>}
          {(r.conduta === "AGUARDAR" || r.resultado === "INCONCLUSIVO" || r.retornoEm) && <label>Retorno{input(p, "retornoEm", "Retorno", "date")}</label>}
          {r.conduta === "IATF" && <div className="sm:col-span-2 space-y-2">
            <p className="text-sm">Indicação de IATF: o protocolo será programado depois da confirmação.</p>
            <AlertasSanitarios animalId={p.animalId} data={visita.data.slice(0, 10)} acao="IATF" propriedadeId={visita.propriedadeId} />
            <label className="flex gap-2 text-sm"><input type="checkbox" aria-label={`Ciência sanitária · ${p.snapshot.brinco ?? p.ordem}`}
              checked={r.cienciaSanitaria === true} onChange={e => atualizar(p, "cienciaSanitaria", e.target.checked)} />
              Revisei os alertas sanitários informados para esta indicação.</label>
          </div>}
    </div>;
    return <div className="space-y-3">
      {!emModalIndividual && <div className="flex flex-wrap gap-2">
        <Button secondary disabled={bloqueado} onClick={() => acaoAtendimento(p, "NAO_ATENDIDO")}>Marcar ausente</Button>
        <Button secondary disabled={bloqueado} onClick={() => acaoAtendimento(p, "ADIADO")}>Adiar atendimento</Button>
        {ausente && <Button secondary disabled={bloqueado} onClick={() => acaoAtendimento(p, "")}>Voltar ao resultado</Button>}
      </div>}
      <fieldset disabled={bloqueado} onBlur={() => void persistir(p)} className="grid min-w-0 gap-3">
        {ausente ? <div className={emModalIndividual ? "visita-form-secao" : undefined}>
          <label>{emModalIndividual ? (r.status === "ADIADO" ? "Motivo do adiamento" : "Motivo da ausência") : "Motivo do atendimento pendente"}
            {input(p, "motivo", "Motivo do atendimento pendente")}
          </label>
        </div> : <>
          <section className={emModalIndividual ? "visita-form-secao" : undefined}>
            {emModalIndividual && <h3>Exame</h3>}
            {exame}
            <AvaliacaoContextualVisita participante={p} propriedadeId={visita.propriedadeId} dados={r} tiposExame={tiposExame}
              onChange={patch => mudarContextualVisita(p, patch)} disabled={bloqueado} ocultarSemCatalogo={emModalIndividual} />
          </section>
          {mostrarVinculos && <section className={emModalIndividual ? "visita-form-secao" : undefined}>
            {emModalIndividual && <h3>Vínculos do exame</h3>}
            {vinculos}
          </section>}
          {emModalIndividual && !r.avaliacaoContextual && exameRealizado && <CamposAptidao dados={r} emSecao
            campoResponsavel={campoResponsavel} onChange={mudanca => mudarAvaliacao(p, mudanca)} />}
          {r.resultadoAptidao && (!emModalIndividual || !!r.avaliacaoContextual) && campoResponsavel}
          {mostrarConduta && <section className={emModalIndividual ? "visita-form-secao" : undefined}>
            {emModalIndividual && <h3>Encaminhamento</h3>}
            {encaminhamentos}
          </section>}
        </>}
        <label className={emModalIndividual ? "visita-form-nota" : undefined}>Anotação original{input(p, "anotacaoOriginal", "Anotação original")}</label>
      </fieldset>
      {perdaPendente && <div role="alert" className="rounded-lg border border-border p-3 space-y-3">
        <p>Há gestação conhecida na data da visita. O resultado vazio não registra perda automaticamente. Revise o diagnóstico ou registre a perda e sua data antes de confirmar.</p>
        {painel && <AcoesReprodutivas painel={painel} animalId={p.animalId} propriedadeId={visita.propriedadeId} podeLancar={!bloqueado} onMudou={async () => {
          setPainel(await reqV4<PainelReprodutivo>(`/reproducao?propriedadeId=${visita.propriedadeId}`, undefined, "GET", visita.propriedadeId));
          await onMudou();
        }} />}
      </div>}
      {!emModalIndividual && !confirmado(p) && podeLancar && <Button secondary disabled={ocupado} onClick={()=>setRevisao([p.id])}>Revisar animal</Button>}
      {p.snapshot.pendenciasContexto?.length ? <ul className="text-sm">{p.snapshot.pendenciasContexto.map(m => <li key={m}>{m}</li>)}</ul> : null}
    </div>;
  }
  function painelAvaliacaoIndividual(p: ParticipanteVisita) {
    const rascunho = rascunhos[p.id] ?? {};
    const ausente = ["ADIADO", "NAO_ATENDIDO"].includes(rascunho.status ?? "");
    const bloqueado = !podeLancar || ocupado || confirmado(p);
    return <div className="visita-avaliacao-individual grid min-w-0 gap-3">
      <ContextoInlineVisita contexto={p.snapshot} dataReferencia={visita.data} />
      <fieldset className="visita-form-secao visita-form-resultado" disabled={bloqueado} onBlur={() => void persistir(p)}>
        <legend className="sr-only">Resultado do atendimento</legend>
        <h3>Resultado do atendimento</h3>
        {rascunho.avaliacaoContextual ? <>
          <p className="text-sm">{ausente ? (rascunho.status === "ADIADO" ? "Adiado" : "Não atendido") : resultadoPrincipalVisita(atividade.tipo, p, rascunho) ?? "Avaliação contextual em preenchimento"}</p>
          {ausente && !bloqueado && <Button secondary className="mt-3" onClick={() => acaoAtendimento(p, "")}>Voltar à avaliação</Button>}
          {!ausente && !bloqueado && <div className="mt-3 flex flex-wrap gap-2">
            <Button secondary onClick={() => acaoAtendimento(p, "NAO_ATENDIDO")}>Marcar ausente</Button>
            <Button secondary onClick={() => acaoAtendimento(p, "ADIADO")}>Adiar atendimento</Button>
          </div>}
        </> : <CamposAvaliacao secao="resultado" identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={rascunho}
          administrativo={{ status: rascunho.status, onChange: valor => acaoAtendimento(p, valor) }}
          onChange={mudanca => mudarAvaliacao(p, { ...mudanca, status: "CONFIRMADO" })} />}
      </fieldset>
      {detalhesAvaliacao(p, rascunho, bloqueado, ausente, true)}
      {avisos[p.id] && <p role="status" className="text-sm text-muted-foreground">{avisos[p.id]}</p>}
      {confirmado(p) && <p role="status" className="text-sm font-medium">Atendimento confirmado</p>}
      {podeRegularizar && p.regularizacaoPendente && <RegularizarOrigem path={`/visitas/${visita.id}/participantes/${p.id}/regularizacao`}
        propriedadeId={visita.propriedadeId} reabrirPermitido={visita.status !== "ENCERRADA"}
        consumoMantido={consumoMantidoUltimaAnulacao(p.historicoRegularizacao)} onMudou={onMudou} />}
    </div>;
  }

  function voltarDaConferencia() {
    setRevisao([]);
    if (avaliacaoIndividual && individual) setErro(null);
  }

  function resumoAvaliacaoIndividual(p: ParticipanteVisita) {
    const r = rascunhos[p.id] ?? {};
    const ausente = r.status === "NAO_ATENDIDO" || r.status === "ADIADO";
    const resultado = ausente ? (r.status === "ADIADO" ? "Adiado" : "Ausente") : resultadoPrincipalVisita(atividade.tipo, p, r);
    const tipo = tiposExame.find(t => t.id === r.tipoExameId);
    const aptidao = r.resultadoAptidao ? rotulosAptidaoExame[r.resultadoAptidao] : null;
    const dataPreenchida = (data?: string | null) => data && Number.isFinite(Date.parse(data)) ? dataBR(data) : null;
    const campos = [
      ["Resultado", resultado],
      ...(!ausente ? [
        ["Tipo de exame", (tipo ? nomeExame(tipo.id, tipo.nome) : undefined) ?? (r.tipoExameId ? "Tipo registrado no rascunho" : "Avaliação reprodutiva padrão")],
        ["Sexo fetal", r.sexoFetal ? (r.sexoFetal === "F" ? "Fêmea" : "Macho") : null],
        ["Aptidão reprodutiva", aptidao],
        ["Responsável pela aptidão", aptidao ? r.responsavel?.trim() : null],
        ["Reavaliação", dataPreenchida(r.retornoAptidaoEm)],
        ["Conduta", r.conduta && (rotulosCondutaAvaliacao[r.conduta] ?? r.conduta)],
        ["Retorno", dataPreenchida(r.retornoEm)],
        ["Tentativa vinculada", r.tentativaId ? "Informada" : null],
        ["Gestação vinculada", r.gestacaoId ? "Informada" : null],
        ["Justificativa do vínculo", !r.tentativaId && !r.gestacaoId ? r.motivoVinculoDesconhecido : null],
      ] : []),
      ["Motivo", r.motivo],
      ["Anotação original", r.anotacaoOriginal],
    ];
    return <section className="visita-form-secao visita-form-resumo">
      <h3>{p.snapshot.brinco ?? p.ordem}{p.snapshot.nome && <span className="font-normal text-muted-foreground"> · {p.snapshot.nome}</span>}</h3>
      <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {campos.map(([rotulo, valor]) => valor ? <div key={rotulo} className="min-w-0 break-words">
          <dt className="text-xs text-muted-foreground">{rotulo}</dt>
          <dd className="mt-0.5 text-sm font-semibold">{valor}</dd>
        </div> : null)}
      </dl>
    </section>;
  }

  function campoDesvioSanitario(p: ParticipanteVisita) {
    const desvio = rascunhos[p.id]?.dados?.desvio as { motivo?: string } | undefined;
    return <label>Motivo do desvio da tarefa (se houver)
      <input aria-label={`Motivo do desvio · ${p.snapshot.brinco ?? p.ordem}`} className={classeInput} maxLength={500}
        disabled={!podeLancar || ocupado || confirmado(p)} value={desvio?.motivo ?? ""}
        onChange={e => atualizar(p, "dados", { ...rascunhosAtuais.current[p.id]?.dados, desvio: e.target.value ? { motivo: e.target.value } : undefined })}
        onBlur={() => void persistir(p)} />
      <small>Informe o motivo ao alterar a data, o produto, a dose ou o exame planejado.</small>
    </label>;
  }
  const parametrosDaTarefaCarregados = (!preparar?.tarefaIatfId && !preparar?.tarefaSanitariaId) || !!tarefaPreparada;
  const planoAplicacao = tarefaPreparada?.planejadoSnapshot?.etapa.planoAplicacao;
  const etapaPlanejada = tarefaPreparada?.planejadoSnapshot?.etapa;
  const tentativaPlanejada = etapaPlanejada?.planoTentativa ?? (etapaPlanejada?.tentativaTipo ? { tipo: etapaPlanejada.tentativaTipo } : undefined);
  const parametrosAplicacao = tarefaPreparada?.tipo === "APLICACAO" ? {
    produtoId: planoAplicacao?.produtoId ?? tarefaPreparada.produtoId ?? "",
    dose: planoAplicacao?.dose ?? tarefaPreparada.dose ?? "",
    unidade: planoAplicacao?.unidadeDose ?? tarefaPreparada.unidade ?? "ML",
    via: planoAplicacao?.via ?? tarefaPreparada.via ?? undefined,
    tipoAplicacaoId: tarefaPreparada.tipoAplicacaoId,
  } : undefined;
  const confirmados = atividadeOriginal.totais?.confirmados ?? atividade.participantes.filter(confirmado).length;
  const idsComResultado = atividade.participantes.filter(p => {
    if (confirmado(p) || p.regularizacaoPendente) return false;
    const r = rascunhos[p.id] ?? {};
    if (["ADIADO", "NAO_ATENDIDO"].includes(r.status ?? "")) return true;
    if (atividade.tipo === "AVALIACAO_REPRODUTIVA" || ehAvaliacaoTarefa(p)) {
      return !!resultadoPrincipalVisita(atividade.tipo, p, r);
    }
    return !!r.resultado || Object.keys(r.dados ?? {}).length > 0
      || r.status === "CONFIRMADO";
  }).map(p => p.id);
  const idsConferencia = (selecionadosPendentes.length ? selecionadosPendentes : idsComResultado).filter(id=>!livre||!!selecionado&&atividade.participantes.some(p=>p.id===id&&p.animalId===selecionado.animalId));
  const comuns = motivosComunsFolha(atividade.participantes);
  const primeiraTarefa = atividade.participantes[0]?.snapshot.tarefaPlanejada?.tarefa;
  const tituloAtividade = nomeAtividadeVisita(atividade);
  const protocoloVisivel = primeiraTarefa?.protocoloNome ?? atividade.nome;
  const referenciaVisivel = comuns.join("; ") || primeiraTarefa?.nome || "Contexto preservado na preparação";
  return (
    <section className="visita-painel visita-transcricao">
      <div className="visita-painel-cabecalho"><div><h2>{tituloAtividade}</h2><p>{lotesAtividadeVisita(atividade)} · {totalParticipantes} animais na lista preparada</p></div><span className="visita-badge">{confirmados} / {totalParticipantes} confirmados</span></div>
      <div className="visita-contexto">
        {protocoloVisivel !== tituloAtividade && <div><span>Protocolo / seleção</span>{protocoloVisivel}</div>}
        <div><span>Data do atendimento</span>{visita.data.slice(0,10).split("-").reverse().join("/")}</div>
        {referenciaVisivel !== tituloAtividade && referenciaVisivel !== protocoloVisivel && <div className="visita-criterio">
          <span>Referência compartilhada</span>
          {comuns.length > 0 ? <ul className="visita-criterios-etiquetas" role="list" aria-label="Referência compartilhada">
            {comuns.map(motivo => {
              const separador = motivo.indexOf(": ");
              const campo = separador < 0 ? "" : motivo.slice(0, separador);
              const valor = separador < 0 ? motivo : motivo.slice(separador + 2);
              const opcoes = campo === "Sexo" ? enumerados.SEXO : campo === "Situação reprodutiva" ? enumerados.SITUACAO : undefined;
              const rotulo = opcoes ? valor.split(" ou ").map(item => opcoes.find(opcao => opcao.id === item)?.nome ?? item).join(" ou ") : valor;
              const tom = campo === "Sexo" ? "identificacao" : campo === "Situação reprodutiva" ? "reproducao" : "criterio";
              return <li key={motivo}><Badge variant="outline" className="visita-criterio-etiqueta" data-tom={tom}>
                {campo && <>{campo}: </>}<strong>{rotulo}</strong>
              </Badge></li>;
            })}
          </ul> : referenciaVisivel}
        </div>}
      </div>
      {atividade.tipo === "AVALIACAO_REPRODUTIVA" && <dl className="flex flex-wrap gap-x-8 gap-y-3 border-b border-border px-4 py-4" aria-label="Resumo da avaliação">
        <div><dt className="text-sm text-ink-3">Animais na lista</dt><dd className="font-semibold tabular-nums">{totalParticipantes}</dd></div>
        <div><dt className="text-sm text-ink-3">Atendimentos confirmados</dt><dd className="font-semibold tabular-nums">{confirmados}</dd></div>
        <div><dt className="text-sm text-ink-3">Aguardam confirmação</dt><dd className="font-semibold tabular-nums">{Math.max(0, totalParticipantes - confirmados)}</dd></div>
        <div><dt className="text-sm text-ink-3">Nesta conferência</dt><dd className="font-semibold tabular-nums">{idsConferencia.length}</dd></div>
      </dl>}
      <div className="visita-mensagens">
        <ErrorBox erro={revisao.length ? null : erro} />
        {recibo && <section className="grid gap-3 rounded-lg border border-border p-3" aria-label="Recibo da confirmação"><h3 className="font-semibold">{recibo.total} participantes confirmados em conjunto</h3><ul>{recibo.itens.map(p=><li key={p.id}>{p.snapshot.brinco ?? p.animalId} · {p.status === "CONFIRMADO" ? "Atendido" : p.status === "ADIADO" ? "Adiado" : p.status === "NAO_ATENDIDO" ? "Não atendido" : p.status}<a className="ml-2 underline" href={`/pecuaria/rebanho/animais/${encodeURIComponent(p.animalId)}?sitio=${visita.propriedadeId}${p.snapshot.execucaoProtocolo?.fatoId ? `&fatoId=${encodeURIComponent(p.snapshot.execucaoProtocolo.fatoId)}` : ""}#${atividade.tipo.includes("SANITAR") ? "sanidade" : "reproducao"}`}>Abrir ficha do animal</a></li>)}</ul>{recibo.total>10&&<div className="flex gap-3"><Button secondary disabled={ocupado||recibo.pagina<=1} onClick={()=>void paginarRecibo(recibo.pagina-1)}>Recibo anterior</Button><span>Página {recibo.pagina} de {Math.ceil(recibo.total/10)}</span><Button secondary disabled={ocupado||recibo.pagina*10>=recibo.total} onClick={()=>void paginarRecibo(recibo.pagina+1)}>Próximo recibo</Button></div>}</section>}
        {avisoConfirmacao && <p role="status" className="mb-3 text-sm">{avisoConfirmacao}</p>}
        {totalParticipantes > 100 && <p className="text-sm mb-3">
          A lista completa está preservada. Cada confirmação registra até 100 animais em conjunto;
          os demais permanecem selecionados para o próximo subconjunto.
        </p>}
        {revisao.length > 0 && <PainelCadastro aberto camada={avaliacaoIndividual && individual ? "sobreDetalhe" : "padrao"} titulo={revisao.length === 1 ? "Revisar atendimento" : revisao.length + " atendimentos para confirmar"} bloqueado={ocupado} rascunhoPersistido
          onFechar={voltarDaConferencia} erroRodape={erro}
          rodape={<><Button secondary disabled={ocupado} onClick={voltarDaConferencia}>Voltar ao preenchimento</Button>
            <Button disabled={ocupado} onClick={() => void confirmar(revisao)}>{avaliacaoIndividual && selecionado ? "Confirmar atendimento" : `Confirmar ${revisao.length} atendimento(s)`}</Button></>}>
        {previaConferencia && ((previaConferencia.totalComAlteracoes ?? alteracoes.length) > 0 || (previaConferencia.total ?? 0) > 10 || previaConferencia.execucaoProtocolos || previaConferencia.participantes.some(p=>p.avaliacaoContextual)) && (
          <div className="rounded-lg border border-border p-4 mb-4">
            <ul className="text-sm space-y-2">
              {previaConferencia.participantes.map((a) => (
                <li key={a.participanteId}>
                  {atividade.participantes.find(
                    (p) => p.id === a.participanteId,
                  )?.snapshot.brinco ?? a.animalId}
                  : {a.alteracoes.length ? a.alteracoes.join("; ") : "Contexto preservado"}
                </li>
              ))}
            </ul>
            {(previaConferencia.total ?? 0) > 10 && <div className="flex flex-wrap gap-3"><p>Página {previaConferencia.pagina ?? 1} de {Math.ceil((previaConferencia.total ?? 0) / 10)} · {previaConferencia.totalComAlteracoes ?? 0} animais com contexto alterado.</p><Button secondary disabled={ocupado || (previaConferencia.pagina ?? 1) <= 1} onClick={() => void paginarPrevia((previaConferencia.pagina ?? 1) - 1)}>Contexto anterior</Button><Button secondary disabled={ocupado || (previaConferencia.pagina ?? 1) * 10 >= (previaConferencia.total ?? 0)} onClick={() => void paginarPrevia((previaConferencia.pagina ?? 1) + 1)}>Próximo contexto</Button></div>}
            {previaConferencia.participantes.filter(p=>p.avaliacaoContextual).map(p=><section key={p.participanteId} className="grid gap-3 border-t border-border pt-4"><h3 className="font-semibold">Avaliação · {atividade.participantes.find(a=>a.id===p.participanteId)?.snapshot.brinco??"Animal selecionado"}</h3>{p.avaliacaoContextual?.estado==="CONFERIDA"?<PreviaAvaliacaoContextual dados={p.avaliacaoContextual}/>:p.avaliacaoContextual?.estado==="DADOS_PENDENTES"?<ErrorBox erro={p.avaliacaoContextual.erro}/>:null}</section>)}
            {previaConferencia.execucaoProtocolos?.avaliacoes?.map(a=><section className="grid gap-3 border-t border-border pt-4" key={a.tarefaId}><h3 className="font-semibold">Avaliação da etapa · {atividade.participantes.find(p=>p.animalId===a.animalId)?.snapshot.brinco??"Animal selecionado"}</h3><PreviaAvaliacaoContextual dados={a}/></section>)}
            {previaConferencia.execucaoProtocolos && <div><p>{previaConferencia.execucaoProtocolos.estado === "CONFERIDA" ? "Procedimentos conferidos no servidor." : previaConferencia.execucaoProtocolos.erro}</p>{previaConferencia.execucaoProtocolos.consumos?.map((c, i) => <p key={i}>{c.produtoNome ?? "Material"}: {c.quantidade} {c.unidade}</p>)}{(previaConferencia.execucaoProtocolos.totalConsumos ?? 0) > 10 && <p>Materiais: página {previaConferencia.execucaoProtocolos.paginaConsumos ?? 1} de {Math.ceil((previaConferencia.execucaoProtocolos.totalConsumos ?? 0) / 10)}.</p>}</div>}
            {(previaConferencia.execucaoProtocolos?.totalConsumos ?? 0) > 10 && <div className="flex gap-3"><Button secondary disabled={ocupado || (previaConferencia.execucaoProtocolos?.paginaConsumos ?? 1) <= 1} onClick={() => void paginarPrevia(previaConferencia.pagina ?? 1, (previaConferencia.execucaoProtocolos?.paginaConsumos ?? 1) - 1)}>Materiais anteriores</Button><Button secondary disabled={ocupado || (previaConferencia.execucaoProtocolos?.paginaConsumos ?? 1) * 10 >= (previaConferencia.execucaoProtocolos?.totalConsumos ?? 0)} onClick={() => void paginarPrevia(previaConferencia.pagina ?? 1, (previaConferencia.execucaoProtocolos?.paginaConsumos ?? 1) + 1)}>Próximos materiais</Button></div>}
            <ConfirmacaoCiencia
              id={`visita-ciencia-${atividade.id}`}
              checked={cienciaAlteracoes}
              disabled={ocupado}
              onChange={setCienciaAlteracoes}
            >
              Revisei as mudanças desde a preparação da lista e confirmo estes
              participantes.
            </ConfirmacaoCiencia>
          </div>
        )}
          {avaliacaoIndividual && selecionado ? resumoAvaliacaoIndividual(selecionado) : <ul className="max-h-64 overflow-y-auto text-sm space-y-1">
            {revisao.slice((paginaRevisao - 1) * 10, paginaRevisao * 10).map(id => {
              const p = atividade.participantes.find(item => item.id === id)!;
              const r = rascunhos[id] ?? {};
              return <li key={id}>{p.snapshot.brinco ?? p.animalId}: {r.status === "ADIADO" ? "Adiado"
                : r.status === "NAO_ATENDIDO" ? "Ausente"
                  : resultadoPrincipalVisita(atividade.tipo, p, r) ?? (r.dados ? "Procedimento preparado" : "Pendente")}
                {r.conduta ? ` · ${rotulosCondutaAvaliacao[r.conduta] ?? r.conduta}` : ""}
                {r.sexoFetal ? ` · Sexo fetal: ${r.sexoFetal === "F" ? "fêmea" : "macho"}` : ""}
                {r.retornoEm ? ` · Retorno: ${r.retornoEm}` : ""}
                {r.motivo ? ` · Motivo: ${r.motivo}` : ""}
              </li>;
            })}
          </ul>}
          {revisao.length > 10 && <div className="flex gap-3"><Button secondary disabled={paginaRevisao === 1} onClick={() => setPaginaRevisao(p => p - 1)}>Anterior</Button><span>Página {paginaRevisao} de {Math.ceil(revisao.length / 10)}</span><Button secondary disabled={paginaRevisao * 10 >= revisao.length} onClick={() => setPaginaRevisao(p => p + 1)}>Próxima</Button></div>}
          
        </PainelCadastro>}
        {indicadosIatf.length > 0 && podeLancar && <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <p>{indicadosIatf.length} animal(is) com indicação de IATF confirmada. A indicação não inicia protocolo nem consome materiais.</p>
          <Button secondary disabled={!painel || ocupado} onClick={() => setProgramarIatf(true)}>Programar IATF para indicados ({indicadosIatf.length})</Button>
        </div>}
      </div>
      <FiltrosAtendimentoVisita busca={q} onBusca={setQ} mostrarBusca={!livre || (!avaliacaoIndividual && !!individual)}
        status={status} onStatus={setStatus} motivos={motivos} motivosDisponiveis={motivosDisponiveis}
        onMotivos={setMotivos} selecionados={selecionadosPendentes.length}
        acoes={paginada && <>
          {!avaliacaoIndividual && <BotaoInterface type="button" variant="outline" disabled={ocupado || consultandoParticipantes || !podeLancar}
            title="Selecionar até 100 pendentes dos filtros" onClick={() => void selecionarPendentes()}>
            <ListChecks aria-hidden />Selecionar pendentes
          </BotaoInterface>}
          <BotaoInterface type="button" variant="outline" size="icon" disabled={ocupado || consultandoParticipantes}
            aria-label="Atualizar participantes" title="Atualizar participantes" onClick={() => setRevisaoParticipantes(v => v + 1)}>
            <RefreshCw aria-hidden className={consultandoParticipantes ? "motion-safe:animate-spin" : undefined} />
          </BotaoInterface>
          {consultandoParticipantes && <span role="status" className="sr-only">Consultando participantes…</span>}
        </>} />
      {livre && (avaliacaoIndividual || !individual) && <div id={`lista-livre-${atividade.id}`}><ListaAnimaisVisita animais={itensListaLivre.map(p=>({id:p.id,animalId:p.animalId,brinco:String(p.snapshot.brinco??p.ordem),nome:p.snapshot.nome,status:confirmado(p)?"CONFIRMADO":p.status,temRascunho:Object.keys(rascunhos[p.id]??{}).length>0}))} busca={q} onBusca={setQ} onAbrir={abrirIndividual} abreModal={avaliacaoIndividual} selecionadoId={individual} paginacao={paginada ? {pagina:paginaParticipantes?.pagina ?? pagina,total:paginaParticipantes?.total ?? 0,onPagina:setPagina} : undefined}/></div>}
      {livre && individual && !avaliacaoIndividual && <div className="p-4 flex flex-wrap justify-between gap-3"><h3 className="font-semibold">Atendimento individual · {selecionado?.snapshot.brinco??"Animal"}</h3><Button secondary disabled={ocupado} onClick={()=>void voltarListaIndividual()}>Voltar à lista de animais</Button></div>}
      {avaliacaoIndividual && individual && <PainelCadastro
        aberto titulo={selecionado ? "Atendimento · " + (selecionado.snapshot.brinco ?? selecionado.ordem) : "Atendimento individual"}
        largura="sm:max-w-4xl"
        subtitulo={selecionado?.snapshot.nome} rascunhoPersistido bloqueado={ocupado}
        onFechar={() => void voltarListaIndividual()}
        erroRodape={revisao.length ? null : erro ?? (validarAtendimento && selecionado && !confirmado(selecionado) ? pendenciaAvaliacao(selecionado, rascunhos[selecionado.id]) : null)}
        rodape={<>
          <Button secondary disabled={ocupado} onClick={() => void voltarListaIndividual()}>Voltar à lista de animais</Button>
          {selecionado && podeLancar && !confirmado(selecionado) && <Button
            disabled={ocupado || !idsComResultado.includes(selecionado.id)}
            onClick={() => {
              const pendencia = pendenciaAvaliacao(selecionado, rascunhosAtuais.current[selecionado.id]);
              setErro(null);
              setValidarAtendimento(!!pendencia);
              if (!pendencia) {
                setRevisao([selecionado.id]);
                return;
              }
              const campo = pendencia === "Informe o responsável pela avaliação de aptidão."
                ? `#visita-responsavel-${selecionado.id}`
                : pendencia === "Vincule a tentativa ou explique o vínculo desconhecido."
                  ? '[data-campo="motivoVinculoDesconhecido"] input'
                  : null;
              if (campo) document.querySelector<HTMLElement>(".visita-avaliacao-individual")?.querySelector<HTMLElement>(campo)?.focus();
            }}>
            Revisar atendimento
          </Button>}
        </>}>
        {selecionado ? painelAvaliacaoIndividual(selecionado) : erroAnimal || !paginada
          ? <ErrorBox erro={erroAnimal ?? "Animal não encontrado nesta atividade."} />
          : <p role="status" className="text-sm">Carregando atendimento…</p>}
      </PainelCadastro>}
      <div hidden={livre && (avaliacaoIndividual || !individual)}>
      {atividade.tipo === "AVALIACAO_REPRODUTIVA" ? (avaliacaoIndividual ? null : tabelaAvaliacao()) : <div className="visita-tabela-padrao visita-tabela-atendimento">
        <TabelaFinanceira compacta rotulo="Procedimentos dos animais" vazio="Nenhum participante com estes filtros." itens={itensPagina.map(p => {
          const r = rascunhos[p.id] ?? {};
            const bloqueado = !podeLancar || ocupado || confirmado(p);
          return { p, r, bloqueado };
        })} chaveDe={({ p }) => p.id} ancoraDe={({ p }) => `linha-${p.id}`} colunas={[
          { chave: "selecao", titulo: "Selecionar", cabecalho: <input type="checkbox" aria-label="Selecionar todos os participantes filtrados" disabled={!podeLancar || ocupado || !itens.some(p => !confirmado(p))} checked={itens.filter(p => !confirmado(p)).length > 0 && itens.filter(p => !confirmado(p)).every(p => selecionados.includes(p.id))} onChange={e => setSelecionados(prev => e.target.checked ? [...new Set([...prev, ...itens.filter(p => !confirmado(p)).map(p => p.id)])] : prev.filter(id => !itens.some(p => p.id === id)))} />, acoes: true, alinhamento: "esquerda", larguraMinima: 48, celula: ({ p, bloqueado }) => <input type="checkbox" aria-label={`Selecionar ${p.snapshot.brinco ?? p.ordem}`} disabled={bloqueado} checked={confirmado(p) || selecionados.includes(p.id)} onChange={e => setSelecionados(e.target.checked ? [...new Set([...selecionados, p.id])] : selecionados.filter(id => id !== p.id))} /> },
          ...colunasContextoVisita<{ p: ParticipanteVisita }>(({ p }) => p.snapshot, { dataReferencia: visita.data, compacto: true }),
          { chave: "resultado", titulo: "Resultado do atendimento", larguraMinima: 220, celula: ({ p, r, bloqueado }) => <div className="visita-resultado">{atividade.tipo === "TAREFA_IATF" && ehAvaliacaoTarefa(p) ? <fieldset disabled={bloqueado} onBlur={()=>void persistir(p)}>{r.dados?.avaliacaoContextual?<span>{resultadoPrincipalVisita(atividade.tipo,p,r)??"Avaliação contextual em preenchimento"}</span>:<CamposAvaliacao secao="resultado" identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={r.dados ?? {}} administrativo={{status:r.status,onChange:valor=>acaoAtendimento(p,valor)}} onChange={mudanca=>atualizarDados(p,mudanca)}/>}</fieldset> : <SelectCampo aria-label={`Atendimento · ${p.snapshot.brinco ?? p.ordem}`} title={r.status === "CONFIRMADO" ? atividade.tipo === "INICIAR_IATF" ? "Início realizado" : "Procedimento realizado" : r.status === "ADIADO" ? "Adiado" : r.status === "NAO_ATENDIDO" ? "Não atendido" : "Selecionar resultado"} value={r.status ?? ""} disabled={bloqueado} onValueChange={(valor) =>{atualizar(p,"status",valor);setDetalheId(p.id);}} onBlur={()=>void persistir(p)}><option value="">Selecionar resultado</option><option value="CONFIRMADO">{atividade.tipo === "INICIAR_IATF" ? "Início realizado" : "Procedimento realizado"}</option><option value="ADIADO">Adiado</option><option value="NAO_ATENDIDO">Não atendido</option></SelectCampo>}{confirmado(p) && <small className="visita-confirmado">Confirmado</small>}</div> },
          { chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: 150, celula: ({ p }) => <div className="grid justify-items-end gap-2"><button type="button" className="visita-link h-auto" aria-label={"Detalhes · " + (p.snapshot.brinco ?? p.ordem)} aria-haspopup="dialog" onClick={() => setDetalheId(p.id)}>Detalhes</button>
                  <p role="status" className="text-sm">{avisos[p.id]}</p>
                  {podeRegularizar && p.regularizacaoPendente && <RegularizarOrigem path={`/visitas/${visita.id}/participantes/${p.id}/regularizacao`} propriedadeId={visita.propriedadeId} reabrirPermitido={visita.status !== "ENCERRADA"} consumoMantido={consumoMantidoUltimaAnulacao(p.historicoRegularizacao)} onMudou={onMudou} />}
                  {p.fatoId && <p className="text-sm text-ink-3">Fato registrado</p>}</div> },
        ]} />
        {itensPagina.filter(p => p.id === detalheId).map(p => {
          const r = rascunhos[p.id] ?? {};
            const bloqueado = !podeLancar || ocupado || confirmado(p);
          return <Fragment key={p.id}>{true && !revisao.length && <PainelCadastro aberto={!preparar} titulo={"Detalhes · " + (p.snapshot.brinco ?? p.ordem)} rascunhoPersistido bloqueado={ocupado} onFechar={() => setDetalheId(null)} rodape={<Button secondary disabled={ocupado} onClick={() => setDetalheId(null)}>Fechar detalhes</Button>}>
                <ContextoInlineVisita contexto={p.snapshot} dataReferencia={visita.data} />
                <div className="grid gap-4 lg:grid-cols-2">
                  {atividade.tipo === "TAREFA_IATF" && ehAvaliacaoTarefa(p) && <>
                    <fieldset disabled={bloqueado} className="grid gap-3 rounded-lg border border-border p-3"><legend className="px-1 font-semibold">Vínculos do resultado</legend>
                      {selectDados(p, "tentativaId", "Tentativa comprovada", ((painel?.tentativas ?? []).filter(t => t.animalId === p.animalId && t.status !== "ANULADO" && t.data.slice(0,10) <= visita.data.slice(0,10)).map(t => [t.id, `${t.data.slice(0,10)} · ${t.tipo}`]) as [string,string][]))}
                      {selectDados(p, "gestacaoId", "Gestação conhecida", ((painel?.gestacoes ?? []).filter(g => g.animalId === p.animalId && g.status === "VALIDO" && (!g.confirmadaEm || g.confirmadaEm.slice(0,10) <= visita.data.slice(0,10)) && (!g.encerradaEm || g.encerradaEm.slice(0,10) > visita.data.slice(0,10))).map(g => [g.id, `Confirmada ${g.confirmadaEm?.slice(0,10) ?? "sem data"}`]) as [string,string][]))}
                      <fieldset disabled={bloqueado} onBlur={() => void persistir(p)} className="grid gap-3">
                        <AvaliacaoContextualVisita participante={p} propriedadeId={visita.propriedadeId} dados={r.dados??{}} tiposExame={tiposExame} onChange={patch=>mudarContextualVisita(p,patch,true)} disabled={bloqueado}/>
                        {!r.dados?.avaliacaoContextual&&<><CamposAvaliacao secao="detalhes" identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={r.dados ?? {}} onChange={mudanca => atualizarDados(p, mudanca)} />
                        <label>Conduta<CamposAvaliacao secao="conduta" identificacao={p.snapshot.brinco ?? String(p.ordem)} dados={r.dados ?? {}} onChange={mudanca => atualizarDados(p, mudanca)} /></label></>}
                        {r.dados?.conduta === "DESCARTE" && <label>Motivo do descarte<input aria-label={`Motivo do descarte · ${p.snapshot.brinco ?? p.ordem}`} className={classeInput} value={String(r.dados?.motivo ?? "")} onChange={e => atualizarDados(p, { motivo: e.target.value })} /></label>}
                        {(r.dados?.conduta === "AGUARDAR" || !!r.dados?.retornoEm) && <label>Retorno<DatePicker aria-label={`Retorno · ${p.snapshot.brinco ?? p.ordem}`} className="mt-1.5" value={String(r.dados?.retornoEm ?? "")} onChange={(valor) => atualizarDados(p, { retornoEm: valor || undefined })} /></label>}
                        {r.dados?.conduta === "IATF" && <div><AlertasSanitarios animalId={p.animalId} data={(r.realizadaEm || visita.data).slice(0,10)} acao="IATF" propriedadeId={visita.propriedadeId} /><label><input type="checkbox" aria-label={`Ciência sanitária · ${p.snapshot.brinco ?? p.ordem}`} checked={r.dados?.cienciaSanitaria === true} onChange={e => atualizarDados(p, { cienciaSanitaria: e.target.checked })} />Revisei os alertas sanitários para esta indicação.</label></div>}
                      </fieldset>
                      {r.dados?.resultado === "POSITIVO" && !r.dados?.tentativaId && !r.dados?.gestacaoId && <label>Justificativa do vínculo desconhecido<input className={classeInput} value={String(r.dados?.motivoVinculoDesconhecido ?? "")} onChange={e => atualizarDados(p, { motivoVinculoDesconhecido: e.target.value })} onBlur={() => void persistir(p)} /></label>}
                      {r.dados?.resultado === "NEGATIVO" && gestacoesDoAnimal(p).length > 0 && <div role="alert" className="rounded-lg border border-border p-3 space-y-3"><p>Há gestação conhecida na data. O resultado vazio não registra perda automaticamente; registre a perda ou corrija o diagnóstico antes de confirmar.</p>{painel && <AcoesReprodutivas painel={painel} animalId={p.animalId} propriedadeId={visita.propriedadeId} podeLancar={!bloqueado} onMudou={onMudou} />}</div>}
                      <label>Anotação original<input className={classeInput} value={String(r.dados?.anotacaoOriginal ?? "")} onChange={e => atualizarDados(p, { anotacaoOriginal: e.target.value })} onBlur={() => void persistir(p)} /></label>
                      {["ADIADO", "NAO_ATENDIDO"].includes(r.status ?? "") && input(p, "motivo", "Motivo do atendimento pendente")}
                    </fieldset>
                    <div className="grid gap-3"><label>Tipo de exame<SelectCampo className={classeInput} aria-label={`Tipo de exame · ${p.snapshot.brinco ?? p.ordem}`} disabled={bloqueado} value={String(r.dados?.tipoExameId ?? p.snapshot.tarefaPlanejada?.tarefa.planejadoSnapshot?.etapa.planoAvaliacao?.tipoExameId ?? (preparar?.id === p.id ? tarefaPreparada?.planejadoSnapshot?.etapa.planoAvaliacao?.tipoExameId : ""))} onValueChange={(valor) => { const tipo = tiposExame.find(t => t.id === valor); atualizarDados(p, { tipoExameId: tipo?.id, formatoExameHash: tipo?.formatoExameHash, resultados: [] }); }}><option value="">Avaliação padrão da tarefa</option>{tiposExame.filter(t => t.ativo || t.id === r.dados?.tipoExameId).map(t => <option key={t.id} value={t.id}>{nomeExame(t.id, t.nome)} · v{t.versaoFormato ?? 1}{t.ativo ? "" : " (inativo)"}</option>)}</SelectCampo></label>
                      {!r.dados?.avaliacaoContextual&&!!r.dados?.tipoExameId && <CamposResultadoExame campos={camposExameParaExibicao(r.dados?.tipoExameId, tiposExame.find(t => t.id === r.dados?.tipoExameId)?.campos ?? []).filter(c => !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo))} valores={(r.dados?.resultados as import("../sanidade/CamposExame").ObservacaoExame[]) ?? []} onChange={resultados => atualizarDados(p, { resultados })} />}
                    </div>
                  </>}
                  {atividade.tipo === "TAREFA_IATF" && r.status === "ADIADO" && <CampoDataIatf rotulo={`Nova previsão · ${p.snapshot.brinco ?? p.ordem}`} valor={r.previstaPara ?? ""} onChange={v => atualizar(p, "previstaPara", v)} onBlur={() => void persistir(p)} disabled={bloqueado} />}
                  {atividade.tipo === "TAREFA_IATF" && r.status !== "ADIADO" && r.status !== "NAO_ATENDIDO" && <CampoDataIatf rotulo={`Data realizada · ${p.snapshot.brinco ?? p.ordem}`} valor={r.realizadaEm ?? ""} onChange={v => atualizar(p, "realizadaEm", v)} onBlur={() => void persistir(p)} disabled={bloqueado} />}
                  {atividade.tipo === "INICIAR_IATF" && <>
                    <CampoDataIatf rotulo={`Início efetivo · ${p.snapshot.brinco ?? p.ordem}`} valor={r.inicioEfetivo ?? ""} onChange={v => atualizar(p, "inicioEfetivo", v)} onBlur={() => void persistir(p)} disabled={bloqueado} />
                    <p className="text-sm">{atividade.contexto?.inicioIatf
                      ? `${atividade.contexto.inicioIatf.nomeProtocolo} · versão ${atividade.contexto.inicioIatf.versaoProtocolo}`
                      : sugestoes?.protocolosIatf.find(t => t.id === atividade.contexto?.protocoloId)?.nome ?? "Atividade antiga: selecione a participação para definir o protocolo."}</p>
                    {(() => {
                      const protocoloId = atividade.contexto?.inicioIatf?.protocoloId ?? atividade.contexto?.protocoloId;
                      const temProtocolo = typeof protocoloId === "string" && protocoloId.length > 0;
                      const compativeis = (sugestoes?.participantesIatf ?? []).filter(t => t.animalId === p.animalId && !t.inicioEfetivo
                        && (!temProtocolo || t.protocoloId === protocoloId) && (t.propriedadeId == null || t.propriedadeId === visita.propriedadeId));
                      const referenciaIndisponivel = !!r.participanteIatfId && !compativeis.some(t => t.id === r.participanteIatfId);
                      return <>
                        {referenciaIndisponivel ? <>
                          <p role="alert" className="text-sm">A participação salva no rascunho deixou de estar disponível. Resolva o vínculo antes de confirmar, escolhendo uma opção compatível.</p>
                          {!temProtocolo && compativeis.length === 0 && <p className="text-sm">Nenhuma participação pendente compatível está disponível. Este início antigo exige uma participação existente.</p>}
                          <label>Participação IATF<SelectCampo aria-label={`Participação IATF · ${p.snapshot.brinco ?? p.ordem}`} className={classeInput} disabled={bloqueado} value={r.participanteIatfId ?? ""} onValueChange={(valor) => { atualizar(p, "participanteIatfId", valor); void persistir(p); }} onBlur={() => void persistir(p)}>
                            <option value={r.participanteIatfId} disabled>Participação anterior indisponível · selecione uma opção</option>
                            {temProtocolo && compativeis.length === 0 && <option value="">Criar nova participação</option>}
                            {temProtocolo && compativeis.length === 1 && <option value={compativeis[0].id}>Usar participação pendente compatível · {compativeis[0].programacaoNome ?? compativeis[0].protocoloNome ?? "programação existente"}</option>}
                            {(!temProtocolo || compativeis.length > 1) && <option value="">{temProtocolo ? "Limpar escolha anterior" : "Selecione uma participação"}</option>}
                            {(!temProtocolo || compativeis.length > 1) && compativeis.map(t => <option key={t.id} value={t.id}>{t.protocoloNome ?? "Protocolo"} · v{t.protocoloVersao ?? "?"} · {t.programacaoNome ?? "Programação"} · previsto {t.inicioPrevisto.slice(0, 10)}</option>)}
                          </SelectCampo></label>
                        </> : <>
                          
                          {compativeis.length === 1 && <p className="text-sm">Participação pendente: {compativeis[0].programacaoNome ?? compativeis[0].protocoloNome ?? "programação existente"} · previsto {compativeis[0].inicioPrevisto.slice(0, 10)}. Será reutilizada na confirmação.</p>}
                          {(compativeis.length > 1 || !temProtocolo) && select(p, "participanteIatfId", "Participação IATF", compativeis.map(t => [t.id, `${t.protocoloNome ?? "Protocolo"} · v${t.protocoloVersao ?? "?"} · ${t.programacaoNome ?? "Programação"} · previsto ${t.inicioPrevisto.slice(0, 10)}`]))}
                        </>}
                      </>;
                    })()}
                    <div><AlertasSanitarios animalId={p.animalId} data={visita.data.slice(0,10)} acao="IATF" propriedadeId={visita.propriedadeId} /><label className="flex gap-2 text-sm my-2"><input type="checkbox" aria-label={`Ciência sanitária · ${p.snapshot.brinco ?? p.ordem}`} checked={r.cienciaSanitaria === true} disabled={bloqueado} onChange={e => atualizar(p, "cienciaSanitaria", e.target.checked)} onBlur={() => void persistir(p)} />Revisei os alertas sanitários informados para este procedimento.</label></div>
                  </>}
                  {p.tarefaSanitariaId && preparar?.id !== p.id && campoDesvioSanitario(p)}
                  {atividade.tipo !== "INICIAR_IATF" && <div><Button secondary disabled={bloqueado} onClick={() => { setPreparar(p); }}>Preencher procedimento</Button>{r.dados && <p className="text-sm mt-2">Procedimento preparado no rascunho</p>}</div>}
                  <label>Anotação original{input(p, "anotacaoOriginal", "Anotação original")}</label>
                  <label>Motivo de perda, correção, descarte ou pendência{input(p, "motivo", "Motivo de perda, correção, descarte ou pendência")}</label>
                  {podeLancar && !p.fatoId && <Button secondary disabled={ocupado} onClick={() => setRevisao([p.id])}>Conferir animal</Button>}
                </div>
              </PainelCadastro>}</Fragment>;
        })}
      </div>}
      {paginacaoAtendimento()}
      </div>
      {programarIatf && painel && <PainelCadastro aberto titulo="Programar animais indicados para IATF" onFechar={() => setProgramarIatf(false)}
        rodape={<Button secondary onClick={() => setProgramarIatf(false)}>Fechar programação dos indicados</Button>}>
        <Iatf animais={indicadosIatf.map(p => ({
          animalId: p.animalId, brinco: p.snapshot.brinco ?? p.animalId, nome: p.snapshot.nome ?? null,
        }))}
          animaisIndicadosInicialmente={indicadosIatf.map(p => p.animalId)} propriedadeId={visita.propriedadeId}
          painel={painel} podeLancar={podeLancar} onMudou={onMudou} />
      </PainelCadastro>}
      {carregandoTarefa && <PainelCadastro aberto camada="sobreDetalhe" titulo="Preparar procedimento" onFechar={() => setPreparar(null)}
        rodape={<Button secondary onClick={() => setPreparar(null)}>Cancelar carregamento</Button>}>
        <EsqueletoFormulario label="Carregando os parâmetros desta tarefa" />
      </PainelCadastro>}
      {preparar && !carregandoTarefa && parametrosDaTarefaCarregados &&
        (atividade.tipo === "APLICACAO_SANITARIA" ||
          tarefaPreparada?.tipo === "APLICACAO") && (
          <FormAplicacaoServico
            animalId={preparar.animalId}
            parametrosIniciais={parametrosAplicacao}
            conteudoExtra={preparar.tarefaSanitariaId ? campoDesvioSanitario(preparar) : undefined}
            propriedadeId={visita.propriedadeId}
            momentoIatf={atividade.tipo === "TAREFA_IATF" ? rascunhos[preparar.id]?.realizadaEm || visita.data.slice(0,10) : undefined}
            dataInicial={atividade.tipo === "TAREFA_IATF" ? (rascunhos[preparar.id]?.realizadaEm || visita.data).slice(0,10) : visita.data.slice(0,10)}
            onFechar={() => setPreparar(null)}
            onSalvo={() => setPreparar(null)}
            onRegistrar={guardarProcedimento}
          />
        )}
      {preparar && !carregandoTarefa && parametrosDaTarefaCarregados &&
        atividade.tipo === "TAREFA_IATF" &&
        painel &&
        tarefaPreparada &&
        ["TENTATIVA", "AVALIACAO"].includes(tarefaPreparada.tipo) && (
          <FormReproducao
            dataInicial={(rascunhos[preparar.id]?.realizadaEm || visita.data).slice(0, 10)}
            conteudoExtra={tarefaPreparada.tipo === "TENTATIVA" && <details>
              <summary className="cursor-pointer">Informar desvio do atendimento</summary>
              <label>Motivo do desvio<textarea className={classeInput} minLength={5} maxLength={500}
                value={rascunhos[preparar.id]?.motivo ?? ""} onChange={e => atualizar(preparar, "motivo", e.target.value)} /></label>
            </details>}
            acao={
              tarefaPreparada.tipo === "TENTATIVA" ? "tentativa" : "avaliacao"
            }
            painel={painel}
            animalInicial={preparar.animalId}
            animalInicialRotulo={[preparar.snapshot.brinco, preparar.snapshot.nome].filter(Boolean).join(" · ") || undefined}
            propriedadeId={visita.propriedadeId}
            tentativaInicial={tentativaPlanejada}
            tentativaRascunho={tarefaPreparada.tipo === "TENTATIVA"
              ? rascunhos[preparar.id]?.dados as Partial<TentativaInput> | undefined : undefined}
            tipoExameInicial={tarefaPreparada.planejadoSnapshot?.etapa.planoAvaliacao?.tipoExameId}
            finalidadeInicial={tarefaPreparada.planejadoSnapshot?.etapa.planoAvaliacao?.tipo}
            onFechar={() => setPreparar(null)}
            onSalvo={() => setPreparar(null)}
            onRegistrar={guardarProcedimento}
          />
        )}
      {preparar && !carregandoTarefa && parametrosDaTarefaCarregados &&
        atividade.tipo === "TAREFA_IATF" &&
        tarefaPreparada &&
        ["MANEJO", "RETIRADA"].includes(tarefaPreparada.tipo) && (
          <PainelCadastro aberto camada="sobreDetalhe" titulo={tarefaPreparada.nome ?? "Registrar manejo"} onFechar={() => setPreparar(null)}
            rodape={<><Button secondary onClick={() => setPreparar(null)}>Cancelar</Button>
              <Button onClick={() => void guardarProcedimento({ observacao: rascunhos[preparar.id]?.anotacaoOriginal ?? "" }).then(() => setPreparar(null))}>Preparar manejo</Button></>}>
            <label className="grid gap-2">Anotação original{input(preparar, "anotacaoOriginal", "Anotação original do manejo")}</label>
          </PainelCadastro>
        )}
      {preparar && !carregandoTarefa && parametrosDaTarefaCarregados &&
        (["EXAME_SANITARIO", "INICIAR_SANITARIO"].includes(atividade.tipo) || (atividade.tipo === "TAREFA_IATF" && tarefaPreparada?.tipo === "EXAME")) && (
          <FormFatoSanitario
            conteudoExtra={<>{preparar.tarefaSanitariaId && campoDesvioSanitario(preparar)}{atividade.contexto?.finalidade === "APTIDAO_REPRODUTIVA" && <label>Retorno de aptidão informado<DatePicker className="mt-1.5" value={String(rascunhos[preparar.id]?.dados?.retornoEm ?? "")} onChange={(valor) => atualizarDados(preparar, { retornoEm: valor || undefined })} /></label>}</>}
            dataInicial={visita.data.slice(0, 10)}
            tipo={atividade.tipo === "EXAME_SANITARIO" || tarefaPreparada?.tipo === "EXAME" ? "exame" : "protocolo"}
            animalInicial={preparar.animalId}
            propriedadeId={visita.propriedadeId}
            cadastroInicial={tarefaPreparada?.planejadoSnapshot?.etapa.planoExame?.tipoExameId ?? tarefaPreparada?.tipoExameId ?? String(atividade.contexto?.[atividade.tipo === "INICIAR_SANITARIO" ? "protocoloId" : "tipoExameId"] ?? "")}
            fixo
            onFechar={() => setPreparar(null)}
            onSalvo={() => setPreparar(null)}
            onRegistrar={guardarProcedimento}
          />
        )}
      {!avaliacaoIndividual && <div className="visita-rodape"><div><strong>{confirmados} procedimentos confirmados</strong><small>{idsComResultado.length} resultado(s) em rascunho neste grupo · {selecionadosPendentes.length ? `${selecionadosPendentes.length} selecionados para conferência` : "nenhum procedimento é executado ao preencher"}</small></div><div className="visita-acoes"><button className="visita-botao primario" aria-label={selecionadosPendentes.length ? `Revisar selecionados (${selecionadosPendentes.length})` : `Conferir resultados (${idsConferencia.length})`} disabled={!podeLancar || ocupado || !idsConferencia.length} onClick={()=>setRevisao(idsConferencia)}>Conferir {idsConferencia.length || ""} resultados</button></div></div>}
    </section>
  );
}
