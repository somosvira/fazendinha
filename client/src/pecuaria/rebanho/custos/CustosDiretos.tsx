import { createPortal } from "react-dom";
import { CircleDollarSign } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DateRangePicker, formatRangeLabel, isoDate, type DateRange } from "../../../components/DateRangePicker";
import { getHoje } from "../../../lib/hoje";
import { descricaoCusto, ultimosDozeMeses } from "./apresentacao";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { RebanhoApiError } from "../api";
import { podeEditarCustos } from "./permissoes";
import { obterCustos, type CustosDTO, type EscopoCustos, type Componente } from "./api";
import { ResumoCustosDiretos } from "./ResumoCustosDiretos";
import { EditorClassificacaoCusto } from "./EditorClassificacaoCusto";
import { VinculosPreparatorios } from "./VinculosPreparatorios";
import { Button } from "../../../components/ui/button";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import "./custos-diretos.css";

type Props = { listaComposicao?: boolean; edicaoPorModal?: boolean; identificacaoAnimal?: string; portalAjuste?: HTMLElement | null; mediaPorTentativa?: boolean; secoesEstaticas?: boolean; somenteClassificacao?: boolean; aoAlterarRascunho?: (alterado: boolean) => void; aoGravar?: (ocupado: boolean) => void; aoSalvar?: () => void; fatoEmConsulta?: Pick<Componente, "tipoFonte" | "fonteId">; linksJaExibidos?: readonly string[]; mostrarTitulo?: boolean; propriedadeId: number; podeLancar: boolean; finalidadeInicial?: "REPRODUCAO" | "SANIDADE" | "ROTINA" } & EscopoCustos;

export function CustosDiretos(props: Props) {
  // Uma nova identidade inicia filtros e rascunhos próprios, sem herdar o sítio anterior.
  const chave = JSON.stringify([props.propriedadeId, props.animalId, props.tentativaId, props.participacaoId, props.aplicacaoId, props.exameId, props.manejoId, props.programacaoId, props.finalidadeInicial]);
  return <ComposicaoCustos key={chave} {...props} />;
}

