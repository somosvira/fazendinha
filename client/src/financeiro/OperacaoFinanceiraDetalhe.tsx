import { modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira, vinculoBancarioVigente } from "./privacidadeFinanceira";
import { modoDoSitio } from "./lib/modo-financeiro";
import { LiquidarCompromissoModal } from "./LiquidarCompromissoModal";
import "./operacao-detalhe.css";
import { ROTULO_UNIDADE_PRECO } from "./lib/compra-animais";
import { PageHeader, TabelaFinanceira } from "./financeiro-ui";
import { PagamentoFolhaDetalhe } from "./folha/PagamentoFolhaDetalhe";
import { LinkFolhaCompromisso } from "./LinkFolhaCompromisso";
import { ParceiroOperacao } from "./ContextoOperacao";
import { getUsuario } from "../lib/auth";
import { podeAcessarTab } from "../navegacaoAuth";
import { bloquearAlteracaoAnimal, podeVerValoresFinanceiros } from "./permissoes";
import { modoAppAtivo } from "../lib/modoApp";
import { useFocoDaUrl } from "../lib/focoDaUrl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type LucideIcon, ArrowRight, ArrowUpDown, ChevronRight, CalendarDays, Tag, Building2, Layers, CircleAlert, Download, FilePenLine, FileText, LoaderCircle, Package, Paperclip, Stethoscope, Ban, Undo2 } from "lucide-react";
import { anexarDocumentoOperacao, estornarOperacao, estornarTransacao, obterOperacao, type ConfiguracoesFinanceiras, type CoberturaModosFinanceiros, type DocumentoFinanceiro, type ItemOperacao, type Compromisso, type Operacao, type TransacaoOperacao, type TransferenciaOperacao, type PontaTransferencia } from "./novo-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SkeletonOperacao } from "./CarregamentoFinanceiro";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { Textarea } from "@/components/ui/textarea";
import { brl, dataBR, ErrorBox, PaginaFinanceira, STATUS, TIPO_OPERACAO } from "./financeiro-ui";
import { tituloCompromisso } from "./lib/compromissos";
import { brlUnitario } from "./lib/formatacao";
import { deCentavos, paraCentavos } from "./lib/parcelas";
import { nomeMes } from "@/lib/calendario";
import { HistoricoLiquidacoes, LinkConta } from "./HistoricoLiquidacoes";
import { codigoOperacao, podeAcessarArea } from "../estoque/navegacao";
import { VinculosPecuaria } from "./VinculosPecuaria";
import { descreverConversaoEmbalagem, embalagemDoSnapshot, rotuloEmbalagem, UNIDADE_EMBALAGEM } from "../estoque/embalagem";
import { rotuloUnidade } from "../lib/unidades";
import { MovimentoEstoqueModal } from "../estoque/MovimentoEstoqueModal";
import { navegarPara } from "../router";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { GerenciarProcedimentosServico, podeGerenciarProcedimentosServico } from "../pecuaria/rebanho/sanidade/GerenciarProcedimentosServico";
import { ProcedimentosAtendimento } from "./ProcedimentosAtendimento";
import { FORMAS_PAGAMENTO, TIPOS_TRANSACAO } from "./lib/parceiros";
import { DevolucaoAnimais, itensDeAnimal, situacaoDoAnimal } from "./DevolucaoAnimais";
import { ICONES_TABELA } from "../components/iconesTabela";
import { linkFichaAnimal } from "../pecuaria/rebanho/lib/navegacao";

/** Ficha que a linha do item abre: produto no Estoque ou animal no Rebanho (com acesso). Frete e afins não têm destino. */
function destinoItem(item: ItemOperacao) {
  if (item.produtoId) return `/estoque/produtos/${item.produtoId}`;
  if (item.animalId && podeAcessarArea("pecuaria")) return linkFichaAnimal(item.animalId);
  return null;
}

function DadoOperacao({ titulo, icone: Icone, children }: {
  titulo: string; icone: LucideIcon; children: ReactNode;
}) {
  return <div>
    <dt><Icone className="sm:hidden" size={16} aria-hidden />{titulo}</dt>
    <dd><Icone className="hidden sm:block" size={18} aria-hidden />{children}</dd>
  </div>;
}

function StatusDetalhe({ status, rotulo }: { status: string; rotulo?: string }) {
  const tom = ["CONFIRMADA", "LIQUIDADO", "CONCLUIDO"].includes(status) ? "entrada" : ["PENDENTE", "PARCIAL"].includes(status) ? "pendente" : status.includes("CANCEL") || status === "REVERTIDA" ? "alerta" : "neutro";
  return <Badge variant="secondary" data-fin-tom={tom} className="fin-selo">{rotulo ?? STATUS[status] ?? status}</Badge>;
}

/** Saldo líquido (entrada − saída) do impacto de conta no cancelamento, em centavos — sem ponto flutuante. */
function impactoLiquido(impacto: { entrada: string | null; saida: string | null }) {
  if (impacto.entrada == null || impacto.saida == null) return { centavos: 0, texto: "Valor restrito" };
  const centavos = (paraCentavos(impacto.entrada) ?? 0) - (paraCentavos(impacto.saida) ?? 0);
  return { centavos, texto: `${centavos > 0 ? "+" : centavos < 0 ? "−" : ""}${brl(deCentavos(Math.abs(centavos)))}` };
}

