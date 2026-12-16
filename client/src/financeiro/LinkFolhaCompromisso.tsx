import { Button } from "@/components/ui/button";
import { navegarPara } from "../router";
import type { Compromisso } from "./novo-api";

type ReferenciaFolha = Pick<Compromisso, "id" | "folhaParcela" | "itemFolha" | "propriedadeId">;

export function LinkFolhaCompromisso({ compromisso, item, rotulo = "Ver folha", pagar = false }: {
  compromisso?: ReferenciaFolha;
  item?: NonNullable<Compromisso["itemFolha"]>;
  rotulo?: string;
  pagar?: boolean;
}) {
  const folha = compromisso?.itemFolha?.folha ?? item?.folha;
  const competencia = compromisso?.folhaParcela?.competencia ?? folha?.competencia;
  if (!competencia) return null;
  const busca = new URLSearchParams({ aba: "folha", competencia: competencia.slice(0, 7) });
  const propriedadeId = compromisso?.propriedadeId ?? folha?.propriedadeId;
  if (propriedadeId != null) busca.set("propriedadeId", String(propriedadeId));
  if (compromisso) busca.set("compromissoId", compromisso.id);
  if (pagar) busca.set("pagar", "todos");
  const href = "/financeiro/gastos-recorrentes?" + busca;
  return <Button variant="outline" asChild>
    <a href={href} onClick={event => {
      event.stopPropagation();
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navegarPara(href);
    }}>{rotulo}</a>
  </Button>;
}
