import { House } from "lucide-react";

/** Sítio onde o registro será gravado, fixo no topo do formulário quando a fazenda tem mais de um sítio. */
export function RegistrandoEm({ nome, testId, className = "" }: { nome: string; testId?: string; className?: string }) {
  return (
    <p data-testid={testId} className={`flex items-center gap-2 rounded-lg border border-primary/25 bg-[var(--bg-card-2)] px-3 py-2 text-sm text-ink-2 ${className}`}>
      <House size={16} className="shrink-0 text-primary" aria-hidden />
      <span>Registrando em <strong className="font-semibold text-ink">{nome}</strong></span>
    </p>
  );
}

/** Rótulo de confirmação com o sítio, para a pessoa ver onde grava no último clique. */
export function rotuloComSitio(rotulo: string, nomeSitio: string | null | undefined): string {
  return nomeSitio ? `${rotulo} · ${nomeSitio}` : rotulo;
}
