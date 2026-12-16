import { useEffect, useId, useImperativeHandle, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { RevisarToqueAptidao } from "./RevisarToqueAptidao";
import { Input } from "../../../components/ui/input";
import { ArrowUpRight, CalendarClock, ChevronRight, ClipboardCheck, ShieldCheck } from "lucide-react";
import { DadoReprodutivo, GradeReprodutiva } from "./GradeReprodutiva";
import { ToqueAptidaoFormulario } from "./ToqueAptidaoFormulario";
import { DatePicker } from "../../../components/DatePicker";
import { Button } from "../../../components/ui/button";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { formatBRDateISO, getHojeISO } from "../../../lib/hoje";
import { decidirElegibilidade, consultarElegibilidade, descreverMotivo, type ElegibilidadeNaData } from "./elegibilidade-api";
import type { PainelReprodutivo } from "./api";
import "./aptidao-animal.css";

const situacoes: Record<string, string> = { VAZIA: "Vazia", GESTANTE: "Gestante", AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico", DESCONHECIDA: "Desconhecida" };

type ConsultaAptidao = {
  animal: PainelReprodutivo["animais"][number];
  detalheSituacao?: string | null;
  pendentes: number | null;
  verPainel: (painel: "restricoes" | "retornos") => void;
  abrirExame: MutableRefObject<(() => void) | null>;
};

export function ElegibilidadeAnimal({ animalId, propriedadeId, painel, podeLancar, onMudou, naFicha = false, consulta }: {
  consulta?: ConsultaAptidao;
  animalId: string; propriedadeId: number; painel: PainelReprodutivo; podeLancar: boolean; onMudou?: () => void; naFicha?: boolean;
}) {
  const [data, setData] = useState(getHojeISO), [aberto, setAberto] = useState(false), [atualizacao, setAtualizacao] = useState(0);
  const [resultado, setResultado] = useState<ElegibilidadeNaData | null>(null), [erro, setErro] = useState(""), [carregando, setCarregando] = useState(false);
  useEffect(() => { setAberto(false); setData(getHojeISO()); }, [animalId, propriedadeId]);
  useEffect(() => {
    let ativo = true; setResultado(null); setErro(""); setCarregando(Boolean(data));
    if (data) void consultarElegibilidade(animalId, propriedadeId, data).then(r => { if (ativo) setResultado(r); }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : String(e)); }).finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [animalId, propriedadeId, data, atualizacao, painel]);
  useEffect(() => { if (!podeLancar) setAberto(false); }, [podeLancar]);
  const origemExame = useRef<HTMLElement | null>(null);
  useImperativeHandle(naFicha && podeLancar ? consulta?.abrirExame : null, () => () => {
    origemExame.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAberto(true);
  }, []);
  function fecharExame() {
    setAberto(false);
    const botao = origemExame.current;
    if (botao) requestAnimationFrame(() => {
      if (botao.isConnected && document.activeElement === document.body) botao.focus({ preventScroll: true });
    });
  }

  const r = resultado?.animalId === animalId && resultado.propriedadeId === propriedadeId && resultado.dataReferencia === data ? resultado : null;
  const aptidao = r?.aptidao;
  const atualizar = () => { setAtualizacao(v => v + 1); onMudou?.(); };
  const controle = <DatePicker popoverClassName={naFicha ? "z-[1250]" : undefined} aria-label="Data de referência da aptidão" value={data} onChange={setData}/>;
  const registrar = podeLancar && <Button type="button" variant="outline" onClick={() => setAberto(true)}>Registrar exame de aptidão</Button>;
  const situacao = situacoes[r?.situacaoReprodutiva ?? "DESCONHECIDA"] ?? "Desconhecida";
  const estado = aptidao?.estado === "APTA" ? "Apta" : aptidao?.estado === "NAO_APTA" ? "Não apta"
    : !naFicha ? "Pendente de avaliação" : aptidao ? "Pendente" : "Sem avaliação";
  const pev = r?.pevOriginalAte ? formatBRDateISO(r.pevOriginalAte) : "Não informado";
  const evidencia = aptidao?.exameId && `/pecuaria/sanidade?aba=exames&animalId=${animalId}&detalheTipo=exame&detalheId=${aptidao.exameId}&sitio=${propriedadeId}`;
  const revisao = podeLancar && aptidao?.exameId && <RevisarToqueAptidao
    naFicha={naFicha} combinado={aptidao.finalidadePrincipal !== "APTIDAO_REPRODUTIVA"}
    key={aptidao.exameId} exameId={aptidao.exameId} propriedadeId={propriedadeId} onMudou={atualizar}/>;
  const atual = data === getHojeISO();
  const motivos = r?.motivos.filter(m => m !== "GESTACAO_CONFIRMADA" || r.situacaoReprodutiva !== "GESTANTE") ?? [];
  const parecer = [...new Set([
    ...(naFicha && aptidao?.estado === "PENDENTE" ? aptidao.motivos : []),
    ...motivos, ...(r?.alertas ?? []), ...(r?.necessidadeAptidao?.pendencias ?? []),
  ].map(descreverMotivo))].map(m => <p key={m}>{m}</p>);
  const aviso = carregando ? <p role="status">Consultando aptidão…</p>
    : erro ? <p role="alert">{erro}</p> : !data ? <p>Escolha uma data para consultar.</p> : null;

  return <div className="space-y-3">
    {naFicha ? <GradeReprodutiva titulo="Data da consulta" icone={ClipboardCheck} controle={controle}
      acoesInternas={evidencia && <>
        <Button asChild variant="outline"><a href={evidencia}><ArrowUpRight aria-hidden/>Ver evidência</a></Button>
        {revisao}
      </>}
      aviso={aviso ?? (consulta && !atual && <p className="text-sm">A aptidão corresponde à data consultada. As restrições e os retornos abaixo são atuais.</p>)}
      acoes={consulta ? <AtalhosAptidao consulta={consulta}/> : registrar}>
      {r && <>
        <DadoReprodutivo rotulo="Aptidão" destaque>{estado}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Situação" destaque>{situacao}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Último exame">{aptidao?.data ? formatBRDateISO(aptidao.data) : "Sem registro"}</DadoReprodutivo>
        <DadoReprodutivo rotulo="PEV original">{pev}</DadoReprodutivo>
        {atual && consulta?.detalheSituacao && <DadoReprodutivo rotulo="Última referência" inteiro>{consulta.detalheSituacao}</DadoReprodutivo>}
        {atual && consulta?.animal.restricoes.map(item => <DadoReprodutivo key={item.id} rotulo="Motivo da restrição" inteiro>
          {item.motivo}
          <span className="mt-1 block text-sm font-medium">
            {item.data ? formatBRDateISO(item.data) : "Início não informado"} · {item.ate ? "até " + formatBRDateISO(item.ate) : "sem prazo"}
          </span>
        </DadoReprodutivo>)}
        {parecer.length > 0 && <DadoReprodutivo rotulo="Parecer" inteiro>{parecer}</DadoReprodutivo>}
        {aptidao?.retornoEm && <DadoReprodutivo rotulo="Retorno de aptidão" inteiro>{formatBRDateISO(aptidao.retornoEm)}</DadoReprodutivo>}
      </>}
    </GradeReprodutiva> : <>
      <div className="flex flex-wrap items-center gap-3">{controle}{registrar}</div>
      {aviso}
      {r && <>
        <dl className="repro-metricas" aria-label="Situação reprodutiva e aptidão">
          <div><dt>Situação reprodutiva</dt><dd>{situacao}</dd></div>
          <div><dt>Aptidão</dt><dd>{estado}</dd></div>
          <div><dt>PEV original</dt><dd>{pev}</dd></div>
        </dl>
        {aptidao?.data && <p>Exame de {formatBRDateISO(aptidao.data)}{evidencia && <> · <a className="underline" href={evidencia}>Ver evidência</a></>}</p>}
        {revisao}
        {aptidao?.retornoEm && <p>Retorno de aptidão: {formatBRDateISO(aptidao.retornoEm)}</p>}
        {parecer}
      </>}
    </>}
    {podeLancar && aptidao?.bloqueioAnteriorId && r?.vinculoCicloId && <EncerrarBloqueioAnterior vinculoCicloId={r.vinculoCicloId} key={aptidao.bloqueioAnteriorId} propriedadeId={propriedadeId} onMudou={atualizar} naFicha={naFicha}/>}
    {r?.necessidadeAptidao?.estado === "AVALIACAO_DEVIDA" && <p role="status">Idade/peso ou prazo pós-parto indicam avaliação devida. O aviso não determina aptidão.</p>}
    {r?.acompanhamentoAptidao?.visitasAbertas.map(v => <p key={v.id}><a className="underline" href={`/pecuaria/visitas/${v.id}`}>{v.nome}</a></p>)}
    {podeLancar && (!consulta || aberto) && <ToqueAptidaoFormulario key={`${animalId}:${propriedadeId}`} emModal aberto={aberto} onFechar={fecharExame} animalId={animalId} propriedadeId={propriedadeId} onMudou={() => { fecharExame(); atualizar(); }}/>}
  </div>;
}

function AtalhosAptidao({ consulta }: { consulta: ConsultaAptidao }) {
  const { animal, pendentes, verPainel } = consulta;
  const total = animal.restricoes.length;
  return <>
    <Button type="button" variant="outline" className="repro-atalho-aptidao" onClick={() => verPainel("restricoes")}>
      <ShieldCheck aria-hidden/>
      <span>Restrições <span className="repro-atalho-resumo">{total === 0 ? "Nenhuma ativa" : total === 1 ? "1 ativa" : total + " ativas"}</span></span>
      <ChevronRight aria-hidden/>
    </Button>
    <Button type="button" variant="outline" className="repro-atalho-aptidao" onClick={() => verPainel("retornos")}>
      <CalendarClock aria-hidden/>
      <span>Retornos <span className="repro-atalho-resumo">{pendentes == null ? "Não consultado" : pendentes === 0 ? "Sem pendências" : pendentes === 1 ? "1 pendente" : pendentes + " pendentes"}</span></span>
      <ChevronRight aria-hidden/>
    </Button>
  </>;
}

function EncerrarBloqueioAnterior({ vinculoCicloId, propriedadeId, onMudou, naFicha }: { vinculoCicloId: string; propriedadeId: number; onMudou: () => void; naFicha: boolean }) {
  const [motivo, setMotivo] = useState(""), [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false);
  const [aberto, setAberto] = useState(false);
  const formulario = useId();
  const chave = useRef<{ motivo: string; chave: string } | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setErro("");
    if (chave.current?.motivo !== motivo) chave.current = { motivo, chave: crypto.randomUUID() };
    try {
      await decidirElegibilidade({ vinculoCicloId, propriedadeId, motivo, chave: chave.current.chave, data: getHojeISO(), tipo: "RETOMAR_POLITICA", aptaDesde: null });
      setAberto(false);
      onMudou();
    }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível encerrar o bloqueio."); }
    finally { setOcupado(false); }
  }

  function fechar() {
    if (ocupado) return;
    setAberto(false);
    setErro("");
  }

  const confirmar = <Button disabled={ocupado} type="submit" form={formulario}>Encerrar bloqueio anterior</Button>;
  const conteudo = <form id={formulario} className={naFicha ? "grid gap-4 p-5" : "space-y-3"} onSubmit={salvar}>
    <p>Registre o encerramento de hoje com motivo. O bloqueio anterior permanece no histórico e a aptidão exige um novo exame após o encerramento.</p>
    <label>Motivo do encerramento<Input required disabled={ocupado} minLength={5} maxLength={1000} value={motivo} onChange={e => setMotivo(e.target.value)}/></label>
    {erro && <p role="alert">{erro}</p>}
    {!naFicha && confirmar}
  </form>;
  return naFicha ? <>
    <Button type="button" variant="outline" onClick={() => setAberto(true)}>Revisar bloqueio anterior</Button>
    {aberto && <DialogFinanceiro titulo="Revisar bloqueio anterior" onClose={fechar} rodape={<div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" disabled={ocupado} onClick={fechar}>Cancelar</Button>
      {confirmar}
    </div>}>{conteudo}</DialogFinanceiro>}
  </> : <details><summary>Revisar bloqueio anterior</summary>{conteudo}</details>;
}
