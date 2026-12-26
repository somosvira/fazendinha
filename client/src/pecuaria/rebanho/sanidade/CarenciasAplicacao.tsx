import { CampoFormulario, classeInput } from "@/financeiro/PainelCadastro";
import { SelectCampo } from "@/financeiro/SelectCampo";
import type { EstadoPrazo } from "./api";

type Carencia = {
  estado: EstadoPrazo;
  setEstado: (estado: EstadoPrazo) => void;
  prazo: string;
  setPrazo: (prazo: string) => void;
};

type Props = {
  coletivo: boolean;
  erros: Record<string, string>;
  leite: Carencia;
  carne: Carencia;
  motivoCarne: string;
  setMotivoCarne: (motivo: string) => void;
};

const ajuda = "Informe o prazo em horas. Use zero para registrar que não há carência. Se desconhecer o prazo, escolha “Não informado”.";

export function CarenciasAplicacao({ coletivo, erros, leite, carne, motivoCarne, setMotivoCarne }: Props) {
  const campos = <>
    {[leite, carne].map((campo, indice) => {
      const estadoId = `san-estado-${indice}`;
      const prazoId = `san-prazo-${indice}`;
      const destino = indice === 0 ? "Leite" : "Abate/carne";
      const rotulo = coletivo ? (indice === 0 ? "Carência leite" : "Carência carne") : destino;
      return <section key={destino} className={coletivo ? "san-carencia-aplicacao" : "grid gap-3"}>
        <CampoFormulario id={estadoId} erro={erros[estadoId]} rotulo={rotulo} ajuda={ajuda}>
          {p => <SelectCampo {...p} value={campo.estado} onValueChange={v => campo.setEstado(v as EstadoPrazo)} className={classeInput}>
            <option value="NAO_INFORMADO">{coletivo ? "Não informada" : "Não informado"}</option>
            <option value="INFORMADO">{coletivo ? "Informada" : "Prazo informado"}</option>
            <option value="NAO_APLICAVEL">Não se aplica — confirmado por mim</option>
          </SelectCampo>}
        </CampoFormulario>
        {campo.estado === "INFORMADO" && <CampoFormulario id={prazoId} erro={erros[prazoId]} rotulo={coletivo ? "Horas" : "Prazo em horas"} obrigatorio>
          {p => <input {...p} aria-label={coletivo ? `Horas de carência para ${destino.toLowerCase()}` : p["aria-label"]} required type="number" min="0" step="1"
            value={campo.prazo} onChange={e => campo.setPrazo(e.target.value)} className={classeInput} />}
        </CampoFormulario>}
      </section>;
    })}
    {carne.estado === "NAO_APLICAVEL" && <CampoFormulario id="san-motivo-carne" erro={erros["san-motivo-carne"]}
      rotulo="Justificativa de não aplicabilidade para abate/carne" obrigatorio>
      {p => <textarea {...p} required value={motivoCarne} onChange={e => setMotivoCarne(e.target.value)} className={classeInput} />}
    </CampoFormulario>}
  </>;
  return coletivo ? campos : <fieldset className="grid gap-4 rounded-lg border border-border p-3">
    <legend className="px-1 font-semibold">Carência</legend>
    {campos}
  </fieldset>;
}
