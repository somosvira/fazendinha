import type { TentativaReenvio } from "../financeiro/useChaveReenvio";
import { quantidadePrincipal } from "./unidadesProduto";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { useConfiguracaoEstoque } from "./useConfiguracaoEstoque";
import { LinkInterno } from "@/components/LinkInterno";
import { MovimentoEstoqueModal } from "./MovimentoEstoqueModal";
import { BaixaEstoque, type BaixaSalva } from "./BaixaEstoque";
import { UsoProdutoDietas } from "../pecuaria/rebanho/nutricao/UsoProdutoDietas";
import { Button as BotaoMenu } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import "./estoque-theme.css";
import { ArrowLeft, ClipboardList, Eye, PackageMinus, PackageSearch, Pencil, Power, PowerOff, SlidersHorizontal, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Tooltip } from "radix-ui";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import { navegarPara } from "../router";
import { acessoNegado, chaveConsulta, consultarComCache, lerConsulta } from "./cacheConsulta";
import { rotuloUnidade } from "../lib/unidades";
import { useEffect, useRef, useState } from "react";
import { listarPropriedades, type PropriedadeDTO } from "../api/propriedades";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { getUsuario } from "../lib/auth";
import { Button, dataBR, hoje, ErrorBox, PageHeader, PaginaFinanceira, Panel, Paginacao, Pill, Empty, type ColunaTabela } from "../financeiro/financeiro-ui";
import { useTelaPequena } from "../financeiro/useTelaPequena";
import { classeInput } from "../financeiro/PainelCadastro";
import { FormProduto, type CampoHerdavel } from "../financeiro/FormProduto";
import { ValorizacaoProduto } from "./ValorizacaoProduto";
import { PartidasProduto } from "./PartidasProduto";
import { nomeLoteProduto } from "./SelecaoPartidas";
import { podeAcessarArea, podeAjustarEstoque, podeDarBaixaEstoque, abrirAjusteEstoque, hrefReposicaoEstoque, lerOrigemReposicaoEstoque, lerSitioFichaReposicao } from "./navegacao";
import { obterProdutoEstoque, editarProduto, listarProdutos, listarLotesProduto, renomearLoteProduto, type LoteProdutoDTO, type MovimentoDTO, type ProdutoDTO, type ProdutoEstoqueDTO, type PaginaLotesProduto, type RetiradaCaixasDTO } from "./api";
import { EsqueletoFicha } from "../components/Esqueleto";
import { somenteConsulta } from "../lib/modoApp";
import { useFocoDaUrl } from "../lib/focoDaUrl";
import { ICONES_TABELA } from "../components/iconesTabela";
import { ResumoProdutoEstoque } from "./ResumoProdutoEstoque";
import { embalagemDoItem } from "./embalagem";
import { EquivalenciaSaldo } from "./EquivalenciaSaldo";
import { formatarQuantidade, situacaoValidade } from "./historicoProduto";
import { RetiradaCaixasModal } from "./RetiradaCaixasModal";
import { caixasDisponiveis } from "./retiradaCaixas";

/** Links antigos com `?aba=lotes|validades` levam à seção Validades da página única. */
const pedeValidades = () => { const aba = new URLSearchParams(location.search).get("aba"); return aba === "validades" || aba === "lotes"; };

const temEstoque = (p: ProdutoEstoqueDTO) => Number(p.saldo) !== 0 || !!p.porSitio?.some(s => s.saldo !== 0);

type AcaoFichaProps = { icone: LucideIcon; rotulo: string; curto: string } & (
  { href: string } | { onClick: () => void; disabled?: boolean; primario?: boolean }
);

