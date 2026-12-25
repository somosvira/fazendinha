import "./ficha-geral.css";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { revelarSecao } from "../components/SecaoRecolhivel";
import "./rotinas-aprovadas.css";
import { SubTabs } from "@/components/SubTabs";
import { HistoricoAnimalVisual } from "./HistoricoAnimalVisual";
import { AlternarVisualizacaoConsulta, useVisualizacaoConsulta } from "@/components/VisualizacaoConsulta";
import { AlertasAnimal } from "../alertas/AlertasAnimal";
import { useResumoAlertasAnimal } from "../alertas/useResumoAlertasAnimal";
import { AcompanhamentoBezerreiro } from "../bezerreiro/AcompanhamentoBezerreiro";
import { useConsultaBezerreiro } from "../bezerreiro/ui";
import type { AcompanhamentoAnimal } from "../bezerreiro/types";
import { linkFichaAnimal, linkFichaLote } from "../lib/navegacao";
// Ficha por domínio; os painéis permanecem montados para preservar rascunhos.
// Ações principais no cabeçalho; alterações secundárias em Mais ações.
// Finalidade representa FinalidadeAnimal; o papel reprodutivo tem histórico próprio.

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { HeartPulse, History, GitBranch, Milk, Leaf, Plus, ArchiveX, ArrowLeft, Baby, CalendarDays, Dna, Hash, Home, IdCard, LogIn, MapPin, Mars, Nfc, Scale, Target, TriangleAlert, Venus, ArrowLeftRight, Archive, Scissors, Tags } from "lucide-react";
import { ContextoModaisFicha, ModalTerrano } from "@/components/ModalTerrano";
import { fracaoReduzida } from "../lib/composicao";
import {
  buscarComposicaoSugerida, buscarFichaAnimal, darBaixaAnimal, desfazerDestinoAnimal, desfazerLocalizacaoAnimal,
  estornarBaixaAnimal, excluirPesagem, listarCategorias, listarFilhosAnimal, listarMovimentacoes, obterCatalogos,
  RebanhoApiError, removerCategoriaManual, substituirComposicaoAnimal,
} from "../api";
import type { AnimalFicha, CategoriaDTO, Catalogos, ComposicaoSugerida, FilhoResumo, PeriodoGmd, Pesagem } from "../types";
import { formatarDataBR, formatarIdade, rotuloAptidao, rotuloPapelReprodutivo, rotuloSituacao, rotuloTipoBaixa } from "../lib/rotulos";
import { PERIODO_GMD_PADRAO } from "../lib/peso";
import { CategoriaPill, DadoFicha, ModalMotivo, useAoMovimentarComToast } from "../ui";
import { FormDadosAnimal } from "../forms/FormDadosAnimal";
import { FormComposicao } from "../forms/FormComposicao";
import { FormFiliacao } from "../forms/FormFiliacao";
import { FormMovimentar } from "../forms/FormMovimentar";
import { FormDestino } from "../forms/FormDestino";
import { FormAlterarCategoria } from "../forms/FormAlterarCategoria";
import { FormPesagem } from "../forms/FormPesagem";
import { FormBaixa } from "../forms/FormBaixa";
import { FormBaixaHistorica } from "../forms/FormBaixaHistorica";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { Button, ErrorBox, hoje, PageHeader, PaginaFinanceira, Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { navegarPara } from "../../../router";
import { podeAcessarArea } from "../../../estoque/navegacao";
import { linkOperacaoFinanceira } from "../../../financeiro/navegacao";
import { PesoEGanho } from "../components/PesoEGanho";
import { BaixaOriginal, ImpactoCategoria, ImpactoFinalidade, ImpactoMovimentacao } from "../components/ImpactosFichaAnimal";
import { HistoricoBaixas } from "../components/HistoricoBaixas";
import { HistoricoMovimentacoes } from "../components/HistoricoMovimentacoes";
import { DetalheMovimentacao } from "../components/DetalheMovimentacao";
import { IdentificarCria } from "../reproducao/IdentificarCria";
import { ControlesDocumentaisAnimal } from "../leite/ControlesDocumentaisAnimal";
import { StatusOperacionaisAnimal } from "../components/StatusOperacionaisAnimal";
import { SinaisClinicosAnimal } from "../components/SinaisClinicosAnimal";
import { consultarCarencia, type CarenciaAnimal } from "../sanidade/api";
import { obterReproducao } from "../reproducao/api";
import { EsqueletoFicha, EsqueletoFichaCorpo } from "../../../components/Esqueleto";
import { Skeleton } from "@/components/ui/skeleton";

const HistoricoProdutivoLeite = lazy(() => import("../leite/HistoricoProdutivoLeite").then(m => ({ default: m.HistoricoProdutivoLeite })));
const ReproducaoIndividual = lazy(() => import("../reproducao/ReproducaoIndividual").then(m => ({ default: m.ReproducaoIndividual })));
const NutricaoAnimal = lazy(() => import("../nutricao/NutricaoAnimal").then(m => ({ default: m.NutricaoAnimal })));
const SanidadeAnimal = lazy(() => import("../sanidade/SanidadeAnimal").then(m => ({ default: m.SanidadeAnimal })));
const ManejoAnimal = lazy(() => import("../manejo/ManejoAnimal").then(m => ({ default: m.ManejoAnimal })));

const ABAS_FICHA = [["geral", "Geral"], ["producao", "Produção"], ["reproducao", "Reprodução"], ["sanidade", "Sanidade"], ["nutricao", "Nutrição"], ["bezerreiro", "Bezerreiro"], ["alertas", "Alertas"]] as const;
const ICONES_FICHA = {geral: IdCard, producao: Milk, reproducao: GitBranch, sanidade: HeartPulse, nutricao: Leaf, bezerreiro: Baby, alertas: TriangleAlert, cadastro: IdCard};
function secaoDaUrl() {
  const hash = window.location.hash.slice(1);
  if (["resumo", "cadastro", "historico", "auditoria", "identificacao-genetica", "categoria", "peso", "peso-manejo"].includes(hash)) return "geral";
  if (hash === "producao-leite") return "producao";
  return ABAS_FICHA.some(([id]) => id === hash) ? hash : "geral";
}
const destinoGeral = (hash: string) => ({ resumo: "peso", "peso-manejo": "peso", cadastro: "cadastro", categoria: "cadastro", "identificacao-genetica": "identificacao-genetica", historico: "historico", auditoria: "historico" }[hash] ?? hash);

/** Nome/brinco de mãe ou pai na seção Filiação — link para a ficha quando é animal nosso,
 *  selo "externo" quando é genitor de fora. */
function LadoFiliacao({ lado, vazio }: { lado: AnimalFicha["filiacao"]["mae"]; vazio: string }) {
  if (!lado) return <span className="text-ink-3">{vazio}</span>;
  if (lado.tipo === "ANIMAL") return <span className="inline-flex items-center gap-2">
    <button type="button" onClick={() => navegarPara(linkFichaAnimal(lado.id))} className="break-words font-semibold text-mast hover:underline">{lado.brinco}{lado.nome ? ` — ${lado.nome}` : ""}</button>
    {lado.baixado && <Pill tone="neutral">Baixado</Pill>}
  </span>;
  return <span className="inline-flex items-center gap-2 break-words">{lado.nome}<Pill tone="brown">Externo</Pill></span>;
}

/** Nome do lote como link para a página do lote — usado no cabeçalho e no histórico de localização.
 *  Nenhuma das duas linhas onde aparece tem `onClick` no `<tr>`/container, então não precisa de stopPropagation. */
function LinkOperacao({ id, numero }: { id: string; numero: number }) {
  if (!podeAcessarArea("financeiro")) return <>Operação #{numero}</>;
  return <button type="button" onClick={() => navegarPara(linkOperacaoFinanceira(id))} className="break-words font-semibold text-mast hover:underline">Operação #{numero}</button>;
}

function LinkLote({ id, nome }: { id: string; nome: string }) {
  return <button type="button" onClick={() => navegarPara(linkFichaLote(id))} className="break-words font-semibold text-mast hover:underline">{nome}</button>;
}



export function DetalheAnimal({ id, onVoltar, podeLancar = true, rotuloVoltar = "Animais" }: { id: string; onVoltar: () => void; podeLancar?: boolean; rotuloVoltar?: string }) {
  const [situacaoReprodutiva, setSituacaoReprodutiva] = useState<string | null>(null);
  const visualHistorico = useVisualizacaoConsulta("visualHistoricoAnimal", "rebanho", "visual");
  const [carenciaResumo, setCarenciaResumo] = useState<CarenciaAnimal | null>(null);
  useEffect(() => { setSituacaoReprodutiva(null); setCarenciaResumo(null); }, [id]);
  const [identificandoCria,setIdentificandoCria]=useState(false);
  const sitioDaUrl = () => { const valor = Number(new URLSearchParams(window.location.search).get("sitio")); return Number.isSafeInteger(valor) && valor > 0 ? valor : undefined; };
  const [sitioConsulta, setSitioConsulta] = useState(sitioDaUrl);
  const [secaoAtiva, setSecaoAtiva] = useState(secaoDaUrl);
  // Abas que não alimentam o cabeçalho só consultam o servidor depois de abertas uma vez.
  const [abasAbertas, setAbasAbertas] = useState(() => new Set<string>([secaoAtiva]));
  useEffect(() => { setAbasAbertas(atual => atual.has(secaoAtiva) ? atual : new Set(atual).add(secaoAtiva)); }, [secaoAtiva]);
  useEffect(() => { setAbasAbertas(new Set([secaoAtiva])); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const selecionarSecao = (secao: string) => {
    const destino = destinoGeral(secao);
    setSecaoAtiva(["cadastro", "identificacao-genetica", "peso", "historico"].includes(destino) ? "geral" : secao);
    const url = new URL(window.location.href); url.hash = secao;
    if (window.location.hash !== url.hash) window.history.pushState(window.history.state, "", url.pathname + url.search + url.hash);
    if (["cadastro", "identificacao-genetica", "peso", "historico"].includes(destino)) requestAnimationFrame(() => revelarSecao(destino));
  };
  useEffect(() => {
    const atualizar = () => { setSecaoAtiva(secaoDaUrl()); setSitioConsulta(sitioDaUrl()); };
    window.addEventListener("hashchange", atualizar); window.addEventListener("popstate", atualizar);
    return () => { window.removeEventListener("hashchange", atualizar); window.removeEventListener("popstate", atualizar); };
  }, []);
  const [categoriaDetalhe, setCategoriaDetalhe] = useState(false);
  const [documentosLeite, setDocumentosLeite] = useState(false);
  useEffect(() => setDocumentosLeite(false), [id]);
  const [historicosDetalhe, setHistoricosDetalhe] = useState(false);
  const [baixasDetalhe, setBaixasDetalhe] = useState(false);
  const [acoesManejo, setAcoesManejo] = useState<HTMLDivElement | null>(null);
  const [manejoDetalhe, setManejoDetalhe] = useState(false);
  const [erroFilhos, setErroFilhos] = useState<string | null>(null);
  const [acoesAbertas, setAcoesAbertas] = useState(false);
  useEffect(() => {
    if (!acoesAbertas || secaoAtiva === "reproducao") return;
    const trigger = document.getElementById("acoes-animal-trigger");
    const painel = document.getElementById("acoes-secundarias-animal");
    painel?.querySelector<HTMLButtonElement>("button")?.focus();
    const fechar = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setAcoesAbertas(false); trigger?.focus(); }
    };
    const fora = (event: PointerEvent) => {
      if (event.target instanceof Node && !painel?.contains(event.target) && !trigger?.contains(event.target)) setAcoesAbertas(false);
    };
    document.addEventListener("keydown", fechar);
    document.addEventListener("pointerdown", fora);
    return () => { document.removeEventListener("keydown", fechar); document.removeEventListener("pointerdown", fora); };
  }, [acoesAbertas, secaoAtiva]);
  useEffect(() => setAcoesAbertas(false), [secaoAtiva, id]);

  const [animal, setAnimal] = useState<AnimalFicha | null>(null);
  useEffect(() => {
    if (animal?.id !== id) return;
    setSecaoAtiva(secaoDaUrl());
  }, [id, animal?.id]);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [categorias, setCategorias] = useState<CategoriaDTO[]>([]);
  const [periodoGmd, setPeriodoGmd] = useState<PeriodoGmd>(PERIODO_GMD_PADRAO);
  /* sobe a cada carregar()/ação bem-sucedida — recomeça a paginação da auditoria e do
   * histórico de movimentações (ambos buscam a própria página, ver components/) */
  const [refreshToken, setRefreshToken] = useState(0);
  const [movimentacaoAbertaId, setMovimentacaoAbertaId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [indisponivel, setIndisponivel] = useState(false);

  const [editandoDados, setEditandoDados] = useState(false);
  const [editandoComposicao, setEditandoComposicao] = useState(false);
  const [definindoFiliacao, setDefinindoFiliacao] = useState(false);
  const [filhos, setFilhos] = useState<FilhoResumo[] | null>(null);
  const [sugestaoComposicao, setSugestaoComposicao] = useState<ComposicaoSugerida | null>(null);
  const [calculandoSugestao, setCalculandoSugestao] = useState(false);
  const [aplicandoSugestao, setAplicandoSugestao] = useState(false);
  const [movimentando, setMovimentando] = useState(false);
  const [mudandoDestino, setMudandoDestino] = useState(false);
  const [alterandoCategoria, setAlterandoCategoria] = useState(false);
  const [voltandoAutomatico, setVoltandoAutomatico] = useState(false);
  const [pesagemForm, setPesagemForm] = useState<{ modo: "novo" } | { modo: "editar"; pesagem: Pesagem } | null>(null);
  const [dandoBaixa, setDandoBaixa] = useState(false);
  const [baixaHistorica, setBaixaHistorica] = useState<{ baixa?: AnimalFicha["historicoBaixas"][number] } | null>(null);
  const [estornandoBaixa, setEstornandoBaixa] = useState(false);
  const [excluindoCadastro, setExcluindoCadastro] = useState(false);
  const [desfazendoLocalizacao, setDesfazendoLocalizacao] = useState<AnimalFicha | null>(null);
  const [desfazendoDestino, setDesfazendoDestino] = useState<AnimalFicha | null>(null);
  const [excluindoPesagem, setExcluindoPesagem] = useState<Pesagem | null>(null);
  const [emAcao, setEmAcao] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const dialogoAberto = Boolean(categoriaDetalhe || documentosLeite || historicosDetalhe || baixasDetalhe || manejoDetalhe || identificandoCria || editandoDados || editandoComposicao || definindoFiliacao || movimentando || mudandoDestino || alterandoCategoria || voltandoAutomatico || pesagemForm || dandoBaixa || baixaHistorica || estornandoBaixa || excluindoCadastro || desfazendoLocalizacao || desfazendoDestino || excluindoPesagem);
  const haviaDialogo = useRef(false);
  useEffect(() => {
    const devolver = haviaDialogo.current && !dialogoAberto;
    haviaDialogo.current = dialogoAberto;
    if (!devolver) return;
    // A opção do submenu deixa de existir ao abrir o formulário. Nesse caso,
    // devolve ao acionador estável, respeitando destinos explícitos do diálogo.
    const quadro = requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.getElementById("acoes-animal-trigger")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(quadro);
  }, [dialogoAberto]);

  const tocar = useCallback(() => setRefreshToken((t) => t + 1), []);
  const consultaFicha = useRef(0);
  useEffect(() => { setAnimal(null); return () => { consultaFicha.current += 1; }; }, [id, sitioConsulta]);
  // periodoGmd entra na busca da ficha: trocar o seletor da seção "Peso e ganho" refaz este fetch
  const carregar = useCallback(async () => {
    const consulta = ++consultaFicha.current;
    try {
      setErro(null); setIndisponivel(false);
      const ficha = sitioConsulta != null ? await buscarFichaAnimal(id, { periodoDias: periodoGmd }, sitioConsulta) : await buscarFichaAnimal(id, { periodoDias: periodoGmd });
      if (consulta !== consultaFicha.current) return;
      setAnimal(ficha);
      tocar();
    } catch (e) {
      if (consulta !== consultaFicha.current) return;
      setIndisponivel(e instanceof RebanhoApiError && e.status === 404);
      setErro(e instanceof Error ? e.message : String(e));
    }
  }, [id, periodoGmd, tocar, sitioConsulta]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { if (animal?.sexo === "M" && ["reproducao", "producao"].includes(secaoAtiva)) setSecaoAtiva("geral"); }, [animal?.sexo, secaoAtiva]);
  useEffect(() => { obterCatalogos().then(setCatalogos).catch(() => undefined); }, []);
  useEffect(() => { listarCategorias().then((r) => setCategorias(r.itens)).catch(() => undefined); }, []);
  useEffect(() => {
    let vigente = true;
    setFilhos(null); setErroFilhos(null);
    if (animal && animal.filhosCount > 0) listarFilhosAnimal(id).then(r => { if(vigente) setFilhos(r); }).catch(e => { if(vigente) setErroFilhos(e instanceof Error ? e.message : "Não foi possível consultar os filhos."); });
    return () => { vigente = false; };
  }, [id, animal?.filhosCount, refreshToken]);
  useEffect(() => {
    if (!animal || secaoAtiva !== "geral") return;
    const abrir = () => { const destino = destinoGeral(window.location.hash.slice(1)); if (["cadastro", "identificacao-genetica", "peso", "historico"].includes(destino)) requestAnimationFrame(() => revelarSecao(destino)); };
    abrir(); window.addEventListener("hashchange", abrir); window.addEventListener("popstate", abrir);
    return () => { window.removeEventListener("hashchange", abrir); window.removeEventListener("popstate", abrir); };
  }, [animal?.id, secaoAtiva]);
  const aoMovimentar = useAoMovimentarComToast(carregar);

  const calcularComposicaoPelosGenitores = async () => {
    setCalculandoSugestao(true); setErroAcao(null);
    try { setSugestaoComposicao(await buscarComposicaoSugerida(id)); }
    catch (e) { setErroAcao(e instanceof RebanhoApiError ? e.message : e instanceof Error ? e.message : String(e)); }
    finally { setCalculandoSugestao(false); }
  };

  const aplicarComposicaoSugerida = async () => {
    if (!sugestaoComposicao) return;
    setAplicandoSugestao(true); setErroAcao(null);
    try {
      await substituirComposicaoAnimal(id, { itens: sugestaoComposicao.itens.map((i) => ({ racaId: i.racaId, fracao64: i.fracao64 })), origem: "CALCULADA" });
      setSugestaoComposicao(null);
      await carregar();
    } catch (e) { setErroAcao(e instanceof RebanhoApiError ? e.message : e instanceof Error ? e.message : String(e)); }
    finally { setAplicandoSugestao(false); }
  };
  const carregarMovimentacoes = useCallback((pagina: number) => listarMovimentacoes({ animalId: id, incluirDesfeitas: true, page: pagina, pageSize: 20 }), [id]);

  const sitioBezerreiro = sitioConsulta ?? getPropriedadeAtiva() ?? animal?.historicoLocalizacoes.find(l => l.ate == null)?.propriedade?.id ?? animal?.historicoLocalizacoes[0]?.propriedade?.id ?? null;
  const bezerreiro = useConsultaBezerreiro<AcompanhamentoAnimal>(animal ? `/animais/${id}/acompanhamento` : null, sitioBezerreiro, refreshToken);
  useEffect(() => { if (secaoAtiva === "bezerreiro" && bezerreiro.dados?.temHistorico === false) setSecaoAtiva("geral"); }, [secaoAtiva, bezerreiro.dados]);

  // A mesma localização e o mesmo sítio explícito alimentam o indicador e a consulta completa.
  const localizacaoAtual = animal?.historicoLocalizacoes.find((l) => l.ate == null) ?? animal?.historicoLocalizacoes[0] ?? null;
  const propriedadeAlertas = sitioConsulta ?? localizacaoAtual?.propriedade?.id;
  // O cabeçalho consulta só os resumos; as abas carregam o resto quando abertas.
  // Sem filtro, o histórico acompanha a vaca entre sítios. A escrita ainda exige um sítio determinado.
  const escopoProducao = sitioConsulta ?? getPropriedadeAtiva();
  const sitioAcaoProducao = escopoProducao ?? localizacaoAtual?.propriedade?.id ?? null;
  const sitioResumo = sitioConsulta ?? localizacaoAtual?.propriedade?.id ?? null;
  useEffect(() => {
    if (!animal || animal.id !== id) return;
    let vivo = true;
    consultarCarencia(animal.id).then(c => { if (vivo) setCarenciaResumo(c); }).catch(() => { if (vivo) setCarenciaResumo(null); });
    if (animal.sexo === "F") obterReproducao(animal.id, sitioResumo ?? undefined)
      .then(p => { if (vivo) setSituacaoReprodutiva(p.animais.find(a => a.animalId === animal.id)?.situacao ?? null); })
      .catch(() => { if (vivo) setSituacaoReprodutiva(null); });
    return () => { vivo = false; };
  }, [animal, id, sitioResumo, refreshToken]);
  const totalAlertas = useResumoAlertasAnimal(animal?.id === id ? animal.id : undefined, propriedadeAlertas, refreshToken);

  // Enquanto a ficha chega, o esqueleto tem a mesma silhueta (trilha, cabeçalho, abas e
  // corpo): a troca pelo conteúdo não pula a tela.
  if (!animal && !indisponivel && !erro) return <PaginaFinanceira>
    <nav aria-label="Navegação" className="pec-breadcrumb">{rotuloVoltar !== "Rebanho" && <><button type="button" onClick={() => navegarPara("/pecuaria/rebanho")}>Rebanho</button><span aria-hidden="true">/</span></>}<button type="button" onClick={onVoltar}>{rotuloVoltar}</button><span aria-hidden="true">/</span><Skeleton className="inline-block h-4 w-16 align-middle" /></nav>
    <article className="pec-ficha ficha-v4 ficha-animal-geral" role="status" aria-live="polite" aria-busy="true" aria-label="Carregando animal">
      <span className="sr-only">Carregando animal…</span>
      <div className="ficha-animal-cabecalho" aria-hidden="true">
        <img className="ficha-animal-ilustracao" src="/images/pecuaria/vaca.png" width={72} height={72} alt="" />
        <div className="ficha-animal-identidade"><Skeleton className="h-6 w-56 max-w-full" /><div className="mt-2 flex flex-wrap gap-2"><Skeleton className="h-6 w-16 rounded-full" /><Skeleton className="h-6 w-14 rounded-full" /><Skeleton className="h-6 w-20 rounded-full" /></div></div>
      </div>
      <div aria-hidden="true" className="flex gap-5 overflow-hidden border-b border-border py-3">{[16, 20, 22, 18, 18, 16].map((l, i) => <Skeleton key={i} className="h-4 shrink-0" style={{ width: l * 4 }} />)}</div>
      <div aria-hidden="true" className="mt-4"><EsqueletoFichaCorpo campos={8} /></div>
    </article>
  </PaginaFinanceira>;

  if (!animal) return <PaginaFinanceira><nav aria-label="Navegação" className="pec-breadcrumb"><button type="button" onClick={onVoltar}>{rotuloVoltar}</button></nav><PageHeader titulo="Animal" /><div className="rebanho-carregamento">
    {indisponivel ? <section className="mt-6 space-y-3 rounded-xl border border-border bg-card p-5" aria-labelledby="animal-indisponivel">
      <h1 id="animal-indisponivel" className="text-xl font-semibold">{getPropriedadeAtiva() == null ? "Animal não encontrado" : "Animal não disponível no sítio selecionado"}</h1>
      <p className="text-ink-3">{getPropriedadeAtiva() == null ? "Volte à lista para localizar um animal disponível." : "Confira o sítio no seletor de sítio ou volte à lista de animais deste sítio."}</p>
      <Button secondary onClick={onVoltar}><ArrowLeft size={17} aria-hidden="true"/>Voltar para {rotuloVoltar.toLocaleLowerCase("pt-BR")}</Button>
    </section> : <><ErrorBox erro={erro}/>{!erro && <EsqueletoFicha label="Carregando animal" campos={8} />}</>}
  </div></PaginaFinanceira>;

  const ativo = animal.situacao === "ATIVO";

  const executar = async (fn: () => Promise<AnimalFicha | void>, aoTerminar: () => void) => {
    if (emAcao) return;
    setEmAcao(true); setErroAcao(null);
    try {
      const atualizado = await fn();
      if (atualizado) { setAnimal(atualizado); tocar(); }
      else await carregar();
      aoTerminar();
    } catch (e) { setErroAcao(e instanceof RebanhoApiError ? e.message : e instanceof Error ? e.message : String(e)); }
    finally { setEmAcao(false); }
  };

  const excluirPesagemConfirmada = async () => {
    if (!excluindoPesagem) return;
    await executar(async () => { await excluirPesagem(excluindoPesagem.id); }, () => setExcluindoPesagem(null));
  };

  const categoriaRegra = animal.categoria ? categorias.find((c) => c.id === animal.categoria?.id) : undefined;
  const categoriaCalculadaRegra = animal.categoriaCalculada ? categorias.find((c) => c.id === animal.categoriaCalculada?.id) : undefined;
  const manualAberta = animal.categoriaOrigem === "MANUAL" ? animal.historicoCategoriasManuais.find((h) => h.ate == null) ?? null : null;
  const composicaoOrdenada = [...animal.composicao].sort((a, b) => b.fracao64 - a.fracao64);
  const somaComposicao = animal.composicao.reduce((total, item) => total + item.fracao64, 0);

  const identificacaoAnimal = [animal.brinco, animal.nome].filter(Boolean).join(" · ");
  const acoesDeBaixa = <>
    <Button danger onClick={() => { setAcoesAbertas(false); setDandoBaixa(true); }}>Dar baixa</Button>
    <Button danger onClick={() => { setAcoesAbertas(false); setExcluindoCadastro(true); }}>Excluir cadastro</Button>
  </>;
  const comandosAnimal = <>
                <Button secondary onClick={() => { setAcoesAbertas(false); setMovimentando(true); }}>Movimentar</Button>
                <Button secondary onClick={() => { setAcoesAbertas(false); setManejoDetalhe(true); }}>Desmama e castração</Button>
                {secaoAtiva !== "geral" && <Button secondary onClick={() => { setAcoesAbertas(false); setPesagemForm({ modo: "novo" }); }}>Registrar pesagem</Button>}
                <Button secondary onClick={() => { setAcoesAbertas(false); setDefinindoFiliacao(true); }}>Definir filiação</Button>
                <Button secondary onClick={() => { setAcoesAbertas(false); setMudandoDestino(true); }}>Mudar finalidade</Button>
                {animal.historicoLocalizacoes.length >= 2 && animal.historicoLocalizacoes.some(l => l.ate == null) && <Button secondary onClick={() => { setAcoesAbertas(false); setErroAcao(null); setDesfazendoLocalizacao(animal); }}>Desfazer última movimentação</Button>}
                {animal.historicoDestinos.length >= 2 && animal.historicoDestinos.some(l => l.ate == null) && <Button secondary onClick={() => { setAcoesAbertas(false); setErroAcao(null); setDesfazendoDestino(animal); }}>Desfazer última mudança</Button>}
                <Button secondary onClick={() => { setAcoesAbertas(false); setAlterandoCategoria(true); }}>Alterar categoria</Button>
                {animal.categoriaOrigem === "MANUAL" && <Button secondary onClick={() => { setAcoesAbertas(false); setErroAcao(null); setVoltandoAutomatico(true); }}>Voltar ao automático</Button>}
                {secaoAtiva !== "geral" && <Button secondary onClick={() => { setAcoesAbertas(false); setEditandoDados(true); }}>Editar dados</Button>}
                <Button secondary onClick={() => { setAcoesAbertas(false); setEditandoComposicao(true); }}>Editar composição</Button>
                <Button secondary onClick={() => { setAcoesAbertas(false); setBaixaHistorica({}); }}>Regularizar baixa histórica</Button>
                {secaoAtiva === "reproducao" ? <div className="repro-opcoes-risco">{acoesDeBaixa}</div> : acoesDeBaixa}
  </>;
  const acoesCabecalho = podeLancar && <div className="flex max-w-full flex-wrap gap-2 lg:max-w-[560px] lg:justify-end">
          {ativo ? <>
            {animal.identificacaoProvisoria && <Button secondary onClick={()=>setIdentificandoCria(true)}>Completar identificação</Button>}


            <div className="relative ficha-animal-menu">
              <button type="button" aria-expanded={acoesAbertas} id="acoes-animal-trigger" aria-controls={acoesAbertas ? "acoes-secundarias-animal" : undefined} onClick={() => setAcoesAbertas((abertas) => !abertas)} className={secaoAtiva === "reproducao" ? "repro-menu-principal" : "min-h-10 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-surface-2"}>Mais ações</button>
              {acoesAbertas && secaoAtiva !== "reproducao" && <div id="acoes-secundarias-animal" className="absolute right-0 z-20 mt-2 flex w-60 flex-col gap-2 rounded-lg border border-border bg-card p-3 shadow-lg">
                {comandosAnimal}
              </div>}
            </div>
          </> : <Button onClick={() => { setErroAcao(null); setEstornandoBaixa(true); }}>Estornar baixa</Button>}
        </div>;
  const contextoModais = secaoAtiva === "reproducao" ? identificacaoAnimal : undefined;
  return <ContextoModaisFicha.Provider value={contextoModais}><PaginaFinanceira>
    <nav aria-label="Navegação" className="pec-breadcrumb">{rotuloVoltar !== "Rebanho" && <><button type="button" onClick={() => navegarPara("/pecuaria/rebanho")}>Rebanho</button><span aria-hidden="true">/</span></>}<button type="button" onClick={onVoltar}>{rotuloVoltar}</button><span aria-hidden="true">/</span><span aria-current="page">{animal.brinco}</span>{new URLSearchParams(window.location.search).has("participacaoId") && new URLSearchParams(window.location.search).get("retorno")?.startsWith("/pecuaria/") && <a className="underline" href={new URLSearchParams(window.location.search).get("retorno")!} onClick={e => { if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); navegarPara(new URLSearchParams(window.location.search).get("retorno")!); } }}>Voltar ao protocolo</a>}</nav>
    {erro && <div className="mt-3"><ErrorBox erro={erro} /></div>}
    <article className="pec-ficha ficha-v4 ficha-animal-geral">
    <div className="ficha-animal-cabecalho">
      <img className="ficha-animal-ilustracao" src="/images/pecuaria/vaca.png" width={72} height={72} alt="Ilustração genérica de bovino" />
      <div className="ficha-animal-identidade">
        <h1 className="ficha-animal-identificacao"><span className="ficha-animal-brinco">{animal.brinco}</span>{animal.nome && <span className="ficha-animal-nome">{animal.nome}</span>}<span className="ficha-animal-lote">{animal.lote?.nome ?? "Sem lote"}</span></h1>
    <div className="ficha-status">
            {!ativo && <Pill tone="neutral">Baixado</Pill>}
            {animal.identificacaoProvisoria && <Pill tone="amber">Brinco pendente · cadastro provisório</Pill>}
            <StatusOperacionaisAnimal animalId={animal.id} propriedadeId={localizacaoAtual?.propriedade?.id??null} revisao={refreshToken}/>
            <SinaisClinicosAnimal situacao={animal.sexo === "F" ? situacaoReprodutiva : null} situacaoProdutiva={animal.sexo === "F" ? animal.contextoProdutivo?.situacaoProdutiva : null} carencia={carenciaResumo} />
          </div>
        {animal.categoriaOrigem === "MANUAL" && animal.categoriaCalculada?.id === animal.categoria?.id && <p className="mt-2 text-sm text-ink-3">O cálculo já concorda — pode voltar ao automático.</p>}
      </div>
      <div className="ficha-animal-acoes">{totalAlertas !== null && <button type="button" className="ficha-animal-alertas" aria-label={`${totalAlertas} ${totalAlertas === 1 ? "alerta" : "alertas"} — abrir aba Alertas`} aria-controls="ficha-painel-alertas" onClick={() => selecionarSecao("alertas")}><TriangleAlert size={17} aria-hidden="true"/><span>Alertas</span><span className="ficha-animal-alertas-contagem">{totalAlertas}</span></button>}{acoesCabecalho}{(!podeLancar || !ativo) && <Button secondary onClick={() => setManejoDetalhe(true)}>Desmama e castração</Button>}</div>
      {!ativo && animal.baixa && <div role="status" className="ficha-baixa-resumo">
        <ArchiveX size={18} aria-hidden="true" />
        <div><strong>Animal baixado · {rotuloTipoBaixa(animal.baixa.tipo)} em {formatarDataBR(animal.baixa.data)}</strong>
          <p><button type="button" onClick={() => selecionarSecao("historico")}>Ver histórico</button></p>
        </div>
      </div>}

    </div>
    <SubTabs ariaLabel="Seções da ficha" tabs={ABAS_FICHA.filter(([ancora]) => (ancora !== "bezerreiro" || !!bezerreiro.dados?.temHistorico) && (!["reproducao", "producao"].includes(ancora) || animal.sexo === "F")).map(([id, label]) => ({ id, label, icon: ICONES_FICHA[id] }))} active={secaoAtiva} onSelect={selecionarSecao} idDaAba={aba => `aba-${aba}`} idDoPainel={aba => `ficha-painel-${aba}`} />
    {secaoAtiva === "bezerreiro" && !bezerreiro.dados && <div className="p-5" role={bezerreiro.erro ? "alert" : "status"}>{bezerreiro.erro || "Consultando acompanhamento do bezerreiro…"}{bezerreiro.erro && <Button secondary onClick={bezerreiro.tentar}>Tentar novamente</Button>}</div>}
    {bezerreiro.dados?.temHistorico && sitioBezerreiro != null && <section id="ficha-painel-bezerreiro" role="tabpanel" aria-labelledby="aba-bezerreiro" hidden={secaoAtiva !== "bezerreiro"}>{<AcompanhamentoBezerreiro animalId={animal.id} sitio={sitioBezerreiro} podeLancar={podeLancar} revisao={refreshToken} embutido dadosIniciais={bezerreiro.dados}/>}</section>}
    <section id="ficha-painel-alertas" role="tabpanel" aria-labelledby="aba-alertas" hidden={secaoAtiva !== "alertas"}>{abasAbertas.has("alertas") && <AlertasAnimal animalId={animal.id} propriedadeId={propriedadeAlertas} podeLancar={podeLancar} revisao={refreshToken}/>}</section>
    <div id="ficha-painel-geral" role="tabpanel" aria-labelledby="aba-geral" hidden={secaoAtiva !== "geral"} className="ficha-geral">
      <SecaoGeralAnimal id="cadastro" icon={IdCard} titulo="Identificação" acao={podeLancar && ativo ? <Button secondary onClick={() => setEditandoDados(true)}>Editar dados</Button> : undefined}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <DadoFicha icon={Nfc} rotulo="Brinco eletrônico">{animal.brincoEletronico ?? "—"}</DadoFicha>
          <DadoFicha icon={Hash} rotulo="SISBOV">{animal.sisbov ?? "—"}</DadoFicha>
          <DadoFicha icon={animal.sexo === "F" ? Venus : Mars} rotulo="Sexo">{animal.sexo === "F" ? "Fêmea" : "Macho"}</DadoFicha>
          <DadoFicha icon={Home} rotulo="Origem">{animal.origem === "NASCIDO" ? "Nascido na propriedade" : animal.aquisicao && podeAcessarArea("financeiro")
            // Com vínculo à compra, "Comprado" abre a operação exata; sem acesso ao Financeiro, fica o texto.
            ? <><button type="button" onClick={() => navegarPara(linkOperacaoFinanceira(animal.aquisicao!.operacaoId))} className="break-words font-semibold text-mast hover:underline" aria-label={`Comprado · abrir a operação #${animal.aquisicao.numero}`}>Comprado</button>{animal.aquisicao.status === "CANCELADA" ? " (compra cancelada)" : ""}</>
            : <>Comprado{animal.aquisicao?.status === "CANCELADA" ? " (compra cancelada)" : ""}</>}</DadoFicha>
          {animal.devolucao && <DadoFicha icon={ArchiveX} rotulo="Devolvido na"><LinkOperacao id={animal.devolucao.operacaoId} numero={animal.devolucao.numero} /></DadoFicha>}
          <DadoFicha icon={CalendarDays} rotulo="Nascimento">{formatarDataBR(animal.dataNascimento)}{animal.nascimentoEstimado ? " (estimado)" : ""}</DadoFicha>
          <DadoFicha icon={CalendarDays} rotulo={animal.idadeNaBaixa ? "Idade na baixa" : "Idade"}>{formatarIdade(animal.idadeMeses)}</DadoFicha>
          <DadoFicha icon={LogIn} rotulo="Entrada">{formatarDataBR(animal.dataEntrada)}</DadoFicha>
          {animal.sexo === "F" && <DadoFicha icon={Baby} rotulo="Partos antes da entrada">{animal.partosAntesDaEntrada}</DadoFicha>}
          <DadoFicha icon={Target} rotulo="Finalidade">{rotuloAptidao(animal.aptidao)}</DadoFicha>
          <DadoFicha icon={GitBranch} rotulo="Papel reprodutivo">{animal.papelReprodutivoEstado === "CONFLITO" ? "Evidências conflitantes" : rotuloPapelReprodutivo(animal.papelReprodutivo)}</DadoFicha>


        </dl>
        {animal.observacao && <div className="mt-4 border-t border-border pt-4"><h3 className="text-sm font-semibold">Observações do cadastro</h3><p className="mt-2 break-words text-sm text-ink-2">{animal.observacao}</p></div>}
<div className="ficha-categoria-localizacao">
  <section aria-label="Categoria"><dl><DadoFicha icon={Target} rotulo="Categoria"><CategoriaPill categoria={animal.categoria} categoriaOrigem={animal.categoriaOrigem} categoriaCalculada={animal.categoriaCalculada}/></DadoFicha></dl><Button secondary onClick={() => setCategoriaDetalhe(true)}>Categoria</Button></section>
  <section aria-label="Localização atual"><dl><DadoFicha icon={MapPin} rotulo={ativo ? "Localização atual" : "Localização na baixa"}>{localizacaoAtual?.propriedade?.nome ?? "Sem sítio"} · {localizacaoAtual?.lote ? <LinkLote id={localizacaoAtual.lote.id} nome={localizacaoAtual.lote.nome}/> : "Sem lote"}</DadoFicha></dl><Button secondary onClick={() => setHistoricosDetalhe(true)}>Ver histórico</Button></section>
</div>

      </SecaoGeralAnimal>

      <SecaoGeralAnimal id="identificacao-genetica" icon={Dna} titulo="Filiação e composição racial">
        <div className="ficha-genetica">
          <section aria-label="Filiação">
            <header className="ficha-subcabecalho"><h3>Filiação</h3>{podeLancar && ativo && <button type="button" className="ficha-botao-contorno" onClick={() => setDefinindoFiliacao(true)}>Definir filiação</button>}</header>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><dt className="text-sm text-ink-3">Mãe</dt><dd className="mt-1 text-sm"><LadoFiliacao lado={animal.filiacao.mae} vazio="Não informada" /></dd></div>
          <div><dt className="text-sm text-ink-3">Pai</dt><dd className="mt-1 text-sm"><LadoFiliacao lado={animal.filiacao.pai} vazio="Não informado" /></dd></div>
        </dl>
        {animal.maternidadeRegistrada && <p className="mt-3 text-sm">
          {animal.maternidadeRegistrada.declarado ? "Maternidade informada" : "Matriz que pariu"} ·{" "}
          <button type="button" className="font-semibold text-mast underline" onClick={() => {
            const { matriz, registroId } = animal.maternidadeRegistrada!;
            const url = new URL(linkFichaAnimal(matriz.id), location.origin);
            url.searchParams.set("fatoId", registroId);
            navegarPara(url.pathname + url.search + "#reproducao");
          }}>{animal.maternidadeRegistrada.matriz.brinco} {animal.maternidadeRegistrada.matriz.nome}</button>
        </p>}
        {erroFilhos && <p role="alert">{erroFilhos}</p>}
        {animal.filhosCount > 0 && !filhos && !erroFilhos && <p role="status">Consultando filhos…</p>}
        {animal.filhosCount === 0 && <p className="mt-4 text-sm text-ink-3">Nenhum filho registrado.</p>}
        {filhos && filhos.length > 0 && <div className="mt-5 border-t border-border pt-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-3">{filhos.some(f => f.relacao) ? "Filhos e crias" : "Filhos"} ({filhos.length})</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {filhos.map((f) => <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => navegarPara(linkFichaAnimal(f.id))} className="break-words font-semibold text-mast hover:underline">{f.brinco}{f.nome ? ` — ${f.nome}` : ""}</button>
              <span className="text-sm text-ink-3">{f.sexo === "F" ? "Fêmea" : "Macho"} · {formatarDataBR(f.dataNascimento)} · {rotuloSituacao(f.situacao)}{f.relacao === "MATRIZ_QUE_PARIU" && " · vínculo com o parto"}</span>
            </li>)}
          </ul>
        </div>}
          </section>
          <section aria-label="Composição racial">
            <header className="ficha-subcabecalho"><h3>Composição racial</h3>{podeLancar && ativo && <button type="button" className="ficha-botao-contorno" onClick={() => setEditandoComposicao(true)}>Editar composição</button>}{podeLancar && ativo && (animal.filiacao.mae || animal.filiacao.pai) && <button type="button" disabled={calculandoSugestao} onClick={() => void calcularComposicaoPelosGenitores()} className="ficha-botao-contorno disabled:opacity-50">{calculandoSugestao ? "Calculando…" : "Calcular pelos genitores"}</button>}</header>
        {composicaoOrdenada.length ? <>
          <ul className="space-y-3.5 text-sm">{composicaoOrdenada.map((item) => <li key={item.racaId}>
            <div className="flex flex-wrap items-baseline justify-between gap-3"><span className="min-w-0 break-words">{item.nome} <span className="text-ink-3">({item.sigla})</span>{!item.racaAtiva && <span className="text-ink-3"> · inativa</span>}</span><span className="flex items-center gap-2"><strong className="shrink-0 tabular-nums">{fracaoReduzida(item.fracao64)}</strong><Pill tone={item.fracaoCalculada64 === item.fracao64 || item.origem === "CALCULADA" ? "blue" : "neutral"}>{item.fracaoCalculada64 > 0 && item.fracaoCalculada64 < item.fracao64 ? "Calculada + informada" : item.origem === "CALCULADA" ? "Calculada" : "Informada"}</Pill></span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><div className="h-full rounded-full bg-[var(--cafe)]" style={{ width: `${(item.fracao64 / 64) * 100}%` }} /></div>
          </li>)}</ul>
          {somaComposicao < 64 && <p className="mt-4 text-sm text-ink-3">Restante ({fracaoReduzida(64 - somaComposicao)}) sem raça informada.</p>}
        </> : <p className="text-sm text-ink-3">Sem composição racial informada.</p>}
          </section>
        </div>
      </SecaoGeralAnimal>
