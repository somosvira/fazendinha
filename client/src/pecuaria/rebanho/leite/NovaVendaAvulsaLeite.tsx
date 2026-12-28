import { ShoppingCart } from "lucide-react";
import { SeletorProdutoLocal } from "../../../estoque/SeletorProdutoLocal";
import { PainelCadastro } from "@/financeiro/PainelCadastro";
import { DatePicker } from "../../../components/DatePicker";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import type { ConfiguracoesFinanceiras } from "../../../financeiro/novo-api";
import { consultarLeite, registrarLeite, type EstoqueLeiteDTO } from "./operacoes-api";
import { numeroComercial } from "./comercial-types";
import { lerValorCorrecao } from "./vendas-types";
import { hojeOperacional, formatarLitros } from "./modelo";
import { RecebimentoLeite, useRecebimentoLeite } from "./RecebimentoLeite";
export function NovaVendaAvulsaLeite({ sitio, config, produtos, onSalvar, onCancelar }: { sitio: number; config: ConfiguracoesFinanceiras; produtos: { id: string; nome: string }[]; onSalvar: () => void; onCancelar: () => void }) {
  const formId = useId();
  const [dataInicial] = useState(hojeOperacional);
  const [produto, setProduto] = useState(""), [parceiro, setParceiro] = useState(""), [data, setData] = useState(dataInicial), [litros, setLitros] = useState(""), [valor, setValor] = useState(""), [condicao, setCondicao] = useState("A_PRAZO"), [vencimento, setVencimento] = useState(dataInicial);
  const recebimento = useRecebimentoLeite(config, sitio, condicao === "A_VISTA");
  const [saldo, setSaldo] = useState<EstoqueLeiteDTO | null>(null), [erro, setErro] = useState(""), [salvando, setSalvando] = useState(false);
  const [revisaoSaldo, setRevisaoSaldo] = useState(0);
  const trava = useRef(false), vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  useEffect(() => {
    let ativa = true; setSaldo(null); setErro("");
    if (produto) void consultarLeite<EstoqueLeiteDTO>(`/estoque?produtoId=${encodeURIComponent(produto)}`, sitio).then(r => { if (ativa) setSaldo(r); }).catch(e => { if (ativa) setErro(e instanceof Error ? e.message : "Não foi possível consultar o saldo."); });
    return () => { ativa = false; };
  }, [produto, sitio, revisaoSaldo]);
  async function salvar() {
    if (trava.current || !saldo?.comercial.confiavel) return;
    setErro("");
    if (condicao === "A_VISTA" && !recebimento.vinculo) {
      setErro("Complete a condição de recebimento antes de registrar a venda.");
      return;
    }
    let quantidadeLitros: number, valorTotal: number;
    try { quantidadeLitros = numeroComercial(litros, 3, true); valorTotal = lerValorCorrecao(valor); } catch (e) { setErro(e instanceof Error ? e.message : "Confira litros e valor."); return; }
    if (saldo.comercial.quantidadeLitros === null || quantidadeLitros > Number(saldo.comercial.quantidadeLitros)) { setErro("Os litros informados ultrapassam o saldo comercial disponível."); return; }
    trava.current = true; setSalvando(true);
    try {
      await registrarLeite("/estoque/vendas", sitio, { produtoId: produto, data, quantidadeLitros, descricao: "Retirada de leite", parceiroId: parceiro, valorTotal, financeiro: condicao === "A_VISTA" ? { condicao, ...recebimento.vinculo } : { condicao, parcelas: [{ valor: valorTotal, dataVencimento: vencimento }] } });
      if (vivo.current) onSalvar();
    } catch (e) { if (vivo.current) setErro(e instanceof Error ? e.message : "Não foi possível registrar a venda. Os campos foram preservados."); }
    finally { trava.current = false; if (vivo.current) setSalvando(false); }
  }
  return <PainelCadastro icon={ShoppingCart} aberto titulo="Venda avulsa" onFechar={onCancelar} bloqueado={salvando}
    alteracoesExternas={!!produto || !!parceiro || data !== dataInicial || vencimento !== dataInicial || condicao !== "A_PRAZO"}
    rodape={<>
      <Button type="submit" form={formId} disabled={salvando || !saldo?.comercial.confiavel || !produto || !parceiro}>{salvando ? "Registrando…" : "Confirmar retirada e venda"}</Button>
    </>}>
    <form id={formId} className="leite-operacoes" onSubmit={e => { e.preventDefault(); void salvar(); }}><fieldset disabled={salvando}>
    <legend>Registrar retirada e venda avulsa</legend>
    
    <div className="leite-form-inline">
      <label>Produto de leite<SeletorProdutoLocal rotulo="Produto de leite" obrigatorio valor={produto} opcoes={produtos} onChange={setProduto} /></label>
      <label>Comprador<SelectCampo required value={parceiro} onValueChange={setParceiro}><option value="">Selecione</option>{config.parceiros.filter(p => p.ativo).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>
      <label>Data da retirada<DatePicker required max={hojeOperacional()} value={data} onChange={(valor) => setData(valor)} /></label>
      <label>Litros retirados<input required inputMode="decimal" value={litros} onChange={e => setLitros(e.target.value)} /></label>
      <label>Valor total acordado (R$)<input required inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} /></label>
      <label>Recebimento<SelectCampo value={condicao} onValueChange={setCondicao}><option value="A_PRAZO">A receber</option><option value="A_VISTA">Recebido agora</option></SelectCampo></label>
      {condicao === "A_PRAZO" ? <label>Vencimento<DatePicker required value={vencimento} onChange={(valor) => setVencimento(valor)} /></label> : <RecebimentoLeite recebimento={recebimento} rotulo="Conta de recebimento" disabled={salvando} />}
    </div>
    {produto && !saldo && !erro && <p role="status">Consultando saldo comercial…</p>}
    {saldo && (saldo.comercial.confiavel ? <>
      <p>Saldo comercial de {formatarLitros(saldo.comercial.quantidadeLitros === null ? null : Number(saldo.comercial.quantidadeLitros))}.</p>
      <p className="text-sm text-muted-foreground">As carências das ordenhas serão verificadas na confirmação.</p>
    </> : <p>{saldo.comercial.motivoNaoAferivel ?? "Saldo comercial não aferível. Confira as origens no Estoque."}</p>)}
    {erro && <p role="alert">{erro}</p>}
    {produto && erro && !saldo && <Button type="button" variant="outline" onClick={() => setRevisaoSaldo(r => r + 1)}>Consultar saldo novamente</Button>}
  </fieldset></form></PainelCadastro>;
}
