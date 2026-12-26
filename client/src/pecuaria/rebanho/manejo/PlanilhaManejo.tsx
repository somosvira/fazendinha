import { useLayoutEffect, useRef, useState } from "react";
import { RotateCcw, Search, Undo2, X } from "lucide-react";
import { DatePicker, interpretarDataDigitada } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { normalizarBusca } from "@/lib/normalizarBusca";
import { StatusManejo } from "./StatusManejo";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AtalhosPlanilha, Escolha, EscolhaPesquisavel, Texto } from "./CamposPlanilha";
import { controle, editavel, normalizarOpcao, type Edicao } from "./celulasPlanilha";
import { navegarGrade } from "./navegarGrade";
import { useSelecaoPlanilha } from "./useSelecaoPlanilha";
import { useSaidaPlanilha } from "./useSaidaPlanilha";
import "./planilha-manejo.css";
import "./manejo-coletivo.css";

export type LinhaManejo = {
  id: string;
  animal: string;
  detalhe?: string;
  estado?: string;
  iniciada?: boolean;
  protegida?: boolean;
  erro?: string;
  bloqueada?: boolean;
  valores: Record<string, string>;
};

type Opcoes = { valor: string; rotulo: string }[];
export type ColunaManejo = {
  campo: string;
  titulo: string;
  largura?: number;
  limite?: number;
  tipo?: "texto" | "decimal" | "data" | "hora" | "lista";
  opcoes?: Opcoes | ((linha: LinhaManejo) => Opcoes);
  pesquisavel?: boolean;
  obrigatoria?: boolean | ((linha: LinhaManejo) => boolean);
  bloqueada?: (linha: LinhaManejo) => boolean;
  placeholder?: string;
};

export type EdicaoManejo = Pick<Edicao, "id" | "campo" | "valor">;
type Props = {
  titulo: string;
  tituloGrade?: string;
  grupos?: { titulo: string; campo: string }[];
  /** Invalida o desfazer quando o padrão do grupo muda, sem perder a busca e a rolagem. */
  contextoEdicao?: string;
  linhas: LinhaManejo[];
  colunas: ColunaManejo[];
  bloqueada?: boolean;
  onRetirar?: (id: string) => void;
  onLimpar?: (id: string) => void;
  /** O consumidor pode devolver a restauração do rascunho, inclusive das exceções fora da grade. */
  onEditar: (edicoes: EdicaoManejo[], origem: "digitacao" | "bloco" | "desfazer") => void | (() => void);
};

export function GuardaManejo({ alterado, ocupado, envioPendente }: { alterado: boolean; ocupado: boolean; envioPendente?: boolean }) {
  const [descartar, setDescartar] = useState(false);
  const operacao = useRef(ocupado);
  useLayoutEffect(() => { operacao.current = ocupado; }, [ocupado]);
  const { responderSaida } = useSaidaPlanilha(true, alterado || ocupado || !!envioPendente, operacao, setDescartar);
  return <ConfirmDialog open={descartar} title={envioPendente ? "Sair com envio sem confirmação?" : "Descartar alterações?"}
    message={envioPendente
      ? "O servidor pode ter gravado os dados. Se descartar o rascunho, confira o histórico antes de lançar novamente."
      : "Ao sair, você perderá os dados que ainda não salvou nesta planilha."}
    confirmLabel="Descartar" cancelLabel={envioPendente ? "Manter rascunho" : "Continuar editando"} focoInicial="cancelar" tone="danger"
    onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)}/>;
}

