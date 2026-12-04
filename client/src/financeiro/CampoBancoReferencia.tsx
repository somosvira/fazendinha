import { SELECT } from "./CamposOperacao";
import { SelectCampo } from "./SelectCampo";

export function CampoBancoReferencia({ bancos, valor, onChange, disabled }: {
  bancos: string[]; valor: string; onChange: (valor: string) => void; disabled?: boolean;
}) {
  return <label className="text-sm font-medium">Banco (opcional)
    <SelectCampo aria-label="Banco (opcional)" className={SELECT} value={valor} onValueChange={onChange} disabled={disabled}>
      <option value="">Nenhum informado</option>
      {bancos.map(banco => <option key={banco} value={banco}>{banco}</option>)}
    </SelectCampo>
  </label>;
}