function Transferencias({ transferencias }: { transferencias: TransferenciaOperacao[] }) {
  const sitioAtivo = getPropriedadeAtiva();
  function ponta(p: PontaTransferencia, produtoId: string, unidade: string, rotulo: string) {
    const link = (id: string) => `/estoque?movimentoId=${id}${p.sitio ? `&propriedadeId=${p.sitio.id}` : ""}`;
    return <div className="space-y-2">
      <p>{rotulo}: {p.sitio?.nome ?? "Sítio não registrado"}</p>
      {sitioAtivo != null && p.sitio && p.sitio.id !== sitioAtivo && <p className="text-xs text-ink-3">Para abrir estas movimentações, selecione o sítio {p.sitio.nome} ou a visão consolidada.</p>}
      <a className="text-xs font-semibold underline" href={link(p.id)}>{p.tipo === "SAIDA" ? "Saída" : "Entrada"} #{p.seq} · {p.status === "REVERTIDO" ? "Revertida" : "Confirmada"}</a>
      {p.reversao && <p className="text-xs"><a className="font-semibold underline" href={link(p.reversao.id)}>Reversão #{p.reversao.seq} da movimentação #{p.seq}</a> · {dataBR(p.reversao.data)}</p>}
      {p.lotes.length ? <ul className="space-y-2">{p.lotes.map((lote) => <li key={lote.partidaId} className="text-xs text-ink-3"><a className="underline" href={`/estoque/produtos/${produtoId}`}>Lote do produto: {lote.nome || lote.codigo}</a> · {Number(lote.quantidade).toLocaleString("pt-BR")} {unidade} · {lote.validade ? `Validade ${dataBR(lote.validade)}` : "Validade não informada"}</li>)}</ul> : <p className="text-xs text-ink-3">Sem lotes do produto vinculados.</p>}
    </div>;
  }
  return <section className="fin-operacao-secao"><h2 className="flex items-center gap-3 text-base font-semibold text-ink"><span className="fin-section-icon"><Package aria-hidden /></span>Transferência de estoque</h2><div className="mt-4 space-y-6">{transferencias.map((t) => <div key={t.origem.id} className="space-y-3 break-words text-sm">
    <a className="font-semibold underline" href={`/estoque/produtos/${t.produtoId}`}>{t.produtoNome}</a>
    <p>{Number(t.quantidade).toLocaleString("pt-BR")} {t.unidade} transferidos</p><p>Motivo: {t.motivo ?? "Motivo não registrado"}</p>
    <div className="grid gap-4 sm:grid-cols-2">{ponta(t.origem, t.produtoId, t.unidade, "Origem")}{t.destino ? ponta(t.destino, t.produtoId, t.unidade, "Destino") : <p>Destino não identificado no histórico.</p>}</div>
  </div>)}</div></section>;
}

function DocumentosDaOperacao({ operacao, podeLancar }: { operacao: Operacao; podeLancar: boolean }) {
  const [anexados, setAnexados] = useState<DocumentoFinanceiro[]>([]);
  const [pendencia, setPendencia] = useState<{ arquivo: File; erro: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const emEnvio = useRef(false);
  const campo = useRef<HTMLInputElement>(null);
  const documentos = [...operacao.documentos, ...anexados.filter(anexo => !operacao.documentos.some(documento => documento.id === anexo.id))];
  const podeAnexar = podeLancar && operacao.propriedadeId != null && operacao.status === "CONFIRMADA" && operacao.corrigeOperacaoId != null;
  if (!documentos.length && !podeAnexar) return null;

  const enviar = async (arquivo: File) => {
    if (emEnvio.current || !podeAnexar) return;
    emEnvio.current = true;
    setEnviando(true);
    setPendencia(null);
    try {
      const documento = await anexarDocumentoOperacao(operacao.id, { arquivo, tipo: "NOTA_FISCAL" }, operacao.propriedadeId);
      setAnexados(atuais => [...atuais.filter(anexo => anexo.id !== documento.id), documento]);
    } catch (falha) {
      setPendencia({ arquivo, erro: falha instanceof Error ? falha.message : String(falha) });
    } finally { emEnvio.current = false; setEnviando(false); }
  };

  return <section data-fin-tom="info" className="fin-operacao-secao min-w-0">
    <div className="fin-ficha-documentos flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-3 text-base font-semibold text-ink"><span className="fin-section-icon"><FileText aria-hidden /></span>Documentos</h2>
      {podeAnexar && <>
        <input ref={campo} type="file" hidden aria-label="Arquivo da nota fiscal" accept=".pdf,.xml,.jpg,.jpeg,.png,.webp" onChange={evento => {
          const arquivo = evento.currentTarget.files?.[0];
          evento.currentTarget.value = "";
          if (arquivo) void enviar(arquivo);
        }} />
        <Button type="button" variant="outline" disabled={enviando} aria-busy={enviando || undefined} onClick={() => campo.current?.click()}><Paperclip aria-hidden size={16} /><span className={enviando ? undefined : "max-sm:sr-only"}>{enviando ? "Anexando nota fiscal…" : "Anexar nota fiscal"}</span></Button>
      </>}
      <strong className="text-sm">{documentos.length}</strong>
    </div>
    {pendencia && <div className="mt-3 space-y-2">
      <ErrorBox erro={`${pendencia.arquivo.name}: ${pendencia.erro}`} />
      <Button type="button" variant="outline" onClick={() => { void enviar(pendencia.arquivo); }}>Reenviar nota fiscal</Button>
    </div>}
    {documentos.length ? <div className="mt-3 grid gap-2 md:grid-cols-2">{documentos.map((documento) => <a key={documento.id} href={`/api/financeiro/documentos/${documento.id}/download${operacao.propriedadeId == null ? "" : `?propriedadeId=${operacao.propriedadeId}`}`} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm hover:bg-accent"><span className="min-w-0"><strong className="break-words">{documento.nome}</strong><span className="mt-0.5 block break-words text-xs text-ink-3">{documento.tipo.replaceAll("_", " ")}{documento.numero ? ` · ${documento.numero}` : ""}</span></span><Download aria-hidden size={16} className="shrink-0 text-ink-3" /></a>)}</div> : <p className="mt-3 text-sm text-ink-3">Nenhum documento anexado.</p>}
  </section>;
}

export function OperacaoFinanceiraDetalhe({ operacaoId, onVoltar, onAbrir, onCorrigir, podeLancar: permiteLancar = true, rotuloVoltar = "Voltar para operações", urlVoltar = "/financeiro/operacoes", cobertura, config }: { operacaoId: string; onVoltar: () => void; onAbrir: (id: string) => void; onCorrigir: (operacao: Operacao) => void; podeLancar?: boolean; rotuloVoltar?: string; urlVoltar?: string; cobertura?: CoberturaModosFinanceiros | null; config?: ConfiguracoesFinanceiras | null }) {
  const podeAlterarAnimal = !bloquearAlteracaoAnimal();
  const podeVerValores = podeVerValoresFinanceiros();
  const podeLancar = permiteLancar && podeVerValores;
  const valorVisivel = (valor: Parameters<typeof brl>[0], formatar = brl) => formatar(podeVerValores ? valor : null);
  const [registro, setOperacao] = useState<Operacao | null>(null);
  // Aviso do celular: `?foco=` destaca a operação, a parcela ou a transação.
  useFocoDaUrl(!!registro);
  const privacidade = usePrivacidadeFinanceira();
  const revisaoAtual = revisaoFinanceira(privacidade);
  const revisaoEscopo = useRef(0);
  revisaoEscopo.current = revisaoAtual;
  const sitioDaOperacao = registro?.propriedadeId ?? getPropriedadeAtiva();
  const revisaoModo = revisaoFinanceira(privacidade, sitioDaOperacao);
  const [revisaoLida, setRevisaoLida] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [liquidando, setLiquidando] = useState<Compromisso | null>(null);
  const [estornando, setEstornando] = useState<TransacaoOperacao | null>(null);
  const [motivoEstorno, setMotivoEstorno] = useState("");
  const emCurso = useRef(false);
  const [salvando, setSalvando] = useState(false);
  const [compromissoAberto, setCompromissoAberto] = useState<Compromisso | null>(null);
  const [movimentoAberto, setMovimentoAberto] = useState<{ id: string; unidade?: string } | null>(null);
  const [gerenciandoProcedimentos, setGerenciandoProcedimentos] = useState(false);
  const [devolvendo, setDevolvendo] = useState(false);
  const contextoOperacao = useRef({ id: operacaoId });
  if (contextoOperacao.current.id !== operacaoId) contextoOperacao.current = { id: operacaoId };
  const contexto = contextoOperacao.current;
  const leitura = useRef(0);
  const carregar = useCallback(async () => {
    if (contexto !== contextoOperacao.current) return;
    const atual = ++leitura.current;
    const revisao = revisaoEscopo.current;
    try {
      setErro(null);
      const dados = await obterOperacao(operacaoId);
      if (atual === leitura.current && contexto === contextoOperacao.current) {
        setOperacao(dados); setRevisaoLida(revisao);
      }
    }
    catch (e) { if (atual === leitura.current && contexto === contextoOperacao.current) setErro(e instanceof Error ? e.message : String(e)); }
  }, [operacaoId]);
  useEffect(() => {
    setOperacao(null); setCancelando(false); setEstornando(null); setCompromissoAberto(null); setLiquidando(null); setGerenciandoProcedimentos(false);
    emCurso.current = false; setSalvando(false);
  }, [operacaoId]);
  useEffect(() => { void carregar(); return () => { leitura.current++; }; }, [carregar, revisaoAtual]);

  const filtrarTransacao = (transacao: TransacaoOperacao): TransacaoOperacao => {
    const sitio = transacao.propriedadeId ?? sitioDaOperacao;
    const referenciaVigente = !privacidade || (modoFinanceiroVigente(privacidade, sitio) != null && revisaoFinanceira(privacidade, sitio) <= revisaoLida);
    return {
      ...transacao,
      bancoReferencia: referenciaVigente ? transacao.bancoReferencia : null,
      movimentos: transacao.movimentos.filter(movimento => vinculoBancarioVigente(privacidade, sitio, movimento.conta.propriedadeId ?? null, revisaoLida)),
    };
  };
  const resumoOriginal = registro?.resumoCancelamento;
  const resumo = resumoOriginal && {
    ...resumoOriginal,
    transacoes: resumoOriginal.transacoes.map(transacao => ({
      ...transacao,
      movimentos: transacao.movimentos.filter(movimento => vinculoBancarioVigente(privacidade, transacao.propriedadeId ?? sitioDaOperacao, movimento.conta.propriedadeId ?? null, revisaoLida)),
    })),
    // O backend agrega todas as transações por conta. Durante a recarga, o resumo
    // só pode exibir uma conta se todas as suas origens continuam visíveis.
    impactosPorConta: resumoOriginal.impactosPorConta.filter(impacto =>
      vinculoBancarioVigente(privacidade, sitioDaOperacao, impacto.conta.propriedadeId ?? null, revisaoLida)
      && resumoOriginal.transacoes.every(transacao => transacao.movimentos.every(movimento =>
        movimento.contaId !== impacto.conta.id || vinculoBancarioVigente(privacidade, transacao.propriedadeId ?? sitioDaOperacao, impacto.conta.propriedadeId ?? null, revisaoLida),
      )),
    ),
  };
  const operacao = registro && {
    ...registro,
    transacoes: registro.transacoes.map(filtrarTransacao),
    compromissos: registro.compromissos.map(compromisso => ({
      ...compromisso,
      liquidacoes: compromisso.liquidacoes?.map(liquidacao => ({ ...liquidacao, transacao: filtrarTransacao(liquidacao.transacao) })),
    })),
    resumoCancelamento: resumo,
  };

  const breadcrumb = <nav aria-label="Navegação estrutural" className="fin-breadcrumb mb-4"><ol className="flex flex-wrap items-center gap-2 text-sm"><li><a href="/financeiro" onClick={(e) => { if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); navegarPara("/financeiro"); } }}>Financeiro</a></li><li aria-hidden><ChevronRight size={14} /></li><li><a href={urlVoltar} onClick={(e) => { if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); onVoltar(); } }}>{rotuloVoltar.replace(/^Voltar (para |ao |à )/, "").replace(/^./, (letra) => letra.toUpperCase())}</a></li><li aria-hidden><ChevronRight size={14} /></li><li aria-current="page">{operacao ? codigoOperacao(operacao.numero) : "Detalhe da operação"}</li></ol></nav>;

  if (!operacao) return <PaginaFinanceira colorida>{breadcrumb}{erro ? <><ErrorBox erro={erro} /><Button variant="outline" onClick={() => { void carregar(); }}>Tentar novamente</Button></> : <SkeletonOperacao />}</PaginaFinanceira>;

  const resumoCancelamento = operacao.resumoCancelamento;
  const usuario = getUsuario();
  const podeVerFolha = !usuario || podeAcessarTab(usuario, "recorrentes");
  const origemDaFolha = operacao.tipo === "FOLHA_SALARIAL";
  const operacaoDePagamentoFolha = operacao.tipo === "PAGAMENTO_FOLHA_SALARIAL";
  const pagamentoFolha = podeVerValores ? operacao.pagamentoFolha : null;
  const preparacaoFolha = podeVerValores && origemDaFolha ? operacao.preparacaoFolha : null;
  const historicoFinanceiro = pagamentoFolha ? operacao.transacoes.filter(t => t.tipo === "REVERSAO") : operacao.transacoes;
  const transacoesOriginais = resumoCancelamento ? resumoCancelamento.transacoes : operacao.transacoes.filter((item) => item.tipo !== "REVERSAO" && item.status === "CONFIRMADA");
  const valorFinanceiro = transacoesOriginais.reduce((soma, item) => soma + Number(item.valorTotal), 0);
  const modoDoRegistro = modoFinanceiroVigente(privacidade, sitioDaOperacao,
    operacao.modoFinanceiro ?? (cobertura === null ? undefined : modoDoSitio(cobertura ?? {}, sitioDaOperacao)),
  );
  const dadosBancariosVigentes = !privacidade || (modoDoRegistro != null && revisaoLida >= revisaoModo);
  const parcelaAbertaAtual = operacao.compromissos.find(item => item.id === compromissoAberto?.id);
  const compromissos = operacao.compromissos.map(compromisso => ({
    ...compromisso,
    propriedadeId: compromisso.propriedadeId ?? operacao.propriedadeId,
    modoFinanceiro: compromisso.modoFinanceiro ?? modoDoRegistro,
    parceiro: compromisso.parceiro ?? operacao.parceiro,
    operacao: { id: operacao.id, numero: operacao.numero, tipo: operacao.tipo, descricao: operacao.descricao },
  }));
  const folhasVinculadas = new Map(compromissos.flatMap(({ itemFolha }) => {
    if (!itemFolha) return [];
    const { competencia, propriedadeId } = itemFolha.folha;
    return [[`${propriedadeId}:${competencia.slice(0, 7)}`, itemFolha] as const];
  }));
  const precisaRetirarDaFolha = podeLancar && !origemDaFolha && !operacaoDePagamentoFolha && folhasVinculadas.size > 0 && operacao.status === "CONFIRMADA";
  const podeCancelarOperacao = podeLancar && (podeAlterarAnimal || !operacao.itens.some(item => item.animalId))
    && !origemDaFolha && !precisaRetirarDaFolha && operacao.status === "CONFIRMADA";
  const gastouSemConta = modoDoRegistro === "GASTOS" || operacao.compromissos.some(item => item.parcelaImediata) || operacao.transacoes.some(t => t.semMovimentoConta);
  const mostraDadosBancarios = podeVerValores && dadosBancariosVigentes && modoDoRegistro === "CONTAS";
  const liquidacoesConfirmadas = operacao.transacoes.filter(t => t.status === "CONFIRMADA" && ["PAGAMENTO", "RECEBIMENTO"].includes(t.tipo));
  const transacoesDaOperacao = new Set(liquidacoesConfirmadas.map(t => t.id));
  const pagoEmOutrasOperacoes = operacao.compromissos.flatMap(c => c.liquidacoes ?? [])
    .filter(l => !l.revogadoEm && l.transacao.status === "CONFIRMADA" && !transacoesDaOperacao.has(l.transacao.id))
    .reduce((soma, l) => soma + (paraCentavos(l.valor) ?? 0), 0);
  const resumoParcelas = preparacaoFolha ? {
    pago: paraCentavos(preparacaoFolha.pago) ?? 0,
    falta: paraCentavos(preparacaoFolha.emAberto) ?? 0,
  } : pagamentoFolha ? {
    pago: pagamentoFolha.baixas.reduce((soma, baixa) => soma + (baixa.ativo ? paraCentavos(baixa.valor) ?? 0 : 0), 0),
    falta: null,
  } : podeVerValores && (operacao.compromissos.length > 0 || liquidacoesConfirmadas.length > 0) && operacao.valorTotal != null
    && operacao.compromissos.every(item => item.saldoExigivel != null)
    ? {
      pago: origemDaFolha
        ? operacao.compromissos.reduce((soma, item) => soma + (paraCentavos(item.valorLiquidado) ?? 0), 0)
        : liquidacoesConfirmadas.reduce((soma, item) => soma + (paraCentavos(item.valorTotal) ?? 0), pagoEmOutrasOperacoes),
      falta: operacao.compromissos.reduce((soma, item) => soma + (paraCentavos(item.saldoExigivel ?? "") ?? 0), 0),
    }
    : null;
  const recebe = operacao.compromissos[0]?.tipo === "RECEBER" || liquidacoesConfirmadas[0]?.tipo === "RECEBIMENTO";
  const valorCompromissos = resumoCancelamento ? resumoCancelamento.compromissos.reduce((soma, item) => soma + Number(item.saldoExigivel), 0) : operacao.compromissos.reduce((soma, item) => soma + Number(item.saldoExigivel ?? item.saldoPendente), 0);
  const animalPorCabeca = (item: ItemOperacao) => !!item.animalId && Number(item.quantidade) === 1 && /^cab/i.test(item.unidade);
  const soAnimaisPorCabeca = operacao.itens.length > 0 && operacao.itens.every(animalPorCabeca);
  // Compra de animais: a forma de preço gravada (#395); nas anteriores, a unidade dos itens ("cab" aparece por cabeça).
  const unidadeAnimais = operacao.itens.find((item) => item.animalId)?.unidade;
  const precoCombinado = operacao.tipo !== "COMPRA_ANIMAIS" ? null : operacao.precoAnimais ? ROTULO_UNIDADE_PRECO[operacao.precoAnimais]
    : unidadeAnimais === "kg" ? ROTULO_UNIDADE_PRECO.KG : unidadeAnimais === "@" ? ROTULO_UNIDADE_PRECO.ARROBA : unidadeAnimais ? ROTULO_UNIDADE_PRECO.CABECA : null;
  const rateioLote = operacao.tipo === "COMPRA_ANIMAIS" && operacao.precoAnimais === "LOTE";
  const quantidadeEstoque = resumoCancelamento ? resumoCancelamento.estoque.length : operacao.movimentosEstoque.filter((item) => item.status === "CONFIRMADO" && item.reversaoDeId == null && !item.revertidoPor).length;
  const algumItemComCentroProprio = operacao.itens.some((item) => item.centroCustoId);
  const perdas = operacao.perdas ?? [];
  const transferencias = operacao.transferencias ?? [];
  const transferencia = operacao.tipo === "TRANSFERENCIA_ESTOQUE";
  const transferenciasElegiveis = transferencias.filter((t) => [t.origem, t.destino].some((p) => p && p.status === "CONFIRMADO" && !p.reversao));

  const confirmarCancelamento = async () => {
    if (!podeCancelarOperacao || emCurso.current || motivo.trim().length < 5) return;
    emCurso.current = true; setSalvando(true); setErro(null);
    try {
      await estornarOperacao(operacao.id, motivo.trim(), ...(operacao.propriedadeId == null ? [] as [] : [operacao.propriedadeId] as [number]));
      if (contexto !== contextoOperacao.current) return;
      setCancelando(false); setMotivo(""); await carregar();
    }
    catch (e) { if (contexto === contextoOperacao.current) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (contexto === contextoOperacao.current) { emCurso.current = false; setSalvando(false); } }
  };

  const confirmarEstorno = async () => {
    if (!podeLancar || !estornando || motivoEstorno.trim().length < 5 || emCurso.current) return;
    emCurso.current = true; setSalvando(true); setErro(null);
    try {
      await estornarTransacao(estornando.id, motivoEstorno.trim(), ...(operacao.propriedadeId == null ? [] as [] : [operacao.propriedadeId] as [number]));
      if (contexto !== contextoOperacao.current) return;
      setEstornando(null); setMotivoEstorno(""); await carregar();
    } catch (e) { if (contexto === contextoOperacao.current) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (contexto === contextoOperacao.current) { emCurso.current = false; setSalvando(false); } }
  };

  return <PaginaFinanceira colorida>
    {breadcrumb}
    <ErrorBox erro={erro} />

    <div className="fin-ficha-operacao">
      <PageHeader titulo={operacao.descricao || TIPO_OPERACAO[operacao.tipo]}
        descricao={precisaRetirarDaFolha ? "Para cancelar esta operação, retire primeiro os compromissos vinculados à folha salarial." : undefined}
        contexto={<div className="fin-ficha-identificacao"><span>{codigoOperacao(operacao.numero)}</span><StatusDetalhe status={operacao.status} /><time dateTime={operacao.data} className="fin-operacao-data"><CalendarDays size={15} aria-hidden /><span className="sr-only">Data da operação: </span>{dataBR(operacao.data)}</time></div>} acao={<>
        {preparacaoFolha && podeVerFolha && operacao.propriedadeId != null && <LinkFolhaCompromisso item={{ folha: { competencia: preparacaoFolha.competencia, propriedadeId: operacao.propriedadeId } }} />}
        {precisaRetirarDaFolha && podeVerFolha && [...folhasVinculadas].map(([chave, item]) => <LinkFolhaCompromisso key={chave} item={item}
          rotulo={folhasVinculadas.size > 1 ? `Ver folha de ${nomeMes(item.folha.competencia.slice(0, 7))}` : undefined} />)}
        {podeLancar && podeAlterarAnimal && podeAcessarArea("pecuaria") && operacao.status === "CONFIRMADA" && operacao.tipo === "COMPRA_ANIMAIS" && itensDeAnimal(operacao).some((item) => situacaoDoAnimal(item, operacao.id)?.estado === "ATIVO") && <Button onClick={() => setDevolvendo(true)}>Devolver cabeças</Button>}
        {podeCancelarOperacao && <Button variant="outline" className="fin-ficha-cancelar" onClick={() => setCancelando(true)}><CircleAlert size={16} aria-hidden />{operacaoDePagamentoFolha ? "Estornar pagamento de folha" : "Cancelar operação"}</Button>}
        {podeLancar && !origemDaFolha && !operacaoDePagamentoFolha && operacao.status === "CANCELADA" && !perdas.length && !transferencia && !(operacao.correcoes?.length) && (!operacao.itens.some((item) => item.animalId) || (podeAlterarAnimal && operacao.tipo === "COMPRA_ANIMAIS" && podeAcessarArea("pecuaria"))) && <Button onClick={() => onCorrigir(operacao)}><FilePenLine size={15} />Criar correção</Button>}
      </>}>
        {operacao.corrigeOperacao && <Button variant="ghost" onClick={() => onAbrir(operacao.corrigeOperacao!.id)} className="mt-2 h-auto whitespace-normal p-0 text-xs font-semibold text-primary">Correção da {codigoOperacao(operacao.corrigeOperacao.numero)}</Button>}
        {operacao.correcoes?.map(correcao => <Button variant="ghost" key={correcao.id} onClick={() => onAbrir(correcao.id)} className="mt-2 h-auto whitespace-normal p-0 block text-xs font-semibold text-primary">Corrigida pela {codigoOperacao(correcao.numero)}</Button>)}
      </PageHeader>
      <div className="fin-ficha-resumo" data-ancora="operacao">
        <dl className="fin-ficha-metadados">
          <DadoOperacao titulo="Tipo de operação" icone={Package}>{TIPO_OPERACAO[operacao.tipo]}</DadoOperacao>
          <DadoOperacao titulo="Parceiro" icone={Building2}>
            {!operacao.parceiro ? "Sem parceiro" : modoAppAtivo()
              ? <ParceiroOperacao parceiro={operacao.parceiro} />
              : <a href={`/financeiro/configuracoes?${new URLSearchParams({ aba: "parceiros", parceiro: operacao.parceiro.id })}`}>{operacao.parceiro.nome}</a>}
          </DadoOperacao>
          {precoCombinado && <DadoOperacao titulo="Preço combinado" icone={Tag}>{precoCombinado}</DadoOperacao>}
          {operacao.centroCusto?.nome && <DadoOperacao titulo={algumItemComCentroProprio ? "Centro padrão" : "Centro de custo"} icone={Layers}>{operacao.centroCusto.nome}</DadoOperacao>}
          <DadoOperacao titulo="Categoria" icone={Tag}>
            {operacao.categoriaNome ?? (() => { const doItens = [...new Set(operacao.itens.map(i => i.categoriaNome).filter(Boolean))]; return doItens.length === 1 ? doItens[0] : doItens.length > 1 ? `${doItens.length} categorias nos itens` : "Sem categoria"; })()}
          </DadoOperacao>
        </dl>
        <div className="fin-ficha-total">
          <h2>{preparacaoFolha ? "Total devido na folha" : transferencia ? "Valor do estoque transferido" : perdas.length ? "Custo da perda" : "Valor da operação"}</h2>
          <strong>{valorVisivel(preparacaoFolha?.devido ?? operacao.valorTotal)}</strong>
          {(gastouSemConta || origemDaFolha || pagamentoFolha || folhasVinculadas.size > 0) && resumoParcelas && <dl className="mt-3 grid gap-2 text-sm">
            <div className="flex flex-wrap justify-between gap-3"><dt>{recebe ? "Recebido" : "Pago"}</dt><dd className="font-semibold tabular-nums">{brl(deCentavos(resumoParcelas.pago))}</dd></div>
            {resumoParcelas.falta != null && <div className="flex flex-wrap justify-between gap-3"><dt>{recebe ? "A receber" : "A pagar"}</dt><dd className="font-semibold tabular-nums">{brl(deCentavos(resumoParcelas.falta))}</dd></div>}
          </dl>}
        </div>
      </div>
      {!podeVerValores && <p role="status" className="px-5 pb-4 text-sm text-muted-foreground">Valores financeiros ocultos pelo seu perfil. Quantidades, vínculos e histórico operacional continuam disponíveis.</p>}

    <div className="fin-ficha-grid">
        {pagamentoFolha && <PagamentoFolhaDetalhe pagamento={pagamentoFolha} propriedadeId={operacao.propriedadeId}
          mostrarConta={mostraDadosBancarios} mostrarBanco={podeVerValores && dadosBancariosVigentes} podeVerFolha={podeVerFolha} />}
        {transferencia && <div id="estoque-operacao" tabIndex={-1} className="lg:col-span-2">{transferencias.length ? <Transferencias transferencias={transferencias} /> : <p className="p-6 text-sm text-ink-3">Transferência sem movimentos originais identificados.</p>}</div>}
        {!transferencia && (perdas.length > 0 || operacao.itens.length > 0) && <section className="fin-operacao-secao fin-ficha-itens min-w-0"><h2 className="flex items-center gap-3 text-base font-semibold text-ink"><span className="fin-section-icon"><Package aria-hidden /></span>{perdas.length ? "Perda de estoque" : "Itens da operação"}<span className="fin-ficha-contagem" aria-hidden>{perdas.length || operacao.itens.length} {(perdas.length || operacao.itens.length) === 1 ? "item" : "itens"}</span></h2><div className="fin-operacao-itens mt-3 grid gap-3">{perdas.length ? perdas.map((perda) => <div key={perda.movimentoId} className="space-y-2 break-words text-sm">
          <a className="font-semibold underline" href={`/estoque/produtos/${perda.produtoId}`}>{perda.produtoNome}</a>
          <p>{Number(perda.quantidade).toLocaleString("pt-BR")} {perda.unidade} perdidos</p>
          <p>Sítio: {perda.sitio?.nome ?? "Sítio não registrado"}</p>
          <p>Motivo: {perda.motivo ?? "Motivo não registrado"}</p>
          {perda.lotes.length ? <ul className="space-y-2">{perda.lotes.map((lote, indice) => <li key={`${lote.id}-${indice}`} className="text-xs text-ink-3">Lote do produto: {lote.nome || lote.codigo} · {Number(lote.quantidade).toLocaleString("pt-BR")} {perda.unidade} · {lote.validade ? `Validade ${dataBR(lote.validade)}` : "Validade não informada"}</li>)}</ul> : <p className="text-xs text-ink-3">Sem lotes do produto vinculados.</p>}
        </div>) : operacao.itens.length ? <>
          <TabelaFinanceira icone={ICONES_TABELA.produto} rotulo="Itens da operação" itens={operacao.itens} chaveDe={item => item.id} podeAbrir={item => !!destinoItem(item)} onAbrir={item => { const destino = destinoItem(item); if (destino) navegarPara(destino); }} rodape={{ produto: "Total dos itens", total: valorVisivel(operacao.itens.every(item => item.valorTotal != null) ? deCentavos(operacao.itens.reduce((total, item) => total + (paraCentavos(item.valorTotal) ?? 0), 0)) : null) }} colunas={[
            { chave: "produto", titulo: operacao.tipo === "COMPRA_ANIMAIS" || operacao.itens.some((item) => item.animalId) ? "Item" : "Produto", principal: true, larguraMinima: 180, larguraFlexivel: true, celula: item => <div><strong>{item.produtoId ? <a className="fin-ficha-item-link" href={`/estoque/produtos/${item.produtoId}`} onClick={evento => { evento.stopPropagation(); if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button !== 0) return; evento.preventDefault(); navegarPara(`/estoque/produtos/${item.produtoId}`); }}>{item.descricao}</a> : item.animalId && podeAcessarArea("pecuaria") ? <a className="fin-ficha-item-link" href={linkFichaAnimal(item.animalId)} onClick={evento => { evento.stopPropagation(); if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button !== 0) return; evento.preventDefault(); navegarPara(linkFichaAnimal(item.animalId!)); }}>{item.descricao}</a> : item.descricao}</strong><p className="fin-ficha-item-categoria">{item.categoriaNome ?? "Sem categoria"} · {item.centroCustoNome ?? operacao.centroCusto?.nome ?? "Sem centro"}{rateioLote && item.animalId ? " · valor rateado do lote" : ""}</p>{item.embalagemSnapshot && <p className="mt-1 text-xs tabular-nums text-ink-3">{descreverConversaoEmbalagem(item.quantidade, embalagemDoSnapshot(item.embalagemSnapshot), Number(item.embalagemSnapshot.quantidadeEstoque))}</p>}</div> },
            ...(operacao.itens.some((item) => item.animal?.situacao) ? [{ chave: "situacao", titulo: "Situação do animal", larguraMinima: 190, celula: (item: ItemOperacao) => { const situacao = situacaoDoAnimal(item, operacao.id); if (!situacao) return null; return situacao.estado === "DEVOLVIDO" && situacao.devolucao.id !== operacao.id ? <Button variant="ghost" onClick={() => onAbrir(situacao.devolucao.id)} className="h-auto whitespace-normal p-0 text-xs font-semibold text-primary underline">{situacao.rotulo}</Button> : <span className="text-xs">{situacao.rotulo}</span>; } }] : []),
            // Mínimos enxutos: ao lado de Compromissos a caixa tem ~500px e a tabela deve caber sem rolagem.
            // Animal por cabeça: "1 cab" e valor unitário repetem o total; a linha mostra um único valor.
            ...(soAnimaisPorCabeca ? [] : [
              { chave: "quantidade", titulo: "Quantidade", alinhamento: "direita" as const, larguraMinima: 96, celula: (item: ItemOperacao) => animalPorCabeca(item) ? "" : `${Number(item.quantidade).toLocaleString("pt-BR")} ${item.unidade === UNIDADE_EMBALAGEM ? rotuloEmbalagem(item.embalagemSnapshot ? embalagemDoSnapshot(item.embalagemSnapshot) : undefined, Number(item.quantidade)) : item.unidade}` },
              { chave: "unitario", titulo: "Valor unitário", alinhamento: "direita" as const, larguraMinima: 112, celula: (item: ItemOperacao) => animalPorCabeca(item) ? "" : <>{valorVisivel(item.valorUnitario, brlUnitario)}{podeVerValores && item.valorUnitario != null && item.embalagemSnapshot && <span className="block text-xs text-ink-3">por {rotuloEmbalagem(embalagemDoSnapshot(item.embalagemSnapshot), 1)}</span>}</> },
            ]),
            { chave: "total", titulo: soAnimaisPorCabeca ? "Valor do animal" : "Total", alinhamento: "direita", larguraMinima: 104, celula: item => <strong>{valorVisivel(item.valorTotal)}</strong> },
          ]} />
        </> : <p className="text-sm text-ink-3">Categoria: {operacao.categoriaNome ?? "Sem categoria"}</p>}</div></section>}
      {operacao.compromissos.length > 0 && <section id="compromissos-operacao" tabIndex={-1} className="fin-operacao-secao fin-ficha-compromissos min-w-0"><h2 className="flex items-center gap-3 text-base font-semibold text-ink"><span className="fin-section-icon"><CalendarDays aria-hidden /></span>Compromissos<span className="fin-ficha-contagem" aria-hidden>{operacao.compromissos.length}</span></h2>
        <div className="fin-ficha-parcelas">{compromissos.map(compromisso => {
          const parcial = compromisso.status === "PARCIAL";
          const cancelado = compromisso.status === "CANCELADO";
          const receber = compromisso.tipo === "RECEBER";
          const numero = compromisso.numeroParcela && compromisso.totalParcelas ? `Parcela ${compromisso.numeroParcela}/${compromisso.totalParcelas}` : "Parcela";
          const titulo = compromisso.parcelaImediata ? receber ? "Recebimento na operação" : "Pagamento na operação"
            : gastouSemConta ? numero : parcial || cancelado ? "Valor da parcela" : receber ? "A receber" : "A pagar";
          const restante = compromisso.saldoExigivel ?? (cancelado ? null : compromisso.saldoPendente);
          const valor = gastouSemConta || parcial || cancelado ? compromisso.valorOriginal : compromisso.saldoExigivel;
          return <button type="button" key={compromisso.id} data-ancora={`compromisso-${compromisso.id}`} className="fin-ficha-parcela" data-situacao={compromisso.status} data-tipo={compromisso.tipo} onClick={() => setCompromissoAberto(compromisso)}>
            <span className="fin-ficha-parcela-resumo">
              <span><span className="fin-ficha-parcela-tipo">{titulo}</span><strong className="fin-ficha-parcela-valor">{valorVisivel(valor)}</strong></span>
              <StatusDetalhe status={compromisso.status} rotulo={gastouSemConta && compromisso.status === "LIQUIDADO" ? receber ? "Recebida" : "Paga" : undefined} />
            </span>
            {(parcial || cancelado) && podeVerValores && <span className="mt-3 flex w-full flex-wrap gap-x-5 gap-y-2 text-xs">
              {parcial && <span className="text-muted-foreground">{receber ? "Recebido" : "Pago"} <strong className="block tabular-nums text-foreground">{brl(compromisso.valorLiquidado)}</strong></span>}
              <span className="text-muted-foreground">{receber ? "Restante a receber" : "Restante a pagar"} <strong className="block tabular-nums text-foreground">{brl(restante)}</strong></span>
            </span>}
            <span className="fin-ficha-parcela-campo fin-ficha-vencimento"><span>{compromisso.parcelaImediata ? "Data da operação" : "Vencimento"}</span><strong><CalendarDays size={16} aria-hidden />{dataBR(compromisso.dataVencimento)}</strong></span>
            <span className="fin-ficha-parcela-campo"><span>Descrição do compromisso</span><strong>{tituloCompromisso(gastouSemConta && !compromisso.parcelaImediata ? { ...compromisso, totalParcelas: null } : compromisso)}</strong></span>
            <span className="fin-ficha-parcela-acao">Ver compromisso<ArrowRight size={16} aria-hidden /></span>
          </button>;
        })}</div>
      </section>}

      {!transferencia && operacao.movimentosEstoque.length > 0 && <section id="estoque-operacao" tabIndex={-1} className="fin-operacao-secao fin-ficha-estoque"><h2 className="flex items-center gap-3 text-base font-semibold"><span className="fin-section-icon"><Package aria-hidden /></span>Movimentos de estoque<span className="fin-ficha-contagem" aria-hidden>{operacao.movimentosEstoque.length}</span></h2>
        <div className="fin-ficha-movimentos">{operacao.movimentosEstoque.map(m => {
          const item = operacao.itens.find(i => i.produtoId === m.produtoId);
          const unidadeEstoque = item?.embalagemSnapshot?.unidadeEstoque ?? m.produto?.unidade;
          const unidade = unidadeEstoque ? rotuloUnidade(unidadeEstoque) : item?.unidade === UNIDADE_EMBALAGEM ? undefined : item?.unidade;
          const produto = item?.descricao ?? m.produto?.nome;
          return <button type="button" key={m.id} onClick={() => setMovimentoAberto({ id: m.id, unidade })} className="fin-ficha-movimento text-left"><Package size={22} aria-hidden /><span className="fin-ficha-movimento-produto"><strong>{m.tipo === "ENTRADA" ? "Entrada" : m.tipo === "SAIDA" ? "Saída" : "Ajuste"} #{m.seq}</strong><span>{Number(m.quantidade).toLocaleString("pt-BR")}{unidade && ` ${unidade}`}{produto && ` · ${produto}`}</span></span><Badge variant="secondary" data-fin-tom={m.status === "CONFIRMADO" ? "entrada" : "neutro"} className="fin-selo">{m.status === "CONFIRMADO" ? "Confirmado" : m.status === "REVERTIDO" ? "Revertido" : m.status}</Badge><span className="fin-ficha-movimento-acao"><span className="max-sm:sr-only">Ver movimento</span><ArrowRight size={16} aria-hidden /></span></button>;
        })}</div>
      </section>}

      {historicoFinanceiro.length > 0 && <section data-fin-tom="info" className="fin-operacao-secao min-w-0"><h2 className="flex items-center gap-3 text-base font-semibold text-ink"><span className="fin-section-icon"><ArrowUpDown aria-hidden /></span>Histórico financeiro<span className="fin-ficha-contagem" aria-hidden>{historicoFinanceiro.length}</span></h2>
        <TabelaFinanceira rotulo="Transações da operação" itens={historicoFinanceiro} chaveDe={t => t.id} ancoraDe={t => `transacao-${t.id}`} compacta colunas={[
          { chave: "transacao", titulo: "Transação", principal: true, larguraMinima: 150, celula: t => <strong>{t.tipo === "PAGAMENTO" ? "Pagamento" : t.tipo === "RECEBIMENTO" ? "Recebimento" : t.tipo === "REVERSAO" ? "Estorno" : TIPOS_TRANSACAO[t.tipo] ?? t.tipo} #{t.seq}</strong> },
          { chave: "data", titulo: "Data", larguraMinima: 110, celula: t => dataBR(t.data ?? operacao.data) },
          { chave: "forma", titulo: "Forma", larguraMinima: 120, celula: t => t.formaPagamento ? FORMAS_PAGAMENTO[t.formaPagamento] ?? t.formaPagamento : "—" },
          ...(mostraDadosBancarios && historicoFinanceiro.some(t => t.movimentos.length > 0) ? [{ chave: "conta", titulo: "Conta", larguraMinima: 160, celula: (t: TransacaoOperacao) => t.movimentos.length ? <span className="grid gap-1">{t.movimentos.map(movimento => <span key={movimento.id}>{movimento.direcao === "ENTRADA" ? "Entrada" : "Saída"} em <LinkConta contaId={movimento.contaId} movimentoId={movimento.id} nome={movimento.conta.nome} /></span>)}</span> : "—" }] : []),
          ...(podeVerValores && dadosBancariosVigentes && historicoFinanceiro.some(t => t.bancoReferencia) ? [{ chave: "banco", titulo: "Banco de referência", larguraMinima: 142, celula: (t: TransacaoOperacao) => t.bancoReferencia ?? "—" }] : []),
          { chave: "situacao", titulo: "Situação", larguraMinima: 120, celula: t => <StatusDetalhe status={t.status} /> },
          { chave: "valor", titulo: "Valor", alinhamento: "direita", larguraMinima: 110, celula: t => <strong className="fin-valor">{valorVisivel(t.valorTotal)}</strong> },
          ...(podeLancar && !operacaoDePagamentoFolha && operacao.status === "CONFIRMADA" && operacao.transacoes.some(t => t.status === "CONFIRMADA" && ["PAGAMENTO", "RECEBIMENTO"].includes(t.tipo)) ? [{ chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: 120, celula: (t: TransacaoOperacao) => t.status === "CONFIRMADA" && ["PAGAMENTO", "RECEBIMENTO"].includes(t.tipo) ? <Button variant="outline" disabled={salvando} aria-label={`Estornar ${t.tipo === "PAGAMENTO" ? "pagamento" : "recebimento"} #${t.seq}`} onClick={() => { setErro(null); setMotivoEstorno(""); setEstornando(t); }}>Estornar</Button> : null }] : []),
        ]} />
      </section>}
      <DocumentosDaOperacao key={operacao.id} operacao={operacao} podeLancar={podeLancar} />
      {operacao.tipo === "SERVICO" && <section data-fin-tom="info" className="fin-operacao-secao min-w-0"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-3 text-base font-semibold text-ink"><span className="fin-section-icon"><Stethoscope aria-hidden /></span>Procedimentos do atendimento</h2>{podeLancar && operacao.status === "CONFIRMADA" && operacao.propriedadeId && podeGerenciarProcedimentosServico() && <Button variant="outline" onClick={() => setGerenciandoProcedimentos(true)}>Gerenciar procedimentos</Button>}</div><ProcedimentosAtendimento itens={operacao.procedimentosServico ?? []} /></section>}
      {operacao.tipo !== "SERVICO" && <VinculosPecuaria operacaoId={operacao.id} />}
    </div>
    </div>
    {gerenciandoProcedimentos && operacao.propriedadeId && <GerenciarProcedimentosServico key={operacao.id} servicoId={operacao.id} propriedadeId={operacao.propriedadeId} onFechar={() => setGerenciandoProcedimentos(false)} onSalvo={carregar} />}
    {cancelando && podeCancelarOperacao && operacaoDePagamentoFolha && <DialogFinanceiro titulo="Estornar pagamento de folha" onClose={() => { if (!emCurso.current) setCancelando(false); }} tom="alerta"
      rodape={<div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={salvando} onClick={() => setCancelando(false)}>Manter pagamento</Button>
        <Button variant="destructive" disabled={salvando || motivo.trim().length < 5} onClick={() => void confirmarCancelamento()} aria-busy={salvando || undefined}>{salvando ? "Estornando…" : "Confirmar estorno"}</Button>
      </div>}>
      <div className="space-y-4 p-5">
        <ErrorBox erro={erro} />
        <p className="text-sm">O estorno reabre os valores baixados nesta operação e preserva o histórico da folha.</p>
        {pagamentoFolha?.debitos.some(d => d.conciliado) && <p className="text-sm">Os débitos conciliados permanecerão no extrato com suas outras alocações.</p>}
        {pagamentoFolha?.debitos.some(d => !d.conciliado) && <p className="text-sm">As saídas registradas por esta operação serão revertidas.</p>}
        <label className="grid gap-1.5 text-sm font-medium">Motivo do estorno *
          <Textarea required minLength={5} maxLength={300} value={motivo} onChange={e => setMotivo(e.target.value)} disabled={salvando} />
        </label>
      </div>
    </DialogFinanceiro>}
    {cancelando && podeCancelarOperacao && !operacaoDePagamentoFolha && <DialogFinanceiro icon={Ban} tom="alerta" titulo="Cancelar operação" eyebrow="Revisão obrigatória" onClose={() => { if (!salvando) setCancelando(false); }} rodape={<><Button variant="destructive" disabled={salvando || motivo.trim().length < 5} onClick={confirmarCancelamento} aria-busy={salvando || undefined}>{salvando && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}{salvando ? "Cancelando…" : "Confirmar cancelamento"}</Button></>}><ErrorBox erro={erro} /><div className="mt-5 space-y-2 rounded-xl border border-destructive/25 bg-[var(--fin-danger-bg)] p-4 text-sm text-destructive">{transferencia && transferenciasElegiveis.length > 0 && <p>• Reverter {transferenciasElegiveis.length} deslocamento{transferenciasElegiveis.length === 1 ? "" : "s"} de estoque.</p>}{!transferencia && quantidadeEstoque > 0 && <p>• Reverter {quantidadeEstoque} movimento{quantidadeEstoque === 1 ? "" : "s"} de estoque.</p>}{transacoesOriginais.length > 0 && <p>• Estornar {transacoesOriginais.length} transação{transacoesOriginais.length === 1 ? "" : "ões"} financeira{transacoesOriginais.length === 1 ? "" : "s"}, totalizando {brl(valorFinanceiro)}.</p>}{(resumoCancelamento?.compromissos.length ?? operacao.compromissos.length) > 0 && <p>• Cancelar {resumoCancelamento?.compromissos.length ?? operacao.compromissos.length} compromisso(s), com saldo exigível de {brl(valorCompromissos)}.</p>}</div>{resumoCancelamento && <div className="mt-4 space-y-3 rounded-xl border border-border p-4 text-sm"><strong>Efeitos elegíveis para este cancelamento</strong>{resumoCancelamento.transacoes.map((transacao) => <div key={transacao.id} className="rounded-lg bg-surface-2 p-3"><p><strong>{TIPOS_TRANSACAO[transacao.tipo] ?? transacao.tipo} · {brl(transacao.valorTotal)}</strong> · {dataBR(transacao.data)}</p>{mostraDadosBancarios && transacao.movimentos.map((movimento) => <p key={movimento.id} className="mt-1 text-xs text-ink-3">{movimento.direcaoInversa === "ENTRADA" ? "Entrada" : "Saída"} inversa em <LinkConta contaId={movimento.contaId} movimentoId={movimento.id} nome={movimento.conta.nome} /> · {brl(movimento.valor)}</p>)}</div>)}{transferencia && <Transferencias transferencias={transferenciasElegiveis} />}{!transferencia && resumoCancelamento.estoque.map((movimento) => <p key={movimento.id} className="text-xs text-ink-3">Reverter {movimento.tipo === "ENTRADA" ? "entrada" : movimento.tipo === "SAIDA" ? "saída" : "ajuste"} de {Number(movimento.quantidade).toLocaleString("pt-BR")} {movimento.unidade} de {movimento.produtoNome}.</p>)}{resumoCancelamento.compromissos.map((compromisso) => <p key={compromisso.id}>Parcela {compromisso.numeroParcela ?? compromisso.id}: pago {brl(compromisso.valorLiquidado)}, saldo a cancelar {brl(compromisso.saldoExigivel)}.</p>)}{mostraDadosBancarios && resumoCancelamento.impactosPorConta.map((impacto) => <p key={impacto.conta.id} className="text-xs text-ink-3">{impacto.conta.nome}: impacto no saldo {impactoLiquido(impacto).texto}</p>)}</div>}<ErrorBox erro={erro} /><label className="mt-5 block text-sm font-medium">Motivo do cancelamento *<Textarea aria-label="Motivo do cancelamento" maxLength={300} disabled={salvando} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Explique por que esta operação precisa ser cancelada" className="mt-1.5 min-h-24 w-full rounded-lg border border-border bg-card p-3 font-normal" /></label></DialogFinanceiro>}
    {movimentoAberto && <MovimentoEstoqueModal movimentoId={movimentoAberto.id} propriedadeId={operacao.propriedadeId} unidade={movimentoAberto.unidade} onFechar={() => setMovimentoAberto(null)} />}
    {devolvendo && <DevolucaoAnimais operacao={operacao} onFechar={() => setDevolvendo(false)} onCriada={(devolucao) => { setDevolvendo(false); onAbrir(devolucao.id); }} />}
    {compromissoAberto && <DialogFinanceiro tom="pendente" titulo="Detalhe da parcela" icon={CalendarDays} onClose={() => setCompromissoAberto(null)}><div><HistoricoLiquidacoes compromisso={parcelaAbertaAtual ? { ...compromissoAberto, liquidacoes: parcelaAbertaAtual.liquidacoes } : compromissoAberto} mostraDadosBancarios={mostraDadosBancarios} mostraBancoReferencia={dadosBancariosVigentes} podeVerValores={podeVerValores} podeLancar={podeLancar} onEstornado={async () => { if (contexto !== contextoOperacao.current) return; await carregar(); if (contexto === contextoOperacao.current) setCompromissoAberto(null); }} />
      {podeVerFolha && compromissoAberto.itemFolha && <div className="mt-4"><LinkFolhaCompromisso compromisso={compromissoAberto} /></div>}
      {config && podeLancar && !origemDaFolha && !compromissoAberto.itemFolha && ["PENDENTE", "PARCIAL"].includes(compromissoAberto.status) && <Button className="mt-4 max-sm:w-full" onClick={() => { setLiquidando(compromissoAberto); setCompromissoAberto(null); }}>{compromissoAberto.tipo === "PAGAR" ? "Registrar pagamento" : "Registrar recebimento"}</Button>}
      </div></DialogFinanceiro>}
    {liquidando && podeLancar && config && <LiquidarCompromissoModal compromisso={liquidando} contas={config.contas} cobertura={config} onClose={() => setLiquidando(null)} onLiquidado={carregar} onErro={setErro} />}
    {estornando && podeLancar && <DialogFinanceiro icon={Undo2} tom="alerta" titulo="Estornar transação" onClose={() => { if (!emCurso.current) setEstornando(null); }} rodape={<><Button variant="destructive" disabled={salvando || motivoEstorno.trim().length < 5} onClick={() => { void confirmarEstorno(); }} aria-busy={salvando || undefined}>{salvando && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}{salvando ? "Estornando…" : "Confirmar estorno"}</Button></>}><ErrorBox erro={erro} /><p className="text-sm leading-6">O valor de {brl(estornando.valorTotal)} será estornado{estornando.semMovimentoConta || !mostraDadosBancarios || !operacao.transacoes.find(item => item.id === estornando.id)?.movimentos.length ? "." : " na conta."}</p><p className="mt-3 text-xs text-ink-3">O estorno será registrado na data de hoje, que precisa estar em um período aberto.</p><label className="mt-5 block text-sm font-medium">Motivo do estorno<Textarea disabled={salvando} maxLength={300} value={motivoEstorno} onChange={e => setMotivoEstorno(e.target.value)} className="mt-1.5 min-h-24 w-full rounded-lg border border-border p-3 font-normal" /></label></DialogFinanceiro>}
  </PaginaFinanceira>;
}
