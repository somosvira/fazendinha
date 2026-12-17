import { ScanHeart } from "lucide-react";
import { DatePicker } from "../../../components/DatePicker";
import { PainelCadastro } from "../../../financeiro/PainelCadastro";
import { useId, useRef, useState } from "react";
import { Button } from "../../../components/ui/button";

import { getHojeISO } from "../../../lib/hoje";
import { registrarToqueAptidao } from "./elegibilidade-api";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
export function ToqueAptidaoFormulario({ animalId, propriedadeId, onMudou, identificacaoAnimal, emModal = false, aberto = false, onFechar }: { animalId: string; propriedadeId: number; onMudou: () => void; identificacaoAnimal?: string; emModal?: boolean; aberto?: boolean; onFechar?: () => void }) {
  const [dataInicial] = useState(getHojeISO);
  const [data, setData] = useState(dataInicial);
  const [resultado, setResultado] = useState<"" | "APTO" | "NAO_APTO" | "INCONCLUSIVO">("");
  const [retorno, setRetorno] = useState("");
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const chave = useRef<{ assinatura: string; chave: string } | null>(null);
  const formId = useId();
  const envio = <Button type="submit" form={formId} disabled={ocupado || !resultado}>{ocupado ? "Registrando…" : "Registrar exame de aptidão"}</Button>;
  const formulario = <form id={formId} className="grid gap-4" onSubmit={async e => {
      e.preventDefault(); if (!resultado || ocupado) return;
      setOcupado(true); setErro(""); setMensagem("");
      const input = { animalId, propriedadeId, data, resultado, retornoEm: retorno || null, ...responsavelParaPayload(responsavel), observacao: observacao || null };
      const assinatura = JSON.stringify(input);
      if (chave.current?.assinatura !== assinatura) chave.current = { assinatura, chave: crypto.randomUUID() };
      try { await registrarToqueAptidao({ ...input, chave: chave.current.chave }); setMensagem("Exame registrado. A aptidão considera esta conclusão e as condições vigentes."); onMudou(); }
      catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar o exame."); }
      finally { setOcupado(false); }
    }}>
      <div className="grid gap-4 min-[640px]:grid-cols-2">
        <label className="text-sm font-medium">Data do exame<DatePicker required max={getHojeISO()} value={data} onChange={setData} /></label>
        <CampoResponsavel classeInput="w-full" id={formId + "-responsavel"} rotulo="Responsável pelo toque" obrigatorio valor={responsavel} onChange={setResponsavel} />
      </div>
      <fieldset disabled={ocupado}>
        <legend className="mb-2 text-sm font-medium">Resultado do toque <span aria-hidden="true">*</span></legend>
        <div className="grid grid-cols-1 gap-2 min-[540px]:grid-cols-3">
          {([["APTO", "Apta"], ["NAO_APTO", "Não apta"], ["INCONCLUSIVO", "Inconclusivo"]] as const).map(([valor, rotulo]) =>
            <label key={valor} className="flex min-h-11 items-center gap-2 rounded-lg border border-border p-2.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
              <input type="radio" name={formId + "-resultado"} value={valor} checked={resultado === valor} required onChange={() => setResultado(valor)} />{rotulo}
            </label>)}
        </div>
      </fieldset>
      <label className="text-sm font-medium">Retorno informado<DatePicker min={data} value={retorno} onChange={setRetorno} /></label>
      <label className="block text-sm font-medium">Observações do toque<textarea className="mt-1 min-h-24 w-full rounded border bg-background p-3" maxLength={4000} value={observacao} onChange={e => setObservacao(e.target.value)}/></label>
      {erro && <p role="alert">{erro}</p>}{mensagem && <p role="status">{mensagem}</p>}
      {!emModal && envio}
    </form>;
  return emModal ? <PainelCadastro icon={ScanHeart} tom="violeta" camada="sobreDetalhe" subtitulo={identificacaoAnimal} rodape={fechar => <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={fechar} disabled={ocupado}>{identificacaoAnimal ? "Voltar" : "Cancelar"}</Button>{envio}</div>} aberto={aberto} titulo="Registrar exame de aptidão" onFechar={() => onFechar?.()} bloqueado={ocupado} alteracoesExternas={Boolean(data !== dataInicial || resultado || retorno || observacao || responsavel !== RESPONSAVEL_VAZIO)}>{formulario}</PainelCadastro> : <details className="border-t pt-4"><summary className="cursor-pointer font-semibold">Registrar toque de aptidão</summary>{formulario}</details>;
}
