import { TextoResposta, textoSemMarcacao } from "./TextoResposta";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  History,
  ImagePlus,
  Camera,
  Images,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  Square,
  Volume2,
  X,
  ExternalLink,
} from "lucide-react";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import {
  consultarAssistente,
  ouvirRespostaAssistente,
  consultarAssistenteComVoz,
  confirmarPesagemAssistente,
  obterConfiguracaoAssistente,
  listarConversasAssistente,
  obterConversaAssistente,
  salvarConversaAssistente,
  type ConfiguracaoAssistente,
  type EntradaAssistente,
  type RespostaAssistente,
  type MensagemSalva,
  type VisaoAssistente,
  type VisaoEstoqueAssistente,
} from "../api/assistente";
import { EVENTO_CONFIGURACAO_GASTOS } from "../financeiro/novo-api";
import { listarPropriedades, type PropriedadeDTO } from "../api/propriedades";
import { getToken } from "../lib/auth";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { registrarGuardaNavegacao } from "../navegacaoGuardada";
import { ConfirmDialog } from "./ConfirmDialog";
import { navegarPara } from "../router";
import { prepararPrint } from "../lib/midia-assistente";
import { pausarLocucaoTemporariamente, tocarLocucao } from "../lib/locucao-assistente";
import { useAudioAssistente } from "./useAudioAssistente";
import { GravacaoVoz } from "./GravacaoVoz";
import { useConversaVoz } from "./useConversaVoz";
import { RespostaDados } from "./RespostaDados";
import { ConferenciaPesagem } from "./ConferenciaPesagem";
import "./assistente-consulta.css";

type Anexo = { nome: string; dataUrl: string; tipo: "imagem" | "pdf" };
type Mensagem = MensagemSalva & {
  anexo?: Anexo;
  entrada?: EntradaAssistente;
  cancelada?: boolean;
};
/** No app vai junto a última resposta, para a IA entender continuações ("sim", "e dessas?"). */
const respostaAnteriorDe = (mensagens: Mensagem[]) => {
  const texto = [...mensagens].reverse().find((m) => m.resposta?.resposta)?.resposta?.resposta;
  return texto ? { respostaAnterior: texto.slice(0, 3000) } : {};
};
const mensagensPersistiveis = (mensagens: Mensagem[]): MensagemSalva[] =>
  mensagens.map(({ pergunta, resposta, erro }) => ({
    pergunta,
    ...(resposta
      ? {
          resposta: {
            modo: resposta.modo,
            resposta: resposta.resposta,
            ...(resposta.dados ? { dados: resposta.dados } : {}),
            fontes: resposta.fontes,
            consultadoEm: resposta.consultadoEm,
            escopo: resposta.escopo,
            ...(resposta.provaHistorico ? { provaHistorico: resposta.provaHistorico } : {}),
          },
        }
      : {}),
    ...(erro ? { erro } : {}),
  }));
const CONSULTAS: {
  visao: VisaoAssistente;
  titulo: string;
  pergunta: string;
}[] = [
  {
    visao: "resumo",
    titulo: "Resumo do mês",
    pergunta: "Como está o financeiro deste mês?",
  },
  {
    visao: "saldo",
    titulo: "Saldo atual",
    pergunta: "Qual é o saldo atual das contas?",
  },
  {
    visao: "pagar",
    titulo: "A pagar no mês",
    pergunta: "Quanto temos a pagar neste mês?",
  },
  {
    visao: "receber",
    titulo: "A receber no mês",
    pergunta: "Quanto temos a receber neste mês?",
  },
  {
    visao: "despesas_categoria",
    titulo: "Despesas por categoria",
    pergunta: "Quais são as despesas por categoria neste mês?",
  },
];
const CONSULTAS_ESTOQUE: {
  visao: VisaoEstoqueAssistente;
  titulo: string;
  pergunta: string;
}[] = [
  { visao: "abaixo_minimo", titulo: "Abaixo do mínimo", pergunta: "Quais produtos estão abaixo do mínimo?" },
  { visao: "saldo", titulo: "Estoque atual", pergunta: "Como está o estoque hoje?" },
  { visao: "movimentos", titulo: "Movimentações do mês", pergunta: "O que entrou e saiu do estoque neste mês?" },
];
type ConsultaRapida = { chave: string; titulo: string; pergunta: string; entrada: EntradaAssistente };
/** Consultas rápidas liberadas para o perfil: as do Financeiro e, no app, as do Estoque. */
function consultasRapidas(config: ConfiguracaoAssistente): ConsultaRapida[] {
  return [
    ...CONSULTAS.filter((c) => config.consultas.includes(c.visao)).map((c) => ({
      chave: c.visao, titulo: c.titulo, pergunta: c.pergunta,
      entrada: { consulta: { visao: c.visao, inicio: null, fim: null } },
    })),
    ...CONSULTAS_ESTOQUE.filter((c) => config.consultasEstoque?.includes(c.visao)).map((c) => ({
      chave: `estoque-${c.visao}`, titulo: c.titulo, pergunta: c.pergunta,
      entrada: { consultaEstoque: { visao: c.visao, produto: null, inicio: null, fim: null } },
    })),
  ];
}
/** No app, só as quatro perguntas mais comuns, na ordem em que aparecem. */
/** App: altura máxima do campo de pergunta (cerca de 5 linhas). */
const ALTURA_MAX_CAMPO_APP = 140;
const CHAVE_CONVERSA_APP = "terrano:assistente-app:conversa";
function lembrarConversaApp(id: string, sitio: number | null) {
  try { sessionStorage.setItem(CHAVE_CONVERSA_APP, JSON.stringify({ id, sitio })); } catch { /* armazenamento indisponível */ }
}
function esquecerConversaApp() {
  try { sessionStorage.removeItem(CHAVE_CONVERSA_APP); } catch { /* armazenamento indisponível */ }
}
function conversaAppSalva(): { id: string; sitio: number | null } | null {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(CHAVE_CONVERSA_APP) ?? "null");
    return salvo && typeof salvo.id === "string" ? { id: salvo.id, sitio: typeof salvo.sitio === "number" ? salvo.sitio : null } : null;
  } catch {
    return null;
  }
}
const SUGESTOES_APP = ["saldo", "pagar", "estoque-saldo", "estoque-abaixo_minimo"];
function sugestoesIniciais(config: ConfiguracaoAssistente, app: boolean) {
  const todas = consultasRapidas(config);
  if (!app) return todas;
  return SUGESTOES_APP.map((chave) => todas.find((c) => c.chave === chave)).filter((c): c is ConsultaRapida => !!c);
}
/** Compara perguntas sem acento, caixa, espaços extras nem pontuação final. */
const comparavel = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[?!.\s]+$/, "").replace(/\s+/g, " ").trim();
/** No app, a pergunta igual a uma consulta pronta é respondida pela consulta, sem chamar a IA. */
function consultaProntaPara(config: ConfiguracaoAssistente, pergunta: string) {
  const alvo = comparavel(pergunta);
  return consultasRapidas(config).find((c) => comparavel(c.pergunta) === alvo);
}
/** Dois atalhos depois da primeira resposta; no app, um do Financeiro e um do Estoque. */
function atalhosRapidos(config: ConfiguracaoAssistente, app: boolean, ultima?: EntradaAssistente) {
  if (!app) return consultasRapidas(config).slice(0, 2);
  // Não oferece de novo a consulta que acabou de ser respondida.
  const anterior = ultima ? JSON.stringify(ultima) : null;
  const todas = consultasRapidas(config).filter((c) => JSON.stringify(c.entrada) !== anterior);
  return [todas.find((c) => !c.chave.startsWith("estoque-")), todas.find((c) => c.chave.startsWith("estoque-"))].filter((c): c is ConsultaRapida => !!c);
}
const acessoRevogado = (e: unknown) =>
  e instanceof Error && "status" in e && [401, 403].includes(Number(e.status));
