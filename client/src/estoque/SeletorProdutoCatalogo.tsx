import { normalizarBusca } from "../lib/normalizarBusca";
import { ChevronDown, Plus } from "lucide-react";
import { obterReferenciaCatalogo } from "./catalogos-api";
import { FormProduto } from "../financeiro/FormProduto";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { DialogoSelecaoProdutos } from "./DialogoSelecaoProdutos";
import { Button } from "../financeiro/financeiro-ui";
import { buscarPaginaProdutos, type ItemCatalogoBusca, type ProdutoDTO, type UsoProduto, type DestinoSelecaoProduto } from "./api";
import { apresentacaoProduto, rotuloApresentacaoEmbalagem, type ApresentacaoEmbalagem } from "./embalagem";
import type { UnidadeMedida } from "../lib/unidades";

export type ProdutoLocal = Pick<ProdutoDTO, "id" | "nome"> & Partial<ProdutoDTO>;

/** Produto da fazenda ("Meus produtos") ou item do catálogo ainda não adotado (docs/produtos.md, Adoção e Interface). */
export type ProdutoEscolhido =
  | { tipo: "produto"; produtoId: string; nome: string; produto?: ProdutoDTO }
  | { tipo: "catalogo"; produtoCatalogoId: string; nomeCompleto: string; conteudoEmbalagem?: string | null; rotuloEmbalagem?: string | null; unidadeSugerida: UnidadeMedida; categoriaSugeridaId: string | null; fabricante?: string | null; item?: ItemCatalogoBusca };

export const escolherProduto = (produto: ProdutoLocal): ProdutoEscolhido => ({ tipo: "produto", produtoId: produto.id, nome: produto.nome, ...(produto.unidade ? { produto: { ...produto, unidade: produto.unidade } } : {}) });
export const escolherCatalogo = (item: ItemCatalogoBusca): ProdutoEscolhido => ({ tipo: "catalogo", produtoCatalogoId: item.id, nomeCompleto: item.nomeCompleto, unidadeSugerida: item.unidadeSugerida, categoriaSugeridaId: item.categoriaSugeridaId, conteudoEmbalagem: item.conteudoEmbalagem, rotuloEmbalagem: item.rotuloEmbalagem, fabricante: item.fabricante?.nome ?? null, item });
export const nomeEscolhido = (v: ProdutoEscolhido) => (v.tipo === "produto" ? v.nome : v.nomeCompleto);

