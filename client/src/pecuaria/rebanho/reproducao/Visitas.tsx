import { DatePicker } from "../../../components/DatePicker";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import { Ellipsis, Plus, Printer } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, CabecalhoTabela, dataBR, ErrorBox, PageHeader, PaginaFinanceira, Panel } from "../../../financeiro/financeiro-ui";
import { getHojeISO as hoje } from "../../../lib/hoje";
import { usePropriedades } from "../../../api/propriedades";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { navegarPara, parseRotaVisita, urlEtapaVisita, type EtapaVisita, type ModoVisita } from "../../../router";
import { reqV4 } from "./api";
import { getUsuario } from "../../../lib/auth";
import { executarComGuardaNavegacao, registrarGuardaNavegacao } from "../../../navegacaoGuardada";
import { criarVisita, listarVisitas, obterVisita, type AtividadeVisita, type Visita, type VisitaResumo } from "./visitas-api";
import { FolhaVisita } from "./FolhaVisita";
import { nomeAtividadeVisita, lotesAtividadeVisita, origemAtividadeVisita } from "./apresentacao-visita";
import { EtapasVisita } from "./EtapasVisita";
import { PlannerVisita } from "./PlannerVisita";
import { Transcricao } from "./TranscricaoVisita";
import { chaveGrupo, type GrupoPlannerInput } from "./planner-api";
import { EntradaVisita } from "./EntradaVisita";
import { ConsultaVisitas } from "./ConsultaVisitas";
import { Empty } from "@/financeiro/financeiro-ui";
import { EsqueletoFicha, EsqueletoTabela } from "../../../components/Esqueleto";
import { PainelCadastro } from "@/financeiro/PainelCadastro";
import { Button as BotaoInterface } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const caminhoLista = "/pecuaria/visitas";
export function Visitas({ podeLancar }: { podeLancar: boolean }) {
  const [rota, setRota] = useState(() => parseRotaVisita(window.location.pathname, window.location.search) ?? { tipo: "lista" as const });
  const [lista, setLista] = useState<VisitaResumo[]>([]), [visita, setVisita] = useState<Visita | null>(null);
  const [erro, setErro] = useState<string | null>(null), [carregando, setCarregando] = useState(false), [ocupado, setOcupado] = useState(false);
  const ocupadoRef = useRef(false);
  const [data, setData] = useState(hoje()), [nome, setNome] = useState(""), [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [confirmarEncerramento, setConfirmarEncerramento] = useState(false);
  const [impressao, setImpressao] = useState<{ atividades: AtividadeVisita[]; nome?: string; data?: string } | null>(null);
  const criacaoRef = useRef<{ conteudo: string; chave: string } | null>(null);
  const { data: propriedades = [] } = usePropriedades({ incluirInativos: true });
  const sitiosAtivos = propriedades.filter(p => p.ativo);
  const sitioCadastro = getPropriedadeAtiva() ?? (sitiosAtivos.length === 1 ? sitiosAtivos[0].id : null);
  const guardarSaida = useRef<null | (() => Promise<boolean>)>(null);
  const cancelarGuardaGlobal = useRef<null | (() => void)>(null);
  const ignorarProximoPop = useRef(false);
  const geracaoCarga = useRef(0);
  const rotaAtual = useRef(rota);
  rotaAtual.current = rota;
  const atividadeAtiva = useMemo(() => {
    if (!visita?.atividades.length) return null;
    return visita.atividades.find(a => a.id === (rota.tipo === "visita" ? rota.atividade : null)) ?? visita.atividades[0];
  }, [visita, rota]);
  const pendentes = visita?.atividades.reduce((total, atividade) =>
    total + (atividade.totais?.pendentes ?? atividade.participantes.filter(p => p.status === "PENDENTE").length), 0) ?? 0;
  const irEtapa = useCallback((etapa: EtapaVisita, opcoes: { grupo?: string; atividade?: string; modo?: ModoVisita } = {}) => {
    void executarComGuardaNavegacao(() => {
      if (rota.tipo !== "visita") return;
      ignorarProximoPop.current = true;
      navegarPara(urlEtapaVisita(rota.id, etapa, opcoes, window.location.search));
      setRota(parseRotaVisita(window.location.pathname, window.location.search) ?? rota);
    });
  }, [rota]);
  const carregar = useCallback(async () => {
    const atual = ++geracaoCarga.current;
    setCarregando(true); setErro(null);
    try {
      if (rota.tipo === "visita") {
        const carregada = await obterVisita(rota.id); if (atual !== geracaoCarga.current) return; setVisita(carregada); setLista([]);
        if (!rota.etapa || (rota.etapa === "atendimento" && !carregada.atividades.length && carregada.status !== "ENCERRADA")) {
          const etapa: EtapaVisita = carregada.atividades.length || carregada.status === "ENCERRADA" ? "atendimento" : "entrada";
          const query = new URLSearchParams(window.location.search); query.set("etapa", etapa);
          if (etapa === "atendimento" && carregada.atividades[0]) query.set("atividade", carregada.atividades[0].id);
          window.history.replaceState(window.history.state, "", `${window.location.pathname}?${query}`);
          setRota(parseRotaVisita(window.location.pathname, window.location.search)!);
        }
      } else if (rota.tipo === "lista") {
        const visitas = await listarVisitas(); if (atual !== geracaoCarga.current) return; setLista(visitas); setVisita(null);
      } else { setLista([]); setVisita(null); }
    } catch (e) { if (atual === geracaoCarga.current) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (atual === geracaoCarga.current) setCarregando(false); }
  }, [rota]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { if (impressao) requestAnimationFrame(() => window.print()); }, [impressao]);

  const executar = async (acao: () => Promise<void>) => {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupado(true); setErro(null);
    try { await acao(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { ocupadoRef.current = false; setOcupado(false); }
  };
  const modo: ModoVisita = rota.tipo === "visita" && (rota.modo === "livre" || rota.etapa === "selecao" || rota.etapa === "atividade" || (rota.etapa === "revisao" && rota.grupo && (/^[a-f0-9-]{36}$/.test(rota.grupo) || (rota.grupo.startsWith("{") || rota.grupo.startsWith("livre-"))))) ? "livre" : "agenda";
  const revisaoPreparada = rota.tipo === "visita" && (rota.etapa === "revisao" || rota.etapa === "atividade") && visita?.atividades.some(a => a.contexto?.grupoPlanner && chaveGrupo(a.contexto.grupoPlanner as GrupoPlannerInput) === rota.grupo);
  const mostraEntrada = visita && visita.status !== "ENCERRADA" && rota.tipo === "visita" && rota.etapa === "entrada";
  const mostraPlanner = visita && visita.status !== "ENCERRADA" && rota.tipo === "visita" && ["planejamento", "selecao", "revisao", "atividade"].includes(rota.etapa ?? "");
  const mostraAtendimento = visita && rota.tipo === "visita" && rota.etapa === "atendimento" && visita.atividades.length > 0;
  const sitioVisita = propriedades.find(p=>p.id===visita?.propriedadeId)?.nome;
  const rotuloSitio = sitioVisita ? (/^sítio\b/i.test(sitioVisita) ? sitioVisita : `Sítio ${sitioVisita}`) : "Sítio da visita";
  const propDaVisita = () => {
    const p = rota.tipo === "nova" ? sitioCadastro : visita?.propriedadeId ?? getPropriedadeAtiva();
    if (!p) throw new Error("Selecione o sítio da visita.");
    return p;
  };
  async function imprimir() {
    await executar(async () => {
      if (!visita) return;
      const registro = await reqV4<{ snapshot: { atividades: AtividadeVisita[]; nome?: string; data?: string } }>(`/visitas/${visita.id}/impressoes`, { propriedadeId: propDaVisita() });
      setImpressao(registro.snapshot);
    });
  }
  async function reimprimir(id:string) {
    await executar(async()=>{if(!visita)return;const registro=await reqV4<{snapshot:{atividades:AtividadeVisita[];nome?:string;data?:string}}>(`/visitas/${visita.id}/impressoes/${id}`,undefined,"GET",visita.propriedadeId);setImpressao(registro.snapshot);});
  }
  const voltarOrigem = () => {
    const origem = atividadeAtiva ? origemAtividadeVisita(atividadeAtiva) : null;
    if (origem === "livre" && visita && atividadeAtiva?.contexto?.grupoPlanner) {
      const grupo = atividadeAtiva.contexto.grupoPlanner as GrupoPlannerInput;
      if (grupo.origem === "SELECAO") irEtapa("selecao",{modo:"livre"});
      else irEtapa("revisao",{modo:"livre",grupo:chaveGrupo(grupo)});
      return;
    }
    irEtapa(origem === "livre" ? "selecao" : origem === "agenda" ? "planejamento" : "entrada", {modo:origem ?? undefined});
  };
  const voltarLista = () => { navegarPara(caminhoLista); };
  const registrarGuardaSaida = useCallback((fn: (() => Promise<boolean>) | null) => {
    guardarSaida.current = fn;
    cancelarGuardaGlobal.current?.(); cancelarGuardaGlobal.current = null;
    if (fn) cancelarGuardaGlobal.current = registrarGuardaNavegacao(fn);
  }, []);
  useEffect(() => () => { cancelarGuardaGlobal.current?.(); guardarSaida.current = null; }, []);
  useEffect(() => {
    const pop = () => {
      const seguinte = parseRotaVisita(window.location.pathname, window.location.search) ?? { tipo: "lista" as const };
      if (ignorarProximoPop.current) { ignorarProximoPop.current = false; setRota(seguinte); return; }
      const anterior = rotaAtual.current;
      const trocouAtividade = anterior.tipo === "visita" && seguinte.tipo === "visita" && anterior.etapa === "atendimento" && seguinte.etapa === "atendimento" && anterior.atividade !== seguinte.atividade;
      const saiuDoAtendimento = anterior.tipo === "visita" && anterior.etapa === "atendimento" && (seguinte.tipo !== "visita" || seguinte.id !== anterior.id || seguinte.etapa !== "atendimento");
      if ((trocouAtividade || saiuDoAtendimento) && guardarSaida.current) {
        const voltar = anterior.tipo === "visita" ? urlEtapaVisita(anterior.id, "atendimento", { atividade: anterior.atividade ?? atividadeAtiva?.id }, window.location.search) : caminhoLista;
        const resultado = executarComGuardaNavegacao(() => setRota(seguinte));
        if (resultado && typeof resultado.then === "function") void resultado.then(ok => {
          if (!ok) { window.history.replaceState(window.history.state, "", voltar); setRota(anterior); }
        }).catch(() => { window.history.replaceState(window.history.state, "", voltar); setRota(anterior); });
        return;
      }
      setRota(seguinte);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [atividadeAtiva]);

  return <PaginaFinanceira><div className={`print:hidden${mostraAtendimento ? " visita-fluxo visita-atendimento" : ""}`}>
    {rota.tipo === "lista" ? <>
      <PageHeader eyebrow="" titulo="Visitas veterinárias" acao={podeLancar && <Button onClick={() => { criacaoRef.current=null; setData(hoje()); setNome(""); setResponsavel(RESPONSAVEL_VAZIO); navegarPara(`${caminhoLista}/nova`); setRota({ tipo: "nova" }); }}><Plus size={18} aria-hidden/>Nova visita</Button>}/>
      <ErrorBox erro={erro}/>{carregando && <EsqueletoTabela label="Carregando visitas" />}
      {!carregando && !erro && <ConsultaVisitas visitas={lista} propriedades={propriedades} podeLancar={podeLancar} sitioSelecionado={!!getPropriedadeAtiva()} onAbrir={id => { navegarPara(`/pecuaria/visitas/${encodeURIComponent(id)}`); setRota(parseRotaVisita(window.location.pathname, window.location.search)!); }}/>}
    </> : rota.tipo === "nova" ? <>
      <ErrorBox erro={erro}/>{sitioCadastro == null ? <><PageHeader titulo="Nova visita" acao={<Button secondary onClick={voltarLista}>Voltar às visitas</Button>} /><Empty>Escolha um sítio no seletor de sítio para criar a visita.</Empty></> : <EntradaVisita ocupado={ocupado} podeLancar={podeLancar} onVoltar={voltarLista} onContinuar={modo=>void executar(async()=>{
        const dados={propriedadeId:propDaVisita(),data,nome,...responsavelParaPayload(responsavel)};
        const conteudo=JSON.stringify(dados);if(criacaoRef.current?.conteudo!==conteudo)criacaoRef.current={conteudo,chave:crypto.randomUUID()};
        const v=await criarVisita({...dados,chave:criacaoRef.current!.chave});
        navegarPara(urlEtapaVisita(v.id,modo==="agenda"?"planejamento":"selecao",{modo}));setRota(parseRotaVisita(window.location.pathname,window.location.search)!);
      })} contexto={<>
        <label>Nome da visita<input required minLength={2} maxLength={120} value={nome} onChange={e=>setNome(e.target.value)}/></label>
        <label>Data da visita<DatePicker required value={data} onChange={(valor) => setData(valor)} /></label>
        <div><span className="text-sm text-muted-foreground">Sítio da visita</span><p className="font-semibold">{propriedades.find(p => p.id === sitioCadastro)?.nome ?? "Sítio selecionado"}</p></div>
        <CampoResponsavel id="visita-responsavel" rotulo="Responsável" classeInput="w-full" valor={responsavel} onChange={setResponsavel}/>
      </>}/>}
    </> : <>
      {!mostraEntrada && !mostraPlanner && !mostraAtendimento && <PageHeader eyebrow="" titulo={visita?.nome ?? "Visita veterinária"} descricao={visita ? `${visita.data.slice(0,10).split("-").reverse().join("/")} · ${propriedades.find(p=>p.id===visita.propriedadeId)?.nome ?? "Sítio"} · ${visita.status}` : "Carregando visita…"} acao={<div className="flex flex-wrap gap-2"><Button secondary onClick={voltarLista}>Voltar às visitas</Button>{visita && podeLancar && visita.status !== "ENCERRADA" && rota.etapa === "atendimento" && <Button secondary onClick={()=>irEtapa("planejamento")}>Planejar visita</Button>}{visita && podeLancar && visita.status !== "ENCERRADA" && <Button secondary onClick={()=>irEtapa("entrada")}>Adicionar grupo</Button>}{visita && podeLancar && <Button secondary disabled={ocupado} onClick={()=>void imprimir()}>Gerar lista para impressão</Button>}{visita && podeLancar && visita.status !== "ENCERRADA" && <Button secondary={rota.etapa !== "atendimento"} disabled={ocupado} onClick={() => setConfirmarEncerramento(true)}>Encerrar visita</Button>}</div>}/>}
      <ErrorBox erro={erro}/>{carregando && <EsqueletoFicha label="Carregando visita" />}

      {mostraEntrada && visita && <EntradaVisita key={`entrada:${visita.id}`} existente ocupado={ocupado} podeLancar={podeLancar} onContinuar={modo=>irEtapa(modo==="agenda"?"planejamento":"selecao",{modo})} onVoltar={()=>visita.atividades.length?irEtapa("atendimento",{atividade:atividadeAtiva?.id}):voltarLista()} contexto={<>
        <dl><div><dt>Nome da visita</dt><dd>{visita.nome}</dd></div><div><dt>Data da visita</dt><dd>{dataBR(visita.data)}</dd></div><div><dt>Sítio</dt><dd>{rotuloSitio}</dd></div><div><dt>Responsável</dt><dd>{visita.responsavel??"Não informado"}</dd></div></dl>
      </>}/>}
      {mostraPlanner && visita && rota.tipo === "visita" && <PlannerVisita key={`${getUsuario()?.id ?? "sessao"}:${visita.propriedadeId}:${visita.id}:${modo}:${revisaoPreparada ? `preparado:${rota.grupo}` : "rascunho"}`} visita={visita} podeLancar={podeLancar} propriedadeNome={propriedades.find(p=>p.id===visita.propriedadeId)?.nome} modo={modo} etapa={rota.etapa??"planejamento"} grupo={rota.grupo} onEtapa={irEtapa} onMudou={carregar}
        acoesRevisao={rota.etapa === "revisao" && (podeLancar || visita.impressoes.length > 0) ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <BotaoInterface variant="outline" size="icon" className="size-11" aria-label="Mais ações da visita" title="Mais ações da visita"><Ellipsis aria-hidden /></BotaoInterface>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeLancar && <DropdownMenuItem disabled={ocupado} onSelect={() => void imprimir()}><Printer aria-hidden />Imprimir ficha de campo</DropdownMenuItem>}
              {visita.impressoes.map(i => <DropdownMenuItem key={i.id} disabled={ocupado} onSelect={() => void reimprimir(i.id)}>Reimprimir lista {i.criadoEm?.slice(0, 10) ?? i.id.slice(0, 8)}</DropdownMenuItem>)}
              {podeLancar && <><DropdownMenuSeparator /><DropdownMenuItem disabled={ocupado} onSelect={() => setConfirmarEncerramento(true)}>Encerrar visita</DropdownMenuItem></>}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : undefined}/>}
      {visita && rota.etapa === "atendimento" && <>
        <div className="visita-breadcrumb"><a href="/pecuaria/visitas" onClick={e=>{e.preventDefault();voltarLista();}}>Visitas veterinárias</a><span>/</span><span>Visita de {visita.data.slice(0,10).split("-").reverse().join("/")}</span></div>
        <header className="visita-cabecalho items-center">
          <div>
            <div className="visita-eyebrow">Visita veterinária · {rotuloSitio}{visita.status === "ENCERRADA" ? " · Encerrada" : ""}</div>
            <h1>Atendimento da visita</h1>
          </div>
          <div className="visita-acoes">
            {mostraAtendimento && podeLancar && visita.status !== "ENCERRADA" && <BotaoInterface type="button" className="h-11"
              disabled={ocupado} onClick={() => setConfirmarEncerramento(true)}>
              Encerrar visita
            </BotaoInterface>}
            {podeLancar && <BotaoInterface type="button" variant="outline" size="icon" className="size-11"
              aria-label="Imprimir ficha de campo" title="Imprimir ficha de campo" disabled={ocupado} onClick={() => void imprimir()}>
              <Printer aria-hidden />
            </BotaoInterface>}
            {visita.status !== "ENCERRADA" && <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <BotaoInterface type="button" variant="outline" size="icon" className="size-11" aria-label="Mais ações da visita" title="Mais ações da visita">
                  <Ellipsis aria-hidden />
                </BotaoInterface>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={voltarOrigem}>Rever grupo</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => irEtapa("entrada")}>Adicionar grupo</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>}
          </div>
        </header>
        <EtapasVisita modo={atividadeAtiva ? origemAtividadeVisita(atividadeAtiva)??undefined : undefined} etapa="atendimento" podeRevisar={false} podeAtender onNavegar={e=>e === "atendimento" ? irEtapa(e,{atividade:atividadeAtiva?.id}) : voltarOrigem()} bloqueado={visita.status === "ENCERRADA"}/>
        <div className="visita-atividades" aria-label="Atividades da visita">{visita.atividades.map(a=><button key={a.id} type="button" aria-pressed={a.id===atividadeAtiva?.id} onClick={()=>irEtapa("atendimento",{atividade:a.id})}><span>{nomeAtividadeVisita(a)}</span><small>{lotesAtividadeVisita(a)} · {a.totais?.totalParticipantes ?? a.participantes.length} animais · {a.totais?.confirmados ?? a.participantes.filter(p=>p.status === "CONFIRMADO").length} confirmados</small></button>)}{!visita.atividades.length && <Empty>Nenhuma atividade preparada.</Empty>}</div>
        {atividadeAtiva && <Transcricao key={atividadeAtiva.id} visita={visita} atividade={atividadeAtiva} podeLancar={podeLancar && visita.status !== "ENCERRADA"} podeRegularizar={podeLancar} onMudou={carregar} registrarGuardaSaida={registrarGuardaSaida}/>}
      </>}
      {visita && (mostraAtendimento || (mostraPlanner && rota.etapa !== "revisao")) && ((mostraPlanner && podeLancar) || visita.impressoes.length > 0) && <Panel className="mt-6">
        <CabecalhoTabela titulo="Opções da visita" />
        <div className="flex flex-wrap gap-3 p-4">
          {podeLancar && <>
            {!mostraAtendimento && <Button secondary disabled={ocupado} onClick={() => void imprimir()}>Gerar lista para impressão</Button>}
            {mostraPlanner && <Button secondary disabled={ocupado} onClick={() => setConfirmarEncerramento(true)}>Encerrar visita</Button>}
          </>}
          {visita.impressoes.map(i => <Button secondary key={i.id} onClick={() => void reimprimir(i.id)}>Reimprimir lista {i.criadoEm?.slice(0, 10) ?? i.id.slice(0, 8)}</Button>)}
        </div>
      </Panel>}
      {visita && confirmarEncerramento && <PainelCadastro aberto compacto titulo="Encerrar visita?" bloqueado={ocupado}
        onFechar={() => setConfirmarEncerramento(false)} erroRodape={erro}
        rodape={<><Button secondary disabled={ocupado} onClick={() => setConfirmarEncerramento(false)}>Cancelar</Button>
          <Button disabled={ocupado} onClick={() => void executarComGuardaNavegacao(() => {
            void executar(async () => {
              await reqV4("/visitas/" + visita.id + "/encerramento", { propriedadeId: propDaVisita() });
              setConfirmarEncerramento(false);
              await carregar();
            });
          })}>{ocupado ? "Encerrando…" : "Confirmar encerramento"}</Button></>}>
        <p>A visita será encerrada e ficará disponível para consulta e impressão.</p>
        <p className="mt-2 font-medium">{pendentes} {pendentes === 1 ? "atendimento pendente" : "atendimentos pendentes"}</p>
      </PainelCadastro>}
      {visita && rota.etapa !== "atendimento" && visita.status === "ENCERRADA" && <Panel><CabecalhoTabela titulo="Visita encerrada"/><div className="p-4">{visita.atividades.map(a=><Button key={a.id} secondary onClick={()=>void irEtapa("atendimento",{atividade:a.id})}>{a.nome}</Button>)}</div></Panel>}
      {visita && !mostraPlanner && !mostraAtendimento && visita.impressoes.length > 0 && <Panel className="mt-5"><CabecalhoTabela titulo="Listas de impressão preservadas"/><div className="p-4 flex flex-wrap gap-2">{visita.impressoes.map(i=><Button secondary key={i.id} onClick={()=>void reimprimir(i.id)}>Reimprimir lista {i.criadoEm?.slice(0,10)??i.id.slice(0,8)}</Button>)}{!visita.impressoes.length&&<p className="text-sm text-ink-3">Nenhuma lista gerada.</p>}</div></Panel>}
    </>}
  </div>{impressao && <FolhaVisita snapshot={impressao}/>}</PaginaFinanceira>;
}
