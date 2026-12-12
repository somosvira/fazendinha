import { useEffect, useRef, useState, type ReactNode } from "react";
import { equivalenciaProduto, nomeEmbalagem, quantidadePrincipal, usaEmbalagemPrincipal } from "./unidadesProduto";
import { avaliarReposicaoEstoque, formatarQuantidadeReposicao } from "./reposicao";
import { AjudaCampo } from "@/components/Dica";
import { ArrowUpFromLine } from "lucide-react";
import { brl, hoje, Panel, Pill } from "../financeiro/financeiro-ui";
import { OrigemCampo, type CampoHerdavel } from "../financeiro/FormProduto";
import { apresentacaoProduto, embalagemDoItem } from "./embalagem";
import { EquivalenciaSaldo } from "./EquivalenciaSaldo";
import { iconeDoProduto } from "./iconeProduto";
import { listarMovimentosProduto, type MovimentoDTO, type ProdutoEstoqueDTO } from "./api";
import { formatarQuantidade } from "./historicoProduto";
import { GeneticaProdutoEstoque } from "./GeneticaProdutoEstoque";
import { podeAcessarArea } from "./navegacao";
import { HistoricoProdutoEstoque } from "./HistoricoProdutoEstoque";

const DIAS_CONSUMO = 30;

type Contexto = { saidasPeriodo: number | null };

function diasAtras(dias: number) {
  const [a, m, d] = hoje().split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d - dias));
  return data.toISOString().slice(0, 10);
}
const valido = (m: MovimentoDTO) => m.status === "CONFIRMADO" && !m.reversaoDeId;

