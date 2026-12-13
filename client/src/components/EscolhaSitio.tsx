import { Check, House } from "lucide-react";
import { useId } from "react";

type SitioEscolha = { id: number; nome: string; principal?: boolean };

/**
 * Escolha do sítio de um registro novo quando a tela está em "Todos os sítios".
 * Um card por sítio, com área de toque inteira; escolher já avança para o formulário.
 */
export function EscolhaSitio({ pergunta, sitios, onEscolher }: {
  pergunta: string;
  sitios: SitioEscolha[];
  onEscolher: (id: number) => void;
}) {
  const tituloId = useId();
  return (
    <section aria-labelledby={tituloId} className="grid gap-3">
      <h3 id={tituloId} className="text-base font-semibold text-ink">
        {pergunta} <span aria-hidden className="text-destructive">*</span>
      </h3>
      <ul role="list" className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
        {sitios.map((s) => (
          <li key={s.id} className="flex">
            <button
              type="button"
              onClick={() => onEscolher(s.id)}
              className="group relative flex aspect-[5/4] w-full flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary hover:bg-[var(--bg-card-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-[var(--bg-card-2)] text-ink-3 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <House size={20} />
              </span>
              <span aria-hidden className="absolute right-3 top-3 grid size-5 place-items-center rounded-full border border-border text-transparent transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
                <Check size={12} strokeWidth={3} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-semibold leading-snug text-ink">{s.nome}</span>
                {s.principal && <span className="text-sm text-ink-3">Principal</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