<SecaoGeralAnimal id="peso" icon={Scale} titulo="Peso" acao={podeLancar && ativo ? <Button onClick={() => setPesagemForm({ modo: "novo" })}><Plus size={17}/>Registrar pesagem</Button> : undefined}>
      <PesoEGanho
        animal={animal}
        periodo={periodoGmd}
        onPeriodoChange={setPeriodoGmd}
        podeLancar={podeLancar && ativo}
        onEditarPesagem={(pesagem) => setPesagemForm({ modo: "editar", pesagem })}
        onExcluirPesagem={(pesagem) => { setErroAcao(null); setExcluindoPesagem(pesagem); }}
      />
</SecaoGeralAnimal>
<SecaoGeralAnimal id="historico" icon={History} titulo="Histórico e auditoria" acao={<AlternarVisualizacaoConsulta {...visualHistorico} visual="Linha do tempo" rotulo="Visualização do histórico do animal"/>}>
<HistoricoAnimalVisual animal={animal} ativo={secaoAtiva === "geral"} revisao={refreshToken} modo={visualHistorico.modo}/>
{animal.sexo === "F" && <div className="mt-4">
  <Button secondary onClick={() => setDocumentosLeite(true)}>Consultar controles históricos de leite</Button>
  {documentosLeite && <ModalTerrano aberto titulo="Controles históricos de leite" icone={Archive} largura="ampla" onFechar={() => setDocumentosLeite(false)}>
    <ControlesDocumentaisAnimal key={animal.id} animalId={animal.id} propriedadeId={sitioAcaoProducao} recarregarToken={refreshToken} />
  </ModalTerrano>}
</div>}
{animal.historicoBaixas.length > 0 && <div className="mt-4"><Button secondary onClick={() => setBaixasDetalhe(true)}>Consultar baixa e autoria</Button></div>}
</SecaoGeralAnimal></div>
<ModalTerrano aberto={categoriaDetalhe} titulo="Categoria" icone={Tags} onFechar={() => setCategoriaDetalhe(false)} rodape={podeLancar && ativo && <><Button onClick={() => {setCategoriaDetalhe(false);setAlterandoCategoria(true);}}>Alterar categoria</Button>{animal.categoriaOrigem === "MANUAL" && <Button secondary onClick={() => {setCategoriaDetalhe(false);setVoltandoAutomatico(true);}}>Voltar ao automático</Button>}</>}><section aria-label="Regra de categoria" className="text-sm">
        <h3 className="mb-2 font-semibold">Regra de categoria</h3>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {animal.categoriaOrigem === "AUTOMATICA" && <span className="text-ink-3">Automática{categoriaRegra?.regra ? ` · ${categoriaRegra.regra}` : ""}</span>}
            {animal.categoriaOrigem === "SEM_CATEGORIA" && <span className="text-ink-3">Sem regra aplicável</span>}
            {manualAberta && <span className="text-ink-3">Manual desde {formatarDataBR(manualAberta.desde)} · {manualAberta.motivo}</span>}
          </div>
          {animal.categoriaOrigem === "MANUAL" && <p className="mt-2 text-sm text-ink-3">Pelas regras seria {animal.categoriaCalculada ? `${animal.categoriaCalculada.nome}${categoriaCalculadaRegra?.regra ? ` (${categoriaCalculadaRegra.regra})` : ""}` : "Sem categoria"}.</p>}
        </div>
        {animal.historicoCategoriasManuais.length > 0 && <>
          <h3 className="mt-5 text-sm font-semibold uppercase tracking-wider text-ink-3">Trocas manuais</h3>
          <div className="mt-2 overflow-x-auto"><TabelaFinanceira compacta rotulo="Histórico de categorias manuais" itens={animal.historicoCategoriasManuais} chaveDe={(h) => h.id} colunas={[
  { chave: "periodo", titulo: "Período", principal: true, celula: (h) => <>{formatarDataBR(h.desde)} – {h.ate ? formatarDataBR(h.ate) : "atual"}</> },
  { chave: "categoria", titulo: "Categoria", celula: (h) => <>{h.categoria.nome}</> },
  { chave: "motivo", titulo: "Motivo", celula: (h) => <>{h.motivo}</> },
  { chave: "motivodoence", titulo: "Motivo do encerramento", celula: (h) => <>{h.motivoEncerramento ?? "—"}</> },
]} /></div>
        </>}
      </section></ModalTerrano>
