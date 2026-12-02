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
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronRight, HeartPulse, Syringe, Baby, GitBranch, Target, History, ClipboardList, CircleDollarSign, Clock } from "lucide-react";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { CustosDiretos } from "../custos/CustosDiretos";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { obterReproducao, type PainelReprodutivo } from "./api";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { DetalheFato } from "./DetalheFato";
import { DemandasAcompanhamento, type DemandaAcompanhamento } from "./DemandasAcompanhamento";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
import { FormReproducao, type AcaoReprodutiva } from "./FormReproducao";
import { HistoricoReprodutivo, rotulosReprodutivos, type FatoHistorico } from "./HistoricoReprodutivo";
import { ProtocolosReprodutivosAnimal, useHistoricoProtocolosReprodutivos } from "./ProtocolosReprodutivosAnimal";
import { SecaoReproducaoAnimal } from "./SecaoReproducaoAnimal";
import "./reproducao-individual.css";
import { EsqueletoLista } from "../../../components/Esqueleto";

export type ReproducaoIndividualProps = { animalId: string; propriedadeId?: number | null; podeLancar: boolean; recarregarToken?: number; onSituacao?: (situacao: string | null) => void; onMudou?: () => void };
/** A identidade do contexto desmonta formulários e invalida leituras ao trocar animal/sítio. */
export function ReproducaoIndividual(props: ReproducaoIndividualProps) {
  return <ConteudoReproducao key={`${props.animalId}:${props.propriedadeId ?? "consolidado"}`} {...props}/>;
}
function ConteudoReproducao({ animalId, propriedadeId, podeLancar, recarregarToken = 0, onSituacao, onMudou }: ReproducaoIndividualProps) {
  const [visualHistorico,setVisualHistorico]=useState<"linha"|"tabela">("linha");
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
  const { eventos: eventosProtocolos, erro: erroHistoricoProtocolos } = useHistoricoProtocolosReprodutivos(animalId, propriedadeId ?? undefined, recarregarToken + revisaoProtocolos);
  const geracao = useRef(0);
  const carregar = useCallback(async () => {
    const g = ++geracao.current;
    setCarregando(true); setErro(null);
    try { const dados = await obterReproducao(animalId, propriedadeId ?? undefined); if (g === geracao.current) setPainel(dados); }
    catch (e) { if (g === geracao.current) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (g === geracao.current) setCarregando(false); }
  }, [animalId, propriedadeId]);
  useEffect(() => { void carregar(); return () => { geracao.current++; }; }, [carregar, recarregarToken]);
  const fatos: FatoHistorico[] = painel ? [
    ...painel.tentativas.map(f => ({ ...f, grupo: "Tentativa" })),
    ...painel.avaliacoes.map(f => ({ ...f, grupo: "Avaliação" })),
    ...painel.partos.map(f => ({
      ...f, grupo: "Parto",
      tecnicaTentativa: f.tentativaConfirmadaId ? painel.tentativas.find(t => t.id === f.tentativaConfirmadaId)?.tipo : undefined,
    })),
    ...(painel.situacoesIniciais ?? []).map(f => ({ ...f, tipo: f.situacao, grupo: "Situação inicial" })),
    ...painel.restricoes.map(f => ({ ...f, data: f.data ?? "", grupo: "Restrição" })),
    ...(painel.gestacoes ?? []).flatMap(g => g.animalId ? [
      ...(g.confirmadaEm ? [{ ...g, animalId: g.animalId, data: g.confirmadaEm, tipo: "GESTANTE", grupo: "Gestação", chaveHistorico: `gestacao:confirmacao:${g.id}` }] : []),
      ...(g.encerradaEm ? [{ ...g, animalId: g.animalId, data: g.encerradaEm, tipo: g.tipoEncerramento ?? "ENCERRADA", motivo: g.motivoEncerramento, grupo: "Gestação", chaveHistorico: `gestacao:encerramento:${g.id}` }] : []),
    ] : []),
  ].filter(f => f.animalId === animalId).sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id)) : [];
  useEffect(() => {
    const abrirUrl = () => { const p = new URLSearchParams(window.location.search); const id = p.get("fatoId") ?? p.get("tentativaId"); setFato(id ? fatos.find(f => f.id === id || f.exame?.id === id) ?? null : null); };
    abrirUrl(); window.addEventListener("popstate", abrirUrl); return () => window.removeEventListener("popstate", abrirUrl);
  }, [painel]);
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
  const relatosAtivos = declarados.filter(p => p.parto?.status !== "VALIDO");
  const fatosDeclarados: FatoHistorico[] = relatosAtivos.map(p => ({
    id: p.id, animalId, propriedadeId: p.propriedadeId, grupo: "Parto", tipo: p.crias.length ? "Maternidade informada" : "Parto declarado",
    declarado: true, data: p.referencia ?? "", dataEstimada: p.nascimentoEstimado,
    resultado: p.saldoAnterior === "A_CONFERIR" ? "Contagem a conferir" : "Declarado",
    crias: p.crias.map(c => ({ animalId: c.animalId, brinco: c.cria.brinco, viva: true, sexo: c.cria.sexo })),
    registro: p.crias.map(c => c.cria.nome).join(" "),
  }));
  useEffect(() => {
    function abrirRelato() {
      const id = new URLSearchParams(location.search).get("fatoId");
      const relato = declarados.find(p => p.id === id && p.parto?.status !== "VALIDO");
      setRelatoSelecionado(relato);
    }
    abrirRelato();
    window.addEventListener("popstate", abrirRelato);
    return () => window.removeEventListener("popstate", abrirRelato);
  }, [declarados]);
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
  const ultimoParto = painel?.partos.filter(p => p.animalId === animalId && p.status === "VALIDO" && p.desfecho !== "ABORTO" && p.tipo !== "ABORTO")
    .reduce<string | undefined>((ultima, parto) => !ultima || parto.data > ultima ? parto.data : ultima, undefined);
  const ultimoNegativo = ultimaTentativa && painel?.avaliacoes.find(a => a.animalId === animalId && a.status === "VALIDO" && a.resultado === "NEGATIVO" && a.tentativaId === ultimaTentativa.id);
  const detalheSituacao = gestacao?.confirmadaEm ? `DG positivo em ${formatBRDateISO(gestacao.confirmadaEm)}`
    : aguardando ? "A previsão será calculada após o diagnóstico positivo com tentativa vinculada."
    : animal?.situacao === "DESCONHECIDA" ? "Situação inicial a confirmar."
    : ultimoNegativo && (!referencia || ultimoNegativo.data > referencia.data) ? `DG negativo em ${formatBRDateISO(ultimoNegativo.data)}`
    : referencia?.tipo === "PARTO" ? `Parto registrado em ${formatBRDateISO(referencia.data)}`
    : animal?.situacao === "VAZIA" ? "Sem gestação em andamento." : undefined;

  const fecharFato = () => { setFato(null); const url = new URL(window.location.href); url.searchParams.delete("fatoId"); url.searchParams.delete("tentativaId"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const fechar = () => { setAcao(null); setDemanda(null); const url = new URL(window.location.href); url.searchParams.delete("acao"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const atualizar = async () => { setRevisaoProtocolos(v => v + 1); await carregar(); onMudou?.(); };
  return <div className="repro-individual">
    <ErrorBox erro={erro}/>{erro && <Button variant="outline" onClick={() => void carregar()}>Tentar novamente</Button>}
    {carregando && <EsqueletoLista label="Carregando reprodução" />}
    {painel && <>
      <SecaoGeralAnimal id="acompanhamento-reprodutivo" icon={GitBranch} titulo="Acompanhamento reprodutivo" acao={animal ? <p className="text-xs text-ink-3">Referência · {formatBRDateISO(hoje)}</p> : undefined}>
        {animal ? <dl className={`repro-metricas repro-metricas-com-icone repro-acompanhamento${gestacao ? " repro-acompanhamento-com-previsao" : ""}`}>
          <div>
            <dt><HeartPulse aria-hidden="true"/>Situação reprodutiva</dt>
            <dd className={gestacao ? "text-primary" : ""}>{rotulosReprodutivos[animal.situacao] ?? animal.situacao}</dd>
            {detalheSituacao && <small>{detalheSituacao}</small>}
          </div>
          {gestacao && <div className={leituraPrevisao?.ultrapassada ? "repro-previsao-ultrapassada" : ""}>
            <dt><CalendarDays aria-hidden="true"/>Previsão de parto</dt>
            <dd>
              {sitioPartos && (previsao || podeLancar) ? <button type="button" className="repro-previsao-link" onClick={() => setConsultandoPrevisao(true)}>
                {previsao ? formatBRDateISO(previsao) : "Informar previsão"}<ChevronRight aria-hidden="true" size={16}/>
              </button> : previsao ? formatBRDateISO(previsao) : "Pendente"}
            </dd>
            <small>{leituraPrevisao?.texto ?? (gestacao.temTentativaVinculada || tentativaVinculadaId ? "Previsão pendente" : "Pendente · tentativa desconhecida")}</small>
          </div>}
          <div>
            <dt><Syringe aria-hidden="true"/>{resumo && !referencia && resumo.tentativas > 0 ? "Tentativas registradas" : "Tentativas no ciclo"}</dt>
            <dd>{!resumo ? "Contagem não informada" : !referencia && resumo.tentativas === 0 ? "Início não comprovado" : resumo.tentativas}</dd>
            {tentativaResumo ? <small>{[tentativaResumo.tipo, formatBRDateISO(tentativaResumo.data)].filter(Boolean).join(" · ")}</small>
              : referencia ? <small>{`${referencia.tipo === "SITUACAO_INICIAL" ? "Situação inicial" : referencia.tipo === "ABORTO" ? "Aborto registrado" : "Último parto registrado"} · ${formatBRDateISO(referencia.data)}`}</small>
              : !resumo ? <small>Referência não informada</small> : null}
          </div>
          <div>
            <dt><Baby aria-hidden="true"/>Total de partos</dt>
            <dd>{totalPartos}</dd>
            {ultimoParto && <small>Último em {formatBRDateISO(ultimoParto)}</small>}
          </div>
        </dl> : <p className="text-sm text-ink-3">Consulta histórica neste sítio; o animal não pertence ao efetivo atual.</p>}
      </SecaoGeralAnimal>
      <SecaoGeralAnimal id="tentativas-animal" icon={Syringe} titulo="Tentativas reprodutivas" acao={podeLancar && animal?.situacao === "VAZIA" ? <Button onClick={() => {setDemanda(null);setAcao("tentativa");}}>Registrar tentativa</Button> : undefined}>
        <HistoricoReprodutivo chaveUrl="tentativas" fatos={fatos.filter(f => f.grupo === "Tentativa")} animalId={animalId} propriedadeId={propriedadeId ?? undefined} onAbrir={setFato}/>
      </SecaoGeralAnimal>
      <SecaoGeralAnimal icon={Target} titulo="Aptidão e avaliações" id="aptidao-reprodutiva-animal" acao={podeLancar ? <Button onClick={() => {setDemanda(null);setAcao("avaliacao");}}>{aguardando || animal?.situacao === "DESCONHECIDA" ? "Registrar diagnóstico" : "Avaliação avulsa"}</Button> : undefined}>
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
      </SecaoGeralAnimal>
      <SecaoGeralAnimal id="partos-animal" icon={History} titulo="Histórico de partos" acao={podeLancar && animal && sitioPartos ? <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setDeclarando(true)}>Informar parto anterior</Button>
        <Button variant={gestacao ? "default" : "outline"} onClick={() => {setDemanda(null);setAcao("parto");}}>{gestacao || aguardando ? "Registrar parto" : "Registrar parto avulso"}</Button>
      </div> : undefined}>
        <ErrorBox erro={erroDeclaracoes}/>
        {!!saldoSemDetalhe && <p className="rounded bg-muted px-3 py-2 text-sm text-ink-3">Saldo anterior · {saldoSemDetalhe} {saldoSemDetalhe === 1 ? "parto sem detalhe" : "partos sem detalhe"}</p>}
        <HistoricoReprodutivo chaveUrl="partos" fatos={[...fatos.filter(f => f.grupo === "Parto"), ...fatosDeclarados]} animalId={animalId} propriedadeId={propriedadeId ?? undefined} onAbrir={f => { if (f.declarado) setRelatoSelecionado(declarados.find(p => p.id === f.id)); else setFato(f); }}/>
        <AcoesReprodutivas modo="crias" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>
      </SecaoGeralAnimal>
      {(gestacao || (painel.gestacoes ?? []).some(g => g.animalId === animalId && g.tipoEncerramento === "PERDA")) && <SecaoGeralAnimal id="gestacao-partos-animal" icon={Baby} titulo="Gestação">
        <AcoesReprodutivas modo="gestacao" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} previsaoNoResumo onMudou={atualizar}/>
      </SecaoGeralAnimal>}
      <SecaoGeralAnimal icon={ClipboardList} titulo="Protocolos reprodutivos" id="protocolos-reprodutivos-animal" acao={podeLancar && propriedadeId != null ? <Button onClick={() => setIniciandoProtocolo(true)}>Iniciar protocolo individual</Button> : undefined}>
        {iniciandoProtocolo && propriedadeId != null && <FormParticipacaoIndividual animalId={animalId} propriedadeId={propriedadeId} onFechar={() => setIniciandoProtocolo(false)} onSalvo={id => { setIniciandoProtocolo(false); navegarPara(`/pecuaria/reproducao/participacoes/${encodeURIComponent(id)}?sitio=${propriedadeId}&retorno=${encodeURIComponent(window.location.pathname + window.location.search)}`); }} />}
        <ProtocolosReprodutivosAnimal animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} aoSalvar={() => void atualizar()} revisao={recarregarToken + revisaoProtocolos}/>
      </SecaoGeralAnimal>
      <SecaoGeralAnimal icon={History} titulo="Histórico reprodutivo" id="historico-reprodutivo-animal" acao={<div className="flex flex-wrap gap-2"><Button variant={visualHistorico==="linha"?"default":"outline"} aria-pressed={visualHistorico==="linha"} onClick={()=>setVisualHistorico("linha")}>Linha do tempo</Button><Button variant={visualHistorico==="tabela"?"default":"outline"} aria-pressed={visualHistorico==="tabela"} onClick={()=>setVisualHistorico("tabela")}>Tabela</Button>{podeLancar && <Button variant="outline" onClick={() => {setDemanda(null);setAcao("situacao");}}>Registrar situação inicial</Button>}</div>}>
        {erroHistoricoProtocolos && <p role="alert">Histórico de protocolos não consultado: {erroHistoricoProtocolos}</p>}
        <HistoricoReprodutivo visual={visualHistorico} fatos={[...fatos.filter(f => f.grupo !== "Tentativa" && f.grupo !== "Parto"), ...eventosProtocolos].sort((a,b) => b.data.localeCompare(a.data))} animalId={animalId} propriedadeId={propriedadeId ?? undefined} onAbrir={setFato}/>
      </SecaoGeralAnimal>
      {propriedadeId != null && <SecaoGeralAnimal icon={CircleDollarSign} titulo="Custos diretos" id="custos-reproducao-animal"><CustosDiretos mediaPorTentativa mostrarTitulo={false} animalId={animalId} propriedadeId={propriedadeId} podeLancar={podeLancar} finalidadeInicial="REPRODUCAO"/></SecaoGeralAnimal>}


    </>}
    {consultandoPrevisao && animal && gestacao && sitioPartos && <PrevisaoPartoModal
      key={gestacao.id} animalId={animalId} animal={[animal.brinco, animal.nome].filter(Boolean).join(" · ")} propriedadeId={sitioPartos}
      gestacaoId={gestacao.id} hoje={hoje} podeLancar={podeLancar} editarInicialmente={!previsao}
      onFechar={() => setConsultandoPrevisao(false)} onSalvo={() => { setConsultandoPrevisao(false); void atualizar(); }}/>}
    {fato && <DetalheFato fato={fato} podeLancar={podeLancar} onFechar={fecharFato} onMudou={() => { fecharFato(); void atualizar(); }}/>}
    {relatoSelecionado && <DetalhePartoDeclarado detalhe={relatoSelecionado}
      edicao={podeLancar && animal && sitioPartos === relatoSelecionado.propriedadeId ? { animalId, sitio: relatoSelecionado.propriedadeId, aoSalvar: () => { setRelatoSelecionado(undefined); fecharFato(); void atualizar(); } } : undefined}
      fechar={() => { setRelatoSelecionado(undefined); fecharFato(); }} />}
    {declarando && sitioPartos && <DeclararPartoModal sitio={sitioPartos} animalId={animalId} fechar={() => setDeclarando(false)} aoSalvar={() => { setDeclarando(false); void atualizar(); }} />}
    {acao === "parto" && painel && podeLancar && <RegistrarPartoConferido painel={painel} animalInicial={animalId} propriedadeId={sitioPartos} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }} />}
    {acao && acao !== "parto" && painel && podeLancar && <FormReproducao onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined} acao={acao} painel={painel} animalInicial={animalId} propriedadeId={propriedadeId ?? undefined} demandaInicial={demanda ?? undefined} finalidadeInicial={demanda?.finalidade} tipoExameInicial={demanda?.regraSnapshot.tipoExameId ?? undefined} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }}/>}
  </div>;
}
