import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  ClipboardList,
  Dna,
  HeartPulse,
  Milk,
  Search,
  Settings2,
  SlidersHorizontal,
  Tags,
  VenusAndMars,
  X,
} from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Toggle } from "@/components/ui/toggle";
import { Button } from "@/components/ui/button";
import { normalizarBusca } from "@/lib/normalizarBusca";
import { buscarAnimais, campos, rotuloOpcao, type ConsultaBusca, type FiltrosBusca } from "./busca-contrato";
import {
  EntradasCriterio,
  estadoInicial,
  exigeBaixa,
  lerCampo,
  nomeCampo,
  type EstadoCampo,
} from "./BuscaAnimaisEditor";

const eixos = [...new Set(campos.map((c) => c.eixo))];
type Campo = (typeof campos)[number];
const icones = {
  Rebanho: Tags,
  Reprodução: VenusAndMars,
  Produção: Milk,
  Sanidade: HeartPulse,
  Manejo: ClipboardList,
  Genealogia: Dna,
};

function OpcoesLinha({
  campo,
  consulta,
  marcados,
  alterar,
}: {
  campo: Campo;
  consulta: ConsultaBusca;
  marcados: string[];
  alterar: (v: string[]) => void;
}) {
  const [termo, setTermo] = useState("");
  const [opcoes, setOpcoes] = useState<string[] | null>(null);
  const [falha, setFalha] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!opcoes) return;
    const alvo =
      menu.current?.querySelector<HTMLElement>("input") ??
      menu.current?.querySelector<HTMLElement>('[aria-selected="true"]') ??
      menu.current?.querySelector<HTMLElement>('[role="option"]');
    alvo?.focus({ preventScroll: true });
    alvo?.scrollIntoView?.({ block: "nearest" });
  }, [opcoes]);
  // As opções são do sítio e data da consulta, independentes do rascunho.
  useEffect(() => {
    const controle = new AbortController();
    setFalha(false);
    buscarAnimais(
      {
        ...consulta,
        filtros: {},
        busca: undefined,
        animalIds: undefined,
        opcoes: campo.chave,
        page: 1,
        pageSize: 1,
        colunas: [],
      },
      controle.signal,
    )
      .then((r) => {
        if (!controle.signal.aborted) setOpcoes(r.opcoes[campo.chave] ?? []);
      })
      .catch(() => {
        if (!controle.signal.aborted) setFalha(true);
      });
    return () => controle.abort();
  }, [campo, consulta, tentativa]);
  if (falha)
    return (
      <div role="alert">
        Falha ao carregar as opções.{" "}
        <Button variant="outline" onClick={() => setTentativa((t) => t + 1)}>
          Tentar novamente
        </Button>
      </div>
    );
  if (!opcoes) return <p role="status">Carregando opções…</p>;
  const valores = [...new Set([...opcoes, ...marcados, "Sem informação"])];
  const busca = normalizarBusca(termo);
  const encontrados = valores.filter((v) => normalizarBusca(rotuloOpcao(v)).includes(busca));
  const selecionados = new Set(marcados);
  return (
    <div
      ref={menu}
      className="busca-menu-valores"
      onKeyDown={(ev) => {
        const pesquisa = ev.target instanceof HTMLInputElement;
        if (pesquisa && ev.key === "Enter") {
          ev.preventDefault();
          if (busca) ev.currentTarget.querySelector<HTMLButtonElement>('[role="option"]')?.click();
          return;
        }
        if (!["ArrowDown", "ArrowUp"].includes(ev.key) && (pesquisa || !["Home", "End"].includes(ev.key))) return;
        ev.preventDefault();
        const itens = Array.from(ev.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
        const i = itens.indexOf(ev.target as HTMLElement);
        const ultimo = itens.length - 1;
        if (i === 0 && ev.key === "ArrowUp" && valores.length > 6) {
          ev.currentTarget.querySelector("input")?.focus();
          return;
        }
        if (!itens.length) return;
        const destino = {
          Home: 0,
          End: ultimo,
          ArrowUp: i <= 0 ? ultimo : i - 1,
          ArrowDown: i === ultimo ? 0 : i + 1,
        }[ev.key];
        if (destino === undefined) return;
        itens[destino]?.focus();
      }}
    >
      {valores.length > 6 && (
        <label>
          <Search size={16} aria-hidden />
          <input
            type="search"
            placeholder="Procurar opção"
            aria-label="Procurar opção"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
          />
        </label>
      )}
      <div role="listbox" aria-label={campo.rotulo} aria-multiselectable="true">
        {!busca && (
          <button type="button" role="option" aria-selected={!marcados.length} onClick={() => alterar([])}>
            Todos {!marcados.length && <Check size={17} aria-hidden />}
          </button>
        )}
        {encontrados.map((v) => {
          const ativo = selecionados.has(v);
          return (
            <button
              key={v}
              type="button"
              role="option"
              aria-selected={ativo}
              onClick={() => alterar(ativo ? marcados.filter((x) => x !== v) : [...marcados, v])}
            >
              {rotuloOpcao(v)} {ativo && <Check size={17} aria-hidden />}
            </button>
          );
        })}
      </div>
      {!encontrados.length && <p role="status">Nenhuma opção encontrada.</p>}
    </div>
  );
}

