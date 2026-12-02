import { origemTentativaVazia, validarMaterialTentativa } from "./origem-tentativa";
import { nomeExame, camposExameParaExibicao } from "../sanidade/nomeExame";
import { CampoResponsavel, nomeResponsavel, responsavelDoRegistro, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { registrarGuardaNavegacao } from "../../../navegacaoGuardada";
import { navegarPara } from "../../../router";
import { useConferenciaImpactos } from "../sanidade/ConferenciaImpactos";
import { AvaliacaoContextualCampos, type DadosFormularioContextual, type NecessidadeSelecionavel } from "./AvaliacaoContextualCampos";
import { PreviaAvaliacaoContextual } from "./PreviaAvaliacaoContextual";
import { consultarPrevisaoDG, ResumoPrevisaoDG } from "./PrevisaoDiagnostico";
import { conferirAvaliacaoContextual, contextoAvaliacao, type CamposAvaliacaoContextual, type PrevisaoDiagnostico, type PreviaAvaliacaoContextual as PreviaContextual } from "./avaliacao-contextual-api";
import { listarDemandasAcompanhamento } from "./acompanhamento-api";
import { Button } from "../../../components/ui/button";
import { DatePicker } from "../../../components/DatePicker";
import { Input } from "../../../components/ui/input";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { getHojeISO as hoje } from "../../../lib/hoje";
import { getUsuario } from "../../../lib/auth";
import { podeAcessarArea } from "../../../estoque/navegacao";
import { PartoCampos, camposPartoPayload, dadosPartoVazios, validarDadosParto, escoreNumericoValido } from "./PartoCampos";
import { CamposAvaliacao } from "./CamposAvaliacao";
import { CamposResultadoExame, nomeCampoExame, type ObservacaoExame } from "../sanidade/CamposExame";
import type { TipoExame } from "../sanidade/CadastrosSanitarios";
import { AlertasSanitarios } from "./AlertasSanitarios";
import { CamposOrigemTentativa, OpcaoComCampos } from "./CamposOrigemTentativa";
import { consultarSituacaoSanitaria, SituacaoSanitariaTentativa, type SituacaoSanitaria } from "./SituacaoSanitariaTentativa";
import { RebanhoApiError } from "../api";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ErrorBox, PageHeader } from "../../../financeiro/financeiro-ui";
import { rotulosCondutaAvaliacao, rotulosResultadoAvaliacao } from "./visitas-transcricao";
import { formatBRDateISO } from "../../../lib/hoje";
import {
  CampoFormulario,
  classeInput,
  PainelCadastro,
} from "../../../financeiro/PainelCadastro";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import {
  listarAnimais,
  listarGenitores,
  listarLotes,
} from "../api";
import type {
  GenitorDTO,
  Lote,
} from "../types";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { listarServicos, type ServicoSanitario } from "../sanidade/api";
import {
  type AvaliacaoInput,
  type CriaInput,
  type PainelReprodutivo,
  registrarAvaliacao,
  registrarParto,
  registrarTentativa,
  listarReprodutoresInternos,
  reqV4,
  type ReprodutorInterno,
  type TentativaInput,
  type PartoInput,
  type SituacaoInicialInput,
} from "./api";

import "./registro-reprodutivo.css";

export type AcaoReprodutiva =
  | "tentativa"
  | "avaliacao"
  | "parto"
  | "situacao"
  | "restricao";
