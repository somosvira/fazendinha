import { modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { CampoInstituicao } from "./CampoInstituicao";
import "./FormConta.css";
import { DatePicker } from "../components/DatePicker";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { FormEvent, useRef, useState } from "react";
import { ApiError, atualizarConta, criarConta, type Conta, type ContaPatch, type ContasSemelhantes, type TipoConta, type TipoBancario } from "./novo-api";
import { CamposCadastro } from "./CamposCadastro";
import { Button, ErrorBox, hoje } from "./financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro, useErrosCadastro } from "./PainelCadastro";
import { formatarValorMonetario, validarConta, valorMonetario, type ErrosCampo } from "./lib/validacao";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2 } from "lucide-react";
import { EscolhaSitio } from "@/components/EscolhaSitio";
import { RegistrandoEm, rotuloComSitio } from "@/components/RegistrandoEm";
import { getPropriedadeAtiva } from "@/propriedadeScope";
import { usePropriedadesConhecidas } from "@/api/propriedadesConhecidas";
import { ContaSemelhanteDialog } from "./ContaSemelhanteDialog";

export const TIPO_CONTA: Record<TipoConta, string> = { BANCO: "Conta bancária", CAIXA: "Caixa físico", APLICACAO: "Aplicação financeira" };
const CAMPOS_CAIXA = [["local", "Local", 120, "Ex.: Cofre do escritório"], ["responsavel", "Responsável", 120, "Ex.: Maria Oliveira"]] as const;

/* `conta === null` é criação. No PATCH só vão os campos que mudaram; saldo e
 * data de abertura nunca vão quando a conta já tem movimentos (o servidor
 * também recusa — aqui é só para a UI não oferecer o que não pode). */
