import { useId, type ReactNode } from "react";

type Props<T extends string> = {
  rotulo: string;
  valor: string | null | undefined;
  opcoes: ReadonlyArray<readonly [T, string]>;
  onChange: (valor: T) => void;
  obrigatorio?: boolean;
  destacarRotulo?: boolean;
  somenteLeitura?: boolean;
  aparencia?: "continua" | "avaliacao";
  children?: ReactNode;
};

/** O nome pertence à instância. Duas crias no mesmo formulário têm escolhas independentes. */
export function Segmentado<T extends string>({
  rotulo, valor, opcoes, onChange, obrigatorio = false, destacarRotulo = false,
  somenteLeitura = false, aparencia = "continua", children,
}: Props<T>) {
  const nome = useId();
  const avaliacao = aparencia === "avaliacao";
  return <fieldset disabled={somenteLeitura} className={avaliacao ? "repro-avaliacao-resultado" : "grid min-w-0 text-sm"}>
    <legend className={avaliacao ? undefined : destacarRotulo ? "font-semibold" : "font-medium"}>
      {rotulo}{obrigatorio && <span aria-hidden="true"> *</span>}
    </legend>
    <div className={avaliacao ? "repro-avaliacao-opcoes" : "flex min-h-[var(--campo-altura)] w-full overflow-hidden rounded-[var(--radius-btn)] border border-border"}>
      {opcoes.map(([v, texto]) => <label key={v} className={avaliacao ? undefined : "relative flex min-w-0 flex-auto cursor-pointer items-center justify-center border-r border-border px-2 py-1.5 text-center last:border-r-0 has-[:checked]:bg-[var(--primary)] has-[:checked]:text-[var(--primary-foreground)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-2px] has-[:focus-visible]:outline-ink"}>
        <input className={avaliacao ? undefined : "sr-only"} type="radio" name={nome} value={v}
          required={obrigatorio} checked={valor === v} onChange={() => onChange(v)} />
        {texto}
      </label>)}
    </div>
    {children}
  </fieldset>;
}
