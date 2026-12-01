import { nomeExame, camposExameParaExibicao } from "../sanidade/nomeExame";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { registrarGuardaNavegacao } from "../../../navegacaoGuardada";
import { useConferenciaImpactos } from "../sanidade/ConferenciaImpactos";
import { AvaliacaoContextualCampos, type DadosFormularioContextual, type NecessidadeSelecionavel } from "./AvaliacaoContextualCampos";
import { PreviaAvaliacaoContextual } from "./PreviaAvaliacaoContextual";
import { conferirAvaliacaoContextual, contextoAvaliacao, type CamposAvaliacaoContextual, type PreviaAvaliacaoContextual as PreviaContextual } from "./avaliacao-contextual-api";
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
  listarMaterialGenetico,
} from "../api";
import type {
  GenitorDTO,
  Lote,
  MaterialGeneticoDTO,
} from "../types";
import {
  listarPartidasNutricionais,
  type PartidaNutricional,
} from "../nutricao/api";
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
  onFechar,
  onSalvo,
  onPrepararIatf,
  onRegistrar,
  dataInicial,
  conteudoExtra,
  tipoExameInicial,
  finalidadeInicial,
  propriedadeId: propriedadeIdInformada,
  tentativaInicial,
  demandaInicial,
  inline = false,
  pagina = false,
}: {
  acao: AcaoReprodutiva;
  painel: PainelReprodutivo;
  animalInicial?: string;
  propriedadeId?: number;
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
  const [quantidadeAberta, setQuantidadeAberta] = useState(!!tentativaInicial?.quantidade && tentativaInicial.quantidade !== 1);
  const [motivoQuantidadeExcepcional, setMotivoQuantidadeExcepcional] = useState("");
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

  const [materiais, setMateriais] = useState<MaterialGeneticoDTO[]>([]);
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
  const escopoPartidas = useRef<string | null>(null);
  const [tipo, setTipo] = useState<string>(tentativaInicial?.tipo ?? "IA");
  const [origem, setOrigem] = useState("DOCUMENTADA");
  const [materialId, setMaterialId] = useState(tentativaInicial?.materialId ?? "");
  const [touro, setTouro] = useState("");
  const [partidas, setPartidas] = useState<PartidaNutricional[]>([]);
  const [partidaId, setPartidaId] = useState("");
  const [cienciaValidade, setCienciaValidade] = useState(false);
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
  const usaTourosHistoricos = acao === "tentativa" && !executorExterno;
  const sitioDosTouros = usaTourosHistoricos && !aguardandoSitio ? previaSanitaria?.propriedadeId : undefined;
  const chaveDosTouros = sitioDosTouros ? JSON.stringify([animalId, data, sitioDosTouros]) : null;
  const catalogoAtual = chaveDosTouros === catalogoTouros?.chave ? catalogoTouros : null;
  const tourosDisponiveis = usaTourosHistoricos
    ? catalogoAtual && "itens" in catalogoAtual ? catalogoAtual.itens : []
    : touros;
  const touroSelecionado = !usaTourosHistoricos || touro.startsWith("externo:") || tourosDisponiveis.some(item => item.id === touro) ? touro : "";
  const carregandoTouros = aguardandoSitio || (!!chaveDosTouros && !catalogoAtual);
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
    if (acao !== "tentativa" || executorExterno) return;
    setCienciaSanitaria(false); setSituacaoSanitaria(null); setChaveConsultaSanitaria(chaveSanitaria);
    if (!animalId || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !["IA", "TE", "COBERTURA"].includes(tipo)) { setConsultaSanitaria("ociosa"); return; }
    const controle = new AbortController();
    setConsultaSanitaria("carregando");
    consultarSituacaoSanitaria(animalId, data, tipo, controle.signal).then(dados => {
      if (!controle.signal.aborted) { setSituacaoSanitaria({ chave: chaveSanitaria, dados }); setConsultaSanitaria("pronta"); }
    }).catch(() => { if (!controle.signal.aborted) setConsultaSanitaria("erro"); });
    return () => controle.abort();
  }, [acao, executorExterno, animalId, data, tipo, propriedadeId, repetirSanitaria, chaveSanitaria]);
  const [cienciaVencida, setCienciaVencida] = useState(false);
  const [motivoVencida, setMotivoVencida] = useState("");
  const [motivoVinculo, setMotivoVinculo] = useState("");
  const [servicoId, setServicoId] = useState("");
  const [valorServico, setValorServico] = useState("");
  const [quantidade, setQuantidade] = useState(tentativaInicial?.quantidade != null ? String(tentativaInicial.quantidade) : "");
  const [quantidadeTocada, setQuantidadeTocada] = useState(false);
  const [responsavel, setResponsavel] = useState("");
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
  const [previaConvencional, setPreviaConvencional] = useState<AvaliacaoInput | null>(null);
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
  const [motivo, setMotivo] = useState("");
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
  const [crias, setCrias] = useState<CriaInput[]>([
    { viva: true, sexo: "F", aptidao: "LEITE" },
  ]);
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
  const materialSelecionado = materiais.find(m => m.id === materialId);
  const paiMaterial = tipo === "COBERTURA" ? null : materialSelecionado?.touro;
  const quantidadeIaAvulsa = !onRegistrar && tipo === "IA" && origem === "ESTOQUE";
  const nomeGenitor = (g: MaterialGeneticoDTO["touro"] | null | undefined) => g ? (g.tipo === "ANIMAL" ? `${g.brinco}${g.nome ? ` · ${g.nome}` : ""}` : g.nome) : "Não informado";
  const animal = painel.animais.find((a) => a.animalId === animalId);
  const gestacoesClinicas = [...(painel.gestacoes ?? []), ...(animal?.gestacao ? [{...animal.gestacao, animalId}] : [])];
  const tentativasClinicas = [...painel.tentativas, ...(animal?.ultimaTentativa && !painel.tentativas.some(t => t.id === animal.ultimaTentativa!.id) ? [{...animal.ultimaTentativa, animalId}] : [])];
  const gestacaoDoFato = gestacoesClinicas.find(g => g.animalId === animalId && g.status === "VALIDO" && (!g.confirmadaEm || g.confirmadaEm.slice(0,10) <= data) && (!g.encerradaEm || (acao === "avaliacao" && resultado === "NEGATIVO" ? g.encerradaEm.slice(0,10) > data : g.encerradaEm.slice(0,10) >= data)));
  const negativoBloqueado =
    acao === "avaliacao" && resultado === "NEGATIVO" && !!gestacaoDoFato;
  const exigeEvidenciaClasse = acao === "situacao" && !!classeReprodutiva;
  const exigeMotivo =
    exigeEvidenciaClasse ||
    acao === "restricao" ||
    (acao === "tentativa" && origem === "DOCUMENTADA") ||
    conduta === "DESCARTE" ||
    (acao === "avaliacao" && resultado === "NEGATIVO" && !!gestacaoDoFato);
  useEffect(() => {
    if (aguardandoSitio) return;
    const chave = JSON.stringify([sitioOperacao, acao, executorExterno]);
    if (escopoCatalogos.current === chave) return;
    let ativo = true;
    setCatalogosCarregando(true);
    Promise.all([
      listarMaterialGenetico({}, sitioOperacao ?? undefined),
      listarGenitores({ sexo: "M" }, sitioOperacao ?? undefined),
      listarLotes(undefined, sitioOperacao ?? undefined),
      usaTourosHistoricos ? null : listarAnimais({ sexo: "M", pageSize: 200 }, sitioOperacao ?? undefined),
    ])
      .then(([m, g, l, t]) => {
        if (ativo) {
          escopoCatalogos.current = chave;
          setTouros(t?.itens ?? []);
          setMateriais(m);
          setGenitores(g);
          setLotes(l);
          if (acao === "tentativa" && !executorExterno) {
            setMaterialId(atual => atual && !m.some(item => item.id === atual) ? "" : atual);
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
  useEffect(() => {
    if (aguardandoSitio) return;
    const produto = materiais.find((m) => m.id === materialId)?.produto.id;
    if (!produto || origem !== "ESTOQUE") { setPartidas([]); setPartidaId(""); escopoPartidas.current = null; return; }
    const chave = JSON.stringify([produto, sitioOperacao]);
    if (escopoPartidas.current === chave) return;
    let ativo = true;
    listarPartidasNutricionais(produto, sitioOperacao)
      .then((p) => {
        if (ativo) { escopoPartidas.current = chave; setPartidas(p); setPartidaId(atual => atual && !p.some(partida => partida.id === atual) ? "" : atual); }
      })
      .catch((e) => {
        if (ativo) setErro(e.message);
      });
    return () => {
      ativo = false;
    };
  }, [materialId, materiais, origem, sitioOperacao, aguardandoSitio]);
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
    <CampoFormulario id={`rep-${id}`} rotulo={rotulo} obrigatorio={required} ajuda={id === "animal" && acao === "tentativa" && tipo === "TE" ? "O animal selecionado é a receptora. A doadora do material mantém a filiação genética da cria." : id === "material" && materialSelecionado ? `${tipo === "TE" ? `Doadora: ${nomeGenitor(materialSelecionado.doadora)}. ` : ""}Touro: ${nomeGenitor(materialSelecionado.touro)}.` : id === "servico" ? "A contratação do procedimento independe da origem do material. Estoque e Serviço podem compor a mesma tentativa. Sem parcela atribuída, o custo do Serviço permanece pendente." : id === "classe-reprodutiva" ? "A classificação não registra um parto nem libera o animal para reprodução." : undefined}>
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
  async function salvar() {
    if (!sitioOperacao) {
      setErro("Selecione um sítio para registrar o fato.");
      return;
    }
    if (acao === "tentativa" && !onRegistrar) {
      if (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando" || (consultaSanitaria === "pronta" && !previaSanitaria)) { setErro("Aguarde a conferência sanitária."); return; }
      if (previaSanitaria?.avaliacao === "BLOQUEIO") { setErro("O registro está impedido por regra sanitária."); return; }
      if (previaSanitaria?.avaliacao === "AVISO" && !cienciaSanitaria) { setErro("Confirme a ciência dos avisos sanitários."); return; }
      if (!paiMaterial && touro && !touroSelecionado) { setErro("Confira o touro na data do fato."); return; }
      if (tipo === "COBERTURA" && !touroSelecionado) { setErro("Selecione o touro da cobertura."); return; }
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
    if (acao === "tentativa" && tipo !== "COBERTURA" && !quantidadeIaAvulsa && quantidade && Number(quantidade) !== 1 && motivoQuantidadeExcepcional.trim().length < 5) { setErro("Informe o motivo da quantidade excepcional (mínimo de 5 caracteres)."); return; }
    if (acao === "parto" && destinoCriaPendente) { setErro("Confira a sugestão de Bezerreiro e escolha o lote de cada cria ou Sem lote."); setRevelarDestino(v => v + 1); return; }
    if (acao === "parto") { const erroParto = validarDadosParto(dadosParto); if (erroParto) { setErro(erroParto); if (dadosParto.desfecho === "ABORTO" && dadosParto.observacao.trim().length < 5) setRevelarExplicacao(v => v + 1); else if (dadosParto.escoreAtivo && !escoreNumericoValido(dadosParto.escoreValor)) setRevelarEscore(v => v + 1); else setRevelarPos(v => v + 1); return; } }
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    const unidadeMaterial = materiais.find(m => m.id === materialId)?.produto.unidade;
    const quantidadeEfetiva = quantidade !== "" ? Number(quantidade) : (!quantidadeIaAvulsa || !quantidadeTocada) && (unidadeMaterial === "DOSE" || unidadeMaterial === "UN") ? 1 : undefined;
    const touroInformado = paiMaterial ? "" : touroSelecionado;
    const motivoQuantidade = quantidadeIaAvulsa ? "" : motivoQuantidadeExcepcional.trim();
    const payload = JSON.stringify({acao, revisaoSanitaria: previaSanitaria?.revisaoSanitaria, propriedadeId: sitioOperacao, animalId, data, tipo, origem, materialId, touro: touroInformado, partidaId, cienciaValidade, cienciaSanitaria, cienciaVencida, motivoVencida, servicoId, valorServico, quantidade, motivoQuantidadeExcepcional: motivoQuantidade, responsavel, resultado, conduta, decisaoIatf, resultadoAptidao, retornoAptidaoEm, sexoFetal, finalidade, tipoExameId, resultados, tentativaId, motivo, anotacao, retorno, previsao, motivoVinculo, contextuais, dadosParto, crias, lactacao, situacao, classeReprodutiva, restricaoAte, acoesRestritas, restricao});
    if (envio.current?.payload !== payload) envio.current = { payload, chave: crypto.randomUUID() };
    const base = { chave: envio.current.chave, propriedadeId: sitioOperacao, animalId, data };
    try {
      if (acao === "tentativa")
        await (onRegistrar ?? registrarTentativa)({
          ...base,
          tipo: tipo as "IA" | "TE" | "COBERTURA",
          origem: origem as "ESTOQUE" | "SERVICO" | "DOCUMENTADA",
          ...(materialId && tipo !== "COBERTURA" ? { materialId } : {}),
          ...(touroInformado
            ? touroInformado.startsWith("externo:")
              ? { touroExternoId: touroInformado.slice(8) }
              : { touroId: touroInformado }
            : {}),
          ...(tipo !== "COBERTURA" && quantidadeEfetiva != null ? { quantidade: quantidadeEfetiva } : {}),
          ...(tipo !== "COBERTURA" && motivoQuantidade ? { motivoQuantidadeExcepcional: motivoQuantidade } : {}),
          ...(origem === "ESTOQUE"
            ? {
                partidaId: partidaId || undefined,
                cienciaValidadeDesconhecida: cienciaValidade,
                documentacaoExcepcional: cienciaVencida,
                motivoDocumentacaoExcepcional: motivoVencida || undefined,
              }
            : {}),
          cienciaSanitaria,
          ...(!onRegistrar && previaSanitaria ? { revisaoSanitaria: previaSanitaria.revisaoSanitaria } : {}),
          ...(servicoId ? { operacaoServicoId: servicoId, ...(podeValores && valorServico !== "" ? { valorServicoAtribuido: valorServico } : {}) } : {}),
          ...(responsavel ? { responsavel } : {}),
          ...(motivo
            ? { justificativaSemOrigem: motivo, observacao: motivo }
            : {}),
        });
      if (acao === "avaliacao" && resultado) {
        const input:AvaliacaoInput={
          ...base,
          ...contextuais,
          ...(demandaInicial?{demandaAcompanhamentoId:demandaInicial.id}:{}),
          resultadoAptidao, retornoAptidaoEm, responsavel: responsavel || undefined,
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
          ...(previsao ? { previsaoParto: previsao } : {}),
          ...(resultado === "POSITIVO" && !tentativaId && !gestacaoDoFato
            ? { motivoVinculoDesconhecido: motivoVinculo }
            : {}),
        };
        if(contextuais.avaliacaoContextual){
          const dados=await conferirAvaliacaoContextual(input,sitioOperacao);
          setPreviaContextual({input,dados});
          return;
        }
        if (pagina) {
          setPreviaConvencional(input);
          return;
        }
        await (onRegistrar ?? registrarAvaliacao)(input);
      }

      if (acao === "parto") {
        const complementos = camposPartoPayload(dadosParto, data);
        if ("ocorrenciaRetencao" in complementos && complementos.ocorrenciaRetencao?.acao === "CRIAR") {
          const ocorrencia = complementos.ocorrenciaRetencao;
          const confirmacoes = await impactosParto.conferir([{ origem: "OCORRENCIA", animalId, propriedadeId: sitioOperacao, data: ocorrencia.inicio, doencaId: ocorrencia.doencaId }], { [animalId]: animal?.brinco ?? "Matriz selecionada" });
          if (!confirmacoes) return;
          if (confirmacoes[0]) ocorrencia.impacto = confirmacoes[0];
        }
        await (onRegistrar ?? registrarParto)({
          ...base,
          ...complementos,
          ...(demandaInicial?.gestacaoId?{gestacaoId:demandaInicial.gestacaoId}:gestacaoDoFato ? { gestacaoId: gestacaoDoFato.id } : {}),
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
    const input = previaContextual?.input ?? previaConvencional;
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
        <>{previaContextual ? <PreviaAvaliacaoContextual dados={previaContextual.dados} /> : previaConvencional && <ConferenciaAvaliacao input={previaConvencional} animal={animal?.brinco ?? animalId} tipoExame={tipoExame} expandirVinculos={!!onRegistrar} />}</>
      </FormShellReproducao>
    );
  if (registroSalvo) return <FormShellReproducao inline={inline} pagina={pagina} titulo="Avaliação registrada" onFechar={onSalvo} bloqueado={false} rodape={<><Button variant="outline" onClick={onSalvo}>Concluir</Button><Button onClick={() => { try { onPrepararIatf?.([registroSalvo]); } catch { setErro("Diagnóstico já salvo. Não foi possível abrir a preparação; tente novamente sem registrar o diagnóstico outra vez."); } }}>Preparar próxima IATF</Button></>}><ErrorBox erro={erro} /><p role="status">Gestação não confirmada. Indicação para nova IATF registrada. A preparação exige revisão e confirmação próprias.</p></FormShellReproducao>;
  return (<>{impactosParto.painel}
    <ConfirmDialog open={confirmarSaida} title="Descartar alterações?" message="A avaliação preenchida não será salva." confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger" processando={ocupado} onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)}/>
    <FormShellReproducao
      inline={inline} pagina={pagina}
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
            disabled={ocupado || negativoBloqueado || (acao === "tentativa" && !onRegistrar && (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando" || previaSanitaria?.avaliacao === "BLOQUEIO"))}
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
          void salvar();
        }}
      >
        <fieldset disabled={acao === "parto" && ocupado} className="contents">
        {conteudoExtra}
        <ErrorBox erro={erro} />
        <section className={acao === "parto" ? "repro-registro-identidade repro-registro-identidade-parto" : "repro-registro-identidade"} aria-label="Animal e data do fato">
        {pagina && <h2 className="sm:col-span-2 font-semibold text-lg">Atendimento</h2>}
        {seletor(
          "animal",
          "Animal",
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
              (v) => {
                setTipo(v);
                setMaterialId("");
                setTouro("");
                if (v === "COBERTURA" && origem === "ESTOQUE") setOrigem("DOCUMENTADA");
              },
              [
                ["IA", "Inseminação artificial"],
                ["TE", "Transferência de embrião"],
                ["COBERTURA", "Cobertura"],
              ],
            )}
            {seletor("origem", "Origem do material", origem, v => { setOrigem(v); }, [
              ["DOCUMENTADA", "Origem documentada"],
              ...(tipo === "COBERTURA" ? [] : [["ESTOQUE", "Estoque do sítio"]] as [string, string][]),
              ["SERVICO", "Material incluído no Serviço"],
            ])}
            {tipo !== "COBERTURA" &&
              <div className={quantidadeIaAvulsa ? "repro-material-inteiro" : undefined}>{seletor(
                "material",
                "Material genético",
                materialId,
                v => { setMaterialId(v); setTouro(""); },
                materiais
                  .filter(
                    (m) => m.tipo === (tipo === "TE" ? "EMBRIAO" : "SEMEN"),
                  )
                  .map((m) => [
                    m.id,
                    `${m.produto.nome} · saldo ${m.saldo ?? "não informado"}`,
                  ]),
                origem === "ESTOQUE",
              )}</div>}
            {(tipo === "COBERTURA" || !paiMaterial) && seletor(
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
            {tipo !== "COBERTURA" && !quantidadeIaAvulsa && <><Button variant="outline" type="button" aria-expanded={quantidadeAberta} onClick={() => setQuantidadeAberta(v => !v)}>Quantidade excepcional ou registro histórico</Button>{quantidadeAberta && <div className="grid gap-3">{campo("quantidade", "Quantidade efetivamente utilizada", quantidade, setQuantidade, false, "number")}{campo("motivo-quantidade", "Motivo da quantidade excepcional", motivoQuantidadeExcepcional, setMotivoQuantidadeExcepcional, !!quantidade && Number(quantidade) !== 1)}</div>}</>}
            {origem === "ESTOQUE" && (
              <>
                <div className="repro-estoque-campos">
                {partidas.length > 0 &&
                  seletor(
                    "partida",
                    "Lote de estoque",
                    partidaId,
                    setPartidaId,
                    partidas.map((p) => [
                      p.id,
                      `${p.nome ?? p.codigo} · saldo ${p.saldo} · validade ${p.validade?.slice(0, 10) ?? "desconhecida"}`,
                    ]),
                    false,
                  )}
                {quantidadeIaAvulsa && campo("quantidade", `Quantidade utilizada${materialSelecionado ? ` (${materialSelecionado.produto.unidade})` : ""}`, quantidade || (!quantidadeTocada && materialSelecionado && ["DOSE", "UN"].includes(materialSelecionado.produto.unidade) ? "1" : ""), v => { setQuantidadeTocada(true); setQuantidade(v); }, true, "number")}
                </div>
                {partidas.some((p) => p.id === partidaId && !p.validade) && (
                  <ConfirmacaoCiencia
                    id="rep-validade"
                    checked={cienciaValidade}
                    onChange={setCienciaValidade}
                  >
                    Estou ciente de que a validade do lote não foi informada.
                  </ConfirmacaoCiencia>
                )}
                {partidas.some(
                  (p) =>
                    p.id === partidaId &&
                    p.validade &&
                    p.validade.slice(0, 10) < data,
                ) && (
                  <>
                    <ConfirmacaoCiencia
                      id="rep-vencido"
                      checked={cienciaVencida}
                      onChange={setCienciaVencida}
                    >
                      Estou documentando um fato já ocorrido com lote vencido.
                    </ConfirmacaoCiencia>
                    {campo(
                      "motivo-vencido",
                      "Motivo para usar lote de estoque vencido",
                      motivoVencida,
                      setMotivoVencida,
                      true,
                    )}
                  </>
                )}
              </>
            )}
            {onRegistrar ? <><AlertasSanitarios animalId={animalId} data={data} acao={tipo} propriedadeId={propriedadeId ?? undefined} /><ConfirmacaoCiencia id="rep-ciencia-sanitaria" checked={cienciaSanitaria} onChange={setCienciaSanitaria}>Estou ciente dos alertas sanitários configurados para esta intervenção.</ConfirmacaoCiencia></> : <SituacaoSanitariaTentativa dados={previaSanitaria} carregando={!!animalId && (chaveConsultaSanitaria !== chaveSanitaria || consultaSanitaria === "carregando")} erro={chaveConsultaSanitaria === chaveSanitaria && consultaSanitaria === "erro"} onRepetir={() => setRepetirSanitaria(v => v + 1)} ciencia={cienciaSanitaria} onCiencia={setCienciaSanitaria} alterada={sanitariaAlterada} />}
            {seletor(
                "servico",
                "Serviço financeiro",
                servicoId,
                v => { setServicoId(v); setValorServico(""); },
                servicos.map((s) => [
                  s.id,
                  `#${s.numero} ${s.descricao ?? "Serviço"}`,
                ]),
                tipo !== "COBERTURA" && origem === "SERVICO",
              )}

            {servicoId && podeValores && <CampoFormulario id="rep-valor-servico" rotulo="Valor atribuído ao Serviço (R$)">
              {p => <><Input {...p} className={classeInput} type="number" min="0" step="0.01" value={valorServico} onChange={e => setValorServico(e.target.value)} />
                </>}
            </CampoFormulario>}
            {campo("responsavel", "Responsável", responsavel, setResponsavel)}
          </>
        )}
        {acao === "avaliacao" && (
          <>
            {seletor("tipo-exame", "Tipo de exame", tipoExameId, v => { setTipoExameId(v); setResultados([]); setContextuais({}); }, tiposExame.filter(t => t.ativo || t.id === tipoExameId).map(t => [t.id, `${nomeExame(t.id, t.nome)} · v${t.versaoFormato ?? 1}${t.ativo ? "" : " (inativo)"}`]))}
            {!tiposExame.length && <p role="status">Nenhum tipo de exame disponível. Confira os cadastros de Reprodução.</p>}
            {campo("responsavel-exame", "Responsável pelo exame", responsavel, setResponsavel, Boolean(resultadoAptidao))}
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
            {campo(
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
        {acao === "parto" && <PartoCampos revelarPos={revelarPos} revelarDestino={revelarDestino} revelarEscore={revelarEscore} revelarExplicacao={revelarExplicacao} lotesCarregando={catalogosCarregando} onDestinoPendente={setDestinoCriaPendente} valor={dadosParto} onChange={setDadosParto} crias={crias} setCrias={setCrias} lotes={lotes} lactacao={lactacao} setLactacao={setLactacao} animalId={animalId} propriedadeId={propriedadeId ?? undefined} />}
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
        {acao !== "parto" && campo("motivo", acao === "situacao" ? "Evidência ou referência" : "Motivo / observação", motivo, setMotivo, exigeMotivo)}
        </fieldset>
      </form>
    </FormShellReproducao></>
  );
}

function FormShellReproducao({ inline, pagina, titulo, onFechar, bloqueado, rodape, children }: { inline: boolean; pagina: boolean; titulo: string; onFechar: () => void; bloqueado: boolean; rodape: ReactNode; children: ReactNode }) {
  if (pagina) return <div className="repro-avaliacao-pagina"><PageHeader titulo={titulo} acao={<div className="flex flex-wrap justify-end gap-2">{rodape}</div>} /><section className="repro-avaliacao-corpo">{children}</section></div>;
  return inline ? <section className="grid gap-4 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{titulo}</h3><div className="flex flex-wrap gap-2">{rodape}</div></div>{children}</section> : <PainelCadastro aberto titulo={titulo} onFechar={onFechar} bloqueado={bloqueado} rodape={rodape}>{children}</PainelCadastro>;
}

function ConferenciaAvaliacao({ input, animal, tipoExame, expandirVinculos }: { input: AvaliacaoInput; animal: string; tipoExame?: TipoExame; expandirVinculos: boolean }) {
  const aptidao: Record<string, string> = { APTO: "Apta", NAO_APTO: "Não apta", INCONCLUSIVO: "Inconclusiva" };
  const finalidade: Record<string, string> = { DIAGNOSTICO: "Diagnóstico de gestação", RECONFIRMACAO: "Reconfirmação", SEXAGEM: "Sexagem" };
  const itens: Array<[string, ReactNode]> = [
    ["Animal", animal], ["Data do atendimento", formatBRDateISO(input.data)],
    ["Responsável", input.responsavel || "Não informado"],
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
