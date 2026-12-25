import { Button } from "../ui/button";
import type { ItemStatus, Marcacao } from "./api";
import { ITENS_TEXTO } from "./catalogo";
import { SituacaoTag } from "./SituacaoTag";

const formatarData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export function ItensConfiguracao({ itens, sitio, salvando, abrir, marcar, opcionais = false }: {
  itens: ItemStatus[];
  sitio: number | null;
  salvando: boolean;
  abrir: (item: ItemStatus) => void;
  marcar: (marcacao: Marcacao) => Promise<void>;
  opcionais?: boolean;
}) {
  if (!itens.length) return null;
  const linha = (item: ItemStatus) => {
    const texto = ITENS_TEXTO[item.id];
    if (!texto) return null;
    const conferivel = item.situacao === "conferir" || item.situacao === "conferido";
    const destaque = item.situacao === "pendente";
    return <tr key={item.id}>
      <td>
        <div className="ci-item-nome">{texto.nome}</div>
        <div className="ci-item-porque">{texto.porque}</div>
        {texto.usadoEm && <div className="ci-item-usado">Usado em {texto.usadoEm.map((u, i) => <span key={u}>{i > 0 && (i === texto.usadoEm!.length - 1 ? " e " : ", ")}<b>{u}</b></span>)}.</div>}
      </td>
      <td className="ci-col-situacao">
        <SituacaoTag situacao={item.situacao} />
        {item.detalhe && <div className="ci-nota">{item.detalhe}</div>}
        {item.situacao === "conferido" && item.conferidoEm && <div className="ci-nota">Conferido{item.conferidoPor ? ` por ${item.conferidoPor}` : ""} em {formatarData(item.conferidoEm)}</div>}
      </td>
      <td className="ci-col-acoes">
        {item.situacao !== "nao_se_aplica" && <Button variant={destaque ? "default" : "secondary"} size="sm" onClick={() => abrir(item)}>{item.situacao === "configurado" || item.situacao === "conferido" ? "Revisar" : texto.acao}</Button>}
        {conferivel && <Button variant="ghost" size="sm" className="ci-acao-leve" disabled={salvando}
          onClick={() => void marcar({ tipo: "CONFERIDO", item: item.id, propriedadeId: sitio, marcado: item.situacao === "conferir" })}>
          {item.situacao === "conferir" ? "Marcar como conferido" : "Desfazer conferência"}
        </Button>}
      </td>
    </tr>;
  };

  return <>
    {opcionais && <h3 className="ci-secao">Opcional — pode deixar para depois</h3>}
    <table className="ci-tabela" aria-label={opcionais ? "Itens opcionais" : "Itens essenciais"}>
      {!opcionais && <thead><tr><th>O que configurar</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>}
      <tbody>{itens.map(linha)}</tbody>
    </table>
  </>;
}
