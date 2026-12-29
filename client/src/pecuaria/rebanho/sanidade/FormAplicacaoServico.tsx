import { recusaConfirmada, AVISO_ENVIO_PENDENTE, reciboCompleto } from "./recibo-coletivo";
import { CarenciasAplicacao } from "./CarenciasAplicacao";
import { editarAplicacoes, invalidarCiencias, padroesMedicamento, quantidadeValida, trocarProdutoComum, unidadeDaCompra, type AjustesAplicacao, type ValoresAplicacao } from "./aplicacaoColetiva";
import { useAplicacaoColetiva } from "./useAplicacaoColetiva";
import { PlanilhaManejo } from "../manejo/PlanilhaManejo";
import type { ItemRevisaoManejo } from "../manejo/RevisaoManejo";
import { revisarAplicacoes } from "./revisaoAplicacoes";
import { PaginaColetivoSanitario } from "./PaginaColetivoSanitario";
import { SeletorProdutoLocal } from "../../../estoque/SeletorProdutoLocal";
import { useConferenciaImpactos } from "./ConferenciaImpactos";
import { CampoResponsavel, responsavelDoRegistro, responsavelIncompleto, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import type { EntradaImpacto } from "./impactos-api";
import { ListaRascunho } from "../protocolos/ListaRascunho";
import { SelectCampo } from "@/financeiro/SelectCampo";
import type { Categoria } from "../../../financeiro/novo-api";
import { type ComponentProps, type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button, hoje } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { DatePicker } from "../../../components/DatePicker";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { listarComprasDiretas, listarServicos, listarTiposAplicacao, reqSanidade, type AplicacaoInput, type CompraDireta, type EstadoPrazo, type ServicoSanitario, type TipoAplicacao } from "./api";
import { Check, CircleAlert, ClipboardCheck, Syringe } from "lucide-react";
import { listarPartidasNutricionais, type PartidaNutricional } from "../nutricao/api";
import { buscarFichaAnimal } from "../api";
import type { AnimalFicha } from "../types";
import { listarCategorias, listarProdutos, type ProdutoDTO } from "../../../estoque/api";
import { SeletorProdutoCatalogo, type ProdutoEscolhido } from "../../../estoque/SeletorProdutoCatalogo";
import { UNIDADES, UNIDADES_ORDENADAS, type UnidadeMedida } from "../../../lib/unidades";
import { ConferenciaExecucao, type PreviaExecucao } from "./PreviaExecucao";
import { AjusteIndividualAplicacao, type AjusteEtapaAplicacao } from "./AjusteIndividualAplicacao";
import { dataHoraISO, inputHorarioIatf } from "../reproducao/CampoDataIatf";
import { dataSanitaria, unidadeSanitaria } from "./rotulos";
import { EsqueletoLinhas } from "../../../components/Esqueleto";

export type TarefaAplicacao = { id: string; produtoId: string; tipoAplicacaoId: string; dose: string; unidade: string; previstaPara?: string; via?: string; protocoloNome?: string; protocoloVersao?: number; animalId?: string };
type RevisaoAplicacoes = { chave: string; entradas: AplicacaoInput[]; itens: ItemRevisaoManejo[] };
export function FormAplicacaoServico({ contextoColetivo, onRetirar, camada, identificacaoPreparo, preparoGuardado, animalId, propriedadeId, propriedadeFixa = false, onSalvo, onFechar, tarefa, tarefas, animais, onRegistrar, dataInicial, momentoIatf, conteudoExtra, parametrosIniciais, onConferirConjunto, rotuloSubmeter, aoEditarExecucao, inline = false }: {
  animalId: string; propriedadeId: number; onSalvo: (id?: string, propriedadeIdFato?: number) => void; onFechar: () => void;
  /** O Bezerreiro registra apenas no sítio em que o animal foi selecionado. */
  propriedadeFixa?: boolean;
  /** Coordena registro atômico a partir de uma visita ou tarefa reprodutiva. */
  dataInicial?: string;
  /** Data/hora já escolhida na execução IATF; não solicitar uma segunda hora. */
  momentoIatf?: string;
  conteudoExtra?: ReactNode;
  onRegistrar?: (input: AplicacaoInput) => Promise<void>;
  onConferirConjunto?: (itens: Array<AplicacaoInput & { desvio?: { motivo: string } }>) => Promise<void>;
  rotuloSubmeter?: string;
  identificacaoPreparo?: string;
  preparoGuardado?: AplicacaoInput;
  aoEditarExecucao?: () => void;
  parametrosIniciais?: { produtoId: string; dose: string; unidade: string; via?: string; tipoAplicacaoId?: string };
  inline?: boolean;
  camada?: "sobreDetalhe";
  contextoColetivo?: string;
  onRetirar?: (id: string) => void;
  tarefa?: TarefaAplicacao;
  tarefas?: TarefaAplicacao[];
  animais?: Array<{ id: string; brinco: string; nome?: string | null; propriedadeId: number | null }>;
}) {
  const impactos = useConferenciaImpactos();
  const anterior = preparoGuardado?.animalId === animalId && preparoGuardado.propriedadeId === propriedadeId && onConferirConjunto ? preparoGuardado : undefined;
  const loteInicial = useRef(anterior?.partidaId);
  const [ficha, setFicha] = useState<AnimalFicha | null>();
  const [tentativaFicha, setTentativaFicha] = useState(0);
  useEffect(() => {
    let vivo = true;
    setFicha(undefined);
    if (animais?.length) return;
    buscarFichaAnimal(animalId, undefined, propriedadeId).then(a => {
      if (!vivo) return;
      setFicha(a);
      if (a.baixa && momentoIatf === undefined) setData(a.baixa.data.slice(0, 10));
    }).catch(() => { if (vivo) setFicha(null); });
    return () => { vivo = false; };
  }, [animalId, animais?.length, propriedadeId, tentativaFicha]);
  const aguardarFicha = propriedadeFixa && !ficha;
  const [envioPendente, setEnvioPendente] = useState<string>();
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [alterouProduto, setAlterouProduto] = useState(false);
  const [desvio, setDesvio] = useState(false);
  const [motivoDesvio, setMotivoDesvio] = useState("");
  const [previaExecucao, setPreviaExecucao] = useState<PreviaExecucao | null>(null);
  const [revisao, setRevisao] = useState<RevisaoAplicacoes>();
  const [conferindoEtapa, setConferindo] = useState(false);
  const conferindo = contextoColetivo ? !!revisao : conferindoEtapa;
  const [ajustes, setAjustes] = useState<AjustesAplicacao>({});
  const tipoManual = useRef(false);
  const [quantidades, setQuantidades] = useState<Record<string, string>>({});
  const [ajustesEtapa, setAjustesEtapa] = useState<Record<string, Partial<AplicacaoInput> & { motivoDesvio?: string }>>({});
  const [servicos, setServicos] = useState<ServicoSanitario[]>([]);
  const [tipos, setTipos] = useState<TipoAplicacao[]>([]);
  const [produtos, setProdutos] = useState<ProdutoDTO[]>([]);
  const [compras, setCompras] = useState<CompraDireta[]>([]);
  const [partidas, setPartidas] = useState<PartidaNutricional[]>([]);
  const [tipoId, setTipoId] = useState(tarefa?.tipoAplicacaoId ?? anterior?.tipoAplicacaoId ?? parametrosIniciais?.tipoAplicacaoId ?? "");
  const [origem, setOrigem] = useState<AplicacaoInput["origemInsumo"]>(anterior?.origemInsumo ?? "BAIXA_ESTOQUE");
  const [servicoId, setServicoId] = useState("");
  const [produtoId, setProdutoId] = useState(anterior ? anterior.produtoId ?? "" : tarefa?.produtoId ?? parametrosIniciais?.produtoId ?? "");
  const [compraId, setCompraId] = useState("");
  /** Item do catálogo escolhido no seletor (só no insumo incluso no serviço): adotado como produto ao confirmar. */
  const [catalogoSel, setCatalogoSel] = useState<Extract<ProdutoEscolhido, { tipo: "catalogo" }> | null>(null);
  /** Categoria de adoção, obrigatória só quando o item do catálogo não traz categoria sugerida. */
  const [categoriaAdocao, setCategoriaAdocao] = useState("");
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [erroCategorias, setErroCategorias] = useState<string | null>(null);
  const [conflitoCatalogo, setConflitoCatalogo] = useState<{ id: string; nome: string } | null>(null);
  const [cienciaValidadeDesconhecida, setCienciaValidadeDesconhecida] = useState(false);
  const [cienciaVencida, setCienciaVencida] = useState(false);
  const [motivoVencida, setMotivoVencida] = useState("");
  const [partidaId, setPartidaId] = useState("");
  useEffect(() => { setCienciaVencida(false); setMotivoVencida(""); }, [partidaId]);
  const [data, setData] = useState(dataInicial ?? tarefa?.previstaPara?.slice(0, 10) ?? hoje());
  const [hora, setHora] = useState(() => !momentoIatf || momentoIatf.length === 10 ? ""
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(momentoIatf) ? momentoIatf.slice(11, 16)
      : inputHorarioIatf(momentoIatf).slice(11, 16));
  useEffect(() => {
    if (momentoIatf === undefined) return;
    const valor= /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(momentoIatf) || momentoIatf.length===10 ? momentoIatf : inputHorarioIatf(momentoIatf);
    setData(valor.slice(0,10));setHora(valor.includes("T")?valor.slice(11,16):"");
  },[momentoIatf]);
  useEffect(() => { setCienciaVencida(false); setMotivoVencida(""); setCienciaValidadeDesconhecida(false); }, [data, hora]);
  useEffect(() => { if (contextoColetivo) setAjustes(a => invalidarCiencias(a, "data")); }, [data]);
  useEffect(() => { if (contextoColetivo) setAjustes(a => invalidarCiencias(a, "hora")); }, [hora]);
  useEffect(() => { if (contextoColetivo) setAjustes(a => invalidarCiencias(a, "partidaId")); }, [partidaId]);
  const [nome, setNome] = useState(anterior?.produtoId ? "" : anterior?.nomeProdutoAplicado ?? "");
  const [dose, setDose] = useState(anterior?.dose ?? tarefa?.dose ?? parametrosIniciais?.dose ?? "");
  const [unidade, setUnidade] = useState(anterior?.unidadeDose ?? tarefa?.unidade ?? parametrosIniciais?.unidade ?? "ML");
  const [responsavel, setResponsavel] = useState<Responsavel>(() => responsavelDoRegistro(anterior ?? {}));
  const [via, setVia] = useState(anterior ? anterior.via ?? "" : tarefa?.via ?? parametrosIniciais?.via ?? "");
  const [ocorrenciaId, setOcorrenciaId] = useState("");
  const [ocorrencias, setOcorrencias] = useState<{ id: string; inicio: string; doenca: { nome: string } }[]>([]);
  useEffect(() => { let vivo = true; setOcorrencias([]); setOcorrenciaId(""); if (animais?.length) return; reqSanidade<{ id: string; inicio: string; doenca: { nome: string } }[]>(`/ocorrencias?animalId=${animalId}&situacao=VALIDO`, undefined, propriedadeId).then((v) => { if (vivo) setOcorrencias(v); }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, [animalId, animais, propriedadeId]);
  const [justificativa, setJustificativa] = useState(anterior?.justificativaSemOrigem ?? "");
  const [estadoLeite, setEstadoLeite] = useState<EstadoPrazo>(anterior?.estadoCarenciaLeite ?? "NAO_INFORMADO");
  const [estadoCarne, setEstadoCarne] = useState<EstadoPrazo>(anterior?.estadoCarenciaCarne ?? "NAO_INFORMADO");
  const [leite, setLeite] = useState(anterior?.carenciaLeiteHoras?.toString() ?? "");
  const [carne, setCarne] = useState(anterior?.carenciaCarneHoras?.toString() ?? "");
  const [motivoCarne, setMotivoCarne] = useState(anterior?.justificativaCarenciaCarne ?? "");
  const [partida, setPartida] = useState(anterior?.partidaCodigo ?? "");
  const [validade, setValidade] = useState(anterior?.partidaValidade ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [errosApi, setErrosApi] = useState<Record<string, string>>({});
  const formulario = useRef<HTMLFormElement>(null);
  const [erroCadastros, setErroCadastros] = useState(false);
  const [consultaCadastros, setConsultaCadastros] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setChave(crypto.randomUUID()); setPreviaExecucao(null); }, [tipoId, origem, servicoId, produtoId, catalogoSel?.produtoCatalogoId, categoriaAdocao, compraId, partidaId, data, hora, nome, dose, unidade, responsavel, via, ocorrenciaId, justificativa, estadoLeite, estadoCarne, leite, carne, motivoCarne, partida, validade, cienciaValidadeDesconhecida, cienciaVencida, motivoVencida, quantidades, ajustes, motivoDesvio, desvio]);
  const emCurso = useRef(false);
  const localDoFato = ficha?.historicoLocalizacoes?.find((l) => l.propriedade && l.desde.slice(0, 10) <= data && (l.ate == null || l.ate.slice(0, 10) > data || (ficha.baixa?.data.slice(0, 10) === data && l.ate.slice(0, 10) === data)));
  const sitioDoFato = propriedadeFixa || animais?.length ? propriedadeId : localDoFato?.propriedade?.id ?? propriedadeId;
  const produto = produtos.find((p) => p.id === produtoId);
  const catalogo = origem === "INCLUSO_SERVICO" ? catalogoSel : null;
  const precisaCategoria = !!catalogo && !catalogo.categoriaSugeridaId;
  const comum: ValoresAplicacao = {
    data, hora, tipoId, origem, nome, dose, unidade, via, servicoId, justificativa,
    medicamento: origem === "COMPRA_CONSUMO_DIRETO" ? compraId : catalogo?.produtoCatalogoId ?? produtoId,
    responsavel: responsavel.tipo === "usuario" ? String(responsavel.id) : responsavel.tipo === "externo" ? "externo" : "",
    externo: responsavel.tipo === "externo" ? responsavel.nome : "",
    estadoLeite, estadoCarne, leite, carne, motivoCarne, partidaId, partida, validade,
    ciencia: cienciaVencida ? "vencida" : cienciaValidadeDesconhecida ? "desconhecida" : "", motivoVencida,
  };
  const grade = useAplicacaoColetiva({
    animais: contextoColetivo ? animais : undefined, propriedadeId, comum, ajustes,
    produtos, tipos, compras, servicos, partidas, errosApi,
    catalogo: catalogo ? { id: catalogo.produtoCatalogoId, nome: catalogo.nomeCompleto, unidade: catalogo.unidadeSugerida,
      categoriaId: catalogo.categoriaSugeridaId ?? categoriaAdocao } : undefined,
  });
  const errosCampos = contextoColetivo ? { ...grade.errosTopo, ...errosApi } : errosApi;
  useEffect(() => {
    const campo = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled), .pm-alerta-erro');
    if (!campo) return;
    let ancestral = campo.parentElement;
    while (ancestral) { if (ancestral instanceof HTMLDetailsElement) ancestral.open = true; ancestral = ancestral.parentElement; }
    campo.scrollIntoView?.({ block: "center", behavior: "smooth" });
    campo.focus();
  }, [errosApi]);
  // Tarefa, visita, IATF e execução de protocolo não aceitam item do catálogo (contratos estritos): só Meus produtos.
  const somenteMeus = !!tarefa || !!tarefas?.length || !!onRegistrar || !!onConferirConjunto || momentoIatf !== undefined;
  useEffect(() => {
    if (!precisaCategoria) return;
    let vivo = true; setErroCategorias(null);
    listarCategorias().then((c) => { if (vivo) setCategorias(c); }).catch((e: unknown) => { if (vivo) setErroCategorias(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [precisaCategoria, catalogo?.produtoCatalogoId]);
  const categoriasAdocao = [...categorias].filter((c) => c.ativo).sort((a, b) => Number(!!b.usoSanitario) - Number(!!a.usoSanitario) || a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
  const nomeAplicado = origem === "COMPRA_CONSUMO_DIRETO" ? compras.find((c) => c.id === compraId)?.produto.nome ?? "" : produto?.nome ?? catalogo?.nomeCompleto ?? nome;
  const unidadeReferencia = produto?.unidade ?? catalogo?.unidadeSugerida;
  const unidadesCompativeis = unidadeReferencia ? UNIDADES_ORDENADAS.filter((u) => UNIDADES[u].base === UNIDADES[unidadeReferencia].base) : UNIDADES_ORDENADAS;
  const partidaSugerida = partidas.filter((p) => Number(p.saldo) > 0 && p.validade && p.validade.slice(0, 10) >= data)
    .sort((a, b) => (a.validade ?? "").localeCompare(b.validade ?? ""))[0];
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErroCadastros(false);
    setServicos([]); setCompras([]); setServicoId(""); setCompraId("");
    Promise.all([listarServicos(sitioDoFato), listarTiposAplicacao(sitioDoFato), listarProdutos({ ativo: true }, sitioDoFato), listarComprasDiretas(sitioDoFato)])
      .then(([s, t, p, c]) => {
        if (!vivo) return;
        const produtoValido = (id: string) => p.some(v => v.id === id && v.ativo !== false && v.usoSanitario);
        setServicos(s);
        setTipos(t.filter(v => v.ativo));
        setProdutos(p);
        setCompras(c);
        setTipoId(id => t.some(v => v.id === id && v.ativo) ? id : "");
        setProdutoId(id => produtoValido(id) ? id : "");
        if (anterior && anterior.propriedadeId === sitioDoFato) {
          setServicoId(s.find(v => v.id === anterior.operacaoServicoId)?.id ?? "");
          setCompraId(c.find(v => v.id === anterior.itemCompraDiretaId)?.id ?? "");
          if (anterior.produtoId && !produtoValido(anterior.produtoId)) {
            setErro("O medicamento guardado está indisponível. Confira a origem e escolha o medicamento novamente.");
          }
        }
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        if (anterior || contextoColetivo) setErroCadastros(true);
        else setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [sitioDoFato, consultaCadastros]);
  useEffect(() => {
    let vivo = true; setPartidas([]); setPartidaId(""); setCienciaValidadeDesconhecida(false);
    if (produto?.rastrearPartidas && origem === "BAIXA_ESTOQUE") listarPartidasNutricionais(produto.id, sitioDoFato).then((p) => { if (vivo) {
      setPartidas(p);
      if (produto.id === anterior?.produtoId && sitioDoFato === anterior.propriedadeId) {
        setPartidaId(p.find(lote => lote.id === loteInicial.current)?.id ?? "");
        loteInicial.current = undefined;
      }
    } }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [produto?.id, produto?.rastrearPartidas, origem, sitioDoFato]);
  function limparProduto(trocaOrigem = false) {
    loteInicial.current = undefined;
    if (contextoColetivo) {
      if (!tipoManual.current) setTipoId("");
      if (trocaOrigem || produtoId || catalogo || nome.trim()) {
        setDose("");
        setAjustes(atuais => trocarProdutoComum(atuais, trocaOrigem, servicoId));
      }
    }
    setProdutoId(""); setCatalogoSel(null); setCategoriaAdocao(""); setConflitoCatalogo(null); setNome(""); setVia(""); setLeite(""); setCarne(""); setUnidade("ML");
    setEstadoLeite("NAO_INFORMADO"); setEstadoCarne("NAO_INFORMADO"); setMotivoCarne("");
    setPartidaId(""); setPartida(""); setValidade(""); setCienciaValidadeDesconhecida(false); setCienciaVencida(false); setMotivoVencida("");
    if (tarefa && !desvio) { setProdutoId(tarefa.produtoId); setUnidade(tarefa.unidade); setVia(tarefa.via ?? ""); }
  }
  /** Item do catálogo preenche a aplicação como um produto: unidade sugerida, sem diálogo; carência segue "não informada". */
  function selecionarCatalogo(item: Extract<ProdutoEscolhido, { tipo: "catalogo" }>) { limparProduto(); setCatalogoSel(item); setUnidade(item.unidadeSugerida); }
  function usarProdutoExistente(existente: { id: string; nome: string }) { selecionarProduto(existente.id); }
  function escolherNoSeletor(escolha: ProdutoEscolhido | null) {
    setAlterouProduto(true);
    if (!escolha) limparProduto();
    else if (escolha.tipo === "catalogo") selecionarCatalogo(escolha);
    else { if (escolha.produto && !produtos.some(p => p.id === escolha.produtoId)) setProdutos(atuais => [...atuais, escolha.produto!]); selecionarProduto(escolha.produtoId, escolha.produto); }
  }
  function selecionarProduto(id: string, selecionado?: ProdutoDTO) {
    setAlterouProduto(true);
    if (contextoColetivo && id && id === produtoId && origem !== "COMPRA_CONSUMO_DIRETO") return;
    limparProduto();
    setProdutoId(id);
    const p = produtos.find(v => v.id === id) ?? selecionado;
    if (!p) return;
    const padroes = padroesMedicamento(p);
    setUnidade(padroes.unidade); setVia(padroes.via);
    setLeite(padroes.leite); setCarne(padroes.carne);
    setEstadoLeite(padroes.estadoLeite); setEstadoCarne(padroes.estadoCarne);
    const tipo = p.perfilSanitario?.tipoAplicacaoId;
    if (contextoColetivo && !tipoManual.current && tipo && tipos.some(t => t.id === tipo)) setTipoId(tipo);
  }
  function erroDaApi(falha: unknown) {
    const mensagem = falha instanceof Error ? falha.message : String(falha);
    if (falha instanceof Error && "produtoExistente" in falha && falha.produtoExistente) setConflitoCatalogo(falha.produtoExistente as { id: string; nome: string });
    const campo = falha instanceof Error && "campo" in falha && typeof falha.campo === "string" ? falha.campo : "";
    const partes = /^itens\.(\d+)\.(.+)$/.exec(campo);
    const atributo = partes?.[2] ?? campo;
    const animal = partes && animais?.[Number(partes[1])];
    const ids: Record<string, string> = { tipoAplicacaoId: "san-tipo", origemInsumo: "san-origem", nomeProdutoAplicado: origem === "BAIXA_ESTOQUE" ? "san-produto" : origem === "COMPRA_CONSUMO_DIRETO" ? "san-compra" : produtoId || catalogo ? "san-produto" : "san-nome", produtoCatalogoId: "san-produto", categoriaId: precisaCategoria ? "san-categoria-adocao" : "san-produto", produtoId: origem === "COMPRA_CONSUMO_DIRETO" ? "san-compra" : "san-produto", operacaoServicoId: "san-servico", itemCompraDiretaId: "san-compra", partidaId: "san-lote", dose: animal ? `san-dose-${animal.id}` : "san-dose", unidadeDose: "san-unidade", data: "san-data", aplicadaEm: "san-hora", propriedadeId: "san-data", animalId: animal ? `san-dose-${animal.id}` : "san-data", justificativaSemOrigem: "san-justificativa", cienciaValidadeDesconhecida: "san-ciencia", documentacaoExcepcional: "san-vencida", motivoDocumentacaoExcepcional: "san-motivo-vencida", carenciaLeiteHoras: "san-prazo-0", carenciaCarneHoras: "san-prazo-1", justificativaCarenciaCarne: "san-motivo-carne", ocorrenciaId: "ap-ocorrencia" };
    Object.assign(ids, { estadoCarenciaLeite: "san-estado-0", estadoCarenciaCarne: "san-estado-1", carenciaLeiteHoras: estadoLeite === "INFORMADO" ? "san-prazo-0" : "san-estado-0", carenciaCarneHoras: estadoCarne === "INFORMADO" ? "san-prazo-1" : "san-estado-1", partidaCodigo: "san-codigo", partidaValidade: "san-validade", responsavel: "san-responsavel", via: "san-via", tarefaId: "san-tipo" });
    const mensagemLocalizada = animal ? `${animal.brinco}: ${mensagem}` : mensagem;
    setErro(mensagemLocalizada);
    if (contextoColetivo && animal) setErrosApi({ ["san-linha-" + animal.id]: mensagemLocalizada });
    else setErrosApi(ids[atributo] ? { [ids[atributo]]: mensagemLocalizada } : {});
  }
  async function conferirImpactosAplicacoes(entradas: AplicacaoInput[], reutilizar = false) {
    const confirmacoes = await impactos.conferir(
      entradas.map((i): EntradaImpacto => ({ origem: "PROCEDIMENTO", animalId: i.animalId, propriedadeId: i.propriedadeId, data: i.data, tipoAplicacaoId: i.tipoAplicacaoId })),
      Object.fromEntries(animais?.map(a => [a.id, a.brinco]) ?? [[animalId, ficha?.brinco ?? "Animal selecionado"]]),
      reutilizar ? JSON.stringify(entradas) : undefined,
    );
    if (!confirmacoes) return false;
    entradas.forEach((item, indice) => { item.impacto = confirmacoes[indice]; });
    return true;
  }
  function validarDados() {
    if (erroCadastros || aguardarFicha) return false;
    if (carregando) { setErro("Aguarde a consulta dos cadastros antes de confirmar."); return false; }
    if (contextoColetivo) {
      setErrosApi({});
      if (!grade.validar()) {
        setErro("Confira os campos indicados antes de confirmar a aplicação.");
        return false;
      }
      return true;
    }
    const erros: Record<string, string> = {};
    if (identificacaoPreparo && responsavelIncompleto(responsavel)) { setErro("Informe o nome do responsável de fora da fazenda."); return false; }
    if (!tipoId) erros["san-tipo"] = "Selecione o tipo de aplicação.";
    if (origem === "BAIXA_ESTOQUE" && !produtoId) erros["san-produto"] = "Selecione o medicamento do estoque.";
    if (origem === "COMPRA_CONSUMO_DIRETO" && !compraId) erros["san-compra"] = "Selecione o item da compra.";
    if ((origem === "SEM_ORIGEM_JUSTIFICADA" || origem === "INCLUSO_SERVICO" && !produtoId && !catalogo) && !nomeAplicado.trim()) erros["san-nome"] = "Informe o medicamento utilizado.";
    if (precisaCategoria && !categoriaAdocao) erros["san-categoria-adocao"] = "Selecione a categoria do produto novo.";
    if (origem === "INCLUSO_SERVICO" && !servicoId) erros["san-servico"] = "Selecione o Serviço que incluiu o medicamento.";
    if (origem === "SEM_ORIGEM_JUSTIFICADA" && !justificativa.trim()) erros["san-justificativa"] = "Explique a origem não localizada.";
    if (origem === "BAIXA_ESTOQUE" && produto?.rastrearPartidas && !partidaId) erros["san-lote"] = "Selecione o lote de estoque.";
    const lote = partidas.find((p) => p.id === partidaId);
    if (origem === "BAIXA_ESTOQUE" && lote?.validade === null && !cienciaValidadeDesconhecida) erros["san-ciencia"] = "Confirme a ciência da validade não informada.";
    if (origem === "BAIXA_ESTOQUE" && lote?.validade && lote.validade.slice(0, 10) < data) {
      if (!cienciaVencida) erros["san-vencida"] = "Confirme que o fato já ocorreu.";
      if (motivoVencida.trim().length < 5) erros["san-motivo-vencida"] = "Explique o fato ocorrido com pelo menos 5 caracteres.";
    }
    if (!quantidadeValida(dose)) erros["san-dose"] = "Informe uma quantidade maior que zero com até três casas decimais.";
    if (!data || data > hoje()) erros["san-data"] = "Informe uma data até hoje.";
    if (tarefa && desvio && (motivoDesvio.trim().length < 5 || motivoDesvio.trim().length > 500)) erros["san-desvio"] = "Explique o desvio com 5 a 500 caracteres.";
    if (!hora && momentoIatf === undefined) erros["san-hora"] = "Informe a hora da aplicação.";
    if (!erros["san-data"] && (propriedadeFixa || ficha?.historicoLocalizacoes?.length) && !localDoFato?.propriedade) {
      erros["san-data"] = "Não há sítio comprovado nessa data. Confira o histórico de localização.";
    }
    if (propriedadeFixa && localDoFato?.propriedade && localDoFato.propriedade.id !== propriedadeId) {
      erros["san-data"] = "O animal estava em outro sítio nessa data. Confira a data da aplicação e o sítio selecionado.";
    }
    if (ficha?.baixa && data > ficha.baixa.data.slice(0, 10)) erros["san-data"] = "A aplicação histórica não pode ser posterior à baixa do animal.";
    [[estadoLeite, leite], [estadoCarne, carne]].forEach(([estado, prazo], i) => { if (estado === "INFORMADO" && (prazo === "" || !Number.isInteger(Number(prazo)) || Number(prazo) < 0)) erros[`san-prazo-${i}`] = "Informe horas inteiras. Zero é permitido; vazio não é zero."; });
    if (estadoCarne === "NAO_APLICAVEL" && !motivoCarne.trim()) erros["san-motivo-carne"] = "Justifique por que não se aplica ao abate/carne.";
    const animaisDeOutroSitio = animais?.filter((a) => a.propriedadeId !== propriedadeId);
    if (!tarefa && animaisDeOutroSitio?.length) erros["san-data"] = `${animaisDeOutroSitio.map((a) => a.brinco).join(", ")}: confira o sítio dos animais antes de confirmar o conjunto.`;
    if (conferindo) animais?.forEach((a) => { if (!quantidadeValida(quantidades[a.id] ?? "")) erros[`san-dose-${a.id}`] = `${a.brinco}: informe uma quantidade maior que zero com até três casas decimais.`; });
    setErrosApi(erros);
    if (Object.keys(erros).length) { setErro("Confira os campos indicados antes de confirmar a aplicação."); return false; }
    return true;
  }
  async function submeter(e: FormEvent) {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    if (emCurso.current || (!revisao && !validarDados())) return;
    setErro(null);
    if (animais?.length && !contextoColetivo && !conferindo) { setQuantidades((q) => Object.fromEntries(animais.map((a) => [a.id, q[a.id] ?? tarefas?.find((t) => t.animalId === a.id)?.dose ?? dose]))); setConferindo(true); setChave(crypto.randomUUID()); return; }
    emCurso.current = true; setSalvando(true);
    let corpoColetivo = envioPendente;
    try {
      if (contextoColetivo && animais && !revisao) {
        const entradas = grade.entradas();
        const itens = revisarAplicacoes(entradas, {
          animais, cad: grade.cad, valores: grade.valores,
          categoria: categorias.find(c => c.id === categoriaAdocao)?.nome,
        });
        setRevisao({ chave, entradas, itens });
        return;
      }
      const input: AplicacaoInput = revisao?.entradas[0] ?? { animalId, propriedadeId: sitioDoFato, tarefaId: tarefa?.id, data, aplicadaEm: hora ? dataHoraISO(`${data}T${hora}`) : undefined, tipoAplicacaoId: tipoId, origemInsumo: origem,
        nomeProdutoAplicado: nomeAplicado.trim(), dose, unidadeDose: unidade, ...responsavelParaPayload(responsavel), via: via.trim() || undefined, ocorrenciaId: ocorrenciaId || undefined,
        produtoId: origem === "SEM_ORIGEM_JUSTIFICADA" && !tarefa ? undefined : produtoId || undefined,
        ...(catalogo ? { produtoCatalogoId: catalogo.produtoCatalogoId, categoriaId: catalogo.categoriaSugeridaId ?? (categoriaAdocao || undefined) } : {}),
        operacaoServicoId: servicoId || undefined, itemCompraDiretaId: origem === "COMPRA_CONSUMO_DIRETO" ? compraId : undefined,
        partidaId: origem === "BAIXA_ESTOQUE" ? partidaId || undefined : undefined,
        cienciaValidadeDesconhecida: origem === "BAIXA_ESTOQUE" ? cienciaValidadeDesconhecida : undefined,
        ...(origem === "BAIXA_ESTOQUE" && partidas.some((p) => p.id === partidaId && p.validade != null && p.validade.slice(0, 10) < data) ? { documentacaoExcepcional: cienciaVencida, motivoDocumentacaoExcepcional: motivoVencida || undefined } : {}),
        partidaCodigo: origem === "INCLUSO_SERVICO" ? partida.trim() || undefined : undefined, partidaValidade: origem === "INCLUSO_SERVICO" ? validade || undefined : undefined,
        justificativaSemOrigem: origem === "SEM_ORIGEM_JUSTIFICADA" ? justificativa.trim() : undefined,
        estadoCarenciaLeite: estadoLeite, estadoCarenciaCarne: estadoCarne,
        carenciaLeiteHoras: estadoLeite === "INFORMADO" ? Number(leite) : null, carenciaCarneHoras: estadoCarne === "INFORMADO" ? Number(carne) : null,
        justificativaCarenciaCarne: estadoCarne === "NAO_APLICAVEL" ? motivoCarne.trim() : undefined };
      // Os impactos são anexados à cópia enviada. A revisão conserva os dados que a pessoa conferiu.
      const entradas = revisao ? revisao.entradas.map(item => ({ ...item })) : animais?.length ? animais.map((a) => {
        const t = tarefas?.find((t) => t.animalId === a.id);
        const { motivoDesvio: _motivo, ...ajuste } = ajustesEtapa[a.id] ?? {};
        const dataComum = momentoIatf !== undefined ? input.data : t?.previstaPara?.slice(0,10) ?? input.data;
        return { ...input, ...(t && !desvio ? { data: dataComum, aplicadaEm: hora ? dataHoraISO(`${dataComum}T${hora}`) : undefined, produtoId: t.produtoId, dose: t.dose, unidadeDose: t.unidade, via: t.via, tipoAplicacaoId: t.tipoAplicacaoId || input.tipoAplicacaoId } : desvio ? ajuste : {}), animalId: a.id, tarefaId: t?.id ?? tarefa?.id, dose: desvio || !t ? quantidades[a.id] : t.dose };
      }) : [input];
      if (onRegistrar) {
        if (!await conferirImpactosAplicacoes([input])) return;
        input.chave = chave;
        await onRegistrar(input); onSalvo(undefined, sitioDoFato); return;
      }
      if (tarefa) {
        if (animais?.length) {
          const fichas = await Promise.all(entradas.map((i) => buscarFichaAnimal(i.animalId, undefined, i.propriedadeId)));
          entradas.forEach((i, n) => { const f = fichas[n]; const l = f.historicoLocalizacoes?.find((l) => l.desde.slice(0, 10) <= i.data && (!l.ate || l.ate.slice(0, 10) > i.data || f.baixa?.data.slice(0, 10) === i.data && l.ate.slice(0, 10) === i.data)); if (!l?.propriedade) throw new Error(`${animais[n].brinco}: confira o sítio histórico na data realizada.`); i.propriedadeId = l.propriedade.id; });
        }
        for (const item of entradas) {
          item.produtoId ||= undefined;
          item.operacaoServicoId ||= undefined;
          item.itemCompraDiretaId ||= undefined;
          item.partidaId ||= undefined;
          if (item.origemInsumo !== "BAIXA_ESTOQUE") item.partidaId = undefined;
          if (item.origemInsumo !== "COMPRA_CONSUMO_DIRETO") item.itemCompraDiretaId = undefined;
          if (item.origemInsumo === "SEM_ORIGEM_JUSTIFICADA") item.operacaoServicoId = undefined;
        }
        const sitioExecucao = entradas[0].propriedadeId;
        if (entradas.some((i) => i.propriedadeId !== sitioExecucao)) throw new Error("As aplicações selecionadas precisam ocorrer no mesmo sítio nas datas realizadas.");
        if (!await conferirImpactosAplicacoes(entradas, true)) return;
        const itensExecucao = entradas.map(i => ({ ...i, ...(desvio ? { desvio: { motivo: (ajustesEtapa[i.animalId]?.motivoDesvio || motivoDesvio).trim() } } : {}) }));
        if (onConferirConjunto) { await onConferirConjunto(itensExecucao); return; }
        const payload = { propriedadeId: sitioExecucao, itens: itensExecucao.map(i => ({ ...i, tipo: "APLICACAO" })) };
        if (!previaExecucao) { setPreviaExecucao(await reqSanidade<PreviaExecucao>("/tarefas/execucao/previa", { method: "POST", body: JSON.stringify(payload) }, sitioExecucao)); return; }
        if (previaExecucao.itens.some((i) => i.motivoObrigatorio && !i.motivo)) { setErro("Registre o motivo do desvio e confira uma nova prévia."); return; }
        await reqSanidade("/tarefas/execucao/confirmacao", { method: "POST", body: JSON.stringify({ ...payload, chave, fingerprint: previaExecucao.fingerprint }) }, sitioExecucao);
        onSalvo(undefined, sitioExecucao); return;
      }
      if (!corpoColetivo && !await conferirImpactosAplicacoes(entradas, true)) return;
      if (onConferirConjunto) { await onConferirConjunto(entradas); return; }
      corpoColetivo ??= JSON.stringify({ chave: revisao?.chave ?? chave, propriedadeId: animais?.length ? propriedadeId : sitioDoFato, itens: entradas });
      const resultado = await reqSanidade<{ aplicacoes: ({ id: string; animalId: string } | string)[] }>(
        "/aplicacoes/coletivas", { method: "POST", body: corpoColetivo }, sitioDoFato,
      );
      if (contextoColetivo && !reciboCompleto(resultado?.aplicacoes, entradas)) throw new Error(AVISO_ENVIO_PENDENTE);
      const primeira = resultado?.aplicacoes?.[0];
      onSalvo(typeof primeira === "string" ? primeira : primeira?.id, sitioDoFato);
    } catch (falha) {
      if (contextoColetivo && corpoColetivo && !recusaConfirmada(falha, !!envioPendente)) {
        setEnvioPendente(corpoColetivo);
        setErro(AVISO_ENVIO_PENDENTE);
        return;
      }
      if (contextoColetivo) { setRevisao(undefined); setEnvioPendente(undefined); }
      impactos.invalidar(); setPreviaExecucao(null); erroDaApi(falha);
    }
    finally { emCurso.current = false; setSalvando(false); }
  }
  const alterouColetivo = !!(tipoId || origem !== "BAIXA_ESTOQUE" || produtoId || servicoId || data !== hoje() || hora ||
    dose || unidade !== "ML" || via || responsavel.tipo !== "nenhum" || estadoLeite !== "NAO_INFORMADO" ||
    estadoCarne !== "NAO_INFORMADO" || Object.keys(ajustes).length);
  function limparAjustes(id: string) {
    if (salvando || conferindo) return;
    const novos = { ...ajustes };
    delete novos[id];
    setAjustes(novos);
    limparErroColetivo();
  }
  function limparErroColetivo() {
    if (!contextoColetivo || envioPendente) return;
    if (Object.keys(errosApi).length) setErrosApi({});
    setErro(null);
  }
  const total = revisao?.entradas.length ?? animais?.length ?? 0;
  const quantidadeAplicacoes = total === 1 ? "1 aplicação" : total + " aplicações";
  const rodapeColetivo = contextoColetivo && <>
    <div role="status">
      <strong>{quantidadeAplicacoes} {revisao ? "para confirmar" : "na planilha"}</strong>
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
    </div>
    <Button type="submit" form="form-aplicacao-sanitaria" disabled={salvando || carregando || erroCadastros}>
      {revisao ? <Check aria-hidden/> : <ClipboardCheck aria-hidden/>}
      {salvando ? "Salvando…" : envioPendente ? "Tentar novamente" : revisao ? "Salvar " + quantidadeAplicacoes : "Revisar aplicações"}
    </Button>
  </>;
  return <>{impactos.painel}<FormShellAplicacao coletivo={contextoColetivo ? {
    contexto: contextoColetivo, alterado: alterouColetivo, rodape: rodapeColetivo,
    revisao: revisao && {
      titulo: "Revisar aplicações", itens: revisao.itens,
      onVoltar: envioPendente ? undefined : () => { setRevisao(undefined); setErro(null); },
    },
  } : undefined} camada={camada} contexto={identificacaoPreparo} alteracoesExternas={Boolean((identificacaoPreparo || onConferirConjunto) && alterouProduto)} bloqueado={salvando} inline={inline} titulo={identificacaoPreparo ? "Preparar aplicação sanitária" : animais?.length ? "Aplicação sanitária coletiva" : "Registrar aplicação sanitária"} onFechar={onFechar} rodape={fechar => <div className="grid w-full gap-2">{erro && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert size={16} className="shrink-0" aria-hidden />{erro}</p>}<div className="flex justify-end gap-2">{(inline || identificacaoPreparo) && <Button secondary onClick={fechar} disabled={salvando}>{inline ? "Fechar" : "Voltar à etapa"}</Button>}<Button type="submit" form="form-aplicacao-sanitaria" disabled={salvando || carregando || erroCadastros || aguardarFicha}>{salvando ? "Salvando…" : identificacaoPreparo && animais?.length && !conferindo ? "Revisar preparação" : rotuloSubmeter ?? (tarefa ? previaExecucao ? "Confirmar execução" : "Conferir execução" : animais?.length ? conferindo ? "Confirmar todas as aplicações" : "Conferir por animal" : "Registrar aplicação")}</Button></div></div>}>
    <form ref={formulario} noValidate id="form-aplicacao-sanitaria" onSubmit={submeter} onChange={e => {
      if (!(e.target instanceof Node) || !e.currentTarget.contains(e.target)) return;
      setChave(crypto.randomUUID());
      setPreviaExecucao(null);
      limparErroColetivo();
      aoEditarExecucao?.();
    }} className="grid gap-4">
      {aguardarFicha && (ficha === undefined ? <p role="status">Conferindo a localização do animal…</p> : <div className="grid gap-2">
        <p role="alert">Não foi possível consultar a localização do animal.</p>
        <Button type="button" secondary onClick={() => setTentativaFicha(n => n + 1)}>Tentar novamente</Button>
      </div>)}
      {erroCadastros && <div className="grid gap-2">
        <p role="alert">Não foi possível conferir os cadastros desta preparação.</p>
        <Button type="button" secondary onClick={() => setConsultaCadastros(v => v + 1)}>Tentar novamente</Button>
      </div>}
      <fieldset disabled={salvando || (!!anterior && (carregando || erroCadastros))} className="contents">
      {conteudoExtra&&<fieldset disabled={salvando}>{conteudoExtra}</fieldset>}
      {carregando && <EsqueletoLinhas label="Carregando cadastros" linhas={2} />}
      {tarefa && <section className="grid gap-3 rounded-lg border border-border p-3"><strong>{tarefa.protocoloNome ?? "Protocolo"} · v{tarefa.protocoloVersao ?? "—"} · Aplicação</strong><p>Animal: {animais?.map((a) => a.brinco).join(", ") ?? ficha?.brinco ?? "Carregando animal…"}. Versão e natureza são fixas. Planejado: {tarefa.previstaPara ? dataSanitaria(tarefa.previstaPara) : "Data não registrada"} · {produto?.nome ?? "Produto planejado"} · {tarefa.dose} {unidadeSanitaria(tarefa.unidade)} · {tarefa.via ?? "Via não informada"}</p><Button secondary disabled={salvando} onClick={() => { setDesvio((v) => !v); setPreviaExecucao(null); if (desvio) { setData(tarefa.previstaPara?.slice(0, 10) ?? hoje()); setTipoId(tarefa.tipoAplicacaoId); setProdutoId(tarefa.produtoId); setDose(tarefa.dose); setUnidade(tarefa.unidade); setVia(tarefa.via ?? ""); setMotivoDesvio(""); setAjustesEtapa({}); } }}>{desvio ? "Voltar ao planejamento" : "Registrar desvio"}</Button>{desvio && <CampoFormulario id="san-desvio" erro={errosCampos["san-desvio"]} rotulo="Motivo do desvio" obrigatorio>{(p) => <textarea {...p} minLength={5} maxLength={500} className={classeInput} value={motivoDesvio} onChange={(e) => setMotivoDesvio(e.target.value)} />}</CampoFormulario>}</section>}
      <fieldset disabled={salvando || !!contextoColetivo && conferindo} className={contextoColetivo ? "san-dados-comuns san-aplicacao-comum" : "grid gap-4"}>
      <div className="grid gap-4 sm:grid-cols-2"><CampoFormulario id="san-data" erro={errosCampos["san-data"]} rotulo="Data" obrigatorio>{(p) => <DatePicker {...p} disabled={momentoIatf !== undefined || !!tarefa && !desvio} required max={ficha?.baixa?.data.slice(0, 10) ?? hoje()} value={data} onChange={setData} />}</CampoFormulario><CampoFormulario id="san-hora" erro={errosCampos["san-hora"]} rotulo={momentoIatf !== undefined && !hora ? "Horário não informado na IATF" : "Hora"} obrigatorio={momentoIatf === undefined}>{(p) => <input {...p} type="time" required={momentoIatf === undefined} disabled={momentoIatf !== undefined} value={hora} onChange={(e) => setHora(e.target.value)} className={classeInput} />}</CampoFormulario></div>
      <CampoFormulario id="san-tipo" erro={errosCampos["san-tipo"]} rotulo="Tipo de aplicação" obrigatorio>{(p) => <SelectCampo {...p} disabled={!!tarefa && !desvio && !!tarefa.tipoAplicacaoId} required value={tipoId} onValueChange={v => { tipoManual.current = !!v; setTipoId(v); }} className={classeInput}><option value="">Selecione</option>{tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</SelectCampo>}</CampoFormulario>
      <CampoFormulario id="san-origem" erro={errosCampos["san-origem"]} rotulo="Origem do medicamento" obrigatorio>{(p) => <SelectCampo {...p} value={origem} onValueChange={(valorSelecionado) => { setOrigem(valorSelecionado as typeof origem); setServicoId(""); setCompraId(""); setJustificativa(""); limparProduto(true); setErrosApi({}); setErro(null); }} className={classeInput}><option value="BAIXA_ESTOQUE">Estoque da fazenda</option><option value="INCLUSO_SERVICO">Incluído em Serviço</option><option value="COMPRA_CONSUMO_DIRETO">Compra para consumo direto</option><option value="SEM_ORIGEM_JUSTIFICADA">Origem não localizada</option></SelectCampo>}</CampoFormulario>
      {origem === "COMPRA_CONSUMO_DIRETO" && <CampoFormulario id="san-compra" erro={errosCampos["san-compra"]} rotulo="Item confirmado com quantidade disponível" obrigatorio>{(p) => <SelectCampo {...p} required value={compraId} onValueChange={(valorSelecionado) => { setCompraId(valorSelecionado); const c = compras.find((v) => v.id === valorSelecionado); selecionarProduto(c?.produtoId ?? ""); const unidadeCompra = unidadeDaCompra(c); if (unidadeCompra) setUnidade(unidadeCompra); }} className={classeInput}><option value="">Selecione</option>{compras.map((c) => <option key={c.id} value={c.id}>#{c.operacao.numero} · {c.produto.nome} · disponível {c.disponivel} {c.unidade}</option>)}</SelectCampo>}</CampoFormulario>}
      {origem === "INCLUSO_SERVICO" && <CampoFormulario id="san-produto" erro={errosCampos["san-produto"]} rotulo="Produto cadastrado (opcional)">{(p) => <><SeletorProdutoCatalogo id={p.id} rotulo={p["aria-label"]} uso="sanitario" contextoPreparo={identificacaoPreparo && "Incluído no serviço · " + identificacaoPreparo} somenteMeus={somenteMeus} propriedadeId={sitioDoFato} disabled={!!tarefa && !desvio} invalido={p["aria-invalid"]} descricaoId={p["aria-describedby"]} permitirCadastro
        value={catalogo ? catalogo : produtoId ? { tipo: "produto", produtoId, nome: produto?.nome ?? nome } : null} onChange={escolherNoSeletor} />
        {conflitoCatalogo && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-normal"><span>O produto “{conflitoCatalogo.nome}” já existe na fazenda.</span><Button secondary onClick={() => usarProdutoExistente(conflitoCatalogo)}>Usar produto existente</Button></div>}</>}</CampoFormulario>}
      {origem === "INCLUSO_SERVICO" && precisaCategoria && <CampoFormulario id="san-categoria-adocao" erro={errosCampos["san-categoria-adocao"] ?? erroCategorias ?? undefined} rotulo="Categoria do produto novo" obrigatorio ajuda="Este item do catálogo não tem categoria sugerida. A categoria organiza o produto que será cadastrado na fazenda.">{(p) => <SelectCampo {...p} required value={categoriaAdocao} onValueChange={(valor) => setCategoriaAdocao(valor)} className={classeInput}><option value="">Selecione</option>{categoriasAdocao.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelectCampo>}</CampoFormulario>}
      {origem === "BAIXA_ESTOQUE" && <CampoFormulario id="san-produto" erro={errosCampos["san-produto"]} rotulo={origem === "BAIXA_ESTOQUE" ? "Medicamento do estoque" : "Produto cadastrado (opcional)"} obrigatorio={origem === "BAIXA_ESTOQUE"}>{(p) => <SeletorProdutoLocal contextoPreparo={identificacaoPreparo && "Estoque da fazenda · " + identificacaoPreparo} id={p.id} rotulo={p["aria-label"]} invalido={p["aria-invalid"]} descricaoId={p["aria-describedby"]} disabled={!!tarefa && !desvio} obrigatorio valor={produtoId} opcoes={produtos.filter(v => v.usoSanitario)} onChange={selecionarProduto} />}</CampoFormulario>}
      {(origem === "SEM_ORIGEM_JUSTIFICADA" || origem === "INCLUSO_SERVICO" && !produtoId && !catalogo) && <CampoFormulario id="san-nome" erro={errosCampos["san-nome"]} rotulo="Medicamento utilizado" obrigatorio>{(p) => <input {...p} required maxLength={160} value={nome} onChange={(e) => setNome(e.target.value)} className={classeInput} />}</CampoFormulario>}
      {origem !== "SEM_ORIGEM_JUSTIFICADA" && <CampoFormulario id="san-servico" erro={errosCampos["san-servico"]} rotulo={origem === "INCLUSO_SERVICO" ? "Serviço que incluiu o medicamento" : contextoColetivo ? "Serviço de atendimento" : "Serviço de atendimento (opcional)"} obrigatorio={origem === "INCLUSO_SERVICO"}>{(p) => <SelectCampo {...p} required={origem === "INCLUSO_SERVICO"} value={servicoId} onValueChange={(valorSelecionado) => setServicoId(valorSelecionado)} className={classeInput}><option value="">{origem === "INCLUSO_SERVICO" ? "Selecione" : contextoColetivo ? "Sem serviço" : "Sem Serviço — aplicação pela fazenda"}</option>{servicos.map((s) => <option key={s.id} value={s.id}>#{s.numero} · {s.descricao || s.parceiro?.nome || "Serviço"}</option>)}</SelectCampo>}</CampoFormulario>}
      {origem === "SEM_ORIGEM_JUSTIFICADA" && <CampoFormulario id="san-justificativa" erro={errosCampos["san-justificativa"]} rotulo="Justificativa da origem não localizada" obrigatorio>{(p) => <textarea {...p} required maxLength={500} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} className={classeInput} />}</CampoFormulario>}
      {origem === "BAIXA_ESTOQUE" && produto?.rastrearPartidas && <><CampoFormulario id="san-lote" erro={errosCampos["san-lote"]} rotulo="Lote de estoque" obrigatorio>{(p) => <SelectCampo {...p} required value={partidaId} onValueChange={(valorSelecionado) => { setPartidaId(valorSelecionado); setCienciaValidadeDesconhecida(false); }} className={classeInput}><option value="">Selecione o lote de estoque</option>{partidas.map((v) => <option key={v.id} value={v.id}>{v.nome || (v.origemRastreio === "LEGADO_NAO_IDENTIFICADO" ? "Estoque sem validade informada" : v.codigo)} · saldo {Number(v.saldo).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {unidadeSanitaria(produto.unidade)} · validade {v.validade ? dataSanitaria(v.validade) : "não informada"}</option>)}</SelectCampo>}</CampoFormulario>{partidaSugerida && <p className="text-sm text-ink-3">Vencimento válido mais próximo na data do fato: {partidaSugerida.nome || partidaSugerida.codigo} · {dataSanitaria(partidaSugerida.validade)}.{partidaId !== partidaSugerida.id && <> <button type="button" className="font-medium text-primary underline underline-offset-4" onClick={() => { setPartidaId(partidaSugerida.id); setCienciaValidadeDesconhecida(false); }}>Usar este lote</button></>}</p>}</>}
      {origem === "BAIXA_ESTOQUE" && partidas.some((p) => p.id === partidaId && p.validade === null) && <ConfirmacaoCiencia id="san-ciencia" erro={errosCampos["san-ciencia"]} obrigatorio checked={cienciaValidadeDesconhecida} onChange={setCienciaValidadeDesconhecida}>Estou ciente de que a validade deste lote não foi informada.</ConfirmacaoCiencia>}
      {origem === "BAIXA_ESTOQUE" && partidas.some((p) => p.id === partidaId && p.validade != null && p.validade.slice(0, 10) < data) && <section className="grid gap-2 rounded-lg border border-destructive/30 p-3"><p className="text-sm">Lote vencido nesta data</p><ConfirmacaoCiencia id="san-vencida" erro={errosCampos["san-vencida"]} obrigatorio checked={cienciaVencida} onChange={setCienciaVencida}>Confirmo que o fato já ocorreu e estou ciente do vencimento.</ConfirmacaoCiencia><CampoFormulario id="san-motivo-vencida" erro={errosCampos["san-motivo-vencida"]} rotulo="Justificativa da documentação excepcional" obrigatorio>{(p) => <textarea {...p} minLength={5} maxLength={500} value={motivoVencida} onChange={(e) => setMotivoVencida(e.target.value)} className={classeInput} />}</CampoFormulario></section>}
      {origem === "INCLUSO_SERVICO" && <div className="grid gap-4 sm:grid-cols-2"><CampoFormulario id="san-codigo" erro={errosCampos["san-codigo"]} rotulo="Lote do fabricante (opcional)">{(p) => <input {...p} value={partida} onChange={(e) => setPartida(e.target.value)} className={classeInput} />}</CampoFormulario><CampoFormulario id="san-validade" erro={errosCampos["san-validade"]} rotulo="Validade (opcional)">{(p) => <DatePicker {...p} popoverClassName={camada ? "z-[1300]" : undefined} value={validade} onChange={setValidade} />}</CampoFormulario></div>}
      <div className="grid gap-4 sm:grid-cols-2"><CampoFormulario id="san-dose" erro={errosCampos["san-dose"]} rotulo={contextoColetivo ? "Quantidade comum" : "Quantidade aplicada"} ajuda={contextoColetivo ? produto?.perfilSanitario?.orientacaoUso?.trim() || "Quantidade por animal. Edite a linha para registrar uma quantidade diferente." : undefined} obrigatorio={!contextoColetivo}>{(p) => <input {...p} disabled={!!tarefa && !desvio} required={!contextoColetivo} type="number" min="0.001" step="0.001" value={dose} onChange={(e) => setDose(e.target.value)} className={classeInput} />}</CampoFormulario><CampoFormulario id="san-unidade" erro={errosCampos["san-unidade"]} rotulo="Unidade" obrigatorio>{(p) => <SelectCampo {...p} disabled={!!tarefa && !desvio} value={unidade} onValueChange={v => { if (contextoColetivo && v !== unidade) setDose(""); setUnidade(v); }} className={classeInput}>{unidadesCompativeis.map((u) => <option key={u} value={u}>{UNIDADES[u as UnidadeMedida].rotulo}</option>)}</SelectCampo>}</CampoFormulario></div>
      <div className="grid gap-4 sm:grid-cols-2"><CampoFormulario id="san-via" erro={errosCampos["san-via"]} rotulo="Via de aplicação (opcional)">{(p) => <input {...p} disabled={!!tarefa && !desvio} maxLength={80} value={via} onChange={(e) => setVia(e.target.value)} className={classeInput} />}</CampoFormulario></div>
      {ficha?.baixa && <p className="text-sm text-ink-3">Animal baixado em {ficha.baixa.data.slice(0, 10).split("-").reverse().join("/")}</p>}
      <div><CampoResponsavel id="san-responsavel" rotulo="Responsável pela aplicação" classeInput={classeInput} valor={responsavel} onChange={setResponsavel} />{errosCampos["san-responsavel"] && <p role="alert" className="mt-1 text-xs text-destructive">{errosCampos["san-responsavel"]}</p>}</div>
      {!animais?.length && <CampoFormulario id="ap-ocorrencia" erro={errosCampos["ap-ocorrencia"]} rotulo="Ocorrência associada (opcional)">{(p) => <SelectCampo {...p} className={classeInput} value={ocorrenciaId} onValueChange={(valorSelecionado) => setOcorrenciaId(valorSelecionado)}><option value="">Sem ocorrência</option>{ocorrencias.map((o) => <option key={o.id} value={o.id}>{o.doenca.nome} · {o.inicio.slice(0, 10)}</option>)}</SelectCampo>}</CampoFormulario>}
      <CarenciasAplicacao coletivo={!!contextoColetivo} erros={errosCampos}
        leite={{ estado: estadoLeite, setEstado: setEstadoLeite, prazo: leite, setPrazo: setLeite }}
        carne={{ estado: estadoCarne, setEstado: setEstadoCarne, prazo: carne, setPrazo: setCarne }}
        motivoCarne={motivoCarne} setMotivoCarne={setMotivoCarne} />
      </fieldset>
      {previaExecucao && <ConferenciaExecucao previa={previaExecucao} animais={animais ?? [{ id: animalId, brinco: ficha?.brinco ?? animalId }]} />}
      {tarefa && desvio && conferindo && animais && <ListaRascunho itens={animais} rotulo="ajustes individuais" texto={a => a.brinco} renderizar={a => <AjusteIndividualAplicacao key={a.id} brinco={a.brinco} ajuste={ajustesEtapa[a.id] ?? {}} comum={{ propriedadeId, data, hora, produtoId, tipoAplicacaoId: tipoId, unidadeDose: unidade, via, responsavel, partidaId, origemInsumo: origem, estadoCarenciaLeite: estadoLeite, estadoCarenciaCarne: estadoCarne, carenciaLeiteHoras: leite === "" ? null : Number(leite), carenciaCarneHoras: carne === "" ? null : Number(carne), operacaoServicoId: servicoId, itemCompraDiretaId: compraId, justificativaSemOrigem: justificativa }} produtos={produtos} tipos={tipos} compras={compras} servicos={servicos} onChange={(patch: AjusteEtapaAplicacao) => { setPreviaExecucao(null); setChave(crypto.randomUUID()); setAjustesEtapa((v) => ({ ...v, [a.id]: { ...v[a.id], ...patch } })); }} />} />}
      {contextoColetivo && animais && <section className="san-aplicacoes-grade grid min-w-0 gap-2">
        {grade.falhaLotes && <p role="alert" className="text-sm text-destructive">
          Não foi possível consultar os lotes de um dos medicamentos.{" "}
          <button type="button" className="underline" onClick={grade.repetirLotes}>Tentar novamente</button>
        </p>}
        <PlanilhaManejo contextoEdicao={JSON.stringify(comum)}
          titulo="Aplicações por animal" bloqueada={salvando || conferindo}
          grupos={[{ titulo: "Aplicação", campo: "medicamento" }, { titulo: "Origem", campo: "origem" }, { titulo: "Carências", campo: "estadoLeite" }]}
          onLimpar={limparAjustes}
          onRetirar={onRetirar && (id => { limparAjustes(id); onRetirar(id); })}
          colunas={grade.colunas} linhas={grade.linhas}
          onEditar={edicoes => {
            setAjustes(editarAplicacoes(ajustes, edicoes, comum, grade.cad));
            limparErroColetivo();
            return () => { setAjustes(ajustes); limparErroColetivo(); };
          }} />
      </section>}
      {!contextoColetivo && conferindo && animais && <section className="grid gap-3"><h3 className="font-semibold">Revisão por animal</h3><ListaRascunho itens={animais} rotulo="quantidades individuais" texto={a => a.brinco} renderizar={a => <CampoFormulario key={a.id} id={`san-dose-${a.id}`} erro={errosCampos[`san-dose-${a.id}`]} rotulo={`Quantidade aplicada em ${a.brinco}`} obrigatorio>{(p) => <input {...p} disabled={salvando || !!tarefa && !desvio} type="number" min="0.001" step="0.001" className={classeInput} value={quantidades[a.id] ?? ""} onChange={(e) => { setQuantidades((q) => ({ ...q, [a.id]: e.target.value })); }} />}</CampoFormulario>} /><Button secondary disabled={salvando} onClick={() => setConferindo(false)}>Voltar aos dados comuns</Button></section>}
      </fieldset>
    </form>
  </FormShellAplicacao></>;
}

function FormShellAplicacao({ coletivo, camada, inline, titulo, contexto, alteracoesExternas, bloqueado, onFechar, rodape, children }: { coletivo?: Pick<ComponentProps<typeof PaginaColetivoSanitario>, "contexto" | "alterado" | "rodape" | "revisao">; camada?: "sobreDetalhe"; inline: boolean; titulo: string; contexto?: string; alteracoesExternas?: boolean; bloqueado?: boolean; onFechar: () => void; rodape: (fechar: () => void) => ReactNode; children: ReactNode }) {
  if (coletivo) return <PaginaColetivoSanitario titulo={titulo} contexto={coletivo.contexto} revisao={coletivo.revisao}
    alterado={coletivo.alterado} ocupado={!!bloqueado} onFechar={onFechar} rodape={coletivo.rodape}>
    {children}
  </PaginaColetivoSanitario>;
  return inline ? <section className="grid gap-4 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{titulo}</h3><div className="flex flex-wrap gap-2">{rodape(onFechar)}</div></div>{children}</section> : <PainelCadastro camada={camada} icon={Syringe} aberto titulo={titulo} subtitulo={contexto} alteracoesExternas={alteracoesExternas} bloqueado={bloqueado} onFechar={onFechar} rodape={rodape}>{children}</PainelCadastro>;
}
