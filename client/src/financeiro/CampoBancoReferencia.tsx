import { SELECT } from "./CamposOperacao";
import { SelectCampo } from "./SelectCampo";

export function CampoBancoReferencia({ bancos, valor, onChange, disabled, id, rotuloValorIndisponivel, idAviso, invalido }: {
  bancos: string[]; valor: string; onChange: (valor: string) => void; disabled?: boolean;
  id?: string; rotuloValorIndisponivel?: string; idAviso?: string; invalido?: boolean;
}) {
  const indisponivel = !!valor && !bancos.includes(valor);
  const rotuloIndisponivel = rotuloValorIndisponivel ?? `${valor} (indisponível)`;
  return <label className="text-sm font-medium">Banco (opcional)
    <SelectCampo id={id} aria-label="Banco (opcional)" aria-describedby={idAviso} aria-invalid={(invalido ?? indisponivel) || undefined} className={SELECT} value={valor} onValueChange={onChange} disabled={disabled}>
      <option value="">Nenhum informado</option>
      {indisponivel && <option value={valor} disabled>{rotuloIndisponivel}</option>}
      {bancos.map(banco => <option key={banco} value={banco}>{banco}</option>)}
    </SelectCampo>
  </label>;
}
