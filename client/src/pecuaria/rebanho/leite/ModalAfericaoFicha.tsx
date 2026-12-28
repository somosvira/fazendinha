import { DatePicker } from "@/components/DatePicker";
import { ChartLine, Check, History, Milk } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { ModalTerrano, type ModalTerranoProps } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatBRDateISO } from "@/lib/hoje";
import { DadoReprodutivo, GradeReprodutiva } from "../reproducao/GradeReprodutiva";
import { hojeOperacional } from "./modelo";
import { LeiteApiError } from "./operacoes-api";
import {
  afericaoMedida, afericoesComparaveis, alterarAfericaoFicha, diferencaDias,
  litrosFicha, registrarAfericaoFicha, valorComSinal, variacaoAfericoes, type AfericaoFicha,
} from "./afericoes-ficha";

export function DialogoProducaoFicha({ retornoFoco, className, ...props }: ModalTerranoProps & { retornoFoco?: HTMLElement | null }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  return <ModalTerrano {...props} className={cn("ficha-producao-dialog", className)} refTitulo={titulo}
    onInteractOutside={evento => evento.preventDefault()}
    onOpenAutoFocus={evento => { evento.preventDefault(); titulo.current?.focus({ preventScroll: true }); }}
    onCloseAutoFocus={evento => {
      if (!retornoFoco?.isConnected) return;
      evento.preventDefault();
      requestAnimationFrame(() => retornoFoco.focus({ preventScroll: true }));
    }}
  />;
}

const estados = {
  MEDIDO: "Medida", PENDENTE: "Pendente", NAO_ORDENHADO: "Animal não ordenhado",
  EXCLUIDO: "Excluída", EM_REVISAO: "Em revisão",
};

export const estadoAfericaoFicha = (afericao: AfericaoFicha) => estados[afericao.estado];
const volumeAfericao = (afericao: AfericaoFicha) => afericao.litros === null ? "—" : `${litrosFicha(afericao.litros)} L`;

