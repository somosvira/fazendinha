import { CampoBancoReferencia } from "./CampoBancoReferencia";
import { EstadoConsultaContas } from "./EstadoConsultaContas";
import { useConfiguracaoLiquidacao, useContasParaLiquidacao } from "./useConfiguracaoLiquidacao";
import { vinculoDaLiquidacao } from "./lib/modo-financeiro";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { DatePicker } from "../components/DatePicker";
import { ArrowDownLeft, ArrowUpRight, Info, LoaderCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { DialogFinanceiro as Modal } from "./DialogFinanceiro";
import { useRef, useState } from "react";
import { NotaFiscalAnexo } from "./NotaFiscalAnexo";
import { anexarDocumentoOperacao, liquidarCompromisso, type Compromisso, type Conta, type CoberturaModosFinanceiros } from "./novo-api";
import { brl, dataBR, ErrorBox, hoje } from "./financeiro-ui";
import { FORMAS_PAGAMENTO } from "./lib/parceiros";
import { tituloCompromisso } from "./lib/compromissos";

export function LiquidarCompromissoModal({ compromisso, contas, cobertura = {}, onClose, onLiquidado, onErro }: {
  compromisso: Compromisso;
  contas: Conta[];
  cobertura?: CoberturaModosFinanceiros;
  onClose: () => void;
  onLiquidado: () => void | Promise<void>;
  onErro: (mensagem: string) => void;
}) {
  const [nota, setNota] = useState<File | null>(null);
  const [notaSalva, setNotaSalva] = useState(false);
  const [enviandoNota, setEnviandoNota] = useState(false);
  const notaEnviada = useRef(false);
  const [contaId, setContaId] = useState("");
  const [bancoReferencia, setBancoReferencia] = useState("");
  const sitio = compromisso.propriedadeId ?? getPropriedadeAtiva();
  const { modo, bancos, erro: erroConfiguracao, revisaoModo, catalogoCarregado } = useConfiguracaoLiquidacao(compromisso.modoFinanceiro && sitio != null ? { modosPorPropriedade: { [sitio]: compromisso.modoFinanceiro } } : cobertura, sitio);
  const gastos = modo === "GASTOS";
  const [revisaoInicial] = useState(revisaoModo);
  const revisaoAtual = useRef({ modo, revisaoModo });
  revisaoAtual.current = { modo, revisaoModo };
  const rotuloForma = !gastos ? "Forma de liquidação" : compromisso.tipo === "PAGAR" ? "Forma de pagamento" : "Forma de recebimento";
  const rotuloData = !gastos ? "Data da liquidação" : compromisso.tipo === "PAGAR" ? "Data do pagamento" : "Data do recebimento";
  const consultaContas = useContasParaLiquidacao(contas, sitio, modo);
  const contasDoSitio = consultaContas.contas.filter(conta => conta.ativo && (sitio == null || conta.propriedadeId == null || conta.propriedadeId === sitio));
  const intencao = useRef<{ assinatura: string; chave: string } | null>(null);
  const [valor, setValor] = useState(String(Number(compromisso.saldoPendente)));
  const [processando, setProcessando] = useState(false);
  const emCurso = useRef(false);
  const [data, setData] = useState(hoje);
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [erro, setErro] = useState<string | null>(null);
  const fechar = () => { if (!emCurso.current) onClose(); };
  const valorNumerico = Number(valor);
  const valorValido = valorNumerico > 0 && valorNumerico <= Number(compromisso.saldoPendente);

  const bancoValido = !bancoReferencia || bancos.includes(bancoReferencia);
  const vinculoValido = gastos ? bancoValido : contasDoSitio.some(conta => conta.id === contaId);
  const valido = !!modo && vinculoValido && valorValido && !!data && data <= hoje();
  const confirmar = async () => {
    if (!modo || !valido || emCurso.current) return;
    emCurso.current = true;
    setProcessando(true);
    setErro(null);
    try {
      if (compromisso.tipo === "PAGAR" && nota && !notaEnviada.current) {
        setEnviandoNota(true);
        if (sitio != null) await anexarDocumentoOperacao(compromisso.operacao.id, { arquivo: nota, tipo: "NOTA_FISCAL" }, sitio);
        else await anexarDocumentoOperacao(compromisso.operacao.id, { arquivo: nota, tipo: "NOTA_FISCAL" });
        notaEnviada.current = true;
        setNotaSalva(true);
        setEnviandoNota(false);
      }
      if (revisaoAtual.current.modo !== modo || revisaoAtual.current.revisaoModo !== revisaoModo) {
        setErro("Confira o modo financeiro do sítio antes de confirmar. Seus dados foram preservados.");
        return;
      }
      const dados = { ...vinculoDaLiquidacao(modo, contaId, bancoReferencia), valor: valorNumerico, data, formaPagamento };
      const assinatura = JSON.stringify(dados);
      if (intencao.current?.assinatura !== assinatura) intencao.current = { assinatura, chave: crypto.randomUUID() };
      await liquidarCompromisso(compromisso.id, { ...dados, chave: intencao.current.chave }, sitio ?? undefined);
      onClose();
      try {
        await onLiquidado();
      } catch (e) {
        onErro(e instanceof Error ? e.message : String(e));
      }
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      setErro(mensagem); onErro(mensagem);
    } finally {
      setEnviandoNota(false);
      setProcessando(false);
      emCurso.current = false;
    }
  };

  return <Modal icon={compromisso.tipo === "PAGAR" ? ArrowUpRight : ArrowDownLeft} tom={compromisso.tipo === "PAGAR" ? "saida" : "entrada"} titulo={`Registrar ${compromisso.tipo === "PAGAR" ? "pagamento" : "recebimento"}`} eyebrow="" onClose={fechar} rodape={<div className="flex flex-wrap items-center justify-end gap-2">{modo === "CONTAS" && <p className="mr-auto w-full text-xs text-ink-3">Ao confirmar: {compromisso.tipo === "PAGAR" ? "saída" : "entrada"} de {brl(valor)} na conta {contasDoSitio.find(c => c.id === contaId)?.nome ?? "a selecionar"}.</p>}
        <Button variant="outline" disabled={processando} onClick={fechar}>Cancelar</Button>
        <Button disabled={!valido || processando} aria-busy={processando || undefined} onClick={() => { void confirmar(); }}>{processando && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}{processando ? (enviandoNota ? "Enviando nota…" : "Registrando…") : gastos ? compromisso.tipo === "PAGAR" ? "Confirmar pagamento" : "Confirmar recebimento" : "Confirmar liquidação"}</Button>
      </div>}>
    <div className="p-5">
      <ErrorBox erro={erro ?? erroConfiguracao} />
      {!modo && !erroConfiguracao && <p role="status">Carregando modo de operação…</p>}
      <div className="fin-compromisso-resumo rounded-lg bg-muted p-4">
        <strong className="break-words">{tituloCompromisso(compromisso)}</strong>
        <div className="mt-1 break-words text-sm text-ink-3">{compromisso.parceiro?.nome ?? "Sem parceiro"}</div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4"><div><div className="text-sm text-ink-3">{compromisso.tipo === "PAGAR" ? "Saldo a pagar" : "Saldo a receber"}</div><strong className="fin-valor mt-1 block text-3xl tabular-nums">{brl(compromisso.saldoPendente)}</strong></div><div><div className="text-sm text-ink-3">Vencimento</div><strong className="mt-1 block tabular-nums">{dataBR(compromisso.dataVencimento)}</strong></div></div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {modo === "CONTAS" && <div className="sm:col-span-2">
          <label className="text-sm font-medium">Conta
            <Select disabled={processando || consultaContas.carregando || !!consultaContas.erro} value={contaId} onValueChange={setContaId}><SelectTrigger className="mt-1.5 w-full" aria-label="Conta"><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent className="z-[1300]">{contasDoSitio.map(conta => <SelectItem key={conta.id} value={conta.id}>{conta.nome} · {brl(conta.saldoAtual)}</SelectItem>)}</SelectContent></Select>
          </label>
          <EstadoConsultaContas consulta={consultaContas} disabled={processando} />
        </div>}
        <label className="text-sm font-medium">Valor
          <Input disabled={processando} type="number" min="0.01" max={Number(compromisso.saldoPendente)} step="0.01" className="mt-1.5 w-full rounded-lg border border-border p-2.5 font-normal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <label className="text-sm font-medium">{rotuloData}<DatePicker aria-label={rotuloData} disabled={processando} required max={hoje()} value={data} onChange={setData} className="mt-1.5" /></label>
        <label className={gastos ? "text-sm font-medium" : "sm:col-span-2 text-sm font-medium"}>{rotuloForma}<Select disabled={processando} value={formaPagamento} onValueChange={setFormaPagamento}><SelectTrigger className="mt-1.5 w-full" aria-label={rotuloForma}><SelectValue /></SelectTrigger><SelectContent className="z-[1300]">{Object.entries(FORMAS_PAGAMENTO).map(([chave, nome]) => <SelectItem key={chave} value={chave}>{nome}</SelectItem>)}</SelectContent></Select></label>
        {gastos && <div>
          <CampoBancoReferencia bancos={bancos} valor={bancoReferencia} onChange={setBancoReferencia} disabled={processando} idAviso={!bancoValido && catalogoCarregado ? "banco-liquidacao-aviso" : undefined} />
          {!bancoValido && catalogoCarregado && <p id="banco-liquidacao-aviso" role="status" className="text-sm text-ink-3">Escolha outro banco de referência ou selecione Nenhum informado.</p>}
        </div>}
      </div>
      {compromisso.tipo === "PAGAR" && <NotaFiscalAnexo arquivo={nota} salvo={notaSalva} disabled={processando} onArquivo={setNota} />}
      {revisaoModo !== revisaoInicial && <p role="status" className="mt-3 text-sm text-ink-3">O modo financeiro mudou. Revise os dados antes de confirmar.</p>}
      <div className="mt-4 flex items-start gap-3 rounded-lg border border-[var(--fin-pendente)]/25 bg-[var(--fin-warning-bg)] p-4 text-xs leading-5 text-[var(--fin-pendente)]"><Info aria-hidden="true" size={18} strokeWidth={1.8} className="mt-0.5 shrink-0" /><p>{gastos ? "O compromisso ficará parcial ou liquidado. O registro poderá ser estornado e permanecerá no histórico." : modo === "CONTAS" ? "Ao confirmar, o saldo da conta será alterado e o compromisso ficará parcial ou liquidado. O registro poderá ser revertido posteriormente com histórico." : "Aguarde a consulta do modo financeiro do sítio."}</p></div>

    </div>
  </Modal>;
}
