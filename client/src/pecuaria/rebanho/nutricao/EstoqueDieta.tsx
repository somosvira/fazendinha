import { useCallback } from "react";
import { LinkInterno } from "@/components/LinkInterno";
import { Panel, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { EsqueletoLista } from "../../../components/Esqueleto";
import { consultarVisaoNutricional, type ResumoNutricional } from "./api";
import { useConsulta } from "./consulta";
import { quantidadeNutricional, un } from "./quantidades";
import { consultarCobertura, DIAS_ATENCAO, hrefProdutoEstoque, textoCobertura, type CoberturaIngrediente } from "./coberturaEstoque";
import { formatarDataBR } from "../lib/rotulos";
import { ICONES_TABELA } from "../../../components/iconesTabela";

const qtd = (n: number) => quantidadeNutricional(String(Math.round(n * 1000) / 1000));

/** Ingredientes da dieta vigente com o saldo do sítio e por quantos dias ele cobre todos os lotes que usam o produto. */
export function EstoqueDieta({ resumo }: { resumo: ResumoNutricional }) {
  const consulta = useConsulta(useCallback(async () => {
    // A cobertura considera todos os lotes que usam o saldo do produto.
    const visao = await consultarVisaoNutricional();
    const doSitio = visao.lotes.filter(l => l.lote.propriedadeId === resumo.lote.propriedadeId);
    return (await consultarCobertura(doSitio.some(l => l.lote.id === resumo.lote.id) ? doSitio : [...doSitio, resumo], visao.lotes)).get(resumo.lote.id) ?? null;
  }, [resumo]));
  if (!resumo.vigente) return null;
  const c = consulta.dados;
  const temSaldoDaFazenda = c?.ingredientes.some(i => i.propriedadeId == null);
  const temLeiteLocal = c?.ingredientes.some(i => i.origemLeite);
  const primeiroLeiteElegivel = c?.ingredientes.find(i => i.origemLeite === "DO_SITIO");
  const saldoExibidoNoIngrediente = (i: CoberturaIngrediente) => i.origemLeite !== "DO_SITIO" || i === primeiroLeiteElegivel;
  const compartilhado = c?.ingredientes.some(i => i.consumoEstoqueDia > i.consumoLoteDia);
  return <Panel className="nutricao-estoque-dieta">
    <div className="nutricao-card-cabecalho">
      <div>
        <h2 className="h3">Estoque para esta dieta</h2>
        {c?.saldoNaoApurado && <p className="nutricao-secundario">Disponibilidade não apurada</p>}
        {c?.dias != null && <p><strong className={c.dias < DIAS_ATENCAO ? "nutricao-alerta-texto" : undefined}>
          {c.dias > 0 ? `Cobre ${textoCobertura(c.dias)}` : textoCobertura(c.dias)}
        </strong></p>}
      </div>
    </div>
    {consulta.carregando ? <div className="px-5 pb-5"><EsqueletoLista label="Carregando estoque da dieta" itens={3} /></div>
      : consulta.erro ? <p role="alert" className="nutricao-aviso mx-5 mb-5">{consulta.erro}</p>
      : !c?.ingredientes.length ? <p className="nutricao-nota px-5 pb-5">A receita não tem ingredientes cadastrados.</p>
      : <TabelaFinanceira icone={ICONES_TABELA.ingrediente} compacta rotulo="Estoque dos ingredientes da dieta" itens={c.ingredientes} chaveDe={i => i.produtoId} colunas={[
        { chave: "produto", titulo: "Ingrediente", principal: true, celula: (i: CoberturaIngrediente) => <LinkInterno area="estoque" href={hrefProdutoEstoque(i.produtoId)}>{i.nome}</LinkInterno> },
        { chave: "lote", titulo: "Consumo do lote", alinhamento: "direita", celula: (i: CoberturaIngrediente) => `${qtd(i.consumoLoteDia)} ${un(i.unidade)}/dia` },
        ...(compartilhado ? [{ chave: "sitio", titulo: "Todos os lotes", alinhamento: "direita" as const, celula: (i: CoberturaIngrediente) => saldoExibidoNoIngrediente(i) ? `${qtd(i.consumoEstoqueDia)} ${un(i.unidade)}/dia` : "—" }] : []),
        { chave: "saldo", titulo: temSaldoDaFazenda ? temLeiteLocal ? "Saldo disponível" : "Saldo da fazenda" : "Saldo no sítio", alinhamento: "direita", celula: (i: CoberturaIngrediente) => saldoExibidoNoIngrediente(i) ? <>{i.saldo == null ? "Não apurado" : `${qtd(i.saldo)} ${un(i.unidade)}`}{i.origemLeite === "DO_SITIO" ? <p className="nutricao-secundario">Leite elegível no sítio</p> : temLeiteLocal && temSaldoDaFazenda && !i.origemLeite && <p className="nutricao-secundario">Da fazenda</p>}</> : "—" },
        { chave: "dias", titulo: "Cobre", alinhamento: "direita", celula: (i: CoberturaIngrediente) => saldoExibidoNoIngrediente(i) ? <><span className={i.dias != null && i.dias < DIAS_ATENCAO ? "nutricao-alerta-texto" : undefined}>{i.origemLeite === "DE_OUTRO_SITIO" ? "Sem origem V5 no sítio" : textoCobertura(i.dias, i.saldo == null)}</span>{i.vencendo > 0 && <p className="nutricao-secundario nutricao-alerta-texto">{qtd(i.vencendo)} {un(i.unidade)} vencem antes do uso</p>}{i.proximaValidade && <p className="nutricao-secundario">Validade mais próxima {formatarDataBR(i.proximaValidade)}</p>}</> : "—" },
      ]} />}
  </Panel>;
}