export function SeletorProdutoCatalogo({ id, rotulo, value, onChange, uso, destino, somenteMeus = false, somenteCatalogo = false, obrigatorio = false, disabled = false, invalido = false, propriedadeId, placeholder = "Selecionar produto", descricaoId, onCadastrado, permitirCadastro = false, permitirReselecao = false, limpavel = true, contexto, contextoPreparo, produtosPermitidos, abertoInicial = false, aoFechar, retornoFoco, abaInicial }: {
  id?: string; rotulo: string; value: ProdutoEscolhido | null; onChange: (valor: ProdutoEscolhido | null) => void;
  abertoInicial?: boolean; aoFechar?: () => void; retornoFoco?: RefObject<HTMLButtonElement>; abaInicial?: "meus" | "catalogo"; contexto?: string; contextoPreparo?: string; produtosPermitidos?: ProdutoLocal[]; uso?: UsoProduto; destino?: DestinoSelecaoProduto; somenteMeus?: boolean; somenteCatalogo?: boolean; obrigatorio?: boolean; disabled?: boolean; invalido?: boolean; propriedadeId?: number; placeholder?: string; descricaoId?: string; permitirCadastro?: boolean; permitirReselecao?: boolean; limpavel?: boolean; onCadastrado?: (produto: ProdutoDTO) => void;
}) {
  const gerado = useId(), campoId = id ?? `produto-${gerado}`;
  const gatilho = useRef<HTMLButtonElement>(null);
  const [erroObrigatorio, setErroObrigatorio] = useState(false);
  const [cadastrando, setCadastrando] = useState(false);
  const [avisoCadastro, setAvisoCadastro] = useState("");
  const preparoSanitario = Boolean(contextoPreparo && uso === "sanitario");
  const [itemDetalhe, setItemDetalhe] = useState<{ apresentacao?: string | null; embalagem?: ApresentacaoEmbalagem | null; embalagemPropria?: ApresentacaoEmbalagem | null; origemCampos?: ProdutoDTO["origemCampos"]; fabricante?: { nome: string } | null; classificacaoTecnica?: { nome: string } | null } | null>(() => value?.tipo === "produto" ? value.produto ?? null : value?.item ?? null);
  const [aberto, setAberto] = useState(abertoInicial), [busca, setBusca] = useState(""), [pagina, setPagina] = useState(1);
  const [aba, setAba] = useState<"meus" | "catalogo">(abaInicial ?? (somenteCatalogo ? "catalogo" : "meus"));
  const [selecionado, setSelecionado] = useState<ProdutoEscolhido | null>(abertoInicial ? value : null);
  const [dados, setDados] = useState<{ itens: (ProdutoLocal | ItemCatalogoBusca)[]; total: number; pagina: number; porPagina: number } | null>(null);
  const [porPagina, setPorPagina] = useState(10);
  const [erro, setErro] = useState(""), [tentativa, setTentativa] = useState(0), [carregando, setCarregando] = useState(false);
  const selecaoPermitida = !selecionado || selecionado.tipo !== "produto" || !produtosPermitidos || produtosPermitidos.some(p => p.id === selecionado.produtoId);
  useEffect(() => {
    if (!selecaoPermitida) { setSelecionado(null); setItemDetalhe(null); }
  }, [selecaoPermitida]);
  useEffect(() => {
    if (!aberto) return;
    const controle = new AbortController(); setCarregando(true); setErro("");
    if (aba === "meus" && produtosPermitidos) {
      const termo = normalizarBusca(busca);
      const itens = produtosPermitidos.filter(p => normalizarBusca(p.nome).includes(termo));
      const paginaEfetiva = Math.min(pagina, Math.max(1, Math.ceil(itens.length / porPagina)));
      setDados({ itens: itens.slice((paginaEfetiva - 1) * porPagina, paginaEfetiva * porPagina), total: itens.length, pagina: paginaEfetiva, porPagina }); setCarregando(false); return () => controle.abort();
    }
    const timer = window.setTimeout(() => buscarPaginaProdutos({ q: busca || undefined, uso, destino, origem: aba, pagina, porPagina }, { propriedadeId, signal: controle.signal }).then(d => { if (!controle.signal.aborted) setDados(d); }).catch(e => { if (!controle.signal.aborted) setErro(e instanceof Error ? e.message : String(e)); }).finally(() => { if (!controle.signal.aborted) setCarregando(false); }), 200);
    return () => { clearTimeout(timer); controle.abort(); };
  }, [aberto, busca, aba, pagina, uso, destino, propriedadeId, tentativa, produtosPermitidos, porPagina]);
  useEffect(() => {
    if (!aberto || value?.tipo !== "catalogo" || value.item || itemDetalhe) return;
    let vivo = true;
    obterReferenciaCatalogo(value.produtoCatalogoId).then(item => { if (vivo) setItemDetalhe(item); }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto, value, itemDetalhe]);
  const abrir = () => { setAvisoCadastro(""); setSelecionado(value); setItemDetalhe(value?.tipo === "produto" ? value.produto ?? null : value?.item ?? null); setDados(null); setBusca(""); setPagina(1); setAba(somenteCatalogo || value?.tipo === "catalogo" ? "catalogo" : "meus"); setAberto(true); };
  const fechar = () => { setAberto(false); aoFechar?.(); };
  function selecionarCadastro(produto: ProdutoDTO) {
    setCadastrando(false);
    if (preparoSanitario && (!produto.ativo || !produto.usoSanitario)) {
      setAvisoCadastro("Produto cadastrado. Para esta preparação, selecione um produto ativo com uso sanitário.");
      setSelecionado(null);
      setItemDetalhe(null);
      setTentativa(v => v + 1);
      onCadastrado?.(produto);
      return;
    }
    setAberto(false);
    onChange(escolherProduto(produto));
    onCadastrado?.(produto);
  }
  const camposResumo = [
    ["Apresentação", apresentacaoProduto(itemDetalhe) || (itemDetalhe?.embalagem && rotuloApresentacaoEmbalagem(itemDetalhe.embalagem))],
    ["Fabricante", itemDetalhe?.fabricante?.nome],
    ["Classificação", itemDetalhe?.classificacaoTecnica?.nome],
  ] as const;
  return <>
    {!abertoInicial && <button ref={gatilho} type="button" id={campoId} aria-label={rotulo} aria-haspopup="dialog" aria-expanded={aberto} aria-invalid={invalido || (erroObrigatorio && !value) || undefined} aria-required={obrigatorio || undefined} aria-describedby={[descricaoId, erroObrigatorio && !value ? `${campoId}-obrigatorio` : null].filter(Boolean).join(" ") || undefined} disabled={disabled} onClick={abrir} className="mt-1.5 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 text-left font-normal aria-invalid:border-destructive disabled:opacity-60"><span className="min-w-0 [overflow-wrap:anywhere]">{value ? nomeEscolhido(value) : placeholder}</span><ChevronDown size={16} className="shrink-0" aria-hidden /></button>}
    {obrigatorio && <input aria-hidden="true" tabIndex={-1} className="sr-only" required disabled={disabled} value={value ? nomeEscolhido(value) : ""} onChange={() => {}} onInvalid={e => { e.preventDefault(); setErroObrigatorio(true); gatilho.current?.focus(); }} />}
    {erroObrigatorio && !value && <p id={`${campoId}-obrigatorio`} role="alert" className="text-xs text-destructive">Selecione um produto.</p>}
    <DialogoSelecaoProdutos aberto={aberto && !cadastrando} onAberto={v => { if (v) setAberto(true); else fechar(); }} gatilho={retornoFoco ?? gatilho} titulo="Selecionar produto" contexto={contextoPreparo || contexto || (somenteCatalogo ? "Referência do catálogo" : rotulo)} busca={busca} onBusca={v => { setBusca(v); setPagina(1); setSelecionado(null); setItemDetalhe(null); setDados(null); }} aba={aba} onAba={a => { setAba(a); setPagina(1); setSelecionado(null); setItemDetalhe(null); setDados(null); }} mostrarAbas={!somenteMeus && !somenteCatalogo} carregando={carregando || (!dados && !erro)} paginacao={dados ? { pagina: dados.pagina, total: dados.total, porPagina: dados.porPagina, opcoesPorPagina: [10, 25, 50], onPorPagina: n => { setPorPagina(n); setPagina(1); setCarregando(true); setSelecionado(null); setItemDetalhe(null); }, onPagina: p => { if (p === pagina) setTentativa(n => n + 1); else setPagina(p); setCarregando(true); setSelecionado(null); setItemDetalhe(null); } } : undefined} mostrarResumo resumo={selecaoPermitida && selecionado && (
      <div role="region" tabIndex={0} aria-label="Resumo do produto selecionado" className="min-h-0 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
        <strong>{nomeEscolhido(selecionado)}</strong>
        {!camposResumo.some(([, valor]) => valor) && (
          <p className="selecao-produtos-sem-detalhes hidden text-ink-3">{itemDetalhe ? "Detalhes não informados" : "Detalhes indisponíveis"}</p>
        )}
        <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-snug">
          {camposResumo.map(([rotulo, valor]) => <div key={rotulo} className="flex gap-1">
            <dt className="text-ink-3">{rotulo}</dt>
            <dd>{itemDetalhe ? valor || "Não informado" : "Detalhes indisponíveis"}</dd>
          </div>)}
        </dl>
      </div>
    )} acoes={<>{contextoPreparo && <Button secondary type="button" onClick={fechar}>Voltar à preparação</Button>}{value && limpavel && !obrigatorio && <Button secondary onClick={() => { onChange(null); fechar(); }}>Limpar seleção</Button>}<Button disabled={!selecionado || !selecaoPermitida} onClick={() => { if (!selecaoPermitida || !selecionado) return; const igual = value && selecionado && (value.tipo === "produto" ? selecionado.tipo === "produto" && value.produtoId === selecionado.produtoId : selecionado.tipo === "catalogo" && value.produtoCatalogoId === selecionado.produtoCatalogoId); if (!igual || permitirReselecao) onChange(selecionado); setErroObrigatorio(false); fechar(); }}>{contextoPreparo ? "Usar produto selecionado" : "Confirmar seleção"}</Button></>}>
      {avisoCadastro && <p role="status" className="rounded-lg border border-border bg-muted/30 p-3 text-sm">{avisoCadastro}</p>}
      {erro ? <div role="alert">{erro} <Button secondary onClick={() => setTentativa(n => n + 1)}>Tentar novamente</Button></div> : <div role="radiogroup" aria-label="Produtos encontrados" className="divide-y divide-border rounded-lg border border-border">{dados?.itens.map(item => {
        const escolha = aba === "meus" ? escolherProduto(item as ProdutoLocal) : escolherCatalogo(item as ItemCatalogoBusca);
        const marcado = selecionado && (escolha.tipo === "produto" ? selecionado.tipo === "produto" && selecionado.produtoId === escolha.produtoId : selecionado.tipo === "catalogo" && selecionado.produtoCatalogoId === escolha.produtoCatalogoId);
        const metadados = [contextoPreparo && (aba === "meus" ? "Produto da fazenda" : "Catálogo"), contextoPreparo && ("unidadeSugerida" in item ? item.unidadeSugerida : (item as ProdutoLocal).unidade), apresentacaoProduto(item) || (item.embalagem && rotuloApresentacaoEmbalagem(item.embalagem)), item.fabricante?.nome].filter(Boolean).join(" · ");
        return <label key={item.id} className={`flex cursor-pointer items-center gap-3 p-3 text-sm ${marcado ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}>
          <input className="size-4 shrink-0 accent-primary" type="radio" name={`${campoId}-escolha`} checked={!!marcado} onChange={() => { setSelecionado(escolha); setItemDetalhe(item); }} />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
            <strong className="min-w-0">{aba === "catalogo" ? (item as ItemCatalogoBusca).nome : nomeEscolhido(escolha)}</strong>
            {metadados && <span className="min-w-0 text-ink-3">{metadados}</span>}
          </span>
        </label>;
      })}{dados?.itens.length === 0 && <p className="p-4 text-sm">{contextoPreparo ? busca.trim() ? "Nenhum resultado para esta busca." : "Nenhum produto disponível para esta seleção." : "Nenhum produto encontrado."}{permitirCadastro && <Button secondary onClick={() => setCadastrando(true)}><Plus size={15} />Cadastrar produto</Button>}</p>}</div>}
    </DialogoSelecaoProdutos>
    {cadastrando && <FormProduto produto={null} contextoPreparo={contextoPreparo} usoInicial={preparoSanitario ? "sanitario" : undefined} propriedadeId={propriedadeId} onFechar={() => setCadastrando(false)} onSalvo={selecionarCadastro} />}
  </>;
}
