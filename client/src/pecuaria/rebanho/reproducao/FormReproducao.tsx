import { DadoReprodutivo } from "./GradeReprodutiva";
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
import { ConferenciaRegistroParto, EtapasParto, PartoCampos, camposPartoPayload, dadosPartoVazios, validarDadosParto, validarInicioParto, escoreNumericoValido } from "./PartoCampos";
import { VinculosConclusaoAvaliacao, vinculosElegiveisAvaliacao } from "./VinculosConclusaoAvaliacao";
import type { FatoReprodutivo } from "./api";
import { CamposAvaliacao, type AlteracaoAvaliacao } from "./CamposAvaliacao";
import { CamposResultadoExame, nomeCampoExame, type ObservacaoExame } from "../sanidade/CamposExame";
import type { TipoExame } from "../sanidade/CadastrosSanitarios";
import { AlertasSanitarios } from "./AlertasSanitarios";
import { CamposOrigemTentativa, OpcaoComCampos, type ResumoOrigemTentativa } from "./CamposOrigemTentativa";
import { consultarSituacaoSanitaria, SituacaoSanitariaTentativa, type SituacaoSanitaria } from "./SituacaoSanitariaTentativa";
import { RebanhoApiError } from "../api";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ClipboardList, HeartPulse, Info, NotebookPen, ShieldAlert, Syringe, Unlink2 } from "lucide-react";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";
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
import "./situacao-inicial.css";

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
type RevisaoRegistro =
  | { acao: "tentativa"; input: TentativaInput }
  | { acao: "parto"; input: PartoInput }
  | { acao: "situacao"; input: SituacaoInicialInput }
  | { acao: "restricao"; input: { chave: string; propriedadeId: number; animalId: string; data: string; tipo: string; motivo: string; acoes: string[]; ate?: string } };

type SituacaoMatriz = SituacaoInicialInput["situacao"] | "GESTANTE";
const opcoesSituacao = [
  { valor: "VAZIA", rotulo: "Vazia", orientacao: "A aptidão para uma nova tentativa é avaliada separadamente." },
  { valor: "GESTANTE", rotulo: "Gestante", orientacao: "Use a data do exame positivo. A gestação ficará vinculada ao diagnóstico." },
  { valor: "DESCONHECIDA", rotulo: "Desconhecida", orientacao: "A situação ficará a confirmar até que haja um novo registro." },
] as const;

function EscolhaSituacao({ valor, onChange, impedimento, children }: {
  impedimento?: string | null;
  valor: SituacaoMatriz | "";
  onChange: (situacao: SituacaoMatriz) => void;
  children: ReactNode;
}) {
  const nome = useId();
  const atual = opcoesSituacao.find(opcao => opcao.valor === valor);
  return <>
    <h3 className="situacao-pergunta" id={nome}><ClipboardList aria-hidden="true"/>Qual era a situação da matriz?</h3>
    <div className="situacao-grade">
      <fieldset aria-labelledby={nome} className="situacao-opcoes">
        {opcoesSituacao.map(opcao => <label key={opcao.valor}>
          <input type="radio" name={nome} value={opcao.valor} checked={valor === opcao.valor}
            onChange={() => onChange(opcao.valor)} required />
          {opcao.rotulo}
        </label>)}
      </fieldset>
      {atual && <>
        {impedimento
          ? <p className="situacao-orientacao" role="alert"><ShieldAlert aria-hidden="true"/>{impedimento}</p>
          : <p className="situacao-orientacao" role="status"><Info aria-hidden="true"/>{atual.orientacao}</p>}
        {children}
      </>}
    </div>
  </>;
}

