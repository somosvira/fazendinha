import { ScanHeart } from "lucide-react";
import { DatePicker } from "../../../components/DatePicker";
import { PainelCadastro } from "../../../financeiro/PainelCadastro";
import { useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { getHojeISO } from "../../../lib/hoje";
import { registrarToqueAptidao } from "./elegibilidade-api";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
export function ToqueAptidaoFormulario({ animalId, propriedadeId, onMudou, emModal = false, aberto = false, onFechar }: { animalId: string; propriedadeId: number; onMudou: () => void; emModal?: boolean; aberto?: boolean; onFechar?: () => void }) {
  const [data, setData] = useState(getHojeISO);
  const [resultado, setResultado] = useState<"" | "APTO" | "NAO_APTO" | "INCONCLUSIVO">("");
  const [retorno, setRetorno] = useState("");
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const chave = useRef<{ assinatura: string; chave: string } | null>(null);
  const formulario = <form className="mt-4 space-y-3" onSubmit={async e => {
      e.preventDefault(); if (!resultado || ocupado) return;
      setOcupado(true); setErro(""); setMensagem("");
      const input = { animalId, propriedadeId, data, resultado, retornoEm: retorno || null, ...responsavelParaPayload(responsavel), observacao: observacao || null };
      const assinatura = JSON.stringify(input);
      if (chave.current?.assinatura !== assinatura) chave.current = { assinatura, chave: crypto.randomUUID() };
      try { await registrarToqueAptidao({ ...input, chave: chave.current.chave }); setMensagem("Exame registrado. A aptidão considera esta conclusão e as condições vigentes."); onMudou(); }
      catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar o exame."); }
      finally { setOcupado(false); }
    }}>
      <div className="grid gap-4 sm:grid-cols-2"><label>Data do exame<DatePicker required max={getHojeISO()} value={data} onChange={(valor) => setData(valor)} /></label>
        <label>Resultado do toque<SelectCampo value={resultado} onValueChange={v => setResultado(v as typeof resultado)} required><option value="">Selecionar resultado</option><option value="APTO">Apta</option><option value="NAO_APTO">Não apta</option><option value="INCONCLUSIVO">Inconclusivo</option></SelectCampo></label>
        <label>Retorno informado<DatePicker min={data} value={retorno} onChange={(valor) => setRetorno(valor)} /></label>
        <div className="sm:col-span-2"><CampoResponsavel id="toque-responsavel" rotulo="Responsável pelo toque" obrigatorio valor={responsavel} onChange={setResponsavel} /></div></div>
      <label className="block">Observações do toque<textarea className="mt-1 min-h-24 w-full rounded border bg-background p-3" maxLength={4000} value={observacao} onChange={e => setObservacao(e.target.value)}/></label>
      {erro && <p role="alert">{erro}</p>}{mensagem && <p role="status">{mensagem}</p>}
      <Button type="submit" disabled={ocupado || !resultado}>{ocupado ? "Registrando…" : "Registrar exame de aptidão"}</Button>
    </form>;
  return emModal ? <PainelCadastro icon={ScanHeart} rodape={null} aberto={aberto} titulo="Registrar toque de aptidão" onFechar={() => onFechar?.()} bloqueado={ocupado}>{formulario}</PainelCadastro> : <details className="border-t pt-4"><summary className="cursor-pointer font-semibold">Registrar toque de aptidão</summary>{formulario}</details>;
}
