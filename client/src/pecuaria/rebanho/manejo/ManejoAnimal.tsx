import { createPortal } from "react-dom";
import { formatBRDateISO } from "../../../lib/hoje";
import { ManejosProtocolosAnimal } from "../protocolos/ManejosProtocolosAnimal";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useEffect, useId, useRef, useState } from "react";
import { Scissors, Scale } from "lucide-react";
import { comPropriedade } from "../../../propriedadeScope";
import { Button, ErrorBox, hoje } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { DatePicker } from "../../../components/DatePicker";
import { CardFicha } from "../ui";
import type { AnimalResumo, HistoricoLocalizacao } from "../types";
import { EsqueletoLista } from "../../../components/Esqueleto";

export async function reqManejo<T>(path: string, body?: object): Promise<T> {
  const r = await fetch(`/api/pecuaria/rebanho/manejo${path}`, { method: body ? "POST" : "GET", headers: comPropriedade(body ? { "content-type": "application/json" } : {}), ...(body ? { body: JSON.stringify(body) } : {}) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error ?? "Não foi possível processar o manejo"); return d as T;
}
type Manejo = { id: string; propriedadeId: number | null; data: string; tipo: "DESMAMA" | "CASTRACAO"; status: "VALIDO" | "ANULADO"; pesagem: { pesoKg: string } | null };
export function ManejoAnimal({ animalId, sexo, propriedadeId, localizacoes, baixaData, podeLancar, onSalvo, identificacaoAnimal, portalAcao, emConsulta }: { emConsulta?: boolean; portalAcao?: HTMLElement | null; identificacaoAnimal?: string; animalId: string; sexo: AnimalResumo["sexo"]; propriedadeId: number | null; localizacoes?: HistoricoLocalizacao[]; baixaData?: string | null; podeLancar: boolean; onSalvo: () => void }) {
  const formulario = useId();
  const [itens, setItens] = useState<Manejo[]>([]);
  const [revisao, setRevisao] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [anulando, setAnulando] = useState<Manejo | null>(null);
  const [tipoSelecionado, setTipo] = useState<Manejo["tipo"]>("DESMAMA");
  const tipo = sexo === "M" ? tipoSelecionado : "DESMAMA";
  const [data, setData] = useState(hoje());
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [peso, setPeso] = useState("");
  const [motivo, setMotivo] = useState("");
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const trava = useRef(false);
  const localDoFato = localizacoes?.find((l) => l.propriedade && l.desde.slice(0, 10) <= data && (l.ate == null || l.ate.slice(0, 10) > data || (baixaData?.slice(0, 10) === data && l.ate.slice(0, 10) === data)));
  const sitioDoFato = localizacoes ? localDoFato?.propriedade?.id ?? null : propriedadeId;
  useEffect(() => { let vivo = true; setCarregando(true); reqManejo<Manejo[]>(`/eventos?animalId=${animalId}`).then((d) => { if (vivo) { setItens(d); setErro(null); } }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }).finally(() => { if (vivo) setCarregando(false); }); return () => { vivo = false; }; }, [animalId, revisao]);
  async function salvar() { if (trava.current) return; if (!anulando && (sitioDoFato == null || (baixaData && data > baixaData.slice(0, 10)))) { setErro("Escolha data e sítio válidos até a baixa do animal."); return; } const sitio = anulando ? anulando.propriedadeId ?? propriedadeId : sitioDoFato; if (sitio == null) { setErro("Sítio do manejo não identificado."); return; } trava.current = true; setOcupado(true); setErro(null); try { await reqManejo(anulando ? `/eventos/${anulando.id}/anulacao` : "/eventos", anulando ? { propriedadeId: sitio, motivo } : { chave, animalId, propriedadeId: sitio, tipo, data, pesoKg: peso === "" ? null : Number(peso), ...responsavelParaPayload(responsavel) }); setAberto(false); setAnulando(null); setRevisao((v) => v + 1); onSalvo(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { trava.current = false; setOcupado(false); } }
  const dataInicial = baixaData?.slice(0, 10) ?? hoje();
  const tipoManejo = (tipo: Manejo["tipo"]) => tipo === "DESMAMA" ? "Desmama" : "Castração";
  function abrirCadastro() {
    setAberto(true);
    setAnulando(null);
    setTipo("DESMAMA");
    setPeso("");
    setData(dataInicial);
    setResponsavel(RESPONSAVEL_VAZIO);
    setErro(null);
    setChave(crypto.randomUUID());
  }
  const registrar = podeLancar && propriedadeId != null && <Button type="button" secondary={!portalAcao} onClick={abrirCadastro}>Registrar manejo</Button>;
  const dados = <>
    <ManejosProtocolosAnimal animalId={animalId} propriedadeId={propriedadeId} podeLancar={podeLancar} onSalvo={onSalvo}/>
    {!aberto && !anulando && <ErrorBox erro={erro} />}
    {carregando ? <EsqueletoLista label="Carregando manejo" itens={3} /> : <>
      <p className="text-sm">Desmama · {itens.some(i => i.tipo === "DESMAMA" && i.status === "VALIDO") ? "Registrada" : "Não informada"}</p>
      {!itens.length && !erro && <p className="text-sm text-ink-3">Nenhum manejo de desmama ou castração registrado.</p>}
      {itens.map(i => <article key={i.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
        <div>
          <strong>{tipoManejo(i.tipo)}</strong>
          <p>{formatBRDateISO(i.data)} · {i.status === "VALIDO" ? "Registrado" : "Anulado"}{i.pesagem && ` · ${i.pesagem.pesoKg} kg`}</p>
        </div>
        {podeLancar && i.status === "VALIDO" && <Button secondary type="button" onClick={() => { setAnulando(i); setMotivo(""); setErro(null); }}>Anular com motivo</Button>}
      </article>)}
    </>}
    {(aberto || anulando) && <PainelCadastro icon={Scissors} aberto camada={emConsulta || portalAcao ? "sobreDetalhe" : undefined}
      subtitulo={identificacaoAnimal} titulo={anulando ? "Anular manejo" : "Registrar manejo"} bloqueado={ocupado}
      alteracoesExternas={anulando ? Boolean(motivo) : Boolean(peso || data !== dataInicial || tipo !== "DESMAMA" || responsavel !== RESPONSAVEL_VAZIO)}
      onFechar={() => { setAberto(false); setAnulando(null); setErro(null); }}
      rodape={fechar => <div className="flex flex-wrap justify-end gap-2">
        <Button secondary type="button" disabled={ocupado} onClick={fechar}>Cancelar</Button>
        <Button type="submit" form={formulario} disabled={ocupado || Boolean(anulando && motivo.trim().length < 5)} danger={Boolean(anulando)}>
          {ocupado ? "Salvando…" : anulando ? "Anular manejo" : "Registrar manejo"}
        </Button>
      </div>}>
      <form id={formulario} className="grid gap-4" onChange={() => { if (!anulando) setChave(crypto.randomUUID()); }}
        onSubmit={e => { e.preventDefault(); void salvar(); }}>
        <ErrorBox erro={erro} />
        {anulando ? <>
          <div className="rounded-lg border border-destructive/30 p-3 text-sm">
            <p className="font-semibold">{tipoManejo(anulando.tipo)} · {formatBRDateISO(anulando.data)}</p>
            <p>O manejo ficará anulado e o registro original permanecerá no histórico.</p>
          </div>
          <CampoFormulario id={formulario + "-motivo"} rotulo="Motivo" obrigatorio>{p =>
            <textarea {...p} required minLength={5} maxLength={500} value={motivo}
              onChange={e => setMotivo(e.target.value)} className={classeInput} />}
          </CampoFormulario>
        </> : <>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoFormulario id={formulario + "-tipo"} rotulo="Tipo">{p =>
              <SelectCampo {...p} value={tipo} onValueChange={v => { setTipo(v as typeof tipo); setChave(crypto.randomUUID()); }} className={classeInput}>
                <option value="DESMAMA">Desmama</option>
                {sexo === "M" && <option value="CASTRACAO">Castração</option>}
              </SelectCampo>}
            </CampoFormulario>
            <CampoFormulario id={formulario + "-data"} rotulo="Data" obrigatorio>{p =>
              <DatePicker {...p} required max={dataInicial} value={data} onChange={v => { setData(v); setChave(crypto.randomUUID()); }}/>}
            </CampoFormulario>
          </div>
          {baixaData && <p className="text-sm text-ink-3">O fato deve ser até a baixa, em {formatBRDateISO(baixaData)}. O manejo fica associado ao sítio da data informada.</p>}
          <CampoFormulario id={formulario + "-peso"} rotulo="Peso (kg, opcional)">{p =>
            <input {...p} type="number" min="0.01" step="0.01" value={peso} onChange={e => setPeso(e.target.value)} className={classeInput} />}
          </CampoFormulario>
          <CampoResponsavel id={formulario + "-responsavel"} rotulo="Responsável" classeInput={classeInput} valor={responsavel}
            onChange={v => { setResponsavel(v); setChave(crypto.randomUUID()); }} />
        </>}
      </form>
    </PainelCadastro>}
  </>;
  if (emConsulta || portalAcao) return <>{portalAcao && registrar && createPortal(registrar, portalAcao)}{dados}</>;
  return <CardFicha icon={Scissors} titulo="Manejo" acao={registrar || undefined}>{dados}</CardFicha>;
}

export function PesagemColetiva({ animais, onFechar, onSalvo }: { animais: AnimalResumo[]; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(hoje());
  const [pesos, setPesos] = useState<Record<string, string>>({});
  const [origem, setOrigem] = useState("MANUAL");
  const [tipo, setTipo] = useState("ROTINA");
  const [revisado, setRevisado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const trava = useRef(false);
  const sitios = new Set(animais.map((a) => a.propriedade?.id));
  async function salvar() {
    if (trava.current) return;
    if (sitios.size !== 1 || !animais[0]?.propriedade) { setErro("Selecione animais do mesmo sítio."); return; }
    const invalidos = animais.filter((a) => !pesos[a.id] || !(Number(pesos[a.id]) > 0) || !/^\d+(\.\d{1,2})?$/.test(pesos[a.id]));
    if (invalidos.length) { setErro(`Confira os pesos de: ${invalidos.map((a) => a.brinco).join(", ")}. Use até duas casas decimais.`); return; }
    if (!revisado) { setRevisado(true); return; }
    trava.current = true; setOcupado(true); setErro(null);
    try { await reqManejo("/pesagens-coletivas", { chave, propriedadeId: animais[0].propriedade.id, data, tipo, origem, itens: animais.map((a) => ({ animalId: a.id, pesoKg: Number(pesos[a.id]) })) }); onSalvo(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { trava.current = false; setOcupado(false); }
  }
  function mudou() { setRevisado(false); setChave(crypto.randomUUID()); }
  return <PainelCadastro icon={Scale} aberto titulo="Pesagem coletiva" onFechar={() => { if (!ocupado) onFechar(); }} rodape={<><Button disabled={ocupado} onClick={() => { void salvar(); }}>{revisado ? "Confirmar todas as pesagens" : "Conferir pesos"}</Button></>}><ErrorBox erro={erro} /><div className="grid gap-4"><CampoFormulario id="coletiva-data" rotulo="Data">{(p) => <DatePicker {...p} value={data} max={hoje()} onChange={(v) => { setData(v); mudou(); }} />}</CampoFormulario><CampoFormulario id="coletiva-tipo" rotulo="Tipo">{(p) => <SelectCampo {...p} value={tipo} onValueChange={(valorSelecionado) => { setTipo(valorSelecionado); mudou(); }} className={classeInput}>{["ROTINA", "ENTRADA", "DESMAMA", "SAIDA"].map((t) => <option key={t} value={t}>{{ ROTINA: "Rotina", ENTRADA: "Entrada", DESMAMA: "Desmama", SAIDA: "Saída" }[t]}</option>)}</SelectCampo>}</CampoFormulario><CampoFormulario id="coletiva-origem" rotulo="Origem informada">{(p) => <SelectCampo {...p} value={origem} onValueChange={(valorSelecionado) => { setOrigem(valorSelecionado); mudou(); }} className={classeInput}><option value="MANUAL">Manual</option><option value="BALANCA">Balança (sem conexão com equipamento)</option></SelectCampo>}</CampoFormulario>{animais.map((a) => <CampoFormulario key={a.id} id={`peso-${a.id}`} rotulo={`${a.brinco}${a.nome ? ` · ${a.nome}` : ""} · peso (kg)`} obrigatorio>{(p) => <input {...p} required type="number" min="0.01" max="99999.99" step="0.01" className={classeInput} value={pesos[a.id] ?? ""} onChange={(e) => { setPesos((v) => ({ ...v, [a.id]: e.target.value })); mudou(); }} />}</CampoFormulario>)}{revisado && <p className="rounded-lg bg-green-50 p-3 text-sm">{animais.length} pesos conferidos</p>}</div></PainelCadastro>;
}
