import { SelectBuscavel } from "../components/SelectBuscavel";
import { buscarInstituicoes, InstituicaoFinanceira, OUTRA_INSTITUICAO } from "./InstituicaoFinanceira";
import "./FormConta.css";
import { DatePicker } from "../components/DatePicker";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { FormEvent, useCallback, useRef, useState } from "react";
import { ApiError, atualizarConta, criarConta, type Conta, type ContaPatch, type TipoConta, type TipoBancario } from "./novo-api";
import { CamposCadastro } from "./CamposCadastro";
import { Button, ErrorBox, hoje } from "./financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro, useErrosCadastro } from "./PainelCadastro";
import { formatarValorMonetario, validarConta, valorMonetario, type ErrosCampo } from "./lib/validacao";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2 } from "lucide-react";

export const TIPO_CONTA: Record<TipoConta, string> = { BANCO: "Conta bancária", CAIXA: "Caixa físico", APLICACAO: "Aplicação financeira" };
const CAMPOS_CAIXA = [["local", "Local", 120, "Ex.: Cofre do escritório"], ["responsavel", "Responsável", 120, "Ex.: Maria Oliveira"]] as const;

/* `conta === null` é criação. No PATCH só vão os campos que mudaram; saldo e
 * data de abertura nunca vão quando a conta já tem movimentos (o servidor
 * também recusa — aqui é só para a UI não oferecer o que não pode). */
