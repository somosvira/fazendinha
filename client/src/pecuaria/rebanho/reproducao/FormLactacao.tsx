import { DatePicker } from "../../../components/DatePicker";
import { listarPartosDeclarados, type PartoDeclarado } from "./maternidade-api";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { reqV4, type FatoReprodutivo } from "./api";
import "./registro-reprodutivo.css";
import { SelectCampo } from "@/financeiro/SelectCampo";
export function FormLactacao({ animalId, partos = [], onFechar, onSalvo, propriedadeId: propriedadeInformada }: { animalId: string; propriedadeId?: number; partos?: FatoReprodutivo[]; onFechar: () => void; onSalvo: () => void }) {
  const [inicioHorario, setInicioHorario] = useState("");
  const [inicio, setInicio] = useState(""); const [fim, setFim] = useState(""); const [partoId, setPartoId] = useState(""); const [motivo, setMotivo] = useState(""); const [erro, setErro] = useState<string | null>(null); const [ocupado, setOcupado] = useState(false); const envio = useRef<{ payload: string; chave: string } | null>(null);
  const [declarados, setDeclarados] = useState<PartoDeclarado[]>([]);
  const sitio = propriedadeInformada ?? getPropriedadeAtiva();
  useEffect(() => {
    let ativo = true;
    if (sitio) listarPartosDeclarados(animalId, sitio).then(lista => {
      if (ativo) setDeclarados(lista.filter(d => d.propriedadeId === sitio && d.referencia?.length === 10 && !d.parto));
    }).catch(() => { if (ativo) setErro("Não foi possível conferir os partos declarados da matriz."); });
    return () => { ativo = false; };
  }, [animalId, sitio]);
  async function salvar() {
    if (ocupado) return; const propriedadeId = propriedadeInformada ?? getPropriedadeAtiva(); if (!propriedadeId) { setErro("Selecione o sítio do início da lactação."); return; }
    const input = { animalId, propriedadeId, inicio, ...(inicioHorario ? { inicioHorario } : {}), encerradaEm: fim || null, ...(partoId.startsWith("relato:") ? { partoDeclaradoId: partoId.slice(7) } : { partoId: partoId || null }), motivo }; const payload = JSON.stringify(input); if (envio.current?.payload !== payload) envio.current = { payload, chave: crypto.randomUUID() };
    setOcupado(true); setErro(null); try { await reqV4("/reproducao/lactacoes", { ...input, chave: envio.current.chave }, "POST", propriedadeId); onSalvo(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setOcupado(false); }
  }
  return <PainelCadastro aberto titulo="Informar lactação histórica" onFechar={onFechar} bloqueado={ocupado} rodape={<><Button secondary disabled={ocupado} onClick={onFechar}>Cancelar</Button><Button type="submit" form="lactacao-historica" disabled={ocupado}>{ocupado ? "Salvando…" : "Registrar lactação"}</Button></>}><form id="lactacao-historica" className="repro-registro" onSubmit={e => { e.preventDefault(); void salvar(); }}><ErrorBox erro={erro} /><fieldset className="repro-registro-dados"><legend>Período conhecido</legend><div className="repro-registro-identidade"><label className="relative grid gap-1 text-sm">Início da lactação<DatePicker className="mt-1.5" required value={inicio} onChange={(valor) => setInicio(valor)} /></label><label className="grid gap-1 text-sm">Encerramento (opcional)<DatePicker className="mt-1.5" min={inicio} value={fim} onChange={(valor) => setFim(valor)} /></label></div></fieldset><section className="repro-registro-dados" aria-label="Origem do histórico"><h2>Origem do histórico</h2><p>Para uma vaca comprada em lactação, informe o início conhecido. O parto anterior é opcional.</p><label className="grid gap-1 text-sm">Horário de início (opcional)<input type="time" className={classeInput} value={inicioHorario} onChange={e => setInicioHorario(e.target.value)} /></label><label className="grid gap-1 text-sm">Parto vinculado (opcional)<SelectCampo className={classeInput} value={partoId} onValueChange={(valor) => {
      setPartoId(valor);
      const referencia = declarados.find(d => "relato:" + d.id === valor)?.referencia;
      if (referencia) setInicio(referencia);
    }}><option value="">Sem parto conhecido</option>{declarados.map(d => <option key={d.id} value={"relato:" + d.id}>{d.referencia} · Parto declarado</option>)}{partos.filter(p => p.animalId === animalId && p.status !== "ANULADO").map(p => <option key={p.id} value={p.id}>{p.data.slice(0, 10)} · {p.tipo}</option>)}</SelectCampo></label><label className="grid gap-1 text-sm">Motivo / fonte do histórico<textarea className={classeInput} required minLength={5} maxLength={1000} value={motivo} onChange={e => setMotivo(e.target.value)} /></label></section></form></PainelCadastro>;
}
