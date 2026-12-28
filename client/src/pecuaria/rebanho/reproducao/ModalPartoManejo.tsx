import { ArrowLeft, Check, ChevronLeft, ChevronRight, ClipboardCheck, Search, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { normalizarBusca } from "@/lib/normalizarBusca";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";
import { usePropriedadesConhecidas } from "../../../api/propriedadesConhecidas";
import "../manejo/planilha-manejo.css";
import { useSaidaPlanilha } from "../manejo/useSaidaPlanilha";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { DatePicker } from "../../../components/DatePicker";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { getHojeISO } from "../../../lib/hoje";
import { listarLotes, RebanhoApiError } from "../api";
import { CampoResponsavel, RESPONSAVEL_VAZIO, type Responsavel } from "../components/CampoResponsavel";
import { prepararRevisaoPartos, type PartoParaRevisao } from "./prepararRevisaoPartos";
import { RevisaoPartos } from "./RevisaoPartos";
import { useSugestaoBezerreiro } from "../bezerreiro/useSugestaoBezerreiro";
import type { Lote } from "../types";
import { registrarParto, type PartoInput } from "./api";
import { candidatas, nomeMatriz, novoRascunho, temRegistro, validarGrupo, type Atualizar, type MatrizPartoManejo } from "./rascunhoPartoManejo";
import { prepararEdicoes, type Edicao, type Rascunhos } from "./edicaoPlanilhaParto";
import { TabelaPartos } from "./TabelaPartos";
import { LinhaParto } from "./LinhaPartoManejo";
import "../manejo/manejo-coletivo.css";
import "./parto-coletivo.css";

export type { MatrizPartoManejo } from "./rascunhoPartoManejo";
const PAGINA = 12;
const CAMPOS_CONTEXTO = new Set([
  "gestacaoId", "tentativaConfirmadaId", "previsaoPartoConferida", "partosConferidosNaData", "declaracaoId", "lactacaoAnterior",
]);

function recusaDefinitiva(erro: unknown, repeticao: boolean): erro is RebanhoApiError {
  if (!(erro instanceof RebanhoApiError)) return false;
  if (!repeticao) return erro.status >= 400 && erro.status < 500 && ![408, 429].includes(erro.status);
  // Conflito de chave ou de recuperação do recibo não garante que o parto foi recusado.
  return erro.status === 422 || (erro.status === 409 && erro.code === "CONFLITO" &&
    (erro.campo === "impacto" || CAMPOS_CONTEXTO.has(erro.campo ?? "")));
}

type Props = {
  animais: MatrizPartoManejo[];
  propriedadeId: number;
  onFechar: () => void;
  onSalvo: (animalIds: string[]) => void;
  onRetirar?: (animalId: string) => void;
};

export function ModalPartoManejo(props: Props) {
  return <RegistroPartoManejo {...props} naPagina={false}/>;
}

export function PlanilhaPartoColetivo(props: Props) {
  return <RegistroPartoManejo {...props} naPagina/>;
}

function RegistroPartoManejo({ animais, propriedadeId, onFechar, onSalvo, onRetirar, naPagina }: Props & { naPagina: boolean }) {
  const [grupo, setGrupo] = useState(() => [...new Map(animais.map(a => [a.animalId, a])).values()]);
  const [revisao, setRevisao] = useState<PartoParaRevisao[]>();
  const botaoRevisar = useRef<HTMLButtonElement>(null);
  const [retirada, setRetirada] = useState<MatrizPartoManejo>();
  const focoAposRetirada = useRef<number>();
  const [rascunhos, setRascunhos] = useState(() => Object.fromEntries(grupo.map(a => [a.animalId, novoRascunho()])));
  const [ultima, setUltima] = useState<{ anteriores: Rascunhos; quantidade: number }>();
  const [data, setData] = useState(getHojeISO);
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [lotesCarregando, setLotesCarregando] = useState(true);
  const [erroLotes, setErroLotes] = useState("");
  const [repetirLotes, setRepetirLotes] = useState(0);
  const ativos = lotes.filter(l => l.ativo && l.propriedadeId === propriedadeId);
  const sugestao = useSugestaoBezerreiro(propriedadeId, true, ativos);
  const destinos = { lotes: sugestao.perfis.map(p => p.loteId), consultando: lotesCarregando || sugestao.carregando, erro: !!(erroLotes || sugestao.erro) };
  const [pagina, setPagina] = useState(0);
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [descartar, setDescartar] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [destacadas, setDestacadas] = useState<Set<string>>(() => new Set());
  const operacao = useRef(false);
  const coletivo = naPagina || grupo.length > 1;
  const sitio = usePropriedadesConhecidas().find(s => s.id === propriedadeId);
  const formulario = useRef<HTMLFormElement>(null);
  const idFormulario = useId();
  useEffect(() => {
    let ativo = true;
    setLotesCarregando(true); setErroLotes("");
    void listarLotes(undefined, propriedadeId).then(lista => { if (ativo) { setLotes(lista); setLotesCarregando(false); } }).catch(e => { if (ativo) { setErroLotes(e.message); setLotesCarregando(false); } });
    return () => { ativo = false; };
  }, [propriedadeId, repetirLotes]);
  function aplicar(edicoes: Edicao[]) {
    if (operacao.current) return;
    const alterados = prepararEdicoes(rascunhos, edicoes, data);
    const anteriores = Object.fromEntries(Object.keys(alterados).map(id => [id, rascunhos[id]]));
    setUltima({ anteriores, quantidade: edicoes.length });
    setMensagem("");
    setRascunhos(antes => ({ ...antes, ...alterados }));
  }
  function desfazer() {
    if (operacao.current || !ultima) return;
    setRascunhos(antes => ({ ...antes, ...ultima.anteriores }));
    setUltima(undefined);
  }
  function editar() {
    setMensagem("");
    setUltima(undefined);
  }
  function atualizar(id: string, alteracao: Parameters<Atualizar>[0]) {
    if (typeof alteracao !== "function" && !operacao.current && !("pendenciaPosParto" in alteracao && Object.keys(alteracao).length === 1)) {
      editar();
    }
    setRascunhos(antes => {
      if (!antes[id]) return antes;
      const mudou = typeof alteracao === "function" ? alteracao(antes[id]) : alteracao;
      if (!Object.keys(mudou).length) return antes;
      return { ...antes, [id]: { ...antes[id], ...mudou } };
    });
  }
  const vigentes = grupo.filter(a => !rascunhos[a.animalId].salvo);
  const preenchidos = vigentes.filter(a => temRegistro(rascunhos[a.animalId]));
  const salvos = grupo.length - vigentes.length;
  const pendentes = preenchidos.filter(a => rascunhos[a.animalId].enviado);
  const mudou = preenchidos.length > 0 || (vigentes.length > 0 && !salvos && (data !== getHojeISO() || responsavel.tipo !== "nenhum"));
  const filtrados = grupo.filter(a => normalizarBusca(nomeMatriz(a)).includes(normalizarBusca(busca.trim())));
  const { titulo, responderSaida } = useSaidaPlanilha(naPagina, mudou || ocupado, operacao, setDescartar);
  function voltar() {
    if (ocupado) return;
    void executarComGuardaNavegacao(onFechar);
  }
  function retirar(matriz: MatrizPartoManejo, confirmado = false) {
    const id = matriz.animalId;
    const r = rascunhos[id];
    if (!naPagina || operacao.current || !r || r.salvo || r.enviado) return;
    if (temRegistro(r) && !confirmado) {
      setRetirada(matriz);
      return;
    }
    const restantes = grupo.filter(a => a.animalId !== id);
    const limparBusca = restantes.length <= PAGINA || filtrados.length === 1;
    const lista = limparBusca ? grupo : filtrados;
    const posicao = Math.min(lista.indexOf(matriz), lista.length - 2);
    setRetirada(undefined);
    setUltima(undefined);
    setMensagem("");
    if (limparBusca) setBusca("");
    if (posicao >= 0) {
      setPagina(Math.floor(posicao / PAGINA));
      focoAposRetirada.current = posicao % PAGINA;
    }
    setGrupo(restantes);
    setRascunhos(antes => {
      const copia = { ...antes };
      delete copia[id];
      return copia;
    });
    onRetirar?.(id);
    if (!restantes.length ? !onRetirar : restantes.every(a => rascunhos[a.animalId].salvo)) onFechar();
  }
  useEffect(() => {
    const indice = focoAposRetirada.current;
    if (indice === undefined) return;
    focoAposRetirada.current = undefined;
    const linhas = Array.from(formulario.current?.querySelectorAll("tbody") ?? []);
    const ordem = [...linhas.slice(indice), ...linhas.slice(0, indice).reverse()];
    const alvo = ordem.map(linha => linha.querySelector<HTMLElement>('tr[data-matriz] td:not(.pm-status, .pm-acoes) :is(select, input:not([type="hidden"])):enabled:not([readonly])')).find(Boolean);
    (alvo ?? titulo.current)?.focus({ preventScroll: true });
    alvo?.closest("td")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [grupo, titulo]);
  const focarPendencia = useRef(false);
  useEffect(() => {
    if (!focarPendencia.current || ocupado) return;
    focarPendencia.current = false;
    const linha = formulario.current?.querySelector<HTMLElement>('[data-estado="erro"]');
    const alvo = linha?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled:not([readonly])') ?? linha;
    alvo?.focus();
    alvo?.closest("td")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  function revelar(ids: string[]) {
    focarPendencia.current = true;
    setBusca("");
    setPagina(Math.floor(grupo.findIndex(a => ids.includes(a.animalId)) / PAGINA));
  }
  const errosLocais = validarGrupo(preenchidos, rascunhos, data, responsavel, destinos);
  function voltarDaRevisao() {
    if (operacao.current) return;
    setRevisao(undefined);
    requestAnimationFrame(() => botaoRevisar.current?.focus());
  }

  async function avancar() {
    if (operacao.current || revisao || !preenchidos.length) return;
    // Somente os envios sem resposta podem ser repetidos com a chave original.
    if (pendentes.length) return salvar(pendentes.map(a => rascunhos[a.animalId].enviado!));
    setMensagem("");
    if (errosLocais.size) {
      setDestacadas(new Set(errosLocais.keys()));
      revelar([...errosLocais.keys()]);
      return;
    }
    setDestacadas(new Set());
    operacao.current = true;
    setOcupado(true);
    let itens: PartoParaRevisao[];
    try {
      const resultado = await prepararRevisaoPartos({ preenchidos, rascunhos, propriedadeId, data, responsavel, destinos });
      if (resultado.pendencias.size) {
        for (const [id, alteracao] of resultado.pendencias) atualizar(id, alteracao);
        revelar([...resultado.pendencias.keys()]);
        return;
      }
      itens = resultado.itens;
    } finally {
      operacao.current = false;
      setOcupado(false);
    }
    if (naPagina) setRevisao(itens);
    else await salvar(itens.map(item => item.input));
  }

  async function salvar(envios: PartoInput[]) {
    if (operacao.current || !envios.length || descartar || retirada) return;
    operacao.current = true;
    setOcupado(true);
    setUltima(undefined);
    setMensagem("");
    const sucessos: string[] = [];
    try {
      // Cada confirmação usa o mesmo objeto conferido, inclusive a chave de envio.
      for (const input of envios) {
        const id = input.animalId;
        const repeticao = !!rascunhos[id].enviado;
        atualizar(id, { enviado: input, erro: undefined });
        try {
          const resultado = await registrarParto(input);
          atualizar(id, { salvo: resultado, enviado: undefined, erro: undefined });
          sucessos.push(id);
        } catch (e) {
          const recusado = recusaDefinitiva(e, repeticao);
          const impacto = recusado && e.campo === "impacto";
          const reconferir = recusado && !impacto && (e.status === 409 || CAMPOS_CONTEXTO.has(e.campo ?? ""));
          atualizar(id, { enviado: recusado ? undefined : input, erro: e instanceof Error ? e.message : String(e),
            ...(reconferir ? { contexto: undefined, declaracoes: undefined } : {}),
            ...(impacto || reconferir ? { previa: undefined, cienciaImpacto: false } : {}) });
        }
      }
    } finally {
      operacao.current = false;
      setOcupado(false);
      setRevisao(undefined);
    }
    if (sucessos.length) onSalvo(sucessos);
    const restantes = preenchidos.filter(a => !sucessos.includes(a.animalId));
    setMensagem(`${sucessos.length} ${sucessos.length === 1 ? "parto registrado" : "partos registrados"}${restantes.length ? ` · ${restantes.length} ${restantes.length === 1 ? "pendência" : "pendências"}` : ""}.`);
    if (restantes.length) revelar(restantes.map(a => a.animalId));
    else if (sucessos.length) onFechar();
  }
  function validarCamposVisiveis() {
    const invalida = formulario.current?.querySelector<HTMLInputElement>('input[type="text"]:invalid, input[type="number"]:invalid');
    return !invalida || invalida.reportValidity();
  }
  const inicio = pagina * PAGINA;
  const visiveis = filtrados.slice(inicio, inicio + PAGINA);
  const extras = {
    declaracao: visiveis.some(a => {
      const r = rascunhos[a.animalId];
      return candidatas(r, r.data ?? data).length > 0 || r.crias.some(c => c.animalExistenteId);
    }),
    secagem: visiveis.some(a => !!rascunhos[a.animalId].contexto?.lactacaoAnterior),
  };
  const incompletos = new Map(errosLocais);
  for (const a of preenchidos) {
    const erro = rascunhos[a.animalId].erro;
    if (erro && !incompletos.has(a.animalId)) incompletos.set(a.animalId, erro);
  }
  const bloqueado = ocupado || !preenchidos.length || !pendentes.length && destinos.consultando
    && preenchidos.some(a => rascunhos[a.animalId].dados.desfecho === "NASCIMENTO");
  const revisar = naPagina && !pendentes.length;
  const acao = ocupado ? (revisar ? "Conferindo…" : "Salvando…") : pendentes.length ? "Tentar novamente"
    : revisar ? "Revisar partos" : !coletivo ? "Salvar parto" : `Salvar ${preenchidos.length} ${preenchidos.length === 1 ? "parto" : "partos"}`;
  const quantidade = grupo.length === 1 ? "1 matriz" : `${grupo.length} matrizes`;
  const contexto = [coletivo ? quantidade : nomeMatriz(grupo[0]), sitio?.nome].filter(Boolean).join(" · ");
  const avisoDescarte = pendentes.length ? "Há envios sem confirmação. Confira o histórico antes de refazer esses registros." : "Os dados ainda não salvos serão perdidos.";
  const navegacao = grupo.length > PAGINA && <div className="pm-paginas">
    <label><Search size={16} aria-hidden/>
      <Input type="search" aria-label="Buscar no grupo" placeholder="Nome ou brinco" value={busca} onChange={e => {
        if (!validarCamposVisiveis()) return;
        setBusca(e.target.value); setPagina(0);
      }}/>
    </label>
    <span>{filtrados.length ? inicio + 1 : 0}–{Math.min(inicio + PAGINA, filtrados.length)} de {filtrados.length}</span>
    <Button type="button" variant="outline" size="icon" aria-label="Voltar página" disabled={!pagina} onClick={() => { if (validarCamposVisiveis()) setPagina(p => p - 1); }}><ChevronLeft/></Button>
    <Button type="button" variant="outline" size="icon" aria-label="Avançar página" disabled={inicio + PAGINA >= filtrados.length} onClick={() => { if (validarCamposVisiveis()) setPagina(p => p + 1); }}><ChevronRight/></Button>
  </div>;
  const variasLinhas = vigentes.length > 1;
  const resumoLinha = !preenchidos.length ? "Preencha a linha da matriz"
    : pendentes.length ? "Envio sem confirmação" : incompletos.size ? "Confira os campos destacados"
    : revisar ? "Pronto para revisar" : "Pronto para salvar";
  const rodape = descartar && !naPagina ? <>
    <Button type="button" autoFocus variant="outline" onClick={() => responderSaida(false)}>Continuar editando</Button>
    <Button type="button" variant="destructive" onClick={() => responderSaida(true)}>Descartar</Button>
  </> : <div className="pm-rodape">
    <div role="status">
      <strong>{salvos > 0 && (salvos === 1 ? "1 salvo" : salvos + " salvos")}{salvos > 0 && vigentes.length > 0 && " · "}
        {variasLinhas ? `${preenchidos.length} de ${vigentes.length} linhas iniciadas` : vigentes.length === 1 && resumoLinha}</strong>
      {variasLinhas && <p>{incompletos.size ? incompletos.size === 1 ? "1 linha com pendências" : incompletos.size + " linhas com pendências" : "Linhas em branco serão ignoradas."}</p>}
    </div>
    {!naPagina && <Button type="button" variant="outline" disabled={ocupado} onClick={voltar}>{salvos && !mudou ? "Concluir" : "Cancelar"}</Button>}
    {vigentes.length > 0 && <Button ref={botaoRevisar} type={pendentes.length ? "button" : "submit"} form={idFormulario} disabled={bloqueado}
      onClick={pendentes.length ? () => void avancar() : undefined}>{revisar ? <ClipboardCheck aria-hidden/> : <Check aria-hidden/>}{acao}</Button>}
  </div>;
  // No reenvio, os dados já conferidos são imutáveis. Outros rascunhos podem estar incompletos.
  const campos = <form id={idFormulario} ref={formulario} noValidate={pendentes.length > 0}
    hidden={!!revisao || (!naPagina && descartar)} onKeyDown={e => {
      if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.currentTarget.contains(e.target)) e.preventDefault();
    }} onSubmit={evento => {
      evento.preventDefault();
      if (!bloqueado && !descartar && !retirada) void avancar();
    }}>
      <fieldset disabled={ocupado || !!revisao}>
        <div className={naPagina ? "pm-topo" : undefined}>
        {naPagina && <header className="pm-cabecalho">
          <Button type="button" variant="outline" size="icon" aria-label="Voltar aos animais" onClick={voltar} disabled={ocupado}><ArrowLeft aria-hidden/></Button>
          <div><h2 ref={titulo} tabIndex={-1}>Registrar partos</h2><p>{contexto}</p></div>
        </header>}
        {vigentes.length > 0 && <div className="pm-comum">
          <label className="grid gap-1"><span>{coletivo ? "Data comum" : "Data do parto"}{naPagina && <span aria-hidden className="text-destructive"> *</span>}</span>
            <DatePicker abrirNoCampo aria-label={coletivo ? "Data comum" : "Data do parto"} required value={data} max={getHojeISO()} onChange={v => { editar(); setData(v); }}/>
          </label>
          <div className="pm-responsavel"><CampoResponsavel id="parto-manejo-responsavel" rotulo={naPagina ? "Responsável" : "Responsável pelo parto"} valor={responsavel} onChange={v => { editar(); setResponsavel(v); }}/></div>
        </div>}
        </div>
        {sugestao.erro && <div className="pm-aviso">{sugestao.erro} <button type="button" className="underline" onClick={sugestao.tentar}>Tentar novamente</button></div>}
        {destinos.lotes.length > 0 && <div className="pm-aviso">{destinos.lotes.length === 1 ? "O lote sugerido leva a cria viva ao Bezerreiro. Você pode trocar o lote na linha." : "Escolha o lote de cada cria viva ou selecione Sem lote."}</div>}
        {erroLotes && <div className="pm-aviso"><ErrorBox erro={erroLotes}/><Button type="button" variant="outline" onClick={() => setRepetirLotes(v => v + 1)}>Repetir consulta dos lotes</Button></div>}
        {!naPagina && navegacao}
        {mensagem && <p role="status" className="pm-aviso">{mensagem}</p>}
        <TabelaPartos naPagina={naPagina} coletivo={coletivo} extras={extras} aplicar={aplicar}
          navegacao={naPagina && navegacao} quantidade={ultima?.quantidade} desfazer={ultima ? desfazer : undefined}>
          {visiveis.map((a, i) => <LinhaParto key={a.animalId} numero={inicio + i + 1} coletivo={coletivo}
            pendencia={incompletos.get(a.animalId)} destacar={destacadas.has(a.animalId)} onRetirar={naPagina ? () => retirar(a) : undefined}
            matriz={a} rascunho={rascunhos[a.animalId]} atualizar={alteracao => atualizar(a.animalId, alteracao)}
            dataComum={data} propriedadeId={propriedadeId} lotes={ativos} destinos={destinos} extras={extras}/>)}
        </TabelaPartos>
        {!visiveis.length && <p className="pm-aviso">Nenhuma matriz encontrada. <Button type="button" variant="outline" onClick={() => { setBusca(""); setPagina(0); }}>Limpar busca</Button></p>}
      </fieldset>
  </form>;
  if (naPagina) return <section className="pm-pagina pm-registro pm-parto-coletivo" aria-label={revisao ? "Revisar partos" : "Registrar partos"}>
    {campos}
    {revisao ? <RevisaoPartos itens={revisao} lotes={ativos} sitio={sitio?.nome} ignoradas={vigentes.length - revisao.length}
      ocupado={ocupado} onVoltar={voltarDaRevisao} onConfirmar={() => void salvar(revisao.map(item => item.input))}/>
      : <footer>{rodape}</footer>}
    {retirada && <ConfirmDialog open title="Retirar matriz da seleção?" contexto={nomeMatriz(retirada)}
      message="Os dados digitados para esta matriz serão descartados. As outras linhas serão mantidas."
      confirmLabel="Retirar matriz" cancelLabel="Manter na planilha" focoInicial="cancelar" tone="danger"
      onConfirm={() => retirar(retirada, true)} onCancel={() => setRetirada(undefined)}/>}
    <ConfirmDialog open={descartar} title="Descartar alterações?" message={avisoDescarte}
      confirmLabel="Descartar" cancelLabel="Continuar editando" focoInicial="cancelar" tone="danger"
      onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)}/>
  </section>;
  return <ModalRegistroReprodutivo acao="parto" className="pm-modal pm-registro" titulo={descartar ? "Descartar alterações?" : coletivo ? "Registrar partos" : "Registrar parto"}
    contexto={contexto} largura={descartar ? "compacta" : "maxima"}
    onFechar={() => descartar ? responderSaida(false) : voltar()} bloqueado={ocupado} rodape={rodape}>
    {descartar && <div className="pm-descarte"><TriangleAlert aria-hidden/><p>{avisoDescarte}</p></div>}
    {campos}
  </ModalRegistroReprodutivo>;
}
