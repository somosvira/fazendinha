import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "../financeiro/financeiro-ui";
import { DialogoSelecaoProdutos } from "./DialogoSelecaoProdutos";

type Escopo = string | number | undefined;
type PaginaProdutos<T> = { itens: T[]; total: number; pagina?: number; porPagina?: number };

type Produto = { id: string; nome: string; ativo?: boolean; unidade?: string | null; perfilSanitario?: { viaPadrao?: string | null; orientacaoUso?: string | null } | null };
/** Usa a consulta e os DTOs do próprio fluxo para preservar seus gates e valores padrão. */
export function SeletorProdutoRemoto<T extends Produto>({ rotulo, valor, buscar, onChange, detalhe, chaveEscopo }: { rotulo: string; valor: string; buscar: (f: { busca: string; selecionadoId?: string; pagina?: number; porPagina?: number }) => Promise<PaginaProdutos<T>>; onChange: (id: string, produto?: T) => void; detalhe?: (produto: T) => ReactNode; chaveEscopo?: string | number }) {
  const nomeGrupo = useId();
  const [revisao, setRevisao] = useState(0);
  const gatilho = useRef<HTMLButtonElement>(null), buscarRef = useRef(buscar); buscarRef.current = buscar;
  const [aberto, setAberto] = useState(false), [busca, setBusca] = useState(""), [pagina, setPagina] = useState(1), [rascunho, setRascunho] = useState<{ produto: T; valor: string; escopo: string | number | undefined } | null>(null), [atual, setAtual] = useState<{ produto: T; escopo: string | number | undefined } | null>(null), [resultado, setResultado] = useState<{ dados: PaginaProdutos<T>; escopo: Escopo } | null>(null), [erro, setErro] = useState("");
  const [porPagina, setPorPagina] = useState(10);
  const [carregando, setCarregando] = useState(false);
  const dados = resultado?.escopo === chaveEscopo ? resultado?.dados : undefined;
  const selecionado = rascunho?.valor === valor && rascunho.escopo === chaveEscopo ? rascunho.produto : null;
  const selecionar = (produto: T | null) => setRascunho(produto ? { produto, valor, escopo: chaveEscopo } : null);
  const atualValido = atual?.produto.id === valor && atual.escopo === chaveEscopo ? atual.produto : null;
  useEffect(() => { setRascunho(null); setAtual(anterior => anterior?.produto.id === valor && anterior.escopo === chaveEscopo ? anterior : null); }, [valor, chaveEscopo]);
  useEffect(() => { if (!valor) { setAtual(null); return; } let vivo = true; buscarRef.current({ busca: "", selecionadoId: valor }).then(r => { if (vivo) { const produto = r.itens.find(i => i.id === valor); setAtual(produto ? { produto, escopo: chaveEscopo } : null); } }).catch(() => { if (vivo) setAtual(null); }); return () => { vivo = false; }; }, [valor, chaveEscopo, revisao]);
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setCarregando(true);
    setResultado(anterior => anterior?.escopo === chaveEscopo ? anterior : null);
    setErro("");
    const timer = setTimeout(() => buscarRef.current({ busca, pagina, porPagina })
      .then(dados => { if (vivo) setResultado({ dados: { ...dados, pagina: dados.pagina ?? pagina }, escopo: chaveEscopo }); })
      .catch(e => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (vivo) setCarregando(false); }), 200);
    return () => { vivo = false; clearTimeout(timer); };
  }, [aberto, busca, pagina, chaveEscopo, revisao, porPagina]);
  return <><button type="button" ref={gatilho} aria-label={rotulo} aria-haspopup="dialog" aria-expanded={aberto} onClick={() => { setBusca(""); setPagina(1); setResultado(null); selecionar(atualValido); setAberto(true); }} className="mt-1.5 flex min-h-11 w-full items-center justify-between rounded-lg border border-border bg-card px-3 text-left">{atualValido?.nome ?? (valor ? "Produto indisponível" : "Selecionar produto")}<ChevronDown size={16}/></button>
    <DialogoSelecaoProdutos aberto={aberto} onAberto={setAberto} gatilho={gatilho} titulo="Selecionar produto" contexto={rotulo} busca={busca} onBusca={v => { setBusca(v); setPagina(1); selecionar(null); setResultado(null); }} aba="meus" onAba={() => {}} mostrarAbas={false} carregando={carregando || (!dados && !erro)} paginacao={dados ? { pagina: dados.pagina ?? pagina, total: dados.total, porPagina: dados.porPagina ?? porPagina, opcoesPorPagina: [5, 10], onPorPagina: n => { setPorPagina(n); setPagina(1); setCarregando(true); selecionar(null); }, onPagina: p => { if (p === pagina) setRevisao(n => n + 1); else setPagina(p); setCarregando(true); selecionar(null); } } : undefined} mostrarResumo resumo={selecionado && <div role="region" tabIndex={0} aria-label="Resumo do produto selecionado" className="min-h-0 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]"><strong>{selecionado.nome}</strong><dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-snug">{[["Unidade", selecionado.unidade], ["Via", selecionado.perfilSanitario?.viaPadrao], ["Orientação de uso", selecionado.perfilSanitario?.orientacaoUso]].map(([rotulo, valor]) => <div key={rotulo} className="flex gap-1"><dt className="text-ink-3">{rotulo}</dt><dd>{valor || "Não informado"}</dd></div>)}</dl></div>} acoes={<><Button secondary onClick={() => setAberto(false)}>Cancelar</Button>{valor && <Button secondary onClick={() => { onChange(""); setAberto(false); }}>Limpar seleção</Button>}<Button disabled={!selecionado} onClick={() => { if (selecionado && selecionado.id !== valor) { setAtual({ produto: selecionado, escopo: chaveEscopo }); onChange(selecionado.id, selecionado); } setAberto(false); }}>Confirmar seleção</Button></>}>
      {erro ? <div role="alert">{erro} <Button secondary onClick={() => setRevisao(n => n + 1)}>Tentar novamente</Button></div> : dados && <div role="radiogroup" aria-label="Produtos encontrados" className="divide-y divide-border rounded-lg border border-border">{dados.itens.map(p => <label key={p.id} className={`flex gap-3 p-3 ${selecionado?.id === p.id ? "bg-primary/10" : ""}`}><input className="accent-primary" type="radio" name={nomeGrupo} checked={selecionado?.id === p.id} onChange={() => selecionar(p)}/>{p.nome}{p.ativo === false && " (inativo)"}</label>)}{!dados.itens.length && <p className="p-4">Nenhum produto encontrado.</p>}</div>}
    </DialogoSelecaoProdutos>{atualValido && detalhe?.(atualValido)}</>;
}