export function DetalheAfericaoFicha({ afericao, anterior, inicio, contexto, referencia, fechar, retornoFoco, alterada }: {
  afericao: AfericaoFicha; anterior?: AfericaoFicha; inicio?: string; contexto?: string; referencia?: string;
  fechar: () => void; retornoFoco?: HTMLElement | null; alterada: (afericao: AfericaoFicha) => void;
}) {
  const [acao, setAcao] = useState<"corrigir" | "excluir" | null>(null);
  const [volume, setVolume] = useState(afericao.litros === null ? "" : String(afericao.litros).replace(".", ","));
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviando = useRef(false);
  const formulario = useId();
  const comparavel = anterior && afericoesComparaveis(afericao, anterior);
  const podeAlterar = afericao.origem === "FICHA" && afericao.podeAlterar && afericao.versao !== null && afericao.estado !== "EXCLUIDO";
  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current || !podeAlterar || afericao.versao === null || !acao) return;
    const litros = lerVolume(volume);
    if (acao === "corrigir" && litros === null) { setErro("Informe o volume em litros, com até três casas decimais."); return; }
    if (motivo.trim().length < 5) { setErro("Informe um motivo com pelo menos cinco caracteres."); return; }
    enviando.current = true;
    setOcupado(true);
    setErro(null);
    try {
      const resultado = await alterarAfericaoFicha(afericao, {
        versaoEsperada: afericao.versao, motivo: motivo.trim(), ...(acao === "corrigir" && litros !== null ? { litros } : {}),
      });
      alterada(resultado);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível alterar a aferição.");
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  return <DialogoProducaoFicha titulo={acao === "corrigir" ? "Corrigir aferição" : acao === "excluir" ? "Anular aferição" : "Aferição individual"}
    etapa={acao ?? "detalhe"} contexto={contexto} icone={Milk} bloqueado={ocupado} onFechar={fechar}
    retornoFoco={retornoFoco} rodape={acao ? <>
      <Button variant="outline" disabled={ocupado} onClick={() => { setErro(null); setAcao(null); }}>Voltar</Button>
      <Button type="submit" form={formulario} variant={acao === "excluir" ? "destructive" : "default"} disabled={ocupado}>{acao === "corrigir" ? "Salvar correção" : "Confirmar anulação"}</Button>
    </> : <>
      <Button variant="outline" onClick={fechar}>Fechar</Button>
      {podeAlterar && <><Button variant="outline" onClick={() => setAcao("excluir")}>Anular aferição</Button><Button onClick={() => setAcao("corrigir")}>Corrigir aferição</Button></>}
    </>}>
    <GradeReprodutiva titulo="Dados da aferição" icone={Milk}>
      <DadoReprodutivo rotulo="Data da aferição" destaque>{formatBRDateISO(afericao.data)}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Volume medido" destaque>{volumeAfericao(afericao)}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Início da lactação">{inicio ? formatBRDateISO(inicio) : "Não informado"}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Dias em lactação">{afericao.del == null ? "Não informado" : `${afericao.del} dias`}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Origem">{afericao.origem === "FICHA" ? "Ficha do animal" : afericao.nomeOrdenha ?? "Controle individual"}</DadoReprodutivo>
      {referencia && <DadoReprodutivo rotulo="Referência da aferição">{referencia}</DadoReprodutivo>}
      {afericao.estado !== "MEDIDO" && <DadoReprodutivo rotulo="Situação">{estadoAfericaoFicha(afericao)}</DadoReprodutivo>}
    </GradeReprodutiva>
    {!acao && comparavel && <GradeReprodutiva titulo="Comparação na lactação" icone={ChartLine}>
      <DadoReprodutivo rotulo={`Aferição de ${formatBRDateISO(anterior.data)}`}>{volumeAfericao(anterior)}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Variação">{valorComSinal(variacaoAfericoes(afericao.litros!, anterior.litros!).diferenca)} L</DadoReprodutivo>
    </GradeReprodutiva>}
    {acao && <form id={formulario} onSubmit={salvar} className="ficha-producao-form">
      {acao === "corrigir" && <CampoVolume valor={volume} aoMudar={setVolume} />}
      <label>Motivo *<Input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={500} required /></label>
      {erro && <p role="alert" className="ficha-producao-erro">{erro}</p>}
    </form>}
  </DialogoProducaoFicha>;
}

function lerVolume(valor: string): number | null {
  const texto = valor.trim();
  return /^\d{1,7}([,.]\d{1,3})?$/.test(texto) ? Number(texto.replace(",", ".")) : null;
}

function CampoVolume({ valor, aoMudar, inputRef, invalido }: { valor: string; aoMudar: (valor: string) => void;
  inputRef?: React.Ref<HTMLInputElement>; invalido?: boolean }) {
  return <label>Volume medido *<span className="ficha-producao-unidade">
    <Input ref={inputRef} type="text" inputMode="decimal" autoComplete="off" placeholder="Informe os litros"
      value={valor} aria-invalid={invalido} required onChange={e => aoMudar(e.target.value)} />
    <span aria-hidden="true">L</span>
  </span></label>;
}

