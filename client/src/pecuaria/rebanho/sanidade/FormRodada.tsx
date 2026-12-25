import { recusaConfirmada, AVISO_ENVIO_PENDENTE } from "./recibo-coletivo";
import { PaginaColetivoSanitario } from "./PaginaColetivoSanitario";
import { PlanilhaParticipantes } from "./PlanilhaParticipantes";
import { prepararRevisaoCiclo } from "./RevisaoCiclo";
import { nomeExame } from "./nomeExame";
import { SelectBuscavel } from "../../../components/SelectBuscavel";
import { consultaProtocolo, reqProtocolo } from "../protocolos/api";
import type { PaginaProtocolo } from "../protocolos/EtapasProtocolo";
import { ListaRascunho } from "../protocolos/ListaRascunho";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { CalendarDays, Check, ClipboardCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DatePicker } from "../../../components/DatePicker";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { Button, ErrorBox, hoje } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { SeletorAnimais } from "../components/SeletorAnimais";
import type { AnimalResumo } from "../types";
import { criarRodada, preverRodada, preverParticipantes, adicionarParticipantes, type CriarRodadaInput, type ItemEntradaRodada, type PreviaRodada, type RodadaSanitaria } from "./rodadas-api";
import { buscarFichaAnimal, obterCatalogos } from "../api";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { SanidadeApiError } from "./api";
import { dataSanitaria, nomeAnimalSanitario, unidadeSanitaria } from "./rotulos";

type VersaoPublicada = { id: string; nome: string; versao: number };

function prepararItem(item: ItemEntradaRodada) {
  const justificativaInicio = item.justificativaInicio?.trim();
  const justificativaSobreposicao = item.justificativaSobreposicao?.trim();
  return {
    animalId: item.animalId,
    ...(item.inicio ? { inicio: item.inicio } : {}),
    ...(justificativaInicio ? { justificativaInicio } : {}),
    ...(item.confirmarSobreposicao ? { confirmarSobreposicao: true } : {}),
    ...(justificativaSobreposicao ? { justificativaSobreposicao } : {}),
  };
}

type Props = {
  contextoColetivo?: string;
  rodada?: RodadaSanitaria;
  animalInicial?: string;
  animaisIniciais?: AnimalResumo[];
  onFechar: () => void;
  onSalvo: (id: string) => void;
  onRetirar?: (id: string) => void;
};

