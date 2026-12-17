import { SelectCampo } from "@/financeiro/SelectCampo";
import { rotuloAptidao, rotuloPapelReprodutivo } from "../lib/rotulos";
import { Target } from "lucide-react";
// Sheet "Mudar finalidade" (finalidade + papel reprodutivo; no banco, FinalidadeAnimal) — POST /pecuaria/rebanho/animais/:id/destino.

import { type FormEvent, useRef, useState } from "react";
import { mudarDestinoAnimal, RebanhoApiError } from "../api";
import type { AnimalFicha, Aptidao, PapelReprodutivo } from "../types";
import { Button, ErrorBox, hoje } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { DatePicker } from "../../../components/DatePicker";

export function FormDestino({ animal, onSalvo, onFechar }: {
  animal: AnimalFicha;
  onSalvo: (atualizado: AnimalFicha) => Promise<void> | void;
  onFechar: () => void;
}) {
  const [aptidao, setAptidao] = useState<Aptidao>(animal.aptidao ?? "LEITE");
  const [papelReprodutivo, setPapelReprodutivo] = useState<PapelReprodutivo | "">(animal.papelReprodutivo ?? "");
  const [dataInicial] = useState(hoje);
  const [data, setData] = useState(dataInicial);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [erroData, setErroData] = useState<string | undefined>();
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (emCurso.current) return;
    emCurso.current = true; setSalvando(true); setErroGeral(null); setErroData(undefined);
    try {
      const atualizado = await mudarDestinoAnimal(animal.id, { aptidao, ...(papelReprodutivo ? { papelReprodutivo } : {}), data });
      await onSalvo(atualizado);
    } catch (falha) {
      if (falha instanceof RebanhoApiError && falha.campo === "data") setErroData(falha.message);
      else setErroGeral(falha instanceof RebanhoApiError ? falha.message : falha instanceof Error ? falha.message : String(falha));
    } finally { emCurso.current = false; setSalvando(false); }
  };

  const formId = "form-destino-animal";
  return <PainelCadastro alteracoesExternas={data !== dataInicial || aptidao !== (animal.aptidao ?? "LEITE") || papelReprodutivo !== (animal.papelReprodutivo ?? "")}
    icon={Target} compacto aberto titulo="Mudar finalidade" subtitulo={[animal.brinco, animal.nome].filter(Boolean).join(" · ")} bloqueado={salvando} onFechar={() => { if (!salvando) onFechar(); }}
    rodape={fechar => <div className="flex flex-wrap justify-end gap-2"><Button secondary type="button" disabled={salvando} onClick={fechar}>Cancelar</Button><Button type="submit" form={formId} disabled={salvando}>{salvando ? "Salvando…" : "Salvar finalidade"}</Button></div>}>
    <form data-pec-formulario  id={formId} onSubmit={submeter} noValidate className="grid gap-4">
      <ErrorBox erro={erroGeral} />
      <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
        <strong className="block">Finalidade atual</strong>{animal.aptidao ? rotuloAptidao(animal.aptidao) : "Não informada"}
        {animal.sexo === "F" && <span className="block">Papel reprodutivo · {animal.papelReprodutivoEstado === "CONFLITO" ? "Evidências conflitantes" : animal.papelReprodutivo ? rotuloPapelReprodutivo(animal.papelReprodutivo) : "Não informado"}</span>}
      </p>
      <CampoFormulario id="destino-aptidao" rotulo="Finalidade" obrigatorio>{(p) => <SelectCampo {...p} required value={aptidao} onValueChange={(valorSelecionado) => setAptidao(valorSelecionado as Aptidao)} className={classeInput}><option value="LEITE">Leite</option><option value="CORTE">Corte</option><option value="REPRODUCAO">Reprodução</option></SelectCampo>}</CampoFormulario>
      {animal.sexo === "F" && <CampoFormulario id="destino-papel" rotulo="Papel reprodutivo">{(p) => <SelectCampo {...p} value={papelReprodutivo} onValueChange={(valorSelecionado) => setPapelReprodutivo(valorSelecionado as PapelReprodutivo)} className={classeInput}><option value="">Manter papel atual / não informado</option><option value="NENHUM">Nenhum</option><option value="RECEPTORA">Receptora</option><option value="DOADORA">Doadora</option></SelectCampo>}</CampoFormulario>}
      <CampoFormulario id="destino-data" rotulo="Data da mudança" obrigatorio erro={erroData}>{(p) => <DatePicker {...p} required max={hoje()} value={data} onChange={setData} className="mt-1.5" />}</CampoFormulario>
    </form>
  </PainelCadastro>;
}
