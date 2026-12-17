import { Milk } from "lucide-react";
import { DatePicker } from "../../../components/DatePicker";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelDoRegistro, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import { dataHoraISO, inputHorarioIatf } from "./CampoDataIatf";
import { useEffect, useId, useRef, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { reqV4 } from "./api";
import { EsqueletoLista } from "../../../components/Esqueleto";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { formatBRDateISO } from "../../../lib/hoje";
import { RebanhoApiError } from "../api";

type Fornecimento = {
  id: string; versao: number; status: string; data: string; ocorridoEm: string | null; horarioEstimado: boolean;
  quantidadeLitros: string | number | null; unidadeInformada: "L" | "ML" | null; metodoQualidade: string | null; qualidadeBrix: string | number | null; qualidadeClassificacao: string | null;
  tipo: string | null; forma: string | null; responsavel: string | null; responsavelUsuarioId?: number | null; observacao: string | null;
};
const vazio = (data: string) => ({ data, hora: "", estimado: false, quantidade: "", unidade: "L", metodo: "", brix: "", classificacao: "", tipo: "", forma: "", responsavel: "", observacao: "" });
export function ColostroCria({ criaId, propriedadeId, dataParto, podeLancar, onMudou, modal }: {
  criaId: string; propriedadeId: number; dataParto: string; podeLancar: boolean; onMudou: () => void;
  modal?: { titulo: string; cria: string; matriz: string; fechar: () => void };
}) {
  const formulario = useId();
  const [itens, setItens] = useState<Fornecimento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroLeitura, setErroLeitura] = useState("");
  const [acessoRestrito, setAcessoRestrito] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState(false);
  const [editando, setEditando] = useState<Fornecimento | null>(null);
  const [dados, setDados] = useState(() => vazio(dataParto.slice(0, 10)));
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [motivo, setMotivo] = useState("");
  const envio = useRef<{ payload: string; chave: string } | null>(null);
  const enviando = useRef(false);
  useEffect(() => {
    let atual = true;
    setItens([]);
    setCarregando(true);
    setErroLeitura("");
    setAcessoRestrito(false);
    void reqV4<Fornecimento[]>(`/reproducao/colostro?criaId=${encodeURIComponent(criaId)}&propriedadeId=${propriedadeId}`, undefined, "GET", propriedadeId)
      .then(v => { if (atual) setItens(v); })
      .catch(e => {
        if (!atual) return;
        setAcessoRestrito(e instanceof RebanhoApiError && e.status === 403);
        setErroLeitura(e instanceof Error ? e.message : "Não foi possível consultar os fornecimentos.");
      })
      .finally(() => { if (atual) setCarregando(false); });
    return () => { atual = false; };
  }, [criaId, propriedadeId, revisao]);
  const podeEditar = podeLancar && !carregando && !acessoRestrito && !erroLeitura;
  function mudar(campo: keyof typeof dados, valor: string) { setDados({ ...dados, [campo]: valor }); }
  function editar(item: Fornecimento) { setResponsavel(responsavelDoRegistro(item)); const h = item.ocorridoEm ? new Date(item.ocorridoEm) : null; setDados({ data: item.data.slice(0, 10), hora: h ? inputHorarioIatf(h.toISOString()).slice(11,16) : "", estimado: item.horarioEstimado, quantidade: item.quantidadeLitros == null ? "" : String(Number(item.quantidadeLitros) * (item.unidadeInformada === "ML" ? 1000 : 1)), unidade: item.unidadeInformada ?? "L", metodo: item.metodoQualidade ?? "", brix: String(item.qualidadeBrix ?? ""), classificacao: item.qualidadeClassificacao ?? "", tipo: item.tipo ?? "", forma: item.forma ?? "", responsavel: "", observacao: item.observacao ?? "" }); setEditando(item); setMotivo(""); setAberto(true); }
  async function salvar(anular = false) {
    if (enviando.current || !podeEditar || !aberto) return;
    if (editando && motivo.trim().length < 5) { setErro("Informe um motivo com pelo menos 5 caracteres."); return; }
    const payload = { propriedadeId, ...(editando ? { versaoEsperada: editando.versao, motivo, anular } : { criaId }), data: dados.data, ocorridoEm: dados.hora ? dataHoraISO(`${dados.data}T${dados.hora}`) : null, horarioEstimado: !!dados.hora && dados.estimado, quantidade: dados.quantidade ? Number(dados.quantidade) : null, unidade: dados.quantidade ? dados.unidade : null, metodoQualidade: dados.metodo || null, qualidadeBrix: dados.metodo === "REFRATOMETRO_BRIX" && dados.brix !== "" ? Number(dados.brix) : null, qualidadeClassificacao: dados.metodo === "COLOSTROMETRO" ? dados.classificacao || null : null, tipo: dados.tipo || null, forma: dados.forma || null, ...(responsavel.tipo === "nenhum" ? { responsavel: null } : responsavelParaPayload(responsavel)), observacao: dados.observacao || null };
    const serializado = JSON.stringify(payload);
    if (envio.current?.payload !== serializado) envio.current = { payload: serializado, chave: crypto.randomUUID() };
    enviando.current = true;
    setOcupado(true);
    setErro(null);
    try {
      await reqV4(`/reproducao/colostro${editando ? `/${editando.id}` : ""}`, { ...payload, chave: envio.current.chave }, editando ? "PATCH" : "POST", propriedadeId);
      envio.current = null;
      setAberto(false);
      setRascunho(false);
      setEditando(null);
      setDados(vazio(dataParto.slice(0, 10)));
      setResponsavel(RESPONSAVEL_VAZIO);
      setRevisao(v => v + 1);
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }
  function novo() {
    setEditando(null);
    setErro(null);
    setRascunho(false);
    setMotivo("");
    setResponsavel(RESPONSAVEL_VAZIO);
    setDados(vazio(dataParto.slice(0, 10)));
    setAberto(true);
  }

  function cancelar() {
    setAberto(false);
    setRascunho(false);
    setEditando(null);
    setErro(null);
  }

  const acoes = (fechar?: () => void) => <div className="flex flex-wrap justify-end gap-2">
    {!aberto && fechar && <Button secondary type="button" onClick={fechar}>Voltar ao parto</Button>}
    {aberto && <Button secondary type="button" disabled={ocupado} onClick={fechar ?? cancelar}>Cancelar</Button>}
    {aberto && podeEditar && editando && <Button danger type="button" disabled={ocupado} onClick={() => void salvar(true)}>Anular fornecimento</Button>}
    {aberto && podeEditar && <Button type="submit" form={formulario} disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar fornecimento"}</Button>}
    {podeEditar && !aberto && <Button type="button" onClick={novo}>Adicionar fornecimento</Button>}
  </div>;

  const conteudo = <section className={modal ? "grid gap-4" : "mt-3 grid gap-3 border-t border-border pt-3"}>
    {!modal && <h4 className="font-semibold">Fornecimento de colostro</h4>}
    {modal && <p className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
      Matriz · {modal.matriz}<br/>Parto · {formatBRDateISO(dataParto)}
    </p>}
    <ErrorBox erro={erro} />
    {(!aberto || !modal || !podeEditar) && (erroLeitura ? <div className="grid gap-2 justify-items-start">
      <ErrorBox erro={erroLeitura} />
      {!acessoRestrito && <Button secondary type="button" onClick={() => setRevisao(v => v + 1)}>Tentar novamente</Button>}
    </div> : carregando ? <EsqueletoLista label="Carregando fornecimentos" itens={2} />
      : !itens.length ? <p className="text-sm text-ink-3">Nenhum fornecimento informado.</p>
      : itens.map(i => <div key={i.id} className="grid gap-2 rounded border border-border p-3">
        <dl className="parto-consulta-grade">
          <div><dt>Data</dt><dd>{formatBRDateISO(i.data)}</dd></div>
          <div><dt>Quantidade</dt><dd>{i.quantidadeLitros == null ? "Não informada" :
            `${(Number(i.quantidadeLitros) * (i.unidadeInformada === "ML" ? 1000 : 1)).toLocaleString("pt-BR")} ${i.unidadeInformada === "ML" ? "mL" : "L"}`}</dd></div>
          <div><dt>Qualidade</dt><dd>{i.metodoQualidade === "REFRATOMETRO_BRIX" && i.qualidadeBrix != null ? `${Number(i.qualidadeBrix).toLocaleString("pt-BR")} % Brix`
            : i.metodoQualidade === "COLOSTROMETRO" && i.qualidadeClassificacao ? `Colostrômetro · ${i.qualidadeClassificacao}` : "Não informada"}</dd></div>
          <div><dt>Situação</dt><dd>{i.status === "VALIDO" ? "Válido" : i.status === "ANULADO" ? "Anulado" : i.status}</dd></div>
        </dl>
        {podeEditar && i.status !== "ANULADO" && <Button className="justify-self-start" secondary type="button" onClick={() => editar(i)}>Corrigir fornecimento</Button>}
      </div>))}
    {aberto && !podeLancar && <p role="alert">Seu acesso atual não permite registrar fornecimentos.</p>}
    {aberto && podeEditar && <form id={formulario} className="grid gap-4 text-sm"
      onChange={() => setRascunho(true)} onSubmit={e => { e.preventDefault(); void salvar(); }}>
      <fieldset disabled={ocupado} className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Horário e volume</legend>
        <label>Data<DatePicker className="mt-1.5" required value={dados.data} onChange={valor => { setRascunho(true); mudar("data", valor); }}/></label>
        <label>Hora (opcional)<input className={classeInput} type="time" value={dados.hora}
          onChange={e => setDados({ ...dados, hora: e.target.value, estimado: !!e.target.value && dados.estimado })} /></label>
        <label className="sm:col-span-2"><input type="checkbox" disabled={!dados.hora} checked={dados.estimado}
          onChange={e => setDados({ ...dados, estimado: e.target.checked })} /> Horário estimado</label>
        <label>Quantidade (opcional)<input className={classeInput} type="number" min="0.001" step="any" value={dados.quantidade}
          onChange={e => mudar("quantidade", e.target.value)} /></label>
        <label>Unidade<SelectCampo className={classeInput} value={dados.unidade} onValueChange={valor => { setRascunho(true); mudar("unidade", valor); }}>
          <option value="L">Litros</option><option value="ML">mL</option>
        </SelectCampo></label>
      </fieldset>
      <fieldset disabled={ocupado} className="grid items-end gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Qualidade e fornecimento</legend>
        <label>Método de qualidade<SelectCampo className={classeInput} value={dados.metodo}
          onValueChange={valor => { setRascunho(true); setDados({ ...dados, metodo: valor, brix: "", classificacao: "" }); }}>
          <option value="">Não informado</option><option value="REFRATOMETRO_BRIX">BRIX</option><option value="COLOSTROMETRO">Colostrômetro</option>
        </SelectCampo></label>
        {dados.metodo === "REFRATOMETRO_BRIX" && <label>Leitura Brix (%)<input className={classeInput} type="number" required min="0" max="100"
          step="any" value={dados.brix} onChange={e => mudar("brix", e.target.value)} /></label>}
        {dados.metodo === "COLOSTROMETRO" && <label>Classificação do colostrômetro<SelectCampo className={classeInput} required value={dados.classificacao}
          onValueChange={valor => { setRascunho(true); mudar("classificacao", valor); }}>
          <option value="">Selecione a leitura</option><option value="ALTA">Alta</option><option value="MEDIA">Média</option><option value="BAIXA">Baixa</option>
        </SelectCampo></label>}
        {([["tipo", "Tipo de colostro", [["FRESCO", "Fresco"], ["DESCONGELADO", "Descongelado"], ["PO", "Em pó"]]],
          ["forma", "Forma de fornecimento", [["BALDE", "Balde"], ["BALDE_COM_BICO", "Balde com bico"], ["MAE", "Mãe"], ["MAMADEIRA", "Mamadeira"], ["SONDA", "Sonda"]]]] as const)
          .map(([campo, rotulo, opcoes]) => <label key={campo}>{rotulo}<SelectCampo className={classeInput} value={dados[campo]}
            onValueChange={valor => { setRascunho(true); mudar(campo, valor); }}>
            <option value="">Não informado</option>{opcoes.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
          </SelectCampo></label>)}
      </fieldset>
      <CampoResponsavel id={formulario + "-responsavel"} rotulo="Responsável pelo fornecimento" classeInput={classeInput}
        valor={responsavel} onChange={valor => { setRascunho(true); setResponsavel(valor); }} />
      <label>Observação<input className={classeInput} maxLength={1000} value={dados.observacao}
        onChange={e => mudar("observacao", e.target.value)} /></label>
      {editando && <label>Motivo da correção<textarea className={classeInput} required minLength={5} maxLength={1000}
        value={motivo} onChange={e => setMotivo(e.target.value)} /></label>}
    </form>}
    {!modal && acoes()}
  </section>;
  if (!modal) return conteudo;
  return <PainelCadastro aberto icon={Milk} camada="sobreDetalhe" titulo={modal.titulo} subtitulo={modal.cria}
    bloqueado={ocupado} detectarAlteracoes={false} alteracoesExternas={aberto && rascunho}
    onFechar={aberto ? cancelar : modal.fechar} rodape={acoes}>{conteudo}</PainelCadastro>;
}
