import { ArrowDown, ArrowUp, Columns3, GripVertical, Lock, Minus, Plus, Search } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { ModalTerrano } from "../ModalTerrano";
import { useToast } from "../Toast";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import type { CatalogoColunas } from "./aplicarColunas";
import { restaurarColunas, salvarColunas } from "./api";
import { useContextoColunas } from "./ColunasProvider";
import "./editor-colunas.css";

type Props = {
  catalogo: CatalogoColunas;
  /** Título de cada coluna escolhível, como aparece no cabeçalho. */
  titulos: Record<string, string>;
  /** Chaves que a tela oferece agora. */
  disponiveis: string[];
  /** Chaves visíveis hoje, na ordem. */
  atuais: string[];
  /** Há escolha salva (habilita Restaurar padrão). */
  salva: boolean;
  onFechar: () => void;
};

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function EditorColunas({ catalogo, titulos, disponiveis, atuais, salva, onFechar }: Props) {
  const contexto = useContextoColunas();
  const toast = useToast();
  const [rascunho, setRascunho] = useState(atuais);
  const [busca, setBusca] = useState("");
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const automaticas = new Set([...(catalogo.automaticasInicio ?? []), ...(catalogo.automaticasFim ?? [])]);
  const titulo = (chave: string) => titulos[chave] ?? chave;
  const alterado = rascunho.join("|") !== atuais.join("|");

  const fora = useMemo(() => {
    const termo = normalizar(busca.trim());
    const grupos = new Map<string, string[]>();
    for (const chave of disponiveis) {
      if (automaticas.has(chave) || rascunho.includes(chave)) continue;
      if (termo && !normalizar(titulo(chave)).includes(termo)) continue;
      const grupo = catalogo.grupos[chave] ?? "Outras";
      grupos.set(grupo, [...(grupos.get(grupo) ?? []), chave]);
    }
    return [...grupos.entries()];
  }, [busca, disponiveis, rascunho, catalogo.grupos]); // eslint-disable-line react-hooks/exhaustive-deps

  const mover = (chave: string, destino: number) => setRascunho(lista => {
    const sem = lista.filter(item => item !== chave);
    sem.splice(Math.max(0, Math.min(destino, sem.length)), 0, chave);
    return sem;
  });
  // Arrastar pela alça com mouse ou dedo: a posição de destino é a do item sob o ponteiro.
  const lista = useRef<HTMLUListElement>(null);
  const iniciarArraste = (evento: PointerEvent<HTMLSpanElement>, chave: string) => {
    evento.preventDefault();
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    setArrastando(chave);
  };
  const arrastar = (evento: PointerEvent<HTMLSpanElement>) => {
    if (!arrastando || !lista.current) return;
    const itens = [...lista.current.querySelectorAll<HTMLElement>(":scope > li")];
    const destino = itens.findIndex(item => { const caixa = item.getBoundingClientRect(); return evento.clientY < caixa.top + caixa.height / 2; });
    const indice = destino === -1 ? itens.length - 1 : destino;
    if (rascunho[indice] !== arrastando) mover(arrastando, indice);
  };
  const soltar = () => setArrastando(null);

  const executar = async (acao: () => Promise<void>) => {
    setGravando(true); setErro(null);
    try { await acao(); onFechar(); }
    catch (falha) { setErro(falha instanceof Error ? falha.message : "Não foi possível salvar as colunas. Tente de novo."); }
    finally { setGravando(false); }
  };
  const salvar = () => executar(async () => {
    const gravada = await salvarColunas(catalogo.tabela, rascunho);
    contexto?.gravar(gravada);
    toast.success("Colunas salvas para a fazenda");
  });
  const restaurar = () => executar(async () => {
    await restaurarColunas(catalogo.tabela);
    contexto?.remover(catalogo.tabela);
    toast.success("Colunas da tabela voltaram ao padrão");
  });

  return <ModalTerrano titulo="Colunas da tabela" contexto={`${catalogo.nome} · vale para toda a equipe da fazenda`} icone={Columns3} largura="ampla"
    onFechar={onFechar} bloqueado={gravando} overlayClassName="z-[1090]" className="editor-colunas-modal z-[1100]"
    rodape={<>
      {salva && <Button type="button" variant="ghost" className="mr-auto" disabled={gravando} onClick={restaurar}>Restaurar padrão</Button>}
      {erro && <p role="alert" className="editor-colunas-erro">{erro}</p>}
      <Button type="button" variant="outline" disabled={gravando} onClick={onFechar}>Cancelar</Button>
      <Button type="button" disabled={!alterado || gravando} onClick={salvar}>{gravando ? "Salvando…" : "Salvar para a fazenda"}</Button>
    </>}>
    <div className="editor-colunas">
      <ol className="editor-colunas-previa" aria-label="Prévia do cabeçalho">
        {rascunho.map(chave => <li key={chave}>{titulo(chave)}</li>)}
      </ol>
      <div className="editor-colunas-listas">
        <section aria-labelledby="editor-colunas-na-tabela">
          <h3 id="editor-colunas-na-tabela">Na tabela <span>{rascunho.length}</span></h3>
          <ul className="editor-colunas-lista" ref={lista}>
            {rascunho.map((chave, indice) => {
              const fixa = chave === catalogo.fixa;
              return <li key={chave} className="editor-colunas-item" data-arrastando={arrastando === chave || undefined}>
                <span className="editor-colunas-alca" aria-hidden onPointerDown={evento => iniciarArraste(evento, chave)} onPointerMove={arrastar} onPointerUp={soltar} onPointerCancel={soltar}><GripVertical size={18} /></span>
                <span className="editor-colunas-nome">{titulo(chave)}</span>
                {fixa && <span className="editor-colunas-fixa"><Lock aria-hidden size={14} />Sempre visível</span>}
                <span className="editor-colunas-acoes">
                  <Button type="button" variant="ghost" size="icon" aria-label={`Subir ${titulo(chave)}`} disabled={indice === 0} onClick={() => mover(chave, indice - 1)}><ArrowUp /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Descer ${titulo(chave)}`} disabled={indice === rascunho.length - 1} onClick={() => mover(chave, indice + 1)}><ArrowDown /></Button>
                  {!fixa && <Button type="button" variant="ghost" size="icon" aria-label={`Tirar ${titulo(chave)}`} onClick={() => setRascunho(lista => lista.filter(item => item !== chave))}><Minus /></Button>}
                </span>
              </li>;
            })}
          </ul>
        </section>
        <section aria-labelledby="editor-colunas-disponiveis">
          <h3 id="editor-colunas-disponiveis">Disponíveis</h3>
          <label className="editor-colunas-busca">
            <Search aria-hidden size={18} />
            <Input type="search" aria-label="Buscar coluna" placeholder="Buscar coluna" value={busca} onChange={evento => setBusca(evento.target.value)} />
          </label>
          {fora.length === 0 && <p className="editor-colunas-vazio">{busca ? "Nenhuma coluna com esse nome." : "Todas as colunas já estão na tabela."}</p>}
          {fora.map(([grupo, chaves]) => <div key={grupo} className="editor-colunas-grupo">
            <h4>{grupo}</h4>
            <ul className="editor-colunas-lista">
              {chaves.map(chave => <li key={chave} className="editor-colunas-item">
                <span className="editor-colunas-nome">{titulo(chave)}</span>
                <Button type="button" variant="ghost" size="icon" aria-label={`Pôr ${titulo(chave)}`} onClick={() => setRascunho(lista => [...lista, chave])}><Plus /></Button>
              </li>)}
            </ul>
          </div>)}
        </section>
      </div>
    </div>
  </ModalTerrano>;
}