export function AssistenteConsulta({
  onAbrirFonte, pagina = false, perguntaInicial, novaConversaVersao = 0, abrirHistoricoVersao = 0, ativo = true, app = false,
}: {
  onAbrirFonte?: (url: string, sitio: number | null) => void; pagina?: boolean; perguntaInicial?: string; novaConversaVersao?: number; abrirHistoricoVersao?: number; ativo?: boolean;
  /** App do celular: conversa aberta com os dados da fazenda, sem modo editar e sem anexos. */
  app?: boolean;
} = {}) {
  const [aberto, setAberto] = useState(pagina);
  const [modoVoz, setModoVoz] = useState(false);
  const [modo, setModo] = useState<"consultar" | "editar">("consultar");
  const [sitio, setSitio] = useState<number | null>(getPropriedadeAtiva);
  const [sitios, setSitios] = useState<PropriedadeDTO[]>([]);
  const [config, setConfig] = useState<ConfiguracaoAssistente | null>(null);
  const [carregandoConfig, setCarregandoConfig] = useState(true);
  const [erroConfig, setErroConfig] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [input, setInput] = useState("");
  const [anexo, setAnexo] = useState<Anexo | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [historico, setHistorico] = useState<Array<{
    id: string;
    titulo: string;
    atualizadoEm: string;
  }> | null>(null);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroHistorico, setErroHistorico] = useState<string | null>(null);
  const [copiada, setCopiada] = useState<number | null>(null);
  /** App: resposta antiga aberta no diálogo de detalhe. */
  const [detalhe, setDetalhe] = useState<number | null>(null);
  const conversaId = useRef<string>(crypto.randomUUID());
  /** App: a conversa aberta sobrevive à troca de aba (a tela é desmontada). */
  const restaurou = useRef(!app);
  function novoConversaId() {
    conversaId.current = crypto.randomUUID();
    if (app) esquecerConversaApp();
  }
  const emCurso = useRef<AbortController | null>(null);
  const versao = useRef(0);
  const trava = useRef(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galeriaRef = useRef<HTMLInputElement>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const [ouvindo, setOuvindo] = useState<number | null>(null);
  const configAnterior = useRef<string | null>(null);
  const snapshotsSalvos = useRef(new Map<string, string>());
  const revisoes = useRef(new Map<string, number>());
  const filaSalvar = useRef<Promise<void>>(Promise.resolve());
  const historicoRequest = useRef<AbortController | null>(null);
  // Os contadores só valem para cliques depois da montagem: a página remonta a
  // conversa ao trocar de sítio e não deve reabrir o histórico nem limpar de novo.
  const solicitacaoHistorico = useRef(abrirHistoricoVersao);
  const novaConversaPedida = useRef(novaConversaVersao);
  const validacaoEmCurso = useRef<Promise<void> | null>(null);
  const retomarDepoisDaValidacao = useRef<(() => void) | null>(null);
  const audio = useAudioAssistente(
    aberto && ativo && !!config?.conversaDisponivel,
    (texto) => {
      const pergunta = [input.trim(), texto].filter(Boolean).join("\n");
      if (pergunta.length > 2000) {
        setErro(
          "O texto com a transcrição ultrapassa 2.000 caracteres. Reduza a pergunta antes de transcrever novamente.",
        );
        return;
      }
      setInput(pergunta);
      inputRef.current?.focus();
    },
    setErro,
    sitio,
  );
  const voz = useConversaVoz(
    aberto && ativo && modoVoz && !!config?.conversaDisponivel,
    async (texto, signal) => {
      await validacaoEmCurso.current;
      signal.throwIfAborted();
      if (mensagens.length >= 100) throw new Error("Esta conversa atingiu 100 mensagens. Inicie uma nova; o histórico foi preservado.");
      setMensagens((m) => [
        ...m.map((item) => ({ ...item, cancelada: true })),
        { pergunta: texto },
      ]);
      try {
        const resposta = await consultarAssistenteComVoz(
          {
            pergunta: texto,
            historico: mensagens
              .filter((m) => m.resposta)
              .map((m) => m.pergunta)
              .slice(-6),
            ...(app ? respostaAnteriorDe(mensagens) : {}),
            pagina: window.location.pathname,
            modo,
          },
          signal,
          sitio,
        );
        await validacaoEmCurso.current;
        if (!signal.aborted) {
          if (resposta.modo === "acesso_negado") novoConversaId();
          setMensagens((m) =>
            resposta.modo === "acesso_negado"
              ? []
              : m.map((item, i) =>
                  i === m.length - 1 ? { ...item, resposta } : item,
                ),
          );
        }
        return resposta;
      } catch (e) {
        if (!signal.aborted) {
          if (acessoRevogado(e)) {
            novoConversaId();
            setMensagens([]);
          }
          else
            setMensagens((ms) =>
              ms.map((item, i) =>
                i === ms.length - 1
                  ? {
                      ...item,
                      erro:
                        e instanceof Error
                          ? e.message
                          : "Não foi possível concluir.",
                    }
                  : item,
              ),
            );
          throw e;
        }
        throw e;
      }
    },
    setErro,
    sitio,
  );
  const bloqueado =
    ocupado || preparando || audio.ocupado || voz.ativa || ouvindo !== null;
  function cancelarPendentes() {
    retomarDepoisDaValidacao.current = null;
    player.current?.pause();
    player.current = null;
    setOuvindo(null);
    setMensagens((ms) =>
      ms.map((item) =>
        !item.resposta && !item.erro
          ? {
              ...item,
              erro: "Solicitação interrompida. Envie novamente para continuar.",
            }
          : item,
      ),
    );
    versao.current++;
    emCurso.current?.abort();
    historicoRequest.current?.abort();
    setCarregandoHistorico(false);
    voz.encerrar();
    audio.cancelar();
    trava.current = false;
    setOcupado(false);
    setPreparando(false);
    setArrastando(false);
  }
  function mudarModo(valor: "consultar" | "editar") {
    cancelarPendentes();
    setModo(valor);
    setMensagens((m) => m.map((item) => ({ ...item, cancelada: true })));
    setErro(null);
  }
  function trocarSitio(id: number | null) {
    cancelarPendentes();
    setCarregandoConfig(true);
    setSitio(id);
    setErroHistorico(null);
    setConfig(null);
    setModo("consultar");
    setMensagens([]);
    setInput("");
    setAnexo(null);
    setHistorico(null);
    setModoVoz(false);
    setErro(null);
    novoConversaId();
  }
  function novaConversa() {
    cancelarPendentes();
    novoConversaId();
    setModoVoz(false);
    setMensagens([]);
    setInput("");
    setAnexo(null);
    setErro(null);
    setHistorico(null);
    setErroHistorico(null);
    inputRef.current?.focus();
  }
  useEffect(
    () => () => {
      versao.current++;
      emCurso.current?.abort();
      historicoRequest.current?.abort();
      player.current?.pause();
    },
    [],
  );
  useLayoutEffect(() => {
    if (!aberto || !ativo) return;
    const controller = new AbortController();
    setCarregandoConfig(true);
    setErroConfig(null);
    const verificacao = obterConfiguracaoAssistente(controller.signal, sitio)
      .then((c) => {
        if (!controller.signal.aborted) {
          const assinatura = JSON.stringify(c);
          if (configAnterior.current && configAnterior.current !== assinatura) {
            cancelarPendentes();
            snapshotsSalvos.current.clear();
            novoConversaId();
            setMensagens([]);
            setHistorico(null);
            setErroHistorico(null);
            setAnexo(null);
            setInput("");
          }
          configAnterior.current = assinatura;
          setConfig(c);
          if (!c.podeEditar) setModo("consultar");
          retomarDepoisDaValidacao.current?.();
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          cancelarPendentes();
          snapshotsSalvos.current.clear();
          configAnterior.current = null;
          novoConversaId();
          setConfig(null);
          setMensagens([]);
          setHistorico(null);
          setAnexo(null);
          setInput("");
          setErroConfig(
            e instanceof Error
              ? e.message
              : "Não foi possível abrir o assistente.",
          );
        }
      })
      .finally(() => {
        if (validacaoEmCurso.current === verificacao) validacaoEmCurso.current = null;
        if (!controller.signal.aborted) {
          retomarDepoisDaValidacao.current = null;
          setCarregandoConfig(false);
        }
      });
    validacaoEmCurso.current = verificacao;
    listarPropriedades()
      .then((lista) => {
        if (!controller.signal.aborted) setSitios(lista.filter((s) => s.ativo));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setErro(
            "Não foi possível carregar as fazendas. Reabra o assistente para tentar novamente.",
          );
      });
    return () => controller.abort();
  }, [aberto, ativo, sitio, revisao]);
  useEffect(() => {
    if (!aberto || !ativo) return;
    const revalidar = () => {
      cancelarPendentes();
      setCarregandoConfig(true);
      setModoVoz(false);
      setRevisao(atual => atual + 1);
    };
    const revalidarNoFoco = () => {
      if (validacaoEmCurso.current) return;
      const som = player.current;
      const reproduzia = som && !som.paused;
      if (reproduzia) pausarLocucaoTemporariamente(som);
      const retomarVoz = voz.pausarLocucao();
      retomarDepoisDaValidacao.current = () => {
        if (reproduzia && player.current === som) void tocarLocucao(som).catch(() => {
          if (player.current === som) {
            player.current = null;
            setOuvindo(null);
            setErro("Não foi possível retomar a resposta.");
          }
        });
        retomarVoz?.();
      };
      setCarregandoConfig(true);
      setRevisao(atual => atual + 1);
    };
    const revalidarDeOutraAba = (evento: StorageEvent) => {
      if (evento.key === EVENTO_CONFIGURACAO_GASTOS) revalidar();
    };
    window.addEventListener(EVENTO_CONFIGURACAO_GASTOS, revalidar);
    window.addEventListener("storage", revalidarDeOutraAba);
    window.addEventListener("focus", revalidarNoFoco);
    return () => {
      window.removeEventListener(EVENTO_CONFIGURACAO_GASTOS, revalidar);
      window.removeEventListener("storage", revalidarDeOutraAba);
      window.removeEventListener("focus", revalidarNoFoco);
    };
  }, [aberto, ativo, cancelarPendentes]);
  useEffect(() => {
    if (aberto) fimRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [aberto, mensagens, ocupado]);
  useEffect(() => {
    if (
      !config || carregandoConfig ||
      ocupado ||
      !mensagens.length ||
      mensagens.some((m) => !m.resposta && !m.erro)
    )
      return;
    const controller = new AbortController();
    const id = conversaId.current;
    const identidade = getToken();
    const contexto = config.contextoHistorico;
    const assinaturaConfig = JSON.stringify(config);
    const snapshot = mensagensPersistiveis(mensagens);
    const serializado = JSON.stringify(snapshot);
    if (snapshotsSalvos.current.get(id) === serializado) return;
    filaSalvar.current = filaSalvar.current
      .then(async () => {
        if (getToken() !== identidade) return;
        const r = await salvarConversaAssistente(
          id,
          snapshot,
          controller.signal,
          sitio,
          {
            versaoBase: revisoes.current.get(id) ?? 0,
            contextoHistorico: contexto,
          },
        );
        revisoes.current.set(id, r.revisao);
        if (configAnterior.current === assinaturaConfig)
          snapshotsSalvos.current.set(id, serializado);
        if (conversaId.current === id) {
          setErroHistorico(null);
          if (app) lembrarConversaApp(id, sitio);
        }
      })
      .catch((e) => {
        if (conversaId.current === id)
          setErroHistorico(
            e instanceof Error
              ? `Não foi possível salvar: ${e.message}`
              : "Não foi possível salvar esta conversa. Suas mensagens continuam abertas.",
          );
      });
    // A fila conserva snapshots concluídos mesmo ao fechar, trocar sítio ou iniciar outra conversa.
  }, [config, carregandoConfig, mensagens, ocupado, sitio]);
  async function enviar(entrada: EntradaAssistente, pergunta: string) {
    if (mensagens.length >= 100) { setErro("Esta conversa atingiu 100 mensagens. Inicie uma nova; o histórico foi preservado."); return; }
    if (trava.current || bloqueado || !config || carregandoConfig) return;
    trava.current = true;
    setOcupado(true);
    setInput("");
    setAnexo(null);
    setErro(null);
    setHistorico(null);
    const controller = new AbortController();
    emCurso.current = controller;
    setMensagens((m) => [
      ...m.map((item) => ({ ...item, cancelada: true })),
      { pergunta, entrada, ...(anexo ? { anexo } : {}) },
    ]);
    try {
      const resposta = await consultarAssistente(
        entrada,
        controller.signal,
        sitio,
      );
      if (!controller.signal.aborted) {
        if (resposta.modo === "acesso_negado") novoConversaId();
        setMensagens((m) =>
          resposta.modo === "acesso_negado"
            ? [{ pergunta, resposta }]
            : m.map((item, i) =>
                i === m.length - 1 ? { ...item, resposta } : item,
              ),
        );
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        if (acessoRevogado(e)) {
          novoConversaId();
          setMensagens([]);
          setErro(e instanceof Error ? e.message : "Acesso revogado.");
        } else
          setMensagens((m) =>
            m.map((item, i) =>
              i === m.length - 1
                ? {
                    ...item,
                    erro:
                      e instanceof Error
                        ? e.message
                        : "Não foi possível concluir.",
                  }
                : item,
            ),
          );
      }
    } finally {
      if (!controller.signal.aborted) {
        trava.current = false;
        setOcupado(false);
      }
    }
  }
  function enviarPergunta() {
    const pergunta =
      input.trim() ||
      (anexo ? (app ? "O que você vê nesta foto?" : "Explique este documento ou tela no contexto do Terrano.") : "");
    const pronta = app && !anexo && modo === "consultar" && config ? consultaProntaPara(config, pergunta) : undefined;
    if (pronta) {
      void enviar(pronta.entrada, pronta.pergunta);
      return;
    }
    if (!pergunta || !config?.conversaDisponivel) return;
    void enviar(
      {
        pergunta,
        historico: mensagens
          .filter((m) => m.resposta)
          .map((m) => m.pergunta)
          .slice(-6),
        ...(app ? respostaAnteriorDe(mensagens) : {}),
        pagina: window.location.pathname,
        modo,
        ...(anexo?.tipo === "imagem" ? { imagem: anexo.dataUrl } : {}),
        ...(anexo?.tipo === "pdf"
          ? { documento: { nome: anexo.nome, dataUrl: anexo.dataUrl } }
          : {}),
      },
      pergunta,
    );
  }
  async function anexar(arquivo: File) {
    // No app só entram fotos (câmera, galeria ou colar); PDF e áudio ficam no computador.
    if (app && !arquivo.type.startsWith("image/") && !/\.(heic|heif)$/i.test(arquivo.name)) {
      setErro("No app, mande uma foto (tirada na hora ou da galeria).");
      return;
    }
    if (bloqueado || !config?.conversaDisponivel || carregandoConfig) return;
    if (
      arquivo.type.startsWith("audio/") ||
      /\.(m4a|mp3|wav|webm)$/i.test(arquivo.name)
    ) {
      void audio.enviarArquivo(arquivo);
      return;
    }
    const token = ++versao.current;
    setPreparando(true);
    setErro(null);
    try {
      let dataUrl: string;
      let tipo: Anexo["tipo"] = "imagem";
      if (arquivo.type === "application/pdf" || /\.pdf$/i.test(arquivo.name)) {
        if (arquivo.size > 2 * 1024 * 1024)
          throw new Error("Envie um PDF de até 2 MiB.");
        if (
          !new TextDecoder()
            .decode(await arquivo.slice(0, 5).arrayBuffer())
            .startsWith("%PDF-")
        )
          throw new Error("O arquivo não é um PDF válido.");
        tipo = "pdf";
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(
              String(reader.result).replace(
                /^data:[^;]+;/,
                "data:application/pdf;",
              ),
            );
          reader.onerror = () =>
            reject(new Error("Não foi possível ler o PDF."));
          reader.readAsDataURL(arquivo);
        });
      } else {
        if (!/^image\/(png|jpeg|webp|heic|heif)$/.test(arquivo.type) && !/\.(heic|heif)$/i.test(arquivo.name))
          throw new Error(
            app ? "Use uma foto (JPG, PNG, WebP ou do iPhone)." : "Use PDF, imagem PNG/JPEG/WebP ou áudio. Outros documentos ainda não são aceitos.",
          );
        dataUrl = await prepararPrint(arquivo);
      }
      if (token === versao.current)
        setAnexo({ nome: arquivo.name.slice(0, 120), tipo, dataUrl });
    } catch (e) {
      if (token === versao.current)
        setErro(e instanceof Error ? e.message : "Não foi possível anexar.");
    } finally {
      if (token === versao.current) setPreparando(false);
    }
  }
  /** O botão do histórico abre e, tocado de novo, fecha a lista. */
  function alternarHistorico() {
    if (historico || carregandoHistorico) {
      historicoRequest.current?.abort();
      setCarregandoHistorico(false);
      setErroHistorico(null);
      setHistorico(null);
      return;
    }
    void abrirHistorico();
  }
  async function abrirHistorico() {
    if (!config || carregandoConfig) return;
    historicoRequest.current?.abort();
    const controller = new AbortController();
    historicoRequest.current = controller;
    setCarregandoHistorico(true);
    setErroHistorico(null);
    try {
      await filaSalvar.current;
      if (controller.signal.aborted) return;
      const lista = await listarConversasAssistente(controller.signal, sitio);
      if (!controller.signal.aborted) setHistorico(lista);
    } catch {
      if (!controller.signal.aborted)
        setErroHistorico(
          "Não foi possível carregar o histórico. Tente novamente.",
        );
    } finally {
      if (!controller.signal.aborted) setCarregandoHistorico(false);
    }
  }
  // App: ao voltar para a aba, reabre a conversa que estava aberta neste sítio.
  useEffect(() => {
    if (restaurou.current || !config || carregandoConfig) return;
    restaurou.current = true;
    const salva = conversaAppSalva();
    if (!salva || salva.sitio !== sitio || mensagens.length) return;
    const controller = new AbortController();
    obterConversaAssistente(salva.id, controller.signal, sitio)
      .then((r) => {
        if (controller.signal.aborted || conversaId.current === salva.id) return;
        conversaId.current = salva.id;
        revisoes.current.set(salva.id, r.revisao);
        snapshotsSalvos.current.set(salva.id, JSON.stringify(mensagensPersistiveis(r.mensagens)));
        setMensagens((atuais) => (atuais.length ? atuais : r.mensagens.map((m) => ({ ...m, cancelada: true }))));
      })
      // Conversa apagada ou sem acesso: começa vazia, sem aviso.
      .catch(() => { if (!controller.signal.aborted) esquecerConversaApp(); });
    return () => controller.abort();
  }, [config, carregandoConfig, sitio, mensagens.length]);
  // App: o campo cresce com o texto até ~5 linhas; depois rola.
  useLayoutEffect(() => {
    const campo = inputRef.current;
    if (!app || !campo) return;
    campo.style.height = "auto";
    campo.style.height = `${Math.min(campo.scrollHeight, ALTURA_MAX_CAMPO_APP)}px`;
    campo.style.overflowY = campo.scrollHeight > ALTURA_MAX_CAMPO_APP ? "auto" : "hidden";
  }, [app, input, audio.gravando, audio.preparando]);
  async function carregarConversa(id: string) {
    if (!config || carregandoConfig) return;
    historicoRequest.current?.abort();
    const controller = new AbortController();
    historicoRequest.current = controller;
    setCarregandoHistorico(true);
    try {
      await filaSalvar.current;
      if (controller.signal.aborted) return;
      const r = await obterConversaAssistente(id, controller.signal, sitio);
      if (!controller.signal.aborted) {
        conversaId.current = id;
        if (app) lembrarConversaApp(id, sitio);
        revisoes.current.set(id, r.revisao);
        snapshotsSalvos.current.set(
          id,
          JSON.stringify(mensagensPersistiveis(r.mensagens)),
        );
        setMensagens(r.mensagens.map((m) => ({ ...m, cancelada: true })));
        setHistorico(null);
        setAnexo(null);
        setInput("");
      }
    } catch {
      if (!controller.signal.aborted)
        setErroHistorico(
          "Esta conversa não está disponível para o seu acesso atual.",
        );
    } finally {
      if (!controller.signal.aborted) setCarregandoHistorico(false);
    }
  }
  async function ouvir(indice: number, token: string) {
    if (bloqueado) return;
    const controller = new AbortController();
    emCurso.current = controller;
    setOuvindo(indice);
    try {
      const r = await ouvirRespostaAssistente(token, controller.signal, sitio);
      await validacaoEmCurso.current;
      if (controller.signal.aborted) return;
      const som = new Audio(r.audio);
      player.current = som;
      som.onended = () => {
        player.current = null;
        setOuvindo(null);
      };
      som.onerror = () => {
        player.current = null;
        setOuvindo(null);
        setErro("Não foi possível reproduzir a resposta.");
      };
      await tocarLocucao(som);
    } catch (e) {
      if (!controller.signal.aborted) {
        setOuvindo(null);
        setErro(
          e instanceof Error ? e.message : "Não foi possível ouvir a resposta.",
        );
      }
    }
  }
  async function confirmar(indice: number, token: string) {
    if (modo !== "editar" || bloqueado || trava.current) return;
    trava.current = true;
    setOcupado(true);
    const controller = new AbortController();
    emCurso.current = controller;
    try {
      const resposta = await confirmarPesagemAssistente(
        token,
        controller.signal,
        sitio,
      );
      if (!controller.signal.aborted)
        setMensagens((m) =>
          m.map((item, i) =>
            i === indice
              ? { ...item, resposta, cancelada: true, erro: undefined }
              : item,
          ),
        );
    } catch (e) {
      if (!controller.signal.aborted) {
        if (acessoRevogado(e)) setMensagens([]);
        setErro(
          e instanceof Error
            ? e.message
            : "Não foi possível registrar. Tente confirmar novamente.",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        trava.current = false;
        setOcupado(false);
      }
    }
  }
  useEffect(() => { if (perguntaInicial) { setInput(perguntaInicial); inputRef.current?.focus(); } }, [perguntaInicial]);
  useEffect(() => {
    if (novaConversaVersao <= novaConversaPedida.current) return;
    novaConversaPedida.current = novaConversaVersao;
    novaConversa();
  }, [novaConversaVersao]);

  // A saída com mensagem não enviada pergunta pelo diálogo do sistema, como nas demais telas.
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const resolverSaida = useRef<((sair: boolean) => void) | null>(null);
  useEffect(() => () => { resolverSaida.current?.(false); }, []);
  useEffect(() => {
    if (!pagina || !ativo || (!input.trim() && !anexo && !ocupado && !audio.ocupado)) return;
    return registrarGuardaNavegacao(async () => {
      if (ocupado || audio.ocupado) return false;
      setConfirmarSaida(true);
      return new Promise<boolean>(resolve => { resolverSaida.current = resolve; });
    });
  }, [pagina, ativo, input, anexo, ocupado, audio.ocupado]);
  const responderSaida = (sair: boolean) => { setConfirmarSaida(false); resolverSaida.current?.(sair); resolverSaida.current = null; };
  // Sair da Conversa (para o Radar, por exemplo) para só a voz e o áudio: a
  // pergunta de texto em curso continua e a resposta espera na aba.
  useEffect(() => {
    if (ativo) return;
    retomarDepoisDaValidacao.current = null;
    player.current?.pause();
    player.current = null;
    setOuvindo(null);
    voz.encerrar();
    audio.cancelar();
    setModoVoz(false);
  }, [ativo]);
  useEffect(() => {
    if (!ativo || !config || carregandoConfig || abrirHistoricoVersao <= solicitacaoHistorico.current) return;
    solicitacaoHistorico.current = abrirHistoricoVersao;
    voz.encerrar();
    setModoVoz(false);
    alternarHistorico();
  }, [abrirHistoricoVersao, ativo, config, carregandoConfig]);

  const seletorModo = (
    <div
      className="assistente-toggle"
      role="group"
      aria-label="Modo do assistente"
    >
      {(["consultar", "editar"] as const).map((valor) => (
        <button
          type="button"
          key={valor}
          aria-pressed={modo === valor}
          disabled={
            carregandoConfig ||
            (valor === "editar" && !config?.podeEditar)
          }
          onClick={() => mudarModo(valor)}
        >
          {valor === "consultar" ? "Consultar" : "Editar"}
        </button>
      ))}
    </div>
  );
  function abrirFonte(url: string, propriedadeId: number | null) {
    cancelarPendentes();
    setAberto(false);
    setDetalhe(null);
    if (onAbrirFonte) onAbrirFonte(url, propriedadeId);
    else navegarPara(url);
  }
  /** App: a resposta num cartão só, com o atalho para a tela de origem no rodapé. */
  function respostaApp(resposta: RespostaAssistente) {
    const rodape = resposta.fontes.length > 0 && (
      <div className="resposta-fontes">
        {resposta.fontes.map((f) => /^https:\/\//.test(f.url) ? (
          // Página da internet citada pela IA: abre fora do app, sem levar a sessão.
          <a key={f.url} className="resposta-fonte" href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Fonte na internet: ${f.titulo} (abre fora do app)`}>
            <span className="resposta-fonte-web">Fonte: {dominio(f.url)}</span>
            <ExternalLink size={16} aria-hidden />
          </a>
        ) : (
          <button
            type="button"
            key={f.url}
            className="resposta-fonte"
            aria-label={`Abrir ${f.titulo}`}
            onClick={() => abrirFonte(f.url, resposta.escopo.propriedadeId)}
          >
            Abrir {f.titulo.split(" · ")[0]}
            <ChevronRight size={16} aria-hidden />
          </button>
        ))}
      </div>
    );
    return resposta.dados ? (
      <RespostaDados dados={resposta.dados} compacto rodape={rodape} />
    ) : (
      <article className="resposta-dados resposta-texto" data-compacto>
        <TextoResposta texto={resposta.resposta} />
        {rodape}
      </article>
    );
  }
  const ultimaResposta = mensagens.reduce((ultima, m, i) => (m.resposta ? i : ultima), -1);
  const mensagemDetalhe = detalhe !== null ? mensagens[detalhe] : undefined;
  return (
    <>
    <Dialog
      open={aberto}
      onOpenChange={(valor) => {
        if (!valor) cancelarPendentes();
        setAberto(valor);
      }}
    >
      {!pagina && <DialogTrigger asChild>
        <Button
          className="fixed bottom-5 right-3 z-40 size-11 rounded-lg p-0 shadow-lg max-[901px]:bottom-auto max-[901px]:top-3"
          aria-label="Abrir assistente do Terrano"
        >
          <MessageCircle size={18} aria-hidden />
        </Button>
      </DialogTrigger>}
      <SuperficieChat pagina={pagina}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          tituloRef.current?.focus();
        }}
        className={`financeiro-colorido assistente-consulta${pagina ? " assistente-pagina" : ""}`}
        onDragOver={(e) => {
          if (!app && e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            if (!bloqueado && !modoVoz) setArrastando(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setArrastando(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setArrastando(false);
          if (bloqueado || modoVoz) return;
          if (e.dataTransfer.files.length !== 1) {
            setErro("Solte um arquivo por vez.");
            return;
          }
          void anexar(e.dataTransfer.files[0]);
        }}
      >
        <DialogHeader className="assistente-cabecalho">
          <div className={`assistente-titulo${pagina ? " assistente-titulo-pagina" : ""}`}>
            <DialogTitle ref={tituloRef} tabIndex={-1}>
              <MessageCircle size={24} aria-hidden />
              Assistente Terrano
            </DialogTitle>
            <div className="assistente-acoes">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Histórico de conversas"
                aria-expanded={!!historico}
                disabled={bloqueado || carregandoConfig}
                onClick={alternarHistorico}
              >
                <History size={18} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Nova conversa"
                disabled={bloqueado}
                onClick={novaConversa}
              >
                <Plus size={20} />
              </Button>
            </div>
          </div>
          
          <div className="assistente-contexto">
            {!pagina && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={ocupado || preparando}
                  aria-label="Mudar fazenda"
                >
                  <MapPin size={15} />
                  {config?.escopo.nome ?? "Selecionar fazenda"}
                  <ChevronDown size={14} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {sitios.map((s) => (
                  <DropdownMenuItem
                    key={s.id}
                    onSelect={() => trocarSitio(s.id)}
                  >
                    {s.nome}
                    {s.id === sitio && <Check size={14} />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>}
            {!pagina && !app && seletorModo}
          </div>
        </DialogHeader>
        <div className="assistente-corpo">
          {carregandoConfig && (
            <p role="status">
              <Loader2 className="animate-spin" size={16} />
              Abrindo assistente…
            </p>
          )}
          {erroConfig && (
            <div role="alert">
              <p>{erroConfig}</p>
              <Button
                variant="outline"
                onClick={() => setRevisao((r) => r + 1)}
              >
                Tentar novamente
              </Button>
            </div>
          )}
          {carregandoHistorico && <p role="status">Carregando conversas…</p>}
          {erroHistorico && (
            <p role="alert" className="assistente-aviso">
              {erroHistorico}
            </p>
          )}
          {!carregandoConfig && historico && (
            <section className="assistente-historico">
              <div>
                <h3>Conversas anteriores</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setHistorico(null)}
                >
                  Voltar à conversa
                </Button>
              </div>
              {historico.length ? (
                historico.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => void carregarConversa(c.id)}
                    disabled={carregandoHistorico}
                  >
                    <MessageCircle size={16} />
                    <span>{c.titulo}</span>
                    <span>
                      {new Date(c.atualizadoEm).toLocaleDateString("pt-BR")}
                    </span>
                  </button>
                ))
              ) : (
                <p>Nenhuma conversa salva nesta fazenda.</p>
              )}
            </section>
          )}
          {!carregandoConfig && !historico && (
            <>
              {modoVoz && (
                <section className="assistente-voz">
                  <Button
                    variant="ghost"
                    aria-label="Conversa por texto"
                    onClick={() => {
                      voz.encerrar();
                      setModoVoz(false);
                    }}
                  >
                    Voltar ao texto
                  </Button>
                  <div
                    className="assistente-onda"
                    data-estado={voz.estado}
                    aria-hidden
                  >
                    {[20, 38, 65, 46, 76, 42, 28].map((altura, i) => (
                      <span key={i} style={{ height: altura }} />
                    ))}
                  </div>
                  <h3 role="status">
                    {voz.estado === "conectando"
                      ? "Aguardando microfone…"
                      : voz.estado === "processando"
                        ? "Consultando…"
                        : voz.estado === "falando"
                          ? "Terrano está falando"
                          : voz.ativa
                            ? voz.silenciado
                              ? "Microfone silenciado"
                              : "Pode falar"
                            : "Vamos conversar?"}
                  </h3>
                  <div className="assistente-voz-controles">
                    {!voz.ativa ? (
                      <Button
                        disabled={!voz.suportado || carregandoConfig}
                        onClick={() => void voz.iniciar()}
                      >
                        <Mic size={16} />
                        Iniciar conversa
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="outline"
                          onClick={voz.alternarMicrofone}
                        >
                          {voz.silenciado ? (
                            <MicOff size={16} />
                          ) : (
                            <Mic size={16} />
                          )}
                          {voz.silenciado
                            ? "Ativar microfone"
                            : "Silenciar microfone"}
                        </Button>
                        {voz.estado === "falando" && (
                          <Button variant="outline" onClick={voz.interromper}>
                            Interromper
                          </Button>
                        )}
                        <Button variant="outline" onClick={voz.encerrar}>
                          Encerrar
                        </Button>
                      </>
                    )}
                  </div>
                  <p>
                    Voz gerada por IA. Áudio e respostas faladas são processados
                    pela OpenAI.
                  </p>
                  {!voz.suportado && (
                    <p>
                      Este navegador não oferece gravação por voz. Use texto ou
                      envie um arquivo de áudio.
                    </p>
                  )}
                </section>
              )}
              {!mensagens.length && config && !modoVoz && (
                <section className="assistente-boas-vindas">
                  <h3>
                    {modo === "editar"
                      ? "O que você quer registrar?"
                      : "Como posso ajudar?"}
                  </h3>
                  {app && config.conversaDisponivel && <p>Pergunte do seu jeito sobre contas, estoque, leite ou rebanho. Toque no microfone para falar.</p>}
                  {!app && (
                    <p>
                      {modo === "editar"
                        ? "Informe o brinco, a data e o peso. Você confere a pesagem antes de confirmar."
                        : "Consulte os dados da fazenda, tire uma dúvida ou anexe um documento."}
                    </p>
                  )}
                  {modo === "consultar" && (
                    <>
                      {/* No app a conversa é livre: as perguntas prontas só aparecem sem a IA. */}
                      {(!app || !config.conversaDisponivel) && <div className="assistente-sugestoes">
                        {sugestoesIniciais(config, app).map((c) => (
                          <Button
                            key={c.chave}
                            variant="outline"
                            size="sm"
                            disabled={bloqueado}
                            onClick={() => void enviar(c.entrada, c.pergunta)}
                          >
                            {c.titulo}
                          </Button>
                        ))}
                      </div>}
                      {!app && <details className="assistente-guias">
                        <summary>
                          <BookOpen size={16} />
                          Guias de uso
                        </summary>
                        {config.artigos.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            disabled={bloqueado}
                            onClick={() =>
                              void enviar({ artigoId: a.id }, a.titulo)
                            }
                          >
                            {a.titulo}
                          </button>
                        ))}
                      </details>}
                    </>
                  )}
                </section>
              )}
              <div
                role="log"
                aria-label="Conversa com o assistente"
                aria-live="polite"
                className="assistente-mensagens"
              >
                {mensagens.map((m, i) => (
                  <div key={i}>
                    <p className="assistente-pergunta">{m.pergunta}</p>
                    {m.anexo && app && m.anexo.tipo === "imagem" ? (
                      <img className="assistente-foto-enviada" src={m.anexo.dataUrl} alt="Foto enviada" />
                    ) : m.anexo && (
                      <p className="assistente-anexo-enviado">
                        <Paperclip size={14} />
                        {m.anexo.nome}
                      </p>
                    )}
                    {m.resposta && app && (i === ultimaResposta ? (
                      <div className="assistente-resposta">{respostaApp(m.resposta)}</div>
                    ) : (
                      <ResumoResposta resposta={m.resposta} onAbrir={() => setDetalhe(i)} />
                    ))}
                    {m.resposta && !app && (
                      <div className="assistente-resposta">
                        <div className="assistente-autor">
                          <MessageCircle size={16} />
                          Terrano
                        </div>
                        {m.resposta.dados ? <RespostaDados dados={m.resposta.dados} /> : <TextoResposta texto={m.resposta.resposta} />}
                        {m.resposta.proposta &&
                          !m.cancelada &&
                          modo === "editar" && (
                            <ConferenciaPesagem
                              proposta={m.resposta.proposta}
                              escopo={m.resposta.escopo.nome}
                              bloqueado={bloqueado}
                              onGravar={() => void confirmar(i, m.resposta!.proposta!.token)}
                              onCorrigir={() => {
                                setMensagens((ms) => ms.map((item, j) => (j === i ? { ...item, cancelada: true } : item)));
                                setInput(m.pergunta);
                                inputRef.current?.focus();
                              }}
                            />
                          )}
                        {m.resposta.modo === "proposta" &&
                          (m.cancelada || !m.resposta.proposta) && (
                            <p className="assistente-aviso">
                              Pesagem não gravada. Ajuste a mensagem e envie de novo.
                            </p>
                          )}
                        {m.resposta.fontes.map((f) => (
                          <button
                            type="button"
                            key={f.url}
                            className="assistente-fonte"
                            onClick={() => {
                              cancelarPendentes();
                              setAberto(false);
                              if (onAbrirFonte)
                                onAbrirFonte(
                                  f.url,
                                  m.resposta!.escopo.propriedadeId,
                                );
                              else navegarPara(f.url);
                            }}
                          >
                            {f.titulo}
                            <ArrowUpRight size={15} />
                          </button>
                        ))}
                        <div className="assistente-metadados">
                          {m.resposta.locucao && (
                            <button
                              type="button"
                              disabled={bloqueado && ouvindo !== i}
                              onClick={() => {
                                if (ouvindo === i) {
                                  player.current?.pause();
                                  player.current = null;
                                  emCurso.current?.abort();
                                  setOuvindo(null);
                                } else void ouvir(i, m.resposta!.locucao!);
                              }}
                            >
                              <Volume2 size={13} />
                              {ouvindo === i ? "Parar áudio" : "Ouvir"}
                            </button>
                          )}
                          <span>
                            {m.resposta.escopo.nome} ·{" "}
                            {new Date(
                              m.resposta.consultadoEm,
                            ).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard
                                .writeText(m.resposta!.resposta)
                                .then(() => setCopiada(i))
                                .catch(() =>
                                  setErro(
                                    "Não foi possível copiar a resposta.",
                                  ),
                                );
                            }}
                          >
                            <Copy size={13} />
                            {copiada === i ? "Copiado" : "Copiar"}
                          </button>
                        </div>
                      </div>
                    )}
                    {m.erro && (
                      <div role="alert" className="assistente-aviso">
                        <p>{m.erro}</p>
                        {m.entrada && (
                          <Button
                            disabled={bloqueado}
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              void enviar(
                                "pergunta" in m.entrada!
                                  ? { ...m.entrada!, modo }
                                  : m.entrada!,
                                m.pergunta,
                              )
                            }
                          >
                            Tentar novamente
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {ocupado && (
                  <p role="status">
                    <Loader2 className="animate-spin" size={16} />
                    {modo === "editar" ? "Preparando…" : "Consultando…"}
                  </p>
                )}
                <div ref={fimRef} />
              </div>
            </>
          )}
        </div>
        {!modoVoz && (
          <form
            className="assistente-rodape"
            onSubmit={(e) => {
              e.preventDefault();
              enviarPergunta();
            }}
          >
            {config && !config.conversaDisponivel && (
              <p className="assistente-aviso">
                {app
                  ? "A conversa com IA ainda não está configurada. Use as perguntas prontas."
                  : "A conversa com IA ainda não está configurada. As consultas rápidas e os guias de uso já estão disponíveis."}
              </p>
            )}
            {anexo && (
              <div className="assistente-previa">
                {anexo.tipo === "imagem" ? (
                  <img src={anexo.dataUrl} alt={app ? "Prévia da foto" : "Prévia do print"} />
                ) : (
                  <FileText size={28} />
                )}
                <span>{anexo.nome}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remover anexo"
                  onClick={() => {
                    setAnexo(null);
                    versao.current++;
                  }}
                >
                  <X size={16} />
                </Button>
              </div>
            )}
            {erro && (
              <p role="alert" className="assistente-aviso">
                {erro}
              </p>
            )}
            {(audio.ocupado || preparando) && !(app && (audio.gravando || audio.preparando)) && (
              <div role="status" className="assistente-progresso">
                <span>
                  {audio.gravando
                    ? `Gravando · ${audio.segundos}s / 60s`
                    : audio.transcrevendo
                      ? "Transcrevendo áudio…"
                      : audio.preparando
                        ? "Aguardando microfone…"
                        : "Preparando anexo…"}
                </span>
                {audio.ocupado && (
                  <Button variant="ghost" size="sm" onClick={audio.cancelar}>
                    Descartar
                  </Button>
                )}
              </div>
            )}
            <div className="assistente-compositor">
              {app && (audio.gravando || audio.preparando) ? (
                <GravacaoVoz
                  analisador={audio.analisador}
                  segundos={audio.segundos}
                  preparando={audio.preparando}
                  onCancelar={audio.cancelar}
                  onParar={audio.parar}
                />
              ) : (<>
              {app && <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="assistente-foto"
                    aria-label="Mandar uma foto"
                    disabled={!config?.conversaDisponivel || bloqueado || carregandoConfig || preparando}
                  >
                    <Camera size={22} aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="top" className="assistente-foto-menu">
                  <DropdownMenuItem onSelect={() => cameraRef.current?.click()}>
                    <Camera size={18} aria-hidden />
                    Tirar foto
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => galeriaRef.current?.click()}>
                    <Images size={18} aria-hidden />
                    Escolher da galeria
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>}
              <label htmlFor="pergunta-assistente" className="sr-only">
                Sua pergunta sobre o Terrano
              </label>
              <Textarea
                id="pergunta-assistente"
                ref={inputRef}
                value={input}
                maxLength={2000}
                rows={app ? 1 : 2}
                disabled={
                  !config?.conversaDisponivel || bloqueado || carregandoConfig
                }
                placeholder={
                  modo === "editar"
                    ? "Ex.: registrar 450 kg para o brinco 1058 hoje…"
                    : app
                      ? "Pergunte o que quiser"
                      : "Pergunte sobre sua fazenda ou sobre o Terrano…"
                }
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    enviarPergunta();
                  }
                }}
                onPaste={(e) => {
                  const arquivo = [...e.clipboardData.items]
                    .find((item) => item.kind === "file")
                    ?.getAsFile();
                  if (arquivo) {
                    e.preventDefault();
                    void anexar(arquivo);
                  }
                }}
              />
              <div className="assistente-ferramentas">
                {pagina && !app && seletorModo}
                {!app && <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={bloqueado || !config?.conversaDisponivel}
                    >
                      <Paperclip size={16} />
                      Anexar
                      <ChevronDown size={14} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem
                      onSelect={() => arquivoRef.current?.click()}
                    >
                      <ImagePlus size={16} />
                      Imagem ou PDF
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => audioRef.current?.click()}
                    >
                      <AudioLines size={16} />
                      Arquivo de áudio
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>}
                {!app && <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={
                    !config?.conversaDisponivel ||
                    ocupado ||
                    preparando ||
                    audio.preparando ||
                    audio.transcrevendo ||
                    !audio.suportado
                  }
                  aria-label={
                    audio.gravando
                      ? "Parar e transcrever áudio"
                      : "Gravar áudio"
                  }
                  onClick={() => {
                    if (audio.gravando) audio.parar();
                    else void audio.iniciar();
                  }}
                >
                  {audio.gravando ? <Square size={16} /> : <Mic size={16} />}
                  {audio.gravando ? "Parar" : "Ditar"}
                </Button>}
                {app && !input.trim() && !anexo && audio.suportado ? <Button
                  type="button"
                  className="assistente-enviar assistente-microfone"
                  aria-label="Falar a pergunta"
                  disabled={!config?.conversaDisponivel || bloqueado || carregandoConfig || audio.transcrevendo}
                  onClick={() => void audio.iniciar()}
                >
                  <Mic size={20} aria-hidden />
                </Button> : <Button
                  type="submit"
                  className="assistente-enviar"
                  aria-label="Enviar pergunta"
                  disabled={
                    !config?.conversaDisponivel ||
                    bloqueado ||
                    carregandoConfig ||
                    (!input.trim() && !anexo)
                  }
                >
                  <Send size={17} />
                </Button>}
              </div>
              </>)}
            </div>
            {pagina && config && !carregandoConfig && !modoVoz && mensagens.length > 0 && (!app || !config.conversaDisponivel) && <div className="assistente-atalhos" aria-label="Mensagens sugeridas">
          {atalhosRapidos(config, app, mensagens.at(-1)?.entrada).map(c => <Button key={c.chave} variant="outline" size="sm" disabled={bloqueado} onClick={() => { setModo("consultar"); if (app) { void enviar(c.entrada, c.pergunta); return; } setInput(c.pergunta); inputRef.current?.focus(); }}>{c.titulo}</Button>)}
          {config.podeEditar && <Button variant="outline" size="sm" disabled={bloqueado} onClick={() => { mudarModo("editar"); setInput("Quero registrar uma pesagem de rotina."); inputRef.current?.focus(); }}>Registrar pesagem</Button>}
          {!app && <Button variant="outline" size="sm" disabled={bloqueado} onClick={() => { setInput("Como posso usar o Terrano?"); inputRef.current?.focus(); }}>Ajuda com o Terrano</Button>}
        </div>}
            <input
              type="file"
              ref={arquivoRef}
              accept="image/png,image/jpeg,image/webp,application/pdf"
              aria-label="Selecionar documento ou imagem"
              hidden
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                e.target.value = "";
                if (arquivo) void anexar(arquivo);
              }}
            />
            {app && <>
              {/* capture abre direto a câmera traseira; a galeria usa o seletor de fotos do aparelho. */}
              <input
                type="file"
                ref={cameraRef}
                accept="image/*"
                capture="environment"
                aria-label="Tirar foto"
                hidden
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = "";
                  if (arquivo) void anexar(arquivo);
                }}
              />
              <input
                type="file"
                ref={galeriaRef}
                accept="image/*"
                aria-label="Escolher foto da galeria"
                hidden
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = "";
                  if (arquivo) void anexar(arquivo);
                }}
              />
            </>}
            <input
              type="file"
              ref={audioRef}
              accept="audio/*,.m4a,.webm"
              aria-label="Selecionar arquivo de áudio"
              hidden
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                e.target.value = "";
                if (arquivo) void anexar(arquivo);
              }}
            />
            {!app && <div className="assistente-opcoes">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={bloqueado || !config?.conversaDisponivel}
                onClick={() => {
                  setErro(null);
                  setModoVoz(true);
                }}
              >
                <AudioLines size={17} />
                Conversar por voz
              </Button>
              <details>
                <summary>Áudio e privacidade</summary>
                <p>
                  Áudio, documentos e prints enviados são processados pela OpenAI. Voz gerada por IA. Revise o ditado antes de enviar.
                  Conversas são salvas na sua conta, por fazenda; anexos e áudio
                  não são guardados no histórico.
                </p>
              </details>
            </div>}
          </form>
        )}
        {modoVoz && erro && (
          <p role="alert" className="assistente-aviso">
            {erro}
          </p>
        )}
        {arrastando && (
          <div className="assistente-drop" role="status">
            <Paperclip size={32} />
            <strong>Solte o arquivo aqui</strong>
            <span>Imagem, PDF de até 2 MiB ou áudio</span>
          </div>
        )}
      </SuperficieChat>
    </Dialog>
    {app && (
      <Dialog open={!!mensagemDetalhe?.resposta} onOpenChange={(valor) => { if (!valor) setDetalhe(null); }}>
        <DialogContent className="assistente-detalhe-app z-[1100] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto p-4" overlayClassName="z-[1090]" aria-describedby={undefined}>
          <DialogHeader className="pr-10">
            <DialogTitle className="text-[17px]">{mensagemDetalhe?.pergunta}</DialogTitle>
          </DialogHeader>
          {mensagemDetalhe?.resposta && respostaApp(mensagemDetalhe.resposta)}
        </DialogContent>
      </Dialog>
    )}
    <ConfirmDialog open={confirmarSaida} title="Sair da conversa?" message="A mensagem ainda não enviada será descartada." confirmLabel="Sair e descartar" cancelLabel="Continuar na conversa" cancelTone="safe" tone="danger" onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)} />
    </>
  );
}

/** App: resposta anterior em uma linha (assunto e número principal); abre no diálogo. */
/** Endereço curto da página citada (sem "www."), para o rodapé da resposta. */
function dominio(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

function ResumoResposta({ resposta, onAbrir }: { resposta: RespostaAssistente; onAbrir: () => void }) {
  const titulo = resposta.dados?.titulo ?? textoSemMarcacao(resposta.resposta.split("\n").find((l) => l.trim()) ?? "");
  const numero = resposta.dados?.numeros.find((n) => n.destaque) ?? resposta.dados?.numeros[0];
  return (
    <button type="button" className="assistente-resumo" aria-label={`Ver resposta completa: ${titulo}`} onClick={onAbrir}>
      <span className="assistente-resumo-linha">
        <span className="assistente-resumo-titulo">{titulo}</span>
        {numero && <span className="assistente-resumo-valor">{numero.valor}</span>}
      </span>
      <span className="assistente-resumo-acao">Ver resposta completa</span>
    </button>
  );
}

function SuperficieChat({ pagina, onOpenAutoFocus, children, ...props }: React.ComponentProps<typeof DialogContent> & { pagina: boolean }) {
  if (pagina) return <div {...props} role="region" aria-label="Conversa com IA Terrano">{children}</div>;
  return <DialogContent aria-describedby={undefined} {...props} onOpenAutoFocus={onOpenAutoFocus}>{children}</DialogContent>;
}
