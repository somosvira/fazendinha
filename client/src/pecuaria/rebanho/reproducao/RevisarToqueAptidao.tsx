import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { CampoFormulario } from "../../../financeiro/PainelCadastro";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { corrigirToqueAptidao } from "./elegibilidade-api";

export function RevisarToqueAptidao({ exameId, propriedadeId, onMudou, combinado = false, naFicha = false }: {
  naFicha?: boolean; combinado?: boolean; exameId: string; propriedadeId: number; onMudou: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState("CORRIGIR");
  const [resultado, setResultado] = useState<"APTO" | "NAO_APTO" | "INCONCLUSIVO">("INCONCLUSIVO");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const formulario = useId();
  const chave = useRef<{ assinatura: string; chave: string } | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || motivo.trim().length < 5) return;
    setOcupado(true);
    setErro("");
    const input = { propriedadeId, motivo: motivo.trim(), ...(acao === "ANULAR" ? { anular: true } : { resultado }) };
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
      setResultado("INCONCLUSIVO");
      setMotivo("");
      setErro("");
      setAberto(true);
    }}>{naFicha ? "Revisar exame" : "Revisar exame de aptidão"}</Button>
    {aberto && <DialogFinanceiro titulo="Revisar exame de aptidão" onClose={() => { if (!ocupado) setAberto(false); }}
      rodape={<div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={() => setAberto(false)}>Cancelar</Button>
        <Button type="submit" form={formulario} disabled={ocupado || motivo.trim().length < 5}>
          {ocupado ? "Registrando…" : "Confirmar revisão do exame"}
        </Button>
      </div>}>
      <form id={formulario} onSubmit={salvar} className="grid gap-4 p-5">
        <p className="text-sm text-muted-foreground">A revisão fica no histórico do exame.{combinado && " O diagnóstico de gestação e seus vínculos são preservados."}</p>
        <fieldset disabled={ocupado} className="grid gap-4 sm:grid-cols-2">
          {!combinado && <CampoFormulario id={formulario + "-acao"} rotulo="Revisão do toque">
            {props => <SelectCampo {...props} value={acao} onValueChange={setAcao}>
              <option value="CORRIGIR">Corrigir resultado</option><option value="ANULAR">Anular exame</option>
            </SelectCampo>}
          </CampoFormulario>}
          {acao === "CORRIGIR" && <CampoFormulario id={formulario + "-resultado"} rotulo="Resultado corrigido">
            {props => <SelectCampo {...props} value={resultado} onValueChange={v => setResultado(v as typeof resultado)}>
              <option value="APTO">Apta</option><option value="NAO_APTO">Não apta</option><option value="INCONCLUSIVO">Inconclusivo</option>
            </SelectCampo>}
          </CampoFormulario>}
        </fieldset>
        <CampoFormulario id={formulario + "-motivo"} rotulo="Motivo da revisão" obrigatorio>
          {props => <Input {...props} disabled={ocupado} required minLength={5} maxLength={1000} value={motivo} onChange={e => setMotivo(e.target.value)}/>}
        </CampoFormulario>
        {erro && <p role="alert">{erro}</p>}
      </form>
    </DialogFinanceiro>}
  </>;
}
