import { ModalTerrano } from "@/components/ModalTerrano";
import { UsuarioBuscaContexto } from "./UsuarioBuscaContexto";
import { BuscaAnimaisAvancada } from "./BuscaAnimaisAvancada";
import { FiltroRapido } from "./BuscaAnimaisFiltros";
import { PreferenciasBusca } from "./BuscaAnimaisPreferencias";
import { useContext, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bookmark, ChevronDown, ChevronRight, Columns3, SlidersHorizontal, Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Paginacao } from "@/financeiro/financeiro-ui";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { obterCatalogos } from "../api";
import { linkFichaAnimal } from "../lib/navegacao";
import type { AnimalResumo, Catalogos } from "../types";
import { CampoBuscaAnimais, DialogoBuscaAnimais } from "./DialogoBuscaAnimais";
import { ResumoAnimalBusca } from "./ResumoAnimalBusca";
import {
  basicos,
  campos,
  buscarAnimais,
  type FiltrosBusca,
  type FiltroBusca,
  type ItemBusca,
  type ResultadoBusca,
  type SelecaoBusca,
  type ValorBusca,
  type ConsultaBusca,
} from "./busca-contrato";
import { EditorCriterio, formatarCriterio, nomeCampo, formatarValor } from "./BuscaAnimaisEditor";

const colunasIniciais = ["cat", "lot", "rep", "prod", "del", "dpp"];
const eixos = [...new Set(campos.map((c) => c.eixo))];
const filtrosIniciais = (): FiltrosBusca => ({ status: ["Ativo"] });
type Salva = { nome: string; busca: string; filtros: FiltrosBusca };
const exemplos: Salva[] = [
  { nome: "Pós-parto até 30 dias", busca: "", filtros: { ...filtrosIniciais(), dpp: { op: "max", b: 30 } } },
  {
    nome: "Lactantes com 60 a 150 DEL",
    busca: "",
    filtros: { ...filtrosIniciais(), prod: ["Lactante"], del: { op: "range", a: 60, b: 150 } },
  },
  {
    nome: "Gestantes com previsão de parto",
    busca: "",
    filtros: { ...filtrosIniciais(), rep: ["Gestante"], due: { op: "has" } },
  },
  {
    nome: "Novilhas a partir de 15 meses",
    busca: "",
    filtros: { ...filtrosIniciais(), cat: ["Novilha"], age: { op: "min", a: 15 } },
  },
  { nome: "Leite em carência", busca: "", filtros: { ...filtrosIniciais(), milkHold: ["Em carência"] } },
];
type Props = {
  aberto: boolean;
  escopo: string;
  podeConsultar: boolean;
  podeVerCaminho?: (caminho: string) => boolean;
  onCloseAutoFocus?: (evento: Event) => void;
  onFechar: () => void;
  onAbrir: (id: string, caminho: string) => void;
  selecao?: SelecaoBusca;
};
function caminhoAnimal(animal: AnimalResumo) {
  const url = new URL(linkFichaAnimal(animal.id), window.location.origin);
  if (animal.propriedade) {
    url.searchParams.set("propriedadeId", String(animal.propriedade.id));
    url.searchParams.set("sitio", String(animal.propriedade.id));
  }
  return url.pathname + url.search;
}
function ler<T>(chave: string, fallback: T): T {
  try {
    const texto = localStorage.getItem(chave);
    return texto ? (JSON.parse(texto) as T) : fallback;
  } catch {
    return fallback;
  }
}

type TrocaSitio = { sitio?: number; texto: string; filtros: FiltrosBusca };

export function BuscaAnimais(props: Props) {
  const usuario = useContext(UsuarioBuscaContexto);
  const sitioFixo = props.selecao?.restricoes?.propriedadeId ?? getPropriedadeAtiva();
  const sessao = [props.aberto, props.podeConsultar, usuario, sitioFixo, props.selecao?.restricoes, props.selecao?.modo];
  return <BuscaPorSitio key={JSON.stringify(sessao)} {...props} sitioFixo={sitioFixo} />;
}

function BuscaPorSitio({ sitioFixo, ...props }: Props & { sitioFixo: number | null }) {
  const [troca, setTroca] = useState<TrocaSitio>();
  const [sitios, setSitios] = useState<Catalogos["propriedades"]>([]);
  useEffect(() => {
    if (!props.aberto || !props.podeConsultar || sitioFixo != null) return;
    const controle = new AbortController();
    setSitios([]);
    obterCatalogos(controle.signal)
      .then((dados) => {
        if (!controle.signal.aborted) setSitios(dados.propriedades);
      })
      .catch(() => {});
    return () => controle.abort();
  }, [props.aberto, props.podeConsultar, sitioFixo]);
  const sitio = sitioFixo ?? troca?.sitio;
  return (
    <BuscaAberta
      key={sitio ?? "todos"}
      {...props}
      sitioBusca={sitio}
      sitios={sitioFixo == null ? sitios : []}
      troca={troca}
      onSitio={setTroca}
    />
  );
}

