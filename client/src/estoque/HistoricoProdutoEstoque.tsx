import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { Dica } from "../components/Dica";
import { ICONES_TABELA } from "../components/iconesTabela";
import { BarraConsulta } from "../financeiro/BarraConsulta";
import type { CampoConsulta } from "../financeiro/FiltroColunaConsulta";
import { useRascunhoConsulta } from "../financeiro/useRascunhoConsulta";
import { PeriodoFinanceiroControl } from "../financeiro/PeriodoFinanceiroControl";
import { Button, dataBR, Empty, ErrorBox, Paginacao, Pill, SelectFiltro, type ColunaTabela } from "../financeiro/financeiro-ui";
import { EsqueletoTabela } from "../components/Esqueleto";
import { listarMovimentosProduto, type MovimentoDTO, type PaginaMovimentos, type ProdutoEstoqueDTO } from "./api";
import { destinoDoMovimento, podeAcessarArea, podeAjustarEstoque } from "./navegacao";
import { ROTULO_ORIGEM, rotuloOrigemMovimento } from "./rotulos";
import { CODIGO_GERADO, custoLancado, quantidadeLancada } from "./historicoProduto";

const tiposMovimento = {
  ENTRADA: { rotulo: "Entrada", Icone: ICONES_TABELA.movimentoEntrada, cor: "text-green-700" },
  SAIDA: { rotulo: "Saída", Icone: ICONES_TABELA.movimentoSaida, cor: "text-red-700" },
  AJUSTE: { rotulo: "Ajuste", Icone: ICONES_TABELA.movimentoTroca, cor: "text-ink-3" },
};

function TipoMovimento({ tipo }: Pick<MovimentoDTO, "tipo">) {
  const { rotulo, Icone, cor } = tiposMovimento[tipo];
  return <Dica rotulo={rotulo} conteudo={rotulo}><Icone className={cor} size={19} aria-hidden /></Dica>;
}

type FiltroTipo = "" | MovimentoDTO["tipo"];
const ROTULO_TIPO: Record<MovimentoDTO["tipo"], string> = { ENTRADA: "Entradas", SAIDA: "Saídas", AJUSTE: "Ajustes" };
const CAMPO = "h-10 w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm";
const link = "font-medium text-primary underline underline-offset-4 hover:decoration-2";