function ComposicaoCustos({ listaComposicao, edicaoPorModal = false, identificacaoAnimal, portalAjuste, mediaPorTentativa = false, secoesEstaticas = false, somenteClassificacao = false, aoAlterarRascunho, aoGravar, aoSalvar, propriedadeId, podeLancar, finalidadeInicial, mostrarTitulo = true, fatoEmConsulta, linksJaExibidos, ...escopo }: Props) {
  const [edicao, setEdicao] = useState<"classificacao" | "preparatorios" | null>(null);
  const ajustando = edicao !== null;
  const [acoesAjuste, setAcoesAjuste] = useState<HTMLDivElement | null>(null);
  const [rascunhoLocal,setRascunhoLocal]=useState(false);
  const [resposta, setResposta] = useState<CustosDTO | null>(null);
  const [respostaIdentidade, setRespostaIdentidade] = useState("");
  const [erroConsulta, setErroConsulta] = useState("");
  const [erroEnvio, setErroEnvio] = useState("");
  const [conflitoClassificacao, setConflitoClassificacao] = useState(false);
  const [rascunhoId, setRascunhoId] = useState(0);
  const acionador = useRef<HTMLButtonElement | null>(null);
  const focoAposSalvar = useRef<HTMLButtonElement | null>(null);
  const secao = useRef<HTMLElement | null>(null);
  const enviando = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [periodo, setPeriodo] = useState<DateRange>(() => escopo.animalId ? ultimosDozeMeses(getHoje()) : { start: null, end: null });
  const [atalho, setAtalho] = useState(escopo.animalId ? "12m" : "todos");
  const [erroPeriodo, setErroPeriodo] = useState("");
  const inicio = periodo.start ? isoDate(periodo.start) : "";
  const fim = periodo.end ? isoDate(periodo.end) : "";
  const [finalidade, setFinalidade] = useState<string>(finalidadeInicial ?? "");
  const [pagina, setPagina] = useState(1);
  const [fontesPagina,setFontesPagina]=useState(1);
  const [preparosPagina,setPreparosPagina]=useState(1);
  const [atualizacao, setAtualizacao] = useState(0);
  const [motivo, setMotivo] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const podeEditar = podeEditarCustos(podeLancar);
  const { animalId, tentativaId, participacaoId, aplicacaoId, exameId, manejoId, programacaoId } = escopo;
  const identidade = JSON.stringify([propriedadeId, animalId, tentativaId, participacaoId, aplicacaoId, exameId, manejoId, programacaoId]);
  const contextoAtual = useRef({ identidade });
  if (contextoAtual.current.identidade !== identidade) contextoAtual.current = { identidade };
  const contexto = contextoAtual.current;
  const sequencia = useRef(0);
  const consulta = JSON.stringify([identidade, inicio, fim, pagina, finalidade,fontesPagina,preparosPagina]);
  const bruto = respostaIdentidade === consulta ? resposta : null;
  const dados = bruto ? { ...bruto, componentes: bruto.componentes.map(c => ({ ...c, descricao: descricaoCusto(c.descricao) })), fontes: bruto.fontes.map(f => ({ ...f, descricao: descricaoCusto(f.descricao) })), atribuicoesPreparos: bruto.atribuicoesPreparos.map(a => ({ ...a, descricao: descricaoCusto(a.descricao) })) } : null;

  const carregar = useCallback(async () => {
    const pedido = ++sequencia.current;
    setCarregando(true);
    setResposta(null);
    setErroConsulta("");
    try {
      const r = await obterCustos({ animalId, tentativaId, participacaoId, aplicacaoId, exameId, manejoId, programacaoId }, propriedadeId, inicio, fim, pagina, finalidade,fontesPagina,preparosPagina);
      if (contexto === contextoAtual.current && pedido === sequencia.current) {
        setResposta(r);
        setRespostaIdentidade(consulta);
        setErroConsulta("");
      }
    } catch (e) {
      if (contexto === contextoAtual.current && pedido === sequencia.current) {
        setResposta(null);
        setErroConsulta(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (contexto === contextoAtual.current && pedido === sequencia.current) setCarregando(false);
    }
  }, [animalId, tentativaId, participacaoId, aplicacaoId, exameId, manejoId, programacaoId, propriedadeId, inicio, fim, pagina, finalidade,fontesPagina,preparosPagina, contexto, consulta]);

  useEffect(() => { void carregar(); return () => { sequencia.current += 1; }; }, [carregar, atualizacao]);
  useEffect(() => {
    setFontesPagina(1);setPreparosPagina(1);setMotivo(""); setErroConsulta(""); setErroEnvio(""); setConflitoClassificacao(false); setOcupado(false); setPagina(1); setChave(crypto.randomUUID());
  }, [identidade]);

  const alterar = () => { setRascunhoLocal(true); setChave(crypto.randomUUID()); aoAlterarRascunho?.(true); };
  async function gravar(acao: () => Promise<unknown>, tipo?: "classificacao") {
    if (enviando.current || tipo === "classificacao" && conflitoClassificacao) return;
    enviando.current = true;
    setOcupado(true);
    aoGravar?.(true);
    setErroEnvio("");
    try {
      await acao();
      if (contexto === contextoAtual.current) {
        if (edicao) {
          focoAposSalvar.current = acionador.current;
          fecharAjuste();
        } else {
          setRascunhoLocal(false);
          aoAlterarRascunho?.(false);
          if (tipo === "classificacao") {
            setRascunhoId(v => v + 1);
            setMotivo("");
          }
        }
        aoSalvar?.();
        setAtualizacao(v => v + 1);
        setChave(crypto.randomUUID());
      }
    } catch (e) {
      if (contexto === contextoAtual.current) {
        if (tipo === "classificacao" && e instanceof RebanhoApiError && e.status === 409)
          setConflitoClassificacao(true);
        setErroEnvio(e instanceof Error ? e.message : String(e));
      }
    } finally {
      enviando.current = false;
      if (contexto === contextoAtual.current) { setOcupado(false); aoGravar?.(false); }
    }
  }

  function mudarPeriodo(range: DateRange) {
    if (!range.start || !range.end || !Number.isFinite(range.start.getTime()) || !Number.isFinite(range.end.getTime()) || range.start > range.end) {
      setErroPeriodo("Informe um período válido, com fim igual ou posterior ao início.");
      return;
    }
    setErroPeriodo(""); setPeriodo(range); setAtalho("personalizado"); setPagina(1);
  }
  useEffect(() => {
    if (carregando || edicao || !focoAposSalvar.current) return;
    const alvo = focoAposSalvar.current;
    const quadro = requestAnimationFrame(() => {
      focoAposSalvar.current = null;
      if (alvo.isConnected && !alvo.disabled) alvo.focus({ preventScroll: true });
      else secao.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(quadro);
  }, [carregando, edicao, atualizacao]);

  function abrirEdicao(tipo: "classificacao" | "preparatorios", origem: HTMLButtonElement) {
    acionador.current = origem;
    setEdicao(tipo);
  }

  function reiniciarClassificacao() {
    setRascunhoId(v => v + 1);
    setRascunhoLocal(false);
    setMotivo("");
    setErroEnvio("");
    setConflitoClassificacao(false);
    aoAlterarRascunho?.(false);
    void carregar();
  }

  const visivel = !!dados && !carregando;
  const temFontes = Boolean(dados?.fontes.length);
  const temOutrasPaginas = Boolean(dados?.fontesPaginadas && dados.fontesPaginadas.total > 0);
  const abrirAjuste = mediaPorTentativa && podeEditar && <Button variant="outline"
    disabled={!visivel || !temFontes} onClick={e => abrirEdicao("classificacao", e.currentTarget)}>Ajustar custos</Button>;
  function fecharAjuste() {
    setEdicao(null);
    setErroEnvio("");
    setConflitoClassificacao(false);
    setRascunhoLocal(false);
    setMotivo("");
    setFontesPagina(1);
    aoAlterarRascunho?.(false);
  }
  const filtroFinalidade = <label className="min-w-48 text-sm">Finalidade do custo<SelectCampo className={classeInput} value={finalidade} onValueChange={valorSelecionado => { setFinalidade(valorSelecionado); setPagina(1); setFontesPagina(1); setPreparosPagina(1); }}>
        <option value="">Todas as finalidades</option><option value="REPRODUCAO">Reprodução</option><option value="SANIDADE">Sanidade</option><option value="ROTINA">Rotina/manutenção</option><option value="SEM_CLASSIFICACAO">Sem classificação</option>
      </SelectCampo></label>;
  return <section ref={secao} tabIndex={-1} className={mostrarTitulo ? "custos-diretos space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5" : "custos-diretos space-y-4"} aria-label="Composição dos custos diretos">
    {mostrarTitulo && <h3 className="text-lg font-semibold">Custos diretos</h3>}
    {!somenteClassificacao && !mediaPorTentativa && !tentativaId && <div className="custos-diretos-filtros">
      <label className="min-w-56 text-sm">Período<SelectCampo className={classeInput} value={atalho} onValueChange={valorSelecionado => {
        setAtalho(valorSelecionado); setErroPeriodo(""); setPagina(1);
        if (valorSelecionado === "12m") setPeriodo(ultimosDozeMeses(getHoje()));
        if (valorSelecionado === "todos") setPeriodo({ start: null, end: null });
      }}>
        <option value="12m">Últimos 12 meses</option><option value="todos">Todo o período</option><option value="personalizado" disabled>Personalizado</option>
      </SelectCampo></label>
      {filtroFinalidade}
      <DateRangePicker value={periodo} onChange={mudarPeriodo} showPresets={false} triggerAriaLabel="Personalizar período dos custos" triggerLabel={<>Personalizar período{periodo.start && periodo.end ? ` · ${formatRangeLabel(periodo)}` : ""}</>} />
    </div>}
    {mediaPorTentativa && !somenteClassificacao && <div className="custos-ficha-controles">{animalId && filtroFinalidade}<DateRangePicker value={periodo} onChange={range=>{if(!range.start&&!range.end){setPeriodo(range);setAtalho("todos");setPagina(1);setErroPeriodo("");}else mudarPeriodo(range);}} allowAll showIcon triggerAriaLabel="Período dos custos" triggerLabel={atalho==="12m"?"Últimos 12 meses":"Período dos custos"}/>{portalAjuste && abrirAjuste ? createPortal(abrirAjuste, portalAjuste) : abrirAjuste}</div>}
    {mediaPorTentativa && podeEditar && visivel && !temFontes && !ajustando && <p className="text-sm text-ink-3">Nenhum registro disponível para classificação.</p>}
    {erroPeriodo && <p role="alert" className="text-destructive">{erroPeriodo}</p>}
    {carregando && !ajustando && <p role="status">Consultando custos…</p>}
    {erroConsulta && !ajustando && <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>{erroConsulta}</p><Button variant="outline" disabled={carregando} onClick={() => void carregar()}>Tentar novamente</Button></div>}
    {!somenteClassificacao && dados && visivel && <ResumoCustosDiretos listaComposicao={listaComposicao || edicaoPorModal} secoesEstaticas={secoesEstaticas} mostrarMediaPorTentativa={mediaPorTentativa} fatoEmConsulta={fatoEmConsulta} linksJaExibidos={linksJaExibidos} dados={dados} propriedadeId={propriedadeId} porAnimal={!!animalId} tentativaId={tentativaId} comRecorte={!!(inicio || fim || finalidade)} pagina={pagina} aoMudarPagina={setPagina} aoMudarPaginaPreparos={setPreparosPagina} />}
    {edicaoPorModal && tentativaId && podeEditar && <div className="flex flex-wrap gap-2" aria-label="Editar os custos da tentativa">
      <Button type="button" variant="outline" disabled={!visivel || !temFontes} onClick={e => abrirEdicao("classificacao", e.currentTarget)}>Ajustar classificação</Button>
      <Button type="button" variant="outline" disabled={!visivel} onClick={e => abrirEdicao("preparatorios", e.currentTarget)}>Vincular preparatórios</Button>
    </div>}
    {/* Uma única edição fica ativa por vez dentro da consulta. */}
    {((!mediaPorTentativa && !edicaoPorModal) || ajustando) &&
      <PainelAjusteCustos emModal={mediaPorTentativa || edicaoPorModal}
        titulo={edicao === "preparatorios" ? "Vincular preparatório à tentativa" : edicaoPorModal ? "Ajustar classificação" : "Ajustar custos"}
        identificacaoAnimal={identificacaoAnimal} onFechar={fecharAjuste} ocupado={ocupado} alterado={rascunhoLocal} acoesRef={setAcoesAjuste}>
        {ajustando && <>
          {carregando && <p role="status">Consultando registros…</p>}
          {erroConsulta && <div role="alert" className="grid gap-2 text-destructive">
            <p>{erroConsulta}</p>
            <Button className="justify-self-start" variant="outline" disabled={ocupado || carregando} onClick={() => void carregar()}>Tentar novamente</Button>
          </div>}
          {visivel && (!podeEditar || edicao === "classificacao" && !temFontes) &&
            <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm">
              <p>{podeEditar ? "Nenhum registro disponível para classificação nesta página." : "A edição está indisponível com o acesso atual."}</p>
              {podeEditar && temOutrasPaginas && fontesPagina > 1 &&
                <Button className="mt-2" variant="outline" onClick={() => setFontesPagina(1)}>Ir para a primeira página</Button>}
            </div>}
        </>}
        {erroEnvio && <p role="alert" className="text-sm text-destructive">{erroEnvio}</p>}
        {edicao !== "preparatorios" && <EditorClassificacaoCusto key={`classificacao:${identidade}:${rascunhoId}`}
          conflitoEnvio={conflitoClassificacao} aoRecarregarClassificacao={reiniciarClassificacao}
          dados={dados} aoMudarPagina={setFontesPagina} portalEnvio={ajustando ? acoesAjuste : undefined}
          visivel={visivel && podeEditar} propriedadeId={propriedadeId} chave={chave} ocupado={ocupado} motivo={motivo}
          aoMudarMotivo={setMotivo} aoAlterar={alterar} gravar={acao => gravar(acao, "classificacao")} />}
        {tentativaId && (!edicaoPorModal || edicao === "preparatorios") &&
          <VinculosPreparatorios estatico={secoesEstaticas || edicaoPorModal} emModal={edicaoPorModal}
            portalEnvio={edicao === "preparatorios" ? acoesAjuste : undefined} key={`preparatorios:${identidade}`}
            dados={dados} aoMudarPaginaVinculos={setPreparosPagina} visivel={visivel && podeEditar} propriedadeId={propriedadeId}
            tentativaId={tentativaId} chave={chave} ocupado={ocupado} motivo={motivo} aoMudarMotivo={setMotivo}
            aoAlterar={alterar} aoErro={setErroEnvio} gravar={gravar} />}
      </PainelAjusteCustos>}
  </section>;
}

function PainelAjusteCustos({ emModal, titulo, identificacaoAnimal, onFechar, ocupado, alterado, acoesRef, children }: {
  emModal: boolean; titulo: string; identificacaoAnimal?: string; onFechar: () => void; ocupado: boolean; alterado: boolean;
  acoesRef: (el: HTMLDivElement | null) => void; children: import("react").ReactNode;
}) {
  if (!emModal) return children;
  return <PainelCadastro icon={CircleDollarSign} camada="sobreDetalhe" aberto titulo={titulo}
    subtitulo={identificacaoAnimal} onFechar={onFechar} bloqueado={ocupado} detectarAlteracoes={false} alteracoesExternas={alterado}
    rodape={fechar => <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" disabled={ocupado} onClick={fechar}>Voltar aos custos</Button>
      <div ref={acoesRef} className="contents" />
    </div>}>{children}</PainelCadastro>;
}