function AcaoFicha({ icone: Icone, rotulo, curto, ...acao }: AcaoFichaProps) {
  const conteudo = <>
    <Icone size={16} aria-hidden="true" />
    <span className="produto-ficha-acao-rotulo">{rotulo}</span>
    <span className="produto-ficha-acao-curta" aria-hidden="true">{curto}</span>
  </>;

  return <Tooltip.Root>
    <Tooltip.Trigger asChild>
      {"href" in acao
        ? <span className="produto-ficha-acao-link"><LinkInterno area="estoque" href={acao.href} aparencia="botao-secundario">{conteudo}</LinkInterno></span>
        : <BotaoMenu type="button" variant={acao.primario ? "default" : "outline"} disabled={acao.disabled} onClick={acao.onClick}
          className={acao.primario ? "font-semibold" : "border-border bg-card font-semibold text-foreground hover:bg-muted hover:text-foreground"}>{conteudo}</BotaoMenu>}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content sideOffset={6} className="produto-ficha-acao-tooltip">{rotulo}<Tooltip.Arrow /></Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>;
}

export function ProdutoEstoqueDetalhe({ produtoId, onSelecionarSitio }: { produtoId: string; onSelecionarSitio?: (id: number) => void }) {
  // O sítio vem da barra lateral: trocar lá remonta a ficha. Saldo e histórico seguem esse recorte.
  const [sitioId] = useState<number | undefined>(() => getPropriedadeAtiva() ?? lerSitioFichaReposicao(location.search));
  const celular = useTelaPequena(639);
  const origemReposicao = lerOrigemReposicaoEstoque(location.search);
  const { dados: configuracaoEstoque } = useConfiguracaoEstoque();
  const estoqueUnico = configuracaoEstoque?.modo === "UNICO";
  const sitioDoSaldo = estoqueUnico ? undefined : sitioId;
  const [sitios, setSitios] = useState<PropriedadeDTO[]>([]);
  const [dados, setDados] = useState<ProdutoEstoqueDTO | null>(() => lerConsulta<ProdutoEstoqueDTO>(chaveConsulta("produto", produtoId, sitioDoSaldo)) ?? null);
  const [porPagina, setPorPagina] = useState(15);
  const [pagina, setPagina] = useState(1);
  const [partidaId, setPartidaId] = useState(() => new URLSearchParams(location.search).get("partidaId") ?? "");
  useEffect(() => {
    const restaurar = () => {
      const params = new URLSearchParams(location.search);
      const id = params.get("partidaId");
      if (id) setPartidaId(id);
      setPagina(1);
    };
    window.addEventListener("popstate", restaurar); return () => window.removeEventListener("popstate", restaurar);
  }, []);
  const [lotes, setLotes] = useState<PaginaLotesProduto | null>(null);
  const [historicoCarregado, setHistoricoCarregado] = useState(false);
  // Aviso do celular: `?foco=` destaca o movimento ou o saldo do produto.
  useFocoDaUrl(!!dados && historicoCarregado);
  const validadesRef = useRef<HTMLElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  const [editando, setEditando] = useState(false);
  const [retiradaAberta, setRetiradaAberta] = useState(false);
  const tentativaRetirada = useRef<TentativaReenvio | null>(null);
  const retornoRetirada = useRef<HTMLSpanElement>(null);
  const [dandoBaixa, setDandoBaixa] = useState(false);
  const [baixaSalva, setBaixaSalva] = useState<BaixaSalva | null>(null);
  const [movimentoAberto, setMovimentoAberto] = useState<{ id: string; propriedadeId?: number | null } | null>(null);
  const [produtoEdicao, setProdutoEdicao] = useState<ProdutoDTO | null>(null);
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const enviandoNome = useRef(false);
  const [restaurando, setRestaurando] = useState(false);
  const [desativando, setDesativando] = useState(false);
  const usuario = getUsuario();
  const podeEditar = !somenteConsulta() && (!usuario || !!usuario.dono || usuario.flags.includes("lancar"));
  useEffect(() => { let vivo = true; listarPropriedades({ incluirInativos: true }).then((s) => { if (vivo) setSitios(s); }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, []);
  useEffect(() => {
    // Recarregar mantém a ficha montada: filtros e páginas das tabelas não se perdem.
    let vivo = true; setCarregando(true); setErro(null);
    const chave = chaveConsulta("produto", produtoId, sitioDoSaldo);
    const guardado = lerConsulta<ProdutoEstoqueDTO>(chave);
    if (guardado) setDados(guardado);
    consultarComCache(chave, obterProdutoEstoque(produtoId, sitioDoSaldo))
      .then(d => { if (vivo) setDados(d); })
      .catch((e: unknown) => {
        if (!vivo) return;
        if (acessoNegado(e)) setDados(null);
        setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [produtoId, sitioDoSaldo, revisao]);
  useEffect(() => {
    let vivo = true;
    listarLotesProduto(produtoId, { propriedadeId: sitioDoSaldo, pagina, porPagina })
      .then(l => { if (vivo) setLotes(l); })
      .catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [produtoId, sitioDoSaldo, pagina, porPagina, revisao]);
  const rolouParaValidades = useRef(false);
  useEffect(() => {
    if (carregando || rolouParaValidades.current || !pedeValidades()) return;
    rolouParaValidades.current = true;
    validadesRef.current?.scrollIntoView?.({ block: "start" });
  }, [carregando]);
  /** Filtra as movimentações pelo lote (ou tira o filtro) e guarda o recorte na URL. */
  function filtrarLote(lote: string) {
    setPartidaId(lote); setHistoricoCarregado(false);
    const url = new URL(location.href);
    url.searchParams.delete("aba");
    if (lote) url.searchParams.set("partidaId", lote); else url.searchParams.delete("partidaId");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }

  async function abrirEdicao() {
    setErro(null); setSalvando(true);
    try {
      const [p] = await listarProdutos({ id: produtoId });
      if (!p) throw new Error("Produto não encontrado. Atualize a ficha.");
      setProdutoEdicao(p); setEditando(true);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setSalvando(false); }
  }
  async function salvarNome() {
    if (!podeEditar || !renomeando || enviandoNome.current || !nome.trim()) return; enviandoNome.current = true; setSalvando(true); setErro(null);
    try { await renomearLoteProduto(renomeando, nome.trim()); setRenomeando(null); setRevisao((r) => r + 1); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { enviandoNome.current = false; setSalvando(false); }
  }
  const produto = dados;
  /** Volta um campo do produto adotado ao valor do catálogo e recarrega a ficha. */
  async function restaurarCampo(campo: CampoHerdavel) {
    if (!podeEditar || restaurando) return; setRestaurando(true); setErro(null);
    try {
      await editarProduto(produtoId, campo === "nome" ? { restaurarNome: true } : campo === "apresentacao" ? { restaurarApresentacao: true } : campo === "fabricante" ? { fabricanteId: null } : { classificacaoTecnicaId: null });
      setRevisao((r) => r + 1);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setRestaurando(false); }
  }
  /** Produto inativo sai das listas do Estoque com o saldo e o valor: só desativa quem está zerado em todos os sítios. */
  async function alternarAtivo(ativo: boolean) {
    if (!podeEditar || salvando) return; setSalvando(true); setErro(null);
    try {
      if (!ativo && temEstoque(await obterProdutoEstoque(produtoId))) throw new Error("Este produto ainda tem estoque. Zere o saldo antes de desativar.");
      await editarProduto(produtoId, { ativo });
      setRevisao((r) => r + 1);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setSalvando(false); setDesativando(false); }
  }
  const total = lotes?.total ?? 0;

  const unidade = produto ? rotuloUnidade(produto.unidade) : "";
  const embalagem = produto ? embalagemDoItem(produto, produto.unidade) : undefined;
  const nomeSitio = (id?: number | null) => sitios.find(s => s.id === id)?.nome ?? (id ? "Sítio indisponível" : "Fazenda");
  // Sem sítio na barra lateral, o histórico reúne todos: cada linha diz de onde veio.
  const mostrarSitio = !sitioId && sitios.length > 1;
  const tituloSaldo = `Saldo ${estoqueUnico ? "da fazenda" : sitioId ? `em ${sitios.find(s => s.id === sitioId)?.nome ?? "sítio selecionado"}` : "consolidado"}`;
  const hojeISO = hoje();
  const podeAjustar = !!produto && produto.ativo !== false && !produto.servico && !produto.sucessorEmbalagem && podeAjustarEstoque() && (!!sitioId || estoqueUnico);
  const sitiosAtivos = sitios.filter(sitio => sitio.ativo);
  const sitioDaRetirada = sitioId ?? produto?.propriedadeId ?? (sitiosAtivos.length === 1 ? sitiosAtivos[0].id : undefined);
  const podeOperarCaixas = produto?.controlePorCaixa && produto.ativo !== false && !produto.servico && !produto.sucessorEmbalagem;
  const podeRetirar = (saldo: number) => !!produto?.fatorCaixa && (produto.permiteFracionamento
    ? saldo > 0 : caixasDisponiveis(saldo, produto.fatorCaixa) > 0);
  const origens = !estoqueUnico && !sitioDaRetirada && podeOperarCaixas
    ? produto.porSitioReposicao?.filter(s => sitiosAtivos.some(ativo => ativo.id === s.propriedadeId)
        && podeRetirar(s.saldoComCiencia ?? s.saldo)).map(s => ({ ...s, nome: nomeSitio(s.propriedadeId) }))
    : undefined;
  const temEscopoCaixas = !!configuracaoEstoque && (estoqueUnico || !!sitioDaRetirada || !!origens?.length);
  const temRetirada = origens ? origens.length > 0 : podeRetirar(produto?.saldoComCiencia ?? Number(produto?.saldo));
  const hrefReposicao = hrefReposicaoEstoque({ produtoId: produto?.id, propriedadeId: sitioDoSaldo });

  function salvarRetirada(retirada: RetiradaCaixasDTO) {
    setRetiradaAberta(false);
    setBaixaSalva(null);
    if (!origens) setDados(atual => atual ? { ...atual, saldo: retirada.saldo } : atual);
    setRevisao(atual => atual + 1);
    requestAnimationFrame(() => retornoRetirada.current?.focus());
  }
  const origemDaFicha = sitioId ?? produto?.propriedadeId ?? undefined;
  const saldoDisponivel = estoqueUnico || origemDaFicha != null
    ? Number(produto?.saldo) > 0
    : produto?.porSitio?.some(sitio => sitio.saldo > 0);
  const podeDarBaixa = !!configuracaoEstoque && !!produto && produto.ativo !== false && !produto.servico && !produto.sucessorEmbalagem
    && !produto.controlePorCaixa && saldoDisponivel && podeDarBaixaEstoque();
  const recarregar = () => setRevisao(atual => atual + 1);

  const colunasLotes: ColunaTabela<LoteProdutoDTO>[] = [
    { chave: "lote", titulo: "Lote", principal: true, celula: l => <strong>{nomeLoteProduto(l)}</strong> },
    { chave: "validade", titulo: "Validade", celula: l => l.validade ? dataBR(l.validade) : <Pill tone="amber">Não informada</Pill> },
    { chave: "situacao", titulo: "Situação", celula: l => { const s = Number(l.saldo) > 0 ? situacaoValidade(l.validade, hojeISO) : null; return s ? <Pill tone={s.tom}>{s.texto}</Pill> : "—"; } },
    { chave: "saldo", titulo: "Saldo", alinhamento: "direita", celula: l => <><strong className="tabular-nums">{produto ? quantidadePrincipal(produto, l.saldo) : formatarQuantidade(l.saldo)}</strong>{!produto?.controlePorCaixa && <EquivalenciaSaldo saldo={l.saldo} embalagem={embalagem} />}</> },
    { chave: "acoes", titulo: "Ações", alinhamento: "direita", acoes: true, celula: l => <DropdownMenu><DropdownMenuTrigger asChild><BotaoMenu variant="outline" aria-label={`Ações do lote ${nomeLoteProduto(l)}`} className="gap-2 bg-card text-sm font-semibold"><MoreHorizontal size={16} />Ações</BotaoMenu></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => filtrarLote(l.id)}>Ver movimentações</DropdownMenuItem>{podeEditar && <DropdownMenuItem onSelect={() => { setRenomeando(l.id); setNome(l.nome || ""); }}>Renomear lote</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu> },
  ];
  const configuracaoValidade = produto && !produto.servico && !produto.sucessorEmbalagem && podeEditar && sitioId
    ? <PartidasProduto key={`${produto.id}-${sitioId}`} produtoId={produto.id} propriedadeId={sitioId} rastreado={!!produto.rastrearPartidas} revisaoExterna={revisao} somenteIdentificar unidade={unidade} onMudou={() => setRevisao(r => r + 1)} /> : null;

  const destino = origemReposicao ?? "/estoque";
  const rotuloDestino = origemReposicao ? "Reposição" : "Estoque";
  const caminho = <nav className={celular ? "produto-ficha-voltar" : "fin-breadcrumb"} aria-label="Navegação estrutural">
    <a href={destino} aria-label={celular ? `Voltar para ${rotuloDestino}` : undefined} onClick={e => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navegarPara(destino);
    }}>
      {celular ? <ArrowLeft size={20} aria-hidden /> : rotuloDestino}
    </a>
    {!celular && <><span aria-hidden="true">/</span><span aria-current="page">{produto?.nome ?? "Ficha do produto"}</span></>}
  </nav>;
  return <PaginaFinanceira><div className="produto-ficha estoque-content">
    {!celular && caminho}
    <PageHeader eyebrow="" titulo={<span ref={retornoRetirada} tabIndex={-1}>{produto?.nome ?? "Ficha do produto"}{produto?.ativo === false && <> <Pill tone="neutral">Inativo</Pill></>}</span>} acao={produto ? <Tooltip.Provider delayDuration={200}><div className="produto-ficha-acoes">
      {podeOperarCaixas && produto.temMovimentacao === true && produto.fatorCaixa && (temRetirada
        ? temEscopoCaixas && podeEditar && <AcaoFicha icone={PackageMinus} rotulo="Registrar retirada" curto="Retirada" disabled={carregando} onClick={() => setRetiradaAberta(true)} />
        : <AcaoFicha icone={PackageSearch} rotulo="Ver reposição" curto="Reposição" href={hrefReposicao} />)}
      {produto.ativo !== false && !produto.servico && !produto.sucessorEmbalagem && !!configuracaoEstoque && produto.temMovimentacao === false && podeAjustarEstoque() &&
        <AcaoFicha icone={ClipboardList} rotulo="Registrar inventário inicial" curto="Inventário" disabled={carregando} onClick={() => {
          if (sitioDaRetirada) onSelecionarSitio?.(sitioDaRetirada);
          const params = new URLSearchParams({ tipo: "INVENTARIO_INICIAL", produto: produto.id, returnTo: location.pathname + location.search });
          navegarPara(`/financeiro/operacoes/nova?${params}`);
        }} />}
      {podeDarBaixa && <AcaoFicha icone={PackageMinus} rotulo="Dar baixa" curto="Baixa" primario disabled={carregando} onClick={() => setDandoBaixa(true)} />}
      {podeAjustar && <AcaoFicha icone={SlidersHorizontal} rotulo="Ajustar quantidade" curto="Ajustar" onClick={() => { if (sitioId) onSelecionarSitio?.(sitioId);
        // Sem lotes, o ajuste é a conferência rápida (somar/retirar com o valor à vista); com lotes, o formulário por lote.
        abrirAjusteEstoque(produto.id); }} />}
      <AcaoFicha icone={podeEditar ? Pencil : Eye} rotulo={podeEditar ? "Editar produto" : "Consultar cadastro"} curto={podeEditar ? "Editar" : "Cadastro"} disabled={salvando} onClick={() => { void abrirEdicao(); }} />
      {podeEditar && !produto.sucessorEmbalagem && (produto.ativo === false
        ? <AcaoFicha icone={Power} rotulo="Reativar produto" curto="Reativar" disabled={salvando || carregando} onClick={() => { void alternarAtivo(true); }} />
        : !temEstoque(produto) && <AcaoFicha icone={PowerOff} rotulo="Desativar produto" curto="Desativar" disabled={salvando || carregando} onClick={() => setDesativando(true)} />)}
    </div></Tooltip.Provider> : undefined}>
      {celular && caminho}
    </PageHeader>
    {produto?.sucessorEmbalagem && <p className="text-sm text-ink-2">Estoque reclassificado para <LinkInterno area="estoque" href={`/estoque/produtos/${produto.sucessorEmbalagem.id}`}>{produto.sucessorEmbalagem.nome}</LinkInterno>.</p>}
    {produto?.produtoAnteriorEmbalagem && <p className="text-sm text-ink-2">Cadastro anterior <LinkInterno area="estoque" href={`/estoque/produtos/${produto.produtoAnteriorEmbalagem.id}`}>{produto.produtoAnteriorEmbalagem.nome}</LinkInterno>.</p>}
    {produto?.usoGenetico && !produto.materialGeneticoId && podeAcessarArea("pecuaria") && <p className="text-sm text-ink-2">Material genético pendente. {podeEditar && <Button secondary onClick={() => { void abrirEdicao(); }}>Vincular material do catálogo</Button>}</p>}

    <ErrorBox erro={erro} />{erro && <Button secondary onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button>}
    {baixaSalva && <p role="status" className="estoque-baixa-aviso"><span>{baixaSalva.aviso}</span>
      <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMovimentoAberto({ id: baixaSalva.id, propriedadeId: baixaSalva.origemId })}>Ver baixa registrada</button>
    </p>}
    {carregando && !produto ? <EsqueletoFicha label="Carregando produto" className="mt-5" /> : produto && <>
      <ResumoProdutoEstoque produto={produto} unidade={unidade} tituloSaldo={tituloSaldo} revisao={revisao} podeEditar={podeEditar} restaurando={restaurando}
        onRestaurar={c => { void restaurarCampo(c); }} onAbrirMovimento={(m: MovimentoDTO) => setMovimentoAberto({ id: m.id, propriedadeId: m.propriedadeId ?? (estoqueUnico ? null : sitioId) })}
        nomeSitio={nomeSitio} mostrarSitio={mostrarSitio} sitioMovimentos={sitioId}
        partidaId={partidaId} onLimparLote={() => filtrarLote("")} onMovimentosCarregados={() => setHistoricoCarregado(true)}
        validades={!produto.servico && produto.rastrearPartidas ? <section ref={validadesRef} className="mt-5 scroll-mt-4" aria-labelledby="ficha-validades"><Panel className="overflow-hidden">
          <div className="produto-ficha-secao-titulo"><h2 id="ficha-validades" className="h2">Validades</h2></div>
          {total === 0 ? <Empty><p>Nenhum lote neste escopo.</p></Empty>
            : lotes && <ConsultaOperacional icone={ICONES_TABELA.estoque} rotulo="Saldo por validade" itens={lotes.itens} colunas={colunasLotes} chaveDe={l => l.id} />}
          {total > 0 && <Paginacao pagina={pagina} totalPaginas={Math.max(1, Math.ceil(total / porPagina))} total={total} porPagina={porPagina} onPorPagina={valor => { setPorPagina(valor); setPagina(1); }} rotulo="Paginação das validades" substantivo="lotes" idSelect="pagina-validades-produto" onPagina={setPagina} />}
          {configuracaoValidade && <div className="estoque-ficha-opcoes">{configuracaoValidade}</div>}
        </Panel></section> : null} />
      {podeAcessarArea("pecuaria") && <Panel className="mt-5 overflow-hidden"><UsoProdutoDietas produtoId={produto.id} propriedadeId={estoqueUnico ? null : sitioId} saldo={Number(produto.saldo)} unidade={unidade} /></Panel>}
    </>}
    {produto && sitioId && podeAcessarArea("financeiro") && (!!usuario?.dono || !!usuario?.flags.includes("verValores")) && <ValorizacaoProduto produtoId={produtoId} propriedadeId={sitioId} podeEditar={podeEditar} unidade={unidade} revisaoExterna={revisao} onSalvo={() => setRevisao(r => r+1)} />}
    <ConfirmDialog open={desativando && !!produto} title={`Desativar ${produto?.nome ?? ""}?`} message="O produto sai das listas do Estoque e de novas operações. O histórico continua e você pode reativar depois."
      confirmLabel="Desativar" cancelLabel="Manter ativo" tone="danger" processando={salvando} onConfirm={() => { void alternarAtivo(false); }} onCancel={() => { if (!salvando) setDesativando(false); }} />
    {renomeando && <DialogFinanceiro titulo="Renomear lote" icon={Pencil} onClose={() => { if (!salvando) setRenomeando(null); }} rodape={<><Button type="submit" form="renomear-lote" carregando={salvando} disabled={!nome.trim()}>Salvar nome</Button></>}>
      <form id="renomear-lote" className="grid gap-3" onSubmit={e => { e.preventDefault(); void salvarNome(); }}><ErrorBox erro={erro} /><div className="flex items-start gap-2"><label className="flex-1 text-sm">Novo nome<input required maxLength={160} className={classeInput} value={nome} onChange={e => setNome(e.target.value)} /></label></div></form>
    </DialogFinanceiro>}
    {retiradaAberta && produto && <RetiradaCaixasModal produto={produto} origens={origens} sitioId={estoqueUnico ? sitioId : sitioDaRetirada} estoqueUnico={estoqueUnico}
      escopo={estoqueUnico ? "Estoque da fazenda" : nomeSitio(sitioDaRetirada)} atualizando={carregando} tentativa={tentativaRetirada}
      onFechar={() => setRetiradaAberta(false)} onSalvo={salvarRetirada} onAtualizar={() => setRevisao(atual => atual + 1)} />}
    {dandoBaixa && configuracaoEstoque && produto && <BaixaEstoque modo={configuracaoEstoque.modo} produtoInicial={produto} sitioInicial={origemDaFicha}
      onFechar={() => setDandoBaixa(false)} onSalvo={salva => { setDandoBaixa(false); setBaixaSalva(salva); recarregar(); }} />}
    {movimentoAberto && <MovimentoEstoqueModal movimentoId={movimentoAberto.id} propriedadeId={movimentoAberto.propriedadeId}
      unidade={produto?.unidadeContagem || unidade} nomeSitio={nomeSitio} onEstornado={() => { setBaixaSalva(null); recarregar(); }} onFechar={() => setMovimentoAberto(null)} />}
    {editando && produtoEdicao && <FormProduto somenteLeitura={!podeEditar} produto={produtoEdicao} propriedadeId={sitioId} onSalvo={() => { setEditando(false); setRevisao(r => r + 1); }} onRestaurado={() => setRevisao(r => r + 1)} onRastreioMudou={() => setRevisao(r => r + 1)} onFechar={() => setEditando(false)} />}
  </div></PaginaFinanceira>;
}
