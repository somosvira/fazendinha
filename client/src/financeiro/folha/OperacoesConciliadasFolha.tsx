import { getUsuario } from "../../lib/auth";
import { podeAcessarTab } from "../../navegacaoAuth";
import { LinkOperacaoFinanceira } from "../LinkOperacaoFinanceira";
import { brl } from "../financeiro-ui";
import { type OperacaoConciliadaFolha } from "../novo-api";

export function OperacoesConciliadasFolha({ itens, origem, propriedadeId, retorno }: {
  itens?: OperacaoConciliadaFolha[];
  origem?: string;
  propriedadeId?: number;
  retorno?: string;
}) {
  const vinculadas = itens?.filter(op => op.id !== origem);
  if (!vinculadas?.length) return null;

  const usuario = getUsuario();
  if (usuario && (!podeAcessarTab(usuario, "lancar") || (!usuario.dono && (!usuario.flags.includes("verValores") || !usuario.flags.includes("verSalarios"))))) return null;

  return <span className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
    <span>Conciliada com folha</span>
    {vinculadas.map(op => <span key={op.id}>
      <LinkOperacaoFinanceira id={op.id} numero={op.numero} propriedadeId={propriedadeId} retorno={retorno} /> · {brl(op.valor)}
    </span>)}
  </span>;
}