function BuscaAberta({
  aberto,
  escopo,
  podeConsultar,
  podeVerCaminho,
  onCloseAutoFocus,
  onFechar,
  onAbrir,
  selecao,
  sitioBusca,
  sitios,
  troca,
  onSitio,
}: Props & {
  sitioBusca?: number;
  sitios: Catalogos["propriedades"];
  troca?: TrocaSitio;
  onSitio: (troca: TrocaSitio) => void;
}) {
  const usuario = useContext(UsuarioBuscaContexto);
  const fixo = selecao?.restricoes ?? {};
  const propriedadeId = sitioBusca;
  const chavePreferencia = (s: string) => `terrano.busca.v1.${usuario ?? "local"}.${propriedadeId ?? "todos"}.${s}`;
  const input = useRef<HTMLInputElement>(null);
  const tabela = useRef<HTMLDivElement>(null);
  const [texto, setTexto] = useState(troca?.texto ?? "");
  const [busca, setBusca] = useState(troca?.texto.trim() ?? "");
  const [ocultos, setOcultos] = useState<string[]>(() => ler(chavePreferencia("ocultos"), []));
  const [filtros, setFiltros] = useState<FiltrosBusca>(() => {
    if (troca) {
      // Lotes são locais e as preferências de visibilidade pertencem ao sítio de destino.
      const criterios = Object.entries(troca.filtros).filter(([k]) => k !== "lot" && !ocultos.includes(k));
      return { ...Object.fromEntries(criterios), ...fixosSomente() };
    }
    if (selecao?.modo === "unica" && fixo.somenteAtivos === false) return {};
    return !fixo.somenteAtivos && ocultos.includes("status") ? {} : filtrosIniciais();
  });
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(20);
  const [ordenar, setOrdenar] = useState("id");
  const [direcao, setDirecao] = useState<"asc" | "desc">("asc");
  const [painel, setPainel] = useState<"catalogo" | "colunas" | "salvas" | null>(null);
  const [editor, setEditor] = useState<string | null>(null);
  const [inicial, setInicial] = useState<string>();
  const [dobrado, setDobrado] = useState(() => window.innerWidth < 800 || window.innerHeight < 680);
  const [colunas, setColunas] = useState<string[]>(() => ler(chavePreferencia("colunas"), colunasIniciais));
  const [salvas, setSalvas] = useState<Salva[]>(() => ler(chavePreferencia("salvas"), []));
  const [nomeSalva, setNomeSalva] = useState("");
  const [rascunhoColunas, setRascunhoColunas] = useState<string[]>([]);
  const [selecionados, setSelecionados] = useState<Map<string, AnimalResumo>>(
    () => new Map(troca ? [] : selecao?.inicial?.map((a) => [a.id, a]) ?? []),
  );
  const [revisando, setSomenteSelecao] = useState(false);
  const somenteSelecao = revisando && selecionados.size > 0;
  useEffect(() => {
    if (revisando && !selecionados.size) {
      setSomenteSelecao(false);
      setPagina(1);
    }
  }, [revisando, selecionados.size]);
  const [resumo, setResumo] = useState<ItemBusca | null>(null);
  const [foco, setFoco] = useState(0);
  const [retorno, setRetorno] = useState<{ chave: string; dados?: ResultadoBusca; erro?: string } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [confirmando, setConfirmando] = useState(false);
  const [carregandoLote, setCarregandoLote] = useState(false);
  const ocupado = confirmando || carregandoLote;
  const selecaoLote = useRef<AbortController>();
  const confirmacao = useRef<AbortController>();
  useEffect(() => () => confirmacao.current?.abort(), []);
  const [erroAcao, setErroAcao] = useState("");
  const [opcao, setOpcao] = useState<{ chave: string; valores: string[]; erro?: boolean } | null>(null);
  const limiteSelecao = Math.min(1000, selecao?.limite ?? 1000);
  const restrito = (k: string) =>
    (["exit", "exitDate", "reason"].includes(k) && !!fixo.somenteAtivos) ||
    (k === "status" && !!fixo.somenteAtivos) ||
    (k === "sex" && !!fixo.sexo);
  const baseFiltros: ConsultaBusca = {
    ...fixo,
    propriedadeId,
    busca: texto.trim() || undefined,
    filtros,
    colunas: [],
    page: 1,
    pageSize: 1,
  };
  const consulta: ConsultaBusca = {
    ...baseFiltros,
    busca: somenteSelecao ? undefined : busca || undefined,
    filtros: somenteSelecao ? {} : filtros,
    colunas,
    ordenar,
    direcao,
    page: pagina,
    pageSize: porPagina,
    ...(somenteSelecao ? { animalIds: [...selecionados.keys()] } : {}),
  };
  const chave = JSON.stringify(consulta);
  const consultaLote = { ...consulta, colunas: [], page: 1, pageSize: 200 };
  const chaveLote = JSON.stringify([texto, consultaLote]);
  const chaveLoteAtual = useRef(chaveLote);
  chaveLoteAtual.current = chaveLote;
  useEffect(() => {
    setCarregandoLote(false);
    return () => {
      selecaoLote.current?.abort();
      selecaoLote.current = undefined;
    };
  }, [chaveLote]);
  const consultaRef = useRef(consulta);
  consultaRef.current = consulta;
  const baseRef = useRef(baseFiltros);
  baseRef.current = baseFiltros;
  const atual = retorno?.chave === chave && (somenteSelecao || texto.trim() === busca) ? retorno : null;
  const dados = atual?.dados;
  const itens = dados?.itens ?? [];
  const carregando = !atual && podeConsultar;
  const campoEditor = campos.find((c) => c.chave === editor);
  useEffect(() => {
    if (texto.trim() === busca) return;
    const timer = window.setTimeout(() => {
      setBusca(texto.trim());
      setPagina(1);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [texto, busca]);
  useEffect(() => {
    if (!aberto || !podeConsultar) return;
    const controller = new AbortController();
    buscarAnimais(consultaRef.current, controller.signal)
      .then((d) => {
        if (controller.signal.aborted) return;
        const ultima = Math.max(1, Math.ceil(d.total / porPagina));
        if (pagina > ultima) setPagina(ultima);
        else setRetorno({ chave, dados: d });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRetorno({ chave, erro: "Não foi possível carregar os animais" });
      });
    return () => controller.abort();
  }, [aberto, podeConsultar, chave, tentativa, pagina, porPagina]);
  useEffect(() => {
    setFoco(0);
    if (tabela.current) tabela.current.scrollTop = 0;
  }, [chave]);
  useEffect(() => {
    if (!aberto || !podeConsultar || campoEditor?.tipo !== "set") return;
    const controller = new AbortController();
    setOpcao(null);
    buscarAnimais({ ...baseRef.current, opcoes: campoEditor.chave }, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted)
          setOpcao({ chave: campoEditor.chave, valores: d.opcoes[campoEditor.chave] ?? [] });
      })
      .catch(() => {
        if (!controller.signal.aborted) setOpcao({ chave: campoEditor.chave, valores: [], erro: true });
      });
    return () => controller.abort();
  }, [aberto, podeConsultar, campoEditor, chave, tentativa, busca]);
  function persistir(nome: string, itens: unknown[]) {
    if (!aberto || !podeConsultar) return;
    try {
      localStorage.setItem(chavePreferencia(nome), JSON.stringify(itens));
    } catch {
      /* Preferências continuam disponíveis na sessão. */
    }
  }
  useEffect(() => {
    persistir("colunas", colunas);
  }, [colunas]);
  useEffect(() => {
    persistir("ocultos", ocultos);
  }, [ocultos]);
  useEffect(() => {
    persistir("salvas", salvas);
  }, [salvas]);
  const permitido = (a: AnimalResumo) => !podeVerCaminho || podeVerCaminho(caminhoAnimal(a));
  const posicao = useRef(0);
  const abrirResumo = (a: ItemBusca) => {
    posicao.current = tabela.current?.scrollTop ?? 0;
    setResumo(a);
  };
  const voltarResumo = () => {
    setResumo(null);
    window.requestAnimationFrame(() => {
      if (!tabela.current) return;
      tabela.current.scrollTop = posicao.current;
      tabela.current
        .querySelectorAll<HTMLButtonElement>(".busca-eixos-identidade")
        [foco]?.focus({ preventScroll: true });
    });
  };
  const editarAvancado = (k: string) => {
    if (restrito(k)) return;
    setInicial(k);
    setEditor(null);
    setPainel("catalogo");
  };
  function comCriterio(f: FiltrosBusca, k: string, v?: FiltroBusca) {
    const novo = { ...f };
    if (v) novo[k] = v;
    else delete novo[k];
    return novo;
  }
  const aplicar = (k: string, v?: FiltroBusca) => {
    setFiltros((f) => comCriterio(f, k, v));
    setPagina(1);
    setSomenteSelecao(false);
    setPainel(null);
    setEditor(null);
    if (painel) window.requestAnimationFrame(() => input.current?.focus());
  };
  const limpar = () => {
    setTexto("");
    setBusca("");
    setFiltros(fixosSomente());
    setPagina(1);
    setSomenteSelecao(false);
    input.current?.focus();
  };
  function fixosSomente(): FiltrosBusca {
    return fixo.somenteAtivos ? filtrosIniciais() : {};
  }
  const alternar = (a: AnimalResumo) => {
    if (!selecao || ocupado) return;
    if (!selecionados.has(a.id) && selecao.modo === "multipla" && selecionados.size >= limiteSelecao) {
      setErroAcao(`Limite de ${limiteSelecao} animais atingido.`);
      return;
    }
    setErroAcao("");
    setSelecionados((s) => {
      const n = new Map(s);
      if (n.has(a.id)) n.delete(a.id);
      else if (selecao.modo === "unica") {
        n.clear();
        n.set(a.id, a);
      } else if (n.size < limiteSelecao) n.set(a.id, a);
      return n;
    });
  };
  const adicionar = (animais: AnimalResumo[]) => {
    if (!selecao) return;
    const n = new Map(selecionados);
    for (const a of animais) n.set(a.id, a);
    if (n.size > limiteSelecao) {
      setErroAcao(`Limite de ${limiteSelecao} animais atingido.`);
      return;
    }
    setSelecionados(n);
    setErroAcao("");
  };
  const selecionarTodosEncontrados = async () => {
    if (selecao?.modo !== "multipla" || ocupado || somenteSelecao || !dados?.total || dados.total > limiteSelecao) return;
    const controle = new AbortController();
    selecaoLote.current = controle;
    setCarregandoLote(true);
    setErroAcao("");
    try {
      const total = dados.total;
      const encontrados = new Map<string, AnimalResumo>();
      for (let page = 1; page <= Math.ceil(total / consultaLote.pageSize); page++) {
        const resposta = await buscarAnimais({ ...consultaLote, page }, controle.signal);
        if (controle.signal.aborted || chaveLoteAtual.current !== chaveLote) return;
        if (resposta.total !== total) throw new Error("Os resultados mudaram. Atualize a consulta antes de selecionar todos.");
        for (const animal of resposta.itens) encontrados.set(animal.id, animal);
      }
      if (encontrados.size !== total) throw new Error("Os resultados mudaram. Atualize a consulta antes de selecionar todos.");
      adicionar([...encontrados.values()]);
    } catch (erro) {
      if (!controle.signal.aborted && chaveLoteAtual.current === chaveLote) {
        setErroAcao(erro instanceof Error ? erro.message : "Não foi possível selecionar todos os animais.");
        setTentativa(v => v + 1);
      }
    } finally {
      if (selecaoLote.current === controle) {
        selecaoLote.current = undefined;
        setCarregandoLote(false);
      }
    }
  };
  const confirmar = async () => {
    if (!selecao || ocupado || !selecionados.size || selecionados.size > limiteSelecao) return;
    const controle = new AbortController();
    confirmacao.current = controle;
    setConfirmando(true);
    setErroAcao("");
    try {
      const animais = selecao.revalidar
        ? await selecao.revalidar([...selecionados.keys()], { ...fixo, propriedadeId }, controle.signal)
        : [...selecionados.values()];
      if (!controle.signal.aborted) await selecao.onConfirmar(animais);
    } catch (erro) {
      if (controle.signal.aborted) return;
      setErroAcao(
        erro instanceof Error ? erro.message : "Não foi possível usar os animais selecionados. Tente novamente.",
      );
    } finally {
      if (!controle.signal.aborted) setConfirmando(false);
    }
  };
  const navegar = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !itens.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const novo = Math.max(0, Math.min(itens.length - 1, foco + (e.key === "ArrowDown" ? 1 : -1)));
      setFoco(novo);
      tabela.current
        ?.querySelectorAll<HTMLButtonElement>(".busca-eixos-identidade")
        [novo]?.scrollIntoView?.({ block: "nearest" });
      if (e.target !== input.current)
        tabela.current?.querySelectorAll<HTMLButtonElement>(".busca-eixos-identidade")[novo]?.focus();
    } else if (e.key === "Enter" && e.target === input.current) {
      e.preventDefault();
      if (itens[foco] && permitido(itens[foco])) abrirResumo(itens[foco]);
    }
  };
  const ordenarPor = (k: string) => {
    setDirecao(ordenar === k && direcao === "asc" ? "desc" : "asc");
    setOrdenar(k);
    setPagina(1);
  };
  const valor = (a: ItemBusca, k: string): ValorBusca =>
    a.valores?.[k] ?? (k === "cat" ? a.categoria?.nome : k === "lot" ? a.lote?.nome : null) ?? null;
  const abrirPainel = (p: typeof painel) => {
    setEditor(null);
    if (p === "colunas") setRascunhoColunas(colunas);
    setInicial(undefined);
    setPainel(painel === p ? null : p);
  };
  const compativel = (s: Salva) =>
    Object.entries(s.filtros).every(
      ([k, v]) =>
        !ocultos.includes(k) &&
        (!restrito(k) ||
          (Array.isArray(v) &&
            v.length === 1 &&
            v[0] === (k === "status" ? "Ativo" : fixo.sexo === "F" ? "Fêmea" : "Macho"))),
    );
  const aplicarSalva = (s: Salva) => {
    if (!compativel(s)) return;
    setFiltros({ ...s.filtros, ...fixosSomente() });
    setTexto(s.busca);
    setBusca(s.busca);
    setPagina(1);
    setSomenteSelecao(false);
    setPainel(null);
  };
  const agrupados = eixos
    .map((e) => ({
      e,
      chaves: campos.filter((c) => c.eixo === e && filtros[c.chave] && !restrito(c.chave)).map((c) => c.chave),
    }))
    .filter((g) => g.chaves.length);
  const extras = Object.keys(filtros).filter(
    (k) => !colunas.includes(k) && !["status", "id", "name"].includes(k) && !restrito(k),
  );
  const detalhes = (a: ItemBusca) =>
    extras.map((k) => nomeCampo(k) + " · " + formatarValor(k, valor(a, k))).join(" / ");
  const paginaMarcada = itens.length > 0 && itens.every((a) => selecionados.has(a.id));
  const mostrarSelecaoPagina = selecao?.modo === "multipla" && !somenteSelecao && !!dados?.total;
  const mostrarSelecaoTotal = mostrarSelecaoPagina && !!dados && dados.total > porPagina;
  const alternarPagina = () => {
    if (paginaMarcada) setSelecionados((s) => new Map([...s].filter(([id]) => !itens.some((a) => a.id === id))));
    else adicionar(itens);
  };
  const criterio = campoEditor && (
    <EditorCriterio
      key={campoEditor.chave}
      campo={campoEditor}
      atual={filtros[campoEditor.chave]}
      onAplicar={(v) => aplicar(campoEditor.chave, v)}
      onPrevia={async (v, signal) => {
        const novos = comCriterio(filtros, campoEditor.chave, v);
        return (await buscarAnimais({ ...baseFiltros, filtros: novos }, signal)).total;
      }}
    />
  );
  const avancado = painel === "catalogo";
  const fecharAuxiliar = () => {
    setEditor(null);
    setPainel(null);
  };
  return (
    <DialogoBuscaAnimais
      aberto={aberto}
      sobreFormulario
      onCloseAutoFocus={onCloseAutoFocus}
      titulo={selecao?.titulo ?? "Buscar animais"}
      contexto={escopo}
      campo={input}
      bloqueado={confirmando}
      onEscapeKeyDown={(e) => {
        if (resumo) {
          e.preventDefault();
          voltarResumo();
        }
      }}
      onFechar={onFechar}
    >
      {!podeConsultar ? (
        <p className="busca-animais-estado" role="alert">
          Acesso restrito ao Rebanho
        </p>
      ) : resumo ? (
        <>
          <ResumoAnimalBusca
            animal={resumo}
            data={fixo.data}
            onVoltar={voltarResumo}
            onVerMais={selecao ? undefined : () => onAbrir(resumo.id, caminhoAnimal(resumo))}
          />
          {selecao && (
            <div className="busca-eixos-rodape">
              <Button
                onClick={() => {
                  alternar(resumo);
                  setResumo(null);
                }}
              >
                {selecionados.has(resumo.id) ? "Remover da seleção" : "Selecionar animal"}
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="busca-eixos">
          <div className="busca-eixos-topo">
            <CampoBuscaAnimais
              campo={input}
              aria-label="Buscar animal"
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setSomenteSelecao(false);
              }}
              onKeyDown={navegar}
            />
            {sitios.length > 0 && (
              <label className="busca-eixos-sitio">
                Sítio
                <select
                  aria-label="Sítio"
                  value={sitioBusca ?? ""}
                  disabled={ocupado}
                  onChange={(e) => onSitio({ sitio: e.target.value ? Number(e.target.value) : undefined, texto, filtros })}
                >
                  <option value="">Todos os sítios</option>
                  {sitios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button
              className="busca-basicos-alternar"
              variant="outline"
              onClick={() => setDobrado((v) => !v)}
              aria-expanded={!dobrado}
            >
              Básicos <ChevronDown size={16} />
            </Button>
            <Button
              className="busca-abrir-filtros"
              aria-label="Filtros avançados"
              onClick={() => abrirPainel("catalogo")}
              aria-haspopup="dialog"
              aria-expanded={avancado}
            >
              <SlidersHorizontal size={16} />
              <span className="busca-nome-longo">Filtros avançados</span>
              <span className="busca-nome-curto">Avançados</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => abrirPainel("salvas")}
              className="busca-abrir-salvas"
              aria-label="Buscas salvas"
              title="Buscas salvas"
              aria-haspopup="dialog"
              aria-expanded={painel === "salvas"}
            >
              <Bookmark size={16} />
              <span>Buscas salvas</span>
            </Button>
          </div>
          <div className="busca-eixos-basicos" hidden={dobrado}>
            {!dobrado && (
              <div className="busca-eixos-basicos-grade">
                {basicos
                  .filter((k) => !ocultos.includes(k) || restrito(k))
                  .map((k) => (
                    <FiltroRapido
                      key={k}
                      chave={k}
                      valor={filtros[k]}
                      fixo={
                        restrito(k) ? (k === "status" ? "Ativo" : fixo.sexo === "F" ? "Fêmea" : "Macho") : undefined
                      }
                      aberto={!painel && editor === k}
                      opcoes={opcao?.chave === k ? opcao.valores : null}
                      erro={opcao?.chave === k && !!opcao.erro}
                      alternar={(abrir) => setEditor((anterior) => (abrir ? k : anterior === k ? null : anterior))}
                      aplicar={(v) => aplicar(k, v)}
                    >
                      {editor === k && !painel && criterio}
                    </FiltroRapido>
                  ))}
              </div>
            )}
          </div>
          {(agrupados.length > 0 || texto) && !somenteSelecao && (
            <div className="busca-eixos-chips">
              {agrupados.map(({ e, chaves }) => (
                <div className="busca-grupo" key={e}>
                  <strong>{e}</strong>
                  {chaves.map((k) => (
                    <span key={k}>
                      <button type="button" onClick={() => editarAvancado(k)}>
                        {nomeCampo(k)} · {formatarCriterio(k, filtros[k])}
                      </button>
                      <button type="button" aria-label={`Remover filtro ${nomeCampo(k)}`} onClick={() => aplicar(k)}>
                        <X size={14} />
                      </button>
                    </span>
                  ))}
                </div>
              ))}
              <Button variant="ghost" onClick={limpar}>
                Limpar filtros
              </Button>
            </div>
          )}
          <div className="busca-eixos-corpo">
            {avancado && (
              <BuscaAnimaisAvancada
                consulta={baseFiltros}
                filtros={filtros}
                ocultos={ocultos}
                inicial={inicial}
                restrito={restrito}
                cancelar={fecharAuxiliar}
                aplicar={(novos, preferencias) => {
                  setOcultos(preferencias);
                  setFiltros(novos);
                  setPagina(1);
                  setSomenteSelecao(false);
                  fecharAuxiliar();
                }}
              />
            )}
            {(painel === "colunas" || painel === "salvas") && (
              <ModalTerrano
                titulo={painel === "colunas" ? "Colunas" : "Buscas salvas"}
                icone={painel === "colunas" ? Columns3 : Bookmark}
                contexto={null}
                largura={painel === "colunas" ? "padrao" : "compacta"}
                rotuloFechar="Fechar painel"
                className="busca-auxiliar z-[1440]"
                overlayClassName="z-[1430]"
                onFechar={fecharAuxiliar}
              >
                {painel === "colunas" && <PreferenciasBusca marcados={rascunhoColunas} definir={setRascunhoColunas} />}
                {painel === "colunas" && (
                  <div className="busca-eixos-editor-acoes">
                    <Button variant="outline" onClick={() => setPainel(null)}>
                      Cancelar
                    </Button>
                    <Button
                      onClick={() => {
                        setColunas(rascunhoColunas);
                        setPainel(null);
                      }}
                    >
                      Aplicar colunas
                    </Button>
                  </div>
                )}
                {painel === "salvas" && (
                  <>
                    <label>
                      Nome da busca
                      <input
                        value={nomeSalva}
                        onChange={(e) => setNomeSalva(e.target.value)}
                        placeholder="Nome da busca"
                      />
                    </label>
                    <Button
                      disabled={!nomeSalva.trim()}
                      onClick={() => {
                        setSalvas((old) =>
                          [
                            { nome: nomeSalva.trim(), busca: texto, filtros },
                            ...old.filter((s) => s.nome !== nomeSalva.trim()),
                          ].slice(0, 8),
                        );
                        setNomeSalva("");
                      }}
                    >
                      Salvar busca atual
                    </Button>
                    <h4>Minhas buscas ({salvas.length}/8)</h4>
                    {[...salvas, ...exemplos].some((s) => !compativel(s)) && (
                      <p>Buscas desabilitadas usam filtros ocultos ou incompatíveis com esta seleção.</p>
                    )}
                    {salvas.map((s, i) => (
                      <div className="busca-eixos-salva" key={i}>
                        <Button variant="ghost" disabled={!compativel(s)} onClick={() => aplicarSalva(s)}>
                          {s.nome}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Excluir busca ${s.nome}`}
                          onClick={() => setSalvas((old) => old.filter((_, j) => j !== i))}
                        >
                          <X size={16} />
                        </Button>
                      </div>
                    ))}
                    <h4>Sugestões</h4>
                    {exemplos.map((s) => (
                      <Button key={s.nome} variant="ghost" disabled={!compativel(s)} onClick={() => aplicarSalva(s)}>
                        {s.nome}
                      </Button>
                    ))}
                  </>
                )}
              </ModalTerrano>
            )}
            <section className="busca-eixos-lista" aria-label="Animais encontrados">
              <div className="busca-eixos-lista-topo">
                <strong role="status">
                  {somenteSelecao
                    ? "Animais selecionados"
                    : dados
                      ? `${dados.total} ${dados.total === 1 ? "animal" : "animais"}`
                      : carregando
                        ? "Consultando animais…"
                        : "Animais encontrados"}
                </strong>
                <div>
                  <label className="busca-eixos-ordenacao">
                    <span>Ordenar</span>
                    <select aria-label="Ordenar" value={ordenar} onChange={(e) => ordenarPor(e.target.value)}>
                      {campos.map((c) => (
                        <option key={c.chave} value={c.chave}>
                          {c.rotulo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    variant="outline"
                    aria-label="Colunas"
                    title="Colunas"
                    aria-haspopup="dialog"
                    onClick={() => abrirPainel("colunas")}
                  >
                    <Columns3 size={16} />
                    <span>Colunas</span>
                  </Button>
                </div>
              </div>
              {selecao && (selecionados.size > 0 || mostrarSelecaoPagina) && (
                <div className="busca-eixos-selecao">
                  <strong>
                    {selecionados.size} {selecionados.size === 1 ? "selecionado" : "selecionados"}
                  </strong>
                  {mostrarSelecaoPagina && (
                    <Button variant="ghost" disabled={ocupado || !dados} onClick={alternarPagina}>
                      {paginaMarcada ? "Desmarcar página" : "Selecionar página"}
                    </Button>
                  )}
                  {mostrarSelecaoTotal && dados && (
                    <Button variant="ghost" disabled={ocupado || dados.total > limiteSelecao}
                      title={dados.total > limiteSelecao ? `Refine os filtros: até ${limiteSelecao} animais por vez` : undefined}
                      onClick={() => void selecionarTodosEncontrados()}>
                      {carregandoLote ? "Selecionando…" : `Selecionar os ${dados.total} encontrados`}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={ocupado || !selecionados.size}
                    onClick={() => {
                      setSomenteSelecao((v) => !v);
                      setPagina(1);
                    }}
                  >
                    {somenteSelecao ? "Voltar à busca" : "Ver seleção"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Limpar seleção"
                    disabled={ocupado || !selecionados.size}
                    onClick={() => {
                      setSelecionados(new Map());
                      setSomenteSelecao(false);
                      setPagina(1);
                    }}
                  >
                    <X size={16} />
                  </Button>
                </div>
              )}
              {erroAcao && (
                <p role="alert" className="busca-animais-aviso">
                  {erroAcao}
                </p>
              )}
              <div className="busca-eixos-resultados" ref={tabela} aria-busy={carregando}>
                {carregando ? (
                  <p className="busca-animais-estado">Consultando animais…</p>
                ) : atual?.erro ? (
                  <div className="busca-animais-estado" role="alert">
                    <h3>{atual.erro}</h3>
                    <Button onClick={() => setTentativa((v) => v + 1)}>Tentar novamente</Button>
                  </div>
                ) : !itens.length ? (
                  <div className="busca-animais-estado">
                    <Filter size={26} />
                    <h3>Nenhum animal encontrado</h3>
                    <p>Revise o texto ou remova um dos filtros.</p>
                    <Button variant="outline" onClick={limpar}>
                      Limpar busca
                    </Button>
                  </div>
                ) : (
                  <>
                    <table className="busca-eixos-tabela" aria-label="Animais encontrados">
                      <thead>
                        <tr>
                          {selecao && (
                            <th>
                              {selecao.modo === "multipla" && (
                                <input
                                  type="checkbox"
                                  checked={paginaMarcada}
                                  aria-label="Selecionar todos nesta página"
                                  onChange={alternarPagina}
                                  disabled={ocupado}
                                />
                              )}
                            </th>
                          )}
                          <th aria-sort={ordenar === "id" ? (direcao === "asc" ? "ascending" : "descending") : "none"}>
                            <button onClick={() => ordenarPor("id")}>
                              Animal {ordenar === "id" && (direcao === "asc" ? "↑" : "↓")}
                            </button>
                          </th>
                          {colunas.map((k) => (
                            <th
                              key={k}
                              aria-sort={ordenar === k ? (direcao === "asc" ? "ascending" : "descending") : "none"}
                            >
                              <button onClick={() => ordenarPor(k)}>
                                {nomeCampo(k)} {ordenar === k && (direcao === "asc" ? "↑" : "↓")}
                              </button>
                            </th>
                          ))}
                          <th>
                            <span className="sr-only">Resumo</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {itens.map((a, i) => (
                          <tr key={a.id} data-foco={foco === i} data-marcado={selecionados.has(a.id)}>
                            {selecao && (
                              <td>
                                <input
                                  type="checkbox"
                                  checked={selecionados.has(a.id)}
                                  aria-label={`Selecionar ${a.brinco} ${a.nome ?? ""}`}
                                  onChange={() => alternar(a)}
                                  disabled={
                                    ocupado ||
                                    (!selecionados.has(a.id) &&
                                      selecao.modo === "multipla" &&
                                      selecionados.size >= limiteSelecao)
                                  }
                                />
                              </td>
                            )}
                            <td>
                              <button
                                className="busca-eixos-identidade"
                                onClick={() => abrirResumo(a)}
                                disabled={!permitido(a)}
                                onFocus={() => setFoco(i)}
                                onKeyDown={navegar}
                                aria-label={`Ver resumo de ${a.brinco}`}
                              >
                                {a.brinco}
                                {a.situacao === "BAIXADO" ? " · Baixado" : ""}
                                <small>
                                  {a.nome ?? "Nome não informado"}
                                  {!sitioBusca && a.propriedade ? " · " + a.propriedade.nome : ""}
                                </small>
                                {extras.length > 0 && !somenteSelecao && (
                                  <small className="busca-criterios-linha">{detalhes(a)}</small>
                                )}
                              </button>
                            </td>
                            {colunas.map((k) => (
                              <td key={k}>{formatarValor(k, valor(a, k))}</td>
                            ))}
                            <td>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={`Abrir resumo de ${a.brinco}`}
                                disabled={!permitido(a)}
                                onClick={() => abrirResumo(a)}
                              >
                                <ChevronRight size={18} />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="busca-eixos-movel">
                      {itens.map((a) => (
                        <article key={a.id} className={selecionados.has(a.id) ? "marcado" : ""}>
                          <div>
                            {selecao && (
                              <input
                                type="checkbox"
                                checked={selecionados.has(a.id)}
                                aria-label={`Selecionar ${a.brinco} ${a.nome ?? ""}`}
                                onChange={() => alternar(a)}
                                disabled={
                                  ocupado ||
                                  (!selecionados.has(a.id) &&
                                    selecao.modo === "multipla" &&
                                    selecionados.size >= limiteSelecao)
                                }
                              />
                            )}
                            <button disabled={!permitido(a)} onClick={() => abrirResumo(a)}>
                              {a.brinco} · {a.nome ?? "Nome não informado"}
                              {a.situacao === "BAIXADO" ? " · Baixado" : ""}
                              {!sitioBusca && a.propriedade ? " · " + a.propriedade.nome : ""}
                            </button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => abrirResumo(a)}
                              disabled={!permitido(a)}
                              aria-label={`Abrir resumo de ${a.brinco}`}
                            >
                              <ChevronRight size={18} />
                            </Button>
                          </div>
                          <dl>
                            {[...colunas, ...(somenteSelecao ? [] : extras)].map((k) => (
                              <div key={k}>
                                <dt>{nomeCampo(k)}</dt>
                                <dd>{formatarValor(k, valor(a, k))}</dd>
                              </div>
                            ))}
                          </dl>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </div>
              {dados && dados.total > 0 && (
                <Paginacao
                  pagina={pagina}
                  totalPaginas={Math.max(1, Math.ceil(dados.total / porPagina))}
                  total={dados.total}
                  porPagina={porPagina}
                  onPorPagina={(v) => {
                    setPorPagina(v);
                    setPagina(1);
                  }}
                  onPagina={setPagina}
                  rotulo="Paginação dos animais"
                  substantivo="animais"
                  idSelect="busca-eixos-pagina"
                  opcoesPorPagina={[10, 20, 50, 100, 200]}
                />
              )}
              {itens[foco] && (
                <span className="sr-only" aria-live="polite">
                  Em foco: {itens[foco].brinco}
                </span>
              )}
            </section>
          </div>
          <div className="busca-eixos-rodape">
            <span className="busca-animais-teclas">↑ ↓ navegar · Enter ver resumo · Esc fechar</span>
            <Button variant="outline" onClick={onFechar} disabled={confirmando}>
              {selecao ? "Cancelar" : "Fechar"}
            </Button>
            {selecao && (
              <Button
                onClick={confirmar}
                disabled={ocupado || selecionados.size === 0 || selecionados.size > limiteSelecao}
              >
                {selecao.rotuloConfirmar ?? "Usar animais"} ({selecionados.size})
              </Button>
            )}
          </div>
        </div>
      )}
    </DialogoBuscaAnimais>
  );
}