// A colagem deve validar o bloco inteiro antes de mudar qualquer linha.
function valorColado({ valor, referencia }: Edicao, coluna: ColunaManejo, linha: LinhaManejo) {
  const texto = valor.trim();
  const erro = (motivo: string) => new Error(referencia + " · " + motivo);
  if (coluna.tipo === "lista") {
    const opcoes = typeof coluna.opcoes === "function" ? coluna.opcoes(linha) : coluna.opcoes;
    const termo = normalizarOpcao(texto);
    const encontradas = opcoes?.filter(o => o.valor && normalizarOpcao(o.rotulo) === termo);
    if (encontradas?.length !== 1) throw erro("Escolha uma opção válida.");
    return encontradas[0].valor;
  }
  if (coluna.tipo === "data") {
    const data = interpretarDataDigitada(texto);
    if (!data) throw erro("Use uma data válida no formato dd/mm/aaaa.");
    return data;
  }
  if (coluna.tipo === "hora" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(texto)) {
    throw erro("Use um horário entre 00:00 e 23:59.");
  }
  if (coluna.tipo === "decimal" && !/^-?\d+([.,]\d+)?$/.test(texto)) {
    throw erro("Informe um número sem separador de milhar.");
  }
  return coluna.tipo === "texto" || !coluna.tipo ? valor : texto;
}

type Historico = { quantidade: number } & ({ anteriores: EdicaoManejo[] } | { restaurar: () => void });
const largura = (coluna: ColunaManejo) => coluna.largura ?? (coluna.tipo === "hora" ? 125 : 165);