/** Movimentos do produto na tabela padrão: busca, filtros (tipo, origem, período) e paginação. */
export function HistoricoProdutoEstoque({ produto, unidade, propriedadeId, partidaId = "", onLimparLote, mostrarSitio, nomeSitio, onAbrirMovimento, porPaginaInicial = 15, revisao = 0, onCarregado, rotulo = "Histórico do produto" }: {
  produto: ProdutoEstoqueDTO; unidade: string; propriedadeId: number | undefined; partidaId?: string; onLimparLote?: () => void;
  mostrarSitio: boolean; nomeSitio: (id?: number | null) => string; onAbrirMovimento: (m: MovimentoDTO) => void;
  porPaginaInicial?: number; revisao?: number; onCarregado?: () => void; rotulo?: string;
}) {
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [tipo, setTipo] = useState<FiltroTipo>("");
  const [origem, setOrigem] = useState("");
  const [periodo, setPeriodo] = useState({ inicio: "", fim: "" });
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(porPaginaInicial);
  const [dados, setDados] = useState<PaginaMovimentos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setBuscaAplicada(busca.trim()); setPagina(1); }, 300); return () => clearTimeout(t); }, [busca]);
  useEffect(() => { setPagina(1); }, [partidaId]);
  useEffect(() => {
    let vivo = true; setErro(null); setDados(null);
    listarMovimentosProduto(produto.id, { propriedadeId, partidaId: partidaId || undefined, tipo: tipo || undefined, origem: origem || undefined, q: buscaAplicada || undefined, de: periodo.inicio || undefined, ate: periodo.fim || undefined, pagina, porPagina })
      .then(m => { if (vivo) { setDados(m); onCarregado?.(); } })
      .catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
    // onCarregado é um aviso para a página; não deve refazer a consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produto.id, propriedadeId, partidaId, tipo, origem, buscaAplicada, periodo, pagina, porPagina, revisao, tentativa]);

  const edicao = useRascunhoConsulta({ tipo, origem }, { tipo: "" as FiltroTipo, origem: "" }, v => { setTipo(v.tipo); setOrigem(v.origem); setPagina(1); });
  const campos: CampoConsulta[] = [
    { chave: "tipo", colunas: ["tipo"], ativo: !!tipo, limpar: () => edicao.editar("tipo", ""), conteudo: <label>Tipo<SelectFiltro rotulo="Filtrar por tipo" valor={edicao.rascunho.tipo} onChange={v => edicao.editar("tipo", v as FiltroTipo)} opcoes={[{ valor: "", texto: "Entradas, saídas e ajustes" }, ...Object.entries(ROTULO_TIPO).map(([valor, texto]) => ({ valor, texto }))]} /></label> },
    { chave: "origem", colunas: ["origem"], ativo: !!origem, limpar: () => edicao.editar("origem", ""), conteudo: <label>Origem<SelectFiltro rotulo="Filtrar por origem" valor={edicao.rascunho.origem} onChange={v => edicao.editar("origem", v)} opcoes={[{ valor: "", texto: "Todas as origens" }, ...Object.entries(ROTULO_ORIGEM).map(([valor, texto]) => ({ valor, texto }))]} /></label> },
  ];
  const criterios = [
    ...(tipo ? [{ id: "tipo", rotulo: `Tipo: ${ROTULO_TIPO[tipo]}`, limpar: () => { setTipo(""); setPagina(1); } }] : []),
    ...(origem ? [{ id: "origem", rotulo: `Origem: ${ROTULO_ORIGEM[origem as keyof typeof ROTULO_ORIGEM] ?? origem}`, limpar: () => { setOrigem(""); setPagina(1); } }] : []),
  ];
  const filtrosAtivos = !!tipo || !!origem || !!buscaAplicada || !!periodo.inicio || !!periodo.fim;
  function limpar() { setTipo(""); setOrigem(""); setBusca(""); setBuscaAplicada(""); setPeriodo({ inicio: "", fim: "" }); setPagina(1); }

  const colunas: ColunaTabela<MovimentoDTO>[] = [
    { chave: "data", titulo: "Data", celula: m => dataBR(m.data) },
    { chave: "tipo", titulo: "Tipo", larguraMinima: 80, alinhamento: "centro", celula: m => <TipoMovimento tipo={m.tipo} /> },
    { chave: "origem", titulo: "Origem", principal: true, larguraMinima: 152, celula: rotuloOrigemMovimento },
    ...(mostrarSitio ? [{ chave: "sitio", titulo: "Sítio", celula: (m: MovimentoDTO) => nomeSitio(m.propriedadeId) }] : []),
    { chave: "fornecedor", titulo: "Fornecedor", larguraMinima: 146, celula: m => m.fornecedor
      ? <Dica rotulo={m.fornecedor} conteudo={<span className="break-words">{m.fornecedor}</span>} className="max-w-full text-left text-inherit">
          <span className="block max-w-40 truncate">{m.fornecedor}</span>
        </Dica>
      : "—" },
    ...(produto.rastrearPartidas ? [{ chave: "lote", titulo: "Validade", celula: (m: MovimentoDTO) => m.partidas?.length ? <span className="produto-ficha-lotes">{m.partidas.map(p => <span key={p.partidaId}>{p.validade ? dataBR(p.validade) : "Não informada"}{(p.nome || !CODIGO_GERADO.test(p.codigo)) && <span className="produto-ficha-sub">{p.nome || p.codigo}</span>}</span>)}</span> : "—" }] : []),
    { chave: "quantidade", titulo: "Quantidade", alinhamento: "direita", celula: m => {
      const texto = quantidadeLancada(m, produto.unidadeContagem || unidade, !!partidaId);
      return <span className="tabular-nums">{texto}</span>;
    } },
    ...(dados?.itens.some(m => m.custoUnitario != null) ? [{ chave: "custo", titulo: "Custo unit.", alinhamento: "direita" as const, celula: (m: MovimentoDTO) => <span className="tabular-nums">{custoLancado(m, produto.unidadeContagem || unidade, !!partidaId)}</span> }] : []),
    { chave: "situacao", titulo: "Situação", celula: m => <Pill tone={m.status === "REVERTIDO" || m.reversaoDeId ? "red" : "green"}>{m.status === "REVERTIDO" ? "Estornado" : m.reversaoDeId ? "Estorno" : "Confirmado"}</Pill> },
    { chave: "vinculo", titulo: "Documento", celula: m => { const destino = destinoDoMovimento(m); return destino && podeAcessarArea(destino.area) ? <a href={destino.href} className={link} onClick={e => e.stopPropagation()}>{m.origem === "COMPRA" ? `Compra ${destino.rotulo}` : destino.rotulo}</a> : "—"; } },
  ];

  return <>
    <BarraConsulta campos={campos} edicaoFiltros={edicao} criterios={criterios} onLimpar={limpar}>
      <label className="relative w-full min-w-0 flex-[2_1_260px] sm:w-auto"><Search size={16} className="absolute left-3 top-3 text-ink-3" aria-hidden="true" /><input type="search" aria-label="Buscar movimento" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por fornecedor ou operação…" className={`${CAMPO} pl-9`} /></label>
      <PeriodoFinanceiroControl inicio={periodo.inicio} fim={periodo.fim} allowAll label="Período dos movimentos" onChange={p => { setPeriodo(p); setPagina(1); }} />
    </BarraConsulta>
    {partidaId && <p className="produto-ficha-filtro-lote text-sm text-ink-3">Filtrado por lote. {onLimparLote && <Button secondary onClick={onLimparLote}>Ver todos</Button>}</p>}
    {erro ? <div className="p-5"><ErrorBox erro={erro} /><Button secondary onClick={() => setTentativa(t => t + 1)}>Tentar novamente</Button></div>
      : !dados ? <EsqueletoTabela label="Carregando movimentos" className="p-5" />
      : !dados.itens.length ? <Empty><p>{filtrosAtivos ? "Nenhum movimento bate com os filtros." : "Nenhum movimento neste escopo."}</p>{!filtrosAtivos && !produto.servico && podeAjustarEstoque() && <div className="mt-3"><a href="/financeiro/operacoes/nova?tipo=COMPRA_ESTOQUE" className={link}>Registrar primeira entrada</a></div>}</Empty>
      : <ConsultaOperacional rotulo={rotulo} itens={dados.itens} colunas={colunas} chaveDe={m => m.id} ancoraDe={m => `movimento-${m.id}`} onAbrir={onAbrirMovimento} />}
    {!!dados?.total && <Paginacao pagina={pagina} totalPaginas={Math.max(1, Math.ceil(dados.total / porPagina))} total={dados.total} porPagina={porPagina} onPorPagina={v => { setPorPagina(v); setPagina(1); }} rotulo={`Paginação: ${rotulo}`} substantivo="movimentos" idSelect={`pagina-${rotulo.replace(/\W+/g, "-").toLowerCase()}`} onPagina={setPagina} />}
  </>;
}
