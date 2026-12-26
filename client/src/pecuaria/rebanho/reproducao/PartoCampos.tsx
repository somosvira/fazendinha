import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { CampoResponsavel, RESPONSAVEL_VAZIO, comoResponsavel, nomeResponsavel, responsavelIncompleto, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import type { ConfirmacaoImpacto } from "../sanidade/impactos-api";
import { AjudaDestinoBezerreiro, useSugestaoBezerreiro } from "../bezerreiro/useSugestaoBezerreiro";
import { Button } from "../../../components/ui/button";
import { DatePicker } from "../../../components/DatePicker";
import { Input } from "../../../components/ui/input";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { dataHoraISO } from "./CampoDataIatf";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Plus, Stethoscope, X } from "lucide-react";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { reqV4, type CriaInput, type PartoInput } from "./api";
import type { HistoricoPesagem, Lote } from "../types";
import { BezerroIcon } from "@/components/icons/BezerroIcon";
import { formatBRDateISO } from "../../../lib/hoje";
import "./modais-parto.css";

export type DadosParto = {
  desfecho: "NASCIMENTO" | "ABORTO";
  desfechoEscolhido?: boolean;
  hora: string; horarioEstimado: boolean;
  induzido: string; dificuldade: string; assistenciaDescricao: string;
  responsavel: Responsavel; observacao: string; retencaoPlacenta: string; grauRetencaoPlacenta: string;
  escoreAtivo: boolean; escoreData: string; escoreValor: string; escalaMin: string; escalaMax: string; escalaDescricao: string;
  retencaoAcao: string; doencaId: string; ocorrenciaId: string; retencaoData: string;
  pesagemRotulo?: string; ocorrenciaRotulo?: string; doencaRotulo?: string;
  pesoAcao: string; pesagemId: string; pesoKg: string; pesoData: string;
};
export const dadosPartoVazios = (exigirDesfecho = false): DadosParto => ({ desfecho: "NASCIMENTO", ...(exigirDesfecho ? { desfechoEscolhido: false } : {}), hora: "", horarioEstimado: false, induzido: "", dificuldade: "", assistenciaDescricao: "", responsavel: RESPONSAVEL_VAZIO, observacao: "", retencaoPlacenta: "", grauRetencaoPlacenta: "", escoreAtivo: false, escoreData: "", escoreValor: "", escalaMin: "", escalaMax: "", escalaDescricao: "", retencaoAcao: "", doencaId: "", ocorrenciaId: "", retencaoData: "", pesoAcao: "", pesagemId: "", pesoKg: "", pesoData: "" });
export const triEstado = (valor: string) => valor === "" ? null : valor === "SIM";
export function camposPartoPayload(v: DadosParto, data: string, impacto?: ConfirmacaoImpacto) {
  return {
    desfecho: v.desfecho, induzido: triEstado(v.induzido), dificuldade: triEstado(v.dificuldade),
    assistenciaDescricao: v.assistenciaDescricao || null,
    // Sem responsável, a correção limpa o campo; com pessoa da fazenda vai o vínculo (#404).
    ...(comoResponsavel(v.responsavel).tipo === "nenhum" ? { responsavel: null } : responsavelParaPayload(comoResponsavel(v.responsavel))),
    observacao: v.observacao || null, retencaoPlacenta: triEstado(v.retencaoPlacenta), grauRetencaoPlacenta: v.retencaoPlacenta === "SIM" && v.grauRetencaoPlacenta ? Number(v.grauRetencaoPlacenta) : null,
    ocorridoEm: v.hora ? dataHoraISO(`${data}T${v.hora}`) : null,
    horarioEstimado: !!v.hora && v.horarioEstimado,
    ...(v.escoreAtivo ? { escoreMatriz: { acao: "REGISTRAR" as const, valor: Number(v.escoreValor.replace(",", ".")) } } : {}),
    ...(v.retencaoPlacenta === "SIM" && v.retencaoAcao === "CRIAR" ? { ocorrenciaRetencao: { acao: "CRIAR" as const, doencaId: v.doencaId, inicio: v.retencaoData, ...(impacto ? { impacto } : {}) } } : v.retencaoPlacenta === "SIM" && v.retencaoAcao === "VINCULAR" ? { ocorrenciaRetencao: { acao: "VINCULAR" as const, ocorrenciaId: v.ocorrenciaId } } : {}),
    ...(v.pesoAcao === "REGISTRAR" ? { pesoMatriz: { acao: "REGISTRAR" as const, data: v.pesoData, pesoKg: Number(v.pesoKg) } } : v.pesoAcao === "VINCULAR" ? { pesoMatriz: { acao: "VINCULAR" as const, pesagemId: v.pesagemId } } : {}),
  };
}
function Segmentado({ rotulo, valor, opcoes, onChange, obrigatorio = false, destacarRotulo = false, somenteLeitura = false }: {
  rotulo: string;
  valor: string;
  opcoes: Array<[string, string]>;
  onChange: (v: string) => void;
  obrigatorio?: boolean;
  destacarRotulo?: boolean;
  somenteLeitura?: boolean;
}) {
  const nome = useId();
  return (
    <fieldset disabled={somenteLeitura} className="grid min-w-0 text-sm">
      <legend className={destacarRotulo ? "font-semibold" : "font-medium"}>{rotulo}{obrigatorio && <span aria-hidden="true"> *</span>}</legend>
      <div className="flex min-h-[var(--campo-altura)] w-full overflow-hidden rounded-[var(--radius-btn)] border border-border">
        {opcoes.map(([v, texto]) => (
          <label key={v} className="relative flex min-w-0 flex-auto cursor-pointer items-center justify-center border-r border-border px-2 py-1.5 text-center last:border-r-0 has-[:checked]:bg-[var(--primary)] has-[:checked]:text-[var(--primary-foreground)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-2px] has-[:focus-visible]:outline-ink">
            <input className="sr-only" type="radio" name={nome} value={v} required={obrigatorio} checked={valor === v} onChange={() => onChange(v)} />
            {texto}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function CamposTriEstado({ rotulo, valor, onChange, segmentado = false, destacarRotulo = false }: { rotulo: string; valor: string; onChange: (v: string) => void; segmentado?: boolean; destacarRotulo?: boolean }) {
  if (segmentado) return <Segmentado rotulo={rotulo} valor={valor} onChange={onChange} destacarRotulo={destacarRotulo} opcoes={[["", "Não informado"], ["NAO", "Não"], ["SIM", "Sim"]]} />;
  return <label className="grid gap-1 text-sm">{rotulo}<SelectCampo className={classeInput} value={valor} onValueChange={novoValor => onChange(novoValor)}><option value="">Não informado</option><option value="SIM">Sim</option><option value="NAO">Não</option></SelectCampo></label>;
}
export function useConsultasPosParto(valor: DadosParto, animalId?: string, propriedadeId?: number) {
  const [doencas, setDoencas] = useState<Array<{ id: string; nome: string }>>([]);
  const [ocorrencias, setOcorrencias] = useState<Array<{ id: string; inicio: string; doenca: { nome: string } }>>([]);
  const [erroRp, setErroRp] = useState<string | null>(null);
  const [lendoRp, setLendoRp] = useState(false);
  const [revisaoRp, setRevisaoRp] = useState(0);
  const [revisaoPeso, setRevisaoPeso] = useState(0);
  useEffect(() => {
    setDoencas([]); setOcorrencias([]); setErroRp(null);
    if (valor.retencaoPlacenta !== "SIM" || !valor.retencaoAcao || !animalId) {
      setLendoRp(false);
      return;
    }
    let ativo = true;
    setLendoRp(true);
    const consulta = valor.retencaoAcao === "CRIAR" ? reqV4<Array<{ id: string; nome: string }>>("/sanidade/doencas", undefined, "GET", propriedadeId).then(v => { if (ativo) setDoencas(v); }) : reqV4<Array<{ id: string; inicio: string; doenca: { nome: string } }>>(`/sanidade/ocorrencias?animalId=${encodeURIComponent(animalId)}`, undefined, "GET", propriedadeId).then(v => { if (ativo) setOcorrencias(v); });
    void consulta.catch(e => { if (ativo) setErroRp(e.message); }).finally(() => { if (ativo) setLendoRp(false); });
    return () => { ativo = false; };
  }, [valor.retencaoPlacenta, valor.retencaoAcao, animalId, propriedadeId, revisaoRp]);
  const [pesagens, setPesagens] = useState<HistoricoPesagem[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  useEffect(() => {
    setPesagens([]); setErro(null);
    if (valor.pesoAcao !== "VINCULAR" || !animalId) { setCarregando(false); return; }
    let ativo = true; setCarregando(true);
    reqV4<{ historicoPesagens: HistoricoPesagem[] }>(`/animais/${encodeURIComponent(animalId)}`, undefined, "GET", propriedadeId).then(f => { if (ativo) setPesagens(f.historicoPesagens); }).catch(e => { if (ativo) setErro(e.message); }).finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [animalId, valor.pesoAcao, propriedadeId, revisaoPeso]);
  return {
    doencas, ocorrencias, erroRp, lendoRp, repetirRp: () => setRevisaoRp(v => v + 1),
    pesagens, erro, carregando, repetirPeso: () => setRevisaoPeso(v => v + 1),
  };
}
export function PostParto({ valor, onChange, animalId, propriedadeId, escoreRef, erroEscore = false, revisaoEscore = false, escalaLegada = false, mostrarEscore = true, modeloRegistro = false, inducao }: { inducao?: ReactNode; modeloRegistro?: boolean; mostrarEscore?: boolean; escalaLegada?: boolean; revisaoEscore?: boolean; valor: DadosParto; onChange: (v: DadosParto) => void; animalId: string; propriedadeId?: number; escoreRef?: React.Ref<HTMLInputElement>; erroEscore?: boolean }) {
  const { doencas, ocorrencias, erroRp, lendoRp, repetirRp, pesagens, erro, carregando, repetirPeso } = useConsultasPosParto(valor, animalId, propriedadeId);
  function mudar<K extends keyof DadosParto>(campo: K, v: DadosParto[K]) { onChange({ ...valor, [campo]: v }); }
  function mudarPeso(pesoAcao: string) {
    onChange({ ...valor, pesoAcao, pesagemId: "" });
  }

  const retencao = <CamposTriEstado
    segmentado={modeloRegistro && !inducao}
    destacarRotulo
    rotulo="Retenção de placenta"
    valor={valor.retencaoPlacenta}
    onChange={v => onChange({ ...valor, retencaoPlacenta: v, grauRetencaoPlacenta: v === "SIM" ? valor.grauRetencaoPlacenta : "" })}
  />;
  const camposRetencao = <div data-complemento-parto="retencao" className="parto-pos-bloco grid min-w-0 gap-4">
      {inducao ? <div className="grid gap-3 sm:grid-cols-2">{inducao}{retencao}</div> : retencao}
      {valor.retencaoPlacenta === "SIM" && <>
        <div className={modeloRegistro ? "grid items-start gap-3 sm:grid-cols-2" : "grid gap-4"}>
          {modeloRegistro ? (
            <div className="flex min-w-0 items-end gap-2 [&>fieldset]:flex-1">
              <Segmentado rotulo="Grau de retenção" valor={valor.grauRetencaoPlacenta} onChange={v => mudar("grauRetencaoPlacenta", v)} opcoes={[["1", "1"], ["2", "2"], ["3", "3"]]} />
              <Button type="button" variant="outline" size="icon" className="h-[var(--campo-altura)] w-[var(--campo-altura)] shrink-0" aria-label="Limpar grau de retenção" onClick={() => mudar("grauRetencaoPlacenta", "")}><X size={16} aria-hidden /></Button>
            </div>
          ) : (
            <label>Grau de retenção (opcional)<SelectCampo value={valor.grauRetencaoPlacenta} onValueChange={v => mudar("grauRetencaoPlacenta", v)}><option value="">Não informado</option>{[1, 2, 3].map(g => <option key={g} value={g}>{g}</option>)}</SelectCampo></label>
          )}
          <label className="grid min-w-0 content-start gap-1 text-sm font-medium">
            Ocorrência sanitária de retenção
            <SelectCampo className={classeInput} value={valor.retencaoAcao} onValueChange={novoValor => onChange({ ...valor, retencaoAcao: novoValor, doencaId: "", ocorrenciaId: "" })}>
              <option value="">Somente informar retenção</option>
              <option value="CRIAR">Criar ocorrência sanitária</option>
              <option value="VINCULAR">Vincular ocorrência existente</option>
            </SelectCampo>
          </label>
        </div>
        <ErrorBox erro={erroRp} />
        {erroRp && <Button type="button" variant="outline" className="justify-self-start" onClick={repetirRp}>Repetir consulta de retenção</Button>}
        {lendoRp && <p role="status" className="text-sm">Consultando registros de retenção…</p>}
        {valor.retencaoAcao === "CRIAR" && <>
          <p className="text-sm text-ink-3">Antes de registrar, serão conferidos os impactos configurados nos protocolos da matriz. A ocorrência e os efeitos confirmam juntos.</p>
          <label className="grid gap-1 text-sm">
            <span>Doença da ocorrência <span aria-hidden="true">*</span></span>
            <SelectCampo id={"doenca-rp-parto"} disabled={lendoRp} aria-required="true" className={classeInput} value={valor.doencaId} onValueChange={doencaId => onChange({ ...valor, doencaId, doencaRotulo: doencas.find(d => d.id === doencaId)?.nome })}>
              <option value="">Selecione a doença de retenção</option>
              {doencas.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
            </SelectCampo>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Início real da ocorrência <span aria-hidden="true">*</span></span>
            <DatePicker id={"data-rp-parto"} aria-required="true" className={modeloRegistro ? undefined : classeInput} value={valor.retencaoData} onChange={v => mudar("retencaoData", v)} />
          </label>
        </>}
        {valor.retencaoAcao === "VINCULAR" && (
          <label className="grid gap-1 text-sm">
            <span>Ocorrência existente <span aria-hidden="true">*</span></span>
            <SelectCampo id={"ocorrencia-rp-parto"} disabled={lendoRp} aria-required="true" className={classeInput} value={valor.ocorrenciaId} onValueChange={ocorrenciaId => {
              const ocorrencia = ocorrencias.find(o => o.id === ocorrenciaId);
              onChange({ ...valor, ocorrenciaId, ocorrenciaRotulo: ocorrencia && `${ocorrencia.doenca.nome} · ${formatBRDateISO(ocorrencia.inicio)}` });
            }}>
              <option value="">Selecione a ocorrência de retenção</option>
              {ocorrencias.map(o => <option key={o.id} value={o.id}>{o.inicio.slice(0, 10)} · {o.doenca.nome}</option>)}
            </SelectCampo>
          </label>
        )}
      </>}
    </div>;
  const pesoEscore = <>
    <div data-complemento-parto="peso" className="parto-pos-bloco grid min-w-0 gap-4">
      {modeloRegistro && !inducao ? (
        <Segmentado
          destacarRotulo
          rotulo="Peso da matriz"
          valor={valor.pesoAcao}
          onChange={mudarPeso}
          opcoes={[["", "Não informar"], ["REGISTRAR", "Registrar pesagem"], ["VINCULAR", "Usar existente"]]}
        />
      ) : (
        <label className="grid gap-1 text-sm">
          Peso da matriz
          <SelectCampo className={classeInput} value={valor.pesoAcao} onValueChange={mudarPeso}>
            <option value="">Não informar agora</option>
            <option value="REGISTRAR">Registrar pesagem</option>
            <option value="VINCULAR">Reutilizar pesagem existente</option>
          </SelectCampo>
        </label>
      )}
      {valor.pesoAcao === "REGISTRAR" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm">
            <span>Data real da pesagem <span aria-hidden="true">*</span></span>
            <DatePicker id={"data-peso-parto"} aria-required="true" className={modeloRegistro ? undefined : classeInput} value={valor.pesoData} onChange={v => mudar("pesoData", v)} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            <span>Peso da matriz (kg) <span aria-hidden="true">*</span></span>
            <Input id={"peso-matriz-parto"} aria-required="true" className={classeInput} type="number" min="0.001" max="99999" step="any" value={valor.pesoKg} onChange={e => mudar("pesoKg", e.target.value)} />
          </label>
        </div>
      )}
      {valor.pesoAcao === "VINCULAR" && <>
        <ErrorBox erro={erro} />
        {erro && <Button type="button" variant="outline" className="justify-self-start" onClick={repetirPeso}>Repetir consulta de pesagens</Button>}
        <label className="grid gap-1 text-sm">
          <span>Pesagem existente <span aria-hidden="true">*</span></span>
          <SelectCampo id={"pesagem-parto"} aria-required="true" className={classeInput} disabled={carregando} value={valor.pesagemId} onValueChange={pesagemId => {
            const pesagem = pesagens.find(p => p.id === pesagemId);
            onChange({ ...valor, pesagemId, pesagemRotulo: pesagem && `${pesagem.pesoKg} kg · ${formatBRDateISO(pesagem.data)}` });
          }}>
            <option value="">{carregando ? "Carregando pesagens…" : "Selecione a pesagem"}</option>
            {pesagens.map(p => <option key={p.id} value={p.id}>{p.data.slice(0, 10)} · {p.pesoKg} kg</option>)}
          </SelectCampo>
        </label>
        {!carregando && !erro && !pesagens.length && <p className="text-sm">Nenhuma pesagem disponível para esta matriz.</p>}
      </>}
    </div>
    {mostrarEscore && (
      <div className={modeloRegistro ? "parto-pos-bloco grid gap-3 sm:grid-cols-2" : "grid grid-cols-2 items-center gap-3"}>
        <ConfirmacaoCiencia
          className={modeloRegistro ? "self-center font-semibold [&>label]:items-center" : "self-center [&>label]:items-center"}
          id={"registrar-ecc-matriz"}
          checked={valor.escoreAtivo}
          onChange={ativo => onChange({ ...valor, escoreAtivo: ativo })}
        >
          Registrar ECC da matriz
        </ConfirmacaoCiencia>
        {valor.escoreAtivo && (
          <div className="grid min-w-0 gap-1">
            <label className="grid gap-1 text-sm" htmlFor={"valor-ecc-parto"}>
              <span>Valor do escore <span aria-hidden="true">*</span></span>
              <Input id={"valor-ecc-parto"} ref={escoreRef} aria-required="true" aria-invalid={erroEscore || undefined} aria-describedby={erroEscore ? "erro-ecc-parto" : undefined} inputMode="decimal" className={classeInput} value={valor.escoreValor} onChange={e => mudar("escoreValor", e.target.value)} />
            </label>
            {erroEscore && <span id={"erro-ecc-parto"} className="text-sm text-destructive">Informe um valor numérico.</span>}
          </div>
        )}
      </div>
    )}
    {revisaoEscore && valor.escoreAtivo && <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Data real da avaliação *<DatePicker required value={valor.escoreData} onChange={v => mudar("escoreData", v)} /></label>{escalaLegada && <>{([ ["escalaMin", "Mínimo da escala"], ["escalaMax", "Máximo da escala"], ["escalaDescricao", "Descrição da escala"] ] as const).map(([campo, rotulo]) => <label key={campo} className="grid gap-1 text-sm">{rotulo}{campo !== "escalaDescricao" && " *"}<Input aria-required={campo !== "escalaDescricao"} className={classeInput} value={valor[campo]} onChange={e => mudar(campo, e.target.value)} /></label>)}</>}</div>}
  </>;
  const resumo = [valor.pesoAcao === "REGISTRAR" ? "Nova pesagem" : valor.pesoAcao === "VINCULAR" ? "Pesagem vinculada" : null,
    valor.escoreAtivo && valor.escoreValor ? `ECC ${valor.escoreValor}` : null].filter(Boolean).join(" · ");
  return <section className="grid gap-4" aria-label="Complementos pós-parto">
    {!modeloRegistro && <h3 className="text-sm font-semibold">Complementos pós-parto</h3>}
    {camposRetencao}
    {inducao ? <details className="parto-cuidado">
      <summary><Stethoscope aria-hidden="true" /><strong>Peso e escore da matriz</strong><span>{resumo || "Opcional"}</span><ChevronDown aria-hidden="true" /></summary>
      <div>{pesoEscore}</div>
    </details> : pesoEscore}
  </section>;
}
export function PartoCampos({ valor, onChange, crias, setCrias, onEditarCrias, lotes, lactacao, setLactacao, animalId, propriedadeId, lotesCarregando = false, onDestinoPendente, revelarExplicacao = 0, revelarEscore = 0, revelarPos = 0, revelarDestino = 0, etapa, onEtapa, data }: { etapa?: "parto" | "pos"; onEtapa?: (etapa: "parto" | "pos") => void; data?: string; revelarPos?: number; revelarDestino?: number; revelarEscore?: number; revelarExplicacao?: number; lotesCarregando?: boolean; onDestinoPendente?: (pendente: boolean) => void; valor: DadosParto; onChange: (v: DadosParto) => void; crias: CriaInput[]; setCrias: (v: CriaInput[]) => void; onEditarCrias?: () => void; lotes: Lote[]; lactacao: boolean; setLactacao: (v: boolean) => void; animalId: string; propriedadeId?: number }) {
  const prefixo = useId();
  const [abaLivre, setAba] = useState("parto");
  const [criaAtiva, setCriaAtiva] = useState(0);
  const aba = etapa ?? abaLivre;
  const emEtapas = etapa !== undefined;
  const selecionada = Math.min(criaAtiva, crias.length - 1);
  const nascimento = valor.desfecho === "NASCIMENTO" && valor.desfechoEscolhido !== false;
  useEffect(() => {
    if (valor.desfechoEscolhido === false) setAba("parto");
  }, [valor.desfechoEscolhido]);
  const explicacaoRef = useRef<HTMLTextAreaElement>(null);
  const escoreRef = useRef<HTMLInputElement>(null);
  const partoRef = useRef<HTMLElement>(null);
  const focoInvalido = useRef(false);
  const focoPendente = useRef<{ campo: HTMLElement; validar?: boolean } | null>(null);
  useLayoutEffect(() => {
    const pendente = focoPendente.current;
    if (!pendente) return;
    focoPendente.current = null;
    focoInvalido.current = false;
    const detalhe = pendente.campo.closest("details");
    if (detalhe) detalhe.open = true;
    pendente.campo.focus();
    if (pendente.validar) (pendente.campo as HTMLInputElement).reportValidity();
  }, [aba, revelarPos, selecionada]);
  function focarSecao(secao: "parto" | "pos", campo: HTMLElement | null | undefined, validar = false) {
    if (!campo) return;
    const indice = campo.closest<HTMLElement>("[data-cria]")?.dataset.cria;
    const abrirCria = emEtapas && indice != null && Number(indice) !== selecionada;
    if (aba === secao && !abrirCria) {
      const detalhe = campo.closest("details");
      if (detalhe) detalhe.open = true;
      campo.focus();
      if (validar) (campo as HTMLInputElement).reportValidity();
      return;
    }
    focoPendente.current = { campo, validar };
    if (abrirCria) setCriaAtiva(Number(indice));
    if (aba !== secao) {
      if (onEtapa) onEtapa(secao);
      else setAba(secao);
    }
  }
  function revelarInvalido(secao: "parto" | "pos", evento: React.FormEvent<HTMLElement>) {
    const campo = evento.target as HTMLElement;
    const oculto = campo.closest("[hidden], details:not([open])");
    if (focoInvalido.current) { if (oculto) evento.preventDefault(); return; }
    focoInvalido.current = true;
    requestAnimationFrame(() => { focoInvalido.current = false; });
    if (oculto) {
      evento.preventDefault();
      focarSecao(secao, campo, true);
    }
  }
  useEffect(() => {
    if (!revelarPos) return;
    const alvo = valor.retencaoPlacenta === "SIM" && valor.retencaoAcao === "CRIAR" && (!valor.doencaId || !valor.retencaoData)
      ? (!valor.doencaId ? "doenca-rp-parto" : "data-rp-parto")
      : valor.retencaoPlacenta === "SIM" && valor.retencaoAcao === "VINCULAR" && !valor.ocorrenciaId ? "ocorrencia-rp-parto"
      : valor.pesoAcao === "REGISTRAR" && (!valor.pesoData || !(Number(valor.pesoKg) > 0)) ? (!valor.pesoData ? "data-peso-parto" : "peso-matriz-parto")
      : "pesagem-parto";
    const campo = document.getElementById(alvo);
    focarSecao("pos", campo);
  }, [revelarPos]);
  useEffect(() => { if (revelarDestino) focarSecao("parto", partoRef.current?.querySelector<HTMLElement>('[data-destino-pendente="true"]')); }, [revelarDestino]);
  useEffect(() => { if (revelarEscore) focarSecao("pos", escoreRef.current); }, [revelarEscore]);
  useEffect(() => { if (revelarExplicacao) focarSecao("parto", explicacaoRef.current); }, [revelarExplicacao]);
  const escolhasManuais = useRef(new Set<number>());
  const automaticos = useRef(new Map<number, string>());
  const sitioAnterior = useRef(propriedadeId);
  const sugestaoBezerreiro = useSugestaoBezerreiro(propriedadeId, nascimento, lotes.filter(l => l.ativo && l.propriedadeId === propriedadeId));
  const destino = sugestaoBezerreiro.perfis.length === 1 ? sugestaoBezerreiro.perfis[0].loteId : undefined;
  useEffect(() => {
    if (sitioAnterior.current !== propriedadeId) {
      sitioAnterior.current = propriedadeId;
      const novas = crias.map((c, i) => automaticos.current.get(i) === c.loteId ? {...c, loteId: undefined} : c);
      automaticos.current.clear(); escolhasManuais.current.clear();
      if (novas.some((c, i) => c !== crias[i])) {setCrias(novas); return;}
    }
    if (lotesCarregando || !destino || !lotes.some(l => l.id === destino)) return;
    const novas = crias.map((c, i) => {
      if (c.animalExistenteId || !c.viva || c.loteId || escolhasManuais.current.has(i)) return c;
      automaticos.current.set(i, destino); return {...c, loteId: destino};
    });
    if (novas.some((c, i) => c !== crias[i])) setCrias(novas);
  }, [destino, lotes, crias, setCrias, propriedadeId, lotesCarregando]);
  const destinoPendente = nascimento && crias.some((c, i) => !c.animalExistenteId && c.viva && !c.loteId && !escolhasManuais.current.has(i) && (lotesCarregando || sugestaoBezerreiro.carregando || sugestaoBezerreiro.perfis.length > 1));
  useEffect(() => {onDestinoPendente?.(destinoPendente);}, [destinoPendente, onDestinoPendente]);
  function mudar<K extends keyof DadosParto>(campo: K, v: DadosParto[K]) { onChange({ ...valor, [campo]: v }); }
  function cria(i: number, v: Partial<CriaInput>) { onEditarCrias?.(); setCrias(crias.map((c, j) => j === i ? { ...c, ...v } : c)); }
  function removerCria(i: number) {
    onEditarCrias?.();
    const anteriores = [...escolhasManuais.current];
    escolhasManuais.current.clear();
    anteriores.filter(j => j !== i).forEach(j => escolhasManuais.current.add(j > i ? j - 1 : j));
    automaticos.current = new Map([...automaticos.current].filter(([j]) => j !== i).map(([j, id]) => [j > i ? j - 1 : j, id]));
    setCrias(crias.filter((_, j) => j !== i));
    if (emEtapas) setCriaAtiva(Math.max(0, i - 1));
    requestAnimationFrame(() => {
      const grupo = partoRef.current?.querySelector<HTMLElement>("[data-cria]:not([hidden])");
      (grupo?.querySelector<HTMLElement>("input,button") ?? partoRef.current?.querySelector<HTMLElement>("[data-adicionar-cria]"))?.focus();
    });
  }
  function adicionarCria() {
    onEditarCrias?.();
    setCrias([...crias, { viva: true, sexo: "F", aptidao: "LEITE" }]);
    setCriaAtiva(crias.length);
  }
  const adicionar = <Button data-adicionar-cria variant="outline" type="button" disabled={crias.length >= 10} onClick={adicionarCria}><Plus aria-hidden />Adicionar cria</Button>;
  const induzido = <CamposTriEstado segmentado={!emEtapas} rotulo="Parto induzido" valor={valor.induzido} onChange={v => mudar("induzido", v)} />;
  const lactacaoCampo = valor.desfecho === "ABORTO" ? <ConfirmacaoCiencia id="registrar-lactacao-parto" checked={lactacao} onChange={setLactacao}>Registrar início de lactação</ConfirmacaoCiencia> : nascimento ? <p className="text-sm">Para a matriz de Leite, este parto abre a lactação automaticamente, inclusive em caso de natimorto. Se a anterior estiver aberta, o encerramento ficará para conferência.</p> : null;
  const observacoes = <label className="grid gap-1 text-sm">Observações do parto<textarea className={classeInput} maxLength={1000} value={valor.observacao} onChange={e => mudar("observacao", e.target.value)} /></label>;
  return <div className={emEtapas ? "parto-em-etapas" : "grid gap-4"}>
    <div hidden={emEtapas && aba !== "parto"} className={emEtapas ? undefined : "overflow-hidden rounded-lg border border-border"}>
      {!emEtapas && <CabecalhoParto rotulo="Parto e crias" id={`${prefixo}-painel-parto`} aberto={aba === "parto"} onClick={() => setAba(aba === "parto" ? "" : "parto")}
        resumo={valor.desfecho === "ABORTO" ? "Aborto" : `Nascimento · ${crias.length} ${crias.length === 1 ? "cria" : "crias"}`} />}
      <section id={`${prefixo}-painel-parto`} ref={partoRef} hidden={aba !== "parto"} onInvalidCapture={e => revelarInvalido("parto", e)} className={emEtapas ? "grid gap-4" : "grid gap-4 p-4"}>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-0 flex-1 gap-1 text-sm">Hora<Input className={classeInput} type="time" value={valor.hora} onChange={e => onChange({ ...valor, hora: e.target.value, horarioEstimado: e.target.value ? valor.horarioEstimado : false })} /></label>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" disabled={!valor.hora} checked={valor.horarioEstimado} onChange={e => mudar("horarioEstimado", e.target.checked)} /> Horário estimado</label>
          </div>
          <CampoResponsavel id={`${prefixo}-parto-responsavel`} rotulo="Responsável pelo parto" classeInput={classeInput} valor={comoResponsavel(valor.responsavel)} onChange={v => mudar("responsavel", v)} />
        </div>
        <div id={`${prefixo}-outros`} className="grid items-start gap-3 sm:grid-cols-2">
          <Segmentado rotulo="Desfecho" obrigatorio valor={valor.desfechoEscolhido === false ? "" : valor.desfecho}
            onChange={v => {
              const desfecho = v as DadosParto["desfecho"];
              if (desfecho !== valor.desfecho) setLactacao(false);
              onChange({ ...valor, desfecho, desfechoEscolhido: true, observacao: valor.desfecho !== desfecho && emEtapas ? "" : valor.observacao });
            }}
            opcoes={[["NASCIMENTO", "Nascimento"], ["ABORTO", "Aborto"]]} />
          <CamposTriEstado segmentado={!emEtapas} rotulo="Dificuldade no parto" valor={valor.dificuldade} onChange={v => mudar("dificuldade", v)} />
          {!emEtapas && induzido}
        </div>
        <label className="grid gap-1 text-sm">Assistência<textarea className={classeInput} maxLength={1000} value={valor.assistenciaDescricao} onChange={e => mudar("assistenciaDescricao", e.target.value)} /></label>
        {nascimento && <section className="grid gap-2" aria-labelledby={`${prefixo}-titulo-crias-parto`}>
          <div className="parto-crias-cabecalho">
            <h3 id={`${prefixo}-titulo-crias-parto`} className="font-semibold">Crias{emEtapas ? ` · ${crias.length}` : ""}</h3>
            {emEtapas && adicionar}
          </div>
          {emEtapas && crias.length > 1 && <div className="parto-crias-opcoes" role="group" aria-label="Selecionar cria">
            {crias.map((c, i) => <Button type="button" key={i} variant={selecionada === i ? "default" : "outline"} aria-pressed={selecionada === i} onClick={() => setCriaAtiva(i)}>
              Cria {i + 1} · {c.viva ? "Viva" : "Natimorta"}
            </Button>)}
          </div>}
          {crias.map((c, i) => {
            const definirLote = c.viva && !c.loteId && !escolhasManuais.current.has(i) && (lotesCarregando || sugestaoBezerreiro.carregando || sugestaoBezerreiro.perfis.length > 1);
            return <fieldset key={i} data-cria={i} hidden={emEtapas && i !== selecionada} className="grid items-start gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <legend className="sr-only">Cria {i + 1}</legend>
              <div className="flex items-center justify-between rounded-md bg-surface-2 px-3 py-1 sm:col-span-2">
                <span className="font-semibold">Cria {i + 1}{c.animalExistenteId && " · cadastro existente"}</span>
                {!c.animalExistenteId && <Button variant="ghost" size="sm" aria-label={`Remover cria ${i + 1}`} type="button" onClick={() => removerCria(i)}>Remover</Button>}
              </div>
              <Segmentado somenteLeitura={!!c.animalExistenteId} rotulo="Sexo da cria" obrigatorio valor={c.sexo} onChange={v => cria(i, { sexo: v as CriaInput["sexo"] })} opcoes={[["F", "Fêmea"], ["M", "Macho"]]} />
              <Segmentado somenteLeitura={!!c.animalExistenteId} rotulo="Condição da cria" obrigatorio valor={c.viva ? "VIVA" : "NATIMORTA"} onChange={v => cria(i, { viva: v === "VIVA" })} opcoes={[["VIVA", "Viva"], ["NATIMORTA", "Natimorta"]]} />
              <label className="grid content-start gap-1 text-sm">Brinco
                <Input readOnly={!!c.animalExistenteId} aria-label="Brinco" aria-describedby={`${prefixo}-ajuda-brinco-${i}`} className={classeInput} maxLength={39} value={c.brinco ?? ""} onChange={e => cria(i, { brinco: e.target.value || undefined })} />
                <span id={`${prefixo}-ajuda-brinco-${i}`} className="text-xs text-ink-3">{c.animalExistenteId ? "Identificação na ficha da cria." : c.viva ? "Sem brinco, a cria viva recebe identificação provisória." : "Identificação informada no registro do parto."}</span>
              </label>
              <label className="grid content-start gap-1 text-sm">Peso ao nascer (kg)<Input className={classeInput} type="number" min="0.001" max="99999" step="any" value={c.pesoKg ?? ""} onChange={e => cria(i, { pesoKg: e.target.value ? Number(e.target.value) : undefined })} /></label>
              {emEtapas && !c.animalExistenteId && <label className="grid gap-1 text-sm sm:col-span-2">Nome da cria<Input className={classeInput} maxLength={120} value={c.nome ?? ""} onChange={e => cria(i, { nome: e.target.value || undefined })} /></label>}
              {!c.animalExistenteId && (!emEtapas || c.viva) && <>
                <label className="grid gap-1 text-sm">
                  <span>Finalidade <span aria-hidden="true">*</span></span>
                  <SelectCampo aria-required="true" className={classeInput} value={c.aptidao} onValueChange={v => cria(i, { aptidao: v as CriaInput["aptidao"] })}>
                    <option value="LEITE">Leite</option><option value="CORTE">Corte</option><option value="REPRODUCAO">Reprodução</option>
                  </SelectCampo>
                </label>
                <label className="grid gap-1 text-sm">Lote da cria
                  <SelectCampo data-destino-pendente={definirLote ? "true" : undefined} className={classeInput} value={definirLote ? "__escolher__" : c.loteId ?? "__sem_lote__"}
                    onValueChange={v => { if (!v) return; escolhasManuais.current.add(i); automaticos.current.delete(i); cria(i, { loteId: v === "__sem_lote__" ? undefined : v }); }}>
                    {definirLote && <option value="__escolher__" disabled>Escolha o lote de destino</option>}
                    <option value="__sem_lote__">Sem lote informado</option>
                    {lotes.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
                  </SelectCampo>
                </label>
                {c.viva && lotesCarregando && <p role="status" className="text-sm text-ink-3 sm:col-span-2">Carregando lotes do sítio…</p>}
                {c.viva && <AjudaDestinoBezerreiro sugestao={sugestaoBezerreiro} loteId={c.loteId} elegivel />}
              </>}
            </fieldset>;
          })}
          {!emEtapas && adicionar}
        </section>}
        {valor.desfecho === "ABORTO" && <label className="grid gap-1 text-sm">
          <span>Explicação do aborto <span aria-hidden="true">*</span></span>
          <textarea ref={explicacaoRef} className={classeInput} required minLength={5} maxLength={1000} value={valor.observacao} onChange={e => mudar("observacao", e.target.value)} />
          
        </label>}
        {!emEtapas && nascimento && observacoes}
        {!emEtapas && lactacaoCampo}
      </section>
    </div>
    <div hidden={emEtapas && aba !== "pos"} className={emEtapas ? undefined : "overflow-hidden rounded-lg border border-border"}>
      {!emEtapas && <CabecalhoParto rotulo="Pós-parto" id={`${prefixo}-painel-pos-parto`} aberto={aba === "pos"} onClick={() => setAba(aba === "pos" ? "" : "pos")} resumo={[
        valor.retencaoPlacenta === "SIM" ? "Retenção informada" : valor.retencaoPlacenta === "NAO" ? "Sem retenção" : null,
        valor.pesoAcao === "REGISTRAR" ? "Registrar pesagem" : valor.pesoAcao === "VINCULAR" ? "Vincular pesagem" : null,
        valor.escoreAtivo ? "Registrar ECC" : null,
      ].filter(Boolean).join(" · ") || "Sem informações"} />}
      <section id={`${prefixo}-painel-pos-parto`} hidden={aba !== "pos"} onInvalidCapture={e => revelarInvalido("pos", e)} className={emEtapas ? "grid gap-4" : "p-4"}>
        {emEtapas && <ResumoNascimento data={data} desfecho={valor.desfecho} crias={nascimento ? crias : []} />}
        <PostParto modeloRegistro inducao={emEtapas ? induzido : undefined} valor={valor} onChange={onChange} animalId={animalId} propriedadeId={propriedadeId} escoreRef={escoreRef}
          erroEscore={revelarEscore > 0 && valor.escoreAtivo && !escoreNumericoValido(valor.escoreValor)} />
        {emEtapas && <>
          {lactacaoCampo}
          {nascimento && observacoes}
        </>}
      </section>
    </div>
  </div>;
}

function CabecalhoParto({ rotulo, resumo, id, aberto, onClick }: { rotulo: string; resumo: string; id: string; aberto: boolean; onClick: () => void }) {
  return <button type="button" aria-label={rotulo} aria-describedby={aberto ? undefined : `${id}-resumo`} aria-expanded={aberto} aria-controls={id} onClick={onClick}
    className={`flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${aberto ? "bg-[color-mix(in_srgb,var(--primary)_14%,var(--card))]" : "bg-surface-2"}`}>
    <span className="font-semibold">{rotulo}</span>
    {!aberto && <span id={`${id}-resumo`} className="ml-auto text-sm">{resumo}</span>}
    <ChevronDown size={18} aria-hidden className={`${aberto ? "ml-auto rotate-180" : ""} shrink-0`} />
  </button>;
}

export function EtapasParto({ etapa }: { etapa: "parto" | "pos" | "revisao" }) {
  return <ol className="parto-etapas" aria-label="Etapas do registro de parto">
    {([["parto", "Parto"], ["pos", "Cuidados"], ["revisao", "Revisão"]] as const).map(([id, nome], i) =>
      <li key={id} aria-current={etapa === id ? "step" : undefined}><span aria-hidden="true">{i + 1}</span>{nome}</li>)}
  </ol>;
}

function rotuloCria(c: CriaInput) {
  const sexo = c.sexo === "F" ? "Fêmea" : "Macho";
  const nome = [c.brinco?.trim(), c.nome?.trim()].filter(Boolean).join(" · ");
  return [c.viva ? "Viva" : "Natimorta", sexo, c.pesoKg == null ? null : `${c.pesoKg.toLocaleString("pt-BR")} kg`,
    nome || (c.viva ? "Identificação provisória" : null)].filter(Boolean).join(" · ");
}

function ResumoNascimento({ data, desfecho, crias }: { data?: string; desfecho: DadosParto["desfecho"]; crias: CriaInput[] }) {
  return <div className="parto-faixa-crias">
    <div><BezerroIcon aria-hidden="true" /><strong>{desfecho === "ABORTO" ? "Aborto" : "Nascimento"}</strong>{data && <time dateTime={data}>{formatBRDateISO(data)}</time>}</div>
    {crias.length > 0 && <ul>{crias.map((c, i) => <li key={i}><strong>{crias.length === 1 ? "1 cria" : `Cria ${i + 1}`}</strong> · {rotuloCria(c)}</li>)}</ul>}
  </div>;
}

export function ConferenciaRegistroParto({ parto, valor, lotes }: { parto: PartoInput; valor: DadosParto; lotes: Lote[] }) {
  const tri = (v: boolean | null | undefined) => v == null ? "Não informado" : v ? "Sim" : "Não";
  const peso = parto.pesoMatriz;
  const ocorrencia = parto.ocorrenciaRetencao;
  const itens = [
    ["Tipo de parto", parto.desfecho === "ABORTO" ? "Aborto" : parto.dificuldade == null ? "Não informado" : parto.dificuldade ? "Distócico" : "Normal"],
    ["Horário", valor.hora ? `${valor.hora} · ${parto.horarioEstimado ? "Estimado" : "Exato"}` : "Não informado"],
    ["Responsável", nomeResponsavel(valor.responsavel) || "Não informado"],
    ["Assistência", parto.assistenciaDescricao || "Não informada"],
    ["Parto induzido", tri(parto.induzido)],
    ["Retenção de placenta", tri(parto.retencaoPlacenta)],
    ...(parto.retencaoPlacenta === true ? [["Grau de retenção", parto.grauRetencaoPlacenta ?? "Não informado"]] : []),
    ...(ocorrencia?.acao === "CRIAR" ? [["Nova ocorrência sanitária", [valor.doencaRotulo, formatBRDateISO(ocorrencia.inicio)].filter(Boolean).join(" · ")]] : []),
    ...(ocorrencia?.acao === "VINCULAR" ? [["Ocorrência sanitária vinculada", valor.ocorrenciaRotulo || "Ocorrência selecionada"]] : []),
    ...(peso?.acao === "REGISTRAR" ? [["Nova pesagem da matriz", `${peso.pesoKg.toLocaleString("pt-BR")} kg · ${formatBRDateISO(peso.data)}`]] : []),
    ...(peso?.acao === "VINCULAR" ? [["Pesagem vinculada", valor.pesagemRotulo || "Pesagem selecionada"]] : []),
    ...(parto.escoreMatriz?.acao === "REGISTRAR" ? [["Escore de condição corporal (ECC)", parto.escoreMatriz.valor.toLocaleString("pt-BR")]] : []),
    ["Registrar início de lactação", parto.partosConferidosNaData?.some(p => p.comLactacao) ? "Manter a lactação iniciada nesta data"
      : parto.desfecho === "ABORTO" ? tri(parto.iniciarLactacao ?? false) : "Automático para a matriz leiteira"],
    ...(parto.observacao ? [[parto.desfecho === "ABORTO" ? "Explicação do aborto" : "Observações", parto.observacao]] : []),
  ];
  return <section className="grid gap-4" aria-label="Conferência de parto">
    <ResumoNascimento data={parto.data} desfecho={valor.desfecho} crias={parto.crias} />
    <dl className="repro-dados-grade">{itens.map(([rotulo, v]) => <div key={rotulo}><dt>{rotulo}</dt><dd className="whitespace-pre-wrap">{v}</dd></div>)}</dl>
    {parto.crias.some(c => c.viva) && <dl className="repro-dados-grade">
      {parto.crias.map((c, i) => c.viva && <div key={i}>
        <dt>Destino da cria {i + 1}</dt>
        <dd>{c.animalExistenteId ? "Conciliar com cadastro existente" : [lotes.find(l => l.id === c.loteId)?.nome ?? "Sem lote informado", { LEITE: "Leite", CORTE: "Corte", REPRODUCAO: "Reprodução" }[c.aptidao]].join(" · ")}</dd>
      </div>)}
    </dl>}
  </section>;
}

export function validarInicioParto(v: DadosParto, crias: CriaInput[], destinoPendente: boolean) {
  if (v.desfechoEscolhido === false) return "Escolha o desfecho do parto.";
  if (v.desfecho === "ABORTO" && v.observacao.trim().length < 5) return "Informe a explicação do aborto com pelo menos 5 caracteres.";
  if (responsavelIncompleto(comoResponsavel(v.responsavel))) return "Informe o nome de quem fez o parto ou escolha uma pessoa da fazenda.";
  if (v.desfecho !== "NASCIMENTO") return null;
  if (!crias.length) return "Informe pelo menos uma cria para o nascimento.";
  if (destinoPendente) return "Confira a sugestão de Bezerreiro e escolha o lote de cada cria ou Sem lote.";
  const brincos = crias.flatMap(c => c.brinco?.trim() ? [c.brinco.trim().toLocaleLowerCase("pt-BR")] : []);
  if (brincos.length !== new Set(brincos).size) return "As crias precisam de identificações diferentes.";
  return null;
}

export const escoreNumericoValido = (valor: string) => !!valor.trim() && /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(valor.trim()) && Number.isFinite(Number(valor.replace(",", ".")));
export function validarDadosParto(v: DadosParto, anterior?: Pick<DadosParto, "desfecho" | "observacao">): string | null {
  const exigeExplicacao = !anterior || anterior.desfecho !== "ABORTO" || v.observacao !== anterior.observacao;
  if (v.desfecho === "ABORTO" && exigeExplicacao && v.observacao.trim().length < 5) return "Informe a explicação do aborto com pelo menos 5 caracteres.";
  if (responsavelIncompleto(comoResponsavel(v.responsavel))) return "Informe o nome de quem fez o parto ou escolha uma pessoa da fazenda.";
  if (v.escoreAtivo && !escoreNumericoValido(v.escoreValor)) return "Informe um valor numérico para o escore na aba Pós-parto.";
  if (v.retencaoPlacenta === "SIM" && v.retencaoAcao === "CRIAR" && (!v.doencaId || !v.retencaoData)) return "Informe a doença e a data real da ocorrência na aba Pós-parto.";
  if (v.retencaoPlacenta === "SIM" && v.retencaoAcao === "VINCULAR" && !v.ocorrenciaId) return "Selecione a ocorrência de retenção na aba Pós-parto.";
  if (v.pesoAcao === "REGISTRAR" && (!v.pesoData || !(Number(v.pesoKg) > 0))) return "Informe a data real e o peso da matriz na aba Pós-parto.";
  if (v.pesoAcao === "VINCULAR" && !v.pesagemId) return "Selecione uma pesagem existente na aba Pós-parto.";
  return null;
}
