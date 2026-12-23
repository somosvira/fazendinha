import { useEffect, useRef, type ReactNode } from "react";
import { equivalenciaProduto, fatorEmbalagem, nomeEmbalagem, quantidadePrincipal, usaEmbalagemPrincipal } from "./unidadesProduto";
import { avaliarReposicaoEstoque, avaliarReposicaoPorSitio, detalhesDisponibilidadeEstoque, formatarQuantidadeReposicao } from "./reposicao";
import { AjudaCampo } from "@/components/Dica";
import { ArrowUpFromLine } from "lucide-react";
import { brl, Panel, Pill } from "../financeiro/financeiro-ui";
import { OrigemCampo, type CampoHerdavel } from "../financeiro/FormProduto";
import { apresentacaoProduto, embalagemDoItem } from "./embalagem";
import { EquivalenciaSaldo } from "./EquivalenciaSaldo";
import { iconeDoProduto } from "./iconeProduto";
import type { MovimentoDTO, ProdutoEstoqueDTO } from "./api";
import { formatarQuantidade, moedaCusto } from "./historicoProduto";
import { GeneticaProdutoEstoque } from "./GeneticaProdutoEstoque";
import { podeAcessarArea } from "./navegacao";
import { HistoricoProdutoEstoque } from "./HistoricoProdutoEstoque";

const DIAS_CONSUMO = 30;

