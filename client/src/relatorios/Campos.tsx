import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useState, type DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Info,
  PanelLeftClose,
  PanelsTopLeft,
  Plus,
  X,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Busca, icone } from "./Biblioteca";
import {
  norm,
  sufixoUnidade,
  titulo,
  porFonte,
  ref,
  type Fonte,
  type Catalogo,
  type Campo,
  type Secao,
} from "./dados";

export function arrastavel(i: number, mover: (de: number, para: number) => void, secao: number) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => e.dataTransfer.setData("text/x-coluna", secao + ":" + i),
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      const [s, j] = e.dataTransfer.getData("text/x-coluna").split(":").map(Number);
      if (s === secao && Number.isInteger(j)) mover(j, i);
    },
  };
}
type Props = {
  c: Catalogo;
  secoes: Secao[];
  visivel: boolean;
  movel: boolean;
  indice: number;
  mudarIndice: (i: number) => void;
  fechar: () => void;
  selecionar: (f: Fonte, k: Campo) => void;
  informacao: (f: Fonte, k: Campo) => void;
  editar: (i: number, j: number) => void;
  mover: (i: number, de: number, para?: number) => void;
};
export function Campos({
  c,
  secoes,
  visivel,
  movel,
  indice,
  mudarIndice,
  fechar,
  selecionar,
  informacao,
  editar,
  mover,
}: Props) {
  const [busca, B] = useState(""),
    [escolhidos, E] = useState(false);
  const s = secoes[indice],
    base = s && porFonte(c, s.fonte);
  const [aberto, A] = useState<string | null>(base?.eixo ?? null);
  const eixos = [...new Set(c.fontes.map((f) => f.eixo))];
  const total = secoes.reduce((t, s) => t + s.colunas.length, 0);
  // Indexar os nomes uma única vez por catálogo. Termos curtos como IA e DEL
  // só devem encontrar palavras inteiras, inclusive nas descrições de ajuda.
  const indiceBusca = useMemo(
    () =>
      c.fontes.map((f) => ({
        f,
        opcoes: f.campos.map((k) => ({
          k,
          nome: norm(k.nome),
          texto: norm([f.nome, f.eixo, k.nome, k.grupo, k.ajuda, k.unidade].join(" ")).replace(/[^a-z0-9]+/g, " "),
        })),
      })),
    [c],
  );
  const termo = norm(busca)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const encontrados = useMemo(() => {
    const palavras = termo.split(" ");
    return indiceBusca
      .map(({ f, opcoes }) => {
        const pontuar = (nome: string) =>
          nome === termo ? 0 : nome.startsWith(termo) ? 1 : nome.includes(termo) ? 2 : 3;
        const campos = opcoes
          .filter(
            ({ texto }) =>
              !termo ||
              palavras.every((p) =>
                p.length <= 2 ? (" " + texto + " ").includes(" " + p + " ") : texto.includes(p),
              ),
          )
          .sort(
            (a, b) =>
              pontuar(a.nome) - pontuar(b.nome) ||
              Number(/^id( |$)/.test(a.nome)) - Number(/^id( |$)/.test(b.nome)),
          )
          .map((x) => x.k);
        return { f, campos };
      })
      .filter((x) => x.campos.length);
  }, [indiceBusca, termo]);
  const marcados = secoes.map((s) =>
    s.colunas
      .map((col, j) => ({ col, j }))
      .filter(
        ({ col }) =>
          !busca ||
          norm(titulo(c, col)).includes(norm(busca)) ||
          encontrados.some((x) => x.f.id === col.fonte && x.campos.some((k) => k.id === col.campo)),
      ),
  );
  if (!visivel) return null;
  const painel = (
    <aside
      className={"cr-campos cr-painel" + (movel ? " aberto" : "")}
      hidden={!visivel}
      aria-label="Campos do relatório"
    >
      <div className="cr-ladoTopo">
        <div className="cr-topo">
          <h2>Campos</h2>
          <button aria-label="Ocultar campos" onClick={fechar}>
            <PanelLeftClose />
          </button>
        </div>
        <Busca valor={busca} alterar={B} rotulo="Buscar campo" />
        {secoes.length > 1 && (
          <select
            value={indice}
            aria-label="Adicionar campos na seção"
            onChange={(e) => mudarIndice(+e.target.value)}
          >
            {secoes.map((x, i) => (
              <option key={i} value={i}>
                Seção {i + 1} · {porFonte(c, x.fonte).nome}
              </option>
            ))}
          </select>
        )}
        <div className="cr-alternar">
          <button aria-pressed={!escolhidos} onClick={() => E(false)}>
            Todos
          </button>
          <button aria-pressed={escolhidos} onClick={() => E(true)}>
            Selecionados ({total})
          </button>
        </div>
      </div>
      <div className="cr-rolar" key={busca + escolhidos}>
        {escolhidos
          ? secoes.map((x, i) => (
              <section key={i}>
                <h3>{porFonte(c, x.fonte).linha}</h3>
                {marcados[i].map(({ col, j }) => (
                  <div key={ref(col)} className="cr-campo" {...arrastavel(j, (de, para) => mover(i, de, para), i)}>
                    <GripVertical />
                    <button onClick={() => editar(i, j)}>{titulo(c, col)}</button>
                    <button
                      aria-label={"Subir " + titulo(c, col)}
                      disabled={!j}
                      onClick={() => mover(i, j, j - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      disabled={j === x.colunas.length - 1}
                      aria-label={"Descer " + titulo(c, col)}
                      onClick={() => mover(i, j, j + 1)}
                    >
                      <ArrowDown />
                    </button>
                    <button aria-label={"Remover " + titulo(c, col)} onClick={() => mover(i, j)}>
                      <X />
                    </button>
                  </div>
                ))}
              </section>
            ))
          : eixos.map((a) => {
              const fontes = encontrados
                .filter((x) => x.f.eixo === a)
                .sort((a, b) => Number(b.f.id === base?.id) - Number(a.f.id === base?.id));
              if (!fontes.length) return null;
              const Icone = icone(a),
                expandido = !!busca || aberto === a;
              const n = s?.colunas.filter((col) => porFonte(c, col.fonte).eixo === a).length ?? 0;
              return (
                <section key={a}>
                  <button
                    className="cr-eixoCampo"
                    aria-expanded={expandido}
                    onClick={() => {
                      A(busca ? a : expandido ? null : a);
                      B("");
                    }}
                  >
                    <Icone />
                    {a}
                    <span>{n || ""}</span>
                    {expandido ? <ChevronUp /> : <ChevronDown />}
                  </button>
                  {expandido &&
                    fontes.map(({ f, campos }) => (
                      <div key={f.id}>
                        <h3>{f.nome}</h3>
                        {campos.map((k) => {
                          const ativo = s?.colunas.some((x) => x.campo === k.id && x.fonte === f.id) ?? false;
                          const independente = base && base.id !== f.id && !(base.porAnimal && f.porAnimal);
                          return (
                            <div key={k.id} className="cr-campo">
                              <button aria-pressed={ativo} title={k.ajuda} onClick={() => selecionar(f, k)}>
                                <span className="cr-marca">
                                  {ativo ? <Check /> : independente ? <PanelsTopLeft /> : <Plus />}
                                </span>
                                {k.nome}
                                {sufixoUnidade(k)}
                              </button>
                              <button
                                aria-label={"Sobre " + k.nome + " · " + f.nome}
                                onClick={() => informacao(f, k)}
                              >
                                <Info />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                </section>
              );
            })}
        {(!encontrados.length || (escolhidos && !marcados.some((x) => x.length))) && (
          <p className="cr-nota">
            {!total && escolhidos ? "Adicione sua primeira coluna na aba Todos." : "Nenhum campo encontrado."}
          </p>
        )}
      </div>
      <div className="cr-movel">
        <Button onClick={fechar}>
          Ver prévia · {total} {total === 1 ? "coluna" : "colunas"}
        </Button>
      </div>
    </aside>
  );
  if (!movel) return painel;
  return (
    <Dialog.Root
      open
      onOpenChange={(aberto) => {
        if (!aberto) fechar();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-background" />
        <Dialog.Content
          className="cr-app cr-dialogo-campos"
          aria-describedby={undefined}
          onCloseAutoFocus={(evento) => {
            evento.preventDefault();
            document.querySelector<HTMLButtonElement>(".cr-abrir-campos")?.focus();
          }}
        >
          <Dialog.Title className="sr-only">Campos do relatório</Dialog.Title>
          {painel}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
