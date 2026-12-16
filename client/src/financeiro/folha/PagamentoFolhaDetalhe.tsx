import { Button } from "@/components/ui/button";
import { navegarPara } from "../../router";
import { brl, CabecalhoTabela, dataBR, Pill, TabelaFinanceira } from "../financeiro-ui";
import { FORMAS_PAGAMENTO } from "../lib/parceiros";
import type { DetalhePagamentoFolha } from "./api";
import { abrirLink, competenciaPorExtenso } from "./ui";

export function PagamentoFolhaDetalhe({ pagamento, propriedadeId, mostrarConta, mostrarBanco, podeVerFolha }: {
  pagamento: DetalhePagamentoFolha;
  propriedadeId?: number;
  mostrarConta: boolean;
  mostrarBanco: boolean;
  podeVerFolha: boolean;
}) {
  const params = new URLSearchParams({ competencia: pagamento.competencia });
  if (propriedadeId != null) params.set("propriedadeId", String(propriedadeId));
  if (pagamento.compromissoId) params.set("compromissoId", pagamento.compromissoId);
  const destino = `/financeiro/gastos-recorrentes?${params}`;
  const debitos = new Map(pagamento.debitos.map(debito => [debito.transacaoId, debito]));
  const origem = (debito: DetalhePagamentoFolha["debitos"][number]) => (mostrarConta && debito.contaNome) || (mostrarBanco && debito.bancoReferencia) || "—";
  const rotuloDebito = (debito: DetalhePagamentoFolha["debitos"][number]) => debito.seq == null ? "Débito" : `Débito #${debito.seq}`;

  return <section className="fin-operacao-secao min-w-0 lg:col-span-2">
    <CabecalhoTabela titulo="Pagamento de folha salarial" descricao={competenciaPorExtenso(pagamento.competencia)} acao={podeVerFolha &&
      <Button asChild variant="outline"><a href={destino} onClick={e => abrirLink(e, () => navegarPara(destino))}>Ver folha</a></Button>} />
    <TabelaFinanceira compacta rotulo="Baixas por funcionário" itens={pagamento.baixas} chaveDe={b => `${b.itemId}:${b.transacaoId}`}
      colunas={[
        { chave: "funcionario", titulo: "Funcionário", principal: true, larguraFlexivel: true, larguraMinima: 150, celula: b => <strong>{b.nome}</strong> },
        { chave: "valor", titulo: "Valor baixado", alinhamento: "direita", larguraMinima: 125, celula: b => brl(b.valor) },
        { chave: "debito", titulo: "Débito e origem", larguraMinima: 170, celula: b => {
          const debito = debitos.get(b.transacaoId);
          return debito ? <div>
            <strong>{rotuloDebito(debito)}</strong>
            <p className="text-xs text-muted-foreground">{dataBR(debito.data)} · {origem(debito)}</p>
          </div> : "—";
        } },
        { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 120, celula: b => <Pill tone={b.ativo ? "green" : "neutral"}>
          {b.ativo ? (b.conciliado ? "Conciliada" : "Registrada") : (b.conciliado ? "Desvinculada" : "Estornada")}
        </Pill> },
      ]} />
    <h3 className="mb-2 mt-4 text-sm font-semibold">Débitos vinculados</h3>
    <TabelaFinanceira compacta rotulo="Débitos vinculados" itens={pagamento.debitos} chaveDe={d => d.transacaoId}
      colunas={[
        { chave: "debito", titulo: "Débito", principal: true, larguraMinima: 110, celula: d => <strong>{rotuloDebito(d)}</strong> },
        { chave: "data", titulo: "Data do pagamento", larguraMinima: 140, celula: d => dataBR(d.data) },
        { chave: "origem", titulo: "Origem", larguraFlexivel: true, larguraMinima: 140, celula: origem },
        { chave: "forma", titulo: "Forma de pagamento", larguraMinima: 130, celula: d => d.formaPagamento ? FORMAS_PAGAMENTO[d.formaPagamento] ?? d.formaPagamento : "—" },
        { chave: "valor", titulo: "Valor vinculado", alinhamento: "direita", larguraMinima: 115, celula: d => brl(d.valor) },
        { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 115, celula: d => <Pill tone={d.ativo ? "green" : "neutral"}>
          {d.ativo ? (d.conciliado ? "Conciliado" : "Registrado") : (d.conciliado ? "Desvinculado" : "Estornado")}
        </Pill> },
      ]} />
  </section>;
}
