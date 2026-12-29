import { Suspense, type ReactNode } from "react";
import { Esqueleto } from "./Esqueleto";
import { LimiteCarregamentoArea } from "./LimiteCarregamentoArea";
import { Skeleton } from "./ui/skeleton";

// A consulta e os dados em texto continuam disponíveis mesmo se o módulo do
// gráfico demorar ou falhar. Reserve só a altura do desenho, sem outro cartão.
export function GraficoSobDemanda({ altura, children }: { altura: number; children: ReactNode }) {
  return (
    <LimiteCarregamentoArea contexto="grafico" aviso={
      <p role="status" className="p-3 text-sm text-muted-foreground">Não foi possível carregar o gráfico. Recarregue a página para tentar novamente.</p>
    }>
      <Suspense fallback={
        <Esqueleto label="Carregando gráfico"><Skeleton className="w-full" style={{ height: altura }} /></Esqueleto>
      }>
        {children}
      </Suspense>
    </LimiteCarregamentoArea>
  );
}