const TITULOS: Record<AcaoReprodutiva, string> = {
  tentativa: "Registrar tentativa",
  avaliacao: "Avaliação reprodutiva",
  parto: "Registrar parto",
  situacao: "Situação inicial",
  restricao: "Restrição reprodutiva",
};
export function FormReproducao({
  acao,
  painel,
  animalInicial,
  animalInicialRotulo,
  onFechar,
  onSalvo,
  onPrepararIatf,
  onRegistrar,
  dataInicial,
  conteudoExtra,
  matrizFixa,
  matrizEmCadastro,
  partoSemTentativa,
  criasIniciais,
  tipoExameInicial,
  finalidadeInicial,
  propriedadeId: propriedadeIdInformada,
  tentativaInicial,
  tentativaRascunho,
  demandaInicial,
  inline = false,
  pagina = false,
}: {
  acao: AcaoReprodutiva;
  painel: PainelReprodutivo;
  animalInicial?: string;
  animalInicialRotulo?: string;
  propriedadeId?: number;
  tentativaRascunho?: Partial<TentativaInput>;
  tentativaInicial?: { tipo: "IA" | "TE" | "COBERTURA"; materialId?: string; quantidade?: number };
  demandaInicial?:{id:string;tentativaId:string|null;gestacaoId:string|null};
  inline?: boolean;
  /** Atendimento complexo em página própria, preservando o formulário clínico. */
  pagina?: boolean;
  onFechar: () => void;
  onSalvo: () => void;
  onPrepararIatf?: (animaisIds: string[]) => void;
  dataInicial?: string;
  conteudoExtra?: ReactNode;
  matrizFixa?: boolean;
  matrizEmCadastro?: boolean;
  partoSemTentativa?: boolean;
  criasIniciais?: CriaInput[];
  tipoExameInicial?: string;
  finalidadeInicial?: AvaliacaoInput["finalidade"];
  onRegistrar?: (
    input: TentativaInput | AvaliacaoInput | PartoInput,
  ) => Promise<void>;
}) {
  const impactosParto = useConferenciaImpactos();
  const propriedadeId = propriedadeIdInformada ?? getPropriedadeAtiva();
  const usuario = getUsuario();
  const podeValores = !!usuario && podeAcessarArea("financeiro") && (usuario.dono || usuario.flags.includes("verValores"));
  const envio = useRef<{ payload: string; chave: string } | null>(null);
  const [registroSalvo, setRegistroSalvo] = useState<string | null>(null);
  const [animalId, setAnimalId] = useState(animalInicial ?? "");
  const [data, setData] = useState(dataInicial ?? hoje());
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const rascunhoAlterado = useRef(false);
  const operacaoAtiva = useRef(false);
  operacaoAtiva.current = ocupado;
  const resolverSaida = useRef<((permitir: boolean) => void) | null>(null);
  useEffect(() => {
    if (!pagina) return;
    const cancelarGuarda = registrarGuardaNavegacao(async () => {
      if (operacaoAtiva.current) return false;
      if (!rascunhoAlterado.current) return true;
      setConfirmarSaida(true);
      return new Promise<boolean>(resolve => { resolverSaida.current = resolve; });
    });
    const proteger = (evento: BeforeUnloadEvent) => {
      if (!rascunhoAlterado.current && !operacaoAtiva.current) return;
      evento.preventDefault(); evento.returnValue = "";
    };
    window.addEventListener("beforeunload", proteger);
    return () => { cancelarGuarda(); window.removeEventListener("beforeunload", proteger); resolverSaida.current?.(false); };
  }, [pagina]);
  function solicitarSaida() {
    if (ocupado) return;
    if (!pagina || !rascunhoAlterado.current) { onFechar(); return; }
    resolverSaida.current = permitir => { if (permitir) onFechar(); };
    setConfirmarSaida(true);
  }
  function responderSaida(permitir: boolean) {
    if (ocupado) return;
    setConfirmarSaida(false);
    if (permitir) rascunhoAlterado.current = false;
    const resolver = resolverSaida.current; resolverSaida.current = null; resolver?.(permitir);
  }
  function concluirRegistro() { rascunhoAlterado.current = false; onSalvo(); }

  const [touros, setTouros] = useState<ReprodutorInterno[]>([]);
  const [catalogoTouros, setCatalogoTouros] = useState<
    { chave: string; itens: ReprodutorInterno[] } | { chave: string; erro: string } | null
  >(null);
  const [repetirTouros, setRepetirTouros] = useState(0);
  const [genitores, setGenitores] = useState<GenitorDTO[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [catalogosCarregando, setCatalogosCarregando] = useState(true);
  const [servicos, setServicos] = useState<ServicoSanitario[]>([]);
  const escopoCatalogos = useRef<string | null>(null);
  const escopoServicos = useRef<string | null>(null);
  const [tipo, setTipo] = useState<TentativaInput["tipo"]>(tentativaRascunho?.tipo ?? tentativaInicial?.tipo ?? "IA");
  const [idadeEmbriaoDias, setIdadeEmbriaoDias] = useState(String(tentativaRascunho?.idadeEmbriaoDias ?? ""));
  const [origem, setOrigem] = useState<TentativaInput["origem"]>(tentativaRascunho?.origem ?? (tentativaInicial && tentativaInicial.tipo !== "COBERTURA" ? "ESTOQUE" : "DOCUMENTADA"));
  const [dadosOrigem, setDadosOrigem] = useState({
    ...origemTentativaVazia,
    materialId: tentativaRascunho?.materialId ?? tentativaInicial?.materialId ?? "",
    produtoId: tentativaRascunho?.produtoId ?? "",
    partidaId: tentativaRascunho?.partidaId ?? "",
    quantidade: String(tentativaRascunho?.quantidade ?? tentativaInicial?.quantidade ?? ""),
    motivoQuantidadeExcepcional: tentativaRascunho?.motivoQuantidadeExcepcional ?? "",
    justificativaSemOrigem: tentativaRascunho?.justificativaSemOrigem ?? "",
    cienciaValidadeDesconhecida: tentativaRascunho?.cienciaValidadeDesconhecida ?? false,
    documentacaoExcepcional: tentativaRascunho?.documentacaoExcepcional ?? false,
    motivoDocumentacaoExcepcional: tentativaRascunho?.motivoDocumentacaoExcepcional ?? "",
  });
  const [touro, setTouro] = useState(tentativaRascunho?.touroExternoId ? `externo:${tentativaRascunho.touroExternoId}` : tentativaRascunho?.touroId ?? "");
  const [informarServico, setInformarServico] = useState(Boolean(tentativaRascunho?.operacaoServicoId));
  const [cienciaSanitaria, setCienciaSanitaria] = useState(false);
  const [situacaoSanitaria, setSituacaoSanitaria] = useState<{ chave: string; dados: SituacaoSanitaria } | null>(null);
  const [consultaSanitaria, setConsultaSanitaria] = useState<"ociosa" | "carregando" | "erro" | "pronta">("ociosa");
  const [repetirSanitaria, setRepetirSanitaria] = useState(0);
  const [chaveConsultaSanitaria, setChaveConsultaSanitaria] = useState("");
  const executorExterno = !!onRegistrar;
  const [sanitariaAlterada, setSanitariaAlterada] = useState(false);
  const chaveSanitaria = JSON.stringify([animalId, data, tipo, propriedadeId]);
  const previaSanitaria = situacaoSanitaria?.chave === chaveSanitaria ? situacaoSanitaria.dados : null;
  const sitioOperacao = acao === "tentativa" && !onRegistrar ? previaSanitaria?.propriedadeId ?? propriedadeId : propriedadeId;
  const aguardandoSitio = acao === "tentativa" && !executorExterno && !!animalId && (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando");
  const usaTourosHistoricos = acao === "tentativa";
  const sitioDosTouros = usaTourosHistoricos && tipo === "COBERTURA" && !aguardandoSitio &&
    (!executorExterno || previaSanitaria?.propriedadeId === propriedadeId) ? previaSanitaria?.propriedadeId : undefined;
  const chaveDosTouros = sitioDosTouros ? JSON.stringify([animalId, data, sitioDosTouros]) : null;
  const catalogoAtual = chaveDosTouros === catalogoTouros?.chave ? catalogoTouros : null;
  const tourosDisponiveis = usaTourosHistoricos
    ? catalogoAtual && "itens" in catalogoAtual ? catalogoAtual.itens : []
    : touros;
  const touroSelecionado = !usaTourosHistoricos || touro.startsWith("externo:") || tourosDisponiveis.some(item => item.id === touro) ? touro : "";
  const carregandoTouros = consultaSanitaria === "carregando" || (!!chaveDosTouros && !catalogoAtual);
  const erroTouros = catalogoAtual && "erro" in catalogoAtual ? catalogoAtual.erro : null;

  useEffect(() => {
    setCatalogoTouros(null);
    if (!sitioDosTouros || !chaveDosTouros) return;
    const controle = new AbortController();
    listarReprodutoresInternos(animalId, data, sitioDosTouros, controle.signal).then(itens => {
      if (controle.signal.aborted) return;
      setCatalogoTouros({ chave: chaveDosTouros, itens });
      setTouro(atual => atual.startsWith("externo:") || itens.some(item => item.id === atual) ? atual : "");
    }).catch(e => {
      if (!controle.signal.aborted)
        setCatalogoTouros({ chave: chaveDosTouros, erro: e instanceof Error ? e.message : String(e) });
    });
    return () => controle.abort();
  }, [animalId, data, sitioDosTouros, chaveDosTouros, repetirTouros]);

  useEffect(() => {
    if (acao !== "tentativa") return;
    setCienciaSanitaria(false); setSituacaoSanitaria(null); setChaveConsultaSanitaria(chaveSanitaria);
    if (!animalId || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !["IA", "TE", "COBERTURA"].includes(tipo)) { setConsultaSanitaria("ociosa"); return; }
    const controle = new AbortController();
    setConsultaSanitaria("carregando");
    consultarSituacaoSanitaria(animalId, data, tipo, controle.signal, executorExterno ? propriedadeId ?? undefined : undefined).then(dados => {
      if (!controle.signal.aborted) { setSituacaoSanitaria({ chave: chaveSanitaria, dados }); setConsultaSanitaria("pronta"); }
    }).catch(() => { if (!controle.signal.aborted) setConsultaSanitaria("erro"); });
    return () => controle.abort();
  }, [acao, executorExterno, animalId, data, tipo, propriedadeId, repetirSanitaria, chaveSanitaria]);
  const [motivoVinculo, setMotivoVinculo] = useState("");
  const [servicoId, setServicoId] = useState(tentativaRascunho?.operacaoServicoId ?? "");
  const [valorServico, setValorServico] = useState(tentativaRascunho?.valorServicoAtribuido ?? "");
  const [responsavel, setResponsavel] = useState<Responsavel>(() => responsavelDoRegistro(tentativaRascunho ?? {}));
  const [resultado, setResultado] =
    useState<AvaliacaoInput["resultado"] | "">("");
  const [resultadoAptidao, setResultadoAptidao] = useState<AvaliacaoInput["resultadoAptidao"]>(null);
  const [retornoAptidaoEm, setRetornoAptidaoEm] = useState<string | null>(null);
  const [decisaoIatf, setDecisaoIatf] = useState<AvaliacaoInput["decisaoIatf"]>(null);
  const [conduta, setConduta] = useState<AvaliacaoInput["conduta"] | null>(null);
  const [sexoFetal, setSexoFetal] = useState<"F" | "M" | "">("");
  const [finalidade, setFinalidade] = useState<AvaliacaoInput["finalidade"]>(finalidadeInicial ?? "DIAGNOSTICO");
  const [tiposExame, setTiposExame] = useState<TipoExame[]>([]);
  const [tipoExameId, setTipoExameId] = useState(tipoExameInicial ?? "");
  const [resultados, setResultados] = useState<ObservacaoExame[]>([]);
  const [contextuais, setContextuais] = useState<CamposAvaliacaoContextual>({});
  const [previaContextual, setPreviaContextual] = useState<{
    input: AvaliacaoInput;
    dados: PreviaContextual;
  } | null>(null);
  const [previaConvencional, setPreviaConvencional] = useState<{ input: AvaliacaoInput; previsao?: PrevisaoDiagnostico } | null>(null);
  const [necessidadesContextuais, setNecessidadesContextuais] = useState<
    Array<
      NecessidadeSelecionavel & {
        tentativaId: string | null;
        gestacaoId: string | null;
      }
    >
  >([]);
  const [erroNecessidades, setErroNecessidades] = useState<string | null>(null);
  const confirmandoContextual = useRef(false);
  useEffect(() => {
    setContextuais({});
    setPreviaContextual(null);
    setPreviaConvencional(null);
  }, [animalId, propriedadeId]);
  useEffect(() => {
    let ativo = true;
    setNecessidadesContextuais([]);
    setErroNecessidades(null);
    if (acao === "avaliacao" && animalId && propriedadeId)
      void (async () => {
        try {
          const primeira = await listarDemandasAcompanhamento(
            propriedadeId,
            animalId,
            1,
            "PENDENTE",
          );
          const itens = [...primeira.itens];
          for (
            let pagina = 2;
            ativo && pagina <= Math.ceil(primeira.total / primeira.porPagina);
            pagina++
          )
            itens.push(
              ...(
                await listarDemandasAcompanhamento(
                  propriedadeId,
                  animalId,
                  pagina,
                  "PENDENTE",
                )
              ).itens,
            );
          if (ativo) setNecessidadesContextuais(itens);
        } catch (e) {
          if (ativo)
            setErroNecessidades(e instanceof Error ? e.message : String(e));
        }
      })();
    return () => {
      ativo = false;
    };
  }, [acao, animalId, propriedadeId]);
  useEffect(() => {
    if (acao !== "avaliacao") return;
    let ativo = true;
    reqV4<TipoExame[]>("/reproducao/tipos-exame?incluirInativos=true", undefined, "GET", propriedadeId ?? undefined).then(tipos => { if (ativo) { setTiposExame(tipos); setTipoExameId(atual => tipoExameInicial ?? (atual || tipos.find(t => t.ativo && t.padraoReprodutivo)?.id || tipos.find(t => t.ativo)?.id || "")); } }).catch(e => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [acao, tipoExameInicial, propriedadeId]);
  const tipoExame = tiposExame.find(t => t.id === tipoExameId);
  const [tentativaId, setTentativaId] = useState(demandaInicial?.tentativaId??"");
  const [motivo, setMotivo] = useState(tentativaRascunho?.observacao ?? "");
  const [anotacao, setAnotacao] = useState("");
  const [retorno, setRetorno] = useState("");
  const [previsao, setPrevisao] = useState("");
  useEffect(() => setCienciaSanitaria(false), [animalId, data, tipo, conduta]);
  const [dadosParto, setDadosParto] = useState(dadosPartoVazios);
  const [revelarExplicacao, setRevelarExplicacao] = useState(0);
  const [revelarEscore, setRevelarEscore] = useState(0);
  const [revelarPos, setRevelarPos] = useState(0);
  const [revelarDestino, setRevelarDestino] = useState(0);
  const [destinoCriaPendente, setDestinoCriaPendente] = useState(false);
  const [crias, setCrias] = useState<CriaInput[]>(criasIniciais?.length ? criasIniciais : [
    { viva: true, sexo: "F", aptidao: "LEITE" },
  ]);
  const criaInicialIntacta = useRef(!criasIniciais?.length);
  const ultimaSelecaoCrias = useRef(criasIniciais);
  useEffect(() => {
    if (ultimaSelecaoCrias.current === criasIniciais) return;
    ultimaSelecaoCrias.current = criasIniciais;
    const substituirInicial = criaInicialIntacta.current && !!criasIniciais?.length;
    if (substituirInicial) criaInicialIntacta.current = false;
    setCrias(atuais => {
      const vinculadas = (criasIniciais ?? []).map(c => ({
        ...c, pesoKg: atuais.find(a => a.animalExistenteId === c.animalExistenteId)?.pesoKg,
      }));
      return substituirInicial ? vinculadas : [...vinculadas, ...atuais.filter(c => !c.animalExistenteId)];
    });
  }, [criasIniciais]);
  const [lactacao, setLactacao] = useState(false);
  const [situacao, setSituacao] = useState<SituacaoInicialInput["situacao"]>("VAZIA");
  const [classeReprodutiva, setClasseReprodutiva] = useState("");
  const [restricaoAte, setRestricaoAte] = useState("");
  const [acoesRestritas, setAcoesRestritas] = useState([
    "IA",
    "TE",
    "COBERTURA",
    "IATF",
  ]);
  const [restricao, setRestricao] = useState("TEMPORARIA");
  const animal = painel.animais.find((a) => a.animalId === animalId);
  const gestacoesClinicas = [...(painel.gestacoes ?? []), ...(animal?.gestacao ? [{...animal.gestacao, animalId}] : [])];
  const tentativasClinicas = [...painel.tentativas, ...(animal?.ultimaTentativa && !painel.tentativas.some(t => t.id === animal.ultimaTentativa!.id) ? [{...animal.ultimaTentativa, animalId}] : [])];
  const tipoTentativaVinculada = tentativasClinicas.find(t => t.id === tentativaId)?.tipo;
  const previsaoAutomatica = tipoTentativaVinculada === "IA" || tipoTentativaVinculada === "TE";
  const gestacaoDoFato = gestacoesClinicas.find(g => g.animalId === animalId && g.status === "VALIDO" && (!g.confirmadaEm || g.confirmadaEm.slice(0,10) <= data) && (!g.encerradaEm || (acao === "avaliacao" && resultado === "NEGATIVO" ? g.encerradaEm.slice(0,10) > data : g.encerradaEm.slice(0,10) >= data)));
  const gestanteNaTentativa = acao === "tentativa" && (previaSanitaria?.gestacaoVigente ?? !!gestacaoDoFato);
  const outroSitioNaVisita = executorExterno && !!previaSanitaria && previaSanitaria.propriedadeId !== propriedadeId;
  const tentativaImpedida = acao === "tentativa" &&
    (outroSitioNaVisita || gestanteNaTentativa || chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando" || previaSanitaria?.avaliacao === "BLOQUEIO");
  const protocoloAtivo = acao === "tentativa" && !onRegistrar ? previaSanitaria?.protocoloAtivo : null;
  const destinoProtocolo = protocoloAtivo ? (() => {
    const id = protocoloAtivo.programacaoId ?? protocoloAtivo.participacaoId;
    const parametros = new URLSearchParams({
      protocoloContexto: id, etapaId: protocoloAtivo.etapaId,
      retorno: window.location.pathname + window.location.search + window.location.hash,
    });
    if (sitioOperacao) parametros.set("sitio", String(sitioOperacao));
    if (protocoloAtivo.programacaoId && animal?.brinco) parametros.set("protocoloBusca", animal.brinco);
    return `/pecuaria/reproducao/${protocoloAtivo.programacaoId ? "programacoes" : "participacoes"}/${encodeURIComponent(id)}?${parametros}`;
  })() : null;
  const negativoBloqueado =
    acao === "avaliacao" && resultado === "NEGATIVO" && !!gestacaoDoFato;
  const exigeEvidenciaClasse = acao === "situacao" && !!classeReprodutiva;
  const exigeMotivo =
    exigeEvidenciaClasse ||
    acao === "restricao" ||
    conduta === "DESCARTE" ||
    (acao === "avaliacao" && resultado === "NEGATIVO" && !!gestacaoDoFato);
  useEffect(() => {
    if (aguardandoSitio) return;
    const chave = JSON.stringify([sitioOperacao, acao, executorExterno]);
    if (escopoCatalogos.current === chave) return;
    let ativo = true;
    setCatalogosCarregando(true);
    Promise.all([
      listarGenitores({ sexo: "M" }, sitioOperacao ?? undefined),
      listarLotes(undefined, sitioOperacao ?? undefined),
      usaTourosHistoricos ? null : listarAnimais({ sexo: "M", pageSize: 200 }, sitioOperacao ?? undefined),
    ])
      .then(([g, l, t]) => {
        if (ativo) {
          escopoCatalogos.current = chave;
          setTouros(t?.itens ?? []);
          setGenitores(g);
          setLotes(l);
          if (acao === "tentativa" && !executorExterno) {
            setTouro(atual => atual.startsWith("externo:") && !g.some(item => item.id === atual.slice(8)) ? "" : atual);
          }
        }
      })
      .catch((e) => {
        if (ativo) setErro(e instanceof Error ? e.message : String(e));
      }).finally(() => {if (ativo) setCatalogosCarregando(false);});
    return () => {
      ativo = false;
    };
  }, [sitioOperacao, aguardandoSitio, acao, executorExterno, usaTourosHistoricos]);
  useEffect(() => {
    if (aguardandoSitio) return;
    const chave = String(sitioOperacao ?? "consolidado");
    if (escopoServicos.current === chave) return;
    let ativo = true;
    listarServicos(sitioOperacao ?? undefined).then(lista => {
      if (!ativo) return;
      escopoServicos.current = chave;
      setServicos(lista);
      setServicoId(atual => atual && !lista.some(servico => servico.id === atual) ? "" : atual);
    }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { ativo = false; };
  }, [sitioOperacao, aguardandoSitio]);
  const sitioAnterior = useRef(sitioOperacao);
  useEffect(() => {
    if (aguardandoSitio) return;
    if (sitioAnterior.current !== sitioOperacao) {
      sitioAnterior.current = sitioOperacao;
      setDadosOrigem(atual => ({ ...origemTentativaVazia, justificativaSemOrigem: atual.justificativaSemOrigem }));
    }
  }, [aguardandoSitio, sitioOperacao]);
  function mudarOrigem(valor: TentativaInput["origem"]) {
    setOrigem(valor);
    setDadosOrigem(origemTentativaVazia);
    setTouro("");
    setServicoId("");
    setValorServico("");
    setInformarServico(false);
  }
  const campo = (
    id: string,
    rotulo: string,
    valor: string,
    setter: (s: string) => void,
    required = false,
    inputType = "text",
  ) => (
    <CampoFormulario id={`rep-${id}`} rotulo={rotulo} obrigatorio={required}>
      {(p) => inputType === "date" ? <DatePicker {...p} value={valor} onChange={valor => { rascunhoAlterado.current = true; setter(valor); }} required={required}/> : (
        <Input
          {...p}
          className={classeInput}
          value={valor}
          onChange={(e) => { rascunhoAlterado.current = true; setter(e.target.value); }}
          required={required}
          type={inputType}
          step={inputType === "number" ? "any" : undefined}
        />
      )}
    </CampoFormulario>
  );
  const seletor = (
    id: string,
    rotulo: string,
    valor: string,
    setter: (s: string) => void,
    opcoes: [string, string][],
    required = true,
    rotuloVazio = "Selecione",
    feedback?: ReactNode,
  ) => (
    <CampoFormulario id={`rep-${id}`} rotulo={rotulo} obrigatorio={required} ajuda={id === "animal" && acao === "tentativa" && tipo === "TE" ? "O animal selecionado é a receptora. A doadora do material mantém a filiação genética da cria." : id === "servico" ? "A contratação do procedimento independe da origem do material. Estoque e Serviço podem compor a mesma tentativa. Sem parcela atribuída, o custo do Serviço permanece pendente." : id === "classe-reprodutiva" ? "A classificação não registra um parto nem libera o animal para reprodução." : undefined}>
      {(p) => (
        <><SelectCampo
          key={id === "tipo-exame" ? `${id}:${opcoes.length}` : id}
          {...p}
          className={classeInput}
          value={valor}
          onValueChange={valor => { rascunhoAlterado.current = true; setter(valor); }}
          required={required}
        >
          <option value="">{rotuloVazio}</option>
          {opcoes.map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </SelectCampo>{feedback}</>
      )}
    </CampoFormulario>
  );
  const camposServico = (obrigatorio: boolean) => <>
    {seletor("servico", obrigatorio ? (tipo === "COBERTURA" ? "Serviço que realizou a cobertura" : "Serviço que forneceu o material") : "Serviço financeiro", servicoId,
      v => { setServicoId(v); setValorServico(""); },
      servicos.map(s => [s.id, `#${s.numero} ${s.descricao ?? "Serviço"}`]), obrigatorio)}
    {servicoId && podeValores && <CampoFormulario id="rep-valor-servico" rotulo="Valor atribuído ao Serviço (R$)">
      {p => <Input {...p} className={classeInput} type="number" min="0" step="0.01" value={valorServico} onChange={e => setValorServico(e.target.value)} />}
    </CampoFormulario>}
  </>;
  async function salvar() {
    if (!sitioOperacao) {
      setErro("Selecione um sítio para registrar o fato.");
      return;
    }
    if (acao === "tentativa") {
      if (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando" || (consultaSanitaria === "pronta" && !previaSanitaria)) { setErro("Aguarde a conferência sanitária."); return; }
      if (previaSanitaria?.avaliacao === "BLOQUEIO") { setErro("O registro está impedido por regra sanitária."); return; }
      if (previaSanitaria?.avaliacao === "AVISO" && !cienciaSanitaria) { setErro("Confirme a ciência dos avisos sanitários."); return; }
    }
    if (negativoBloqueado) {
      setErro(
        "Registre a perda gestacional ou corrija o diagnóstico anterior antes do resultado negativo.",
      );
      return;
    }
    if (exigeMotivo && motivo.trim().length < 5) {
      setErro(exigeEvidenciaClasse ? "Descreva a evidência da classe reprodutiva com pelo menos 5 caracteres." : "Informe um motivo com pelo menos 5 caracteres.");
      return;
    }
    if (acao === "avaliacao" && (!resultado || !tipoExameId || (resultado === "SEXAGEM" && !sexoFetal))) { setErro("Informe o tipo de exame, a conclusão e o sexo fetal quando houver sexagem."); return; }
    if (acao === "avaliacao" && resultado !== "NAO_AVALIADO" && ["SEXAGEM", "RECONFIRMACAO"].includes(finalidade ?? "") && !demandaInicial?.gestacaoId && !gestacaoDoFato) { setErro("Vincule uma gestação conhecida para reconfirmação ou sexagem."); return; }
    if (acao === "tentativa") {
      if (outroSitioNaVisita) { setErro("A fêmea estava em outro sítio na data da tentativa."); return; }
      if (gestanteNaTentativa) { setErro("O animal está gestante na data do fato."); return; }
      if (tipo === "COBERTURA" && !touroSelecionado) { setErro("Selecione o touro da cobertura."); return; }
      const erroMaterial = validarMaterialTentativa(tipo, origem, dadosOrigem);
      if (erroMaterial) { setErro(erroMaterial); return; }
      if (origem === "SERVICO" && !servicoId) { setErro("Selecione o serviço que forneceu o material."); return; }
    }
    if (acao === "parto" && destinoCriaPendente) { setErro("Confira a sugestão de Bezerreiro e escolha o lote de cada cria ou Sem lote."); setRevelarDestino(v => v + 1); return; }
    if (acao === "parto") { const erroParto = validarDadosParto(dadosParto); if (erroParto) { setErro(erroParto); if (dadosParto.desfecho === "ABORTO" && dadosParto.observacao.trim().length < 5) setRevelarExplicacao(v => v + 1); else if (dadosParto.escoreAtivo && !escoreNumericoValido(dadosParto.escoreValor)) setRevelarEscore(v => v + 1); else setRevelarPos(v => v + 1); return; } }
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    const { produtoId, materialId, quantidade, ...camposOrigem } = dadosOrigem;
    const usaEstoque = origem === "ESTOQUE" && tipo !== "COBERTURA";
    const touroInformado = tipo === "COBERTURA" ? touroSelecionado : "";
    const payload = JSON.stringify({acao, revisaoSanitaria: previaSanitaria?.revisaoSanitaria, propriedadeId: sitioOperacao, animalId, data, tipo, idadeEmbriaoDias, origem, dadosOrigem, touro: touroInformado, cienciaSanitaria, servicoId, valorServico, responsavel, resultado, conduta, decisaoIatf, resultadoAptidao, retornoAptidaoEm, sexoFetal, finalidade, tipoExameId, resultados, tentativaId, motivo, anotacao, retorno, previsao, motivoVinculo, contextuais, dadosParto, crias, lactacao, situacao, classeReprodutiva, restricaoAte, acoesRestritas, restricao});
    if (envio.current?.payload !== payload) envio.current = { payload, chave: crypto.randomUUID() };
    const base = { chave: envio.current.chave, propriedadeId: sitioOperacao, animalId, data };
    try {
      if (acao === "tentativa")
        await (onRegistrar ?? registrarTentativa)({
          ...base,
          tipo,
          ...(tipo === "TE" && idadeEmbriaoDias !== "" ? { idadeEmbriaoDias: Number(idadeEmbriaoDias) } : {}),
          origem,
          ...(materialId && tipo !== "COBERTURA" ? { materialId } : {}),
          ...(touroInformado
            ? touroInformado.startsWith("externo:")
              ? { touroExternoId: touroInformado.slice(8) }
              : { touroId: touroInformado }
            : {}),
          ...(usaEstoque ? {
            produtoId,
            ...(quantidade ? { quantidade: Number(quantidade) } : { quantidade: 1 }),
            ...(camposOrigem.motivoQuantidadeExcepcional.trim() ? { motivoQuantidadeExcepcional: camposOrigem.motivoQuantidadeExcepcional.trim() } : {}),
            partidaId: camposOrigem.partidaId || undefined,
            cienciaValidadeDesconhecida: camposOrigem.cienciaValidadeDesconhecida,
            documentacaoExcepcional: camposOrigem.documentacaoExcepcional,
            motivoDocumentacaoExcepcional: camposOrigem.motivoDocumentacaoExcepcional || undefined,
          } : {}),
          ...(origem === "DOCUMENTADA" ? { justificativaSemOrigem: camposOrigem.justificativaSemOrigem.trim() } : {}),
          cienciaSanitaria,
          ...(previaSanitaria ? { revisaoSanitaria: previaSanitaria.revisaoSanitaria } : {}),
          ...(servicoId ? { operacaoServicoId: servicoId, ...(podeValores && valorServico !== "" ? { valorServicoAtribuido: valorServico } : {}) } : {}),
          ...responsavelParaPayload(responsavel),
          ...(motivo.trim() ? { observacao: motivo.trim() } : {}),
        });
      if (acao === "avaliacao" && resultado) {
        const input:AvaliacaoInput={
          ...base,
          ...contextuais,
          ...(demandaInicial?{demandaAcompanhamentoId:demandaInicial.id}:{}),
          resultadoAptidao, retornoAptidaoEm, ...responsavelParaPayload(responsavel),
          resultado, finalidade, tipoExameId, resultados, formatoExameHash: tipoExame?.formatoExameHash,
          cienciaSanitaria,
          conduta: conduta ?? undefined,
          ...(resultado === "NEGATIVO" && decisaoIatf ? { decisaoIatf } : {}),
          ...(tentativaId ? { tentativaId } : {}),
          ...(demandaInicial?.gestacaoId?{gestacaoId:demandaInicial.gestacaoId}:gestacaoDoFato ? { gestacaoId: gestacaoDoFato.id } : {}),
          ...(sexoFetal && !["NAO_AVALIADO", "NEGATIVO"].includes(resultado) ? { sexoFetal } : {}),
          ...(motivo ? { motivo } : {}),
          ...(anotacao ? { anotacaoOriginal: anotacao } : {}),
          ...(retorno ? { retornoEm: retorno } : {}),
          ...(!previsaoAutomatica && previsao ? { previsaoParto: previsao } : {}),
          ...(resultado === "POSITIVO" && !tentativaId && !gestacaoDoFato
            ? { motivoVinculoDesconhecido: motivoVinculo }
            : {}),
        };
        if(contextuais.avaliacaoContextual){
          const dados=await conferirAvaliacaoContextual(input,sitioOperacao);
          setPreviaContextual({input,dados});
          return;
        }
        if (resultado === "POSITIVO" && tentativaId && !gestacaoDoFato && !input.previsaoParto) {
          const calculo = await consultarPrevisaoDG(animalId, tentativaId, data, sitioOperacao);
          setPreviaConvencional({ input: { ...input, revisaoPrevisao: calculo.revisaoPrevisao }, previsao: calculo });
          return;
        }
        if (pagina) {
          setPreviaConvencional({ input });
          return;
        }
        await (onRegistrar ?? registrarAvaliacao)(input);
      }

      if (acao === "parto") {
        const complementos = camposPartoPayload(dadosParto, data);
        if (!matrizEmCadastro && "ocorrenciaRetencao" in complementos && complementos.ocorrenciaRetencao?.acao === "CRIAR") {
          const ocorrencia = complementos.ocorrenciaRetencao;
          const confirmacoes = await impactosParto.conferir([{ origem: "OCORRENCIA", animalId, propriedadeId: sitioOperacao, data: ocorrencia.inicio, doencaId: ocorrencia.doencaId }], { [animalId]: animal?.brinco ?? "Matriz selecionada" });
          if (!confirmacoes) return;
          if (confirmacoes[0]) ocorrencia.impacto = confirmacoes[0];
        }
        await (onRegistrar ?? registrarParto)({
          ...base,
          ...complementos,
          ...(partoSemTentativa ? { semTentativa: true as const } : demandaInicial?.gestacaoId ? { gestacaoId: demandaInicial.gestacaoId } : gestacaoDoFato ? { gestacaoId: gestacaoDoFato.id } : {}),
          crias: dadosParto.desfecho === "ABORTO" ? [] : crias,
          iniciarLactacao: lactacao,
        });
      }
      if (acao === "situacao")
        await reqV4("/reproducao/situacoes-iniciais", {
          ...base,
          situacao,
          ...(classeReprodutiva === "NOVILHA" || classeReprodutiva === "VACA" ? { classeReprodutiva } : {}),
          observacao: motivo || undefined,
        } satisfies SituacaoInicialInput, "POST", sitioOperacao);
      if (acao === "restricao")
        await reqV4("/reproducao/restricoes", {
          ...base,
          tipo: restricao,
          motivo,
          acoes: acoesRestritas,
          ate: restricaoAte || undefined,
        }, "POST", sitioOperacao);
      rascunhoAlterado.current = false;
      if (acao === "avaliacao" && resultado === "NEGATIVO" && decisaoIatf === "INDICAR" && onPrepararIatf) setRegistroSalvo(animalId);
      else concluirRegistro();
    } catch (e) {
      if (acao === "tentativa" && !onRegistrar && e instanceof RebanhoApiError && ["REVISAO_SANITARIA_ALTERADA", "BLOQUEIO_SANITARIO"].includes(e.code ?? "")) {
        setCienciaSanitaria(false); setSituacaoSanitaria(null); setConsultaSanitaria("carregando"); setSanitariaAlterada(true); setRepetirSanitaria(v => v + 1);
        setErro("A situação sanitária mudou. Confira novamente antes de registrar.");
      } else setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  function mudarContextuais(patch: Partial<DadosFormularioContextual>) {
    rascunhoAlterado.current = true;
    setContextuais((atual) => ({
      ...atual,
      ...("avaliacaoContextual" in patch
        ? { avaliacaoContextual: patch.avaliacaoContextual }
        : {}),
      ...("vinculosConclusao" in patch
        ? { vinculosConclusao: patch.vinculosConclusao }
        : {}),
      ...("realizadoSemDG" in patch
        ? { realizadoSemDG: patch.realizadoSemDG }
        : {}),
      revisaoContextual: undefined,
    }));
    if (patch.resultado !== undefined)
      setResultado(patch.resultado as AvaliacaoInput["resultado"]);
    if (patch.finalidade !== undefined)
      setFinalidade(patch.finalidade as AvaliacaoInput["finalidade"]);
    if (patch.sexoFetal !== undefined)
      setSexoFetal((patch.sexoFetal ?? "") as "F" | "M" | "");
    if (patch.resultadoAptidao !== undefined)
      setResultadoAptidao(patch.resultadoAptidao);
    if (patch.retornoAptidaoEm !== undefined)
      setRetornoAptidaoEm(patch.retornoAptidaoEm);
    if (patch.resultados !== undefined) setResultados(patch.resultados);
    if (patch.avaliacaoContextual && !contextuais.avaliacaoContextual) {
      setConduta(null);
      setDecisaoIatf(null);
      setRetorno("");
    }
  }
  async function confirmarContextual() {
    const input = previaContextual?.input ?? previaConvencional?.input;
    if (!input || confirmandoContextual.current) return;
    confirmandoContextual.current = true;
    setOcupado(true);
    setErro(null);
    try {
      await (onRegistrar ?? registrarAvaliacao)({
        ...input,
        ...(previaContextual ? { revisaoContextual: previaContextual.dados.revisao } : {}),
      });
      rascunhoAlterado.current = false;
      if (
        input.resultado === "NEGATIVO" &&
        input.decisaoIatf === "INDICAR" &&
        onPrepararIatf
      )
        setRegistroSalvo(input.animalId);
      else concluirRegistro();
      setPreviaContextual(null);
      setPreviaConvencional(null);
    } catch (e) {
      if (e instanceof RebanhoApiError && e.campo === "revisaoPrevisao") setPreviaConvencional(null);
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      confirmandoContextual.current = false;
      setOcupado(false);
    }
  }
  if (previaContextual || previaConvencional)
    return (
      <FormShellReproducao
        inline={inline} pagina={pagina}
        titulo="Conferir efeitos da avaliação"
        onFechar={() => {
          if (!ocupado) { setPreviaContextual(null); setPreviaConvencional(null); }
        }}
        bloqueado={ocupado}
        rodape={
          <>
            <Button
              variant="outline"
              disabled={ocupado}
              onClick={() => {
                setPreviaContextual(null);
                setPreviaConvencional(null);
                setErro(null);
              }}
            >
              Voltar à avaliação
            </Button>
            <Button
              disabled={ocupado}
              onClick={() => void confirmarContextual()}
            >
              {ocupado ? "Registrando…" : "Confirmar avaliação conferida"}
            </Button>
          </>
        }
      >
        <ConfirmDialog open={confirmarSaida} title="Descartar alterações?" message="A avaliação preenchida não será salva." confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger" processando={ocupado} onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)}/>
        <ErrorBox erro={erro} />
        <>{previaContextual ? <PreviaAvaliacaoContextual dados={previaContextual.dados} /> : previaConvencional && <><ConferenciaAvaliacao responsavelNome={nomeResponsavel(responsavel)} input={previaConvencional.input} animal={animal?.brinco ?? animalId} tipoExame={tipoExame} expandirVinculos={!!onRegistrar} />{previaConvencional.previsao && <ResumoPrevisaoDG previsao={previaConvencional.previsao}/>}</>}</>
      </FormShellReproducao>
    );
  if (registroSalvo) return <FormShellReproducao inline={inline} pagina={pagina} titulo="Avaliação registrada" onFechar={onSalvo} bloqueado={false} rodape={<><Button variant="outline" onClick={onSalvo}>Concluir</Button><Button onClick={() => { try { onPrepararIatf?.([registroSalvo]); } catch { setErro("Diagnóstico já salvo. Não foi possível abrir a preparação; tente novamente sem registrar o diagnóstico outra vez."); } }}>Preparar próxima IATF</Button></>}><ErrorBox erro={erro} /><p role="status">Gestação não confirmada. Indicação para nova IATF registrada. A preparação exige revisão e confirmação próprias.</p></FormShellReproducao>;
  return (<>{impactosParto.painel}
    <ConfirmDialog open={confirmarSaida} title="Descartar alterações?" message="A avaliação preenchida não será salva." confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger" processando={ocupado} onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)}/>
    <FormShellReproducao
      inline={inline} pagina={pagina}
      sobreDetalhe={matrizEmCadastro}
      titulo={TITULOS[acao]}
      onFechar={solicitarSaida}
      bloqueado={ocupado}
      rodape={
        <>
          <Button variant="outline" disabled={ocupado} onClick={solicitarSaida}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="form-reproducao"
            disabled={ocupado || negativoBloqueado || tentativaImpedida}
          >
            {ocupado ? "Salvando…" : acao === "avaliacao" && pagina ? "Conferir avaliação" : acao === "avaliacao" && contextuais.avaliacaoContextual ? "Conferir efeitos" : "Confirmar registro"}
          </Button>
        </>
      }
    >
      <form
        id="form-reproducao"
        onChangeCapture={() => { rascunhoAlterado.current = true; if (acao === "parto") setErro(null); }}
        onInvalidCapture={() => { if (acao === "parto") setErro(null); }}
        className="repro-registro"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void salvar();
        }}
      >
        <fieldset disabled={acao === "parto" && ocupado} className="contents">
        {acao !== "tentativa" && conteudoExtra}
        <ErrorBox erro={erro} />
        <section className={acao === "parto" ? "repro-registro-identidade repro-registro-identidade-parto" : "repro-registro-identidade"} aria-label="Animal e data do fato">
        {pagina && <h2 className="sm:col-span-2 font-semibold text-lg">Atendimento</h2>}
        {matrizFixa ? <div className="text-sm"><span className="block text-ink-3">Matriz</span><strong>{[animal?.brinco?.trim(), animal?.nome?.trim()].filter(Boolean).join(" ") || "Matriz em cadastro"}</strong></div> : acao === "tentativa" && animalInicial ? <div>
          <p className="text-sm font-medium">{tipo === "TE" ? "Receptora" : "Animal"}</p>
          <p className="font-semibold">{animal ? [animal.brinco, animal.nome].filter(Boolean).join(" · ") : animalInicialRotulo ?? "Animal selecionado"}</p>
        </div> : seletor(
          "animal",
          tipo === "TE" && acao === "tentativa" ? "Receptora" : "Animal",
          animalId,
          setAnimalId,
          painel.animais.map((a) => [
            a.animalId,
            `${a.brinco} ${a.nome ?? ""}`,
          ]),
        )}
        {campo("data", "Data do fato", data, setData, true, "date")}
        </section>
        <section className="repro-registro-dados" aria-labelledby="repro-dados-titulo"><h2 id="repro-dados-titulo" className={acao === "parto" ? "sr-only" : undefined}>{{tentativa:"Procedimento e material",avaliacao:"Resultado e acompanhamento",parto:"Parto e crias",situacao:"Referências da situação inicial",restricao:"Alcance da restrição"}[acao]}</h2><div className="repro-registro-campos">
        {acao === "tentativa" && (
          <>
            {seletor(
              "tipo",
              "Procedimento",
              tipo,
              v => {
                setTipo(v as TentativaInput["tipo"]);
                mudarOrigem(v === "COBERTURA" && origem === "ESTOQUE" ? "DOCUMENTADA" : origem);
              },
              [
                ["IA", "Inseminação artificial"],
                ["TE", "Transferência de embrião"],
                ["COBERTURA", "Cobertura"],
              ],
            )}
            {tipo === "TE" && (
              <CampoFormulario
                id="rep-idade-embriao"
                rotulo="Idade documentada do embrião (dias)"
                ajuda="Informe quando houver registro da idade na data da transferência. Em branco, a previsão usa a referência do sítio."
              >
                {(props) => (
                  <Input
                    {...props}
                    type="number"
                    min={0}
                    max={365}
                    step={1}
                    value={idadeEmbriaoDias}
                    onChange={e => setIdadeEmbriaoDias(e.target.value)}
                  />
                )}
              </CampoFormulario>
            )}
            {seletor("origem", tipo === "COBERTURA" ? "Origem do reprodutor" : "Origem do material", origem, v => mudarOrigem(v as TentativaInput["origem"]), [
              ["DOCUMENTADA", "Origem documentada"],
              ...(tipo === "COBERTURA" ? [] : [["ESTOQUE", "Estoque do sítio"]] as [string, string][]),
              ["SERVICO", tipo === "COBERTURA" ? "Cobertura incluída no serviço" : "Material incluído no serviço"],
            ])}
            {tipo === "COBERTURA" && seletor(
              "touro",
              "Touro",
              touroSelecionado,
              setTouro,
              [
                ...tourosDisponiveis.map((a) => [a.id, a.brinco] as [string, string]),
                ...genitores.map(
                  (g) =>
                    [`externo:${g.id}`, `${g.nome} · externo`] as [
                      string,
                      string,
                    ],
                ),
              ],
              tipo === "COBERTURA",
              "Selecione",
              carregandoTouros ? <p role="status" className="text-sm text-muted-foreground">Consultando touros internos na data do fato…</p>
                : erroTouros ? <>
                  <p role="alert" className="text-sm text-destructive">Não foi possível consultar os touros internos. {erroTouros}</p>
                  <Button variant="outline" type="button" onClick={() => {
                    setCatalogoTouros(null);
                    setRepetirTouros(v => v + 1);
                  }}>Repetir consulta de touros</Button>
                </> : null,
            )}
            <CamposOrigemTentativa tipo={tipo} origem={origem} dados={dadosOrigem} data={data}
              propriedadeId={aguardandoSitio ? null : sitioOperacao}
              onChange={patch => { rascunhoAlterado.current = true; setDadosOrigem(atual => ({ ...atual, ...patch })); }} />
            {outroSitioNaVisita && <p role="alert" className="rounded-lg border border-border p-3">
              A fêmea estava em {previaSanitaria?.propriedadeNome} nessa data. Escolha uma data em que ela estava no sítio da visita.
            </p>}
            {gestanteNaTentativa && <p role="alert" className="rounded-lg border border-border p-3">
              A fêmea está gestante na data do fato. Consulte a gestação na ficha para verificar o histórico antes de registrar uma nova tentativa.
            </p>}
            {protocoloAtivo && destinoProtocolo && <section className="grid gap-2 rounded-lg border border-border p-3 text-sm" aria-label="Protocolo em andamento">
              <p><strong>{protocoloAtivo.nome}</strong> · {protocoloAtivo.etapaNome}</p>
              <p>O animal tem uma etapa pendente neste protocolo.</p>
              <div><Button variant="outline" asChild><a href={destinoProtocolo} onClick={evento => {
                if (evento.button === 0 && !evento.ctrlKey && !evento.metaKey && !evento.shiftKey && !evento.altKey) {
                  evento.preventDefault();
                  navegarPara(destinoProtocolo);
                }
              }}>Abrir etapa</a></Button></div>
            </section>}
            <SituacaoSanitariaTentativa dados={previaSanitaria} carregando={!!animalId && (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando")}
              erro={chaveConsultaSanitaria === chaveSanitaria && consultaSanitaria === "erro"} onRepetir={() => setRepetirSanitaria(v => v + 1)}
              ciencia={cienciaSanitaria} onCiencia={setCienciaSanitaria} alterada={sanitariaAlterada} />
            <div className="col-span-full"><CampoResponsavel id="rep-responsavel" rotulo="Responsável" classeInput={classeInput} valor={responsavel} onChange={v => { rascunhoAlterado.current = true; setResponsavel(v); }} /></div>
            <div className="col-span-full">
              {origem === "SERVICO" ? camposServico(true) : <OpcaoComCampos rotulo="Informar serviço contratado"
                ativo={informarServico} onChange={ativo => {
                  setInformarServico(ativo);
                  if (!ativo) { setServicoId(""); setValorServico(""); }
                }}>{camposServico(false)}</OpcaoComCampos>}
            </div>
          </>
        )}
        {acao === "avaliacao" && (
          <>
            {seletor("tipo-exame", "Tipo de exame", tipoExameId, v => { setTipoExameId(v); setResultados([]); setContextuais({}); }, tiposExame.filter(t => t.ativo || t.id === tipoExameId).map(t => [t.id, `${nomeExame(t.id, t.nome)} · v${t.versaoFormato ?? 1}${t.ativo ? "" : " (inativo)"}`]))}
            {!tiposExame.length && <p role="status">Nenhum tipo de exame disponível. Confira os cadastros de Reprodução.</p>}
            <CampoResponsavel id="rep-responsavel-exame" rotulo="Responsável pelo exame" classeInput={classeInput} obrigatorio={Boolean(resultadoAptidao)} valor={responsavel} onChange={v => { rascunhoAlterado.current = true; setResponsavel(v); }} />
            {propriedadeId&&<AvaliacaoContextualCampos propriedadeId={propriedadeId} contexto={contextoAvaliacao({gestacaoId:demandaInicial?.gestacaoId??gestacaoDoFato?.id,tentativaId:tentativaId||animal?.ultimaTentativa?.id,partos:animal?.partos})} dados={{...contextuais,resultado,finalidade,sexoFetal,resultadoAptidao,retornoAptidaoEm,resultados}} campos={tipoExame?.campos??[]} necessidades={necessidadesContextuais.filter(n=>n.id===demandaInicial?.id||!!tentativaId&&n.tentativaId===tentativaId||!!gestacaoDoFato&&n.gestacaoId===gestacaoDoFato.id)} onTipoExame={id => { rascunhoAlterado.current = true; setTipoExameId(id); }} onChange={mudarContextuais} disabled={ocupado}/>}
            {contextuais.avaliacaoContextual&&erroNecessidades&&<ErrorBox erro={`Não foi possível consultar os cuidados existentes: ${erroNecessidades}`}/>}
            {!contextuais.avaliacaoContextual&&<CamposAvaliacao indicacaoExplicita dados={{ resultadoAptidao, retornoAptidaoEm, resultado, finalidade, sexoFetal, conduta: conduta === "IATF" ? null : conduta }} onChange={mudanca => {
              rascunhoAlterado.current = true;
              if (mudanca.resultadoAptidao !== undefined) setResultadoAptidao(mudanca.resultadoAptidao);
              if (mudanca.retornoAptidaoEm !== undefined) setRetornoAptidaoEm(mudanca.retornoAptidaoEm);
              if (mudanca.resultado !== undefined) { setResultado(mudanca.resultado as AvaliacaoInput["resultado"] | ""); setDecisaoIatf(null); if (mudanca.resultado === "NAO_AVALIADO") { setResultadoAptidao(null); setRetornoAptidaoEm(""); } if(conduta === "IATF") setConduta(null); }
              if (mudanca.finalidade !== undefined) setFinalidade(mudanca.finalidade as AvaliacaoInput["finalidade"]);
              if (mudanca.sexoFetal !== undefined) setSexoFetal((mudanca.sexoFetal ?? "") as "F" | "M" | "");
              if (mudanca.conduta !== undefined) { setConduta(mudanca.conduta as AvaliacaoInput["conduta"]); if(decisaoIatf === "INDICAR") setDecisaoIatf(null); }
            }} />}
            {!contextuais.avaliacaoContextual&&resultado === "NEGATIVO" && <div className="grid gap-2">{seletor("decisao-iatf", "Indicação para nova IATF", decisaoIatf ?? "", valor => { const decisao = (valor || null) as AvaliacaoInput["decisaoIatf"]; setDecisaoIatf(decisao); if(decisao === "INDICAR") setConduta("IATF"); else if(conduta === "IATF") setConduta(null); }, [["INDICAR","Indicar para nova IATF"],["NAO_INDICAR","Não indicar neste atendimento"]], false)}</div>}
            {!contextuais.avaliacaoContextual&&tipoExame?.campos?.some(c => !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo)) && resultado !== "NAO_AVALIADO" && (pagina ? <details className="border-t border-border pt-4"><summary className="cursor-pointer font-semibold">Detalhes do exame · {nomeExame(tipoExame.id, tipoExame.nome)}</summary><div className="pt-4"><CamposResultadoExame campos={camposExameParaExibicao(tipoExame.id, tipoExame.campos.filter(c => !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo)))} valores={resultados} onChange={valores => { rascunhoAlterado.current = true; setResultados(valores); }} /></div></details> : <CamposResultadoExame campos={camposExameParaExibicao(tipoExame.id, tipoExame.campos.filter(c => !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo)))} valores={resultados} onChange={valores => { rascunhoAlterado.current = true; setResultados(valores); }} />)}
            {seletor(
              "tentativa",
              "Tentativa relacionada",
              tentativaId,
              setTentativaId,
              tentativasClinicas
                .filter((t) => t.animalId === animalId)
                .map((t) => [t.id, `${t.data.slice(0, 10)} · ${t.tipo}`]),
              false,
            )}
            {resultado === "POSITIVO" &&
              !tentativaId &&
              !gestacaoDoFato &&
              campo(
                "vinculo-desconhecido",
                "Motivo da tentativa não comprovada",
                motivoVinculo,
                setMotivoVinculo,
                true,
              )}
            {campo("anotacao", "Anotação original", anotacao, setAnotacao)}
            {campo(
              "retorno",
              "Retorno previsto",
              retorno,
              setRetorno,
              false,
              "date",
            )}
            {!previsaoAutomatica && campo(
              "previsao",
              "Previsão de parto informada",
              previsao,
              setPrevisao,
              false,
              "date",
            )}
          </>
        )}
        {acao === "avaliacao" && conduta === "IATF" && (
          <>
          <AlertasSanitarios animalId={animalId} data={data} acao="IATF" propriedadeId={propriedadeId ?? undefined} />
          <ConfirmacaoCiencia id="rep-ciencia-indicacao" checked={cienciaSanitaria} onChange={setCienciaSanitaria}>
            Revisei os alertas sanitários configurados para indicar IATF.
          </ConfirmacaoCiencia>
          </>
        )}
        {acao === "parto" && <PartoCampos revelarPos={revelarPos} revelarDestino={revelarDestino} revelarEscore={revelarEscore} revelarExplicacao={revelarExplicacao} lotesCarregando={catalogosCarregando} onDestinoPendente={setDestinoCriaPendente} valor={dadosParto} onChange={setDadosParto} crias={crias} setCrias={setCrias} onEditarCrias={() => { criaInicialIntacta.current = false; }} lotes={lotes} lactacao={lactacao} setLactacao={setLactacao} animalId={matrizEmCadastro ? "" : animalId} propriedadeId={propriedadeId ?? undefined} />}
        {acao === "situacao" &&
          seletor("situacao", "Situação inicial", situacao, valor => { if (valor === "VAZIA" || valor === "DESCONHECIDA") setSituacao(valor); }, [
            ["VAZIA", "Vazia"],
            ["DESCONHECIDA", "Desconhecida"],
          ])}
        {acao === "situacao" &&
          seletor("classe-reprodutiva", "Classe na data do registro", classeReprodutiva, setClasseReprodutiva, [
            ["NOVILHA", "Novilha — nunca pariu, conforme evidência"],
            ["VACA", "Vaca — já pariu, conforme evidência"],
          ], false, "Não determinada")}
        {acao === "restricao" && (
          <>
            {" "}
            {campo(
              "restricao-ate",
              "Até (opcional)",
              restricaoAte,
              setRestricaoAte,
              false,
              "date",
            )}
            <fieldset>
              <legend className="text-sm">Intervenções restringidas</legend>
              <div className="flex flex-wrap gap-3 mt-2">
                {["IA", "TE", "COBERTURA", "IATF"].map((a) => (
                  <label key={a} className="text-sm">
                    <input
                      type="checkbox"
                      checked={acoesRestritas.includes(a)}
                      onChange={(e) =>
                        setAcoesRestritas(
                          e.target.checked
                            ? [...acoesRestritas, a]
                            : acoesRestritas.filter((v) => v !== a),
                        )
                      }
                    />{" "}
                    {a}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {acao === "restricao" &&
          seletor("restricao", "Restrição", restricao, setRestricao, [
            ["TEMPORARIA", "Temporária"],
            ["PERMANENTE", "Permanente"],
            ["DESCARTE", "Descarte reprodutivo"],
          ])}
        </div></section>
        {acao === "tentativa" && conteudoExtra}
        {acao !== "parto" && campo("motivo", acao === "situacao" ? "Evidência ou referência" : acao === "tentativa" ? "Observação" : "Motivo / observação", motivo, setMotivo, exigeMotivo)}
        </fieldset>
      </form>
    </FormShellReproducao></>
  );
}

function FormShellReproducao({ inline, pagina, sobreDetalhe, titulo, onFechar, bloqueado, rodape, children }: { inline: boolean; pagina: boolean; sobreDetalhe?: boolean; titulo: string; onFechar: () => void; bloqueado: boolean; rodape: ReactNode; children: ReactNode }) {
  if (pagina) return <div className="repro-avaliacao-pagina"><PageHeader titulo={titulo} acao={<div className="flex flex-wrap justify-end gap-2">{rodape}</div>} /><section className="repro-avaliacao-corpo">{children}</section></div>;
  return inline ? <section className="grid gap-4 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{titulo}</h3><div className="flex flex-wrap gap-2">{rodape}</div></div>{children}</section> : <PainelCadastro aberto camada={sobreDetalhe ? "sobreDetalhe" : "padrao"} titulo={titulo} onFechar={onFechar} bloqueado={bloqueado} rodape={rodape}>{children}</PainelCadastro>;
}

function ConferenciaAvaliacao({ input, animal, tipoExame, expandirVinculos, responsavelNome }: { input: AvaliacaoInput; animal: string; tipoExame?: TipoExame; expandirVinculos: boolean; responsavelNome?: string }) {
  const aptidao: Record<string, string> = { APTO: "Apta", NAO_APTO: "Não apta", INCONCLUSIVO: "Inconclusiva" };
  const finalidade: Record<string, string> = { DIAGNOSTICO: "Diagnóstico de gestação", RECONFIRMACAO: "Reconfirmação", SEXAGEM: "Sexagem" };
  const itens: Array<[string, ReactNode]> = [
    ["Animal", animal], ["Data do atendimento", formatBRDateISO(input.data)],
    ["Responsável", responsavelNome || input.responsavel || "Não informado"],
    ["Tipo de exame", tipoExame ? nomeExame(tipoExame.id, tipoExame.nome) : "Não informado"],
    ["Finalidade", finalidade[input.finalidade ?? "DIAGNOSTICO"] ?? input.finalidade],
    ["Conclusão", rotulosResultadoAvaliacao[input.resultado] ?? input.resultado],
    ["Aptidão", input.resultadoAptidao ? aptidao[input.resultadoAptidao] ?? input.resultadoAptidao : "Não avaliada"],
    ["Sexo fetal", input.sexoFetal ? input.sexoFetal === "F" ? "Fêmea" : "Macho" : "Não informado"],
    ["Encaminhamento", input.conduta ? rotulosCondutaAvaliacao[input.conduta] ?? input.conduta : "Não informado"],
    ["Retorno previsto", input.retornoEm ? formatBRDateISO(input.retornoEm) : "Não informado"],
  ];
  const vinculos = <dl className="grid gap-3 pt-4">
      {input.resultados?.map(r => <div key={r.campo}><dt className="text-sm text-ink-3">{nomeCampoExame(camposExameParaExibicao(tipoExame?.id, tipoExame?.campos ?? []).find(c => c.codigo === r.campo) ?? {codigo:r.campo})}</dt><dd>{typeof r.valor === "boolean" ? r.valor ? "Sim" : "Não" : String(r.valor)}</dd></div>)}
      {([ ["Tentativa relacionada", input.tentativaId], ["Gestação relacionada", input.gestacaoId], ["Motivo do vínculo desconhecido", input.motivoVinculoDesconhecido], ["Anotação original", input.anotacaoOriginal], ["Motivo / observação", input.motivo], ["Previsão de parto informada", input.previsaoParto], ["Retorno de aptidão", input.retornoAptidaoEm] ] as const).map(([rotulo, valor]) => valor ? <div key={rotulo}><dt className="text-sm text-ink-3">{rotulo}</dt><dd>{valor}</dd></div> : null)}
    </dl>;
  return <section className="grid gap-4" aria-label="Conferência da avaliação">
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{itens.map(([rotulo, valor]) => <div key={rotulo}><dt className="text-sm text-ink-3">{rotulo}</dt><dd className="font-medium">{valor}</dd></div>)}</dl>
    {expandirVinculos ? <section className="border-t border-border pt-4"><h3 className="font-semibold">Detalhes e vínculos do exame</h3>{vinculos}</section>
      : <details className="border-t border-border pt-4"><summary className="cursor-pointer font-semibold">Detalhes e vínculos do exame</summary>{vinculos}</details>}
  </section>;
}