export function FormConta({ conta: contaAtual, aberto, ordemInicial = 0, destinoNovo = null, onSalvo, onFechar }: { conta: Conta | null; aberto: boolean; ordemInicial?: number; destinoNovo?: number | null; onSalvo: () => Promise<void> | void; onFechar: () => void }) {
  const privacidade = usePrivacidadeFinanceira();
  const [contaInicial] = useState(contaAtual);
  const conta = contaAtual ?? contaInicial;
  // Em "Todos os sítios", a conta nova pergunta o sítio antes dos campos: nunca cai no
  // sítio principal sem o usuário ver.
  const sitiosConhecidos = usePropriedadesConhecidas().filter((p) => p.ativo);
  const [pedirSitio] = useState(() => !conta && getPropriedadeAtiva() == null && sitiosConhecidos.length >= 2);
  const [sitio, setSitio] = useState(() => conta?.propriedadeId ?? (pedirSitio ? null : destinoNovo));
  const precisaSitio = pedirSitio && sitio == null;
  const nomeSitio = sitiosConhecidos.find((p) => p.id === sitio)?.nome;
  const sitioVisivel = !conta && sitiosConhecidos.length >= 2 ? nomeSitio ?? null : null;
  const modo = modoFinanceiroVigente(privacidade, sitio);
  const revisao = revisaoFinanceira(privacidade, sitio);
  const [revisaoInicial, setRevisaoInicial] = useState(revisao);
  const escolherSitio = (id: number) => { setSitio(id); setRevisaoInicial(revisaoFinanceira(privacidade, id)); };
  const podeEditar = !privacidade || modo === "CONTAS";
  const aberturaEditavel = !conta?.temMovimentos;
  const [nome, setNome] = useState(conta?.nome ?? "");
  const [tipo, setTipo] = useState<TipoConta>(conta?.tipo ?? "BANCO");
  const [instituicao, setInstituicao] = useState(conta?.instituicao ?? "");
  const [instituicaoIspb, setInstituicaoIspb] = useState(conta?.instituicaoIspb ?? "");
  const [identificacao, setIdentificacao] = useState(conta?.identificacao ?? "");
  const [saldoAbertura, setSaldoAbertura] = useState(conta?.saldoAbertura != null ? formatarValorMonetario(conta.saldoAbertura) : "");
  const [dataSaldoAbertura, setDataSaldoAbertura] = useState(conta?.dataSaldoAbertura.slice(0, 10) ?? hoje());
  const [incluirNoSaldoGeral, setIncluirNoSaldoGeral] = useState(conta?.incluirNoSaldoGeral ?? true);
  const [erros, setErros] = useState<ErrosCampo>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const { formulario, mensagem } = useErrosCadastro(erros, erroGeral);
  const [salvando, setSalvando] = useState(false);
  const [confirmacao, setConfirmacao] = useState<{ conflito: ContasSemelhantes; revisao: number; gravar: (token?: string) => Promise<unknown> } | null>(null);
  const emCurso = useRef(false);
  const confirmacaoVigente = confirmacao && confirmacao.revisao === revisao ? confirmacao : null;
  const bloqueado = salvando || !!confirmacaoVigente;
  const [tipoBancario, setTipoBancario] = useState<TipoBancario | "">(conta?.tipoBancario ?? "");
  const [extras, setExtras] = useState({ agencia: conta?.agencia ?? "", numeroConta: conta?.numeroConta ?? "", digito: conta?.digito ?? "", titular: conta?.titular ?? "", local: conta?.local ?? "", responsavel: conta?.responsavel ?? "", observacoes: conta?.observacoes ?? "" });

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (!podeEditar || emCurso.current || confirmacaoVigente) return;
    // Campo vazio (só a dica "0,00" à mostra) vale saldo zero.
    const saldoInformado = saldoAbertura.trim() === "" ? "0" : saldoAbertura;
    const validacao = validarConta({ nome, saldoAbertura: saldoInformado, dataSaldoAbertura, tipo, instituicao, agencia: extras.agencia, numeroConta: extras.numeroConta, titular: extras.titular }, { aberturaEditavel });
    setErros(validacao); setErroGeral(null);
    if (Object.keys(validacao).length) return;
    const texto = (v: string) => (v.trim() === "" ? null : v.trim());
    const ispb = tipo === "CAIXA" ? null : texto(instituicaoIspb);
    const adicionais = { ...Object.fromEntries(Object.entries(extras).map(([k, v]) => [k, texto(v)])), tipoBancario: tipoBancario || null };
    if (!conta) {
      const dados = { ...adicionais, ...(pedirSitio && sitio != null ? { propriedadeId: sitio } : {}), nome: nome.trim(), tipo, instituicao: tipo === "CAIXA" ? null : texto(instituicao), instituicaoIspb: ispb, identificacao: texto(identificacao), saldoAbertura: valorMonetario(saldoInformado), dataSaldoAbertura, incluirNoSaldoGeral, ordem: ordemInicial };
      await salvar((token) => criarConta(token ? { ...dados, confirmacaoContaSemelhante: token } : dados));
      return;
    }
    const patch: ContaPatch = {};
    Object.assign(patch, Object.fromEntries(Object.entries(adicionais).filter(([k, v]) => v !== (conta[k as keyof Conta] ?? null))));
    if (nome.trim() !== conta.nome) patch.nome = nome.trim();
    if (tipo !== conta.tipo) patch.tipo = tipo;
    if (ispb !== (conta.instituicaoIspb ?? null)) patch.instituicaoIspb = ispb;
    if (tipo !== "CAIXA" && texto(instituicao) !== conta.instituicao) patch.instituicao = texto(instituicao);
    if (texto(identificacao) !== conta.identificacao) patch.identificacao = texto(identificacao);
    if (incluirNoSaldoGeral !== conta.incluirNoSaldoGeral) patch.incluirNoSaldoGeral = incluirNoSaldoGeral;
    if (aberturaEditavel) {
      if (valorMonetario(saldoInformado) !== Number(conta.saldoAbertura)) patch.saldoAbertura = valorMonetario(saldoInformado);
      if (dataSaldoAbertura !== conta.dataSaldoAbertura.slice(0, 10)) patch.dataSaldoAbertura = dataSaldoAbertura;
    }
    await salvar((token) => Object.keys(patch).length ? atualizarConta(conta.id, token ? { ...patch, confirmacaoContaSemelhante: token } : patch, conta.propriedadeId) : Promise.resolve());
  };

  const salvar = async (gravar: (token?: string) => Promise<unknown>, token?: string) => {
    if (!podeEditar || emCurso.current) return;
    emCurso.current = true;
    setSalvando(true);
    try {
      await gravar(token);
      setConfirmacao(null);
      await onSalvo();
    } catch (e) {
      if (e instanceof ApiError && e.code === "CONTA_SEMELHANTE" && e.contasSemelhantes) {
        setConfirmacao({ conflito: e.contasSemelhantes, revisao, gravar });
      } else {
        setConfirmacao(null);
        if (e instanceof ApiError && e.campo) setErros({ [e.campo]: e.message });
        else setErroGeral(e instanceof Error ? e.message : String(e));
      }
    } finally { emCurso.current = false; setSalvando(false); }
  };

  const valoresAtuais = JSON.stringify([nome, tipo, instituicao, instituicaoIspb, identificacao, saldoAbertura, dataSaldoAbertura, incluirNoSaldoGeral, tipoBancario, extras]);
  const valoresIniciais = useRef(valoresAtuais);
  const alterado = valoresIniciais.current !== valoresAtuais;
  const formId = "form-conta";
  const titulo = !podeEditar && !precisaSitio ? "Cadastro de conta" : conta ? `Editar ${conta.nome}` : "Nova conta";
  return <><PainelCadastro alteracoesExternas={alterado} erroRodape={podeEditar ? mensagem : undefined} icon={Building2} bloqueado={bloqueado} aberto={aberto} titulo={titulo} onFechar={() => { if (!emCurso.current) onFechar(); }}
    rodape={fechar => <><Button secondary onClick={podeEditar ? onFechar : fechar} disabled={bloqueado}>{podeEditar || precisaSitio ? "Cancelar" : "Fechar"}</Button>{podeEditar && <Button type="submit" form={formId} disabled={bloqueado} carregando={salvando}>{salvando ? "Salvando…" : conta ? "Salvar conta" : rotuloComSitio("Criar conta", sitioVisivel)}</Button>}</>}>
    {precisaSitio && <EscolhaSitio pergunta="Em qual sítio fica esta conta?" sitios={sitiosConhecidos} onEscolher={escolherSitio} />}
    {!precisaSitio && !podeEditar && <p role="status">{privacidade?.erro ?? (modo === "GASTOS" ? "O sítio usa o modo Gastos. Os dados preenchidos estão preservados enquanto este formulário estiver aberto." : "Consultando o modo financeiro do sítio…")}</p>}
    {!precisaSitio && podeEditar &&
    <form ref={formulario} id={formId} onInvalidCapture={(event) => { const campo = event.target; if (campo instanceof HTMLInputElement && campo.id === "conta-data") setErros({ dataSaldoAbertura: campo.validationMessage }); }} onSubmit={submeter} noValidate className="grid gap-5">
      <ErrorBox erro={erroGeral} />
      {revisao !== revisaoInicial && <p role="status">O modo financeiro mudou. Revise os dados da conta antes de salvar.</p>}
      <fieldset disabled={bloqueado} className="grid gap-5">
      <section className="grid gap-4">
        <h3 className="text-sm font-semibold text-ink">Identificação da conta</h3>
        {sitioVisivel && <RegistrandoEm nome={sitioVisivel} testId="sitio-conta" />}
      <CampoFormulario id="conta-nome" rotulo="Nome de exibição" obrigatorio erro={erros.nome}>{(p) => <Input {...p} required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={classeInput} />}</CampoFormulario>
      <CampoFormulario id="conta-tipo" rotulo="Tipo" obrigatorio>{(p) => <Select key={String(bloqueado)} disabled={bloqueado} value={tipo} onValueChange={(v) => setTipo(v as TipoConta)}><SelectTrigger id={p.id} aria-label={p["aria-label"]} aria-invalid={p["aria-invalid"]} aria-describedby={p["aria-describedby"]} className={`${classeInput} flex`}><SelectValue /></SelectTrigger><SelectContent className="z-[1200]">{(Object.keys(TIPO_CONTA) as TipoConta[]).map((t) => <SelectItem key={t} value={t}>{TIPO_CONTA[t]}</SelectItem>)}</SelectContent></Select>}</CampoFormulario>
      {tipo !== "CAIXA" && <CampoFormulario id="conta-instituicao" rotulo="Instituição" obrigatorio erro={erros.instituicao || erros.instituicaoIspb}>
        {(p) => <CampoInstituicao key={String(bloqueado)} {...p} required disabled={bloqueado} valor={instituicao} onChange={(nome, ispb) => {
          setInstituicao(nome);
          setInstituicaoIspb(ispb);
        }} />}
      </CampoFormulario>}
      {tipo === "BANCO" && <>
        <CampoFormulario id="conta-tipo-bancario" rotulo="Tipo bancário">{(p) => <Select key={String(bloqueado)} disabled={bloqueado} value={tipoBancario || "NAO_INFORMADO"} onValueChange={(v) => setTipoBancario(v === "NAO_INFORMADO" ? "" : v as TipoBancario)}><SelectTrigger id={p.id} aria-label={p["aria-label"]} className={`${classeInput} flex`}><SelectValue /></SelectTrigger><SelectContent className="z-[1200]"><SelectItem value="NAO_INFORMADO">Não informado</SelectItem><SelectItem value="CORRENTE">Conta corrente</SelectItem><SelectItem value="POUPANCA">Poupança</SelectItem><SelectItem value="PAGAMENTO">Conta de pagamento</SelectItem></SelectContent></Select>}</CampoFormulario>
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoFormulario id="conta-agencia" rotulo="Agência" obrigatorio erro={erros.agencia}>{(p) => <Input {...p} required maxLength={20} value={extras.agencia} onChange={(e) => setExtras((s) => ({ ...s, agencia: e.target.value }))} className={classeInput} />}</CampoFormulario>
          <div role="group" aria-label="Número e dígito da conta" className="grid grid-cols-[minmax(0,1fr)_minmax(0,7rem)] gap-3">
            <CampoFormulario id="conta-numeroConta" rotulo="Número da conta" obrigatorio erro={erros.numeroConta}>{(p) => <Input {...p} required maxLength={30} value={extras.numeroConta} onChange={(e) => setExtras((s) => ({ ...s, numeroConta: e.target.value }))} className={classeInput} />}</CampoFormulario>
            <CampoFormulario id="conta-digito" rotulo="Dígito da conta" erro={erros.digito}>{(p) => <Input {...p} maxLength={5} value={extras.digito} onChange={(e) => setExtras((s) => ({ ...s, digito: e.target.value }))} className={classeInput} />}</CampoFormulario>
          </div>
        </div>
        <CampoFormulario id="conta-titular" rotulo="Titular" obrigatorio erro={erros.titular}>{(p) => <Input {...p} required maxLength={120} value={extras.titular} onChange={(e) => setExtras((s) => ({ ...s, titular: e.target.value.replace(/\d/g, "") }))} className={classeInput} />}</CampoFormulario>
      </>}
      {tipo === "CAIXA" && <CamposCadastro prefixo="conta" campos={CAMPOS_CAIXA} valores={extras} onChange={(k, v) => setExtras((s) => ({ ...s, [k]: v }))} erros={erros} />}
      <CampoFormulario id="conta-identificacao" rotulo="Identificação da conta" erro={erros.identificacao}>{(p) => <Input {...p} value={identificacao} onChange={(e) => setIdentificacao(e.target.value)} placeholder="Ex.: Conta de custeio" className={classeInput} />}</CampoFormulario>
      </section>
      <section className="grid gap-4 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-ink">Saldo e disponibilidade</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoFormulario id="conta-saldo" rotulo="Saldo de abertura" obrigatorio erro={erros.saldoAbertura}>{(p) => <div className={`fin-campo-moeda mt-1.5 h-10 flex overflow-hidden rounded-lg border bg-card transition focus-within:border-[var(--ring)] focus-within:ring-2 focus-within:ring-[var(--ring)]/15 ${erros.saldoAbertura ? "border-destructive" : "border-border"} ${!aberturaEditavel ? "bg-surface-2 text-ink-3" : ""}`}><span aria-hidden="true" className="inline-flex shrink-0 items-center pl-3 text-sm font-normal text-ink-3">R$</span><Input {...p} data-slot="input" required inputMode="decimal" disabled={!aberturaEditavel} value={saldoAbertura} onChange={(e) => { const v = e.target.value.replace(/R\$/gi, "").replace(/\s/g, ""); if (/^-?[\d.]*,?\d{0,2}$/.test(v)) setSaldoAbertura(v); }} placeholder="0,00" onFocus={(e) => { const campo = e.currentTarget; setSaldoAbertura((atual) => atual.replace(/\./g, "")); requestAnimationFrame(() => campo.select()); }} onBlur={() => setSaldoAbertura((atual) => (atual.trim() === "" ? "" : formatarValorMonetario(atual)))} className="min-w-0 flex-1 border-0 bg-transparent px-2 py-2.5 font-normal outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none disabled:cursor-not-allowed" /></div>}</CampoFormulario>
        <CampoFormulario id="conta-data" rotulo="Data do saldo de abertura" obrigatorio erro={erros.dataSaldoAbertura}>{(p) => <DatePicker key={String(bloqueado)} className="mt-1.5" popoverClassName="financeiro-colorido conta-calendario rounded-xl w-[min(360px,calc(100vw-24px))]" id={p.id} aria-invalid={p["aria-invalid"]} aria-describedby={p["aria-describedby"]} aria-label="Data do saldo de abertura" required disabled={bloqueado || !aberturaEditavel} value={dataSaldoAbertura} onChange={setDataSaldoAbertura} />}</CampoFormulario>
      </div>
      {!aberturaEditavel && <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-ink-2">Esta conta já possui movimentos; saldo e data de abertura não podem mais ser alterados.</p>}
      <ConfirmacaoCiencia id="conta-incluir-saldo-geral" checked={incluirNoSaldoGeral} onChange={setIncluirNoSaldoGeral} disabled={bloqueado} centralizado className="font-medium">Incluir no saldo geral</ConfirmacaoCiencia>
      </section>
      <section className="grid gap-4 border-t border-border pt-4">
        <h3 id="conta-observacoes-titulo" className="text-sm font-semibold text-ink">Observações</h3>
        <Textarea id="conta-observacoes" aria-labelledby="conta-observacoes-titulo" aria-invalid={Boolean(erros.observacoes)}
          aria-describedby={erros.observacoes ? "conta-observacoes-erro" : undefined} maxLength={1000} value={extras.observacoes}
          onChange={(e) => setExtras((atual) => ({ ...atual, observacoes: e.target.value }))} className={classeInput} />
        {erros.observacoes && <p id="conta-observacoes-erro" role="alert" className="text-xs text-destructive">{erros.observacoes}</p>}
      </section>
      </fieldset>
    </form>}
  </PainelCadastro>
    {podeEditar && confirmacaoVigente && <ContaSemelhanteDialog
      key={confirmacaoVigente.conflito.token}
      conflito={confirmacaoVigente.conflito}
      acao={conta ? "Salvar" : "Criar"}
      salvando={salvando}
      onRevisar={() => setConfirmacao(null)}
      onConfirmar={(token) => { void salvar(confirmacaoVigente.gravar, token); }}
    />}
  </>;
}