export function FormConta({ conta, aberto, ordemInicial = 0, onSalvo, onFechar }: { conta: Conta | null; aberto: boolean; ordemInicial?: number; onSalvo: () => Promise<void> | void; onFechar: () => void }) {
  const aberturaEditavel = !conta?.temMovimentos;
  const [nome, setNome] = useState(conta?.nome ?? "");
  const [tipo, setTipo] = useState<TipoConta>(conta?.tipo ?? "BANCO");
  const [instituicao, setInstituicao] = useState(conta?.instituicao ?? "");
  const [instituicaoIspb, setInstituicaoIspb] = useState(conta?.instituicaoIspb ?? "");
  const [containerPopover, setContainerPopover] = useState<HTMLElement | null>(null);
  const definirContainer = useCallback((elemento: HTMLDivElement | null) => {
    setContainerPopover(elemento?.closest<HTMLElement>("[role=dialog]") ?? null);
  }, []);
  const [manual, setManual] = useState(!!conta?.instituicao && !conta?.instituicaoIspb);
  const [identificacao, setIdentificacao] = useState(conta?.identificacao ?? "");
  const [saldoAbertura, setSaldoAbertura] = useState(conta?.saldoAbertura != null ? formatarValorMonetario(conta.saldoAbertura) : "");
  const [dataSaldoAbertura, setDataSaldoAbertura] = useState(conta?.dataSaldoAbertura.slice(0, 10) ?? hoje());
  const [incluirNoSaldoGeral, setIncluirNoSaldoGeral] = useState(conta?.incluirNoSaldoGeral ?? true);
  const [erros, setErros] = useState<ErrosCampo>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const { formulario, mensagem } = useErrosCadastro(erros, erroGeral);
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  const [tipoBancario, setTipoBancario] = useState<TipoBancario | "">(conta?.tipoBancario ?? "");
  const [extras, setExtras] = useState({ agencia: conta?.agencia ?? "", numeroConta: conta?.numeroConta ?? "", digito: conta?.digito ?? "", titular: conta?.titular ?? "", local: conta?.local ?? "", responsavel: conta?.responsavel ?? "", observacoes: conta?.observacoes ?? "" });

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (emCurso.current) return;
    // Campo vazio (só a dica "0,00" à mostra) vale saldo zero.
    const saldoInformado = saldoAbertura.trim() === "" ? "0" : saldoAbertura;
    const validacao = validarConta({ nome, saldoAbertura: saldoInformado, dataSaldoAbertura, tipo, instituicao, agencia: extras.agencia, numeroConta: extras.numeroConta, titular: extras.titular }, { aberturaEditavel });
    setErros(validacao); setErroGeral(null);
    if (Object.keys(validacao).length) return;
    const texto = (v: string) => (v.trim() === "" ? null : v.trim());
    emCurso.current = true; setSalvando(true);
    const adicionais = { ...Object.fromEntries(Object.entries(extras).map(([k, v]) => [k, texto(v)])), tipoBancario: tipoBancario || null };
    try {
      if (!conta) {
        await criarConta({ ...adicionais, nome: nome.trim(), tipo, instituicao: tipo === "CAIXA" ? null : texto(instituicao), instituicaoIspb: tipo === "CAIXA" ? null : texto(instituicaoIspb), identificacao: texto(identificacao), saldoAbertura: valorMonetario(saldoInformado), dataSaldoAbertura, incluirNoSaldoGeral, ordem: ordemInicial });
      } else {
        const patch: ContaPatch = {};
        Object.assign(patch, Object.fromEntries(Object.entries(adicionais).filter(([k, v]) => v !== (conta[k as keyof Conta] ?? null))));
        if (nome.trim() !== conta.nome) patch.nome = nome.trim();
        if (tipo !== conta.tipo) patch.tipo = tipo;
        if ((tipo === "CAIXA" ? null : texto(instituicaoIspb)) !== (conta.instituicaoIspb ?? null)) patch.instituicaoIspb = tipo === "CAIXA" ? null : texto(instituicaoIspb);
        if (tipo !== "CAIXA" && texto(instituicao) !== conta.instituicao) patch.instituicao = texto(instituicao);
        if (texto(identificacao) !== conta.identificacao) patch.identificacao = texto(identificacao);
        if (incluirNoSaldoGeral !== conta.incluirNoSaldoGeral) patch.incluirNoSaldoGeral = incluirNoSaldoGeral;
        if (aberturaEditavel) {
          if (valorMonetario(saldoInformado) !== Number(conta.saldoAbertura)) patch.saldoAbertura = valorMonetario(saldoInformado);
          if (dataSaldoAbertura !== conta.dataSaldoAbertura.slice(0, 10)) patch.dataSaldoAbertura = dataSaldoAbertura;
        }
        if (Object.keys(patch).length) await atualizarConta(conta.id, patch);
      }
      await onSalvo();
    } catch (e) {
      if (e instanceof ApiError && e.campo) setErros({ [e.campo]: e.message });
      else setErroGeral(e instanceof Error ? e.message : String(e));
    } finally { emCurso.current = false; setSalvando(false); }
  };

  const formId = "form-conta";
  return <PainelCadastro alteracoesExternas={instituicao !== (conta?.instituicao ?? "") || instituicaoIspb !== (conta?.instituicaoIspb ?? "")} erroRodape={mensagem} icon={Building2} bloqueado={salvando} aberto={aberto} titulo={conta ? `Editar ${conta.nome}` : "Nova conta"} onFechar={() => { if (!emCurso.current) onFechar(); }}
    rodape={<><Button secondary onClick={onFechar} disabled={salvando}>Cancelar</Button><Button type="submit" form={formId} disabled={salvando} carregando={salvando}>{salvando ? "Salvando…" : conta ? "Salvar conta" : "Criar conta"}</Button></>}>
    <form ref={formulario} id={formId} onInvalidCapture={(event) => { const campo = event.target; if (campo instanceof HTMLInputElement && campo.id === "conta-data") setErros({ dataSaldoAbertura: campo.validationMessage }); }} onSubmit={submeter} noValidate className="grid gap-5">
      <ErrorBox erro={erroGeral} />
      <section className="grid gap-4">
        <h3 className="text-sm font-semibold text-ink">Identificação da conta</h3>
      <CampoFormulario id="conta-nome" rotulo="Nome de exibição" obrigatorio erro={erros.nome}>{(p) => <Input {...p} required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={classeInput} />}</CampoFormulario>
      <CampoFormulario id="conta-tipo" rotulo="Tipo" obrigatorio>{(p) => <Select value={tipo} onValueChange={(v) => setTipo(v as TipoConta)}><SelectTrigger id={p.id} aria-label={p["aria-label"]} aria-invalid={p["aria-invalid"]} aria-describedby={p["aria-describedby"]} className={`${classeInput} flex`}><SelectValue /></SelectTrigger><SelectContent className="z-[1200]">{(Object.keys(TIPO_CONTA) as TipoConta[]).map((t) => <SelectItem key={t} value={t}>{TIPO_CONTA[t]}</SelectItem>)}</SelectContent></Select>}</CampoFormulario>
      {tipo !== "CAIXA" && <div ref={definirContainer} className="grid gap-2">
        {manual ? <>
          <CampoFormulario id="conta-instituicao" rotulo="Instituição" obrigatorio erro={erros.instituicao}>{(p) => <Input {...p} required maxLength={200} value={instituicao} onChange={e => setInstituicao(e.target.value)} placeholder="Digite o nome da instituição" className={classeInput} />}</CampoFormulario>
          <Button secondary type="button" className="justify-self-start" onClick={() => setManual(false)}>Buscar no catálogo</Button>
        </> : <SelectBuscavel
          rotulo="Instituição"
          valor={instituicaoIspb}
          buscar={buscarInstituicoes}
          erroCampo={erros.instituicao || erros.instituicaoIspb}
          placeholder="Buscar por nome ou código"
          contentClassName="z-[1200]"
          containerPopover={containerPopover}
          opcaoExterna={instituicaoIspb && instituicao ? { nome: instituicao } : undefined}
          renderizarOpcao={opcao => opcao.id === OUTRA_INSTITUICAO ? opcao.nome : <span className="grid gap-1">
            <InstituicaoFinanceira nome={opcao.nome} />
            <span className="pl-10 text-xs text-ink-3">{opcao.codigo ? `Código ${opcao.codigo} · ` : ""}ISPB {opcao.id}</span>
          </span>}
          onChange={(id, opcao) => {
            const outra = id === OUTRA_INSTITUICAO;
            setInstituicaoIspb(outra ? "" : id);
            setInstituicao(outra ? "" : opcao?.nome ?? "");
            if (outra) setManual(true);
          }}
        />}
        {!manual && !instituicaoIspb && instituicao && <>
          <p className="text-xs text-ink-3">Nome atual: {instituicao}.</p>
          <Button secondary type="button" className="justify-self-start" onClick={() => setManual(true)}>Usar nome atual</Button>
        </>}
      </div>}
      {tipo === "BANCO" && <>
        <CampoFormulario id="conta-tipo-bancario" rotulo="Tipo bancário">{(p) => <Select value={tipoBancario || "NAO_INFORMADO"} onValueChange={(v) => setTipoBancario(v === "NAO_INFORMADO" ? "" : v as TipoBancario)}><SelectTrigger id={p.id} aria-label={p["aria-label"]} className={`${classeInput} flex`}><SelectValue /></SelectTrigger><SelectContent className="z-[1200]"><SelectItem value="NAO_INFORMADO">Não informado</SelectItem><SelectItem value="CORRENTE">Conta corrente</SelectItem><SelectItem value="POUPANCA">Poupança</SelectItem><SelectItem value="PAGAMENTO">Conta de pagamento</SelectItem></SelectContent></Select>}</CampoFormulario>
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoFormulario id="conta-agencia" rotulo="Agência" obrigatorio erro={erros.agencia}>{(p) => <Input {...p} required maxLength={20} value={extras.agencia} onChange={(e) => setExtras((s) => ({ ...s, agencia: e.target.value }))} className={classeInput} />}</CampoFormulario>
          <CampoFormulario id="conta-numeroConta" rotulo="Número da conta" obrigatorio erro={erros.numeroConta}>{(p) => <Input {...p} required maxLength={30} value={extras.numeroConta} onChange={(e) => setExtras((s) => ({ ...s, numeroConta: e.target.value }))} className={classeInput} />}</CampoFormulario>
          <CampoFormulario id="conta-digito" rotulo="Dígito" erro={erros.digito}>{(p) => <Input {...p} maxLength={5} value={extras.digito} onChange={(e) => setExtras((s) => ({ ...s, digito: e.target.value }))} className={classeInput} />}</CampoFormulario>
          <CampoFormulario id="conta-titular" rotulo="Titular" obrigatorio erro={erros.titular}>{(p) => <Input {...p} required maxLength={120} value={extras.titular} onChange={(e) => setExtras((s) => ({ ...s, titular: e.target.value.replace(/\d/g, "") }))} className={classeInput} />}</CampoFormulario>
        </div>
      </>}
      {tipo === "CAIXA" && <CamposCadastro prefixo="conta" campos={CAMPOS_CAIXA} valores={extras} onChange={(k, v) => setExtras((s) => ({ ...s, [k]: v }))} erros={erros} />}
      <CampoFormulario id="conta-identificacao" rotulo="Identificação da conta" erro={erros.identificacao}>{(p) => <Input {...p} value={identificacao} onChange={(e) => setIdentificacao(e.target.value)} placeholder="Ex.: Conta de custeio" className={classeInput} />}</CampoFormulario>
      </section>
      <section className="grid gap-4 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-ink">Saldo e disponibilidade</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoFormulario id="conta-saldo" rotulo="Saldo de abertura" obrigatorio erro={erros.saldoAbertura}>{(p) => <div className={`fin-campo-moeda mt-1.5 h-10 flex overflow-hidden rounded-lg border bg-card transition focus-within:border-[var(--ring)] focus-within:ring-2 focus-within:ring-[var(--ring)]/15 ${erros.saldoAbertura ? "border-destructive" : "border-border"} ${!aberturaEditavel ? "bg-surface-2 text-ink-3" : ""}`}><span aria-hidden="true" className="inline-flex shrink-0 items-center pl-3 text-sm font-normal text-ink-3">R$</span><Input {...p} data-slot="input" required inputMode="decimal" disabled={!aberturaEditavel} value={saldoAbertura} onChange={(e) => { const v = e.target.value; if (/^-?[\d.]*,?\d{0,2}$/.test(v)) setSaldoAbertura(v); }} placeholder="0,00" onFocus={(e) => { const campo = e.currentTarget; setSaldoAbertura((atual) => atual.replace(/\./g, "")); requestAnimationFrame(() => campo.select()); }} onBlur={() => setSaldoAbertura((atual) => (atual.trim() === "" ? "" : formatarValorMonetario(atual)))} className="min-w-0 flex-1 border-0 bg-transparent px-2 py-2.5 font-normal outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none disabled:cursor-not-allowed" /></div>}</CampoFormulario>
        <CampoFormulario id="conta-data" rotulo="Data do saldo de abertura" obrigatorio erro={erros.dataSaldoAbertura}>{(p) => <DatePicker className="mt-1.5" popoverClassName="financeiro-colorido conta-calendario rounded-xl w-[min(360px,calc(100vw-24px))]" id={p.id} aria-invalid={p["aria-invalid"]} aria-describedby={p["aria-describedby"]} aria-label="Data do saldo de abertura" required disabled={!aberturaEditavel} value={dataSaldoAbertura} onChange={setDataSaldoAbertura} />}</CampoFormulario>
      </div>
      {!aberturaEditavel && <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-ink-2">Esta conta já possui movimentos; saldo e data de abertura não podem mais ser alterados.</p>}
      <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium"><Checkbox  aria-label="Incluir no saldo geral" checked={incluirNoSaldoGeral} onCheckedChange={(checked) => setIncluirNoSaldoGeral(checked === true)} /><span>Incluir no saldo geral</span></label>
      </section>
      <section className="grid gap-4 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-ink">Observações</h3>
      <CampoFormulario id="conta-observacoes" rotulo="Observação / finalidade" erro={erros.observacoes}>{(p) => <Textarea {...p} maxLength={1000} value={extras.observacoes} onChange={(e) => setExtras((s) => ({ ...s, observacoes: e.target.value }))} className={classeInput} />}</CampoFormulario>
      </section>
    </form>
  </PainelCadastro>;
}
