import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowRightLeft, Check, ClipboardCheck, Info, ScanHeart, Undo2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/DatePicker";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { classeInput } from "@/financeiro/PainelCadastro";
import { formatBRDateISO } from "@/lib/hoje";
import { preverReversao, reverterGestacao, type ConfirmacaoReversao, type DestinoReversao,
  type FatoReprodutivo, type Gestacao, type ImpactoReversao } from "./api";
import { rotulosReprodutivos } from "./fatos-historico";
import { DadoReprodutivo, GradeReprodutiva, RodapeReprodutivo } from "./GradeReprodutiva";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";
import "./reversao-gestacao.css";

const motivos = ["Diagnóstico positivo incorreto", "Erro de lançamento", "Gestação registrada no animal errado"];
const rotulo = (valor: string) => rotulosReprodutivos[valor] ?? valor;
export type ComprovanteReversao = { resultado: ImpactoReversao; entrada: ConfirmacaoReversao };
type Props = {
  gestacao: Gestacao;
  animal: string;
  propriedadeId: number;
  tentativa: string;
  avaliacoes: FatoReprodutivo[];
  hoje: string;
  aoReverter: (comprovante: ComprovanteReversao) => void;
};

export function ReversaoGestacao(props: Props) {
  const [botao, abrir] = useState<HTMLButtonElement | null>(null);
  return <>
    <Button className="repro-reverter" variant="outline" onClick={e => abrir(e.currentTarget)}>
      <Undo2 aria-hidden/>Reverter gestação
    </Button>
    {botao && <Formulario {...props} retorno={botao} fechar={() => abrir(null)}/>}
  </>;
}

