import { SELECT } from "./CamposOperacao";
import { SelectCampo } from "./SelectCampo";

export function CampoBancoReferencia({ bancos, valor, onChange, disabled, id, rotuloValorIndisponivel, idAviso, invalido }: {
  bancos: string[]; valor: string; onChange: (valor: string) => void; disabled?: boolean;
  id?: string; rotuloValorIndisponivel?: string; idAviso?: string; invalido?: boolean;
}) {
  return <label className="text-sm font-medium">Banco (opcional)
    <SelectCampo id={id} aria-label="Banco (opcional)" aria-describedby={idAviso} aria-invalid={invalido || undefined} className={SELECT} value={valor} onValueChange={onChange} disabled={disabled}>
      <option value="">Nenhum informado</option>
      {valor && rotuloValorIndisponivel && !bancos.includes(valor) && <option value={valor} disabled>{rotuloValorIndisponivel}</option>}
      {bancos.map(banco => <option key={banco} value={banco}>{banco}</option>)}
    </SelectCampo>
  </label>;
}