/** Ficha do produto numa página: saldo e consumo, cadastro, genética, validades (via `validades`) e movimentações. */
export function ResumoProdutoEstoque({ produto, unidade, tituloSaldo, escopo, revisao, podeEditar, restaurando, onRestaurar, validades, onAbrirMovimento, nomeSitio, mostrarSitio, sitioMovimentos, partidaId = "", onLimparLote, onMovimentosCarregados }: {
  produto: ProdutoEstoqueDTO; unidade: string; tituloSaldo: string; escopo: number | undefined; revisao: number; podeEditar: boolean; restaurando: boolean;
  onRestaurar: (campo: CampoHerdavel) => void; validades?: ReactNode; onAbrirMovimento: (m: MovimentoDTO) => void;
  nomeSitio: (id?: number | null) => string; mostrarSitio: boolean;
  /** Sítio da barra lateral: as movimentações seguem esse recorte mesmo quando o saldo é da fazenda. */
  sitioMovimentos: number | undefined; partidaId?: string; onLimparLote?: () => void; onMovimentosCarregados?: () => void;
}) {
  const movimentosRef = useRef<HTMLElement>(null);
  // Vindo de "Ver movimentações" de uma validade, leva a pessoa direto à tabela filtrada.
  useEffect(() => { if (partidaId) movimentosRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }); }, [partidaId]);
  const [contexto, setContexto] = useState<Contexto | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true; setFalhou(false);
    const base = { propriedadeId: escopo, pagina: 1 };
    Promise.all([
      listarMovimentosProduto(produto.id, { ...base, porPagina: 100, tipo: "SAIDA", de: diasAtras(DIAS_CONSUMO) }),
    ]).then(([periodo]) => {
      if (!vivo) return;
      // Com mais saídas do que cabem numa página, a soma ficaria parcial: melhor não estimar.
      const saidasPeriodo = periodo.total > periodo.itens.length ? null : periodo.itens.filter(valido).reduce((s, m) => s + Math.abs(Number(m.quantidade)), 0);
      setContexto({ saidasPeriodo });
    }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [produto.id, escopo, revisao]);

  const saldo = Number(produto.saldo);
  const embalagem = embalagemDoItem(produto, produto.unidade);
  const fatorCaixa = produto.controlePorCaixa ? produto.fatorCaixa : null;
  const plural = nomeEmbalagem(produto, 2);
  const tituloDisponivel = usaEmbalagemPrincipal(produto) ? plural[0].toUpperCase() + plural.slice(1) + " disponíveis" : "Disponível";
  function equivalencia(valor: number) {
    const texto = produto.permiteFracionamento && equivalenciaProduto(produto, valor);
    return texto ? <small>{texto}</small> : null;
  }
  const semAbertura = produto.controlePorCaixa && produto.temMovimentacao === false;
  const quantidadeNaUnidade = (valor: number | string) => `${formatarQuantidade(valor)} ${unidade}`;
  const limites = { ...produto, minimoEstoque: produto.minimoEstoque == null ? null : Number(produto.minimoEstoque), avisoReposicao: produto.avisoReposicao == null ? null : Number(produto.avisoReposicao) };
  const reposicao = produto.servico ? null : avaliarReposicaoEstoque(limites, saldo, produto.temMovimentacao ?? false);
  const IconeProduto = iconeDoProduto(produto);
  const ritmo = contexto?.saidasPeriodo;
  const duracao = ritmo && ritmo > 0 && saldo > 0 ? Math.round(saldo / (ritmo / DIAS_CONSUMO)) : null;
  const campos: [CampoHerdavel | null, string, string | null | undefined][] = [
    [null, "Categoria", produto.categoria?.nome ?? produto.categoriaNome ?? "Sem categoria"],
    ["apresentacao", "Apresentação", apresentacaoProduto(produto)],
    ["fabricante", "Fabricante", produto.fabricante?.nome],
    ["classificacaoTecnica", "Classificação técnica", produto.classificacaoTecnica?.nome],
  ];
  const doCatalogo = !!produto.produtoCatalogoId;
  const dadosSaldo = <>
            {limites.minimoEstoque != null && <div><dt>Estoque mínimo{fatorCaixa != null && <AjudaCampo rotulo="Detalhes do estoque mínimo" texto={`Limite de ${quantidadeNaUnidade(limites.minimoEstoque)}. A reposição fica prioritária quando o saldo chega a esse limite ou fica abaixo dele.`} />}</dt><dd>{formatarQuantidadeReposicao(limites.minimoEstoque, limites)}{equivalencia(limites.minimoEstoque)}</dd></div>}
            {limites.avisoReposicao != null && <div><dt>Aviso de reposição{fatorCaixa != null && <AjudaCampo rotulo="Detalhes do aviso de reposição" texto={`A faixa de aviso vai até ${quantidadeNaUnidade(limites.avisoReposicao)}.`} />}</dt><dd>Até {formatarQuantidadeReposicao(limites.avisoReposicao, limites)}{equivalencia(limites.avisoReposicao)}</dd></div>}
            {produto.custoMedio != null && <><div><dt>Valor em estoque</dt><dd>{brl(produto.valor ?? 0)}</dd></div><div><dt>Custo médio</dt><dd>{brl(produto.custoMedio)}<small>por {unidade}</small></dd></div></>}
  </>;

  return <>
  <div className="produto-ficha-grade">
    <div className="produto-ficha-coluna">
      <Panel className="overflow-hidden">
        <div className="estoque-secao-cabecalho estoque-ficha-saldo-cabecalho flex-wrap">
          <div className="estoque-ficha-saldo-titulo"><span className="fin-section-icon"><IconeProduto aria-hidden="true" /></span><h2 className="h2">{tituloSaldo}</h2></div>
          {reposicao ? <span className="ml-auto"><Pill tone={reposicao.situacao === "proximo" ? "amber" : "red"}>{reposicao.rotulo}</Pill></span>
            : produto.controlePorCaixa && produto.temMovimentacao && limites.minimoEstoque != null && <span className="ml-auto"><Pill tone="green">Acima do mínimo</Pill></span>}
        </div>
        <dl className={fatorCaixa == null ? "estoque-ficha-resumo" : "estoque-ficha-resumo estoque-ficha-resumo-caixas"}>
          {fatorCaixa == null ? <div data-ancora="saldo">
            <dt>Disponível</dt>
            <dd>
              <span className="estoque-ficha-saldo tabular-nums">{quantidadeNaUnidade(saldo)}</span>
              <EquivalenciaSaldo saldo={saldo} embalagem={embalagem} className="produto-ficha-equivalencia" tamanhoIcone={16} />
            </dd>
          </div> : <div data-ancora="saldo">
            <dt>{tituloDisponivel}
              {!semAbertura && !produto.unidadeContagem && produto.unidade !== "CX" && produto.unidade !== "SC" && <AjudaCampo rotulo={plural === "caixas" ? "Detalhes das caixas disponíveis" : "Detalhes do saldo disponível"}
                texto={`Saldo de ${quantidadeNaUnidade(saldo)}. Cada ${nomeEmbalagem(produto)} contém ${quantidadeNaUnidade(fatorCaixa)}.`} />}
            </dt>
            <dd className="estoque-ficha-saldo">{semAbertura ? "Sem saldo inicial" : quantidadePrincipal(produto, saldo)}{!semAbertura && equivalencia(saldo)}</dd>
          </div>}
          {dadosSaldo}
        </dl>
        {!produto.servico && <div className="produto-ficha-consumo" aria-label="Consumo recente">
          <span className="produto-ficha-consumo-icone"><ArrowUpFromLine aria-hidden="true" /></span>
          <div className="produto-ficha-consumo-saida">
            {ritmo == null ? <span className="produto-ficha-consumo-rotulo">{contexto || falhou ? "Consumo indisponível" : "Calculando consumo…"}</span>
              : <><strong className="tabular-nums">{quantidadePrincipal(produto, ritmo)}</strong><span className="produto-ficha-consumo-rotulo">{quantidadePrincipal(produto, ritmo).startsWith("1 ") ? "saiu" : "saíram"} nos últimos {DIAS_CONSUMO} dias</span></>}
          </div>
          {ritmo != null && <div className="produto-ficha-consumo-duracao">
            <strong>{ritmo === 0 ? "Sem consumo" : duracao == null ? "Saldo esgotado" : duracao > 365 ? "Mais de um ano" : `${duracao.toLocaleString("pt-BR")} ${duracao === 1 ? "dia" : "dias"}`}</strong>
            <span className="produto-ficha-consumo-rotulo">{ritmo === 0 ? `nos últimos ${DIAS_CONSUMO} dias` : duracao == null ? "para este ritmo" : "de estoque no ritmo atual"}
              {duracao != null && <AjudaCampo rotulo="Como é calculada a duração do estoque"
                texto={`Dividimos o saldo atual pela média diária de saídas. A média é o total de saídas confirmadas no período de ${DIAS_CONSUMO} dias dividido por ${DIAS_CONSUMO}.`} />}
            </span>
          </div>}
        </div>}
      </Panel>

    </div>

    <div className="produto-ficha-coluna">
      <Panel className="overflow-hidden">
        <section aria-labelledby="ficha-cadastro">
          <div className="produto-ficha-secao-titulo"><h2 id="ficha-cadastro" className="h2">Cadastro</h2>{doCatalogo && <Pill>Do catálogo</Pill>}</div>
          <dl className="produto-ficha-cadastro">
            {doCatalogo && <div className="min-w-0"><dt>Nome</dt><dd className="break-words font-medium">{produto.nome}</dd><dd className="mt-1"><OrigemCampo campo="nome" origem={produto.origemCampos?.nome ?? "fazenda"} ocupado={restaurando} somenteLeitura={!podeEditar} onRestaurar={onRestaurar} /></dd></div>}
            {campos.map(([campo, rotulo, valor]) => <div key={rotulo} className="min-w-0">
              <dt>{rotulo}</dt><dd className="break-words font-medium">{valor || "Não informado"}</dd>
              {doCatalogo && campo && <dd className="mt-1"><OrigemCampo campo={campo} origem={campo === "apresentacao" && produto.embalagemPropria ? "fazenda" : produto.origemCampos?.[campo] ?? "fazenda"} ocupado={restaurando} somenteLeitura={!podeEditar} onRestaurar={onRestaurar} /></dd>}
            </div>)}
            {doCatalogo && <div className="min-w-0"><dt>Princípios ativos</dt><dd className="break-words font-medium">{produto.principiosAtivos?.length ? produto.principiosAtivos.map((p) => p.nome).join(", ") : "Nenhum informado no catálogo"}</dd></div>}
          </dl>
        </section>
      </Panel>

    </div>
  </div>
  {produto.materialGeneticoId && produto.genetica && podeAcessarArea("pecuaria") && <GeneticaProdutoEstoque genetica={produto.genetica} />}
  {validades}
  <section ref={movimentosRef} className="produto-ficha-movimentacoes mt-5 scroll-mt-4" aria-labelledby="ficha-movimentacoes"><Panel className="overflow-hidden">
    <div className="produto-ficha-secao-titulo"><h2 id="ficha-movimentacoes" className="h2">Movimentações</h2></div>
    <HistoricoProdutoEstoque produto={produto} unidade={unidade} propriedadeId={sitioMovimentos} partidaId={partidaId} onLimparLote={onLimparLote} mostrarSitio={mostrarSitio} nomeSitio={nomeSitio} onAbrirMovimento={onAbrirMovimento} porPaginaInicial={15} revisao={revisao} onCarregado={onMovimentosCarregados} rotulo="Movimentações do produto" />
  </Panel></section>
  </>;
}