type Props = {
  consulta: ConsultaBusca;
  filtros: FiltrosBusca;
  ocultos: string[];
  inicial?: string;
  restrito: (k: string) => boolean;
  cancelar: () => void;
  aplicar: (novos: FiltrosBusca, ocultos: string[]) => void;
};
export function BuscaAnimaisAvancada({ consulta, filtros, ocultos, inicial, restrito, cancelar, aplicar }: Props) {
  const [base] = useState(() => ({ ...consulta, animalIds: undefined, page: 1, pageSize: 1, colunas: [] }));
  const primeiro = campos.find((c) => c.chave === inicial);
  const [eixo, setEixo] = useState<Campo["eixo"]>(primeiro?.eixo ?? "Rebanho");
  const [opcao, setOpcao] = useState<string>();
  const [busca, setBusca] = useState("");
  const [personalizar, setPersonalizar] = useState(false);
  const [invisiveis, setInvisiveis] = useState(ocultos);
  const [edicoes, setEdicoes] = useState<Record<string, EstadoCampo | string[]>>({});
  const [previa, setPrevia] = useState<number | "erro" | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const termo = normalizarBusca(busca);
  const visiveis = campos.filter(
    (c) =>
      (personalizar || !invisiveis.includes(c.chave) || restrito(c.chave)) &&
      (!termo || normalizarBusca([c.rotulo, c.grupo, c.eixo, c.termos].join(" ")).includes(termo)),
  );
  const selecionado = visiveis.some((c) => c.eixo === eixo) ? eixo : visiveis[0]?.eixo;
  const itens = visiveis.filter((c) => c.eixo === selecionado);
  const grupos = [...new Set(itens.map((c) => c.grupo))];
  const livres = campos.filter((c) => c.eixo === selecionado && !restrito(c.chave)).map((c) => c.chave);
  const todosOcultos = livres.every((k) => invisiveis.includes(k));
  function valor(c: Campo) {
    return (
      edicoes[c.chave] ??
      (c.tipo === "set"
        ? Array.isArray(filtros[c.chave])
          ? (filtros[c.chave] as string[])
          : []
        : estadoInicial(c, filtros[c.chave]))
    );
  }
  const novos = { ...filtros };
  const invalidos: string[] = [];
  const removidos: string[] = [];
  let baixa = false;
  for (const c of campos) {
    const k = c.chave;
    if (restrito(k)) continue;
    if (invisiveis.includes(k)) {
      if (filtros[k]) removidos.push(c.rotulo);
      delete novos[k];
      continue;
    }
    const r = edicoes[k];
    if (!r) continue;
    const vazio = Array.isArray(r)
      ? !r.length
      : r.op !== "has" &&
        r.op !== "none" &&
        (r.op === "max" || !r.a.trim()) &&
        ((r.op !== "max" && r.op !== "range") || !r.b.trim());
    if (vazio) {
      delete novos[k];
      continue;
    }
    const v = Array.isArray(r) ? r : lerCampo(c, r);
    if (v === null) {
      invalidos.push(k);
      continue;
    }
    if (exigeBaixa(k, v)) baixa = true;
    novos[k] = v;
  }
  const mudarSituacao = baixa && !invisiveis.includes("status") && !restrito("status");
  if (mudarSituacao) novos.status = ["Baixado"];
  const chave = invalidos.length ? null : JSON.stringify(novos);
  const filtrosAtuais = useRef(novos);
  filtrosAtuais.current = novos;
  useEffect(() => {
    setPrevia(null);
    if (!chave) return;
    const controle = new AbortController();
    const timer = window.setTimeout(() => {
      buscarAnimais({ ...base, filtros: filtrosAtuais.current }, controle.signal)
        .then((r) => {
          if (!controle.signal.aborted) setPrevia(r.total);
        })
        .catch(() => {
          if (!controle.signal.aborted) setPrevia("erro");
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controle.abort();
    };
  }, [base, chave]);
  const localizar = (k: string) => {
    const campo = campos.find((c) => c.chave === k);
    setBusca("");
    if (campo) setEixo(campo.eixo);
    requestAnimationFrame(() => {
      const linha = lista.current?.querySelector<HTMLElement>('[data-campo="' + k + '"]');
      linha?.scrollIntoView?.({ block: "center" });
      linha?.querySelector<HTMLElement>("select,button:not([data-slot=toggle]),input")?.focus({ preventScroll: true });
      if (campo?.tipo === "set") setOpcao(k);
    });
  };
  useEffect(() => {
    if (inicial) localizar(inicial);
  }, [inicial]);
  const atualizar = (k: string, v: EstadoCampo | string[]) => setEdicoes((ant) => ({ ...ant, [k]: v }));
  const ocultar = (ks: string[], ocultar: boolean) =>
    setInvisiveis((old) => (ocultar ? [...new Set([...old, ...ks])] : old.filter((k) => !ks.includes(k))));
  function linha(c: Campo) {
    const k = c.chave;
    const estado = valor(c);
    const fixo = restrito(k);
    const oculto = !fixo && invisiveis.includes(k);
    const ativo = !!novos[k] || invalidos.includes(k);
    const unidade = c.unidade ? " (" + c.unidade + ")" : "";
    const aberto = opcao === k;
    const descricao = Array.isArray(estado) && estado.length ? estado.map(rotuloOpcao).join(" ou ") : "Todos";
    return (
      <div className="busca-linha" key={k} data-campo={k} data-ativo={ativo} data-oculto={oculto}>
        <div className="busca-linha-nome">
          {personalizar && (
            <Toggle
              size="sm"
              aria-label={"Exibir " + c.rotulo}
              title={fixo ? "Definido pela tela de origem" : (oculto ? "Exibir " : "Ocultar ") + c.rotulo}
              pressed={!oculto}
              disabled={fixo}
              onPressedChange={(exibir) => ocultar([k], !exibir)}
            >
              {oculto ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </Toggle>
          )}
          <span>
            {c.rotulo}
            {unidade}
          </span>
        </div>
        {fixo ? (
          <span className="busca-fixo">Definido pela tela de origem</span>
        ) : oculto ? (
          <span className="busca-fixo">Oculto</span>
        ) : k === "status" && mudarSituacao ? (
          <span className="busca-fixo">Baixado pelo filtro de baixa</span>
        ) : (
          <>
            {Array.isArray(estado) ? (
              <Popover
                open={aberto}
                onOpenChange={(abrir) => setOpcao((atual) => (abrir ? k : atual === k ? undefined : atual))}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="busca-abrir-opcoes"
                    aria-label={c.rotulo}
                    aria-haspopup="listbox"
                    aria-description={descricao}
                    onKeyDown={(ev) => {
                      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                        ev.preventDefault();
                        setOpcao(k);
                      }
                    }}
                  >
                    <span title={descricao}>{descricao}</span>
                    <ChevronDown size={16} aria-hidden />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  collisionPadding={12}
                  role="group"
                  aria-label={"Opções de " + c.rotulo}
                  className="busca-menu-opcoes z-[1450]"
                >
                  {aberto && (
                    <OpcoesLinha consulta={base} campo={c} marcados={estado} alterar={(v) => atualizar(k, v)} />
                  )}
                </PopoverContent>
              </Popover>
            ) : (
              <div className="busca-editor busca-controles-linha">
                <EntradasCriterio linha campo={c} estado={estado} alterar={(v) => atualizar(k, v)} />
              </div>
            )}
            {ativo && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Limpar " + c.rotulo}
                onClick={() => atualizar(k, c.tipo === "set" ? [] : estadoInicial(c))}
              >
                <X size={16} />
              </Button>
            )}
            {invalidos.includes(k) && <span className="busca-invalido">Confira os valores e a ordem dos limites.</span>}
          </>
        )}
      </div>
    );
  }
  return (
    <ModalTerrano
      titulo="Filtros avançados"
      rotuloFechar="Fechar filtros avançados"
      contexto={null}
      alturaFixa
      largura="ampla"
      corpoLivre
      className="busca-auxiliar busca-avancada z-[1440]"
      overlayClassName="z-[1430]"
      icone={SlidersHorizontal}
      onFechar={cancelar}
      rodape={
        <>
          <div className="busca-contagem" role="status">
            {invalidos.length ? (
              <button onClick={() => localizar(invalidos[0])}>Revisar {nomeCampo(invalidos[0])}</button>
            ) : previa === "erro" ? (
              "Prévia indisponível"
            ) : previa === null ? (
              "Consultando…"
            ) : previa === 1 ? (
              "1 animal corresponde"
            ) : (
              previa + " animais correspondem"
            )}
          </div>
          <Button variant="outline" onClick={cancelar}>
            Cancelar
          </Button>
          <Button disabled={!!invalidos.length} onClick={() => aplicar(novos, invisiveis)}>
            Aplicar filtros
          </Button>
        </>
      }
    >
      <div className="busca-catalogo-topo">
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="Procurar filtro"
            placeholder="Procurar filtro"
            value={busca}
            onChange={(ev) => {
              setBusca(ev.target.value);
              setOpcao(undefined);
              if (lista.current) lista.current.scrollTop = 0;
            }}
          />
        </label>
        <Button variant="outline" aria-pressed={personalizar} onClick={() => setPersonalizar(!personalizar)}>
          <Settings2 size={16} />
          Personalizar
        </Button>
      </div>
      {personalizar && (
        <div className="busca-visibilidade">
          <span>Use o olho para exibir ou ocultar filtros.</span>
          <Button variant="ghost" onClick={() => setInvisiveis([])}>
            Restaurar todos os filtros
          </Button>
        </div>
      )}
      {removidos.length > 0 && (
        <p className="busca-removidos" role="status">
          Ao aplicar, serão removidos da consulta {removidos.join(", ")}.
        </p>
      )}
      <div className="busca-catalogo-conteudo">
        <nav className="busca-catalogo-eixos" aria-label="Eixos de filtros">
          {eixos.map((e) => {
            const total = visiveis.filter((c) => c.eixo === e).length;
            const ativos = campos.filter((c) => c.eixo === e && novos[c.chave] && !restrito(c.chave)).length;
            const Icone = icones[e];
            return (
              <button
                type="button"
                key={e}
                aria-label={e}
                aria-pressed={selecionado === e}
                disabled={!total}
                title={
                  e +
                  " · " +
                  total +
                  (total === 1 ? " filtro" : " filtros") +
                  (ativos ? " · " + ativos + (ativos === 1 ? " ativo" : " ativos") : "")
                }
                onClick={() => {
                  if (e === selecionado) return;
                  setEixo(e);
                  setOpcao(undefined);
                }}
              >
                <Icone size={18} aria-hidden />
                <span>{e}</span>
                <span className="busca-eixo-total">{total}</span>
              </button>
            );
          })}
        </nav>
        <div
          className="busca-catalogo-lista"
          ref={lista}
          onScroll={(ev) => {
            if (!opcao || ev.target !== ev.currentTarget) return;
            const ancora = ev.currentTarget
              .querySelector(".busca-abrir-opcoes[aria-expanded=true]")
              ?.getBoundingClientRect();
            const area = ev.currentTarget.getBoundingClientRect();
            if (ancora && (ancora.bottom <= area.top || ancora.top >= area.bottom)) setOpcao(undefined);
          }}
          key={selecionado}
          role="region"
          aria-label={selecionado ? "Filtros de " + selecionado : "Filtros encontrados"}
        >
          {!itens.length ? (
            <p>Nenhum filtro disponível. Confira a personalização ou o termo pesquisado.</p>
          ) : (
            <>
              <div className="busca-cabecalho-eixo">
                <h3>{selecionado}</h3>
                {personalizar && !termo && livres.length > 0 && (
                  <Button
                    variant="ghost"
                    aria-label={(todosOcultos ? "Exibir " : "Ocultar ") + selecionado}
                    onClick={() => ocultar(livres, !todosOcultos)}
                  >
                    {todosOcultos ? "Exibir eixo" : "Ocultar eixo"}
                  </Button>
                )}
              </div>
              {grupos.map((g) => (
                <section key={g} className="busca-catalogo-grupo">
                  <h4>{g}</h4>
                  {itens.filter((c) => c.grupo === g).map(linha)}
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </ModalTerrano>
  );
}
