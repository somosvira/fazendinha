import { ScanHeart } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { CampoFormulario, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { corrigirToqueAptidao } from "./elegibilidade-api";

export function RevisarToqueAptidao({ exameId, propriedadeId, onMudou, combinado = false, naFicha = false, identificacaoAnimal, dataExame, estadoAtual }: {
  identificacaoAnimal?: string; dataExame?: string; estadoAtual?: string;
  naFicha?: boolean; combinado?: boolean; exameId: string; propriedadeId: number; onMudou: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState("CORRIGIR");
  const [resultado, setResultado] = useState<"" | "APTO" | "NAO_APTO" | "INCONCLUSIVO">("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const formulario = useId();
  const chave = useRef<{ assinatura: string; chave: string } | null>(null);

  const anulando = acao === "ANULAR";
  const podeEnviar = motivo.trim().length >= 5 && (anulando || !!resultado);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || !podeEnviar) return;
    setOcupado(true);
    setErro("");
    const input = { propriedadeId, motivo: motivo.trim(), ...(anulando ? { anular: true } : { resultado: resultado || undefined }) };
    const assinatura = JSON.stringify(input);
    if (chave.current?.assinatura !== assinatura) chave.current = { assinatura, chave: crypto.randomUUID() };
    try {
      await corrigirToqueAptidao(exameId, { ...input, chave: chave.current.chave });
      setAberto(false);
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível revisar o exame.");
    } finally {
      setOcupado(false);
    }
  }

  return <>
    <Button type="button" variant="outline" aria-label="Revisar exame de aptidão" onClick={() => {
      setAcao("CORRIGIR");
      setResultado("");
      setMotivo("");
      setErro("");
      setAberto(true);
    }}>{naFicha ? "Revisar exame" : "Revisar exame de aptidão"}</Button>
    {aberto && <PainelCadastro aberto titulo="Revisar exame de aptidão" icon={ScanHeart} tom="violeta" camada="sobreDetalhe"
      subtitulo={identificacaoAnimal} onFechar={() => setAberto(false)} bloqueado={ocupado}
      alteracoesExternas={anulando || Boolean(resultado || motivo)}
      rodape={fechar => <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={fechar} disabled={ocupado}>Voltar</Button>
        <Button type="submit" form={formulario} variant={anulando ? "destructive" : "default"} disabled={ocupado || !podeEnviar}>
          {ocupado ? "Registrando…" : anulando ? "Anular exame" : "Confirmar revisão do exame"}
        </Button>
      </div>}>
      <form id={formulario} onSubmit={salvar} className="grid gap-4">
        {dataExame && <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
          <p className="font-semibold">Exame de {dataExame}</p>
          {estadoAtual && <p>Aptidão atual · {estadoAtual}</p>}
        </div>}
        <fieldset disabled={ocupado} className="grid gap-4 sm:grid-cols-2">
          {!combinado && <CampoFormulario id={formulario + "-acao"} rotulo="Revisão do toque">
            {props => <SelectCampo {...props} className="w-full" value={acao} onValueChange={setAcao}>
              <option value="CORRIGIR">Corrigir resultado</option><option value="ANULAR">Anular exame</option>
            </SelectCampo>}
          </CampoFormulario>}
          {acao === "CORRIGIR" && <CampoFormulario id={formulario + "-resultado"} rotulo="Resultado corrigido">
            {props => <SelectCampo {...props} className="w-full" required value={resultado} onValueChange={v => setResultado(v as typeof resultado)}>
              <option value="">Selecionar resultado</option><option value="APTO">Apta</option><option value="NAO_APTO">Não apta</option><option value="INCONCLUSIVO">Inconclusivo</option>
            </SelectCampo>}
          </CampoFormulario>}
        </fieldset>
        {anulando && <p className="rounded-lg border border-destructive/30 p-3 text-sm">O exame ficará anulado. O registro original continuará no histórico.</p>}
        <CampoFormulario id={formulario + "-motivo"} rotulo="Motivo da revisão" obrigatorio>
          {props => <Input {...props} disabled={ocupado} required minLength={5} maxLength={1000} value={motivo} onChange={e => setMotivo(e.target.value)}/>}
        </CampoFormulario>
        {erro && <p role="alert">{erro}</p>}
      </form>
    </PainelCadastro>}
  </>;
}
