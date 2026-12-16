import { LinkInterno } from "@/components/LinkInterno";
import { Panel, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { consumoDasDietas, hrefProdutoEstoque, nomeEstoqueDoIngrediente, type CoberturaLote } from "./coberturaEstoque";
import { custoTexto } from "./componentes";
import { quantidadeNutricional, un } from "./quantidades";
import { ICONES_TABELA } from "../../../components/iconesTabela";

const qtd = (n: number) => quantidadeNutricional(String(Math.round(n * 1000) / 1000));
type Item = ReturnType<typeof consumoDasDietas>["itens"][number];
/** Quanto de cada produto as dietas vigentes consomem por dia, somando os lotes de animais, e a projeção do mês. */
export function ConsumoDietas({ cobertura, verValores, sitios }: { cobertura: Map<string, CoberturaLote>; verValores: boolean; sitios: Map<number, string> }) {
  const { itens } = consumoDasDietas(cobertura);
  if (!itens.length) return null;
  const variosSitios = new Set(itens.map(i => i.propriedadeId)).size > 1;
  const custoMes = itens.reduce((s, i) => s + (i.custoMes ?? 0), 0);
  return <Panel>
    <div className="dietas-lista-cabecalho consumo-cabecalho">
      <h2>Consumo das dietas</h2>
      {verValores && custoMes > 0 && itens.length > 1 && <p className="consumo-custo-previsto"><span>Custo previsto no mês</span><strong>{custoTexto(custoMes.toFixed(2))}</strong></p>}
    </div>
    {<TabelaFinanceira icone={ICONES_TABELA.consumo} rotulo="Consumo diário das dietas vigentes" itens={itens} chaveDe={i => i.chaveEstoque} colunas={[
      { chave: "produto", titulo: "Ingrediente", principal: true, celula: (i: Item) => <>
        {i.origemLeite === "DO_SITIO" ? <strong>{nomeEstoqueDoIngrediente(i)}</strong>
          : <LinkInterno area="estoque" href={hrefProdutoEstoque(i.produtoId)}>{i.nome}</LinkInterno>}
        {i.propriedadeId == null ? <p className="nutricao-secundario">Estoque da fazenda</p>
          : (variosSitios || i.origemLeite) && <p className="nutricao-secundario">{sitios.get(i.propriedadeId)}</p>}
        {i.origemLeite === "DO_SITIO" && <ul className="nutricao-secundario" aria-label="Produtos nas receitas">
          {i.produtos.map(p => <li key={p.produtoId}><LinkInterno area="estoque" href={hrefProdutoEstoque(p.produtoId)}>{p.nome}</LinkInterno> · {qtd(p.consumoProdutoDia)} {un(i.unidade)}/dia</li>)}
        </ul>}
      </> },
      { chave: "dia", titulo: "Por dia", alinhamento: "direita", celula: (i: Item) => `${qtd(i.consumoEstoqueDia)} ${un(i.unidade)}` },
      { chave: "mes", titulo: "Previsto no mês", alinhamento: "direita", celula: (i: Item) => `${qtd(i.mesPrevisto)} ${un(i.unidade)}` },
      { chave: "saldo", titulo: "Saldo", alinhamento: "direita", celula: (i: Item) => i.saldo == null ? <span className="nutricao-secundario">Disponibilidade não apurada</span> : <><span className={i.saldo < i.mesPrevisto ? "nutricao-alerta-texto" : undefined}>{qtd(i.saldo)} {un(i.unidade)}</span>{i.origemLeite === "DE_OUTRO_SITIO" && <p className="nutricao-secundario">Sem origem V5 no sítio</p>}</> },
      ...(verValores ? [
        { chave: "custoDia", titulo: "Custo por dia", alinhamento: "direita" as const, celula: (i: Item) => i.custoDia == null ? <span className="nutricao-secundario">Sem custo no estoque</span> : custoTexto(i.custoDia.toFixed(2)) },
        { chave: "custoMes", titulo: "Custo no mês", alinhamento: "direita" as const, celula: (i: Item) => i.custoMes == null ? <span className="nutricao-secundario">—</span> : custoTexto(i.custoMes.toFixed(2)) },
      ] : []),
    ]} />}
  </Panel>;
}