<ModalTerrano aberto={historicosDetalhe} titulo="Histórico de movimentações" icone={ArrowLeftRight} largura="ampla" onFechar={() => setHistoricosDetalhe(false)}><HistoricoMovimentacoes carregar={carregarMovimentacoes} mostrarDirecao podeLancar={podeLancar} recarregarToken={refreshToken} onAbrir={mov => setMovimentacaoAbertaId(mov.id)} onMudou={() => { void carregar(); }}/></ModalTerrano>
<ModalTerrano aberto={baixasDetalhe} titulo="Baixa e autoria" icone={Archive} largura="ampla" onFechar={() => setBaixasDetalhe(false)}><HistoricoBaixas historicoBaixas={animal.historicoBaixas} onRevisar={podeLancar ? baixa => { setBaixasDetalhe(false); setBaixaHistorica({ baixa }); } : undefined}/></ModalTerrano>
<ModalTerrano aberto={manejoDetalhe} titulo="Desmama e castração" contexto={identificacaoAnimal} icone={Scissors}
  rodape={podeLancar && localizacaoAtual?.propriedade?.id ? <div className="flex justify-end" ref={setAcoesManejo} /> : undefined}
  onFechar={() => setManejoDetalhe(false)}>
  <Suspense fallback={<EsqueletoFicha label="Carregando manejo" />}><ManejoAnimal emConsulta portalAcao={acoesManejo} identificacaoAnimal={identificacaoAnimal} animalId={animal.id} propriedadeId={localizacaoAtual?.propriedade?.id ?? null} localizacoes={animal.historicoLocalizacoes} baixaData={animal.baixa?.data ?? null} podeLancar={podeLancar} onSalvo={() => { void carregar(); }}/></Suspense></ModalTerrano>
      {animal.sexo === "F" && <section id="ficha-painel-producao" role="tabpanel" aria-labelledby="aba-producao" hidden={secaoAtiva !== "producao"}>
        {abasAbertas.has("producao") && <div id="producao-leite">
          <Suspense fallback={<EsqueletoFicha label="Carregando produção de leite" />}><HistoricoProdutivoLeite
            key={animal.id}
            animalId={animal.id}
            animalRotulo={[animal.brinco, animal.nome].filter(Boolean).join(" · ")}
            sitioConsulta={escopoProducao}
            sitioRotulo={localizacaoAtual?.propriedade?.id === sitioAcaoProducao ? localizacaoAtual.propriedade.nome : undefined}
            propriedadeId={sitioAcaoProducao}
            podeRegistrarAfericao={ativo && podeLancar}
            recarregarToken={refreshToken}
            lactacao={{ propriedadeId: sitioAcaoProducao, podeLancar, onMudou: () => { void carregar(); } }}
          /></Suspense>
        </div>}
      </section>}
      {animal.sexo==="F"&&<section id="ficha-painel-reproducao" role="tabpanel" aria-labelledby="aba-reproducao" hidden={secaoAtiva !== "reproducao"} className="scroll-mt-6">{abasAbertas.has("reproducao") && <Suspense fallback={<EsqueletoFicha label="Carregando reprodução" />}><ReproducaoIndividual
        menuFicha={acoesAbertas && ativo && podeLancar && secaoAtiva === "reproducao" ? {
          acoes: comandosAnimal, fechar: () => setAcoesAbertas(false)
        } : undefined}
        animalId={animal.id} identificacaoAnimal={identificacaoAnimal} propriedadeId={sitioConsulta ?? localizacaoAtual?.propriedade?.id ?? null} podeLancar={podeLancar} recarregarToken={refreshToken} onMudou={() => { void carregar(); }} /></Suspense>}</section>}
      <section id="ficha-painel-sanidade" role="tabpanel" aria-labelledby="aba-sanidade" hidden={secaoAtiva !== "sanidade"} className="scroll-mt-6">
      {abasAbertas.has("sanidade") && <Suspense fallback={<EsqueletoFicha label="Carregando sanidade" />}><SanidadeAnimal animalId={animal.id} propriedadeId={sitioConsulta ?? localizacaoAtual?.propriedade?.id ?? null} podeLancar={podeLancar} recarregarToken={refreshToken} onMudou={() => { void carregar(); }} /></Suspense>}
      </section>
      <section id="ficha-painel-nutricao" role="tabpanel" aria-labelledby="aba-nutricao" hidden={secaoAtiva !== "nutricao"} className="scroll-mt-6">
      {abasAbertas.has("nutricao") && <Suspense fallback={<EsqueletoFicha label="Carregando nutrição" />}><NutricaoAnimal animalId={animal.id} recarregarToken={refreshToken} /></Suspense>}

      </section>
    {identificandoCria && <IdentificarCria identificacaoAnimal={identificacaoAnimal} animalId={animal.id} propriedadeId={localizacaoAtual?.propriedade?.id??null} nomeInicial={animal.nome} onFechar={()=>setIdentificandoCria(false)} onSalvo={()=>{setIdentificandoCria(false);void carregar();}} />}
    </article>

    {editandoDados && <FormDadosAnimal animal={animal} onFechar={() => setEditandoDados(false)} onSalvo={async (atualizado) => { setAnimal(atualizado); tocar(); setEditandoDados(false); }} />}
    {editandoComposicao && catalogos && <FormComposicao animal={animal} racas={catalogos.racas} onFechar={() => setEditandoComposicao(false)} onSalvo={async () => { setEditandoComposicao(false); await carregar(); }} />}
    {definindoFiliacao && <FormFiliacao animal={animal} onFechar={() => setDefinindoFiliacao(false)} onSalvo={async (atualizado) => { setAnimal(atualizado); tocar(); setDefinindoFiliacao(false); }} />}
    {movimentando && catalogos && <FormMovimentar animais={[animal]} propriedades={catalogos.propriedades} lotes={catalogos.lotes} propriedadeInicial={animal.propriedade?.id} loteInicial={animal.lote?.id} onFechar={() => setMovimentando(false)} onSalvo={async (resultado) => { setMovimentando(false); await aoMovimentar(resultado); }} />}
    {mudandoDestino && <FormDestino animal={animal} onFechar={() => setMudandoDestino(false)} onSalvo={async (atualizado) => { setAnimal(atualizado); tocar(); setMudandoDestino(false); }} />}
    {alterandoCategoria && <FormAlterarCategoria
      animal={animal}
      categorias={categorias.filter((c) => c.ativo && c.sexo === animal.sexo && c.id !== animal.categoria?.id)}
      onFechar={() => setAlterandoCategoria(false)}
      onSalvo={async (atualizado) => { setAnimal(atualizado); tocar(); setAlterandoCategoria(false); }}
    />}
    {pesagemForm && <FormPesagem animalId={animal.id} pesagem={pesagemForm.modo === "editar" ? pesagemForm.pesagem : null} onFechar={() => setPesagemForm(null)} onSalvo={async () => { setPesagemForm(null); await carregar(); }} />}
    {baixaHistorica && catalogos && <FormBaixaHistorica animal={animal} baixa={baixaHistorica.baixa} motivos={catalogos.motivosBaixa} onFechar={() => setBaixaHistorica(null)} onSalvo={async () => { const ficha = await buscarFichaAnimal(animal.id, { periodoDias: periodoGmd }, sitioConsulta); setAnimal(ficha); tocar(); setBaixaHistorica(null); }} />}
    {dandoBaixa && catalogos && <FormBaixa animal={animal} motivos={catalogos.motivosBaixa} onFechar={() => setDandoBaixa(false)} onSalvo={async (atualizado) => { setAnimal(atualizado); tocar(); setDandoBaixa(false); }} />}

    {voltandoAutomatico && <ModalMotivo titulo="Voltar ao automático" eyebrow={identificacaoAnimal} resumo={<ImpactoCategoria animal={animal}/>} icone={Tags} risco={false} impacto={<p>O animal passa a ser {animal.categoriaCalculada?.nome ?? "Sem categoria"} pelo cálculo.</p>} labelConfirmar="Voltar ao automático" confirmando={emAcao} erro={erroAcao} onFechar={() => setVoltandoAutomatico(false)} onConfirmar={(motivo) => { void executar(() => removerCategoriaManual(animal.id, { motivo }), () => setVoltandoAutomatico(false)); }} />}
    {estornandoBaixa && <ModalMotivo titulo="Estornar baixa" eyebrow={identificacaoAnimal} resumo={<BaixaOriginal baixa={animal.baixa}/>}
      impacto={<p>O animal voltará ao cadastro ativo.</p>} labelMotivo="Motivo do estorno" labelConfirmar="Estornar baixa" confirmando={emAcao} erro={erroAcao} onFechar={() => setEstornandoBaixa(false)} onConfirmar={(motivo) => { void executar(() => estornarBaixaAnimal(animal.id, { motivo }), () => setEstornandoBaixa(false)); }} />}
    {excluindoCadastro && <ModalMotivo titulo="Excluir cadastro" eyebrow={identificacaoAnimal} impacto={<p>O animal receberá uma baixa do tipo "Cadastro indevido" e deixará de contar como ativo. Esta ação pode ser estornada depois, reabrindo o cadastro.</p>} labelConfirmar="Excluir cadastro" confirmando={emAcao} erro={erroAcao} onFechar={() => setExcluindoCadastro(false)} onConfirmar={(motivo) => { void executar(() => darBaixaAnimal(animal.id, { data: hoje(), tipo: "CADASTRO_INDEVIDO", motivoId: null, observacao: motivo }), () => setExcluindoCadastro(false)); }} />}

    <ConfirmDialog open={desfazendoLocalizacao?.id === animal.id} contexto={identificacaoAnimal} focoInicial="cancelar" title="Desfazer última movimentação?" message={<div className="grid gap-3 text-foreground">
      {erroAcao && <p role="alert" className="text-destructive">{erroAcao}</p>}
      <ImpactoMovimentacao animal={desfazendoLocalizacao ?? animal} />
      <p>A localização atual será removida e a anterior será reaberta.</p>
    </div>} confirmLabel="Desfazer movimentação" cancelLabel="Cancelar" tone="danger" processando={emAcao} onCancel={() => setDesfazendoLocalizacao(null)} onConfirm={() => {
      const linha = desfazendoLocalizacao?.historicoLocalizacoes.find(l => l.ate == null);
      if (linha && desfazendoLocalizacao?.id === animal.id)
        void executar(() => desfazerLocalizacaoAnimal(animal.id, linha.id), () => setDesfazendoLocalizacao(null));
     }} />
    <ConfirmDialog open={desfazendoDestino?.id === animal.id} contexto={identificacaoAnimal} focoInicial="cancelar" title="Desfazer última mudança de finalidade?" message={<div className="grid gap-3 text-foreground">
      {erroAcao && <p role="alert" className="text-destructive">{erroAcao}</p>}
      <ImpactoFinalidade animal={desfazendoDestino ?? animal} />
      <p>A finalidade atual será removida e a anterior será reaberta.{animal.sexo === "F" && " Se houve mudança de papel reprodutivo vinculada a esse registro, ela também será desfeita."}</p>
    </div>} confirmLabel="Desfazer mudança" cancelLabel="Cancelar" tone="danger" processando={emAcao} onCancel={() => setDesfazendoDestino(null)} onConfirm={() => {
      const linha = desfazendoDestino?.historicoDestinos.find(l => l.ate == null);
      if (linha && desfazendoDestino?.id === animal.id)
        void executar(() => desfazerDestinoAnimal(animal.id, linha.id), () => setDesfazendoDestino(null));
     }} />
    <ConfirmDialog open={!!excluindoPesagem} title="Excluir pesagem?" message={<>{erroAcao && <p className="mb-2 text-destructive">{erroAcao}</p>}<p>Esta pesagem será removida permanentemente do histórico do animal.</p></>} confirmLabel="Excluir pesagem" cancelLabel="Manter" tone="danger" processando={emAcao} onCancel={() => setExcluindoPesagem(null)} onConfirm={() => { void excluirPesagemConfirmada(); }} />

    {movimentacaoAbertaId && <DetalheMovimentacao id={movimentacaoAbertaId} podeLancar={podeLancar} onFechar={() => setMovimentacaoAbertaId(null)} onMudou={() => { void carregar(); }} />}

    <ConfirmDialog
      open={sugestaoComposicao != null}
      title="Aplicar composição calculada?"
      message={sugestaoComposicao ? <p>Composição calculada pelos genitores: <strong>{sugestaoComposicao.rotulo}</strong></p> : ""}
      confirmLabel="Aplicar composição"
      cancelLabel="Cancelar"
      tone="neutral"
      processando={aplicandoSugestao}
      onConfirm={() => { void aplicarComposicaoSugerida(); }}
      onCancel={() => setSugestaoComposicao(null)}
    />
  </PaginaFinanceira></ContextoModaisFicha.Provider>;
}