export function RegistrarAfericaoFicha({ animalId, propriedadeId, contexto, inicio, itens, fechar, retornoFoco, salvo }: {
  animalId: string; propriedadeId: number; contexto?: string; inicio: string; itens: AfericaoFicha[];
  fechar: () => void; retornoFoco?: HTMLElement | null; salvo: (afericao: AfericaoFicha) => void;
}) {
  const hoje = hojeOperacional();
  const [data, setData] = useState(hoje);
  const [volume, setVolume] = useState("");
  const [erro, setErro] = useState<{ mensagem: string; campo?: "data" | "volume" } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [duplicidade, setDuplicidade] = useState(false);
  const [confirmada, setConfirmada] = useState(false);
  const tentativa = useRef<{ dados: string; chave: string } | null>(null);
  const enviando = useRef(false);
  const campoVolume = useRef<HTMLInputElement>(null);
  const formulario = useId();
  const noDia = itens.filter(item => item.data === data && item.propriedadeId === propriedadeId && afericaoMedida(item));
  const dataValida = !!data && data >= inicio && data <= hoje;
  const avisarDuplicidade = dataValida && (duplicidade || noDia.length > 0);
  const anterior = dataValida ? itens.find(item => item.data < data && afericaoMedida(item)) : undefined;
  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current || (avisarDuplicidade && !confirmada)) return;
    if (!dataValida) {
      setErro({ mensagem: !data ? "Informe a data da aferição." : data > hoje ? "Escolha uma data até hoje." : `A lactação começou em ${formatBRDateISO(inicio)}.`, campo: "data" });
      document.getElementById(formulario + "-data")?.focus();
      return;
    }
    const litros = lerVolume(volume);
    if (litros === null) {
      setErro({ mensagem: "Informe o volume em litros, com até três casas decimais.", campo: "volume" });
      campoVolume.current?.focus();
      return;
    }
    const dados = `${data}:${litros}`;
    if (tentativa.current?.dados !== dados) tentativa.current = { dados, chave: crypto.randomUUID() };
    enviando.current = true;
    setOcupado(true);
    setErro(null);
    try {
      salvo(await registrarAfericaoFicha(animalId, propriedadeId, {
        data, litros, chaveIdempotencia: tentativa.current.chave, confirmarDuplicidade: confirmada || undefined,
      }));
    } catch (e) {
      if (e instanceof LeiteApiError && e.code === "AFERICAO_DUPLICADA") {
        setDuplicidade(true);
        setConfirmada(false);
      }
      setErro({ mensagem: e instanceof Error ? e.message : "Não foi possível gravar a aferição." });
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }
  return <DialogoProducaoFicha titulo="Registrar aferição" contexto={contexto} icone={Milk} bloqueado={ocupado}
    onFechar={fechar} retornoFoco={retornoFoco} rodape={<>
      <Button variant="outline" disabled={ocupado} onClick={fechar}>Cancelar</Button>
      <Button type="submit" form={formulario} disabled={ocupado || (avisarDuplicidade && !confirmada)}><Check aria-hidden="true"/>{ocupado ? "Salvando…" : "Salvar aferição"}</Button>
    </>}>
    <GradeReprodutiva titulo="Lactação" icone={Milk}>
      <DadoReprodutivo rotulo="Início">{formatBRDateISO(inicio)}</DadoReprodutivo>
      <DadoReprodutivo rotulo="DEL na data">{dataValida ? `${diferencaDias(inicio, data)} dias` : "—"}</DadoReprodutivo>
    </GradeReprodutiva>
    <form id={formulario} onSubmit={salvar} noValidate className="ficha-producao-form">
      <div className="ficha-producao-campos">
        <label>Data da aferição *<DatePicker abrirNoCampo id={formulario + "-data"} aria-label="Data da aferição" min={inicio} max={hoje} value={data} required aria-invalid={erro?.campo === "data"}
          onChange={valor => { setData(valor); setDuplicidade(false); setConfirmada(false); setErro(null); }}/></label>
        <CampoVolume valor={volume} aoMudar={valor => { setVolume(valor); setErro(null); }} inputRef={campoVolume} invalido={erro?.campo === "volume"}/>
      </div>
      {erro && <p role="alert" className="ficha-producao-erro">{erro.mensagem}</p>}
      {avisarDuplicidade ? <div className="ficha-producao-duplicidade">
        <strong>Já existe aferição em {formatBRDateISO(data)}</strong>
        <label><input type="checkbox" checked={confirmada} onChange={e => setConfirmada(e.target.checked)}/>Registrar outra aferição nesta data</label>
      </div> : anterior && <div className="ficha-producao-anterior">
        <History size={18} aria-hidden="true"/>Última aferição antes desta data <b>{formatBRDateISO(anterior.data)} · {volumeAfericao(anterior)}</b>
      </div>}
    </form>
  </DialogoProducaoFicha>;
}