export function PlanilhaManejo({ titulo, tituloGrade, grupos, contextoEdicao, linhas, colunas, bloqueada, onEditar, onRetirar, onLimpar }: Props) {
  const [retirada, setRetirada] = useState<LinhaManejo>();
  const [busca, setBusca] = useState("");
  const grade = useRef<HTMLDivElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const [grupoAtual, setGrupoAtual] = useState(0);
  const posicoes = useRef<number[]>([]);
  const foco = useRef<number>();
  const mostrarBusca = linhas.length > 12;
  const termo = mostrarBusca && normalizarBusca(busca);
  const visiveis = termo ? linhas.filter(l => normalizarBusca([l.animal, l.detalhe].join(" ")).includes(termo)) : linhas;
  const pendenciasOcultas = termo && linhas.some(l => l.erro && !visiveis.includes(l));
  const acoes = !!(onRetirar || onLimpar);
  const fixas = "var(--pm-matriz) + var(--pm-status) + var(--pm-acoes)";
  function retirar(linha: LinhaManejo, confirmado = false) {
    if (!onRetirar || bloqueada || linha.protegida) return;
    if ((linha.iniciada || linhas.length === 1) && !confirmado) {
      setRetirada(linha);
      return;
    }
    const redefinir = visiveis.length === 1 || linhas.length <= 13;
    const grupo = redefinir ? linhas : visiveis;
    foco.current = Math.min(grupo.indexOf(linha), grupo.length - 2);
    if (redefinir) setBusca("");
    setRetirada(undefined);
    setUltima(undefined);
    onRetirar(linha.id);
  }
  useLayoutEffect(() => {
    if (foco.current == null) return;
    const elemento = grade.current?.querySelectorAll("tbody")[foco.current];
    foco.current = undefined;
    elemento?.querySelector<HTMLElement>('td[data-campo] :is(input:not([type="hidden"]),select:not([aria-hidden]),textarea,button.pm-campo):enabled, .pm-retirar:enabled')?.focus();
  }, [linhas]);

  const [ultima, setUltima] = useState<Historico>();
  const contexto = JSON.stringify([titulo, linhas.map(l => [l.id, l.bloqueada])]);
  const campos = JSON.stringify(colunas.map(c => c.campo));
  useLayoutEffect(() => { setUltima(undefined); }, [contexto, contextoEdicao, bloqueada]);
  // Produtos e origens podem mudar as colunas. Só a restauração do rascunho independe delas.
  useLayoutEffect(() => { setUltima(u => u && "restaurar" in u ? u : undefined); }, [campos]);

  function aplicar(edicoes: Edicao[]) {
    if (bloqueada) return;
    const afetadas = new Set(edicoes.map(e => e.id));
    const anteriores = linhas.filter(l => afetadas.has(l.id)).flatMap(l =>
      colunas.map(({ campo }) => ({ id: l.id, campo, valor: l.valores[campo] ?? "" })));
    // O valor à esquerda pode habilitar o campo seguinte dentro da mesma colagem.
    const simuladas = new Map(linhas.filter(l => afetadas.has(l.id)).map(l => [l.id, { ...l, valores: { ...l.valores } }]));
    const alteracoes = edicoes.map(e => {
      const c = colunas.find(c => c.campo === e.campo);
      const linha = simuladas.get(e.id);
      if (!linha || !c || linha.bloqueada || c.bloqueada?.(linha)) {
        throw new Error(e.referencia + " · Célula protegida ou indisponível. Confira a seleção.");
      }
      const valor = valorColado(e, c, linha);
      linha.valores[e.campo] = valor;
      return { id: e.id, campo: e.campo, valor };
    });
    const restaurar = onEditar(alteracoes, "bloco");
    const quantidade = alteracoes.length;
    setUltima(restaurar ? { restaurar, quantidade } : { anteriores, quantidade });
  }

  function desfazer() {
    if (!ultima || bloqueada) return;
    if ("restaurar" in ultima) ultima.restaurar();
    else onEditar(ultima.anteriores, "desfazer");
    setUltima(undefined);
  }

  const { coluna, eventos, aviso, alca, dica } = useSelecaoPlanilha({ aplicar, desfazer: ultima ? desfazer : undefined });
  const minimo = colunas.reduce((soma, c) => soma + largura(c), 0);
  const larguraTabela = "calc(" + fixas + " + " + minimo + "px)";
  const atalhos = grupos ? colunas.flatMap((c, indice) => {
    const grupo = grupos.find(g => g.campo === c.campo);
    return grupo ? [{ ...grupo, indice: indice + 2 }] : [];
  }) : [];
  function medirGrupos(area: HTMLDivElement) {
    const cabecalho = area.querySelector<HTMLTableRowElement>("thead tr");
    if (!cabecalho || !atalhos.length) return [];
    const status = cabecalho.cells[1];
    // Em telas estreitas apenas o animal permanece fixo.
    const margem = cabecalho.cells[2].offsetLeft - (getComputedStyle(status).position === "sticky" ? 0 : status.offsetWidth);
    return atalhos.map(a => Math.min(area.scrollWidth - area.clientWidth, cabecalho.cells[a.indice].offsetLeft - margem));
  }
  function acompanharGrupo(area: HTMLDivElement) {
    const limites = posicoes.current;
    if (!limites.length) return;
    const inicio = area.scrollLeft;
    setGrupoAtual(anterior => {
      if (Math.abs(limites[anterior] - inicio) <= 2) return anterior;
      if (inicio <= 2) return 0;
      return Math.max(0, limites.filter(x => x <= inicio + 2).length - 1);
    });
  }
  function irPara(i: number, peloTeclado: boolean) {
    const area = painel.current;
    if (!area) return;
    if (peloTeclado) {
      const linhas = area.querySelectorAll<HTMLTableRowElement>("tbody tr");
      for (const linha of linhas) {
        const td = linha.cells[atalhos[i].indice];
        if (editavel(td)) { controle(td)?.focus({ preventScroll: true }); break; }
      }
    }
    posicoes.current = medirGrupos(area);
    area.scrollLeft = posicoes.current[i];
    setGrupoAtual(i);
  }
  useLayoutEffect(() => {
    const area = painel.current;
    const tabela = area?.querySelector("table");
    if (!area || !tabela) return;
    function medir() {
      if (area) {
        area.toggleAttribute("data-horizontal", area.scrollWidth > area.clientWidth);
        posicoes.current = medirGrupos(area);
        acompanharGrupo(area);
      }
    }
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(medir);
    observador.observe(area);
    observador.observe(tabela);
    return () => observador.disconnect();
  }, [campos, JSON.stringify(atalhos)]);

  return <div ref={grade} className="pm-pagina pm-registro pm-manejo" data-acoes={acoes || undefined}>
    <div className="pm-planilha">
      <div className="pm-atalhos">
        {!!atalhos.length && <nav aria-label="Ir para as colunas">
          {atalhos.map((a, i) => <button key={a.campo} type="button" disabled={!visiveis.length}
            aria-current={grupoAtual === i ? "true" : undefined} onClick={e => irPara(i, e.detail === 0)}>{a.titulo}</button>)}
        </nav>}
        {mostrarBusca ? <label className="pm-busca-grupo">
          <Search size={16} aria-hidden/>
          <Input type="search" aria-label="Buscar no grupo" placeholder="Nome ou brinco" value={busca}
            disabled={bloqueada} onChange={e => {
              const invalida = grade.current?.querySelector<HTMLInputElement>('td input:invalid');
              if (!invalida || invalida.reportValidity()) setBusca(e.target.value);
            }}/>
          <span>{visiveis.length} de {linhas.length}</span>
        </label> : !atalhos.length && <strong>{tituloGrade ?? titulo}</strong>}
        {termo && visiveis.length !== linhas.length && <small className="pm-escopo-busca" role="status">
          A revisão também considera as linhas fora da busca.
        </small>}
        {pendenciasOcultas && <button className="text-sm text-destructive underline" type="button" onClick={() => setBusca("")}>
          Mostrar pendências fora da busca
        </button>}
        {dica ? <div role="status" className="pm-dica">{dica}</div> : ultima ?
          <div className="pm-preenchimento">
            <span role="status">{ultima.quantidade === 1 ? "1 célula preenchida" : ultima.quantidade + " células preenchidas"}</span>
            <button type="button" onClick={desfazer}><Undo2 aria-hidden size={16}/>Desfazer</button>
          </div> : <AtalhosPlanilha arrastavel={!!alca}/>}
      </div>
      <div className="pm-rolagem" ref={painel} hidden={!visiveis.length}
        onScroll={atalhos.length ? e => acompanharGrupo(e.currentTarget) : undefined}>
        <table aria-label={titulo} className="pm-tabela" onKeyDown={navegarGrade} {...eventos}
          style={atalhos.length ? { width: larguraTabela, minWidth: "100%" } : { width: "100%", minWidth: larguraTabela }}>
          <colgroup>
            <col style={{ width: "var(--pm-matriz)" }}/>
            <col style={{ width: "var(--pm-status)" }}/>
            {colunas.map(c => <col key={c.campo} style={{ width: atalhos.length ? largura(c) : "calc((100% - (" + fixas + ")) * " + largura(c) / minimo + ")" }}/>)}
            {acoes && <col style={{ width: "var(--pm-acoes)" }}/>}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pm-matriz">Animal</th>
              <th scope="col" className="pm-status">Status</th>
              {colunas.map((c, i) => <th key={c.campo} scope="col" data-ativa={coluna === i + 2 || undefined}>{c.titulo}{c.obrigatoria === true && <b aria-hidden> *</b>}</th>)}
              {acoes && <th scope="col" className="pm-acoes">Ações</th>}
            </tr>
          </thead>
          {visiveis.map((linha, i) => {
            const podeRetirar = !!onRetirar && !bloqueada && !linha.protegida;
            const inativa = linha.estado === "Em branco" || linha.estado === "Sem alteração";
            return <tbody key={linha.id} aria-label={linha.animal} data-estado={linha.erro ? "erro" : undefined}>
            <tr data-matriz={linha.id}>
              <th scope="row" className="pm-matriz">
                <div>
                  <span className="pm-numero" aria-hidden>{i+1}</span>
                  <div>
                    <strong title={linha.animal}>{linha.animal}</strong>
                    {linha.detalhe && <span title={linha.detalhe}>{linha.detalhe}</span>}
                  </div>
                </div>
              </th>
              <td className="pm-status">
                <StatusManejo brinco={linha.animal} iniciado={!inativa && !linha.bloqueada && !!(linha.iniciada || linha.estado)}
                  salvo={linha.protegida} estado={linha.estado} erro={linha.erro}
                  aviso={linha.bloqueada && !linha.protegida ? linha.estado : undefined}
                  onRetirar={podeRetirar ? () => retirar(linha) : undefined}/>
              </td>
              {colunas.map(c => {
                const valor = linha.valores[c.campo] ?? "";
                const travada = bloqueada || linha.bloqueada || c.bloqueada?.(linha);
                const obrigatorio = typeof c.obrigatoria === "function" ? c.obrigatoria(linha) : c.obrigatoria;
                const mudar = (valor: string) => {
                  if (travada) return;
                  const restaurar = onEditar([{ id: linha.id, campo: c.campo, valor }], "digitacao");
                  setUltima(restaurar ? { restaurar, quantidade: 1 } : undefined);
                };
                const opcoes = typeof c.opcoes === "function" ? c.opcoes(linha) : c.opcoes;
                const invalido = !!linha.erro && obrigatorio && !valor.trim() && !travada;
                const props = { rotulo: c.titulo, valor, mudar, vazio: c.placeholder, obrigatorio, invalido, desabilitado: travada };
                return <td key={c.campo} data-campo={c.campo}
                  data-lista={c.tipo === "lista" ? "manejo" : undefined}
                  data-dependente={!bloqueada && !linha.bloqueada && c.bloqueada ? c.campo : undefined}
                  className={travada ? "pm-inativa" : undefined}>
                  {typeof c.obrigatoria === "function" && obrigatorio && !travada && !valor &&
                    <b className="pm-obrigatoria" aria-hidden>*</b>}
                  {c.tipo === "lista" && c.pesquisavel ?
                    <EscolhaPesquisavel {...props} opcoes={opcoes ?? []}/> : c.tipo === "lista" ?
                    <Escolha {...props} titulo={opcoes?.find(o => o.valor === valor)?.rotulo ?? c.titulo}>
                      {opcoes?.map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                    </Escolha> : c.tipo === "data" ?
                      <DatePicker abrirNoCampo value={valor} onChange={mudar} aria-label={c.titulo} required={obrigatorio} disabled={travada} aria-invalid={invalido}/>
                    : <Texto {...props} limite={c.limite} decimal={c.tipo === "decimal"} hora={c.tipo === "hora"}/>}
                </td>;
              })}
              {acoes && <td className="pm-acoes">
                {onLimpar && linha.iniciada && !linha.bloqueada && !linha.protegida &&
                  <button type="button" title="Limpar linha" aria-label={"Limpar " + linha.animal} disabled={bloqueada}
                    onClick={() => { setUltima(undefined); onLimpar(linha.id); }}><RotateCcw aria-hidden/></button>}
                {onRetirar && !linha.protegida && <button type="button" className="pm-retirar" disabled={!podeRetirar}
                  title="Retirar da seleção" aria-label={"Retirar " + linha.animal + " da seleção"}
                  onClick={() => retirar(linha)}><X aria-hidden/></button>}
              </td>}
            </tr>
          </tbody>;
          })}
        </table>
      </div>
      {!visiveis.length && termo && <div className="pm-sem-resultado">Nenhum animal encontrado.
        <button type="button" className="underline" onClick={() => setBusca("")}>Limpar busca</button></div>}
      {retirada && <ConfirmDialog open title="Retirar animal da seleção?" contexto={retirada.animal}
        message={linhas.length === 1 ? "O último animal será retirado e os dados desta linha serão descartados." :
          "Os dados desta linha serão descartados. As outras linhas serão mantidas."}
        confirmLabel="Retirar animal" cancelLabel="Manter na planilha" focoInicial="cancelar" tone="danger"
        onConfirm={() => retirar(retirada, true)} onCancel={() => setRetirada(undefined)}/>}
      {alca}
      {aviso && <p role="alert" className="pm-erro">{aviso}</p>}
    </div>
  </div>;
}
