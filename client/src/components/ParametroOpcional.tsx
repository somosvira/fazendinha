// Parâmetro opcional de configuração (#413): um toggle decide se o critério vale; ligado, o campo e a
// unidade aparecem ao lado; desligado, a linha diz "Não aplicado" e nenhum valor é enviado.
// Ligado e vazio é inválido: a validação nativa do formulário bloqueia o envio e a linha explica.
import { useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { ConfirmacaoCiencia } from "./ConfirmacaoCiencia";

export function ParametroOpcional({
  id, rotulo, ativo, onAtivo, valor, onValor, unidade, min, max, step = 1, ajuda, rotuloCampo, disabled = false,
}: {
  id: string;
  rotulo: string;
  ativo: boolean;
  onAtivo: (ativo: boolean) => void;
  /** Valor digitado ("" quando vazio). */
  valor: string;
  onValor: (valor: string) => void;
  /** Unidade mostrada ao lado do campo: "meses", "%", "kg", "dias". */
  unidade: string;
  min?: number;
  max?: number;
  step?: number;
  ajuda?: string;
  /** Nome acessível do campo; o padrão é o rótulo do parâmetro. */
  rotuloCampo?: string;
  disabled?: boolean;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const [invalido, setInvalido] = useState(false);
  const ligadoAgora = useRef(false);
  useEffect(() => {
    if (ativo && ligadoAgora.current) campo.current?.focus();
    ligadoAgora.current = false;
    if (!ativo) setInvalido(false);
  }, [ativo]);

  const idErro = `${id}-erro`;
  const idAjuda = `${id}-ajuda`;
  const descritoPor = [invalido && idErro, ajuda && idAjuda].filter(Boolean).join(" ") || undefined;
  return <div data-slot="parametro-opcional" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border py-2.5 last:border-b-0">
    <ConfirmacaoCiencia id={id} className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]" controla={ativo ? id + "-valor" : undefined} centralizado checked={ativo} disabled={disabled} onChange={(ligado) => { ligadoAgora.current = ligado; onAtivo(ligado); }}>
      <span className="font-semibold">{rotulo}</span>
    </ConfirmacaoCiencia>
    {ativo
      ? <span className={`flex h-10 w-40 max-w-full items-stretch overflow-hidden rounded-md border bg-card focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[var(--pos)] ${invalido ? "border-destructive" : "border-[var(--control,var(--border))]"}`}>
        <input ref={campo} id={`${id}-valor`} type="number" inputMode="decimal" required min={min} max={max} step={step} disabled={disabled}
          aria-label={rotuloCampo ?? rotulo} aria-invalid={invalido || undefined} aria-describedby={descritoPor}
          className="w-full min-w-0 bg-transparent px-2.5 text-sm outline-none" value={valor}
          onChange={(e) => { onValor(e.target.value); if (invalido && e.target.validity.valid) setInvalido(false); }}
          // A validação nativa leva o foco ao primeiro campo inválido do formulário; a linha explica o que falta.
          onInvalid={() => setInvalido(true)} />
        <span aria-hidden="true" className="flex items-center whitespace-nowrap border-l border-border bg-muted px-2.5 text-xs text-ink-3">{unidade}</span>
      </span>
      : <span className="text-right text-sm text-ink-3">Não aplicado</span>}
    {ajuda && <p id={idAjuda} className="basis-full pl-14 text-xs text-ink-3">{ajuda}</p>}
    {invalido && <p id={idErro} role="alert" className="basis-full flex items-start gap-1.5 pl-14 text-xs text-destructive"><CircleAlert size={14} className="mt-px shrink-0" aria-hidden />{valor === "" ? `Informe ${rotulo.toLocaleLowerCase("pt-BR")} ou desligue o critério.` : `Use um valor${min !== undefined ? ` a partir de ${min}` : ""}${max !== undefined ? ` até ${max}` : ""} ${unidade}.`}</p>}
  </div>;
}
