import { Button } from "@/components/ui/button";
import type { useContasParaLiquidacao } from "./useConfiguracaoLiquidacao";

export function EstadoConsultaContas({ consulta, disabled }: {
  consulta: ReturnType<typeof useContasParaLiquidacao>;
  disabled?: boolean;
}) {
  if (consulta.carregando) return <p role="status" className="mt-2 text-sm text-ink-3">Carregando contas financeiras…</p>;
  if (!consulta.erro) return null;
  return <div className="mt-2 space-y-2">
    <p role="alert" className="text-sm text-destructive">{consulta.erro}</p>
    <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={consulta.recarregar}>Recarregar contas</Button>
  </div>;
}
