import { PaginacaoSequencial } from "@/components/PaginacaoSequencial";
import { nomeExame } from "./nomeExame";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import { AplicacoesTablet } from "./AplicacoesTablet";
import { escalaRegistrada, ResultadoVisualExame } from "./ResultadoVisualExame";
import { ConsultaExames, ConsultaCarencias } from "./ConsultasSanitariasVisuais";
import { AgendaCuidados } from "./AgendaCuidados";
import { AgendaCalendario } from "./AgendaCalendario";
import { ParticipacaoProtocolo } from "../protocolos/ParticipacaoProtocolo";
import { CasosPorDoenca, type ResumoOcorrencias } from "./CasosPorDoenca";
import type { ColunaTabela } from "@/financeiro/financeiro-ui";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { PeriodoFinanceiroControl } from "@/financeiro/PeriodoFinanceiroControl";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { linkFichaAnimal } from "../lib/navegacao";
import { ListaAnimais } from "../telas/ListaAnimais";
import { LinkInterno } from "../../../components/LinkInterno";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { RegularizacaoTarefa } from "./RegularizacaoTarefa";
import type { EventoRegularizacao } from "../reproducao/RegularizarOrigem";
import { DestinoConsumo, administracaoMantida, type SituacaoAdministracao, type DestinoConsumoSanitario } from "./DestinoConsumo";
import { Button as UiButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SubTabs } from "../../../components/SubTabs";
import { navegarPara } from "../../../router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Ban, ChevronDown, ClipboardList, MoreHorizontal, Plus, Search, HeartPulse, Stethoscope } from "lucide-react";
import {
  Button,
  ErrorBox,
  hoje,
  PageHeader,
  PaginaFinanceira,
  Panel, TabelaFinanceira,
} from "../../../financeiro/financeiro-ui";
import {
  CampoFormulario,
  classeInput,
  PainelCadastro,
} from "../../../financeiro/PainelCadastro";
import { DatePicker } from "../../../components/DatePicker";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { getUsuario } from "../../../lib/auth";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import "./sanidade.css";
import { Paginacao } from "../ui";
import { SkeletonSanitario } from "./SkeletonSanitario";
import { buscarFichaAnimal, listarAnimais, listarLotes } from "../api";
import type { AnimalResumo, Lote } from "../types";
import {
  reqSanidade,
  listarServicos,
  type ServicoSanitario,
  type AplicacaoSanitaria,
  type CarenciaAnimal,
} from "./api";
import { RateioServico } from "./RateioServico";
import { SanidadeAnimal } from "./SanidadeAnimal";
import type { Doenca, TipoExame } from "./CadastrosSanitarios";
import { ResultadoExame, type ExameResultado } from "./ResultadoExame";
import {
  FormAplicacaoServico,
  type TarefaAplicacao,
} from "./FormAplicacaoServico";
import { EsqueletoLista } from "../../../components/Esqueleto";

type LinhaCarencia = CarenciaAnimal & { animal: { id: string; brinco: string; nome: string | null } };
type PaginaCarencias = PaginaSanitaria<LinhaCarencia> & { vigentes: number; proximaExpiracao: string | null };

type Ocorrencia = {
  id: string;
  propriedadeId: number;
  animalId: string;
  inicio: string;
  fim: string | null;
  status: string;
  doenca: { id?: string; nome: string };
  desfecho: string | null;
  _count: { aplicacoes: number; exames: number; execucoes: number };
};
type Exame = ExameResultado & {
  propriedadeId: number;
  animalId: string;
  data: string;
  status: string;
  tipoExame: { id?: string; nome: string };
  tipoExameId?: string;
};
type Tarefa = {
  regularizacaoPendente?:boolean; historicoRegularizacao?:EventoRegularizacao[]; propriedadeRegularizacaoId?:number | null;
  id: string;
  etapaId: string;
  propriedadeAtualId?: number | null;
  rodada?: { id: string; nome: string } | null;
  execucaoId: string;
  previstaPara: string;
  situacao: string;
  parametros: {
    tipo: string;
    tipoAplicacaoNomeSnapshot?: string;
    produtoId: string;
    tipoAplicacaoId: string;
    dose: string;
    unidade: string;
    tipoExameId: string;
  };
  execucao: {
    animalId: string;
    rodada?: { id: string; nome: string } | null;
    animal?: { id: string; brinco: string; nome: string | null };
    propriedadeId: number;
    canceladaEm?:string | null;
    protocolo: { nome: string; versao: number };
  };
};
type Protocolo = {
  id: string;
  nome: string;
  versao: number;
  ativo: boolean;
  publicadoEm: string | null;
};
type Aba = "animais" | "agenda" | "ocorrencias" | "aplicacoes" | "exames" | "carencias";
type Painel =
  | { tipo: "ocorrencia" }
  | { tipo: "exame" }
  | { tipo: "protocolo" }
  | {
      tipo:
        | "encerrar"
        | "anular-ocorrencia"
        | "anular-aplicacao"
        | "dispensar"
        | "cancelar"
        | "adiar";
      id: string;
    };

const classeAcao = "inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border border-border px-2 text-sm text-ink hover:bg-surface-2";
const classeAcaoEncerrar = `${classeAcao} sanidade-acao-encerrar`;
const classeAcaoAnular = `${classeAcao} sanidade-acao-anular`;
const ABAS: Aba[] = [
  "agenda",
  "animais",
  "ocorrencias",
  "aplicacoes",
  "exames",
  "carencias",
];

const estadoDaUrl = () => {
  const p = new URLSearchParams(window.location.search);
  const aba = p.get("aba") as Aba | null;
  const abaDoDetalhe: Record<string, Aba> = { aplicacao: "aplicacoes", exame: "exames", ocorrencia: "ocorrencias", execucao: "agenda" };
  return {
    aba: aba && ABAS.includes(aba)
      ? aba
      : p.get("aplicacaoId")
        ? ("aplicacoes" as Aba)
        : (abaDoDetalhe[p.get("detalheTipo") ?? ""] ?? "agenda"),
    visaoAgenda: p.get("visaoAgenda") === "cuidados" ? "cuidados" : p.get("visaoAgenda") === "tarefas" || (!p.has("visaoAgenda") && p.get("detalheTipo") === "execucao") ? "tarefas" : "rodadas",
    aplicacaoId: p.get("aplicacaoId") ?? "",
    animalId: p.get("animalId") ?? "",
    buscaAnimal: p.get("buscaAnimal") ?? "",
    loteId: p.get("loteId") ?? "",
    de: p.get("de") ?? "",
    ate: p.get("ate") ?? "",
    situacao: p.get("situacao") ?? "",
    pagina: Math.max(1, Number(p.get("pagina")) || 1),
    detalheTipo: p.get("detalheTipo") ?? "",
    detalheId: p.get("detalheId") ?? "",
    detalhePropriedadeId: p.get("propriedadeId") ?? "",
  };
};

import { DetalheSanitario } from "./DetalheSanitario";
import { PainelDetalheSanitario } from "./PainelDetalheSanitario";
import { dataAplicacaoSanitaria, dataSanitaria, nomeAnimalSanitario, resultadoExameSanitario } from "./rotulos";
import { PrazoCarencia, EstadoSanitario, rotuloTarefaSanitaria } from "./IndicadoresSanitarios";
import { AgendaRodadas } from "./AgendaRodadas";
import { FormRodada } from "./FormRodada";
import { ExecutarEtapa } from "./ExecutarEtapa";
import type { TarefaRodada } from "./rodadas-api";
import type { PaginaSanitaria } from "./rodadas-api";
import { FormFatoSanitario, type TipoFatoSanitario } from "./FormFatoSanitario";
import { Empty } from "@/financeiro/financeiro-ui";
import { ICONES_TABELA } from "../../../components/iconesTabela";

