import { Landmark } from "lucide-react";

export function InstituicaoFinanceira({ nome, detalhe }: { nome?: string | null; detalhe?: string }) {
  if (!nome) return <>—</>;
  return <span className="fin-instituicao inline-flex min-w-0 items-center gap-2">
    <span className={`inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 ${detalhe ? "min-h-10 w-10 self-stretch" : "size-8"}`} aria-hidden="true">
      <Landmark size={detalhe ? 20 : 16} />
    </span>
    <span className="grid min-w-0 gap-0.5 break-words">
      <span>{nome}</span>
      {detalhe && <span className="text-xs text-ink-3">{detalhe}</span>}
    </span>
  </span>;
}
