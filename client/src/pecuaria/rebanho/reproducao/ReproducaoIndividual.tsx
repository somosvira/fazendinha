import { PrevisaoPartoModal } from "./PrevisaoPartoModal";
import { situacaoPrevisaoParto } from "./previsao-parto-api";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import { DeclararPartoModal, DetalhePartoDeclarado } from "./PartosDeclarados";
import { listarPartosDeclarados, type PartoDeclarado } from "./maternidade-api";
import { abrirPreparacaoIatf } from "./preparar-iatf";
import { Button } from "../../../components/ui/button";
import { listarDemandasAcompanhamento, type ResumoAcompanhamentos } from "./acompanhamento-api";
import { FormParticipacaoIndividual } from "../protocolos/FormParticipacaoIndividual";
import { navegarPara } from "../../../router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronRight, HeartPulse, Syringe, Baby, GitBranch, Target, History, ClipboardList, CircleDollarSign, Clock } from "lucide-react";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { CustosDiretos } from "../custos/CustosDiretos";
import { obterReproducao, type PainelReprodutivo } from "./api";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { DetalheFato } from "./DetalheFato";
import { DemandasAcompanhamento, type DemandaAcompanhamento } from "./DemandasAcompanhamento";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
import { FormReproducao, type AcaoReprodutiva } from "./FormReproducao";
import { HistoricoReprodutivo } from "./HistoricoReprodutivo";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { diaFato, fatosDoAnimal, montarHistoriaCiclo } from "./ciclo-reprodutivo";
import { useConsultaHistoricoAnimal } from "./consulta-historico-animal";
import { ProtocolosReprodutivosAnimal, situacoesEtapa, urlParticipacaoReprodutiva, useHistoricoProtocolosReprodutivos } from "./ProtocolosReprodutivosAnimal";
import { SecaoReproducaoAnimal } from "./SecaoReproducaoAnimal";
import "./reproducao-individual.css";
import { EsqueletoLista } from "../../../components/Esqueleto";

export type ReproducaoIndividualProps = { animalId: string; propriedadeId?: number | null; podeLancar: boolean; recarregarToken?: number; onSituacao?: (situacao: string | null) => void; onMudou?: () => void };
/** A identidade do contexto desmonta formulários e invalida leituras ao trocar animal/sítio. */
export function ReproducaoIndividual(props: ReproducaoIndividualProps) {
  return <ConteudoReproducao key={`${props.animalId}:${props.propriedadeId ?? "consolidado"}`} {...props}/>;
}
function lerRegistroUrl() {
  const parametros = new URLSearchParams(window.location.search);
  return { fato: parametros.get("fatoId"), tentativa: parametros.get("tentativaId") };
}