export function Sanidade(props: { podeLancar: boolean }) {
  const [url,setUrl]=useState(() => window.location.pathname + window.location.search);
  const caminho = url.split("?")[0];
  useEffect(()=>{const atualizar=()=>setUrl(window.location.pathname + window.location.search);window.addEventListener("popstate",atualizar);return()=>window.removeEventListener("popstate",atualizar);},[]);
  if (caminho === "/pecuaria/sanidade/tablet" || caminho.startsWith("/pecuaria/sanidade/tablet/")) return <AplicacoesTablet caminho={caminho} sitio={Number(new URLSearchParams(window.location.search).get("sitio")) || getPropriedadeAtiva()} />;
  return caminho.endsWith("/calendario") ? <AgendaCalendario /> : <SanidadeRotina {...props} />;
}
function SanidadeRotina({ podeLancar }: { podeLancar: boolean }) {
  const participacaoRota = window.location.pathname.match(/^\/pecuaria\/sanidade\/participacoes\/([^/]+)\/?$/);
  if (participacaoRota) return <ParticipacaoProtocolo key={participacaoRota[1]} id={decodeURIComponent(participacaoRota[1])} tipo="SANITARIO" propriedadeId={Number(new URLSearchParams(window.location.search).get("sitio")) || getPropriedadeAtiva() || undefined} podeLancar={podeLancar} />;
  return <ConteudoSanidade podeLancar={podeLancar}/>;
}
function ConteudoSanidade({ podeLancar }: { podeLancar: boolean }) {
  const [rateando, setRateando] = useState(false);
  const [servicosGerenciamento, setServicosGerenciamento] = useState<ServicoSanitario[]>([]);
  const [erroServicos, setErroServicos] = useState<string | null>(null);
  const [carregandoServicos, setCarregandoServicos] = useState(false);
  const [repetirServicos, setRepetirServicos] = useState(0);
  const usuario = getUsuario();
  const podeGerenciarServicos = podeLancar && !!usuario && (usuario.dono || (usuario.areas.includes("financeiro") && usuario.areas.includes("pecuaria")));
  useEffect(() => {
    if (!rateando) return;
    let vivo = true; setCarregandoServicos(true); setErroServicos(null);
    listarServicos().then((lista) => { if (vivo) setServicosGerenciamento(lista); }).catch((e: unknown) => { if (vivo) setErroServicos(e instanceof Error ? e.message : String(e)); }).finally(() => { if (vivo) setCarregandoServicos(false); });
    return () => { vivo = false; };
  }, [rateando, repetirServicos]);
  const [abaSolicitada, setAba] = useState<Aba>(() => estadoDaUrl().aba);
  const aba = abaSolicitada === "animais" && !podeLancar ? "agenda" : abaSolicitada;
  const naAbaAnimais = aba === "animais";
  const abasSanidade = useRef<HTMLDivElement>(null);
  const focarAba = useRef(false);
  useEffect(() => {
    const container = abasSanidade.current?.querySelector<HTMLElement>('[role="tablist"]');
    const selecionada = container?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!container || !selecionada) return;
    if (focarAba.current) {
      focarAba.current = false;
      selecionada.focus({ preventScroll: true });
    }
    const area = container.getBoundingClientRect();
    const alvo = selecionada.getBoundingClientRect();
    if (alvo.right > area.right) container.scrollLeft += alvo.right - area.right;
    else if (alvo.left < area.left) container.scrollLeft -= area.left - alvo.left;
  }, [aba]);
  const [visaoAgenda, setVisaoAgenda] = useState(() => estadoDaUrl().visaoAgenda);
  const [rodadaId, setRodadaId] = useState(() => new URLSearchParams(window.location.search).get("rodadaId") ?? "");
  const [executandoEtapa, setExecutandoEtapa] = useState<TarefaRodada[] | null>(null);
  const [aplicacaoId, setAplicacaoId] = useState(
    () => estadoDaUrl().aplicacaoId,
  );
  const [detalhe, setDetalhe] = useState<{ tipo: string; id: string } | null>(
    () => {
      const url = estadoDaUrl();
      return url.detalheTipo && url.detalheId
        ? { tipo: url.detalheTipo, id: url.detalheId }
        : url.aplicacaoId ? { tipo: "aplicacao", id: url.aplicacaoId } : null;
    },
  );
  const [detalheConteudo, setDetalheConteudo] = useState<unknown>(null);
  const [detalhePropriedadeId, setDetalhePropriedadeId] = useState(() => estadoDaUrl().detalhePropriedadeId);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [recarregarDetalhe, setRecarregarDetalhe] = useState(0);
  const [animais, setAnimais] = useState<AnimalResumo[]>([]);
  const [buscaAnimal, setBuscaAnimal] = useState(() => estadoDaUrl().buscaAnimal);
  const [carencias, setCarencias] = useState<LinhaCarencia[]>([]);
  const [totalCarencias, setTotalCarencias] = useState(0);
  const [qtdEmCarencia, setQtdEmCarencia] = useState<number | null>(null);
  const [proximaExpiracao, setProximaExpiracao] = useState<string | null>(null);
  const [revisaoCarencias, setRevisaoCarencias] = useState(0);
  const sitioConsulta = getPropriedadeAtiva();
  const atualizacaoLista = aba === "carencias" ? revisaoCarencias : 0;
  useEffect(() => {
    if (!proximaExpiracao) return;
    const prazo = new Date(proximaExpiracao).getTime() - Date.now();
    const timer = window.setTimeout(() => {
      setProximaExpiracao(null);
      setRevisaoCarencias(v => v + 1);
    }, Math.min(2_147_483_647, Math.max(1000, prazo)));
    return () => window.clearTimeout(timer);
  }, [proximaExpiracao]);
  const [animalId, setAnimalId] = useState(() => estadoDaUrl().animalId);
  const [loteId, setLoteId] = useState(() => estadoDaUrl().loteId);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [pagina, setPagina] = useState(() => estadoDaUrl().pagina);
  const [servicos, setServicos] = useState<ServicoSanitario[]>([]);
  const [servicoId, setServicoId] = useState("");
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [ocorrenciaId, setOcorrenciaId] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [aplicacoes, setAplicacoes] = useState<AplicacaoSanitaria[]>([]);
  const [doencaVisual, setDoencaVisual] = useState(() => new URLSearchParams(window.location.search).get("doencaId") ?? "");
  const [resumoOcorrencias, setResumoOcorrencias] = useState<ResumoOcorrencias | null>(null);
  const [totalOcorrencias, setTotalOcorrencias] = useState(0);
  const [ocorrenciasPaginadas, setOcorrenciasPaginadas] = useState(false);
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([]);
  const [exames, setExames] = useState<Exame[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [totalTarefas, setTotalTarefas] = useState(0);
  const [doencas, setDoencas] = useState<Doenca[]>([]);
  const [tiposExame, setTiposExame] = useState<TipoExame[]>([]);
  const [protocolos, setProtocolos] = useState<Protocolo[]>([]);
  const [revisao, setRevisao] = useState(0);
  const [aplicacaoSalvaId, setAplicacaoSalvaId] = useState<string | null>(null);
  const [aplicacaoSalvaPropriedadeId, setAplicacaoSalvaPropriedadeId] = useState<number | undefined>();
  function atualizarAplicacao(id?: string, propriedadeIdFato?: number) {
    if (id) { setAplicacaoSalvaId(id); setAplicacaoSalvaPropriedadeId(propriedadeIdFato); }
    setRevisao((v) => v + 1);
  }
  const [painel, setPainel] = useState<Painel | null>(null);
  const [iniciandoCiclo, setIniciandoCiclo] = useState(false);
  const [cicloSalvoId, setCicloSalvoId] = useState("");
  const [novoFato, setNovoFato] = useState<TipoFatoSanitario | null>(null);
  const [animalDaAcao, setAnimalDaAcao] = useState<{ animalId: string; propriedadeId: number } | null>(null);
  const [tarefaAplicacao, setTarefaAplicacao] =
    useState<TarefaAplicacao | null>(null);
  const [tarefaExameId, setTarefaExameId] = useState<string | null>(null);
  const [cadastroId, setCadastroId] = useState("");
  const [data, setData] = useState(hoje());
  const [administracao, setAdministracao] = useState<SituacaoAdministracao>("");
  const [destinoConsumo, setDestinoConsumo] = useState<DestinoConsumoSanitario | "">("");
  const [texto, setTexto] = useState("");
  const [dataAdiamento, setDataAdiamento] = useState("");
  const [confirmarSobreposicao, setConfirmarSobreposicao] = useState(false);
  const [exigeSobreposicao, setExigeSobreposicao] = useState(false);
  const [resultado, setResultado] = useState("");
  const [de, setDe] = useState(() => estadoDaUrl().de);
  const [ate, setAte] = useState(() => estadoDaUrl().ate);
  const [situacao, setSituacao] = useState(() => estadoDaUrl().situacao);
  useEffect(() => { if (aba === "ocorrencias" && !situacao) setSituacao("ABERTA"); }, [aba, situacao]);
  const edicaoFiltros = useRascunhoConsulta({ animalId, loteId, de, ate, situacao, buscaAnimal, doencaVisual }, { animalId: "", loteId: "", de: "", ate: "", situacao: "", buscaAnimal: "", doencaVisual: "" }, v => { setDoencaVisual(v.doencaVisual); setAnimalId(v.animalId); setLoteId(v.loteId); setDe(v.de); setAte(v.ate); setSituacao(v.situacao); setBuscaAnimal(v.buscaAnimal); setPagina(1); });

  const [erro, setErro] = useState<string | null>(null);
  const [carregandoAba, setCarregandoAba] = useState(false);
  const [erroAba, setErroAba] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const animal = animais.find((a) => a.id === animalId);
  const carenciasIndividuais = aba === "carencias" && !!animalId;
  useEffect(() => {
    setConfirmarSobreposicao(false);
    setExigeSobreposicao(false);
  }, [cadastroId, data, animalId]);
  useEffect(() => {
    const restaurar = () => {
      const url = estadoDaUrl();
      setIniciandoCiclo(false);
      setAba(url.aba); setAnimalId(url.animalId); setLoteId(url.loteId); setBuscaAnimal(url.buscaAnimal);
      setDoencaVisual(new URLSearchParams(window.location.search).get("doencaId") ?? "");
      setVisaoAgenda(url.visaoAgenda);
      setRodadaId(new URLSearchParams(window.location.search).get("rodadaId") ?? "");
      setDe(url.de); setAte(url.ate); setSituacao(url.situacao); setPagina(url.pagina);
      setAplicacaoId(url.aplicacaoId); setDetalhePropriedadeId(url.detalhePropriedadeId);
      setDetalhe(url.detalheTipo && url.detalheId ? { tipo: url.detalheTipo, id: url.detalheId } : url.aplicacaoId ? { tipo: "aplicacao", id: url.aplicacaoId } : null);
    };
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  useEffect(() => {
    const params = new URLSearchParams();
    const preferencias = new URLSearchParams(window.location.search);
    const sitio = preferencias.get("sitio");
    if (sitio) params.set("sitio", sitio);
    if (naAbaAnimais) {
      // A lista tem seus próprios filtros. Não levar a situação de um exame ou de uma ocorrência para o rebanho.
      if (preferencias.get("aba") !== "animais") {
        params.set("aba", "animais");
        window.history.replaceState(window.history.state, "", window.location.pathname + "?" + params);
      }
      return;
    }
    for (const chave of ["visualCiclos"]) { const valor = preferencias.get(chave); if (valor) params.set(chave, valor); }
    if (aba === "ocorrencias" && doencaVisual) params.set("doencaId", doencaVisual);
    if (aba === "agenda" && rodadaId) { const atual = new URLSearchParams(window.location.search); for (const chave of ["protocoloContexto", "protocoloBusca", "protocoloSituacao", "abaCiclo", "etapaId", "paginaEtapas", "paginaParticipantes", "paginaTarefas"]) { const v = atual.get(chave); if (v) params.set(chave, v); } }
    params.set("aba", aba);
    if (aba === "agenda") { params.set("visaoAgenda", visaoAgenda); if (rodadaId) params.set("rodadaId", rodadaId); }
    for (const [k, v] of Object.entries({
      animalId,
      buscaAnimal,
      loteId,
      de,
      ate,
      situacao,
      aplicacaoId,
    }))
      if (v) params.set(k, v);
    if (pagina > 1) params.set("pagina", String(pagina));
    if (detalhe) {
      params.set("detalheTipo", detalhe.tipo);
      params.set("detalheId", detalhe.id);
      if (detalhePropriedadeId) params.set("propriedadeId", detalhePropriedadeId);
    }
    const url = `${window.location.pathname}?${params}`;
    if (url !== `${window.location.pathname}${window.location.search}`)
      window.history.replaceState(null, "", url);
  }, [aba, animalId, buscaAnimal, loteId, de, ate, situacao, pagina, aplicacaoId, detalhe, detalhePropriedadeId, visaoAgenda, rodadaId, doencaVisual]);
  useEffect(() => {
    if (!detalhe) {
      setDetalheConteudo(null);
      setErroDetalhe(null);
      return;
    }
    let vivo = true;
    const recursos: Record<string, string> = {
      ocorrencia: "ocorrencias",
      aplicacao: "aplicacoes",
      exame: "exames",
      execucao: "execucoes",
    };
    const recurso = recursos[detalhe.tipo];
    if (!recurso) {
      setErroDetalhe("Tipo de detalhe desconhecido.");
      return;
    }
    setErroDetalhe(null);
    setDetalheConteudo(null);
    reqSanidade<unknown>(`/${recurso}/${encodeURIComponent(detalhe.id)}${detalhePropriedadeId ? `?propriedadeId=${encodeURIComponent(detalhePropriedadeId)}` : ""}`)
      .then((v) => {
        if (vivo) setDetalheConteudo(v);
      })
      .catch((e: unknown) => {
        if (vivo) setErroDetalhe(e instanceof Error ? e.message : String(e));
      });
    return () => {
      vivo = false;
    };
  }, [detalhe, detalhePropriedadeId, recarregarDetalhe]);
  useEffect(() => {
    if (naAbaAnimais) return;
    let vivo = true;
    Promise.allSettled([
      listarAnimais({ pageSize: 100, busca: buscaAnimal }),
      listarLotes(),
      animalId ? buscarFichaAnimal(animalId) : Promise.resolve(null),
    ])
      .then(([a, l, ficha]) => {
        if (!vivo) return;
        if (a.status === "fulfilled") {
          const itens = a.value.itens;
          if (
            ficha.status === "fulfilled" &&
            ficha.value &&
            !itens.some((i) => i.id === ficha.value!.id)
          )
            itens.push(ficha.value);
          setAnimais(itens);
        }
        if (l.status === "fulfilled") setLotes(l.value);
        else
          setErro(
            l.reason instanceof Error ? l.reason.message : String(l.reason),
          );
      })
      .catch((e: unknown) => {
        if (vivo) setErro(e instanceof Error ? e.message : String(e));
      });
    return () => {
      vivo = false;
    };
  }, [animalId, buscaAnimal, naAbaAnimais]);
  useEffect(() => {
    if (aba === "animais") return;
    let vivo = true;
    setCarregandoAba(true);
    setErroAba(null);
    setTarefas([]); setTotalTarefas(0); setOcorrencias([]); setResumoOcorrencias(null); setTotalOcorrencias(0); setOcorrenciasPaginadas(false); setAplicacoes([]); setExames([]); setCarencias([]); setTotalCarencias(0);
    if (aba === "carencias") { setQtdEmCarencia(null); setProximaExpiracao(null); }
    if (aba === "agenda" && visaoAgenda === "cuidados") { setCarregandoAba(false); return () => { vivo = false; }; }
    if (aba === "carencias" && animalId) {
      setCarregandoAba(false);
      return () => { vivo = false; };
    }
    const params = new URLSearchParams({
      pagina: String(pagina),
      porPagina: "50",
    });
    if (animalId) params.set("animalId", animalId);
    if (buscaAnimal.trim()) params.set("buscaAnimal", buscaAnimal.trim());
    if (loteId) params.set("loteId", loteId);
    if (de) params.set("de", de);
    if (ate) params.set("ate", ate);
    if (aba === "ocorrencias" && doencaVisual) params.set("doencaId", doencaVisual);
    if (situacao) params.set("situacao", situacao);
    const q = "?" + params.toString();
    const requisicoes: Record<Exclude<Aba, "animais">, () => Promise<unknown>> = {
      agenda: () => reqSanidade<PaginaSanitaria<Tarefa>>(`/tarefas${q}&paginado=true&ordenacaoTarefas=prioridade`),
      ocorrencias: () => reqSanidade<PaginaSanitaria<Ocorrencia> & { resumo: ResumoOcorrencias }>(`/ocorrencias${q}&paginado=true`),
      aplicacoes: () => reqSanidade<AplicacaoSanitaria[]>(`/aplicacoes${q}`),
      exames: () => reqSanidade<Exame[]>(`/exames${q}`),
      carencias: () => reqSanidade<PaginaCarencias>(`/carencias${q}&paginado=true`),
    };
    const extras = Promise.allSettled([
      reqSanidade<Doenca[]>("/doencas"),
      reqSanidade<TipoExame[]>("/tipos-exame"),
      reqSanidade<Protocolo[]>("/protocolos"),
    ]).then(([d, te, p]) => {
      if (!vivo) return;
      if (d.status === "fulfilled") setDoencas(d.value);
      if (te.status === "fulfilled") setTiposExame(te.value);
      if (p.status === "fulfilled") setProtocolos(p.value);
    });
    requisicoes[aba]().then(async (value) => {
      if (!vivo) return;
      if (aba === "agenda") { const p = value as PaginaSanitaria<Tarefa>; setTarefas(p.itens ?? []); setTotalTarefas(p.total ?? 0); }
      if (aba === "ocorrencias") {
        if (Array.isArray(value)) { setOcorrencias(value as Ocorrencia[]); } else {
          const p = value as PaginaSanitaria<Ocorrencia> & { resumo: ResumoOcorrencias };
          setOcorrencias(p.itens ?? []); setTotalOcorrencias(p.total ?? 0); setResumoOcorrencias(p.resumo ?? null); setOcorrenciasPaginadas(true);
        }
      }
      if (aba === "aplicacoes") {
        const lista = value as AplicacaoSanitaria[];
        setAplicacoes(lista);
        const ids = [
          ...new Set(
            lista
              .filter((i) => !i.animal)
              .map((i) => i.animalId)
              .filter(
                (id): id is string => !!id && !animais.some((a) => a.id === id),
              ),
          ),
        ];
        const fichas = await Promise.allSettled(
          ids.map((id) => buscarFichaAnimal(id)),
        );
        if (vivo)
          setAnimais((atual) => [
            ...atual,
            ...fichas.flatMap((f) =>
              f.status === "fulfilled" ? [f.value] : [],
            ),
          ]);
      }
      if (aba === "exames") setExames(value as Exame[]);
      if (aba === "carencias") {
        const p = value as PaginaCarencias;
        const ultimaPagina = Math.max(1, Math.ceil(p.total / 50));
        if (pagina > ultimaPagina) { setPagina(ultimaPagina); return; }
        setCarencias(p.itens ?? []);
        setTotalCarencias(p.total ?? 0);
        setQtdEmCarencia(p.vigentes ?? null);
        setProximaExpiracao(p.proximaExpiracao ?? null);
      }
    })
      .catch((e: unknown) => {
        if (vivo) setErroAba(`${aplicacaoSalvaId ? "Aplicação salva. Não conseguimos atualizar a consulta. Tente novamente. " : ""}${e instanceof Error ? e.message : String(e)}`);
      })
      .finally(() => {
        if (vivo) setCarregandoAba(false);
      });
    void extras;
    return () => {
      vivo = false;
    };
  }, [aba, visaoAgenda, animalId, buscaAnimal, loteId, de, ate, situacao, pagina, revisao, doencaVisual, sitioConsulta, atualizacaoLista]);
  useEffect(() => {
    setServicos([]);
    setServicoId("");
    if (animal?.propriedade)
      listarServicos(animal.propriedade.id)
        .then(setServicos)
        .catch((e: unknown) =>
          setErro(e instanceof Error ? e.message : String(e)),
        );
  }, [animal?.propriedade?.id]);
  function abrir(p: Painel) {
    if (p.tipo === "protocolo" && !animalId) { setIniciandoCiclo(true); return; }
    if (p.tipo === "ocorrencia" || p.tipo === "exame" || p.tipo === "protocolo") { setNovoFato(p.tipo); setCadastroId(""); setTarefaExameId(null); setAnimalDaAcao(null); return; }
    setDestinoConsumo(""); setAdministracao("");
    setPainel(p);
    setCadastroId("");
    setTexto("");
    setResultado("");
    setData(hoje());
    setDataAdiamento("");
    setConfirmarSobreposicao(false);
    setExigeSobreposicao(false);
    setTarefaExameId(null);
    setServicoId("");
    setResponsavel(RESPONSAVEL_VAZIO);
    setOcorrenciaId("");
    setChave(crypto.randomUUID());
  }
  const nomeAnimal = (id: string) => {
    const a = animais.find((v) => v.id === id);
    return a
      ? `${a.brinco}${a.nome ? ` · ${a.nome}` : ""}`
      : "Animal não identificado";
  };
  const aplicacaoSelecionada = aplicacoes.find((a) => a.id === aplicacaoId);
  const linkFato = (id: string, fatoId?: string) =>
    `/pecuaria/sanidade?aba=${aba}&animalId=${encodeURIComponent(id)}${fatoId ? `&aplicacaoId=${encodeURIComponent(fatoId)}` : ""}`;
  const abrirDetalhe = (tipo: string, id: string, propriedadeId?: number | null) => {
    const params = new URLSearchParams(window.location.search);
    params.set("detalheTipo", tipo); params.set("detalheId", id);
    if (propriedadeId != null) { params.set("propriedadeId", String(propriedadeId)); setDetalhePropriedadeId(String(propriedadeId)); }
    if (!detalhe) window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setDetalhe({ tipo, id });
  };
  function fecharDetalhe() { setDetalhe(null); setAplicacaoId(""); }
  const situacaoCorresponde = (
    s: string,
    fim?: string | null,
    resultado?: unknown,
  ) => {
    if (!situacao) return true;
    if (situacao === "ABERTA") return !fim;
    if (situacao === "ENCERRADA") return !!fim;
    if (situacao === "AGUARDANDO_RESULTADO")
      return resultado == null || resultado === "";
    if (situacao === "RESULTADO_INFORMADO") return resultado != null && resultado !== "";
    if (situacao === "ORIGEM_PENDENTE") return true;
    if (situacao === "ATRASADA") return s === "PENDENTE";
    if (situacao === "CARÊNCIA_VIGENTE" || situacao === "CARÊNCIA_DESCONHECIDA")
      return true;
    return s === situacao;
  };
  const noPeriodo = (
    d: string,
    s: string,
    fim?: string | null,
    resultado?: unknown,
  ) =>
    (!de || d.slice(0, 10) >= de) &&
    (!ate || d.slice(0, 10) <= ate) &&
    situacaoCorresponde(s, fim, resultado);
  async function salvar() {
    if (!painel || ocupado) return;
    const propriedadeId = animalDaAcao?.propriedadeId ?? animal?.propriedade?.id;
    if (!propriedadeId) {
      setErro("Selecione um animal neste sítio antes de registrar uma ação.");
      return;
    }
    setOcupado(true);
    setErro(null);
    let path: string;
    let body: object;
    if (painel.tipo === "ocorrencia") {
      path = "/ocorrencias";
      body = {
        animalId,
        propriedadeId,
        doencaId: cadastroId,
        inicio: data,
        observacao: texto || null,
      };
    } else if (painel.tipo === "exame") {
      const tipo = tiposExame.find((t) => t.id === cadastroId);
      path = "/exames";
      body = {
        animalId,
        propriedadeId,
        tipoExameId: cadastroId,
        data,
        tarefaId: tarefaExameId,
        operacaoServicoId: servicoId || null,
        responsavel: null,
        ...responsavelParaPayload(responsavel),
        ocorrenciaId: ocorrenciaId || null,
        ...(resultado === ""
          ? {}
          : tipo?.tipoResultado === "NUMERO"
            ? { resultadoNumero: Number(resultado) }
            : tipo?.tipoResultado === "OPCAO"
              ? { resultadoOpcao: resultado }
              : { resultadoTexto: resultado }),
      };
    } else if (painel.tipo === "protocolo") {
      path = "/execucoes";
      body = {
        animalId,
        propriedadeId,
        protocoloId: cadastroId,
        inicio: data,
        ocorrenciaId: ocorrenciaId || null,
        operacaoServicoId: servicoId || null,
        ...(confirmarSobreposicao
          ? { confirmarSobreposicao: true, justificativaSobreposicao: texto }
          : {}),
      };
    } else if (painel.tipo === "adiar") {
      path = `/tarefas/${painel.id}/adiamento`;
      body = { propriedadeId, previstaPara: dataAdiamento, motivo: texto };
    } else if (painel.tipo === "encerrar") {
      path = `/ocorrencias/${painel.id}/encerramento`;
      body = { propriedadeId, fim: data, desfecho: texto };
    } else {
      path =
        painel.tipo === "anular-ocorrencia"
          ? `/ocorrencias/${painel.id}/anulacao`
          : painel.tipo === "anular-aplicacao"
            ? `/aplicacoes/${painel.id}/anulacao`
            : painel.tipo === "cancelar"
              ? `/execucoes/${painel.id}/cancelamento`
              : `/tarefas/${painel.id}/dispensa`;
      body =
        painel.tipo === "dispensar"
          ? { propriedadeId, motivo: texto }
          : { propriedadeId, motivo: texto };
    }
    if (painel.tipo === "anular-aplicacao") {
      if (!destinoConsumo) { setErro("Selecione o destino físico do material."); setOcupado(false); return; }
      if (destinoConsumo === "MANTER_CONSUMO" && !administracao) { setErro("Informe a situação da administração neste animal."); setOcupado(false); return; }
      body = {...body, destinoConsumo, ...(destinoConsumo === "MANTER_CONSUMO" && administracao ? {administracaoMantida: administracaoMantida(administracao)} : {})};
    }
    try {
      await reqSanidade(
        painel.tipo === "exame"
          ? "/exames/coletivos"
          : painel.tipo === "protocolo"
            ? "/execucoes/coletivas"
            : path,
        {
          method: "POST",
          body: JSON.stringify(
            painel.tipo === "exame" || painel.tipo === "protocolo"
              ? { chave, propriedadeId, itens: [body] }
              : body,
          ),
        },
      );
      setPainel(null);
      setRevisao((v) => v + 1);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (
        painel.tipo === "protocolo" &&
        /protocolo pendente|sobreposição/i.test(msg)
      ) {
        setExigeSobreposicao(true);
        setErro(
          "Já existe uma execução deste protocolo com tarefas pendentes. Confirme a sobreposição e informe o motivo para prosseguir.",
        );
      } else setErro(msg);
    } finally {
      setOcupado(false);
    }
  }
  const [agoraCarencias, setAgoraCarencias] = useState(Date.now());
  useEffect(() => {
    if (aba !== "carencias") return;
    const atualizar = () => setAgoraCarencias(Date.now());
    const timer = window.setInterval(atualizar, 1000);
    window.addEventListener("focus", atualizar);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", atualizar); };
  }, [aba]);
  const opcoesSituacao: string[][] = (aba === "agenda"
              ? [
                  ["PENDENTE", "Pendente"],
                  ["ATRASADA", "Atrasada"],
                  ["REALIZADA", "Realizada"],
                  ["DISPENSADA", "Dispensada"],
                  ["EXECUCAO_CANCELADA", "Execução cancelada"],
                  ["REGULARIZACAO_PENDENTE", "Regularização pendente"],
                  ["ENCERRADA_SEM_SUBSTITUICAO", "Encerrada sem substituição"],
                ]
              : aba === "ocorrencias"
                ? [
                    ["ABERTA", "Aberta"],
                    ["ENCERRADA", "Encerrada"],
                    ["ANULADO", "Anulada"],
                  ]
                : aba === "exames"
                  ? [
                      ["AGUARDANDO_RESULTADO", "Aguardando resultado"],
                      ["RESULTADO_INFORMADO", "Com resultado"],
                      ["ANULADO", "Anulados"],
                    ]
                  : aba === "carencias"
                    ? [
                        ["CARÊNCIA_VIGENTE", "Carência vigente"],
                        ["CARÊNCIA_DESCONHECIDA", "Prazo não informado"],
                      ]
                    : [
                        ["VALIDO", "Válida"],
                        ["ORIGEM_PENDENTE", "Origem pendente"],
                        ["ANULADO", "Anulada"],
                      ]
            );
  const limparFiltros = () => {
    setAnimalId(""); setLoteId(""); setDe(""); setAte(""); setSituacao(""); setBuscaAnimal(""); setPagina(1);
  };
  const filtrosAtivos = [
    ...(animalId ? [{ chave: "animal", naBarra: true, rotulo: `Animal: ${animal ? nomeAnimalSanitario(animal) : "Animal selecionado"}`, limpar: () => setAnimalId("") }] : []),
    ...(loteId ? [{ chave: "lote", rotulo: `Lote: ${lotes.find(l => l.id === loteId)?.nome ?? "Lote selecionado"}`, limpar: () => setLoteId("") }] : []),
    ...(de ? [{ chave: "de", rotulo: `De: ${de.split("-").reverse().join("/")}`, limpar: () => setDe("") }] : []),
    ...(ate ? [{ chave: "ate", rotulo: `Até: ${ate.split("-").reverse().join("/")}`, limpar: () => setAte("") }] : []),
  ];
  const camposConsulta: CampoConsulta[] = [
    ...(aba === "ocorrencias" ? [{chave:"doenca",ativo:!!doencaVisual,limpar:()=>edicaoFiltros.editar("doencaVisual",""),conteudo:<label>Doença<SelectCampo aria-label="Filtrar por doença" value={edicaoFiltros.rascunho.doencaVisual} onValueChange={v=>edicaoFiltros.editar("doencaVisual",v)}><option value="">Todas as doenças</option>{edicaoFiltros.rascunho.doencaVisual && !doencas.some(d=>d.id === edicaoFiltros.rascunho.doencaVisual) && <option value={edicaoFiltros.rascunho.doencaVisual}>Doença selecionada</option>}{doencas.map(d=><option key={d.id} value={d.id}>{d.nome}</option>)}</SelectCampo></label>}] : []),
    {chave:"animal", naBarra: true,ativo:!!animalId||!!buscaAnimal,limpar:()=>{edicaoFiltros.editar("animalId","");edicaoFiltros.editar("buscaAnimal","");},conteudo:<><label>Brinco ou nome<input className={classeInput} aria-label="Buscar animal no filtro" value={edicaoFiltros.rascunho.buscaAnimal} onChange={e=>edicaoFiltros.editar("buscaAnimal",e.target.value)}/></label><label className="text-sm">
          Animal
          <SelectCampo
            className={classeInput}
            value={edicaoFiltros.rascunho.animalId}
            onValueChange={(valorSelecionado) => {
              edicaoFiltros.editar("animalId", valorSelecionado);
            }}
          >
            <option value="">Todos os animais</option>
            {animais.map((a) => (
              <option key={a.id} value={a.id}>
                {a.brinco} · {a.nome ?? ""}
              </option>
            ))}
          </SelectCampo>
        </label></>},
    {chave:"lote",colunas:[],ativo:!!loteId,limpar:()=>edicaoFiltros.editar("loteId",""),conteudo:<label className="text-sm">
          Lote
          <SelectCampo
            className={classeInput}
            value={edicaoFiltros.rascunho.loteId}
            onValueChange={(valorSelecionado) => {
              edicaoFiltros.editar("loteId", valorSelecionado);
            }}
          >
            <option value="">Todos os lotes</option>
            {lotes.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </SelectCampo>
        </label>},
    {chave:"data", naBarra: true,colunas:["data","periodo","tipo"],ativo:!!de||!!ate,limpar:()=>{edicaoFiltros.editar("de","");edicaoFiltros.editar("ate","");},conteudo:<div className="filtros-grupo-campos">        <label className="text-sm">
          De
          <DatePicker
            value={edicaoFiltros.rascunho.de}
            onChange={(v) => {
              edicaoFiltros.editar("de", v);
            }}
          />
        </label>
        <label className="text-sm">
          Até
          <DatePicker
            value={edicaoFiltros.rascunho.ate}
            onChange={(v) => {
              edicaoFiltros.editar("ate", v);
            }}
          />
        </label></div>},
    {chave:"situacao",colunas:["situacao","prevista","resultado"],ativo:!!situacao,limpar:()=>edicaoFiltros.editar("situacao",""),conteudo:<label>Situação<SelectCampo aria-label="Filtrar por situação" value={edicaoFiltros.rascunho.situacao} onValueChange={v=>edicaoFiltros.editar("situacao",v)}><option value="">Todas as situações</option>{opcoesSituacao.map(([valor,rotulo])=><option key={valor} value={valor}>{rotulo}</option>)}</SelectCampo></label>},
  ];
  const erroFiltro = edicaoFiltros.rascunho.de && edicaoFiltros.rascunho.ate && edicaoFiltros.rascunho.de > edicaoFiltros.rascunho.ate ? "A data inicial deve ser igual ou anterior à final." : null;
  const filtrosColunas = filtrosDasColunas(camposConsulta,edicaoFiltros,erroFiltro);
  const filtrosTabela = (acao?: ReactNode, resumo?: ReactNode) => <BarraConsulta campos={camposConsulta} edicaoFiltros={edicaoFiltros} erroFiltros={erroFiltro} acao={acao} resumo={resumo} criterios={[...(aba === "ocorrencias" && doencaVisual ? [{id:"doencaVisual",rotulo:`Doença: ${doencas.find(d=>d.id===doencaVisual)?.nome ?? "Selecionada"}`,limpar:()=>{setDoencaVisual("");setPagina(1);}}] : []),...filtrosAtivos.map(f=>({id:f.chave,rotulo:f.rotulo,limpar:()=>{f.limpar();setPagina(1);}})),...(situacao&&!(aba==="ocorrencias"&&["ABERTA","ENCERRADA"].includes(situacao))&&!(aba==="exames"&&situacao==="AGUARDANDO_RESULTADO")?[{id:"situacao",rotulo:opcoesSituacao.find(([v])=>v===situacao)?.[1]??situacao,limpar:()=>{setSituacao("");setPagina(1);}}]:[])]} onLimpar={()=>{limparFiltros();setDoencaVisual("");}}>
    <label className="fin-filtro-busca relative"><span className="sr-only">Buscar animal</span><Search size={16} aria-hidden className="absolute left-3 top-3"/><input aria-label="Buscar animal" className={`${classeInput} pl-9`} value={buscaAnimal} placeholder="Brinco ou nome" onChange={e=>{setBuscaAnimal(e.target.value);setPagina(1);}}/></label>
    <PeriodoFinanceiroControl inicio={de} fim={ate} allowAll label="Período sanitário" onChange={v=>{setDe(v.inicio);setAte(v.fim);setPagina(1);}}/>
  </BarraConsulta>;
  const ocorrenciasVisiveis = ocorrencias.filter(o => noPeriodo(o.inicio, o.status, o.fim));
  const examesVisiveis = exames.filter(e => noPeriodo(e.data, e.status, null, e.resultadoTexto ?? e.resultadoNumero ?? e.resultadoOpcao));
  const tarefasVisiveis = tarefas.filter(t => noPeriodo(t.previstaPara, t.situacao));
  const hojeSanitario = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const qtdEncerradas = resumoOcorrencias?.encerradas ?? ocorrenciasVisiveis.filter(o => o.status !== "ANULADO" && !!o.fim).length;
  const qtdAguardando = examesVisiveis.filter(e => e.status !== "ANULADO" && resultadoExameSanitario(e) === "Aguardando resultado").length;
  const abasOcorrencias = <SubTabs variant="financeiro" aparencia="segmentado" ariaLabel="Situação das ocorrências" active={situacao} onSelect={v => { setSituacao(v); setPagina(1); }} tabs={[{ id: "ABERTA", label: "Abertas" }, { id: "ENCERRADA", label: `Já encerradas (${qtdEncerradas})` }]} />;
  const abasExames = <SubTabs variant="financeiro" aparencia="segmentado" ariaLabel="Situação dos exames" active={situacao === "AGUARDANDO_RESULTADO" ? situacao : ""} onSelect={v => { setSituacao(v); setPagina(1); }} tabs={[{ id: "", label: "Todos" }, { id: "AGUARDANDO_RESULTADO", label: `Aguardando resultado (${qtdAguardando})` }]} />;
  const [totalPendentesAgenda, setTotalPendentesAgenda] = useState(0);
  const [qtdOcorrenciasAbertas, setQtdOcorrenciasAbertas] = useState<number | null>(null);
  const [pendenciasTablet, setPendenciasTablet] = useState(0);
  const podeRevisarTablet = !!usuario && (usuario.dono || usuario.flags.includes("revisarAplicacoesTablet"));
  useEffect(() => {
    let vivo = true;
    const sitio = getPropriedadeAtiva();
    // Só o total de pendentes alimenta o contador da sub-aba Tarefas.
    reqSanidade<PaginaSanitaria<Tarefa>>("/tarefas?situacao=PENDENTE&pagina=1&porPagina=1&paginado=true").then(p => { if (vivo) setTotalPendentesAgenda(p.total ?? 0); }).catch(() => {});
    reqSanidade<{ resumo?: ResumoOcorrencias }>("/ocorrencias?paginado=true&pagina=1&porPagina=1").then(p => { if (vivo) setQtdOcorrenciasAbertas(p.resumo?.abertas ?? null); }).catch(() => {});
    if (podeRevisarTablet && sitio) reqSanidade<{ revisadoEm?: string | null }[]>(`/tablet/envios?propriedadeId=${sitio}`).then(l => { if (vivo && Array.isArray(l)) setPendenciasTablet(l.filter(e => !e.revisadoEm).length); }).catch(() => {});
    return () => { vivo = false; };
  }, [revisao, podeRevisarTablet]);
  const naAbaCarencias = aba === "carencias";
  useEffect(() => {
    if (naAbaCarencias) return;
    let vivo = true;
    setQtdEmCarencia(null);
    setProximaExpiracao(null);
    reqSanidade<PaginaCarencias>("/carencias?pagina=1&porPagina=1&paginado=true").then(p => {
      if (vivo) {
        setQtdEmCarencia(p.vigentes ?? null);
        setProximaExpiracao(p.proximaExpiracao ?? null);
      }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [revisao, naAbaCarencias, sitioConsulta, revisaoCarencias]);
  const acessosTablet = ([
    ["enviarAplicacoesTablet", "", "Aplicações no tablet"],
    ["revisarAplicacoesTablet", "/aprovacao", "Aprovação do tablet"],
    ["gerenciarTemplatesTablet", "/templates", "Templates do tablet"],
  ] as const).filter(([flag]) => usuario?.dono || usuario?.flags.includes(flag));
  const resumoUI: ReactNode = null;
  const colunasTarefas: ColunaTabela<Tarefa>[] = [
                { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 160, celula: t => t.execucao.animal ? nomeAnimalSanitario(t.execucao.animal) : nomeAnimal(t.execucao.animalId) },
                { chave: "protocolo", titulo: "Protocolo / ciclo", larguraMinima: 260, celula: t => <>{t.execucao.protocolo.nome} · v{t.execucao.protocolo.versao}<div className="mt-1 text-sm text-muted-foreground">{t.execucao.rodada?.nome ?? t.rodada?.nome ?? "Sem ciclo"} · {t.parametros.tipoAplicacaoNomeSnapshot ?? (t.parametros.tipo === "APLICACAO" ? "Aplicação" : "Exame")}</div></> },
                { chave: "prevista", titulo: "Previsão / situação", larguraMinima: 150, celula: t => <div className="sanidade-previsao"><span>{dataSanitaria(t.previstaPara)}</span><EstadoSanitario tom={t.situacao === "PENDENTE" ? (rotuloTarefaSanitaria(t.situacao, t.previstaPara, hojeSanitario) === "Atrasada" ? "alerta" : "atencao") : t.situacao === "REALIZADA" ? "verde" : "neutro"}>{rotuloTarefaSanitaria(t.situacao, t.previstaPara, hojeSanitario)}</EstadoSanitario></div> },
                ...(tarefas.some(t => t.regularizacaoPendente || t.historicoRegularizacao?.length) ? [{ chave:"regularizacao", titulo:"Regularização", larguraMinima:210, celula:(t: Tarefa) => <RegularizacaoTarefa tarefa={t} podeLancar={podeLancar} onMudou={async()=>setRevisao(v=>v+1)} /> }] : []),
                { chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: 210, celula: t => podeLancar && t.situacao === "PENDENTE" ? <div className="flex items-center gap-2"><Button secondary onClick={() => { setAnimalDaAcao({ animalId: t.execucao.animalId, propriedadeId: t.propriedadeAtualId ?? t.execucao.propriedadeId }); setExecutandoEtapa([{ ...t, parametros: { ...t.parametros, tipo: t.parametros.tipo === "APLICACAO" ? "APLICACAO" : "EXAME" } }]); }}>Registrar execução</Button><DropdownMenu><DropdownMenuTrigger asChild><UiButton variant="outline" size="icon" aria-label={`Mais ações da tarefa de ${t.execucao.animal ? nomeAnimalSanitario(t.execucao.animal) : nomeAnimal(t.execucao.animalId)}`}><MoreHorizontal aria-hidden /></UiButton></DropdownMenuTrigger><DropdownMenuContent align="end">{([['adiar', 'Adiar tarefa'], ['dispensar', 'Dispensar com motivo'], ['cancelar', 'Cancelar execução']] as const).map(([tipo, rotulo]) => <DropdownMenuItem key={tipo} className={tipo === 'cancelar' ? 'text-destructive focus:text-destructive' : undefined} onSelect={() => { setAnimalDaAcao({ animalId: t.execucao.animalId, propriedadeId: t.propriedadeAtualId ?? t.execucao.propriedadeId }); abrir({ tipo, id: tipo === 'cancelar' ? t.execucaoId : t.id }); }}>{rotulo}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div> : null },
  ];
  const colunasOcorrencias: ColunaTabela<Ocorrencia>[] = [
                { chave: "animal", titulo: "Animal", principal: true, celula: (o) => <LinkInterno area="pecuaria" href={linkFichaAnimal(o.animalId)}>{nomeAnimal(o.animalId)}</LinkInterno> },
                { chave: "doenca", titulo: "Doença", celula: (o) => o.doenca.nome },
                { chave: "periodo", titulo: "Período", larguraMinima: 180, celula: (o) => <><div>Início {dataSanitaria(o.inicio)}</div>{o.fim && <div className="text-sm text-ink-3">Fim {dataSanitaria(o.fim)}</div>}</> },
                ...(ocorrenciasVisiveis.some(o => o.status === "ANULADO" || !!o.fim !== !!ocorrenciasVisiveis[0].fim) ? [{ chave: "situacao", titulo: "Situação", celula: (o: Ocorrencia) => <EstadoSanitario tom={o.status === "ANULADO" ? "neutro" : o.fim ? "verde" : "atencao"}>{o.status === "ANULADO" ? "Anulada" : o.fim ? "Encerrada" : "Aberta"}</EstadoSanitario> }] : []),
                { chave: "acoes", titulo: "Ações", acoes: true, celula: (o) => <div className="sanidade-acoes-linha" onClick={(e) => e.stopPropagation()}>{podeLancar && o.status === "VALIDO" && <>{!o.fim && <button type="button" className={classeAcaoEncerrar} aria-label="Encerrar ocorrência" title="Encerrar" onClick={() => { setAnimalDaAcao({ animalId: o.animalId, propriedadeId: o.propriedadeId }); abrir({ tipo: "encerrar", id: o.id }); }}><Check size={16} aria-hidden /><span>Encerrar</span></button>}<button type="button" className={classeAcaoAnular} aria-label="Anular ocorrência" title="Anular" onClick={() => { setAnimalDaAcao({ animalId: o.animalId, propriedadeId: o.propriedadeId }); abrir({ tipo: "anular-ocorrencia", id: o.id }); }}><Ban size={16} aria-hidden /><span>Anular</span></button></>}</div> },
  ];
  if (podeLancar && iniciandoCiclo) {
    return <PaginaFinanceira>
      <FormRodada contextoColetivo="Sanidade · Agenda" onFechar={() => setIniciandoCiclo(false)}
        onSalvo={id => {
          setIniciandoCiclo(false);
          setCicloSalvoId(id);
          setVisaoAgenda("rodadas");
          setRodadaId(id);
          setRevisao(v => v + 1);
        }} />
    </PaginaFinanceira>;
  }
  const cabecalho = !(aba === "agenda" && visaoAgenda === "rodadas" && rodadaId) && <>
    {rateando && !carregandoServicos && !erroServicos && (
      <RateioServico
        propriedadeId={getPropriedadeAtiva()}
        servicos={servicosGerenciamento}
        onFechar={() => setRateando(false)}
        onSalvo={() => setRevisao((v) => v + 1)}
      />
    )}
    {rateando && (carregandoServicos || erroServicos) && <PainelCadastro icon={Stethoscope} aberto titulo="Gerenciar procedimentos" onFechar={() => setRateando(false)}>{carregandoServicos ? <EsqueletoLista label="Carregando atendimentos" /> : <><ErrorBox erro={erroServicos} /><Button secondary onClick={() => setRepetirServicos((v) => v + 1)}>Tentar novamente</Button></>}</PainelCadastro>}
    <PageHeader titulo="Sanidade" acao={
      <div className="flex flex-wrap items-center gap-2">
        {acessosTablet.length > 0 && <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <UiButton variant="outline" className="min-h-10 gap-2 rounded-lg px-4">
              {pendenciasTablet > 0 ? `Tablet (${pendenciasTablet})` : "Tablet"}<ChevronDown size={16} aria-hidden />
            </UiButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {acessosTablet.map(([flag, rota, rotulo]) => (
              <DropdownMenuItem key={flag} onSelect={() => navegarPara("/pecuaria/sanidade/tablet" + rota)}>
                {rotulo}{flag === "revisarAplicacoesTablet" && pendenciasTablet > 0 ? ` (${pendenciasTablet})` : ""}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <UiButton variant="outline" className="min-h-10 gap-2 rounded-lg px-4">
              Gerenciar<ChevronDown size={16} aria-hidden />
            </UiButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => navegarPara("/pecuaria/sanidade/calendario")}>Calendário sanitário</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navegarPara("/configuracoes/pecuaria/sanidade/protocolos")}>Gerenciar protocolos</DropdownMenuItem>
            {podeGerenciarServicos && <DropdownMenuItem onSelect={() => setRateando(true)}>Gerenciar procedimentos</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
        {podeLancar && aba === "agenda" && <Button onClick={() => abrir({ tipo: "protocolo" })}><Plus size={16} aria-hidden />Iniciar protocolo</Button>}
        {podeLancar && aba === "ocorrencias" && <Button onClick={() => abrir({ tipo: "ocorrencia" })}><Plus size={16} aria-hidden />Nova ocorrência</Button>}
        {podeLancar && aba === "exames" && <Button onClick={() => abrir({ tipo: "exame" })}><Plus size={16} aria-hidden />Registrar coleta / exame</Button>}
      </div>
    } />
    <div className="sanidade-navegacao" ref={abasSanidade}>
      <SubTabs<Aba> variant="financeiro" ariaLabel="Sanidade"
        className="sanidade-abas-principais"
        active={aba}
        onSelect={(v) => {
          focarAba.current = v !== aba && (naAbaAnimais || v === "animais");
          setAba(v);
          setPagina(1);
          setSituacao("");
          if (v !== "aplicacoes") setAplicacaoId("");
        }}
        tabs={[
          { id: "agenda", label: "Agenda" },
          ...(podeLancar ? [{ id: "animais" as const, label: "Animais" }] : []),
          { id: "ocorrencias", label: qtdOcorrenciasAbertas ? `Ocorrências (${qtdOcorrenciasAbertas})` : "Ocorrências" },
          { id: "aplicacoes", label: "Aplicações" },
          { id: "exames", label: "Exames" },
          { id: "carencias", label: qtdEmCarencia ? `Carências (${qtdEmCarencia})` : "Carências" },
        ]}
      />
    </div>
  </>;
  if (naAbaAnimais) {
    return <ListaAnimais variante="sanidade" podeLancar={podeLancar} cabecalhoSanidade={cabecalho}
      onAbrirAnimal={id => navegarPara(linkFichaAnimal(id) + "#sanidade")}
      onSalvoSanidade={() => setRevisao(v => v + 1)} />;
  }
  return (
    <PaginaFinanceira><div className="sanidade-pagina">
      {executandoEtapa && <ExecutarEtapa key={executandoEtapa.map(t => t.id).join(":")} tarefas={executandoEtapa} onFechar={() => setExecutandoEtapa(null)} onSalvo={() => { setExecutandoEtapa(null); setRevisao((v) => v + 1); }} />}
      {tarefaAplicacao && animalDaAcao && (
        <FormAplicacaoServico
          animalId={animalDaAcao.animalId}
          propriedadeId={animalDaAcao.propriedadeId}
          tarefa={tarefaAplicacao}
          onFechar={() => setTarefaAplicacao(null)}
          onSalvo={(id, propriedadeIdFato) => {
            setTarefaAplicacao(null);
            atualizarAplicacao(id, propriedadeIdFato);
          }}
        />
      )}
      {cabecalho}
      <ErrorBox erro={erro} />
      {aplicacaoSalvaId && <p role="status" className="mt-3">Aplicação salva. A lista segue os filtros atuais. <button type="button" className="underline" onClick={() => abrirDetalhe("aplicacao", aplicacaoSalvaId, aplicacaoSalvaPropriedadeId)}>Ver aplicação salva</button></p>}
      {erro && (
        <Button secondary onClick={() => setRevisao((v) => v + 1)}>
          Tentar novamente
        </Button>
      )}
      <Panel className="overflow-hidden sanidade-lista">
        {aba === "agenda" && !rodadaId && <div className="sanidade-agenda-visoes"><SubTabs variant="financeiro" aparencia="segmentado" ariaLabel="Visão da agenda" active={visaoAgenda} onSelect={v => { setVisaoAgenda(v); setPagina(1); }} tabs={[{ id: "rodadas", label: "Ciclos" }, { id: "tarefas", label: totalPendentesAgenda ? `Tarefas (${totalPendentesAgenda})` : "Tarefas" }, { id: "cuidados", label: "Todos os cuidados" }]} /></div>}
        {!(aba === "agenda" && ["rodadas","cuidados"].includes(visaoAgenda)) && aba !== "aplicacoes" && <>
          {carenciasIndividuais ? <div className="sanidade-carencias-contexto">
            <strong>{animal ? nomeAnimalSanitario(animal) : "Animal selecionado"}</strong>
            <Button secondary onClick={() => { setAnimalId(""); setBuscaAnimal(""); setLoteId(""); setDe(""); setAte(""); setSituacao(""); setPagina(1); }}>Todos os animais</Button>
            <LinkInterno area="pecuaria" href={`${linkFichaAnimal(animalId)}#sanidade`}>Ver ficha do animal</LinkInterno>
          </div> : filtrosTabela(undefined, resumoUI)}
        </>}
      {erroAba && (
        <div className="mt-4">
          <ErrorBox erro={erroAba} />
          <Button secondary onClick={() => setRevisao((v) => v + 1)}>
            Tentar carregar esta aba novamente
          </Button>
        </div>
      )}
      {carregandoAba && <SkeletonSanitario estrutura={aba === "agenda" && visaoAgenda === "rodadas" ? "ciclos" : "lista"} label={`Carregando ${aba === "ocorrencias" ? "ocorrências" : aba === "aplicacoes" ? "aplicações" : aba === "carencias" ? "carências" : aba === "exames" ? "exames" : "agenda sanitária"}…`} />}
        <>
          {aba === "agenda" && (
            <>

              {cicloSalvoId && cicloSalvoId === rodadaId && <p role="status">Ciclo salvo.</p>}
              {visaoAgenda === "cuidados" ? <AgendaCuidados filtros={{animalId,busca:buscaAnimal,loteId,de,ate,pagina}} revisao={revisao} onFiltros={v=>{setAnimalId(v.animalId);setBuscaAnimal(v.busca);setLoteId(v.loteId);setDe(v.de);setAte(v.ate);setPagina(v.pagina)}}/> : visaoAgenda === "rodadas" ? <AgendaRodadas filtrosColunas={filtrosColunas}
                filtrosUI={filtrosTabela(podeLancar && animalId ? <Button onClick={() => setIniciandoCiclo(true)}>Novo ciclo</Button> : undefined)} filtros={{ animalId, buscaAnimal, loteId, de, ate, situacao, pagina, porPagina: 10 }} podeLancar={podeLancar} recarregarToken={revisao} onAcao={(acao, t) => { if (acao === "consultar") { abrirDetalhe("execucao", t.execucaoId, t.execucao.propriedadeId); return; } setAnimalDaAcao({ animalId: t.execucao.animalId, propriedadeId: t.propriedadeAtualId ?? t.execucao.propriedadeId }); abrir({ tipo: acao, id: acao === "cancelar" ? t.execucaoId : t.id }); }} rodadaId={rodadaId} onAbrir={(id) => { setCicloSalvoId(""); const url = new URL(window.location.href); if (id) url.searchParams.set("rodadaId", id); else url.searchParams.delete("rodadaId"); for (const chave of ["protocoloContexto", "protocoloBusca", "protocoloSituacao", "abaCiclo", "etapaId", "paginaEtapas", "paginaParticipantes", "paginaTarefas"]) url.searchParams.delete(chave); navegarPara(url.pathname + url.search); setRodadaId(id); }} onExecutar={setExecutandoEtapa} /> : <>
              <div className="san-tarefas-lista"><TabelaFinanceira iconeDe={t => t.parametros.tipo === "APLICACAO" ? ICONES_TABELA.aplicacao : ICONES_TABELA.exame} compacta filtrosColunas={filtrosColunas} rotulo="Tarefas de protocolos" itens={tarefas.filter(t => noPeriodo(t.previstaPara, t.situacao)).sort((a, b) => Number(b.situacao === "PENDENTE") - Number(a.situacao === "PENDENTE") || a.previstaPara.localeCompare(b.previstaPara) || a.id.localeCompare(b.id))} chaveDe={t => t.id} colunas={colunasTarefas} /></div>
              {!carregandoAba && !erroAba && !tarefas.filter(t => noPeriodo(t.previstaPara, t.situacao)).length && (
                <Empty icone={ClipboardList}>
                  {tarefas.length || animalId || buscaAnimal || loteId || de || ate || situacao ? "Nenhuma tarefa encontrada para os filtros atuais." : "Nenhuma tarefa planejada."}
                </Empty>
              )}
              {totalTarefas > 0 && <Paginacao paginaAtual={pagina} totalPaginas={Math.max(1, Math.ceil(totalTarefas / 50))} totalItens={totalTarefas} itensPorPagina={50} onPaginaChange={setPagina} rotulo="tarefas" idSelect="agenda-pagina-tarefas" />}
              </>}
            </>
          )}
          {aba === "ocorrencias" && (
            <>
              <div className="consulta-visual-barra sanidade-agenda-visoes">{abasOcorrencias}</div>
              {situacao === "ABERTA" && resumoOcorrencias && !carregandoAba && !erroAba && <CasosPorDoenca resumo={resumoOcorrencias} doencaId={doencaVisual} onDoenca={id => { setDoencaVisual(id); setPagina(1); }} />}
              {<>
              <TabelaFinanceira icone={ICONES_TABELA.ocorrencia} filtrosColunas={filtrosColunas} rotulo="Ocorrências sanitárias" itens={ocorrenciasVisiveis} chaveDe={(o) => o.id} onAbrir={(o) => abrirDetalhe("ocorrencia", o.id, o.propriedadeId)} colunas={colunasOcorrencias} /></>}
              {ocorrenciasPaginadas && totalOcorrencias > 0 && <Paginacao paginaAtual={pagina} totalPaginas={Math.max(1,Math.ceil(totalOcorrencias/50))} totalItens={totalOcorrencias} itensPorPagina={50} onPaginaChange={setPagina} rotulo="ocorrências" idSelect="pagina-ocorrencias"/>}
              {!carregandoAba && !erroAba && !ocorrencias.length && (
                <Empty>Nenhuma ocorrência encontrada para os filtros atuais.</Empty>
              )}
            </>
          )}
          {aba === "aplicacoes" && aplicacaoId && (
            <div
              className={`rounded-lg border p-4 ${aplicacaoSelecionada ? "border-pos bg-green-50 ring-2 ring-pos" : "border-border"}`}
            >
              <strong>
                {aplicacaoSelecionada
                  ? "Aplicação selecionada"
                  : "Aplicação vinculada"}
              </strong>
              {aplicacaoSelecionada ? (
                <p>
                  {aplicacaoSelecionada.tipoAplicacaoNomeSnapshot ??
                    aplicacaoSelecionada.finalidade ??
                    "Aplicação"}{" "}
                  · {aplicacaoSelecionada.nomeProdutoAplicado} ·{" "}
                  {aplicacaoSelecionada.dose} {aplicacaoSelecionada.unidadeDose}{" "}
                  · {dataAplicacaoSanitaria(aplicacaoSelecionada)}
                </p>
              ) : (
                <p>
                  Não encontramos esta aplicação no resultado carregado. Confira
                  o animal e os filtros de data.
                </p>
              )}
            </div>
          )}
          {carenciasIndividuais && <div className="sanidade-carencias-consulta"><SanidadeAnimal key={animalId} somenteCarencias animalId={animalId} propriedadeId={animal?.propriedade?.id ?? null} podeLancar={podeLancar} recarregarToken={revisao} onMudou={atualizarAplicacao} /></div>}
          {aba === "carencias" && !animalId && (
            <div className="sanidade-carencias-tabela">
              <ConsultaCarencias filtrosColunas={filtrosColunas} rotulo="Carências sanitárias" itens={carencias} chaveDe={c => c.animal.id} onAbrir={c => navegarPara(`/pecuaria/sanidade?aba=carencias&animalId=${c.animal.id}`)} colunas={[
                { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 180, celula: c => <LinkInterno area="pecuaria" href={`/pecuaria/sanidade?aba=carencias&animalId=${c.animal.id}`}>{nomeAnimalSanitario(c.animal)}</LinkInterno> },
                { chave: "leite", titulo: "Leite", larguraMinima: 240, larguraFlexivel: true, celula: c => <PrazoCarencia estado={c.leite} agora={agoraCarencias} revisao={c.revisaoLeitePendente} /> },
                { chave: "carne", titulo: "Abate / carne", larguraMinima: 240, larguraFlexivel: true, celula: c => <PrazoCarencia estado={c.carne} agora={agoraCarencias} /> },
              ]} />
              {totalCarencias > 0 && <Paginacao paginaAtual={pagina} totalPaginas={Math.ceil(totalCarencias / 50)} totalItens={totalCarencias} itensPorPagina={50} onPaginaChange={setPagina} rotulo="carências" idSelect="pagina-carencias" />}
              {!carregandoAba && !erroAba && !carencias.length && (
                <Empty>Nenhuma carência encontrada para os filtros atuais.</Empty>
              )}
            </div>
          )}
          {aba === "aplicacoes" && <SanidadeAnimal filtrosColunas={filtrosColunas} resumoUI={resumoUI} filtrosUI={(acao) => filtrosTabela(acao, resumoUI)} geral animalId={animalId} propriedadeId={animal?.propriedade?.id ?? null} podeLancar={podeLancar} recarregarToken={revisao} lista={aplicacoes.map((a) => ({ ...a, animal: a.animal ?? animais.find((v) => v.id === a.animalId) }))} abrirDetalhe={abrirDetalhe} onMudou={atualizarAplicacao} />}
          {aba === "exames" && (
            <>
              <ConsultaExames abas={abasExames} nomeAnimal={e => nomeAnimal(e.animalId)} filtrosColunas={filtrosColunas} rotulo="Exames sanitários" itens={exames.filter((e) => noPeriodo(e.data, e.status, null, e.resultadoTexto ?? e.resultadoNumero ?? e.resultadoOpcao))} chaveDe={(e) => e.id} onAbrir={(e) => abrirDetalhe("exame", e.id, e.propriedadeId)} colunas={[
                { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 180, celula: (e) => <LinkInterno area="pecuaria" href={linkFichaAnimal(e.animalId)}>{nomeAnimal(e.animalId)}</LinkInterno> },
                { chave: "tipo", titulo: "Exame / coleta", larguraMinima: 200, celula: (e) => <><div>{nomeExame(e.tipoExameId ?? e.tipoExame.id, e.tipoExame.nome)}</div><div className="text-sm text-ink-3">{dataSanitaria(e.data)}</div></> },
                { chave: "resultado", titulo: "Resultado / situação", larguraMinima: 240, larguraFlexivel: true, celula: (e) => <>{escalaRegistrada(e) ? <div className="mb-1 san-exame-escala"><ResultadoVisualExame exame={e} /></div> : resultadoExameSanitario(e) !== "Aguardando resultado" && <div className="mb-1">{resultadoExameSanitario(e)}</div>}<EstadoSanitario tom={e.status === "ANULADO" ? "neutro" : resultadoExameSanitario(e) === "Aguardando resultado" ? "atencao" : "verde"}>{e.status === "ANULADO" ? "Anulado" : resultadoExameSanitario(e) === "Aguardando resultado" ? "Aguardando resultado" : "Resultado informado"}</EstadoSanitario></> },
                { chave: "acoes", titulo: "Ações", acoes: true, celula: (e) => <div className="sanidade-acoes-linha" onClick={(v) => v.stopPropagation()}>{podeLancar && e.status === "VALIDO" && <ResultadoExame exame={e} propriedadeId={e.propriedadeId} onSalvo={() => { setRevisao((v) => v + 1); setRecarregarDetalhe((v) => v + 1); }} />}</div> },
              ]} />
              {!carregandoAba && !erroAba && !exames.length && (
                <Empty>Nenhum exame encontrado para os filtros atuais.</Empty>
              )}
            </>
          )}
          {aba !== "agenda" && aba !== "carencias" && !(aba === "ocorrencias" && ocorrenciasPaginadas) && (pagina > 1 || (aba === "ocorrencias" ? ocorrencias.length : aba === "exames" ? exames.length : aplicacoes.length) >= 50) &&
            <PaginacaoSequencial pagina={pagina} temProxima={(aba === "ocorrencias" ? ocorrencias.length : aba === "exames" ? exames.length : aplicacoes.length) >= 50} onPagina={setPagina} rotulo="Paginação dos registros sanitários" />
          }
        </>
      </Panel>
      {detalhe && (
        <PainelDetalheSanitario tipo={detalhe.tipo} onFechar={fecharDetalhe}>
          {erroDetalhe ? (
            <><ErrorBox erro={erroDetalhe} /><Button secondary onClick={() => setRecarregarDetalhe((v) => v + 1)}>Tentar novamente</Button></>
          ) : detalheConteudo == null ? (
            <SkeletonSanitario estrutura="detalhe" label="Carregando detalhe sanitário…" />
          ) : (
            <DetalheSanitario tipo={detalhe.tipo} valor={detalheConteudo} abrir={abrirDetalhe} podeLancar={podeLancar}
              onAtualizado={() => { setRevisao(v => v + 1); setRecarregarDetalhe(v => v + 1); }} />
          )}
        </PainelDetalheSanitario>
      )}
      {painel && (
        <PainelCadastro icon={HeartPulse}
          aberto
          titulo={
            painel.tipo === "ocorrencia"
              ? "Nova ocorrência"
              : painel.tipo === "exame"
                ? "Registrar coleta / exame"
                : painel.tipo === "protocolo"
                  ? "Iniciar protocolo publicado"
                  : "Confirmar ação sanitária"
          }
          onFechar={() => {
            if (!ocupado) setPainel(null);
          }}
          rodape={
            <>
              <Button type="submit" form="acao-sanitaria" disabled={ocupado}>
                Confirmar
              </Button>
            </>
          }
        >
          <form
            id="acao-sanitaria"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void salvar();
            }}
          >
            <ErrorBox erro={erro} />
            {painel.tipo === "anular-aplicacao" && <DestinoConsumo valor={destinoConsumo} onChange={v => {setDestinoConsumo(v); setAdministracao("");}} administracao={administracao} onAdministracao={setAdministracao} />}
            <p>{animalDaAcao ? nomeAnimal(animalDaAcao.animalId) : animal ? nomeAnimal(animal.id) : "Selecione um animal"}</p>
            {(painel.tipo === "ocorrencia" ||
              painel.tipo === "exame" ||
              painel.tipo === "protocolo") && (
              <CampoFormulario
                id="san-cadastro"
                rotulo={
                  painel.tipo === "ocorrencia"
                    ? "Doença"
                    : painel.tipo === "exame"
                      ? "Tipo de exame"
                      : "Versão publicada"
                }
                obrigatorio
              >
                {(p) => (
                  <SelectCampo
                    {...p}
                    required
                    value={cadastroId}
                    onValueChange={(valorSelecionado) => setCadastroId(valorSelecionado)}
                    className={classeInput}
                  >
                    <option value="">Selecione</option>
                    {(painel.tipo === "ocorrencia"
                      ? doencas
                      : painel.tipo === "exame"
                        ? tiposExame
                        : protocolos.filter((v) => v.publicadoEm && v.ativo)
                    ).map((v) => (
                      <option key={v.id} value={v.id}>
                        {painel.tipo === "exame" ? nomeExame(v.id, v.nome) : v.nome}
                      </option>
                    ))}
                  </SelectCampo>
                )}
              </CampoFormulario>
            )}
            {["ocorrencia", "exame", "protocolo", "encerrar"].includes(
              painel.tipo,
            ) && (
              <CampoFormulario id="san-fato-data" rotulo="Data" obrigatorio>
                {(p) => (
                  <DatePicker {...p} required value={data} onChange={setData} />
                )}
              </CampoFormulario>
            )}
            {(painel.tipo === "exame" || painel.tipo === "protocolo") && (
              <CampoFormulario
                id="san-servico-vinculo"
                rotulo="Serviço associado (opcional)"
              >
                {(p) => (
                  <SelectCampo
                    {...p}
                    className={classeInput}
                    value={servicoId}
                    onValueChange={(valorSelecionado) => setServicoId(valorSelecionado)}
                  >
                    <option value="">Sem Serviço</option>
                    {servicos.map((s) => (
                      <option key={s.id} value={s.id}>
                        #{s.numero} · {s.descricao ?? "Serviço"}
                      </option>
                    ))}
                  </SelectCampo>
                )}
              </CampoFormulario>
            )}
            {(painel.tipo === "exame" || painel.tipo === "protocolo") && (
              <CampoFormulario
                id="san-ocorrencia"
                rotulo="Ocorrência associada (opcional)"
              >
                {(p) => (
                  <SelectCampo
                    {...p}
                    value={ocorrenciaId}
                    onValueChange={(valorSelecionado) => setOcorrenciaId(valorSelecionado)}
                    className={classeInput}
                  >
                    <option value="">Sem ocorrência</option>
                    {ocorrencias
                      .filter(
                        (o) => o.animalId === animalId && o.status === "VALIDO",
                      )
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.doenca.nome} · {dataSanitaria(o.inicio)}
                        </option>
                      ))}
                  </SelectCampo>
                )}
              </CampoFormulario>
            )}
            {painel.tipo === "exame" && (
              <CampoResponsavel id="san-responsavel-exame" rotulo="Responsável" classeInput={classeInput} valor={responsavel} onChange={setResponsavel} />
            )}
            {painel.tipo === "exame" ? (
              <CampoFormulario
                id="san-resultado"
                rotulo="Resultado (opcional; coleta pode aguardar resultado)"
              >
                {(p) =>
                  tiposExame.find((t) => t.id === cadastroId)?.tipoResultado ===
                  "OPCAO" ? (
                    <SelectCampo
                      {...p}
                      value={resultado}
                      onValueChange={(valorSelecionado) => setResultado(valorSelecionado)}
                      className={classeInput}
                    >
                      <option value="">Ainda não disponível</option>
                      {tiposExame
                        .find((t) => t.id === cadastroId)
                        ?.opcoes?.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                    </SelectCampo>
                  ) : (
                    <input
                      {...p}
                      type={
                        tiposExame.find((t) => t.id === cadastroId)
                          ?.tipoResultado === "NUMERO"
                          ? "number"
                          : "text"
                      }
                      value={resultado}
                      onChange={(e) => setResultado(e.target.value)}
                      className={classeInput}
                    />
                  )
                }
              </CampoFormulario>
            ) : (
              (painel.tipo !== "protocolo" || exigeSobreposicao) && (
                <CampoFormulario
                  id="san-motivo"
                  rotulo={
                    painel.tipo === "protocolo"
                      ? "Justificativa da sobreposição"
                      : painel.tipo === "ocorrencia"
                        ? "Observação"
                        : painel.tipo === "encerrar"
                          ? "Desfecho"
                          : "Motivo"
                  }
                  obrigatorio={painel.tipo !== "ocorrencia"}
                >
                  {(p) => (
                    <textarea
                      {...p}
                      required={painel.tipo !== "ocorrencia"}
                      minLength={painel.tipo === "ocorrencia" ? 0 : 5}
                      maxLength={500}
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                      className={classeInput}
                    />
                  )}
                </CampoFormulario>
              )
            )}
            {painel.tipo === "protocolo" && exigeSobreposicao && <ConfirmacaoCiencia id="san-sobreposicao" checked={confirmarSobreposicao} onChange={setConfirmarSobreposicao} obrigatorio disabled={ocupado}>Confirmo iniciar outro protocolo com tarefas pendentes.</ConfirmacaoCiencia>}
            {painel.tipo === "adiar" && (
              <CampoFormulario
                id="san-adiamento-data"
                rotulo="Nova data prevista"
                obrigatorio
              >
                {(p) => (
                  <DatePicker
                    {...p}
                    required
                    value={dataAdiamento}
                    onChange={setDataAdiamento}
                  />
                )}
              </CampoFormulario>
            )}
          </form>
        </PainelCadastro>
      )}
      {podeLancar && novoFato && <FormFatoSanitario tipo={novoFato} animalInicial={animalDaAcao?.animalId ?? animalId} fixo={!!tarefaExameId} cadastroInicial={cadastroId} tarefaId={tarefaExameId} onFechar={() => setNovoFato(null)} onSalvo={() => { setNovoFato(null); setRevisao((v) => v + 1); }} />}
    </div></PaginaFinanceira>
  );
}