function Formulario({ gestacao, animal, propriedadeId, tentativa, avaliacoes, hoje, aoReverter, retorno, fechar }:
  Props & { retorno: HTMLElement; fechar: () => void }) {
  const [previa, setPrevia] = useState<ImpactoReversao>();
  const [revisao, setRevisao] = useState<ComprovanteReversao>();
  const [descartar, setDescartar] = useState(false);
  const [exame, setExame] = useState(false);
  const [destino, setDestino] = useState<DestinoReversao>();
  const [data, setData] = useState(hoje);
  const [motivo, setMotivo] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [tentativaLeitura, recarregar] = useState(0);
  const enviando = useRef(false);
  const confirmacao = gestacao.confirmadaEm?.slice(0, 10);
  const negativa = destino === "VAZIA";
  const valido = destino && motivo && justificativa.trim() && (!negativa || data && data >= (confirmacao ?? "") && data <= hoje);

  useEffect(() => {
    const controle = new AbortController();
    setErro("");
    setPrevia(undefined);
    preverReversao(gestacao.id, { propriedadeId, destino: "RESTAURAR" }, controle.signal)
      .then(r => { if (!controle.signal.aborted) setPrevia(r); })
      .catch(e => { if (!controle.signal.aborted) setErro(e instanceof TypeError ? "Não foi possível consultar os efeitos da reversão. Confira a conexão e tente novamente." : e instanceof Error ? e.message : String(e)); });
    return () => controle.abort();
  }, [gestacao.id, propriedadeId, tentativaLeitura]);

  async function avancar() {
    if (!previa || !destino || !valido || enviando.current) return;
    enviando.current = true;
    setOcupado(true);
    setErro("");
    try {
      if (revisao) {
        const resultado = await reverterGestacao(gestacao.id, revisao.entrada);
        aoReverter({ resultado, entrada: revisao.entrada });
      } else {
        const dados = { destino, propriedadeId, ...(negativa && { dataAvaliacao: data }) };
        const resultado = negativa ? await preverReversao(gestacao.id, dados) : previa;
        setRevisao({ resultado, entrada: { ...dados, chave: crypto.randomUUID(), fingerprint: resultado.fingerprint,
          motivo, justificativa: justificativa.trim() } });
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  const impacto = revisao?.resultado ?? previa;
  const bloqueado = !!impacto?.impedimentos.length;
  const avaliacao = avaliacoes.find(a => a.id === impacto?.avaliacaoBloqueioId);
  const tipoAvaliacao = avaliacao?.exame?.finalidadePrincipal ?? avaliacao?.tipo;
  const tituloAvaliacao = tipoAvaliacao === "RECONFIRMACAO" ? "Reconfirmação" : "Avaliação vinculada";
  const etapa = exame ? tituloAvaliacao : bloqueado ? "Reversão bloqueada" : revisao ? "Revisar reversão" : "Reverter gestação";
  function solicitarSaida() {
    if (enviando.current) return;
    if (destino || motivo || justificativa.trim()) setDescartar(true);
    else fechar();
  }
  function voltar() {
    if (exame) setExame(false);
    else if (revisao) {
      setRevisao(undefined);
      if (erro) recarregar(n => n + 1);
      setErro("");
    } else solicitarSaida();
  }

  return <><ModalRegistroReprodutivo elevado acao={revisao && !bloqueado ? "revisarReversao" : "reversao"}
    titulo={etapa} etapa={etapa} animal={animal} retornoFoco={retorno} onFechar={solicitarSaida} bloqueado={ocupado}
    rodape={<RodapeReprodutivo fechar={<Button variant="outline" disabled={ocupado} onClick={voltar}><ArrowLeft/>Voltar</Button>}>
      {exame ? <Button onClick={solicitarSaida}>Ver gestação</Button>
        : bloqueado ? avaliacao && <Button onClick={() => setExame(true)}><ScanHeart/>Ver avaliação</Button>
        : !previa ? erro && <Button onClick={() => recarregar(n => n + 1)}>Tentar novamente</Button>
        : revisao ? <Button variant="destructive" disabled={ocupado} onClick={avancar}><Check/>Confirmar reversão</Button>
        : <Button type="submit" form="repro-reversao" disabled={ocupado || !valido}><ArrowRight/>Revisar reversão</Button>}
    </RodapeReprodutivo>}>
    {erro && <p role="alert">{erro}</p>}
    {!impacto ? !erro && <p role="status">Conferindo gestação…</p> : exame && avaliacao ?
      <GradeReprodutiva titulo="Avaliação reprodutiva" icone={ScanHeart}>
        <DadoReprodutivo rotulo="Resultado">{rotulo(avaliacao.resultado ?? "Não informado")}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Data do exame">{formatBRDateISO(avaliacao.data)}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Situação do registro">{avaliacao.status === "VALIDO" ? "Válido" : rotulo(avaliacao.status ?? "Não informada")}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Exame">{avaliacao.exame?.formatoSnapshot?.nome ?? rotulo(tipoAvaliacao ?? "Não informado")}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Tentativa vinculada" inteiro>{tentativa}</DadoReprodutivo>
      </GradeReprodutiva>
    : revisao && !bloqueado ? <>
      <section className="repro-grade">
        <div className="repro-grade-cabecalho"><h3><ArrowRightLeft size={18}/>O que vai mudar</h3></div>
        <div className="repro-grade-dados">
          <table className="repro-comparacao" aria-label="Efeitos da reversão">
            <thead><tr><th>Registro</th><th>Antes</th><th>Depois</th></tr></thead>
            <tbody>{impacto.alteracoes.map(({ registro, antes, depois }, i) =>
              <tr key={i}><th scope="row">{registro}</th><td>{antes}</td><td>{depois}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <div className="repro-grade-dados"><dl>
        <DadoReprodutivo rotulo="Motivo">{motivo}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Ação">{negativa ? "Registrar avaliação negativa em " + formatBRDateISO(data) : "Restaurar a situação anterior"}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Justificativa" inteiro>{justificativa.trim()}</DadoReprodutivo>
      </dl></div>
      {impacto.efeitos.map((efeito, i) => <p className="repro-efeito" key={i}><Info aria-hidden size={16}/>{efeito}</p>)}
    </> : <>
      {bloqueado && <div role="alert">{impacto.impedimentos.map((texto, i) => <p key={i}>{texto}</p>)}</div>}
      <div className="repro-grade-dados"><dl>
        <DadoReprodutivo rotulo="Confirmação">{confirmacao ? formatBRDateISO(confirmacao) : "Não informada"}</DadoReprodutivo>
        {avaliacao && <DadoReprodutivo rotulo={tituloAvaliacao}>{formatBRDateISO(avaliacao.data)}</DadoReprodutivo>}
        <DadoReprodutivo rotulo="Tentativa vinculada" inteiro={!!avaliacao}>{tentativa}</DadoReprodutivo>
      </dl></div>
      {!bloqueado && <form id="repro-reversao" onSubmit={e => { e.preventDefault(); void avancar(); }}>
        <p className="flex gap-2 text-sm"><Info className="shrink-0" size={18}/><span>Corrija aqui um registro incorreto. Se houve perda, use <b>Registrar perda</b>.</span></p>
        <fieldset disabled={ocupado}>
          <legend>Situação após a reversão *</legend>
          <div className="repro-destinos">
            {(["VAZIA", "RESTAURAR"] as const).map(opcao => <label key={opcao}>
              <input type="radio" name="destino" required checked={opcao === destino} onChange={() => setDestino(opcao)}/>
              <span>{opcao === "VAZIA" ? "Vazia" : "Restaurar situação anterior"}
                <small>{opcao === "VAZIA" ? "Registrar avaliação negativa." : rotulo(impacto.situacaoAnterior)}</small>
              </span>
            </label>)}
          </div>
        </fieldset>
        <div className="repro-motivo">
          <label>Motivo da reversão *
            <SelectCampo required disabled={ocupado} value={motivo} className={classeInput} onValueChange={setMotivo}>
              <option value="">Selecione o motivo</option>
              {motivos.map(m => <option key={m}>{m}</option>)}
            </SelectCampo>
          </label>
          {negativa && <label>Data da avaliação negativa *
            <DatePicker required disabled={ocupado} min={confirmacao} max={hoje} value={data} onChange={setData}
              aria-label="Data da avaliação negativa" popoverClassName="z-[1310]"/>
          </label>}
        </div>
        <label>Justificativa *
          <textarea required disabled={ocupado} className={classeInput} rows={2} maxLength={500} value={justificativa}
            onChange={e => setJustificativa(e.target.value)} placeholder="Descreva o que levou à correção."/>
        </label>
      </form>}
    </>}
  </ModalRegistroReprodutivo>
    <ConfirmDialog open={descartar} camada="sobreDetalhe" contexto={animal} title="Descartar alterações?"
      message="A reversão da gestação ainda não foi registrada." confirmLabel="Descartar alterações"
      cancelLabel="Continuar editando" focoInicial="cancelar" tone="danger"
      onConfirm={fechar} onCancel={() => setDescartar(false)}/>
  </>;
}

export function ResultadoReversao({ comprovante: { entrada, resultado }, animal, fechar, retornoFoco }: {
  comprovante: ComprovanteReversao; animal?: string; fechar: () => void; retornoFoco?: HTMLElement | null;
}) {
  return <ModalRegistroReprodutivo acao="gestacaoRevertida" titulo="Gestação revertida" animal={animal}
    onFechar={fechar} retornoFoco={retornoFoco} rodape={<Button onClick={fechar}><ArrowRight/>Ver ficha</Button>}>
    <GradeReprodutiva titulo="Resultado da reversão" icone={ClipboardCheck}>
      {resultado.alteracoes.map(({registro, depois}, i) =>
        <DadoReprodutivo key={i} rotulo={registro}>{depois}</DadoReprodutivo>)}
      <DadoReprodutivo inteiro rotulo="Motivo">{entrada.motivo}</DadoReprodutivo>
      <DadoReprodutivo inteiro rotulo="Justificativa">{entrada.justificativa}</DadoReprodutivo>
    </GradeReprodutiva>
    {resultado.efeitos.map((efeito, i) => <p className="repro-efeito" key={i}><Info aria-hidden size={16}/>{efeito}</p>)}
  </ModalRegistroReprodutivo>;
}
