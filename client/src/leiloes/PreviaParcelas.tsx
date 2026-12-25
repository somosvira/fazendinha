import { brl } from "../financeiro/financeiro-ui";
import { somarDiasCorridos, somarMeses, type GrupoParcelas } from "./lib/parcelas";

type Props = {
  calculo: { nota: number; comissao: number; parcelas: number; lanceCentavos: number; nossas: number[] };
  pagamento: { comissaoVencimento: string; primeiroVencimento: string; frequencia: "MENSAL" | "SEMANAL" };
  nossaTotal: number;
  grupos?: GrupoParcelas[];
};

const dataBR = (iso: string) => iso ? iso.split("-").reverse().join("/") : "—";

function vencimentos(inicio: string, quantidade: number, frequencia?: "MENSAL" | "SEMANAL") {
  if (!frequencia || quantidade <= 1) return dataBR(inicio);
  const ultimo = frequencia === "MENSAL"
    ? somarMeses(inicio, quantidade - 1)
    : somarDiasCorridos(inicio, (quantidade - 1) * 7);
  return dataBR(inicio) + " a " + dataBR(ultimo);
}

function faixa(valores: number[], repetido: boolean) {
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  return min === max ? brl(min / 100) + (repetido ? " cada" : "") : brl(min / 100) + " a " + brl(max / 100);
}

export function PreviaParcelas({ calculo, pagamento, nossaTotal, grupos }: Props) {
  const { comissao, nossas, nota, lanceCentavos, parcelas } = calculo;
  let inicio = comissao > 0 ? 1 : 0;
  const linhas = grupos ?? [{ quantidade: parcelas, vencimento: pagamento.primeiroVencimento, mensal: false }];
  return <>
    {!grupos && <p className="mt-3 text-sm text-ink-3">Cada parcela da nota é dividida pelos mesmos percentuais. Os valores a pagar são os da coluna <strong>Nossa parte</strong>.</p>}
    <div className="lei-rolagem-parcelas">
      <table className="lei-parcelas mt-3" aria-label={grupos ? "Parcelas por grupo" : "Parcelas"}>
        <thead><tr><th>{grupos ? "Grupo" : "Parcela"}</th><th>Vencimento</th><th className="text-right">Na nota</th><th className="text-right">Nossa parte</th></tr></thead>
        <tbody>
          {comissao > 0 && <tr>
            <td>Comissão do leiloeiro</td><td>{dataBR(pagamento.comissaoVencimento)}</td>
            <td className="text-right">{brl(comissao / 100)}</td>
            <td className="text-right font-semibold">{brl(nossas[0] / 100)}</td>
          </tr>}
          {linhas.map(({ quantidade, vencimento, mensal }, indice) => {
            const parte = nossas.slice(inicio, inicio + quantidade);
            inicio += quantidade;
            const frequencia = grupos ? (mensal ? "MENSAL" : undefined) : pagamento.frequencia;
            const titulo = grupos ? quantidade + " × " + (mensal ? "mensais" : "na mesma data")
              : quantidade > 1 ? "Parcelas 1 a " + quantidade : "Parcela única";
            return <tr key={indice}>
              <td>{titulo}</td><td>{vencimentos(vencimento, quantidade, frequencia)}</td>
              <td className="text-right">{brl(lanceCentavos / 100)}{quantidade > 1 ? " cada" : ""}</td>
              <td className="text-right font-semibold">{faixa(parte, !!grupos && quantidade > 1)}</td>
            </tr>;
          })}
          <tr className="lei-total"><td>Total</td><td />
            <td className="text-right">{brl(nota / 100)}</td>
            <td className="text-right">{brl(nossaTotal / 100)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </>;
}