export function FormReproducao({
  acao: acaoOriginal,
  painel,
  animalInicial,
  animalInicialRotulo,
  onFechar,
  onSalvo,
  onPrepararIatf,
  onRetornoRegistrado,
  onRegistrar,
  dataInicial,
  conteudoExtra,
  matrizFixa,
  matrizEmCadastro,
  partoSemTentativa,
  onConferirDataParto,
  revisaoContextoParto,
  criasIniciais,
  tipoExameInicial,
  finalidadeInicial,
  propriedadeId: propriedadeIdInformada,
  tentativaInicial,
  tentativaRascunho,
  demandaInicial: demandaInformada,
  modalMatriz = false,
  contextoCiclo,
  retornoFoco,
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
  modalMatriz?: boolean;
  contextoCiclo?: string;
  retornoFoco?: HTMLElement | null;
  inline?: boolean;
  /** Atendimento complexo em página própria, preservando o formulário clínico. */
  pagina?: boolean;
  onFechar: () => void;
  onSalvo: () => void;
  onPrepararIatf?: (animaisIds: string[]) => void;
  onRetornoRegistrado?: (idAvaliacao: string) => void;
  dataInicial?: string;
  conteudoExtra?: ReactNode;
  matrizFixa?: boolean;
  matrizEmCadastro?: boolean;
  partoSemTentativa?: boolean;
  onConferirDataParto?: (data: string) => boolean;
  revisaoContextoParto?: number;
  criasIniciais?: CriaInput[];
  tipoExameInicial?: string;
  finalidadeInicial?: AvaliacaoInput["finalidade"];
  onRegistrar?: (
    input: TentativaInput | AvaliacaoInput | PartoInput,
  ) => Promise<void>;
}) {
  const usarModalMatriz = modalMatriz && !inline && !pagina;
  const situacaoNaMatriz = usarModalMatriz && acaoOriginal === "situacao";
  const demandaInicial = situacaoNaMatriz ? undefined : demandaInformada;
  const [situacao, setSituacao] = useState<SituacaoMatriz | "">(situacaoNaMatriz ? "" : "VAZIA");
  // Gestante é uma entrada para o diagnóstico positivo, sem criar um fato de situação inicial.
  const gestanteInicial = situacaoNaMatriz && situacao === "GESTANTE";
  const acao = gestanteInicial ? "avaliacao" : acaoOriginal;
  const idInstancia = useId();
  const formId = usarModalMatriz ? idInstancia : "form-reproducao";
  const propriedadeId = propriedadeIdInformada ?? getPropriedadeAtiva();
  const usuario = getUsuario();
  const podeValores = !!usuario && podeAcessarArea("financeiro") && (usuario.dono || usuario.flags.includes("verValores"));
  const envio = useRef<{ payload: string; chave: string } | null>(null);
  const [registroSalvo, setRegistroSalvo] = useState<string | null>(null);
  const [animalId, setAnimalId] = useState(animalInicial ?? "");
  const dataRegistro = useState(() => dataInicial ?? hoje());
  const dataDiagnosticoInicial = useState(dataRegistro[0]);
  const [data, setData] = gestanteInicial ? dataDiagnosticoInicial : dataRegistro;
  const [erro, setErro] = useState<string | null>(null);
  const formularioRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (situacaoNaMatriz && erro) formularioRef.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "nearest" });
  }, [situacaoNaMatriz, erro]);
  const [ocupado, setOcupado] = useState(false);
  const [etapaParto, setEtapaParto] = useState<"parto" | "pos">("parto");
  const [revisaoRegistro, setRevisaoRegistro] = useState<RevisaoRegistro | null>(null);
  const contextoPartoAnterior = useRef(revisaoContextoParto);
  useEffect(() => {
    if (contextoPartoAnterior.current === revisaoContextoParto) return;
    contextoPartoAnterior.current = revisaoContextoParto;
    setRevisaoRegistro(null);
    setEtapaParto("parto");
    setErro(null);
  }, [revisaoContextoParto]);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const rascunhoAlterado = useRef(false);
  const operacaoAtiva = useRef(false);
  const resolverSaida = useRef<((permitir: boolean) => void) | null>(null);
  useEffect(() => {
    if (!pagina && !usarModalMatriz) return;
    const cancelarGuarda = registrarGuardaNavegacao(async () => {
      if (operacaoAtiva.current || resolverSaida.current) return false;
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
  }, [pagina, usarModalMatriz]);
  function solicitarSaida() {
    if (operacaoAtiva.current || resolverSaida.current) return;
    if ((!pagina && !usarModalMatriz) || !rascunhoAlterado.current) { onFechar(); return; }
    resolverSaida.current = permitir => { if (permitir) onFechar(); };
    setConfirmarSaida(true);
  }
  function responderSaida(permitir: boolean) {
    if (operacaoAtiva.current) return;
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
  const [procedimentoEscolhido, setProcedimentoEscolhido] = useState(!usarModalMatriz || !!tentativaInicial || !!tentativaRascunho?.tipo);
  const [tipo, setTipo] = useState<TentativaInput["tipo"]>(tentativaRascunho?.tipo ?? tentativaInicial?.tipo ?? "IA");
  const [idadeEmbriaoDias, setIdadeEmbriaoDias] = useState(String(tentativaRascunho?.idadeEmbriaoDias ?? ""));
  const [origem, setOrigem] = useState<TentativaInput["origem"]>(tentativaRascunho?.origem ?? (tentativaInicial && tentativaInicial.tipo !== "COBERTURA" ? "ESTOQUE" : "DOCUMENTADA"));
  const [resumoOrigem, setResumoOrigem] = useState<ResumoOrigemTentativa>({});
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
    if (!procedimentoEscolhido || !animalId || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !["IA", "TE", "COBERTURA"].includes(tipo)) { setConsultaSanitaria("ociosa"); return; }
    const controle = new AbortController();
    setConsultaSanitaria("carregando");
    consultarSituacaoSanitaria(animalId, data, tipo, controle.signal, executorExterno ? propriedadeId ?? undefined : undefined).then(dados => {
      if (!controle.signal.aborted) { setSituacaoSanitaria({ chave: chaveSanitaria, dados }); setConsultaSanitaria("pronta"); }
    }).catch(() => { if (!controle.signal.aborted) setConsultaSanitaria("erro"); });
    return () => controle.abort();
  }, [acao, executorExterno, animalId, data, tipo, propriedadeId, repetirSanitaria, chaveSanitaria, procedimentoEscolhido]);
  const [motivoVinculo, setMotivoVinculo] = useState("");
  const [servicoId, setServicoId] = useState(tentativaRascunho?.operacaoServicoId ?? "");
  const [valorServico, setValorServico] = useState(tentativaRascunho?.valorServicoAtribuido ?? "");
  const [responsavel, setResponsavel] = useState<Responsavel>(() => responsavelDoRegistro(tentativaRascunho ?? {}));
  const [resultadoEscolhido, setResultado] = useState<AvaliacaoInput["resultado"] | "">("");
  const resultado = gestanteInicial ? "POSITIVO" : resultadoEscolhido;
  const [resultadoAptidao, setResultadoAptidao] = useState<AvaliacaoInput["resultadoAptidao"]>(null);
  const [retornoAptidaoEm, setRetornoAptidaoEm] = useState<string | null>(null);
  const [decisaoIatf, setDecisaoIatf] = useState<AvaliacaoInput["decisaoIatf"]>(null);
  const [conduta, setConduta] = useState<AvaliacaoInput["conduta"] | null>(null);
  const [sexoFetal, setSexoFetal] = useState<"F" | "M" | "">("");
  const [finalidadeEscolhida, setFinalidade] = useState<AvaliacaoInput["finalidade"]>(finalidadeInicial ?? "DIAGNOSTICO");
  const finalidade = gestanteInicial ? "DIAGNOSTICO" : finalidadeEscolhida;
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
  const [repetirNecessidades, setRepetirNecessidades] = useState(0);
  const [carregandoNecessidades, setCarregandoNecessidades] = useState(false);
  const [erroNecessidades, setErroNecessidades] = useState<string | null>(null);
  useEffect(() => {
    setContextuais({});
    setPreviaContextual(null);
    setPreviaConvencional(null);
  }, [animalId, propriedadeId]);
  const dataDasDemandas = usarModalMatriz ? data : undefined;
  useEffect(() => {
    let ativo = true;
    setNecessidadesContextuais([]);
    setErroNecessidades(null);
    if (acao === "avaliacao" && animalId && propriedadeId) {
      setCarregandoNecessidades(true);
      void (async () => {
        try {
          const primeira = await listarDemandasAcompanhamento(
            propriedadeId,
            animalId,
            1,
            "PENDENTE", "", 10, dataDasDemandas,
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
                  "PENDENTE", "", 10, dataDasDemandas,
                )
              ).itens,
            );
          if (ativo) setNecessidadesContextuais(itens);
        } catch (e) {
          if (ativo)
            setErroNecessidades(e instanceof Error ? e.message : String(e));
        } finally {
          if (ativo) setCarregandoNecessidades(false);
        }
      })();
    } else setCarregandoNecessidades(false);
    return () => {
      ativo = false;
    };
  }, [acao, animalId, propriedadeId, dataDasDemandas, repetirNecessidades]);
  useEffect(() => {
    if (acao !== "avaliacao") return;
    let ativo = true;
    reqV4<TipoExame[]>("/reproducao/tipos-exame?incluirInativos=true", undefined, "GET", propriedadeId ?? undefined).then(tipos => { if (ativo) { setTiposExame(tipos); setTipoExameId(atual => tipoExameInicial ?? (atual || tipos.find(t => t.ativo && t.padraoReprodutivo)?.id || tipos.find(t => t.ativo)?.id || "")); } }).catch(e => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [acao, tipoExameInicial, propriedadeId]);
  const tipoExame = tiposExame.find(t => t.id === tipoExameId);
  const [tentativaEscolhida, setTentativaId] = useState<string | undefined>(demandaInicial?.tentativaId ?? undefined);
  const motivoRegistro = useState(tentativaRascunho?.observacao ?? "");
  const observacaoDiagnosticoInicial = useState("");
  const [motivo, setMotivo] = gestanteInicial ? observacaoDiagnosticoInicial : motivoRegistro;
  const [anotacao, setAnotacao] = useState("");
  const [retorno, setRetorno] = useState("");
  const [previsao, setPrevisao] = useState("");
  useEffect(() => setCienciaSanitaria(false), [animalId, data, tipo, conduta]);
  const [dadosParto, setDadosParto] = useState(() => dadosPartoVazios(usarModalMatriz));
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
  const impactosParto = useConferenciaImpactos(usarModalMatriz && acao === "parto" ? {
    animal: animal ? [animal.brinco, animal.nome].filter(Boolean).join(" · ") : animalInicialRotulo,
    contexto: data ? `Parto de ${formatBRDateISO(data)}` : undefined,
  } : undefined);
  const gestacoesClinicas = [...(painel.gestacoes ?? []), ...(animal?.gestacao ? [{...animal.gestacao, animalId}] : [])];
  const tentativasClinicas = [...painel.tentativas, ...(animal?.ultimaTentativa && !painel.tentativas.some(t => t.id === animal.ultimaTentativa!.id) ? [{...animal.ultimaTentativa, animalId}] : [])];
  const gestacaoDoFato = gestacoesClinicas.find(g => g.animalId === animalId && g.status === "VALIDO" && (!g.confirmadaEm || g.confirmadaEm.slice(0,10) <= data) && (!g.encerradaEm || (acao === "avaliacao" && resultado === "NEGATIVO" ? g.encerradaEm.slice(0,10) > data : g.encerradaEm.slice(0,10) >= data)));
  const tentativasElegiveis = usarModalMatriz && acao === "avaliacao"
    ? filtrarTentativasAvaliacao(tentativasClinicas, painel.partos, animalId, data, propriedadeId)
    : [];
  const tentativaExplicita = demandaInicial?.tentativaId;
  const tentativaDaGestacao = tentativasClinicas.find(t => t.id === gestacaoDoFato?.tentativaId &&
    t.animalId === animalId && (t.propriedadeId == null || t.propriedadeId === propriedadeId) &&
    (!t.status || t.status === "VALIDO") && t.data.slice(0, 10) <= data);
  const vinculoGesta = tentativaDaGestacao?.id;
  const tentativaRecente = tentativasElegiveis[0];
  const tentativaId = gestanteInicial ? tentativasElegiveis.find(t => t.id === tentativaEscolhida)?.id ?? ""
    : usarModalMatriz && acao === "avaliacao"
    ? tentativaExplicita ?? (contextuais.realizadoSemDG ? "" :
      vinculoGesta ?? (!gestacaoDoFato && finalidade === "DIAGNOSTICO" ? (tentativaEscolhida ?? tentativaRecente?.id ?? "") : ""))
    : tentativaEscolhida ?? "";
  const tentativaVinculada = tentativasClinicas.find(t => t.id === tentativaId);
  const gestacaoAberta = gestanteInicial && (animal?.situacao === "GESTANTE" ||
    gestacoesClinicas.some(g => g.animalId === animalId && g.status === "VALIDO" && !g.encerradaEm));
  const impedimentoGestacao = gestanteInicial ? impedimentoDiagnosticoInicial() : null;

  function impedimentoDiagnosticoInicial() {
    if (gestacaoAberta) return "A matriz já tem uma gestação em andamento. Acesse essa gestação para registrar o acompanhamento.";
    if (!data) return null;
    const inicio = tentativaVinculada?.data.slice(0, 10) ?? data;
    if (gestacoesClinicas.some(g => g.animalId === animalId && g.status === "VALIDO" && g.encerradaEm && g.encerradaEm.slice(0, 10) >= inicio))
      return "A gestação se sobrepõe ao histórico da matriz. Confira a data do exame e a tentativa.";
    if (painel.partos.some(p => p.animalId === animalId && (!p.status || p.status === "VALIDO") && p.data.slice(0, 10) >= inicio))
      return "Há um parto registrado nessa data ou depois dela. Confira a data do exame e a tentativa.";
    return null;
  }
  const tipoTentativaVinculada = tentativaVinculada?.tipo;
  const previsaoAutomatica = tipoTentativaVinculada === "IA" || tipoTentativaVinculada === "TE";
  const necessidadesDaAvaliacao = necessidadesContextuais.filter(n => n.id === demandaInicial?.id ||
    (!!tentativaId && n.tentativaId === tentativaId) || (!!gestacaoDoFato && n.gestacaoId === gestacaoDoFato.id));
  const filtrosConclusao = { necessidades: necessidadesDaAvaliacao,
    dados: { resultado, finalidade, sexoFetal, resultadoAptidao, realizadoSemDG: contextuais.realizadoSemDG },
    data, tipoExameId, versaoFormato: tipoExame?.versaoFormato, propriedadeId, vinculos: contextuais.vinculosConclusao };
  const protocoloVinculado = tentativaVinculada?.vinculoProtocolo?.protocolo;
  const agendamentosDG = finalidade === "DIAGNOSTICO" && protocoloVinculado
    ? necessidadesDaAvaliacao.filter(n => n.finalidade === "DIAGNOSTICO" && n.tentativaId === tentativaId && n.tarefaId)
    : [];
  const demandaDGProtocolo = agendamentosDG.find(n => n.id === demandaInicial?.id)
    ?? (agendamentosDG.length === 1 ? agendamentosDG[0] : undefined);
  const diasAteExame = tentativaVinculada && data
    ? (Date.parse(data) - Date.parse(tentativaVinculada.data.slice(0, 10))) / 86_400_000 : null;
  const gestanteNaTentativa = acao === "tentativa" && (previaSanitaria?.gestacaoVigente ?? !!gestacaoDoFato);
  const outroSitioNaVisita = executorExterno && !!previaSanitaria && previaSanitaria.propriedadeId !== propriedadeId;
  const impedimentoAptidao = previaSanitaria?.aptidao === "PENDENTE"
    ? "Aptidão pendente na data da tentativa. Confira o exame em Aptidão e retornos antes de prosseguir."
    : previaSanitaria?.aptidao === "NAO_APTA"
      ? "A matriz não está apta na data da tentativa. Confira os exames e as restrições em Aptidão e retornos."
      : null;
  const tentativaImpedida = acao === "tentativa" &&
    (!procedimentoEscolhido || outroSitioNaVisita || gestanteNaTentativa || !!impedimentoAptidao || chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando" || previaSanitaria?.avaliacao === "BLOQUEIO");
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
    (acao === "avaliacao" && conduta === "DESCARTE") ||
    (acao === "avaliacao" && resultado === "NEGATIVO" && !!gestacaoDoFato);
  useEffect(() => {
    if (aguardandoSitio || situacaoNaMatriz) return;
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
  }, [sitioOperacao, aguardandoSitio, acao, executorExterno, usaTourosHistoricos, situacaoNaMatriz]);
  useEffect(() => {
    if (aguardandoSitio || situacaoNaMatriz) return;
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
  }, [sitioOperacao, aguardandoSitio, situacaoNaMatriz]);
  const sitioAnterior = useRef(sitioOperacao);
  useEffect(() => {
    if (aguardandoSitio) return;
    if (sitioAnterior.current !== sitioOperacao) {
      sitioAnterior.current = sitioOperacao;
      setDadosOrigem(atual => ({ ...origemTentativaVazia, justificativaSemOrigem: atual.justificativaSemOrigem }));
    }
  }, [aguardandoSitio, sitioOperacao]);
  const selecionaveis = acaoOriginal === "situacao"
    ? painel.animais.filter(a => a.situacao === "DESCONHECIDA")
    : painel.animais;
  if (acaoOriginal === "situacao" && (!selecionaveis.length || (animalId && animal?.situacao !== "DESCONHECIDA"))) {
    if (usarModalMatriz) return <ModalRegistroReprodutivo acao="situacao" titulo="Registro indisponível"
      animal={animal ? [animal.brinco, animal.nome].filter(Boolean).join(" · ") : animalInicialRotulo}
      retornoFoco={retornoFoco} onFechar={onFechar} rodape={<Button onClick={onFechar}>Voltar à ficha</Button>}>
      <div className="modal-terrano-secao grid gap-1" role="alert">
        <strong>{animal?.situacao ? "A situação reprodutiva da matriz já foi definida." : "A matriz não está disponível para este registro."}</strong>
        <p>Só é possível registrar a situação inicial de uma matriz com situação reprodutiva desconhecida.</p>
      </div>
    </ModalRegistroReprodutivo>;
    return <PainelCadastro aberto titulo="Registro indisponível"
      onFechar={onFechar} rodape={<Button onClick={onFechar}>Voltar</Button>}>
      <p role="alert">Só é possível registrar a situação inicial de uma matriz com situação reprodutiva desconhecida.</p>
    </PainelCadastro>;
  }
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
      {(p) => inputType === "textarea" ? <textarea {...p} className={classeInput} value={valor} rows={2}
        required={required} onChange={e => { rascunhoAlterado.current = true; setter(e.target.value); }} /> : inputType === "date" ? <DatePicker {...p} value={valor} onChange={valor => { rascunhoAlterado.current = true; setter(valor); }} required={required} max={usarModalMatriz && id === "data" ? hoje() : undefined} popoverClassName={usarModalMatriz ? "z-[1250]" : undefined}/> : (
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
    if (operacaoAtiva.current || (situacaoNaMatriz && !situacao) || impedimentoGestacao) return;
    if (usarModalMatriz && (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hoje())) {
      setErro("Informe uma data válida até hoje.");
      return;
    }
    if (usarModalMatriz && acao === "parto" && etapaParto === "parto") {
      const erroInicio = validarInicioParto(dadosParto, crias, destinoCriaPendente);
      if (erroInicio) {
        setErro(erroInicio);
        if (destinoCriaPendente) setRevelarDestino(v => v + 1);
        return;
      }
      if (onConferirDataParto?.(data) === false) return;
      setErro(null);
      setEtapaParto("pos");
      return;
    }
    if (!sitioOperacao) {
      setErro("Selecione um sítio para registrar o fato.");
      return;
    }
    if (acao === "tentativa") {
      if (!procedimentoEscolhido) { setErro("Selecione o procedimento da tentativa."); return; }
      if (usarModalMatriz && consultaSanitaria === "erro") { setErro("Repita a consulta sanitária para conferir a tentativa."); return; }
      if (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando" || (consultaSanitaria === "pronta" && !previaSanitaria)) { setErro("Aguarde a conferência sanitária."); return; }
      if (impedimentoAptidao) return;
      if (previaSanitaria?.avaliacao === "BLOQUEIO") { setErro("O registro está impedido por regra sanitária."); return; }
      if (previaSanitaria?.avaliacao === "AVISO" && !cienciaSanitaria) { setErro("Confirme a ciência dos avisos sanitários."); return; }
    }
    if (negativoBloqueado) {
      setErro(
        "Registre a perda gestacional ou corrija o diagnóstico anterior antes do resultado negativo.",
      );
      return;
    }
    if (gestanteInicial) {
      if (!tentativaId && motivoVinculo.trim().length < 5) {
        setErro("Descreva o motivo da tentativa não comprovada com pelo menos 5 caracteres.");
        return;
      }
      if (resultadoAptidao === "APTO") { setErro("Uma matriz gestante não pode ser considerada apta para nova tentativa."); return; }
      if (retorno && retorno < data) { setErro("O retorno não pode anteceder o exame."); return; }
      if (retornoAptidaoEm && retornoAptidaoEm <= data) { setErro("A reavaliação de aptidão deve ser posterior ao exame."); return; }
      if (!previsaoAutomatica && previsao && previsao < data) { setErro("A previsão de parto não pode anteceder o exame."); return; }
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
    if (usarModalMatriz && acao === "avaliacao") {
      if (tentativaId && tentativaId !== vinculoGesta && !tentativasElegiveis.some(t => t.id === tentativaId)) {
        setErro("A tentativa vinculada não está disponível para esta data e este sítio.");
        return;
      }
      if (contextuais.realizadoSemDG && !contextuais.avaliacaoContextual && !resultadoAptidao) {
        setErro("Informe a conclusão da avaliação de aptidão.");
        return;
      }
      if (!contextuais.avaliacaoContextual && !contextuais.realizadoSemDG && resultado === "NAO_AVALIADO" && motivo.trim().length < 5) {
        setErro("Informe o motivo do não atendimento com pelo menos 5 caracteres.");
        return;
      }
    }
    if (usarModalMatriz && acao === "restricao" && !acoesRestritas.length) {
      setErro("Escolha pelo menos uma intervenção para restringir.");
      return;
    }
    if (acao === "parto" && destinoCriaPendente) { setErro("Confira a sugestão de Bezerreiro e escolha o lote de cada cria ou Sem lote."); setRevelarDestino(v => v + 1); return; }
    if (acao === "parto") { const erroParto = validarDadosParto(dadosParto); if (erroParto) { setErro(erroParto); if (dadosParto.desfecho === "ABORTO" && dadosParto.observacao.trim().length < 5) setRevelarExplicacao(v => v + 1); else if (dadosParto.escoreAtivo && !escoreNumericoValido(dadosParto.escoreValor)) setRevelarEscore(v => v + 1); else setRevelarPos(v => v + 1); return; } }
    operacaoAtiva.current = true;
    setOcupado(true);
    setErro(null);
    const { produtoId, materialId, quantidade, ...camposOrigem } = dadosOrigem;
    const usaEstoque = origem === "ESTOQUE" && tipo !== "COBERTURA";
    const touroInformado = tipo === "COBERTURA" ? touroSelecionado : "";
    const payload = JSON.stringify({acao, revisaoContextoParto, revisaoSanitaria: previaSanitaria?.revisaoSanitaria, propriedadeId: sitioOperacao, animalId, data, tipo, idadeEmbriaoDias, origem, dadosOrigem, touro: touroInformado, cienciaSanitaria, servicoId, valorServico, responsavel, resultado, conduta, decisaoIatf, resultadoAptidao, retornoAptidaoEm, sexoFetal, finalidade, tipoExameId, resultados, tentativaId, motivo, anotacao, retorno, previsao, motivoVinculo, contextuais, dadosParto, crias, lactacao, situacao, classeReprodutiva, restricaoAte, acoesRestritas, restricao});
    if (envio.current?.payload !== payload) envio.current = { payload, chave: crypto.randomUUID() };
    const base = { chave: envio.current.chave, propriedadeId: sitioOperacao, animalId, data };
    try {
      if (acao === "tentativa") {
        const input: TentativaInput = {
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
        };
        if (usarModalMatriz) { setRevisaoRegistro({ acao, input }); return; }
        await (onRegistrar ?? registrarTentativa)(input);
      }
      if (acao === "avaliacao" && resultado) {
        // O servidor usa o motivo da tentativa como motivo do exame, salvo quando
        // o descarte precisa desse campo para justificar uma restrição.
        const motivoExame = gestanteInicial && conduta !== "DESCARTE" ? undefined : motivo;
        const observacaoExame = gestanteInicial
          ? conduta === "DESCARTE" ? (!tentativaId ? motivoVinculo : undefined) : motivo
          : undefined;
        const input:AvaliacaoInput={
          ...base,
          ...contextuais,
          ...(gestanteInicial ? { situacaoInicial: true as const } : {}),
          ...(usarModalMatriz ? { vinculosConclusao: vinculosElegiveisAvaliacao(filtrosConclusao) } : {}),
          ...(demandaInicial && (!usarModalMatriz || demandaInicial.tentativaId == null ||
            tentativaId === demandaInicial.tentativaId) ? { demandaAcompanhamentoId: demandaInicial.id } : {}),
          resultadoAptidao, retornoAptidaoEm, ...responsavelParaPayload(responsavel),
          resultado, finalidade, tipoExameId, resultados, formatoExameHash: tipoExame?.formatoExameHash,
          cienciaSanitaria,
          conduta: conduta ?? undefined,
          ...(resultado === "NEGATIVO" && decisaoIatf ? { decisaoIatf } : {}),
          ...(tentativaId ? { tentativaId } : {}),
          ...(demandaInicial?.gestacaoId?{gestacaoId:demandaInicial.gestacaoId}:gestacaoDoFato ? { gestacaoId: gestacaoDoFato.id } : {}),
          ...(sexoFetal && !["NAO_AVALIADO", "NEGATIVO"].includes(resultado) ? { sexoFetal } : {}),
          ...(motivoExame ? { motivo: motivoExame } : {}),
          ...(observacaoExame ? { observacao: observacaoExame } : {}),
          ...(anotacao ? { anotacaoOriginal: anotacao } : {}),
          ...(retorno ? { retornoEm: retorno } : {}),
          ...(!previsaoAutomatica && previsao && (!usarModalMatriz || (resultado === "POSITIVO" && !gestacaoDoFato)) ? { previsaoParto: previsao } : {}),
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
        if (pagina || usarModalMatriz) {
          setPreviaConvencional({ input });
          return;
        }
        await (onRegistrar ?? registrarAvaliacao)(input);
      }

      if (acao === "parto") {
        const input: PartoInput = {
          ...base,
          ...camposPartoPayload(dadosParto, data),
          ...(partoSemTentativa ? { semTentativa: true as const } : demandaInicial?.gestacaoId ? { gestacaoId: demandaInicial.gestacaoId } : gestacaoDoFato ? { gestacaoId: gestacaoDoFato.id } : {}),
          crias: dadosParto.desfecho === "ABORTO" ? [] : usarModalMatriz ? crias.map(cria => cria.viva ? cria : { ...cria, loteId: undefined }) : crias,
          ...(dadosParto.desfecho === "ABORTO" ? { iniciarLactacao: lactacao } : {}),
        };
        if (usarModalMatriz) { setRevisaoRegistro({ acao, input }); return; }
        if (!await salvarPartoComImpacto(input)) return;
      }
      if (acao === "situacao") {
        if (!situacao || situacao === "GESTANTE") return;
        const input: SituacaoInicialInput = {
          ...base,
          situacao,
          ...(classeReprodutiva === "NOVILHA" || classeReprodutiva === "VACA" ? { classeReprodutiva } : {}),
          observacao: motivo || undefined,
        };
        if (usarModalMatriz) { setRevisaoRegistro({ acao, input }); return; }
        await reqV4("/reproducao/situacoes-iniciais", input, "POST", sitioOperacao);
      }
      if (acao === "restricao") {
        const input = { ...base, tipo: restricao, motivo, acoes: acoesRestritas, ate: restricaoAte || undefined };
        if (usarModalMatriz) { setRevisaoRegistro({ acao, input }); return; }
        await reqV4("/reproducao/restricoes", input, "POST", sitioOperacao);
      }
      rascunhoAlterado.current = false;
      if (acao === "avaliacao" && resultado === "NEGATIVO" && decisaoIatf === "INDICAR" && onPrepararIatf) setRegistroSalvo(animalId);
      else concluirRegistro();
    } catch (e) {
      tratarErroRegistro(e);
    } finally {
      operacaoAtiva.current = false;
      setOcupado(false);
    }
  }
  function tratarErroRegistro(e: unknown) {
    if (acao === "tentativa" && !onRegistrar && e instanceof RebanhoApiError && ["REVISAO_SANITARIA_ALTERADA", "BLOQUEIO_SANITARIO"].includes(e.code ?? "")) {
      setRevisaoRegistro(null);
      setCienciaSanitaria(false);
      setSituacaoSanitaria(null);
      setConsultaSanitaria("carregando");
      setSanitariaAlterada(true);
      setRepetirSanitaria(v => v + 1);
      setErro("A situação sanitária mudou. Confira novamente antes de registrar.");
    } else setErro(e instanceof Error ? e.message : String(e));
  }
  async function salvarPartoComImpacto(input: PartoInput) {
    const ocorrencia = input.ocorrenciaRetencao;
    if (!matrizEmCadastro && ocorrencia?.acao === "CRIAR") {
      const confirmacoes = await impactosParto.conferir(
        [{ origem: "OCORRENCIA", animalId: input.animalId, propriedadeId: input.propriedadeId, data: ocorrencia.inicio, doencaId: ocorrencia.doencaId }],
        { [input.animalId]: animal?.brinco ?? "Matriz selecionada" },
      );
      if (!confirmacoes) return false;
      if (confirmacoes[0]) input = { ...input, ocorrenciaRetencao: { ...ocorrencia, impacto: confirmacoes[0] } };
    }
    await (onRegistrar ?? registrarParto)(input);
    return true;
  }
  async function confirmarRegistro() {
    if (!revisaoRegistro || operacaoAtiva.current) return;
    const { input } = revisaoRegistro;
    if (input.propriedadeId !== sitioOperacao || input.animalId !== animalId || input.data !== data ||
      (revisaoRegistro.acao === "tentativa" && (tentativaImpedida || revisaoRegistro.input.revisaoSanitaria !== previaSanitaria?.revisaoSanitaria))) {
      setRevisaoRegistro(null);
      setErro("O contexto do lançamento mudou. Confira os dados novamente.");
      return;
    }
    operacaoAtiva.current = true;
    setOcupado(true);
    setErro(null);
    try {
      switch (revisaoRegistro.acao) {
        case "tentativa": await (onRegistrar ?? registrarTentativa)(revisaoRegistro.input); break;
        case "parto": if (!await salvarPartoComImpacto(revisaoRegistro.input)) return; break;
        case "situacao": await reqV4("/reproducao/situacoes-iniciais", input, "POST", input.propriedadeId); break;
        case "restricao": await reqV4("/reproducao/restricoes", input, "POST", input.propriedadeId); break;
      }
      concluirRegistro();
    } catch (e) {
      tratarErroRegistro(e);
    } finally {
      operacaoAtiva.current = false;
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
    if (!input || operacaoAtiva.current) return;
    if (gestanteInicial && (impedimentoGestacao || (input.tentativaId ?? "") !== tentativaId)) {
      voltarDaRevisao();
      if (!impedimentoGestacao) setErro("A tentativa mudou. Confira o vínculo novamente.");
      return;
    }
    if (usarModalMatriz && (input.propriedadeId !== sitioOperacao || input.animalId !== animalId || input.data !== data)) {
      voltarDaRevisao();
      setErro("O contexto do lançamento mudou. Confira a avaliação novamente.");
      return;
    }
    operacaoAtiva.current = true;
    setOcupado(true);
    setErro(null);
    try {
      const avaliacaoSalva = await (onRegistrar ?? registrarAvaliacao)({
        ...input,
        ...(previaContextual ? { revisaoContextual: previaContextual.dados.revisao } : {}),
      });
      rascunhoAlterado.current = false;
      if (usarModalMatriz && avaliacaoSalva && avaliacaoSalva.retornoEm) onRetornoRegistrado?.(avaliacaoSalva.id);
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
      if (e instanceof RebanhoApiError) {
        if (e.campo === "revisaoPrevisao") setPreviaConvencional(null);
        if (usarModalMatriz && previaContextual && e.status === 409) setPreviaContextual(null);
      }
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      operacaoAtiva.current = false;
      setOcupado(false);
    }
  }
  function voltarDaRevisao() {
    setPreviaContextual(null);
    setPreviaConvencional(null);
    setRevisaoRegistro(null);
    setErro(null);
  }

  const revisandoAvaliacao = Boolean(previaContextual || previaConvencional);
  const revisando = revisandoAvaliacao || Boolean(revisaoRegistro);
  const animalRotulo = animal ? [animal.brinco, animal.nome].filter(Boolean).join(" · ") : animalInicialRotulo;
  const titulo = situacaoNaMatriz ? "Registrar situação inicial" : !usarModalMatriz || acao !== "avaliacao" ? TITULOS[acao]
    : contextuais.realizadoSemDG ? "Registrar aptidão"
    : finalidade === "RECONFIRMACAO" ? "Reconfirmar gestação"
    : finalidade === "SEXAGEM" ? "Registrar sexagem"
    : finalidadeInicial === "DIAGNOSTICO" || demandaInicial ? "Registrar diagnóstico" : TITULOS.avaliacao;
  const tituloRevisao = revisandoAvaliacao ? "Conferir efeitos da avaliação" : `Conferir ${({tentativa: "tentativa", avaliacao: "avaliação", parto: "parto", situacao: "situação inicial", restricao: "restrição"})[acao]}`;
  const descartar = <ConfirmDialog open={confirmarSaida} contexto={usarModalMatriz ? animalRotulo : undefined} title="Descartar alterações?"
    message={usarModalMatriz ? "Os dados preenchidos neste lançamento serão descartados." : "A avaliação preenchida não será salva."}
    confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger"
    camada={usarModalMatriz ? "sobreDetalhe" : "padrao"} focoInicial={usarModalMatriz ? "cancelar" : "confirmar"}
    processando={ocupado} onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)} />;
  const avaliacaoConferida = previaContextual ? <PreviaAvaliacaoContextual dados={previaContextual.dados} />
    : previaConvencional && <>
      <ConferenciaAvaliacao situacaoInicial={gestanteInicial} responsavelNome={nomeResponsavel(responsavel)} input={previaConvencional.input}
        animal={animalRotulo ?? animalId} tipoExame={tipoExame} expandirVinculos={usarModalMatriz || !!onRegistrar} emModalMatriz={usarModalMatriz}
        tentativaRotulo={tentativaVinculada ? `${ROTULOS_TENTATIVA[tentativaVinculada.tipo ?? ""] ?? "Tentativa"} · ${formatBRDateISO(tentativaVinculada.data)}` : undefined}
        gestacaoRotulo={gestacaoDoFato?.confirmadaEm ? `Confirmada em ${formatBRDateISO(gestacaoDoFato.confirmadaEm)}` : undefined}
        protocolo={protocoloVinculado?.nome} previstasPara={demandaDGProtocolo?.previstaPara}
        conclusoes={previaConvencional.input.vinculosConclusao?.map(v => necessidadesDaAvaliacao.find(n => n.id === v.demandaId)?.finalidade ?? v.campo)} />
      {previaConvencional.previsao && <ResumoPrevisaoDG previsao={previaConvencional.previsao} />}
      {usarModalMatriz && previaConvencional.input.resultado === "POSITIVO" && !gestacaoDoFato &&
        !previaConvencional.previsao && !previaConvencional.input.previsaoParto && <ResumoPrevisaoDG />}
    </>;
  const acoesRevisao = <>
    <Button type="button" variant="outline" disabled={ocupado} onClick={voltarDaRevisao}>
      {revisandoAvaliacao ? "Voltar à avaliação" : "Voltar"}
    </Button>
    <Button type="button" disabled={ocupado} onClick={() => void (revisandoAvaliacao ? confirmarContextual() : confirmarRegistro())}>
      {ocupado ? "Registrando…" : revisandoAvaliacao ? "Confirmar avaliação conferida" : "Confirmar registro"}
    </Button>
  </>;
  const acoesRegistroSalvo = <>
    <Button type="button" variant="outline" onClick={onSalvo}>Concluir</Button>
    <Button type="button" onClick={() => {
      if (!registroSalvo) return;
      try { onPrepararIatf?.([registroSalvo]); }
      catch { setErro("Diagnóstico já salvo. Não foi possível abrir a preparação; tente novamente sem registrar o diagnóstico outra vez."); }
    }}>Preparar próxima IATF</Button>
  </>;
  const diagnosticoSalvo = <><ErrorBox erro={erro} /><p role="status">Gestação não confirmada. Indicação para nova IATF registrada.</p></>;
  const acoesEdicao = <>
    {usarModalMatriz && acao === "parto" && etapaParto === "pos"
      ? <Button type="button" variant="outline" disabled={ocupado} onClick={() => { setEtapaParto("parto"); setErro(null); }}>Voltar</Button>
      // No modal, fechar já é o X; em página ou dentro de outra tela, o botão continua necessário.
      : (pagina || inline) && <Button type="button" variant="outline" disabled={ocupado} onClick={solicitarSaida}>Cancelar</Button>}
    <Button type="submit" form={formId} disabled={ocupado || negativoBloqueado || tentativaImpedida || !!impedimentoGestacao || (situacaoNaMatriz && !situacao) ||
      (usarModalMatriz && (acao === "avaliacao" && (!resultado || !tipoExameId) || acao === "tentativa" && consultaSanitaria === "erro"))}>
      {ocupado ? (usarModalMatriz ? "Conferindo…" : "Salvando…")
        : usarModalMatriz ? (acao === "parto" ? (etapaParto === "parto" ? "Continuar para cuidados" : "Revisar parto") : acao === "avaliacao" && (gestanteInicial || titulo === "Registrar diagnóstico") ? "Revisar diagnóstico" : acao === "avaliacao" ? "Conferir avaliação" : acao === "tentativa" ? "Revisar tentativa" : "Revisar registro")
          : acao === "avaliacao" && pagina ? "Conferir avaliação" : acao === "avaliacao" && contextuais.avaliacaoContextual ? "Conferir efeitos" : "Confirmar registro"}
    </Button>
  </>;

  function alterarAvaliacao(mudanca: AlteracaoAvaliacao) {
    rascunhoAlterado.current = true;
    if (mudanca.realizadoSemDG !== undefined)
      setContextuais(atual => ({ ...atual, realizadoSemDG: mudanca.realizadoSemDG, vinculosConclusao: [] }));
    if (mudanca.resultadoAptidao !== undefined) setResultadoAptidao(mudanca.resultadoAptidao);
    if (mudanca.retornoAptidaoEm !== undefined) setRetornoAptidaoEm(mudanca.retornoAptidaoEm);
    if (mudanca.resultado !== undefined) {
      setResultado(mudanca.resultado as AvaliacaoInput["resultado"] | "");
      setDecisaoIatf(null);
      if (mudanca.resultado === "NAO_AVALIADO" && !mudanca.realizadoSemDG) {
        setResultadoAptidao(null);
        setRetornoAptidaoEm(null);
      }
      if (usarModalMatriz) {
        setRetorno("");
        setPrevisao("");
        setMotivoVinculo("");
        setContextuais(atual => ({ ...atual, vinculosConclusao: [] }));
        if (mudanca.resultado === "NAO_AVALIADO" && !mudanca.realizadoSemDG) setResultados([]);
      }
      if (conduta === "IATF") setConduta(null);
    }
    if (mudanca.finalidade !== undefined) setFinalidade(mudanca.finalidade as AvaliacaoInput["finalidade"]);
    if (mudanca.sexoFetal !== undefined) setSexoFetal((mudanca.sexoFetal ?? "") as "F" | "M" | "");
    if (mudanca.conduta !== undefined) {
      setConduta(mudanca.conduta as AvaliacaoInput["conduta"]);
      if (decisaoIatf === "INDICAR") setDecisaoIatf(null);
    }
  }
  const dadosAvaliacao = { resultadoAptidao, retornoAptidaoEm, resultado, finalidade, sexoFetal,
    conduta: conduta === "IATF" ? null : conduta, realizadoSemDG: contextuais.realizadoSemDG };
  const dataFato = campo("data", usarModalMatriz
    ? ({ tentativa: "Data da tentativa", avaliacao: "Data do exame", parto: "Data do parto", situacao: "Data de referência", restricao: "Início da restrição" })[acao]
    : "Data do fato", data, setData, true, "date");
  const tipoExameCampo = seletor("tipo-exame", "Tipo de exame", tipoExameId, v => {
    setTipoExameId(v);
    setResultados([]);
    const aptidaoAvulsa = usarModalMatriz && contextuais.realizadoSemDG && !contextuais.avaliacaoContextual;
    setContextuais(aptidaoAvulsa ? { realizadoSemDG: true } : {});
  }, tiposExame.filter(t => t.ativo || t.id === tipoExameId).map(t =>
    [t.id, `${nomeExame(t.id, t.nome)} · v${t.versaoFormato ?? 1}${t.ativo ? "" : " (inativo)"}`]));
  const responsavelExame = <CampoResponsavel id="rep-responsavel-exame" rotulo="Responsável pelo exame"
    classeInput={classeInput} obrigatorio={Boolean(resultadoAptidao)} valor={responsavel}
    onChange={v => { rascunhoAlterado.current = true; setResponsavel(v); }} />;
  const formularioContextual = propriedadeId && <AvaliacaoContextualCampos propriedadeId={propriedadeId}
    contexto={contextoAvaliacao({gestacaoId: demandaInicial?.gestacaoId ?? gestacaoDoFato?.id,
      tentativaId: tentativaId || (!usarModalMatriz ? animal?.ultimaTentativa?.id : undefined), partos:animal?.partos})}
    dados={{ ...contextuais, resultado, finalidade, sexoFetal, resultadoAptidao, retornoAptidaoEm, resultados }}
    campos={tipoExame?.campos ?? []} necessidades={necessidadesDaAvaliacao}
    onTipoExame={id => { rascunhoAlterado.current = true; setTipoExameId(id); }} onChange={mudarContextuais} disabled={ocupado}
    emModalMatriz={usarModalMatriz} ocultarSemCatalogo={usarModalMatriz} dataExameISO={data} versaoFormato={tipoExame?.versaoFormato} />;
  const indicacaoIatf = resultado === "NEGATIVO" && (!usarModalMatriz || !negativoBloqueado) && seletor(
    "decisao-iatf", "Indicação para nova IATF", decisaoIatf ?? "", valor => {
      const decisao = (valor || null) as AvaliacaoInput["decisaoIatf"];
      setDecisaoIatf(decisao);
      if (decisao === "INDICAR") setConduta("IATF");
      else if (conduta === "IATF") setConduta(null);
    }, [["INDICAR", "Indicar para nova IATF"], ["NAO_INDICAR", "Não indicar neste atendimento"]], false,
  );
  const motivoTentativaDesconhecida = resultado === "POSITIVO" && !tentativaId && !gestacaoDoFato &&
    campo("vinculo-desconhecido", "Motivo da tentativa não comprovada", motivoVinculo, setMotivoVinculo, true);
  const observacoesExame = tipoExame?.campos?.filter(c => !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo)) ?? [];
  const resultadosExame = observacoesExame.length > 0 && (resultado !== "NAO_AVALIADO" || contextuais.realizadoSemDG) &&
    <CamposResultadoExame campos={camposExameParaExibicao(tipoExame?.id, observacoesExame)} valores={resultados}
      onChange={valores => { rascunhoAlterado.current = true; setResultados(valores); }} />;
  const trocarTentativa = (id: string | undefined) => {
    setTentativaId(id);
    if (gestanteInicial) setErro(null);
    else {
      setPrevisao("");
      setMotivoVinculo("");
    }
    setContextuais(atual => ({ ...atual, vinculosConclusao: [] }));
  };
  const camposAvaliacaoMatriz = acao === "avaliacao" && usarModalMatriz && <>
    {gestacaoDoFato ? <div className="modal-terrano-faixa"><HeartPulse aria-hidden="true" />
      <strong>Gestação confirmada</strong>{gestacaoDoFato.confirmadaEm && <time dateTime={gestacaoDoFato.confirmadaEm}>{formatBRDateISO(gestacaoDoFato.confirmadaEm)}</time>}
    </div> : !contextuais.realizadoSemDG && <div className="modal-terrano-faixa" data-tom={tentativaVinculada ? undefined : "neutro"}>
      {tentativaVinculada ? <><Syringe aria-hidden="true" /><span><strong>{ROTULOS_TENTATIVA[tentativaVinculada.tipo ?? ""] ?? "Tentativa"}</strong>
        {" · "}<time dateTime={tentativaVinculada.data}>{formatBRDateISO(tentativaVinculada.data)}</time></span>
        {diasAteExame != null && diasAteExame >= 0 && <span className="repro-tempo-exame">
          {diasAteExame === 0 ? "Mesmo dia" : diasAteExame === 1 ? "1 dia até o exame" : `${diasAteExame} dias até o exame`}
        </span>}</>
        : <><Unlink2 aria-hidden="true" /><strong>Sem vínculo com tentativa</strong></>}
      {!tentativaExplicita && tentativaRecente && <Button type="button" variant="outline" className="ml-auto" onClick={() => {
        rascunhoAlterado.current = true;
        trocarTentativa(tentativaVinculada ? "" : gestanteInicial ? tentativaRecente.id : undefined);
      }}>{tentativaVinculada ? "Desvincular" : "Vincular à mais recente"}</Button>}
    </div>}
    {protocoloVinculado && <div className="modal-terrano-faixa">
      <ClipboardList aria-hidden="true" /><span>Protocolo <strong>{protocoloVinculado.nome}</strong></span>
      {demandaDGProtocolo?.previstaPelaRegra && <span>Diagnóstico previsto em <time dateTime={demandaDGProtocolo.previstaPelaRegra}>{formatBRDateISO(demandaDGProtocolo.previstaPelaRegra)}</time></span>}
      {demandaDGProtocolo?.previstaPara && demandaDGProtocolo.previstaPara !== demandaDGProtocolo.previstaPelaRegra &&
        <span>{demandaDGProtocolo.previstaPelaRegra ? "Reagendado para" : "Diagnóstico previsto em"} <time dateTime={demandaDGProtocolo.previstaPara}>{formatBRDateISO(demandaDGProtocolo.previstaPara)}</time></span>}
    </div>}
    {demandaDGProtocolo?.previstaPara && data !== demandaDGProtocolo.previstaPara.slice(0, 10) &&
      <div className="modal-terrano-faixa" data-tom="atencao"><ShieldAlert aria-hidden="true" />
        A data do exame é diferente da data agendada.
      </div>}
    {!tentativaId && !contextuais.realizadoSemDG && finalidade === "DIAGNOSTICO" && tentativaRecente?.vinculoProtocolo &&
      necessidadesContextuais.some(n => n.finalidade === "DIAGNOSTICO" && n.tarefaId && n.tentativaId === tentativaRecente.id) &&
      <div className="modal-terrano-faixa" data-tom="atencao"><ShieldAlert aria-hidden="true" />O diagnóstico previsto pelo protocolo requer o vínculo com a tentativa.</div>}
    {contextuais.avaliacaoContextual ? dataFato : <CamposAvaliacao emModalMatriz indicacaoExplicita
      diagnosticoPositivoFixo={gestanteInicial} fixarFinalidade={Boolean(finalidadeInicial || demandaInicial)} dados={dadosAvaliacao}
      onChange={alterarAvaliacao} dataExame={dataFato} aposResultado={<>
        {negativoBloqueado && <div className="modal-terrano-faixa" data-tom="atencao"><ShieldAlert aria-hidden="true" />
          A conclusão diverge da gestação registrada. Confira a gestação antes de registrar uma perda.
        </div>}
        {motivoTentativaDesconhecida}
        <div className="modal-terrano-grade">
          {indicacaoIatf}
          {resultado === "POSITIVO" && !gestacaoDoFato && !previsaoAutomatica && campo("previsao", "Previsão de parto informada", previsao, setPrevisao, false, "date")}
          {resultado && campo("retorno", resultado === "NAO_AVALIADO" && !contextuais.realizadoSemDG ? "Reagendar para" : "Retorno previsto", retorno, setRetorno, false, "date")}
        </div>
        {resultado && <VinculosConclusaoAvaliacao {...filtrosConclusao} onChange={vinculosConclusao => mudarContextuais({ vinculosConclusao })} />}
      </>} />}
    {contextuais.avaliacaoContextual && negativoBloqueado && <div className="modal-terrano-faixa" data-tom="atencao">
      <ShieldAlert aria-hidden="true" />A conclusão diverge da gestação registrada. Confira a gestação antes de registrar uma perda.
    </div>}
    <section className="modal-terrano-secao">
      <h3><ClipboardList aria-hidden="true" />Dados do exame</h3>
      <div className="modal-terrano-grade">{tipoExameCampo}{responsavelExame}</div>
      {!tiposExame.length && <p role="status">Nenhum tipo de exame disponível. Confira os cadastros de Reprodução.</p>}
      {campo("anotacao", "Anotação original", anotacao, setAnotacao)}
      {!gestanteInicial && formularioContextual}
      {carregandoNecessidades && <p role="status" className="text-sm text-ink-3">Consultando acompanhamentos…</p>}
      {erroNecessidades && <div className="grid justify-items-start gap-2">
        <ErrorBox erro={`Não foi possível consultar os acompanhamentos: ${erroNecessidades}`} />
        <Button type="button" variant="outline" onClick={() => setRepetirNecessidades(v => v + 1)}>Repetir consulta</Button>
      </div>}
      {!contextuais.avaliacaoContextual && resultadosExame}
      {contextuais.avaliacaoContextual && motivoTentativaDesconhecida}
    </section>
    <section className="modal-terrano-secao">
      <h3><NotebookPen aria-hidden="true" />Conduta e observações</h3>
      {!contextuais.avaliacaoContextual && <div className="modal-terrano-grade">
        <div className="grid gap-2"><span className="text-sm font-medium">Conduta</span>
          <CamposAvaliacao secao="conduta" indicacaoExplicita dados={dadosAvaliacao} onChange={alterarAvaliacao} />
        </div>
      </div>}
      {campo("motivo", gestanteInicial && conduta === "DESCARTE" ? "Motivo do descarte" : resultado === "NAO_AVALIADO" && !contextuais.realizadoSemDG ? "Motivo do não atendimento" : "Observações",
        motivo, setMotivo, exigeMotivo || (resultado === "NAO_AVALIADO" && !contextuais.realizadoSemDG), "textarea")}
    </section>
  </>;

  const responsavelTentativaCampo = <CampoResponsavel id="rep-responsavel" rotulo="Responsável"
    classeInput={classeInput} valor={responsavel}
    onChange={v => { rascunhoAlterado.current = true; setResponsavel(v); }} />;
  const escolherProcedimento = (valor: TentativaInput["tipo"]) => {
    if (valor !== tipo) mudarOrigem(valor === "COBERTURA" && origem === "ESTOQUE" ? "DOCUMENTADA" : origem);
    setTipo(valor);
    setProcedimentoEscolhido(true);
  };
  const faixaTentativa = usarModalMatriz && acao === "tentativa" &&
    <div className="modal-terrano-faixa" data-tom={gestanteNaTentativa ? "atencao" : undefined}>
      <Syringe aria-hidden="true" />
      {gestanteNaTentativa ? <strong>Gestação na data selecionada</strong> : <span>{previaSanitaria?.propriedadeNome
        ? <>Sítio na data da tentativa <strong>{previaSanitaria.propriedadeNome}</strong></>
        : <><strong>Tentativa avulsa</strong>{animal?.diasParto != null && data === hoje() ? ` · ${animal.diasParto} dias pós-parto` : ""}</>}</span>}
    </div>;
  const campoClasse = acao === "situacao" && seletor(
    "classe-reprodutiva", "Classe na data do registro", classeReprodutiva, setClasseReprodutiva, [
      ["NOVILHA", "Novilha — nunca pariu, conforme evidência"],
      ["VACA", "Vaca — já pariu, conforme evidência"],
    ], false, "Não determinada",
  );
  const formulario = (
      <form
        id={formId}
        onChangeCapture={() => { rascunhoAlterado.current = true; if (acao === "parto" || situacaoNaMatriz) setErro(null); }}
        onInvalidCapture={() => { if (acao === "parto") setErro(null); }}
        ref={formularioRef}
        className="repro-registro"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void salvar();
        }}
      >
        <fieldset disabled={usarModalMatriz ? ocupado || revisando : acao === "parto" && ocupado} className="contents">
        {usarModalMatriz && acao === "parto" && <EtapasParto etapa={etapaParto} />}
        {acao !== "tentativa" && !(usarModalMatriz && acao === "parto" && etapaParto === "pos") && conteudoExtra}
        <ErrorBox erro={erro} />
        {situacaoNaMatriz ? <EscolhaSituacao valor={situacao} onChange={setSituacao} impedimento={impedimentoGestacao}>
          {gestanteInicial ? !gestacaoAberta && camposAvaliacaoMatriz : <>
            <div className="modal-terrano-grade">{dataFato}{campoClasse}</div>
            {campo("motivo", "Evidência ou referência", motivo, setMotivo, exigeEvidenciaClasse)}
          </>}
        </EscolhaSituacao> : <>
        {faixaTentativa}
        {(!usarModalMatriz || acao !== "avaliacao") && (!usarModalMatriz || acao !== "parto" || etapaParto === "parto") && <section className={acao === "parto" ? "repro-registro-identidade repro-registro-identidade-parto" : "repro-registro-identidade"} aria-label="Animal e data do fato">
        {pagina && <h2 className="sm:col-span-2 font-semibold text-lg">Atendimento</h2>}
        {usarModalMatriz && animalInicial ? null : matrizFixa ? <div className="text-sm"><span className="block text-ink-3">Matriz</span><strong>{[animal?.brinco?.trim(), animal?.nome?.trim()].filter(Boolean).join(" ") || "Matriz em cadastro"}</strong></div> : acao === "tentativa" && animalInicial ? <div>
          <p className="text-sm font-medium">{tipo === "TE" ? "Receptora" : "Animal"}</p>
          <p className="font-semibold">{animal ? [animal.brinco, animal.nome].filter(Boolean).join(" · ") : animalInicialRotulo ?? "Animal selecionado"}</p>
        </div> : seletor(
          "animal",
          tipo === "TE" && acao === "tentativa" ? "Receptora" : "Animal",
          animalId,
          setAnimalId,
          selecionaveis.map((a) => [
            a.animalId,
            `${a.brinco} ${a.nome ?? ""}`,
          ]),
        )}
        {dataFato}
        {usarModalMatriz && acao === "tentativa" && responsavelTentativaCampo}
        </section>}
        {camposAvaliacaoMatriz}
        {(!usarModalMatriz || acao !== "avaliacao" || conduta === "IATF") && <section className="repro-registro-dados" aria-labelledby="repro-dados-titulo"><h2 id="repro-dados-titulo" className={acao === "parto" || usarModalMatriz && acao === "tentativa" ? "sr-only" : undefined}>{{tentativa:"Procedimento e material",avaliacao:"Resultado e acompanhamento",parto:"Parto e crias",situacao:"Referências da situação inicial",restricao:"Alcance da restrição"}[acao]}</h2><div className="repro-registro-campos">
        {acao === "tentativa" && (
          <>
            {usarModalMatriz ? <fieldset className="repro-avaliacao-resultado">
              <legend>Procedimento</legend>
              <div className="repro-avaliacao-opcoes">
                {([["IA", "Inseminação"], ["TE", "Transferência"], ["COBERTURA", "Cobertura"]] as const).map(([valor, rotulo]) =>
                  <label key={valor}><input type="radio" name={`${formId}-procedimento`} value={valor}
                    checked={procedimentoEscolhido && tipo === valor} onChange={() => escolherProcedimento(valor)} />{rotulo}</label>)}
              </div>
            </fieldset> : seletor("tipo", "Procedimento", tipo, v => escolherProcedimento(v as TentativaInput["tipo"]),
              Object.entries(ROTULOS_TENTATIVA))}
            {procedimentoEscolhido && <>
            {impedimentoAptidao && !gestanteNaTentativa && !outroSitioNaVisita && <p role="alert" className="col-span-full rounded-lg border border-border p-3 text-sm">{impedimentoAptidao}</p>}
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
            <CamposOrigemTentativa tipo={tipo} origem={origem} dados={dadosOrigem} data={data} onResumo={usarModalMatriz ? setResumoOrigem : undefined}
              propriedadeId={aguardandoSitio ? null : sitioOperacao}
              onChange={patch => {
                if (Object.keys(patch).some(chave => !["produtoId", "materialId", "unidadeProduto", "rastrearPartidas"].includes(chave)) ||
                  (!("produtoId" in patch) && "materialId" in patch)) rascunhoAlterado.current = true;
                setDadosOrigem(atual => ({ ...atual, ...patch }));
              }} />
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
              ciencia={cienciaSanitaria} onCiencia={valor => { rascunhoAlterado.current = true; setCienciaSanitaria(valor); }} alterada={sanitariaAlterada} />
            {!usarModalMatriz && <div className="col-span-full">{responsavelTentativaCampo}</div>}
            <div className="col-span-full">
              {origem === "SERVICO" ? camposServico(true) : <OpcaoComCampos rotulo="Informar serviço contratado"
                ativo={informarServico} onChange={ativo => {
                  rascunhoAlterado.current = true;
                  setInformarServico(ativo);
                  if (!ativo) { setServicoId(""); setValorServico(""); }
                }}>{camposServico(false)}</OpcaoComCampos>}
            </div>
            </>}
          </>
        )}
        {acao === "avaliacao" && !usarModalMatriz && (
          <>
            {tipoExameCampo}
            {!tiposExame.length && <p role="status">Nenhum tipo de exame disponível. Confira os cadastros de Reprodução.</p>}
            {responsavelExame}
            {formularioContextual}
            {contextuais.avaliacaoContextual && erroNecessidades && <ErrorBox erro={`Não foi possível consultar os cuidados existentes: ${erroNecessidades}`} />}
            {!contextuais.avaliacaoContextual && <CamposAvaliacao indicacaoExplicita dados={dadosAvaliacao} onChange={alterarAvaliacao} />}
            {!contextuais.avaliacaoContextual && indicacaoIatf && <div className="grid gap-2">{indicacaoIatf}</div>}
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
        {acao === "parto" && <PartoCampos revelarPos={revelarPos} revelarDestino={revelarDestino} revelarEscore={revelarEscore} revelarExplicacao={revelarExplicacao} lotesCarregando={catalogosCarregando} onDestinoPendente={setDestinoCriaPendente} valor={dadosParto} onChange={valor => { rascunhoAlterado.current = true; setDadosParto(valor); }} crias={crias} setCrias={setCrias} onEditarCrias={() => { rascunhoAlterado.current = true; criaInicialIntacta.current = false; }} etapa={usarModalMatriz ? etapaParto : undefined} onEtapa={usarModalMatriz ? setEtapaParto : undefined} data={data} lotes={lotes} lactacao={lactacao} setLactacao={setLactacao} animalId={matrizEmCadastro ? "" : animalId} propriedadeId={propriedadeId ?? undefined} />}
        {acao === "situacao" &&
          seletor("situacao", "Situação inicial", situacao, valor => { if (valor === "VAZIA" || valor === "DESCONHECIDA") setSituacao(valor); }, [
            ["VAZIA", "Vazia"],
            ["DESCONHECIDA", "Desconhecida"],
          ])}
        {campoClasse}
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
                    {ROTULOS_TENTATIVA[a] ?? a}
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
        </div></section>}
        {acao === "tentativa" && conteudoExtra}
        {acao !== "parto" && !(usarModalMatriz && (acao === "avaliacao" || acao === "tentativa" && !procedimentoEscolhido)) && campo("motivo", acao === "situacao" ? "Evidência ou referência" : acao === "tentativa" ? "Observação" : "Motivo / observação", motivo, setMotivo, exigeMotivo)}
        </>}
        </fieldset>
      </form>
  );
  if (!usarModalMatriz) {
    if (revisandoAvaliacao) return <FormShellReproducao inline={inline} pagina={pagina}
      titulo={tituloRevisao} onFechar={voltarDaRevisao} bloqueado={ocupado} rodape={acoesRevisao}>
      {descartar}<ErrorBox erro={erro} />{avaliacaoConferida}
    </FormShellReproducao>;
    if (registroSalvo) return <FormShellReproducao inline={inline} pagina={pagina}
      titulo="Avaliação registrada" onFechar={onSalvo} bloqueado={false} rodape={acoesRegistroSalvo}>
      {diagnosticoSalvo}
    </FormShellReproducao>;
    return <>{impactosParto.painel}{descartar}<FormShellReproducao inline={inline} pagina={pagina}
      sobreDetalhe={matrizEmCadastro} titulo={titulo} onFechar={solicitarSaida} bloqueado={ocupado} rodape={acoesEdicao}>
      {formulario}
    </FormShellReproducao></>;
  }
  return <>
    {impactosParto.painel}
    <ModalRegistroReprodutivo acao={acaoOriginal} titulo={registroSalvo ? "Avaliação registrada" : revisando ? tituloRevisao : titulo}
      animal={animalRotulo} contexto={contextoCiclo} onFechar={registroSalvo ? onSalvo : solicitarSaida}
      bloqueado={ocupado} retornoFoco={retornoFoco} etapa={registroSalvo ? "salvo" : revisando ? "revisao" : etapaParto}
      rodape={registroSalvo ? acoesRegistroSalvo : revisando ? acoesRevisao : acoesEdicao}>
      <div hidden={revisando || !!registroSalvo}>{formulario}</div>
      {registroSalvo && diagnosticoSalvo}
      {revisando && <><ErrorBox erro={erro} />{avaliacaoConferida}
        {revisaoRegistro?.acao === "parto" && <>
          <EtapasParto etapa="revisao" />
          {conteudoExtra}
          <ConferenciaRegistroParto parto={revisaoRegistro.input} valor={dadosParto} lotes={lotes} />
        </>}
        {revisaoRegistro && revisaoRegistro.acao !== "parto" && <ResumoRegistro
          revisao={revisaoRegistro}
          origem={resumoOrigem}
          rotuloTouro={tourosDisponiveis.find(t => t.id === touroSelecionado)?.brinco ?? genitores.find(g => `externo:${g.id}` === touroSelecionado)?.nome}
          rotuloServico={servicos.find(s => s.id === servicoId)?.descricao ?? undefined}
          rotuloSitio={previaSanitaria?.propriedadeNome}
          responsavel={nomeResponsavel(responsavel)} unidade={dadosOrigem.unidadeProduto} />}
      </>}
    </ModalRegistroReprodutivo>
    {descartar}
  </>;
}

const ROTULOS_TENTATIVA: Record<string, string> = {
  IA: "Inseminação artificial", TE: "Transferência de embrião", COBERTURA: "Cobertura",
};
const ROTULOS_ORIGEM: Record<TentativaInput["origem"], string> = {
  ESTOQUE: "Estoque do sítio", SERVICO: "Incluído no serviço", DOCUMENTADA: "Origem documentada",
};
const ROTULOS_RESTRICAO: Record<string, string> = {
  TEMPORARIA: "Temporária", PERMANENTE: "Permanente", DESCARTE: "Descarte reprodutivo",
};

function filtrarTentativasAvaliacao(tentativas: FatoReprodutivo[], partos: FatoReprodutivo[], animalId: string, data: string, propriedadeId: number | null) {
  const ultimoParto = partos.filter(parto => parto.animalId === animalId &&
    (!parto.status || parto.status === "VALIDO") && parto.data.slice(0, 10) <= data)
    .sort((a, b) => b.data.localeCompare(a.data) || (b.ordem ?? 0) - (a.ordem ?? 0))[0];
  return tentativas.filter(tentativa => tentativa.animalId === animalId &&
    (!tentativa.status || tentativa.status === "VALIDO") &&
    (tentativa.propriedadeId == null || tentativa.propriedadeId === propriedadeId) &&
    tentativa.data.slice(0, 10) <= data && (!ultimoParto || tentativa.data.slice(0, 10) > ultimoParto.data.slice(0, 10) ||
      (tentativa.data.slice(0, 10) === ultimoParto.data.slice(0, 10) &&
        tentativa.ordem != null && ultimoParto.ordem != null && tentativa.ordem > ultimoParto.ordem)))
    .sort((a, b) => b.data.localeCompare(a.data) || (b.ordem ?? 0) - (a.ordem ?? 0));
}

function ResumoRegistro({ revisao, origem, rotuloTouro, rotuloServico, rotuloSitio, responsavel, unidade }: {
  revisao: Exclude<RevisaoRegistro, { acao: "parto" }>;
  origem: ResumoOrigemTentativa;
  rotuloTouro?: string;
  rotuloServico?: string;
  rotuloSitio?: string | null;
  responsavel?: string;
  unidade?: string;
}) {
  const linhas: Array<[string, string | null | undefined]> = [["Data", formatBRDateISO(revisao.input.data)]];
  if (rotuloSitio) linhas.push(["Sítio", rotuloSitio]);
  switch (revisao.acao) {
    case "tentativa": {
      const { input } = revisao;
      const produto = origem.produto?.id === input.produtoId ? origem.produto?.nome : null;
      const material = origem.material?.id === input.materialId ? origem.material?.nome : null;
      const lote = origem.lote && origem.lote.id === input.partidaId ? origem.lote : null;
      linhas.push(["Procedimento", ROTULOS_TENTATIVA[input.tipo]], ["Origem", ROTULOS_ORIGEM[input.origem]],
        ["Responsável", responsavel || "Não informado"],
        ["Touro", rotuloTouro], ["Material", produto ?? material ?? (input.materialId ? "Material selecionado" : null)],
        ["Lote de estoque", lote?.nome ?? (input.partidaId ? "Lote selecionado" : null)],
        ["Validade", lote ? lote.validade ? formatBRDateISO(lote.validade) : "Não informada" : null],
        ["Quantidade a consumir", input.quantidade != null ? `${input.quantidade}${unidade ? " " + unidade.toLowerCase() : ""}` : null],
        ["Idade do embrião", input.idadeEmbriaoDias != null ? `${input.idadeEmbriaoDias} dias` : null],
        ["Serviço vinculado", input.operacaoServicoId ? rotuloServico ?? "Serviço selecionado" : null],
        ["Valor atribuído ao serviço", input.valorServicoAtribuido != null
          ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(input.valorServicoAtribuido)) : null],
        ["Origem informada", input.justificativaSemOrigem], ["Justificativa de quantidade", input.motivoQuantidadeExcepcional],
        ["Uso excepcional", input.motivoDocumentacaoExcepcional], ["Aviso sanitário", input.cienciaSanitaria ? "Ciência registrada" : null],
        ["Validade desconhecida", input.cienciaValidadeDesconhecida ? "Ciência registrada" : null], ["Observações", input.observacao]);
      break;
    }
    case "situacao":
      linhas.push(["Situação inicial", revisao.input.situacao === "VAZIA" ? "Vazia" : "Desconhecida"],
        ["Classe na data", revisao.input.classeReprodutiva === "VACA" ? "Vaca" : revisao.input.classeReprodutiva === "NOVILHA" ? "Novilha" : "Não determinada"],
        ["Evidência ou referência", revisao.input.observacao]);
      break;
    case "restricao":
      linhas.push(["Tipo de restrição", ROTULOS_RESTRICAO[revisao.input.tipo]],
        ["Até", revisao.input.ate ? formatBRDateISO(revisao.input.ate) : "Sem data informada"],
        ["Intervenções restringidas", revisao.input.acoes.map(acao => ROTULOS_TENTATIVA[acao] ?? acao).join(", ")],
        ["Motivo", revisao.input.motivo]);
  }
  if (revisao.acao === "situacao") return <div className="repro-grade-dados">
    <dl aria-label="Dados a registrar">
      {linhas.filter(([, valor]) => valor).map(([rotulo, valor], indice) =>
        <DadoReprodutivo key={rotulo} rotulo={rotulo} destaque={indice < 2} inteiro={indice >= 2}>{valor}</DadoReprodutivo>)}
    </dl>
  </div>;
  return <dl className="modal-terrano-grade modal-terrano-resumo" aria-label="Dados a registrar">
    {linhas.filter(([, valor]) => valor != null && valor !== "").map(([rotulo, valor]) =>
      <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
  </dl>;
}

function FormShellReproducao({ inline, pagina, sobreDetalhe, titulo, onFechar, bloqueado, rodape, children }: { inline: boolean; pagina: boolean; sobreDetalhe?: boolean; titulo: string; onFechar: () => void; bloqueado: boolean; rodape: ReactNode; children: ReactNode }) {
  if (pagina) return <div className="repro-avaliacao-pagina"><PageHeader titulo={titulo} acao={<div className="flex flex-wrap justify-end gap-2">{rodape}</div>} /><section className="repro-avaliacao-corpo">{children}</section></div>;
  return inline ? <section className="grid gap-4 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{titulo}</h3><div className="flex flex-wrap gap-2">{rodape}</div></div>{children}</section> : <PainelCadastro icon={HeartPulse} aberto camada={sobreDetalhe ? "sobreDetalhe" : "padrao"} titulo={titulo} onFechar={onFechar} bloqueado={bloqueado} rodape={rodape}>{children}</PainelCadastro>;
}

function ConferenciaAvaliacao({ situacaoInicial, input, animal, tipoExame, expandirVinculos, responsavelNome, emModalMatriz, tentativaRotulo, gestacaoRotulo, protocolo, previstasPara, conclusoes }: { situacaoInicial?: boolean; input: AvaliacaoInput; animal: string; tipoExame?: TipoExame; expandirVinculos: boolean; responsavelNome?: string; emModalMatriz?: boolean; tentativaRotulo?: string; gestacaoRotulo?: string; protocolo?: string; previstasPara?: string | null; conclusoes?: string[] }) {
  const aptidao: Record<string, string> = { APTO: "Apta", NAO_APTO: "Não apta", INCONCLUSIVO: "Inconclusiva" };
  const finalidade: Record<string, string> = { DIAGNOSTICO: "Diagnóstico de gestação", RECONFIRMACAO: "Reconfirmação", SEXAGEM: "Sexagem" };
  const itens: Array<[string, ReactNode]> = [];
  if (!situacaoInicial) itens.push(["Animal", animal], ["Data do atendimento", formatBRDateISO(input.data)]);
  itens.push(
    ["Responsável", responsavelNome || input.responsavel || "Não informado"],
    ["Tipo de exame", tipoExame ? nomeExame(tipoExame.id, tipoExame.nome) : "Não informado"],
  );
  if (!situacaoInicial) itens.push(
    ["Finalidade", input.realizadoSemDG ? "Avaliação de aptidão" : finalidade[input.finalidade ?? "DIAGNOSTICO"] ?? input.finalidade],
    ["Conclusão", input.realizadoSemDG ? aptidao[input.resultadoAptidao ?? ""] : rotulosResultadoAvaliacao[input.resultado] ?? input.resultado],
  );
  itens.push(
    ["Aptidão", input.resultadoAptidao ? aptidao[input.resultadoAptidao] ?? input.resultadoAptidao : "Não avaliada"],
    ["Sexo fetal", input.sexoFetal ? input.sexoFetal === "F" ? "Fêmea" : "Macho" : "Não informado"],
    ["Encaminhamento", input.conduta ? rotulosCondutaAvaliacao[input.conduta] ?? input.conduta : "Não informado"],
    ["Retorno previsto", input.retornoEm ? formatBRDateISO(input.retornoEm) : "Não informado"],
  );
  if (input.resultado === "NEGATIVO") {
    itens.push(["Indicação para nova IATF", input.decisaoIatf === "INDICAR" ? "Indicar para nova IATF"
      : input.decisaoIatf === "NAO_INDICAR" ? "Não indicar neste atendimento" : "Não informada"]);
  }
  const camposVinculo = <>
      {input.resultados?.map(r => <div key={r.campo}><dt className="text-sm text-ink-3">{nomeCampoExame(camposExameParaExibicao(tipoExame?.id, tipoExame?.campos ?? []).find(c => c.codigo === r.campo) ?? {codigo:r.campo})}</dt><dd>{typeof r.valor === "boolean" ? r.valor ? "Sim" : "Não" : String(r.valor)}</dd></div>)}
      {([ ["Tentativa relacionada", emModalMatriz ? tentativaRotulo ?? (input.tentativaId ? "Tentativa indicada" : "Sem vínculo") : input.tentativaId], ["Gestação relacionada", emModalMatriz ? gestacaoRotulo ?? (input.gestacaoId ? "Gestação vinculada" : null) : input.gestacaoId], ["Protocolo", protocolo], ["Diagnóstico na agenda", previstasPara ? formatBRDateISO(previstasPara) : null], ["Acompanhamentos a concluir", conclusoes?.map(c => finalidade[c] ?? c).join(", ")], ["Motivo do vínculo desconhecido", input.motivoVinculoDesconhecido], ["Anotação original", input.anotacaoOriginal], ["Motivo / observação", input.motivo], ["Observações", input.conduta === "DESCARTE" ? undefined : input.observacao], ["Previsão de parto informada", input.previsaoParto && formatBRDateISO(input.previsaoParto)], ["Retorno de aptidão", input.retornoAptidaoEm && formatBRDateISO(input.retornoAptidaoEm)] ] as const).map(([rotulo, valor]) => valor ? <div key={rotulo}><dt className="text-sm text-ink-3">{rotulo}</dt><dd>{valor}</dd></div> : null)}
    </>;
  if (situacaoInicial) return <section className="repro-grade-dados" aria-label="Conferência da avaliação">
    <dl>
      <DadoReprodutivo rotulo="Data do exame" destaque>{formatBRDateISO(input.data)}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Conclusão" destaque>{rotulosResultadoAvaliacao[input.resultado]}</DadoReprodutivo>
      {itens.map(([rotulo, valor]) =>
        <DadoReprodutivo key={rotulo} rotulo={rotulo}>{valor}</DadoReprodutivo>)}
      {camposVinculo}
    </dl>
  </section>;
  const vinculos = <dl className="grid gap-3 pt-4">{camposVinculo}</dl>;
  return <section className="grid gap-4" aria-label="Conferência da avaliação">
    <dl className={emModalMatriz ? "modal-terrano-grade modal-terrano-resumo" : "grid gap-x-8 gap-y-4 sm:grid-cols-2"}>{itens.map(([rotulo, valor]) => <div key={rotulo}><dt className="text-sm text-ink-3">{rotulo}</dt><dd className="font-medium">{valor}</dd></div>)}</dl>
    {expandirVinculos ? <section className="border-t border-border pt-4"><h3 className="font-semibold">Detalhes e vínculos do exame</h3>{vinculos}</section>
      : <details className="border-t border-border pt-4"><summary className="cursor-pointer font-semibold">Detalhes e vínculos do exame</summary>{vinculos}</details>}
  </section>;
}