export function FormRodada({ rodada, animalInicial, animaisIniciais, onFechar, onSalvo, contextoColetivo, onRetirar }: Props) {
  const selecaoFixa = !!contextoColetivo && !!animaisIniciais?.length;
  const [nome, setNome] = useState(rodada?.nome ?? "");
  const [sitioId, setSitioId] = useState<number | null>(rodada?.propriedadeId ?? animaisIniciais?.[0]?.propriedade?.id ?? getPropriedadeAtiva());
  const [sitios, setSitios] = useState<Array<{ id: number; nome: string }>>([]);
  const [campoErro, setCampoErro] = useState("");
  const formulario = useRef<HTMLFormElement>(null);
  const [protocolo, setProtocolo] = useState<VersaoPublicada | null>(rodada?.protocolo ?? null);
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const protocoloId = protocolo?.id ?? "";
  async function buscarProtocolos({ busca, selecionadoId }: { busca: string; selecionadoId?: string }) {
    if (selecionadoId) {
      const itens = protocolo?.id === selecionadoId ? [protocolo] : [];
      return { itens, total: itens.length };
    }
    const dados = await reqProtocolo<PaginaProtocolo<VersaoPublicada>>(
      `/versoes${consultaProtocolo({ tipo: "SANITARIO", busca })}`, sitioId ?? undefined,
    );
    return { ...dados, itens: dados.itens.map(item => ({ ...item, nome: `${item.nome} · v${item.versao}` })) };
  }
  const [inicioInicial] = useState(() => rodada?.inicioReferencia.slice(0, 10) ?? hoje());
  const [inicio, setInicio] = useState(inicioInicial);
  const [animais, setAnimais] = useState<AnimalResumo[]>(animaisIniciais ?? []);
  const [itens, setItens] = useState<Record<string, ItemEntradaRodada>>(Object.fromEntries((animaisIniciais ?? []).map((a) => [a.id, { animalId: a.id }])));
  const [selecionando, setSelecionando] = useState(false);
  const [conferencia, setConferencia] = useState<{
    previa: PreviaRodada;
    dados: CriarRodadaInput;
    revisao?: ReturnType<typeof prepararRevisaoCiclo>;
  }>();
  const previa = conferencia?.previa;
  const [erro, setErro] = useState<string | null>(null);
  const [envioPendente, setEnvioPendente] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const chave = useRef(crypto.randomUUID());
  const trava = useRef(false);
  const revisao = useRef(0);
  useEffect(() => { if (selecaoFixa) return; let vivo = true; obterCatalogos().then((v) => { if (vivo) setSitios(v.propriedades); }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, [selecaoFixa]);
  useEffect(() => { const el = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]'); el?.focus(); el?.scrollIntoView?.({ block: "center" }); }, [campoErro, erro]);
  useEffect(() => { let vivo = true; if (animalInicial) buscarFichaAnimal(animalInicial).then((a) => { if (vivo) { setAnimais([a]); setItens({ [a.id]: { animalId: a.id } }); } }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, [animalInicial]);

  function editar() { revisao.current++; chave.current = crypto.randomUUID(); setConferencia(undefined); setErro(null); setCampoErro(""); }
  function retirar(id: string) {
    editar();
    setAnimais(atuais => atuais.filter(a => a.id !== id));
    setItens(atuais => {
      const novos = { ...atuais };
      delete novos[id];
      return novos;
    });
    onRetirar?.(id);
  }
  function alterarItem(id: string, patch: Partial<ItemEntradaRodada>) { editar(); setItens((v) => ({ ...v, [id]: { ...v[id], animalId: id, ...patch } })); }
  async function enviar(confirmar: boolean) {
    if (trava.current || confirmar !== !!conferencia) return;
    const propriedadeId = rodada?.propriedadeId ?? sitioId;
    if (!propriedadeId) { setErro("Selecione o sítio do ciclo na data de início."); setCampoErro("propriedadeId"); return; }
    if (contextoColetivo && nome.trim().length < 2) { setErro("Use pelo menos dois caracteres para o nome do ciclo."); setCampoErro("nome"); return; }
    if (!protocolo || !protocoloId) { setErro("Selecione um protocolo publicado."); setCampoErro("protocoloId"); return; }
    if (contextoColetivo && !inicio) { setErro("Informe o início de referência."); setCampoErro("inicioReferencia"); return; }
    if (!animais.length || animais.length > 100) { setErro("Selecione entre 1 e 100 animais."); return; }
    if (contextoColetivo && animais.some(a => itens[a.id].inicio === "")) { setErro("Informe a data de início de cada animal."); return; }
    const entradas = animais.map((a) => {
      const item = itens[a.id];
      return prepararItem({
        ...item, animalId: a.id,
        justificativaInicio: item.inicio && item.inicio !== inicio ? item.justificativaInicio : undefined,
        justificativaSobreposicao: item.confirmarSobreposicao ? item.justificativaSobreposicao : undefined,
      });
    });
    if (entradas.some((i) => i.inicio && i.inicio !== inicio && (i.justificativaInicio?.trim().length ?? 0) < 5)) { setErro("Explique a data diferente de cada animal com pelo menos 5 caracteres."); return; }
    if (entradas.some((i) => i.confirmarSobreposicao && (i.justificativaSobreposicao?.trim().length ?? 0) < 5)) { setErro("Explique cada sobreposição confirmada com pelo menos 5 caracteres."); return; }
    trava.current = true; setOcupado(true); setErro(null);
    const atual = revisao.current;
    const body = conferencia?.dados ?? { chave: chave.current, propriedadeId, nome: nome.trim(), protocoloId, inicioReferencia: inicio, itens: entradas };
    try {
      if (!confirmar) {
        const v = rodada ? await preverParticipantes(rodada.id, {
          chave: chave.current, propriedadeId, itens: entradas.map(i => ({ ...i, inicio: i.inicio ?? inicio })),
        }) : await preverRodada(body);
        const participantes = contextoColetivo ? prepararRevisaoCiclo(v, body, animais, protocolo.nome) : undefined;
        if (atual === revisao.current) setConferencia({ previa: v, dados: body, revisao: participantes });
      } else if (rodada) { await adicionarParticipantes(rodada.id, { chave: chave.current, propriedadeId, itens: entradas.map((i) => ({ ...i, inicio: i.inicio ?? inicio })) }); onSalvo(rodada.id); }
      else {
        const v = await criarRodada(body);
        if (contextoColetivo && (typeof v?.id !== "string" || !v.id.trim() || v.propriedadeId !== propriedadeId || v.protocoloId !== protocoloId)) {
          throw new Error(AVISO_ENVIO_PENDENTE);
        }
        onSalvo(v.id);
      }
    } catch (e: unknown) {
      if (contextoColetivo && confirmar && !recusaConfirmada(e, envioPendente)) {
        setErro(AVISO_ENVIO_PENDENTE);
        setEnvioPendente(true);
        return;
      }
      setEnvioPendente(false);
      if (contextoColetivo && confirmar) setConferencia(undefined);
      if (atual === revisao.current) { setErro(e instanceof Error ? e.message : String(e)); setCampoErro(e instanceof SanidadeApiError ? e.campo ?? "" : ""); } }
    finally { trava.current = false; setOcupado(false); }
  }
  // Um novo participante pode ter ingressado no sítio depois do início do ciclo; a prévia confere sua data individual.
  const seletor = selecionando && <SeletorAnimais limite={100} propriedadeId={sitioId ?? undefined} data={rodada ? undefined : inicio?.slice(0, 10) || undefined} animaisIniciais={animais} onCancelar={() => setSelecionando(false)} onConfirmar={v => {
    editar();
    setAnimais(v);
    setItens(Object.fromEntries(v.map(a => [a.id, itens[a.id] ?? { animalId: a.id }])));
    setSelecionando(false);
  }} />;
  if (!contextoColetivo && seletor) return seletor;
  const botao = contextoColetivo && conferencia
    ? <Button type="button" disabled={ocupado} onClick={() => void enviar(true)}>
        <Check aria-hidden/>{ocupado ? "Salvando…" : envioPendente ? "Tentar novamente" : "Confirmar ciclo"}
      </Button>
    : <Button type="submit" form="form-rodada" disabled={ocupado || !animais.length}>
        {contextoColetivo && <ClipboardCheck aria-hidden/>}
        {ocupado ? "Aguarde…" : contextoColetivo ? "Revisar ciclo" : previa ? "Confirmar ciclo" : "Conferir calendário"}
      </Button>;
  const corpo =
    <form data-pec-formulario ref={formulario} id="form-rodada" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!contextoColetivo || !previa) void enviar(!!previa); }}>
      {!conferencia?.revisao && (!["nome", "protocoloId", "inicioReferencia", "propriedadeId"].includes(campoErro) || selecaoFixa && campoErro === "propriedadeId") && <ErrorBox erro={erro} />}
      <fieldset disabled={ocupado || !!conferencia?.revisao} className="grid gap-4">
        <section className="grid min-w-0 gap-3" aria-label="Identificação">
          {!contextoColetivo && <h3 id="rodada-identificacao" className="font-semibold">Identificação</h3>}
          <div className={contextoColetivo ? "san-dados-comuns" : "grid min-w-0 gap-3 sm:grid-cols-2"}>
            <CampoFormulario id="rodada-nome" rotulo="Nome do ciclo" erro={campoErro === "nome" ? erro ?? undefined : undefined} obrigatorio>{(p) => <input {...p} required maxLength={120} disabled={!!rodada} className={classeInput} value={nome} onChange={(e) => { editar(); setNome(e.target.value); }} />}</CampoFormulario>
            {rodada ? <label className="grid gap-1.5 text-sm font-medium">Protocolo publicado<input disabled className={classeInput} value={`${rodada.protocolo.nome} · v${rodada.protocolo.versao}`} /></label> :
              <SelectBuscavel key={sitioId} rotulo="Protocolo publicado" valor={protocoloId} buscar={buscarProtocolos} containerPopover={portal} placeholder="Selecionar protocolo" erroCampo={campoErro === "protocoloId" ? erro ?? undefined : undefined} onChange={(_, item) => {
                editar();
                setProtocolo(item ?? null);
                setItens(v => Object.fromEntries(Object.entries(v).map(([id, dados]) => [id, { ...dados, confirmarSobreposicao: false, justificativaSobreposicao: "" }])));
              }} />}
            <CampoFormulario id="rodada-inicio" rotulo="Início de referência" erro={campoErro === "inicioReferencia" ? erro ?? undefined : undefined} obrigatorio>{(p) => <DatePicker {...p} abrirNoCampo={!!contextoColetivo} required disabled={!!rodada} value={inicio} onChange={(v) => { editar(); setInicio(v); setItens((p) => Object.fromEntries(Object.entries(p).map(([id, i]) => [id, { ...i, confirmarSobreposicao: false, justificativaSobreposicao: "" }]))); }} />}</CampoFormulario>
            {!selecaoFixa && <CampoFormulario id="rodada-sitio" rotulo="Sítio na data de início" erro={campoErro === "propriedadeId" ? erro ?? undefined : undefined} obrigatorio>{(p) => <SelectCampo {...p} required disabled={!!rodada} className={classeInput} value={sitioId ?? ""} onValueChange={(valorSelecionado) => { editar(); setSitioId(valorSelecionado ? Number(valorSelecionado) : null); setItens((v) => Object.fromEntries(Object.entries(v).map(([id, i]) => [id, { ...i, confirmarSobreposicao: false, justificativaSobreposicao: "" }]))); }}><option value="">Selecione</option>{rodada && !sitios.some((s) => s.id === rodada.propriedadeId) && <option value={rodada.propriedadeId}>Sítio do ciclo</option>}{sitios.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</SelectCampo>}</CampoFormulario>}
          </div>
        </section>
        {contextoColetivo
          ? <>
              {!selecaoFixa && <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Participantes</h3>
                <Button secondary disabled={!sitioId || !inicio} onClick={() => setSelecionando(true)}>{animais.length ? "Alterar seleção" : "Selecionar animais"}</Button>
              </div>}
              {animais.length > 0 && <PlanilhaParticipantes key={protocoloId + inicio + "-" + sitioId}
                animais={animais} itens={itens} inicio={inicio} ocupado={ocupado || !!conferencia} onRetirar={retirar}
                campoErro={campoErro} erro={erro} onEditar={novos => { editar(); setItens(novos); }} />}
            </>
          : <section aria-labelledby="rodada-participantes" className="grid gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="rodada-participantes" className="font-semibold">Participantes</h3>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-secondary px-2 py-1 text-xs font-medium tabular-nums">{animais.length} selecionados</span>
              <Button secondary disabled={!sitioId || !inicio} onClick={() => setSelecionando(true)}>Selecionar animais</Button>
            </div>
          </div>
          {animais.length > 0 && <ListaRascunho itens={animais} rotulo="animais selecionados" texto={nomeAnimalSanitario} renderizar={(a, indice) => <section key={a.id} className="grid gap-3 rounded-lg border border-border p-3"><strong>{nomeAnimalSanitario(a)}</strong>{campoErro.startsWith(`itens.${indice}.`) && <p role="alert" className="text-sm text-destructive">{erro}</p>}<label>Início de {a.brinco}<DatePicker aria-invalid={campoErro === `itens.${indice}.inicio` || undefined} value={itens[a.id]?.inicio ?? inicio} onChange={(v) => alterarItem(a.id, { inicio: v, confirmarSobreposicao: false, justificativaSobreposicao: "" })} /></label>{itens[a.id]?.inicio && itens[a.id].inicio !== inicio && <label>Motivo da data diferente<textarea required minLength={5} maxLength={500} className={classeInput} value={itens[a.id]?.justificativaInicio ?? ""} onChange={(e) => alterarItem(a.id, { justificativaInicio: e.target.value })} /></label>}<ConfirmacaoCiencia id={`sobreposicao-${a.id}`} checked={itens[a.id]?.confirmarSobreposicao ?? false} onChange={(v) => alterarItem(a.id, { confirmarSobreposicao: v })}>Confirmo sobreposição de {a.brinco}</ConfirmacaoCiencia>{itens[a.id]?.confirmarSobreposicao && <label>Motivo da sobreposição<textarea required minLength={5} maxLength={500} className={classeInput} value={itens[a.id]?.justificativaSobreposicao ?? ""} onChange={(e) => alterarItem(a.id, { justificativaSobreposicao: e.target.value })} /></label>}</section>} />}
        </section>}
      </fieldset>
      <div ref={setPortal} />
      {!contextoColetivo && previa && <section className="grid gap-3" aria-label="Calendário previsto"><h3 className="font-semibold">Calendário previsto por animal</h3>{previa.avisos?.map((a, i) => <p key={i} role="alert">{a}</p>)}<ListaRascunho itens={previa.itens} rotulo="animais do calendário" texto={i => animais.find(a => a.id === i.animalId)?.brinco ?? i.animalId} renderizar={i => <div key={i.animalId}><strong>{animais.find((a) => a.id === i.animalId)?.brinco ?? i.animalId}</strong>{i.avisos?.map((a, n) => <p key={n} role="alert">{a}</p>)}<ListaRascunho itens={i.tarefas} rotulo="etapas previstas" renderizar={t => <p key={t.etapaId}>{dataSanitaria(t.previstaPara)} · {t.parametros.tipo === "APLICACAO" ? "Aplicação" : "Exame"} · {t.parametros.dose ? `${t.parametros.produtoNomeSnapshot ?? "Produto planejado"} · ${t.parametros.dose} ${unidadeSanitaria(t.parametros.unidade ?? "")}` : nomeExame(t.parametros.tipoExameId, t.parametros.tipoExameNomeSnapshot)}</p>} /></div>} /></section>}
    </form>;
  const quantidade = animais.length === 1 ? "1 animal" : animais.length + " animais";
  if (contextoColetivo) return <PaginaColetivoSanitario titulo="Iniciar ciclo de protocolo"
    contexto={selecaoFixa ? contextoColetivo : [contextoColetivo, quantidade, sitios.find(s => s.id === sitioId)?.nome].filter(Boolean).join(" · ")}
    alterado={selecaoFixa
      ? !!nome || !!protocoloId || inicio !== inicioInicial || Object.values(itens).some(i => i.inicio !== undefined || i.confirmarSobreposicao)
      : revisao.current > 0}
    ocupado={ocupado} onFechar={onFechar}
    revisao={conferencia?.revisao && { titulo: "Revisar ciclo", itens: conferencia.revisao, onVoltar: envioPendente ? undefined : () => setConferencia(undefined) }}
    rodape={<>
      <div role="status">
        {conferencia && erro ? <p role="alert" className="text-destructive">{erro}</p> :
          <strong>{quantidade} no ciclo</strong>}
        {previa?.avisos?.map((aviso, i) => <p role="alert" key={i}>{aviso}</p>)}
      </div>
      {botao}
    </>}
    destinoVolta={selecaoFixa ? undefined : "Voltar à agenda"}>
    {corpo}
    {seletor}
  </PaginaColetivoSanitario>;
  return <PainelCadastro icon={CalendarDays} aberto bloqueado={ocupado} alteracoesExternas={revisao.current > 0}
    titulo={rodada ? "Adicionar participantes" : "Iniciar ciclo de protocolo"} onFechar={() => { if (!ocupado) onFechar(); }}
    rodape={botao}>{corpo}</PainelCadastro>;
}
