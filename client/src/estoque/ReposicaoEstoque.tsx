import { useState } from "react";
import { Download } from "lucide-react";
import { LinkInterno } from "../components/LinkInterno";
import { EsqueletoTabela } from "../components/Esqueleto";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import { Button, CabecalhoTabela, Empty, Paginacao, Panel, Pill, TabelaFinanceira, type ColunaTabela } from "../financeiro/financeiro-ui";
import { useTelaPequena } from "../financeiro/useTelaPequena";
import { getHojeISO } from "../lib/hoje";
import { iconeDoProduto } from "./iconeProduto";
import { FILTROS_REPOSICAO, filtrarReposicao, type LinhaReposicao } from "./reposicao";
import type { FiltroReposicaoEstoque } from "./navegacao";
import "./reposicao-estoque.css";

const ITENS_POR_PAGINA = 15;
const estiloDetalhe = "mt-1 block break-words text-sm text-muted-foreground";
const nomeProduto = (linha: LinhaReposicao) => linha.produto.apresentacao
  ? <><strong className="block break-words">{linha.produto.nome}</strong><span className={estiloDetalhe}>{linha.produto.apresentacao}</span></>
  : <strong className="block break-words">{linha.produto.nome}</strong>;

const seloReposicao = (linha: LinhaReposicao) => <Pill tone={linha.situacao === "proximo" ? "blue" : linha.situacao === "minimo" ? "amber" : "red"}>{linha.rotulo}</Pill>;

const colunas: ColunaTabela<LinhaReposicao>[] = [
  {
    chave: "produto",
    titulo: "Produto",
    larguraMinima: 211,
    principal: true,
    celula: linha => <>{nomeProduto(linha)}{linha.sitio && <span className={estiloDetalhe}>{linha.sitio}</span>}</>,
  },
  {
    chave: "disponivel",
    titulo: "Disponível",
    larguraMinima: 104,
    celula: linha => <>{linha.situacao === "zerado" ? "—" : <strong className="tabular-nums">{linha.disponivel}</strong>}{linha.detalhesDisponibilidade.map(detalhe => <span className={estiloDetalhe} key={detalhe}>{detalhe}</span>)}</>,
  },
  {
    chave: "minimo",
    titulo: "Mínimo",
    larguraMinima: 98,
    celula: linha => <span className="tabular-nums">{linha.minimo}</span>,
  },
  {
    chave: "motivo",
    titulo: "Motivo da reposição",
    larguraMinima: 220,
    celula: linha => <>{seloReposicao(linha)}{linha.situacao !== "zerado" && <span className={estiloDetalhe}>{linha.motivo}</span>}</>,
  },
];

type Props = {
  linhas: LinhaReposicao[];
  filtro: FiltroReposicaoEstoque;
  onFiltro: (filtro: FiltroReposicaoEstoque) => void;
  pagina: number;
  onPagina: (pagina: number) => void;
  destinoDaLinha: (linha: LinhaReposicao, pagina: number) => string;
  escopo: string;
  produto?: string;
  hrefTodosProdutos?: string;
  carregando: boolean;
  erro: string | null;
  recarregar: () => void;
  podeExportar: boolean;
};

