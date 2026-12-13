import { SeletorProdutoCatalogo, type ProdutoEscolhido } from "./SeletorProdutoCatalogo";
import "./estoque-theme.css";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { ArrowRightLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox, hoje } from "../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../financeiro/PainelCadastro";
import { DatePicker } from "../components/DatePicker";
import { listarPropriedades, type PropriedadeDTO } from "../api/propriedades";
import { getPropriedadeAtiva, comPropriedade } from "../propriedadeScope";
import { SelecaoPartidas, conferirDistribuicaoPartidas, type DistribuicaoPartida } from "./SelecaoPartidas";
import { exigeContagemInteira, nomeEmbalagem, nomeUnidadeBase, quantidadeBaseDeEmbalagens, quantidadeBaseProduto, temEmbalagemComConteudo, usaEmbalagemPrincipal } from "./unidadesProduto";
export function TransferirEstoque({ onFechar, onSalvo }: { onFechar: () => void; onSalvo: () => void }) {
  const [escolha, setEscolha] = useState<ProdutoEscolhido | null>(null);
  const [sitios, setSitios] = useState<PropriedadeDTO[]>([]);
  const [origemId, setOrigemId] = useState(getPropriedadeAtiva()?.toString() ?? "");
  const [destinoId, setDestinoId] = useState("");
  const produtoId = escolha?.tipo === "produto" ? escolha.produtoId : "";
  const [quantidade, setQuantidade] = useState("");
  const [medida, setMedida] = useState<"BASE" | "EMBALAGEM" | null>(null);
  const [data, setData] = useState(hoje());
  const [motivo, setMotivo] = useState("");
  const [erroMotivo, setErroMotivo] = useState<string>();
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const formularioRef = useRef<HTMLFormElement>(null);
  const [partidas, setPartidas] = useState<DistribuicaoPartida[]>([]);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviando = useRef(false);
  const produto = escolha?.tipo === "produto" ? escolha.produto : undefined;
  const permiteEmbalagem = produto && temEmbalagemComConteudo(produto);
  const emEmbalagens = produto && permiteEmbalagem && (medida === null ? usaEmbalagemPrincipal(produto) : medida === "EMBALAGEM");
  const inteira = emEmbalagens || !!produto && exigeContagemInteira(produto);
  const unidadeBase = produto ? nomeUnidadeBase(produto) : "unidade do produto";
  const quantidadeEstoque = emEmbalagens ? quantidadeBaseDeEmbalagens(produto, quantidade) : quantidade;
  useEffect(() => { let vivo = true; listarPropriedades().then(s => { if (vivo) setSitios(s); }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, []);
  useEffect(() => { if (erroMotivo && !ocupado) motivoRef.current?.focus(); }, [erroMotivo, ocupado]);
  async function confirmar() {
    if (enviando.current) return;
    const motivoNormalizado = motivo.trim();
    if (motivoNormalizado.length < 5 || motivoNormalizado.length > 200) {
      setErroMotivo(motivoNormalizado.length < 5 ? "Descreva o motivo com ao menos 5 caracteres" : "O motivo aceita até 200 caracteres");
      motivoRef.current?.focus();
      return;
    }
    if (!formularioRef.current?.reportValidity()) return;
    if (inteira && !Number.isInteger(Number(quantidade))) { setErro("Informe uma quantidade inteira de embalagens."); return; }
    if (quantidadeEstoque == null || !(Number(quantidadeEstoque) > 0) || Number(quantidadeEstoque) > 999999999.999) {
      setErro("Confira a quantidade a transferir na medida selecionada.");
      return;
    }
    enviando.current = true; setOcupado(true); setErro(null); setErroMotivo(undefined);
    try {
      if (produto?.rastrearPartidas) conferirDistribuicaoPartidas(partidas, Number(quantidadeEstoque), true, exigeContagemInteira(produto));
      const r = await fetch("/api/estoque/transferencias", { method: "POST", headers: comPropriedade({ "content-type": "application/json" }), body: JSON.stringify({ chave, produtoId, origemId: Number(origemId), destinoId: Number(destinoId), quantidade: String(quantidadeEstoque), data, motivo: motivoNormalizado, ...(produto?.rastrearPartidas ? { partidas: partidas.map((p) => ({ partidaId: p.partidaId, quantidade: Number(p.quantidade), cienciaValidadeDesconhecida: p.cienciaValidadeDesconhecida })) } : {}) }) });
      const d = await r.json();
      if (!r.ok) {
        if (d.campo === "motivo") { setErroMotivo(d.error); motivoRef.current?.focus(); return; }
        throw new Error(d.error ?? "Transferência não confirmada");
      }
      onSalvo();
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { enviando.current = false; setOcupado(false); }
  }
  return <PainelCadastro largura="sm:max-w-xl" icon={ArrowRightLeft} aberto titulo="Transferir estoque entre sítios" onFechar={() => { if (!ocupado) onFechar(); }} bloqueado={ocupado} rodape={fechar => <><Button secondary disabled={ocupado} onClick={fechar}>Cancelar</Button><Button type="submit" form="transferir-estoque" carregando={ocupado}>Confirmar transferência</Button></>}>
    <form ref={formularioRef} id="transferir-estoque" className="grid gap-4" noValidate onChange={() => setChave(crypto.randomUUID())} onSubmit={(e) => { e.preventDefault(); void confirmar(); }}>
      <fieldset disabled={ocupado} className="contents">
      <ErrorBox erro={erro} />
      <p className="estoque-movimento-aviso">A transferência conserva a quantidade, unidade, lotes e valor. Para estornar, abra a operação pelo histórico do estoque.</p>
      <section className="estoque-form-secao"><h2>Local e data</h2><div className="estoque-form-campos"><label>Data<DatePicker required max={hoje()} value={data} onChange={(v) => { setData(v); setPartidas([]); setChave(crypto.randomUUID()); }} /></label>
      <label>Sítio de origem<SelectCampo required className={classeInput} value={origemId} onValueChange={(valorSelecionado) => { setOrigemId(valorSelecionado); if (destinoId === valorSelecionado) setDestinoId(""); setPartidas([]); }}><option value="">Selecione</option>{sitios.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</SelectCampo></label>
      <label>Sítio de destino<SelectCampo required className={classeInput} value={destinoId} onValueChange={(valorSelecionado) => setDestinoId(valorSelecionado)}><option value="">Selecione</option>{sitios.filter((s) => s.id !== Number(origemId)).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</SelectCampo></label>
      </div></section><section className="estoque-form-secao"><h2>Produto e quantidade</h2><div className="estoque-form-campos"><label>Produto<SeletorProdutoCatalogo rotulo="Produto" obrigatorio somenteMeus destino="estoque" value={escolha} onChange={(valorSelecionado) => { setEscolha(valorSelecionado); setMedida(null); setQuantidade(""); setPartidas([]); setChave(crypto.randomUUID()); }} /></label>
      {produto && permiteEmbalagem && <label>Registrar quantidade em<SelectCampo className={classeInput} value={emEmbalagens ? "EMBALAGEM" : "BASE"} pesquisavel={false} onValueChange={(valor) => { setMedida(valor === "EMBALAGEM" ? "EMBALAGEM" : "BASE"); setQuantidade(""); setPartidas([]); setChave(crypto.randomUUID()); }}><option value="EMBALAGEM">{nomeEmbalagem(produto, 2)}</option><option value="BASE">{unidadeBase}</option></SelectCampo></label>}
      <label>Quantidade ({emEmbalagens ? nomeEmbalagem(produto, 2) : unidadeBase})<input required type="number" min={inteira ? "1" : "0.001"} step={inteira ? "1" : "0.001"} className={classeInput} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} /></label>
      </div>{emEmbalagens && quantidadeEstoque != null && <output className="text-sm text-ink-3">Quantidade no estoque: {quantidadeBaseProduto(produto, quantidadeEstoque)}</output>}
      {produto?.rastrearPartidas && origemId && <SelecaoPartidas key={`${produto.id}:${origemId}`} produtoId={produto.id} propriedadeId={Number(origemId)} somenteLotesElegiveis quantidadeInteira={exigeContagemInteira(produto)} dataFato={data} quantidade={quantidadeEstoque == null ? "" : String(quantidadeEstoque)} unidade={unidadeBase} saida valor={partidas} onChange={(p) => { setPartidas(p); setChave(crypto.randomUUID()); }} />}
      </section><section className="estoque-form-secao"><h2>Justificativa</h2><CampoFormulario id="motivo-estoque" rotulo="Motivo" erro={erroMotivo} obrigatorio>
        {(props) => <textarea {...props} ref={motivoRef} required maxLength={200} className={classeInput} value={motivo} onChange={(e) => { setMotivo(e.target.value); setErroMotivo(undefined); }} />}
      </CampoFormulario></section>
      </fieldset>
    </form>
  </PainelCadastro>;
}