/** Ficha do produto numa página: saldo e consumo, cadastro, genética, validades (via `validades`) e movimentações. */
export function ResumoProdutoEstoque({ produto, unidade, tituloSaldo, revisao, podeEditar, restaurando, onRestaurar, validades, onAbrirMovimento, nomeSitio, mostrarSitio, sitioMovimentos, partidaId = "", onLimparLote, onMovimentosCarregados }: {
  produto: ProdutoEstoqueDTO; unidade: string; tituloSaldo: string; revisao: number; podeEditar: boolean; restaurando: boolean;
  onRestaurar: (campo: CampoHerdavel) => void; validades?: ReactNode; onAbrirMovimento: (m: MovimentoDTO) => void;
  nomeSitio: (id?: number | null) => string; mostrarSitio: boolean;
  /** Sítio da barra lateral: as movimentações seguem esse recorte mesmo quando o saldo é da fazenda. */
  sitioMovimentos: number | undefined; partidaId?: string; onLimparLote?: () => void; onMovimentosCarregados?: () => void;
}) {
  const movimentosRef = useRef<HTMLElement>(null);
  // Vindo de "Ver movimentações" de uma validade, leva a pessoa direto à tabela filtrada.
  useEffect(() => { if (partidaId) movimentosRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }); }, [partidaId]);
  const saldos = { ...produto, saldo: Number(produto.saldo) };
  const saldo = produto.saldoDisponivel ?? saldos.saldo;
  const detalhesSaldo = detalhesDisponibilidadeEstoque(produto, saldos);
  const embalagem = embalagemDoItem(produto, produto.unidade);
  const fatorCaixa = produto.controlePorCaixa ? produto.fatorCaixa : null;
  const plural = nomeEmbalagem(produto, 2);
  const custoPorEmbalagem = usaEmbalagemPrincipal(produto) && fatorEmbalagem(produto) > 1;
  const tituloDisponivel = usaEmbalagemPrincipal(produto) ? plural[0].toUpperCase() + plural.slice(1) + " disponíveis" : "Disponível";
  function equivalencia(valor: number) {
    const texto = produto.permiteFracionamento && equivalenciaProduto(produto, valor);
    return texto ? <small>{texto}</small> : null;
  }
  const semAbertura = !produto.servico && produto.temMovimentacao === false;
  const quantidadeNaUnidade = (valor: number | string) => `${formatarQuantidade(valor)} ${unidade}`;
  const limites = { ...produto, minimoEstoque: produto.minimoEstoque == null ? null : Number(produto.minimoEstoque), avisoReposicao: produto.avisoReposicao == null ? null : Number(produto.avisoReposicao) };
  const porSitio = produto.porSitioReposicao && avaliarReposicaoPorSitio(limites, produto.porSitioReposicao);
  const sitiosParaRepor = porSitio?.filter(sitio => sitio.situacao !== "proximo").length ?? 0;
  const sitiosNaFaixa = (porSitio?.length ?? 0) - sitiosParaRepor;
  const reposicao = produto.servico || porSitio ? null : avaliarReposicaoEstoque(limites, saldos, produto.temMovimentacao ?? false);
  const aviso = produto.servico ? null
    : sitiosParaRepor ? { rotulo: sitiosParaRepor === 1 ? "1 sítio precisa repor" : `${sitiosParaRepor} sítios precisam repor`, tone: "red" as const }
    : sitiosNaFaixa ? { rotulo: sitiosNaFaixa === 1 ? "1 sítio na faixa de aviso" : `${sitiosNaFaixa} sítios na faixa de aviso`, tone: "amber" as const }
    : reposicao ? { rotulo: reposicao.rotulo, tone: reposicao.situacao === "proximo" ? "amber" as const : "red" as const }
    : produto.controlePorCaixa && produto.temMovimentacao && limites.minimoEstoque != null
      ? { rotulo: "Acima do mínimo", tone: "green" as const } : null;
  const IconeProduto = iconeDoProduto(produto);
  const ritmo = produto.consumoOperacional30Dias;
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
            {produto.custoMedio != null && <><div><dt>Valor em estoque</dt><dd>{brl(produto.valor ?? 0)}</dd></div><div><dt>Custo médio</dt><dd>{moedaCusto.format(custoPorEmbalagem ? Number(produto.custoMedio) * fatorEmbalagem(produto) : Number(produto.custoMedio))}<small className="estoque-custo-unidade">por {custoPorEmbalagem ? nomeEmbalagem(produto, 1) : produto.unidadeContagem || unidade}</small></dd></div></>}
  </>;

  return <>
  <div className="produto-ficha-grade">
    <div className="produto-ficha-coluna">
      <Panel className="overflow-hidden">
        <div className="estoque-secao-cabecalho estoque-ficha-saldo-cabecalho flex-wrap">
          <div className="estoque-ficha-saldo-titulo"><span className="fin-section-icon"><IconeProduto aria-hidden="true" /></span><h2 className="h2">{tituloSaldo}</h2></div>
          {aviso && <span className="ml-auto"><Pill tone={aviso.tone}>{aviso.rotulo}</Pill></span>}
        </div>
        <dl className={fatorCaixa == null ? "estoque-ficha-resumo" : "estoque-ficha-resumo estoque-ficha-resumo-caixas"}>
          {fatorCaixa == null ? <div data-ancora="saldo">
            <dt>Disponível</dt>
            <dd>
              <span className="estoque-ficha-saldo tabular-nums">{semAbertura ? "Sem entrada" : quantidadeNaUnidade(saldo)}</span>
              {!semAbertura && <EquivalenciaSaldo saldo={saldo} embalagem={embalagem} className="produto-ficha-equivalencia" tamanhoIcone={16} />}
              {detalhesSaldo.map(detalhe => <small key={detalhe}>{detalhe}</small>)}
            </dd>
          </div> : <div data-ancora="saldo">
            <dt>{tituloDisponivel}
              {!semAbertura && !produto.unidadeContagem && produto.unidade !== "CX" && produto.unidade !== "SC" && <AjudaCampo rotulo={plural === "caixas" ? "Detalhes das caixas disponíveis" : "Detalhes do saldo disponível"}
                texto={`Saldo de ${quantidadeNaUnidade(saldo)}. Cada ${nomeEmbalagem(produto)} contém ${quantidadeNaUnidade(fatorCaixa)}.`} />}
            </dt>
            <dd className="estoque-ficha-saldo">
              {semAbertura ? "Sem saldo inicial" : quantidadePrincipal(produto, saldo)}
              {!semAbertura && equivalencia(saldo)}
              {detalhesSaldo.map(detalhe => <small key={detalhe}>{detalhe}</small>)}
            </dd>
          </div>}
          {dadosSaldo}
        </dl>
        {!produto.servico && <div className="produto-ficha-consumo" aria-label="Consumo recente">
          <span className="produto-ficha-consumo-icone"><ArrowUpFromLine aria-hidden="true" /></span>
          <div className="produto-ficha-consumo-saida">
            {ritmo == null ? <span className="produto-ficha-consumo-rotulo">Consumo indisponível</span>
              : <><strong className="tabular-nums">{quantidadePrincipal(produto, ritmo)}</strong><span className="produto-ficha-consumo-rotulo">de consumo operacional nos últimos {DIAS_CONSUMO} dias</span></>}
          </div>
          {ritmo != null && <div className="produto-ficha-consumo-duracao">
            <strong>{ritmo === 0 ? "Sem consumo" : duracao == null ? "Saldo esgotado" : duracao > 365 ? "Mais de um ano" : `${duracao.toLocaleString("pt-BR")} ${duracao === 1 ? "dia" : "dias"}`}</strong>
            <span className="produto-ficha-consumo-rotulo">{ritmo === 0 ? `nos últimos ${DIAS_CONSUMO} dias` : duracao == null ? "para este ritmo" : "de estoque no ritmo atual"}
              {duracao != null && <AjudaCampo rotulo="Como é calculada a duração do estoque"
                texto={`O saldo disponível é dividido pela média diária de consumo operacional. A média usa as retiradas e baixas de consumo confirmadas dos últimos ${DIAS_CONSUMO} dias, incluindo hoje.`} />}
            </span>
          </div>}
        </div>}
      </Panel>

    </div>

    <div className="produto-ficha-coluna">
      <Panel className="overflow-hidden">
        <section aria-labelledby="ficha-cadastro">
          <div className="produto-ficha-secao-titulo"><h2 id="ficha-cadastro" className="h2">Cadastro</h2>{doCatalogo && <Pill>Do catálogo</Pill>}</div>
          <dl className="produto-ficha-cadastro fin-dados-pareados">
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
