// Lista das versões de uma política reprodutiva, uma por linha, sem collapse (#413).
/** Versões registradas, uma por linha; a vigente marcada. */
export function VersoesPolitica({ titulo, versoes, vigenteId }: { titulo: string; versoes: { id: string; versao: number; vigenteDesde: string }[]; vigenteId?: string }) {
  return <section aria-label={titulo}>
    <h4 className="text-base font-semibold">{titulo}</h4>
    <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-card">
      {versoes.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
        <span>Versão {p.versao} · vigente desde {p.vigenteDesde.slice(0, 10).split("-").reverse().join("/")}</span>
        {p.id === vigenteId && <span className="rounded px-2 py-0.5 text-xs font-semibold bg-primary/10 text-primary">Vigente</span>}
      </li>)}
    </ul>
  </section>;
}
