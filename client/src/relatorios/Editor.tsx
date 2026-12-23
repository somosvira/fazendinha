import { executarComGuardaNavegacao, navegacaoJaAutorizada, registrarGuardaNavegacao } from "@/navegacaoGuardada";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Save,
  Download,
  Columns3,
  ListFilter,
  SlidersHorizontal,
  Trash2,
  CalendarDays,
  MapPin,
  Printer,
  Maximize2,
  Pencil,
  FileCheck2,
  Info,
  Plus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Estrela } from "./Biblioteca";
import { Campos } from "./Campos";
import { Janelas, type Janela } from "./Janelas";
import { Tabelas, Impressao } from "./Tabelas";
import {
  api,
  baixar,
  definicaoModelo,
  porFonte,
  pt,
  reorganizar,
  secao,
  type Definicao,
  type Catalogo,
  type Campo,
  type Fonte,
  type Item,
  type Secao,
  type Tabela,
  type Resultado,
} from "./dados";
type Props = {
  onEdicao?: (ativo: boolean) => void;
  c: Catalogo;
  inicial: Definicao;
  revisar: boolean;
  item?: Item;
  voltar: () => void;
  atualizar: (id: string | undefined, aba: number, msg: string) => void;
  favorito: boolean;
  favoritar: () => void;
};
const estreita = () => window.innerWidth < 901;
export function Editor({ onEdicao, c, inicial, item, voltar, atualizar, favorito, favoritar, revisar }: Props) {
  const [rascunho, D] = useState(inicial),
    [editor, editar] = useState(!item),
    [alterado, sujo] = useState(false);
  const [janela, J] = useState<Janela>(),
    [ocupado, O] = useState(false),
    [erroModal, EM] = useState(""),
    [erro, E] = useState("");
  const [visivel, V] = useState(true),
    [movel, M] = useState(!item && !inicial.secoes.length && estreita()),
    [alvo, A] = useState(0);
  const [paginas, P] = useState<number[]>([]),
    [tamanho, Z] = useState(10),
    [tentativa, R] = useState(0),
    [revisao, conferir] = useState(revisar);
  const [previa, B] = useState<Tabela[]>([]),
    [emitida, G] = useState<Resultado>(),
    [carregando, L] = useState(false);
  const [impressao, I] = useState<Resultado>(),
    solicitacao = useRef<string | undefined>(undefined);
  const d = emitida?.definicao ?? rascunho;
  const gravada = !!item?.emissao || !!emitida,
    editando = editor && !gravada,
    indice = Math.max(0, Math.min(alvo, d.secoes.length - 1));
  const total = d.secoes.reduce((n, s) => n + s.colunas.length, 0),
    qtdFiltros = d.secoes.reduce((n, s) => n + s.filtros.length, 0);
  const tabelas = emitida?.tabelas ?? previa;
  const geravel = !!total && !carregando && !erro && tabelas.some((t) => t.total > 0);
  const primeira = useRef(true);
  const pendente = useRef<((ok: boolean) => void) | undefined>(undefined);
  const liberarGuarda = useRef<(() => void) | undefined>(undefined);
  const gravando = useRef(false);
  const protegerEdicao = alterado || (ocupado && janela?.tipo === "salvar");
  function fechar() {
    pendente.current?.(false);
    pendente.current = undefined;
    J(undefined);
  }
  useEffect(() => {
    if (!protegerEdicao) return;
    const liberar = registrarGuardaNavegacao(() => {
      if (gravando.current) return Promise.resolve(false);
      return new Promise<boolean>((resolve) => {
        pendente.current?.(false);
        pendente.current = resolve;
        abrir({ tipo: "sair" });
      });
    });
    const indiceAtual = () =>
      (window as Window & { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index ??
      -1;
    const local = location.href,
      estado = history.state,
      indice = indiceAtual();
    const proteger = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const historico = (e: PopStateEvent) => {
      if (location.href === local || navegacaoJaAutorizada()) return;
      e.stopImmediatePropagation();
      // O navegador já mudou a URL. Mantenha a edição montada até a confirmação.
      const destino = location.href,
        estadoDestino = history.state,
        indiceDestino = indiceAtual();
      history.replaceState(estado, "", local);
      const navegacao = executarComGuardaNavegacao(() => {
        history.replaceState(estadoDestino, "", destino);
        window.dispatchEvent(new PopStateEvent("popstate", { state: estadoDestino }));
      });
      if (navegacao)
        void navegacao.then((ok) => {
          if (ok || liberarGuarda.current !== remover || location.href !== local) return;
          // Cancelar o Voltar mantém o destino disponível para uma próxima tentativa.
          if (indice >= 0 && indiceDestino >= 0 && indice !== indiceDestino) {
            history.replaceState(estadoDestino, "", destino);
            history.go(indice - indiceDestino);
          } else if (e.isTrusted) {
            history.replaceState(estadoDestino, "", destino);
            history.pushState(estado, "", local);
          }
        });
    };
    function remover() {
      if (liberarGuarda.current !== remover) return;
      liberarGuarda.current = undefined;
      liberar();
      window.removeEventListener("beforeunload", proteger);
      window.removeEventListener("popstate", historico, true);
      pendente.current?.(false);
      pendente.current = undefined;
    }
    liberarGuarda.current = remover;
    window.addEventListener("beforeunload", proteger);
    window.addEventListener("popstate", historico, true);
    return remover;
  }, [protegerEdicao]);

  const modelo = item?.modelo,
    variacao = modelo?.variacoes?.find((v) => v.id === d.modelo);
  const sec = d.secoes[indice],
    principal = sec && porFonte(c, sec.fonte);
  const pedido = JSON.stringify({ definicao: rascunho, paginas, porPagina: tamanho });
  useEffect(() => {
    if (emitida || revisao || (!rascunho.secoes.length && !item?.emissao)) {
      B([]);
      L(false);
      return;
    }
    const ctl = new AbortController();
    L(true);
    E("");
    B([]);
    const id = setTimeout(
      async () => {
        try {
          if (item?.emissao) {
            const r = await api<Resultado>("emissoes/" + item.emissao.id, undefined, ctl.signal);
            if (!ctl.signal.aborted) G(r);
          } else {
            const r = await api<{ tabelas: Tabela[] }>("consulta", JSON.parse(pedido), ctl.signal);
            if (!ctl.signal.aborted) B(r.tabelas);
          }
        } catch (e) {
          if (!ctl.signal.aborted) E((e as Error).message);
        } finally {
          if (!ctl.signal.aborted) L(false);
        }
      },
      primeira.current ? 0 : 280,
    );
    primeira.current = false;
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [pedido, tentativa, emitida, revisao, item?.emissao]);
  useEffect(() => {
    onEdicao?.(editando);
    return () => onEdicao?.(false);
  }, [editando, onEdicao]);
  useEffect(() => {
    if (!impressao) return;
    const id = requestAnimationFrame(() => {
      window.print();
      I(undefined);
    });
    return () => cancelAnimationFrame(id);
  }, [impressao]);
  function trocar(def: Definicao) {
    D(def);
    P([]);
    B([]);
    E("");
    solicitacao.current = undefined;
    if (editando) sujo(true);
  }
  function alterar(i: number, s: Secao) {
    trocar({ ...d, secoes: d.secoes.map((x, n) => (n === i ? s : x)).filter((x) => x.colunas.length) });
  }
  function mover(i: number, de: number, para?: number) {
    const s = d.secoes[i];
    if (!s?.colunas[de] || para === de) return;
    alterar(i, reorganizar(s, de, para));
  }
  function abrir(w: Janela) {
    EM("");
    J(w);
  }
  function revelar(i: number, nova = false) {
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('.cr-tabela[data-tabela="' + i + '"]');
      const tabela = el?.querySelector(".cr-scroll");
      if (tabela) tabela.scrollLeft = tabela.scrollWidth;
      if (nova && !estreita()) el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }
  function adicionar(s: Secao) {
    const i = d.secoes.length;
    trocar({ ...d, secoes: [...d.secoes, s] });
    A(i);
    revelar(i, true);
  }
  function selecionar(f: Fonte, k: Campo) {
    if (!sec) {
      adicionar(secao(f, [k.id]));
      return;
    }
    const j = sec.colunas.findIndex((x) => x.fonte === f.id && x.campo === k.id);
    if (j !== -1) {
      mover(indice, j);
      return;
    }
    if (f.id !== principal.id && !(f.porAnimal && principal.porAnimal)) {
      abrir({ tipo: "vinculo", fonte: f, campo: k });
      return;
    }
    alterar(indice, {
      ...sec,
      colunas: [
        ...sec.colunas,
        { fonte: f.id, campo: k.id, agregacao: f.id === principal.id ? undefined : "ultimo" },
      ],
    });
    revelar(indice);
  }
  const sair = () => {
    const confirmar = pendente.current;
    pendente.current = undefined;
    J(undefined);
    confirmar?.(true);
  };
  function retornar() {
    if (emitida && !item?.emissao) {
      G(undefined);
      P([]);
      return;
    }
    void executarComGuardaNavegacao(() => {
      sujo(false);
      if (editando && item) {
        editar(false);
        D(inicial);
        P([]);
        M(false);
      } else voltar();
    });
  }
  const ativo = useRef(false);
  useEffect(() => {
    ativo.current = true;
    return () => {
      ativo.current = false;
    };
  }, []);
  async function agir(fn: () => Promise<void>) {
    if (ocupado) return;
    O(true);
    EM("");
    try {
      await fn();
    } catch (e) {
      if (janela) EM((e as Error).message);
      else E((e as Error).message);
    } finally {
      O(false);
    }
  }
  function salvar(definicao: Definicao, compartilhado: boolean, copia: boolean) {
    agir(async () => {
      gravando.current = true;
      try {
        const s = !copia && item?.salvo?.proprio ? item.salvo : undefined;
        const r = await api<{ id: string }>(
          "modelos" + (s ? "/" + s.id : ""),
          { definicao, compartilhado, versao: s?.versao },
          undefined,
          s ? "PUT" : "POST",
        );
        if (!ativo.current) return;
        liberarGuarda.current?.();
        sujo(false);
        atualizar(
          r.id,
          1,
          compartilhado ? "Modelo compartilhado com o sítio." : "Modelo salvo em Meus relatórios.",
        );
      } finally {
        gravando.current = false;
      }
    });
  }
  function excluir() {
    agir(async () => {
      const s = item!.salvo!;
      await api("modelos/" + s.id + "?versao=" + s.versao, undefined, undefined, "DELETE");
      if (ativo.current) atualizar(undefined, 1, "Modelo excluído.");
    });
  }
  function emitir() {
    agir(async () => {
      solicitacao.current ??= crypto.randomUUID();
      const r = await api<Resultado>("emissoes", { definicao: d, solicitacao: solicitacao.current });
      G(r);
      P([]);
      J(undefined);
      solicitacao.current = undefined;
      window.scrollTo(0, 0);
    });
  }
  function arquivo(tipo: "imprimir" | "baixar") {
    agir(async () => {
      const r = await api<Resultado>("emissoes/" + emitida!.id);
      if (!ativo.current) return;
      if (tipo === "baixar") baixar(c, r);
      else I(r);
    });
  }
  const conteudo = (
    <Tabelas
      {...{ c, d, tabelas, editor: editando, emitido: gravada, paginas, tamanho, mover, alterar }}
      ir={(i, p) => P((a) => Array.from({ length: tabelas.length }, (_, j) => (j === i ? p : (a[j] ?? 1))))}
      ajustarTamanho={(n) => {
        Z(n);
        P([]);
      }}
      configurar={(i, j) => abrir({ tipo: "coluna", i, j })}
    />
  );
  const gerar = c.podeExportar && c.propriedadeId != null && (
    <Button
      disabled={!geravel || ocupado}
      variant={editando ? "outline" : "default"}
      onClick={() => abrir({ tipo: "emitir" })}
    >
      {editando ? <FileCheck2 /> : <Download />}Gerar relatório
    </Button>
  );
  return (
    <div className="cr-editor">
      <div className="cr-caminho">
        <button onClick={retornar}>
          <ArrowLeft />
          {emitida && !item?.emissao
            ? editor
              ? "Voltar à edição"
              : "Voltar ao resultado"
            : editando && item
              ? "Voltar ao resultado"
              : "Relatórios"}
        </button>
        <ChevronRight />
        {gravada ? "Emissão" : editando ? (item ? "Personalizar" : "Novo relatório") : "Resultado"}
        {item?.salvo && !gravada && (
          <small>{item.salvo.compartilhado ? "Compartilhado com o sítio" : "Somente eu"}</small>
        )}
      </div>
      <div className="cr-topo">
        <div className="cr-titulo">
          <h1>{d.nome}</h1>
          {editando ? (
            <button aria-label="Renomear relatório" onClick={() => abrir({ tipo: "titulo" })}>
              <Pencil />
            </button>
          ) : (
            !gravada && <Estrela ativo={favorito} onClick={favoritar} nome={d.nome} />
          )}
        </div>
        <div className="cr-acoes">
          {gravada ? (
            <>
              <Button variant="outline" disabled={!emitida || ocupado} onClick={() => arquivo("baixar")}>
                <Download />
                Baixar CSV
              </Button>
              <Button disabled={!emitida || ocupado} onClick={() => arquivo("imprimir")}>
                <Printer />
                Imprimir
              </Button>
            </>
          ) : editando ? (
            <>
              {gerar}
              <Button
                disabled={!total || ocupado || !c.propriedadeId || revisao}
                onClick={() => abrir({ tipo: "salvar" })}
              >
                <Save />
                Salvar modelo
              </Button>
            </>
          ) : (
            <>
              {item?.salvo?.proprio && (
                <Button
                  aria-label="Excluir modelo"
                  variant="ghost"
                  size="icon"
                  onClick={() => abrir({ tipo: "excluir" })}
                >
                  <Trash2 />
                </Button>
              )}
              <Button variant="outline" onClick={() => editar(true)}>
                <SlidersHorizontal />
                Personalizar
              </Button>
              {gerar}
            </>
          )}
        </div>
      </div>
      <div className={"cr-area" + (editando && visivel ? " cr-comCampos" : "")}>
        {editando && (
          <Campos
            c={c}
            visivel={visivel}
            movel={movel}
            indice={indice}
            mudarIndice={A}
            secoes={d.secoes}
            fechar={() => {
              if (!estreita()) V(false);
              M(false);
              revelar(indice, true);
            }}
            selecionar={selecionar}
            informacao={(fonte, campo) => abrir({ tipo: "info", fonte, campo })}
            editar={(i, j) => abrir({ tipo: "coluna", i, j })}
            mover={mover}
          />
        )}
        <div className="cr-preview">
          <div className="cr-painel">
            <div className="cr-barra">
              <div className="cr-acoes">
                {editando && (
                  <Button
                    className={visivel ? "cr-movel" : ""}
                    variant="outline"
                    onClick={() => {
                      V(true);
                      M(estreita());
                    }}
                  >
                    <Columns3 />
                    Campos ({total})
                  </Button>
                )}
                <h2>{editando ? "Prévia" : gravada ? "Resultado salvo" : "Resultado"}</h2>
                {!!total && (
                  <small>
                    {total} {total === 1 ? "coluna" : "colunas"}
                  </small>
                )}
              </div>
              {!gravada && (
                <div className="cr-acoes">
                  <Button variant="outline" onClick={() => abrir({ tipo: "periodo" })}>
                    <CalendarDays />
                    {d.dias ? d.dias + " dias" : "Período"}
                  </Button>
                  <Button disabled={!total} variant="outline" onClick={() => abrir({ tipo: "filtros" })}>
                    <ListFilter />
                    Filtros{qtdFiltros > 0 ? " (" + qtdFiltros + ")" : ""}
                  </Button>
                  <Button
                    className="cr-ampliar"
                    variant="ghost"
                    size="icon"
                    aria-label="Ampliar tabela"
                    disabled={!total || !tabelas.length}
                    onClick={() => abrir({ tipo: "ampliar" })}
                  >
                    <Maximize2 />
                  </Button>
                </div>
              )}
            </div>
            <div className="cr-contexto">
              <MapPin />
              {c.propriedadeId == null ? "Todos os sítios" : c.sitios[0].nome} · {pt(d.inicio)} a {pt(d.fim)}
              {emitida && " · Emitido em " + new Date(emitida.criadoEm).toLocaleString("pt-BR")}
              {editando && principal?.porAnimal && (
                <button onClick={() => abrir({ tipo: "linhas" })}>
                  Ajustar linhas
                  <ChevronDown />
                </button>
              )}
            </div>
            {modelo?.variacoes?.length && !editando && !gravada ? (
              <label className="cr-variacao">
                Variação
                <select
                  value={variacao?.id ?? ""}
                  onChange={(e) =>
                    trocar({
                      ...definicaoModelo(
                        modelo,
                        modelo.variacoes?.find((v) => v.id === Number(e.target.value)),
                      ),
                      inicio: d.inicio,
                      fim: d.fim,
                      dias: d.dias,
                    })
                  }
                >
                  <option value="">{modelo.nome}</option>
                  {modelo.variacoes.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.nome}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {(variacao?.aviso || modelo?.aviso) && <p className="cr-aviso">{variacao?.aviso ?? modelo?.aviso}</p>}
            {!gravada && (d.animalId || d.loteId) && (
              <div className="cr-chips">
                <button onClick={() => trocar({ ...d, animalId: undefined, loteId: undefined })}>
                  {d.animalId ? "Animal selecionado" : "Lote selecionado"}
                  <X />
                </button>
              </div>
            )}
            {revisao && (
              <div className="cr-aviso">
                Alguns critérios da consulta anterior não têm equivalente automático. Confira os filtros antes de
                continuar.{" "}
                <Button variant="outline" onClick={() => conferir(false)}>
                  Usar filtros atuais
                </Button>
              </div>
            )}
            {erro && (
              <p className="cr-aviso" role="alert">
                {erro} <button onClick={() => R((n) => n + 1)}>Tentar novamente</button>
              </p>
            )}
            {carregando && (
              <p role="status" className="cr-nota">
                Consultando registros…
              </p>
            )}
            {!total ? (
              <div className="cr-vazio">
                <Columns3 />
                <h2>Escolha a primeira coluna</h2>
                <p>Comece por um campo de qualquer eixo. A prévia se ajusta ao que você escolher.</p>
                <div className="cr-acoes">
                  {[...new Set(c.fontes.map((f) => f.eixo))].slice(0, 6).map((a) => {
                    const f = c.fontes.find((x) => x.eixo === a)!;
                    return (
                      <Button key={a} variant="outline" onClick={() => adicionar(secao(f))}>
                        <Plus />
                        {f.nome}
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : (
              conteudo
            )}
          </div>
          {!!total && (
            <p className="cr-nota">
              <Info />
              {editando ? "Clique no título de uma coluna para ajustar o nome, a ordem e o cálculo. " : ""}O traço
              indica um dado ausente ou que não se aplica.
            </p>
          )}
        </div>
      </div>
      {janela && (
        <Janelas
          key={janela.tipo}
          {...{
            c,
            d,
            janela,
            indice,
            ocupado,
            erro: erroModal,
            alterar: trocar,
            selecionar,
            adicionar,
            salvar,
            excluir,
            emitir,
            sair,
          }}
          salvo={item?.salvo}
          fechar={fechar}
          ampliada={conteudo}
        />
      )}
      {impressao && <Impressao c={c} {...impressao} d={impressao.definicao} />}
    </div>
  );
}