function ConteudoReproducao({ animalId, propriedadeId, podeLancar, recarregarToken = 0, onSituacao, onMudou }: ReproducaoIndividualProps) {
  const [consultaHistorico, atualizarConsultaHistorico] = useConsultaHistoricoAnimal();
  const [revisaoProtocolos, setRevisaoProtocolos] = useState(0);
  const [iniciandoProtocolo, setIniciandoProtocolo] = useState(false);
  const [declarando, setDeclarando] = useState(false);
  const [declarados, setDeclarados] = useState<PartoDeclarado[]>([]);
  const [erroDeclaracoes, setErroDeclaracoes] = useState("");
  const [painel, setPainel] = useState<PainelReprodutivo | null>(null);
  const [resumoDemandas, setResumoDemandas] = useState<ResumoAcompanhamentos | null>(null);
  const [proximaDemanda, setProximaDemanda] = useState<DemandaAcompanhamento | null>(null);
  const [erroDemandas, setErroDemandas] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [acao, setAcao] = useState<AcaoReprodutiva | null>(() => new URLSearchParams(window.location.search).get("acao") === "parto" && podeLancar ? "parto" : null);
  const [demanda, setDemanda] = useState<DemandaAcompanhamento | null>(null);
  const [relatoSelecionado, setRelatoSelecionado] = useState<PartoDeclarado>();
  const [consultandoPrevisao, setConsultandoPrevisao] = useState(false);
  const [fato, setFato] = useState<FatoHistorico | null>(null);
  const protocolos = useHistoricoProtocolosReprodutivos(animalId, propriedadeId ?? undefined, recarregarToken + revisaoProtocolos);
  const geracao = useRef(0);
  const carregar = useCallback(async () => {
    const g = ++geracao.current;
    setCarregando(true); setErro(null);
    try { const dados = await obterReproducao(animalId, propriedadeId ?? undefined); if (g === geracao.current) setPainel(dados); }
    catch (e) { if (g === geracao.current) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (g === geracao.current) setCarregando(false); }
  }, [animalId, propriedadeId]);
  useEffect(() => { void carregar(); return () => { geracao.current++; }; }, [carregar, recarregarToken]);
  const fatos = useMemo(() => painel ? fatosDoAnimal(painel, animalId) : [], [painel, animalId]);
  const [registrosUrl, setRegistrosUrl] = useState(lerRegistroUrl);
  useEffect(() => {
    function restaurar() {
      const registro = lerRegistroUrl();
      setRegistrosUrl(registro);
      if (!registro.fato && !registro.tentativa) { setFato(null); setRelatoSelecionado(undefined); }
    }
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  useEffect(() => {
    let vigente = true; setResumoDemandas(null); setProximaDemanda(null); setErroDemandas(null);
    if (propriedadeId != null && painel?.animais.some(a => a.animalId === animalId)) void listarDemandasAcompanhamento(propriedadeId, animalId, 1, "PENDENTE", "", 1).then(d => { if (vigente) { setResumoDemandas(d.resumo); setProximaDemanda(d.itens[0] ?? null); } }).catch(e => { if (vigente) setErroDemandas(e instanceof Error ? e.message : String(e)); });
    return () => { vigente = false; };
  }, [animalId, propriedadeId, recarregarToken, painel]);
  const animal = painel?.animais.find(a => a.animalId === animalId);
  useEffect(() => { onSituacao?.(carregando || erro ? null : animal?.situacao ?? null); }, [onSituacao, animal?.situacao, carregando, erro]);
  const sitioPartos = propriedadeId ?? animal?.propriedadeId ?? undefined;
  useEffect(() => {
    let atual = true;
    setErroDeclaracoes("");
    if (painel) void listarPartosDeclarados(animalId, propriedadeId ?? undefined).then(d => { if (atual) setDeclarados(d); }).catch(e => { if (atual) setErroDeclaracoes(e.message); });
    return () => { atual = false; };
  }, [animalId, propriedadeId, painel]);
  const fatosDeclarados = useMemo(() => declarados.filter(p => p.parto?.status !== "VALIDO").map<FatoHistorico>(p => ({
    id: p.id, animalId, propriedadeId: p.propriedadeId, grupo: "Parto", tipo: p.crias.length ? "Maternidade informada" : "Parto declarado",
    declarado: true, data: p.referencia ?? "", dataEstimada: p.nascimentoEstimado,
    resultado: p.saldoAnterior === "A_CONFERIR" ? "Contagem a conferir" : "Declarado",
    crias: p.crias.map(c => ({ animalId: c.animalId, brinco: c.cria.brinco, viva: true, sexo: c.cria.sexo })),
    nomesCrias: Object.fromEntries(p.crias.map(c => [c.animalId, c.cria.nome ?? ""])),
    observacao: p.observacao,
  })), [animalId, declarados]);
  const totalPartos = animal?.totalPartosHistorico ?? animal?.partos;
  const saldoSemDetalhe = animal?.saldoSemDetalhe ?? 0;
  const resumo = animal?.resumoAcompanhamento ?? null;
  const referencia = resumo?.referencia;
  const hoje = resumo?.dataReferencia ?? animal?.dataReferencia ?? getHojeISO();
  const gestacao = animal?.situacao === "GESTANTE" && animal.gestacao?.status === "VALIDO" && !animal.gestacao.encerradaEm
    ? animal.gestacao : null;
  const previsao = gestacao?.previsaoParto;
  const leituraPrevisao = previsao ? situacaoPrevisaoParto(previsao, hoje) : null;
  const aguardando = animal?.situacao === "AGUARDANDO_DIAGNOSTICO";
  const ultimaTentativa = animal?.ultimaTentativa;
  const tentativaVinculadaId = gestacao && (painel?.gestacoes?.find(g => g.id === gestacao.id)?.tentativaId ?? gestacao.tentativaId);
  const tentativaVinculada = tentativaVinculadaId ? painel?.tentativas.find(t => t.id === tentativaVinculadaId) : null;
  const tentativaResumo = gestacao ? tentativaVinculada : (resumo?.tentativas ?? 0) > 0 ? ultimaTentativa : null;
  const ultimoPartoNoSitio = painel?.partos.filter(p => p.animalId === animalId && p.status === "VALIDO" && p.desfecho !== "ABORTO" && p.tipo !== "ABORTO" && diaFato(p.data) <= hoje)
    .reduce<string | undefined>((ultima, parto) => !ultima || parto.data > ultima ? parto.data : ultima, undefined);
  const ultimoParto = referencia?.tipo === "PARTO" && (!ultimoPartoNoSitio || referencia.data >= diaFato(ultimoPartoNoSitio))
    ? referencia.data : ultimoPartoNoSitio;
  const ultimoNegativo = painel?.avaliacoes.find(a => a.animalId === animalId && a.status === "VALIDO"
    && a.resultado === "NEGATIVO" && diaFato(a.data) <= hoje
    && (ultimaTentativa ? a.tentativaId === ultimaTentativa.id || a.data >= ultimaTentativa.data : true));
  const perdaMaisRecente = painel?.gestacoes?.find(g => g.animalId === animalId && g.status === "VALIDO"
    && g.tipoEncerramento === "PERDA" && g.encerradaEm && diaFato(g.encerradaEm) <= hoje);
  const protocoloAtual = protocolos.participacoes.find(p => !p.encerradoEm
    && (p.fase.situacao === "EM_ANDAMENTO" || p.fase.situacao === "ESCOPO_PARCIAL" && p.fase.atual)
    && (p.inicioEfetivo || p.etapasRealizadas?.length));
  const etapaAtual = protocoloAtual?.fase.atual;
  const ultimaEtapaRealizada = protocoloAtual?.etapasRealizadas?.at(-1);
  const podeRegistrarParto = Boolean(podeLancar && animal && sitioPartos);
  const temCriasParaIdentificar = podeLancar && fatos.some(f => f.grupo === "Parto" && f.status !== "ANULADO"
    && f.crias?.some(c => c.viva && c.animalId && c.animal?.identificacaoProvisoria !== false));
  const historia = useMemo(() => {
    const registros = [...fatos, ...fatosDeclarados, ...protocolos.eventos];
    const partosVisiveis = fatos.filter(f => f.grupo === "Parto" && f.status === "VALIDO" && diaFato(f.data) <= hoje
      && !f.incluidoSaldoAnterior && f.tipo !== "ABORTO" && f.desfecho !== "ABORTO").length;
    const parcial = propriedadeId != null && (!animal || (animal.partos - (animal.partosAntesDaEntrada ?? 0)) > partosVisiveis);
    return montarHistoriaCiclo(registros, referencia ?? null, hoje, parcial, saldoSemDetalhe > 0);
  }, [animal, fatos, fatosDeclarados, hoje, propriedadeId, protocolos.eventos, referencia, saldoSemDetalhe]);
  useEffect(() => {
    const id = registrosUrl.fato ?? registrosUrl.tentativa;
    if (!id) return;
    const relato = declarados.find(p => p.id === id && p.parto?.status !== "VALIDO");
    const marco = historia.marcos.find(m => m.fato.id === id || m.fato.exame?.id === id);
    const registro = fatos.find(f => f.id === id || f.exame?.id === id);
    setRelatoSelecionado(relato);
    setFato(relato ? null : marco?.fato ?? registro ?? null);
    const ciclo = marco?.ciclos.includes(historia.atual.id) ? historia.atual.id : marco?.ciclos[0];
    if (!consultaHistorico.ciclo && ciclo && ciclo !== historia.atual.id) atualizarConsultaHistorico({ ciclo });
  }, [registrosUrl, declarados, fatos, historia, consultaHistorico.ciclo, atualizarConsultaHistorico]);
  const detalheSituacao = gestacao?.confirmadaEm ? `DG positivo em ${formatBRDateISO(gestacao.confirmadaEm)}`
    : aguardando && ultimaTentativa ? `Tentativa registrada em ${formatBRDateISO(diaFato(ultimaTentativa.data))}`
    : aguardando ? "A previsão será calculada após o diagnóstico positivo com tentativa vinculada."
    : animal?.situacao === "DESCONHECIDA" ? "Situação inicial a confirmar."
    : perdaMaisRecente?.encerradaEm && (!referencia || diaFato(perdaMaisRecente.encerradaEm) > referencia.data)
      && (!ultimoNegativo || perdaMaisRecente.encerradaEm >= ultimoNegativo.data) ? `Perda gestacional em ${formatBRDateISO(diaFato(perdaMaisRecente.encerradaEm))}`
    : ultimoNegativo && (!referencia || diaFato(ultimoNegativo.data) > referencia.data) ? `DG negativo em ${formatBRDateISO(diaFato(ultimoNegativo.data))}`
    : referencia?.tipo === "PARTO" ? `Parto registrado em ${formatBRDateISO(referencia.data)}`
    : referencia?.tipo === "ABORTO" ? `Aborto registrado em ${formatBRDateISO(referencia.data)}`
    : referencia?.tipo === "SITUACAO_INICIAL" ? `Situação inicial de ${formatBRDateISO(referencia.data)}`
    : animal?.situacao === "VAZIA" ? "Sem gestação em andamento." : undefined;

  function abrirFato(registro: FatoHistorico) {
    if (registro.declarado) setRelatoSelecionado(declarados.find(p => p.id === registro.id));
    else setFato(registro);
  }
  function fecharFato() {
    setFato(null); setRelatoSelecionado(undefined);
    const url = new URL(window.location.href);
    url.searchParams.delete("fatoId");
    url.searchParams.delete("tentativaId");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setRegistrosUrl(lerRegistroUrl());
  }
  const fechar = () => { setAcao(null); setDemanda(null); const url = new URL(window.location.href); url.searchParams.delete("acao"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const atualizar = async () => { setRevisaoProtocolos(v => v + 1); await carregar(); onMudou?.(); };
  const consultandoCicloAnterior = !!consultaHistorico.ciclo && consultaHistorico.ciclo !== historia.atual.id;
  return <div className="repro-individual">
    <ErrorBox erro={erro}/>{erro && <Button variant="outline" onClick={() => void carregar()}>Tentar novamente</Button>}
    {carregando && <EsqueletoLista label="Carregando reprodução" />}
    {painel && <>
      <SecaoReproducaoAnimal principal id="acompanhamento-reprodutivo" icon={GitBranch} titulo="Acompanhamento reprodutivo"
        acao={animal ? <p className="text-sm text-ink-3">{consultandoCicloAnterior ? "Situação atual" : "Referência"} · {formatBRDateISO(hoje)}</p> : undefined}>
        {animal ? <dl className={`repro-metricas repro-metricas-com-icone repro-acompanhamento${gestacao && protocoloAtual ? " repro-acompanhamento-cinco" : gestacao || protocoloAtual ? " repro-acompanhamento-com-previsao" : ""}`}>
          <div>
            <dt><HeartPulse aria-hidden="true"/>Situação reprodutiva</dt>
            <dd className={gestacao ? "text-primary" : ""}>{rotulosReprodutivos[animal.situacao] ?? animal.situacao}</dd>
            {detalheSituacao && <small>{detalheSituacao}</small>}
          </div>
          {gestacao && <div className={leituraPrevisao?.ultrapassada ? "repro-previsao-ultrapassada" : ""}>
            <dt><CalendarDays aria-hidden="true"/>Previsão de parto</dt>
            <dd>
              {sitioPartos && previsao ? <button type="button" className="repro-previsao-link" onClick={() => setConsultandoPrevisao(true)}>
                {formatBRDateISO(previsao)}<ChevronRight aria-hidden="true" size={16}/>
              </button> : previsao ? formatBRDateISO(previsao) : "Pendente"}
            </dd>
            <small>{leituraPrevisao?.texto ?? (gestacao.temTentativaVinculada || tentativaVinculadaId ? "Previsão pendente" : "Pendente · tentativa desconhecida")}</small>
          </div>}
          <div>
            <dt><Syringe aria-hidden="true"/>{resumo && !referencia && resumo.tentativas > 0 ? "Tentativas registradas" : "Tentativas no ciclo"}</dt>
            <dd>{!resumo ? "Contagem não informada" : !referencia && resumo.tentativas === 0 ? "Início não comprovado" : resumo.tentativas}</dd>
            {tentativaResumo ? <small>{[rotulosReprodutivos[tentativaResumo.tipo ?? ""] ?? tentativaResumo.tipo, formatBRDateISO(diaFato(tentativaResumo.data))].filter(Boolean).join(" · ")}</small>
              : referencia ? <small>{`${referencia.tipo === "SITUACAO_INICIAL" ? "Situação inicial" : referencia.tipo === "ABORTO" ? "Aborto registrado" : "Último parto registrado"} · ${formatBRDateISO(referencia.data)}`}</small>
              : !resumo ? <small>Referência não informada</small> : null}
          </div>
          <div>
            <dt><Baby aria-hidden="true"/>Total de partos</dt>
            <dd>{totalPartos}</dd>
            {ultimoParto && <small>Último em {formatBRDateISO(diaFato(ultimoParto))}</small>}
          </div>
          {protocoloAtual && <div>
            <dt><ClipboardList aria-hidden="true"/>Protocolo em andamento</dt>
            <dd><Button variant="link" className="repro-protocolo-resumo-link" onClick={() => navegarPara(
              urlParticipacaoReprodutiva({ ...protocoloAtual, programacao: null }, propriedadeId ?? protocoloAtual.propriedadeId ?? undefined, etapaAtual?.etapaId ?? ultimaEtapaRealizada?.etapaId, etapaAtual?.tarefaId ?? ultimaEtapaRealizada?.tarefaId)
            )}>{protocoloAtual.protocolo.nome}</Button></dd>
            <small>{etapaAtual ? [etapaAtual.nome, situacoesEtapa[etapaAtual.situacao], etapaAtual.previstaPara && formatBRDateISO(diaFato(etapaAtual.previstaPara))].filter(Boolean).join(" · ")
              : ultimaEtapaRealizada ? `${ultimaEtapaRealizada.nome} · realizada em ${formatBRDateISO(diaFato(ultimaEtapaRealizada.dataRealizacao))}`
                : `${protocoloAtual.fase.atendidas} de ${protocoloAtual.fase.total} etapas atendidas`}</small>
          </div>}
        </dl> : <p className="text-sm text-ink-3">Consulta histórica neste sítio; o animal não pertence ao efetivo atual.</p>}
      </SecaoReproducaoAnimal>
      <SecaoReproducaoAnimal principal icon={History} titulo="Histórico reprodutivo" id="historico-reprodutivo-animal" acao={podeLancar && <>
        {animal?.situacao === "VAZIA" && <Button onClick={() => {setDemanda(null);setAcao("tentativa");}}>Registrar tentativa</Button>}
        <Button variant="outline" onClick={() => {setDemanda(null);setAcao("situacao");}}>Registrar situação inicial</Button>
      </>}>
        <ErrorBox erro={erroDeclaracoes}/>
        {protocolos.erro && <p role="status">Histórico de protocolos não consultado. A opção de tentar novamente está em Protocolos reprodutivos.</p>}
        {protocolos.carregando && <p role="status">Consultando histórico de protocolos…</p>}
        <HistoricoReprodutivo propriedadeId={propriedadeId ?? undefined} historia={historia} consulta={consultaHistorico} atualizar={atualizarConsultaHistorico} onAbrir={abrirFato}/>
      </SecaoReproducaoAnimal>
      <SecaoReproducaoAnimal principal icon={Target} titulo="Aptidão e avaliações" id="aptidao-reprodutiva-animal" acao={podeLancar ? <Button onClick={() => {setDemanda(null);setAcao("avaliacao");}}>{aguardando || animal?.situacao === "DESCONHECIDA" ? "Registrar diagnóstico" : "Avaliação avulsa"}</Button> : undefined}>
        {animal && (propriedadeId != null ? <ElegibilidadeAnimal naFicha animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} onMudou={() => void atualizar()}/> : <p>É necessário o sítio comprovado no histórico de localização.</p>)}
        <SecaoReproducaoAnimal titulo="Intervalos comprovados" icon={Clock}>
          {(painel.marcos?.intervalos ?? []).length ? <dl className="repro-metricas">{painel.marcos!.intervalos!.map(i => <div key={i.rotulo}><dt>{i.rotulo.replace(/primeiro serviço/gi, "primeira tentativa")}</dt><dd>{i.dias == null ? "Não aferido" : `${i.dias} dias`}</dd></div>)}</dl> : <p>Sem intervalos aferidos.</p>}
          {!!painel.marcos?.pendencias?.filter(p => p !== "Primeira liberação válida ainda não comprovada.").length && <div className="repro-pendencias"><h4>Informações a conferir</h4><ul>{painel.marcos.pendencias.filter(p => p !== "Primeira liberação válida ainda não comprovada.").map(p => <li key={p}>{p === "Não há início de ciclo comprovado." ? "Não há parto ou situação inicial que comprove o início do acompanhamento." : p}</li>)}</ul></div>}
        </SecaoReproducaoAnimal>
        <SecaoReproducaoAnimal titulo="Restrições reprodutivas" icon={HeartPulse} acao={podeLancar ? <Button onClick={() => {setDemanda(null);setAcao("restricao");}}>Registrar restrição</Button> : undefined}>
          <AcoesReprodutivas modo="restricoes" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>
        </SecaoReproducaoAnimal>
        {erroDemandas && <p role="alert">Acompanhamentos não consultados: {erroDemandas}</p>}
        {animal && propriedadeId != null && <DemandasAcompanhamento naFicha resumo={resumoDemandas} proxima={proximaDemanda} animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} atualizacao={recarregarToken} onMudou={atualizar} onAvaliar={d => { setDemanda(d); setAcao("avaliacao"); }}/>}
      </SecaoReproducaoAnimal>
      {(podeRegistrarParto || temCriasParaIdentificar || saldoSemDetalhe > 0) && <SecaoReproducaoAnimal principal id="partos-animal" icon={History} titulo="Partos e crias" acao={podeRegistrarParto ? <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setDeclarando(true)}>Informar parto anterior</Button>
        <Button variant={gestacao ? "default" : "outline"} onClick={() => {setDemanda(null);setAcao("parto");}}>{gestacao || aguardando ? "Registrar parto" : "Registrar parto avulso"}</Button>
      </div> : undefined}>
        {!!saldoSemDetalhe && <p className="rounded bg-muted px-3 py-2 text-sm text-ink-3">Saldo anterior · {saldoSemDetalhe} {saldoSemDetalhe === 1 ? "parto sem detalhe" : "partos sem detalhe"}</p>}
        <AcoesReprodutivas modo="crias" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>
      </SecaoReproducaoAnimal>}
      {(gestacao || (painel.gestacoes ?? []).some(g => g.animalId === animalId && g.tipoEncerramento === "PERDA")) && <SecaoReproducaoAnimal principal id="gestacao-partos-animal" icon={Baby} titulo="Gestação">
        <AcoesReprodutivas modo="gestacao" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} previsaoNoResumo onMudou={atualizar}/>
      </SecaoReproducaoAnimal>}
      <SecaoReproducaoAnimal principal icon={ClipboardList} titulo="Protocolos reprodutivos" id="protocolos-reprodutivos-animal" acao={podeLancar && propriedadeId != null ? <Button onClick={() => setIniciandoProtocolo(true)}>Iniciar protocolo individual</Button> : undefined}>
        {iniciandoProtocolo && propriedadeId != null && <FormParticipacaoIndividual animalId={animalId} propriedadeId={propriedadeId} onFechar={() => setIniciandoProtocolo(false)} onSalvo={id => { setIniciandoProtocolo(false); navegarPara(urlParticipacaoReprodutiva({ id, programacao: null }, propriedadeId)); }} />}
        <ProtocolosReprodutivosAnimal animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} aoSalvar={() => void atualizar()} revisao={recarregarToken + revisaoProtocolos} fonte={protocolos}/>
      </SecaoReproducaoAnimal>
      {propriedadeId != null && <SecaoReproducaoAnimal principal icon={CircleDollarSign} titulo="Custos diretos" id="custos-reproducao-animal"><CustosDiretos mediaPorTentativa mostrarTitulo={false} animalId={animalId} propriedadeId={propriedadeId} podeLancar={podeLancar} finalidadeInicial="REPRODUCAO"/></SecaoReproducaoAnimal>}


    </>}
    {consultandoPrevisao && animal && gestacao && sitioPartos && <PrevisaoPartoModal
      key={gestacao.id} animalId={animalId} animal={[animal.brinco, animal.nome].filter(Boolean).join(" · ")} propriedadeId={sitioPartos}
      gestacaoId={gestacao.id} hoje={hoje}
      onFechar={() => setConsultandoPrevisao(false)}/>}
    {fato && <DetalheFato key={fato.chaveHistorico ?? fato.id} naFicha fato={fato} podeLancar={podeLancar} onFechar={fecharFato} onMudou={() => { fecharFato(); void atualizar(); }}/>}
    {relatoSelecionado && <DetalhePartoDeclarado detalhe={relatoSelecionado}
      edicao={podeLancar && animal && sitioPartos === relatoSelecionado.propriedadeId ? { animalId, sitio: relatoSelecionado.propriedadeId, aoSalvar: () => { setRelatoSelecionado(undefined); fecharFato(); void atualizar(); } } : undefined}
      fechar={() => { setRelatoSelecionado(undefined); fecharFato(); }} />}
    {declarando && sitioPartos && <DeclararPartoModal sitio={sitioPartos} animalId={animalId} fechar={() => setDeclarando(false)} aoSalvar={() => { setDeclarando(false); void atualizar(); }} />}
    {acao === "parto" && painel && podeLancar && <RegistrarPartoConferido painel={painel} animalInicial={animalId} propriedadeId={sitioPartos} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }} />}
    {acao && acao !== "parto" && painel && podeLancar && <FormReproducao onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined} acao={acao} painel={painel} animalInicial={animalId} propriedadeId={propriedadeId ?? undefined} demandaInicial={demanda ?? undefined} finalidadeInicial={demanda?.finalidade} tipoExameInicial={demanda?.regraSnapshot.tipoExameId ?? undefined} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }}/>}
  </div>;
}
