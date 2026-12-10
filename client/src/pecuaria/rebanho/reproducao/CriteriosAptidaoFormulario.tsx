import { Checkbox } from "../../../components/ui/checkbox";
import { ParametroOpcional } from "../../../components/ParametroOpcional";
import { Input } from "../../../components/ui/input";
import type { GrupoCriteriosAptidao } from "./elegibilidade-api";
export const grupoCriteriosVazio = (): GrupoCriteriosAptidao => ({ idadeMinimaMeses: null, percentualPesoAdulto: null, pesoMinimoKg: null, eccMinimo: null, pesoAdultoReferenciaKg: null, validadePesoDias: null, precisaoPesoAceita: ["MEDIDO"], escalaEcc: null, validadeEccDias: null });
export function CriteriosAptidaoFormulario({ titulo, valor, onChange }: { titulo: string; valor: GrupoCriteriosAptidao; onChange: (v: GrupoCriteriosAptidao) => void }) {
  // Critério ligado e ainda vazio fica NaN: a validação nativa bloqueia o envio até preencher ou desligar.
  const prefixo = `criterio-${titulo.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[^a-z0-9]+/g, "-")}`;
  const campo = (id: "idadeMinimaMeses" | "percentualPesoAdulto" | "pesoMinimoKg", rotulo: string, unidade: string, max: number) => <ParametroOpcional key={id}
    id={`${prefixo}-${id}`} rotulo={rotulo} rotuloCampo={`${titulo}: ${rotulo}`} unidade={unidade} min={1} max={max} step={id === "idadeMinimaMeses" ? 1 : 0.1}
    ativo={valor[id] !== null} onAtivo={ligado => onChange({ ...valor, [id]: ligado ? Number.NaN : null })}
    valor={valor[id] === null || Number.isNaN(valor[id]) ? "" : String(valor[id])} onValor={texto => onChange({ ...valor, [id]: texto === "" ? Number.NaN : Number(texto) })} />;
  const usaPeso = valor.pesoMinimoKg !== null || valor.percentualPesoAdulto !== null;
  return <fieldset className="min-w-0"><legend className="mb-1 text-base font-semibold">{titulo}</legend>
    {campo("idadeMinimaMeses", "Idade mínima", "meses", 360)}
    {campo("percentualPesoAdulto", "Percentual do peso adulto", "%", 100)}
    {campo("pesoMinimoKg", "Peso absoluto", "kg", 2000)}
    {usaPeso && <details className="py-3" open><summary className="cursor-pointer font-medium">Referência e validade das evidências</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">
      {valor.percentualPesoAdulto !== null && <label>Peso adulto de referência (kg)<Input required type="number" min={1} max={2000} value={valor.pesoAdultoReferenciaKg ?? ""} onChange={e => onChange({ ...valor, pesoAdultoReferenciaKg: Number(e.target.value) })}/></label>}
      {usaPeso && <><label>Validade da pesagem (dias)<Input required type="number" min={0} max={2000} value={valor.validadePesoDias ?? ""} onChange={e => onChange({ ...valor, validadePesoDias: Number(e.target.value) })}/></label>
        <label className="flex min-h-6 items-center gap-2"><Checkbox checked={valor.precisaoPesoAceita.includes("ESTIMADO")} onCheckedChange={marcado => onChange({ ...valor, precisaoPesoAceita: marcado === true ? [...valor.precisaoPesoAceita, "ESTIMADO"] : valor.precisaoPesoAceita.filter(p => p !== "ESTIMADO") })}/>Aceitar peso estimado como evidência</label>
        <label className="flex min-h-6 items-center gap-2"><Checkbox checked={valor.precisaoPesoAceita.includes("INFORMADO")} onCheckedChange={marcado => onChange({ ...valor, precisaoPesoAceita: marcado === true ? [...valor.precisaoPesoAceita, "INFORMADO"] : valor.precisaoPesoAceita.filter(p => p !== "INFORMADO") })}/>Aceitar peso informado como evidência</label></>}
    </div></details>}
  </fieldset>;
}

export function ResumoCriteriosAptidao({ titulo, valor }: { titulo: string; valor: GrupoCriteriosAptidao }) {
  const linhas = [
    valor.idadeMinimaMeses !== null ? `Idade mínima: ${valor.idadeMinimaMeses} meses` : null,
    valor.percentualPesoAdulto !== null ? `${valor.percentualPesoAdulto}% do peso adulto de referência (${valor.pesoAdultoReferenciaKg} kg)` : null,
    valor.pesoMinimoKg !== null ? `Peso mínimo: ${valor.pesoMinimoKg} kg` : null,
    valor.percentualPesoAdulto !== null || valor.pesoMinimoKg !== null ? `Pesagem válida por ${valor.validadePesoDias} dias; precisão aceita: ${valor.precisaoPesoAceita.map(p => p === "MEDIDO" ? "medido" : p === "ESTIMADO" ? "estimado" : "informado").join(", ")}` : null,
  ].filter(Boolean);
  return <div><h4 className="font-semibold">{titulo}</h4>{linhas.length ? <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{linhas.map(l => <li key={l}>{l}</li>)}</ul> : <p className="text-sm">Nenhum critério adicional selecionado.</p>}</div>;
}