export function ReposicaoEstoque({
  linhas, filtro, onFiltro, pagina, onPagina, destinoDaLinha, escopo, produto, hrefTodosProdutos,
  carregando, erro, recarregar, podeExportar,
}: Props) {
  const celular = useTelaPequena(639);
  const [exportando, setExportando] = useState(false);
  const rotuloPdf = exportando ? "Gerando PDF…" : "Baixar PDF";
  const [erroExportacao, setErroExportacao] = useState(false);
  const filtradas = filtrarReposicao(linhas, filtro);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / ITENS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const textoEscopo = produto ? `${escopo} · ${produto}` : escopo;

  async function baixarPdf() {
    setExportando(true);
    setErroExportacao(false);
    try {
      const { gerarPdfReposicao } = await import("./reposicao-pdf");
      const data = getHojeISO();
      const recorte = FILTROS_REPOSICAO.find(opcao => opcao.id === filtro)!.rotulo;
      gerarPdfReposicao({ itens: filtradas, escopo: textoEscopo, recorte, data }).save(`reposicao-estoque-${data}.pdf`);
    } catch {
      setErroExportacao(true);
    } finally {
      setExportando(false);
    }
  }

  return <Panel className="reposicao-estoque fin-painel overflow-hidden">
    <CabecalhoTabela titulo={celular ? "Reposição" : "Produtos para reposição"} descricao={textoEscopo}
      acao={podeExportar && <Button aria-label={rotuloPdf} carregando={exportando} disabled={carregando || !!erro || filtradas.length === 0} onClick={baixarPdf}>
        {!exportando && <Download size={16} aria-hidden="true" />}{celular ? "PDF" : rotuloPdf}
      </Button>} />
    <div className="reposicao-filtros flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
      <ToggleGroup type="single" variant="outline" spacing={1} aria-label="Filtrar por prioridade" className="flex-wrap gap-2" value={filtro} onValueChange={valor => {
        const opcao = FILTROS_REPOSICAO.find(item => item.id === valor);
        if (opcao) {
          setErroExportacao(false);
          onFiltro(opcao.id);
        }
      }}>
        {FILTROS_REPOSICAO.map(opcao => {
          const quantidade = carregando || erro ? null : filtrarReposicao(linhas, opcao.id).length;
          return <ToggleGroupItem value={opcao.id} key={opcao.id} aria-label={quantidade == null ? opcao.rotulo : `${opcao.rotulo} ${quantidade} ${quantidade === 1 ? "item" : "itens"}`}>
            {celular && opcao.id === "proximos" ? "Próximos" : opcao.rotulo}
            {quantidade != null && <span aria-hidden="true" className="tabular-nums text-muted-foreground">{quantidade}</span>}
          </ToggleGroupItem>;
        })}
      </ToggleGroup>
      {hrefTodosProdutos && <LinkInterno area="estoque" href={hrefTodosProdutos}>Ver todos os produtos</LinkInterno>}
    </div>
    {erroExportacao && <p role="alert" className="px-4 py-3 text-sm text-destructive">Não foi possível gerar o PDF. Tente novamente.</p>}
    {carregando ? <EsqueletoTabela label="Carregando reposição" className="p-6" />
      : erro ? <Empty>Não foi possível consultar a reposição: {erro} <Button secondary onClick={recarregar}>Tentar novamente</Button></Empty>
      : filtradas.length === 0 ? <Empty>Nenhum produto nesta faixa de reposição.</Empty>
      : <>
        <TabelaFinanceira compacta rotulo="Produtos para reposição" colunas={colunas}
          movel={{
            titulo: linha => linha.produto.nome,
            detalhe: linha => [linha.produto.apresentacao, linha.sitio].filter(Boolean).join(" · "),
            estado: seloReposicao,
            valor: linha => linha.disponivel,
            complemento: linha => linha.produto.minimoEstoque != null ? `Mín. ${linha.minimo}` : null,
          }}
          itens={filtradas.slice((paginaAtual - 1) * ITENS_POR_PAGINA, paginaAtual * ITENS_POR_PAGINA)}
          chaveDe={linha => `${linha.produto.produtoId}-${linha.propriedadeId ?? "unico"}`}
          iconeDe={linha => iconeDoProduto(linha.produto)}
          rotuloLinha={linha => linha.sitio ? `${linha.produto.nome} · ${linha.sitio}` : linha.produto.nome}
          destinoDe={linha => destinoDaLinha(linha, paginaAtual)} />
        <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={filtradas.length} porPagina={ITENS_POR_PAGINA} rotulo="Paginação da reposição" substantivo={filtradas.length === 1 ? "item" : "itens"} onPagina={onPagina} />
      </>}
  </Panel>;
}
