import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { ReverterAbertura } from "./ReverterAbertura";
import { ReversaoGestacao, type ComprovanteReversao } from "./ReversaoGestacao";
import { DatePicker } from "../../../components/DatePicker";
import { FormEncerrarLactacao } from "./FormEncerrarLactacao";
import { FormPesoSecagem } from "./FormPesoSecagem";
import { PesoSecagemLactacao } from "./PesoSecagemLactacao";
import { rotuloLactacao } from "../lib/lactacao";
import { CorrigirFato } from "./CorrigirFato";
import { FormLactacao } from "./FormLactacao";
import { useImperativeHandle, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { CalendarDays, ClipboardList, Clock, HeartPulse, Info, Link2, Milk } from "lucide-react";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { formatBRDateISO } from "../../../lib/hoje";
import { Button as BotaoGrade } from "@/components/ui/button";
import { DadoReprodutivo, GradeReprodutiva, RodapeReprodutivo } from "./GradeReprodutiva";
import { diferencaDiasParto } from "./previsao-parto-api";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { MenuAcoesFicha } from "../components/MenuAcoesFicha";
import { SecaoReproducaoAnimal } from "./SecaoReproducaoAnimal";
import { rotulosReprodutivos } from "./HistoricoReprodutivo";
import {
  Button,
  CabecalhoTabela,
  ErrorBox,
  hoje,
  Panel,
  Pill,
} from "../../../financeiro/financeiro-ui";
import {
  classeInput,
  PainelCadastro,
} from "../../../financeiro/PainelCadastro";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { reqV4, type Gestacao, type LactacaoReprodutiva, type PainelReprodutivo, type Restricao } from "./api";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";
type Acao = {
  tipo:
    | "perda"
    | "restricao"
    | "previsao"
    | "vinculo"
    | "identificacao";
  id: string;
  animalId: string;
  propriedadeId?: number | null;
  cria?: { rotulo: string; nascimento: string };
};

const titulosAcao = {
  perda: "Registrar perda gestacional",
  restricao: "Encerrar restrição",
  previsao: "Editar previsão de parto",
  vinculo: "Corrigir vínculo da tentativa",
  identificacao: "Completar identificação da cria",
};

function intervencoesRestritas(acoes: Restricao["acoes"]) {
  return acoes?.length ? acoes.map(acao => rotulosReprodutivos[acao] ?? acao).join(", ") : "Todas as intervenções";
}

function permiteEncerramento(restricao: Restricao) {
  return restricao.status !== "ANULADO" && (!restricao.ate || restricao.ate.slice(0, 10) > hoje());
}

function prazoParto(previsao: string | null | undefined, referencia: string) {
  const dias = previsao ? diferencaDiasParto(previsao, referencia) : NaN;
  if (!Number.isFinite(dias)) return { rotulo: "Prazo", valor: "A definir" };
  if (dias === 0) return { rotulo: "Prazo", valor: "Hoje" };
  return {
    rotulo: dias < 0 ? "Em atraso" : dias === 1 ? "Falta" : "Faltam",
    valor: `${Math.abs(dias)} ${Math.abs(dias) === 1 ? "dia" : "dias"}`,
  };
}

export type ContextoLactacaoFicha = {
  animal: PainelReprodutivo["animais"][number] | undefined;
  lactacoes: LactacaoReprodutiva[];
  gestacao: Gestacao | null | undefined;
  acoes: {
    corrigir: (lactacao: LactacaoReprodutiva) => void;
    encerrar: (lactacao: LactacaoReprodutiva) => void;
    reverter: (lactacao: LactacaoReprodutiva) => void;
    pesoSecagem: (lactacao: LactacaoReprodutiva) => void;
    informarHistorica: () => void;
  } | null;
};

export function AcoesReprodutivas({
  painel,
  animalId,
  podeLancar,
  onMudou,
  propriedadeId: propriedadeContexto,
  modo,
  comporLactacao,
  renderLactacao,
  consultaGestacao,
}: {
  painel: PainelReprodutivo;
  animalId?: string;
  podeLancar: boolean;
  onMudou: () => Promise<void>;
  propriedadeId?: number;
  consultaGestacao?: {
    hoje: string;
    aoReverter?: (resultado: ComprovanteReversao) => void;
    abrirDetalhes?: () => void;
    abrirPerda: MutableRefObject<(() => void) | null>;
  };
  modo?: "gestacao" | "restricoes" | "lactacao" | "crias";
  renderLactacao?: (contexto: ContextoLactacaoFicha) => ReactNode;
  comporLactacao?: (conteudo: ReactNode, acoes: ReactNode) => ReactNode;
}) {
  const [reverter, setReverter] = useState<LactacaoReprodutiva | null>(null);
  const [lactacaoEncerrando, setLactacaoEncerrando] = useState<LactacaoReprodutiva | null>(null);
  const [pesoSecagemMantido, setPesoSecagemMantido] = useState<LactacaoReprodutiva | null>(null);
  const [lactacaoCorrigida, setLactacaoCorrigida] = useState<
    NonNullable<PainelReprodutivo["lactacoes"]>[number] | null
  >(null);
  const [acao, setAcao] = useState<Acao | null>(null);
  const [historicoLactacao, setHistoricoLactacao] = useState<string | null>(null);
  const [previsao, setPrevisao] = useState("");
  const [tentativaId, setTentativaId] = useState("");
  const [brinco, setBrinco] = useState("");
  const [nomeCria, setNomeCria] = useState("");
  const [data, setData] = useState(hoje());
  const [motivo, setMotivo] = useState("");
  const [causaClinica,setCausaClinica]=useState("DESCONHECIDA");
  const [descricaoCausa,setDescricaoCausa]=useState("");
  const [evidenciasPerda, setEvidenciasPerda] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const alterado = useRef(false);
  const enviando = useRef(false);
  const acionador = useRef<HTMLElement | null>(null);
  const [previsaoAnteriorConferida, setPrevisaoAnteriorConferida] = useState<string | null>(null);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const modalMatriz = modo === "gestacao" || modo === "restricoes" || modo === "crias";
  const abrir = (a: Acao) => {
    acionador.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    alterado.current = false;
    setConfirmarDescarte(false);
    const gestacaoEditada = painel.gestacoes?.find(g => g.id === a.id) ?? painel.animais.find(animal => animal.animalId === a.animalId)?.gestacao;
    const anterior = gestacaoEditada?.previsaoParto?.slice(0, 10) ?? null;
    setPrevisaoAnteriorConferida(anterior);
    setChave(crypto.randomUUID());
    setAcao(a);
    setData(hoje());
    setMotivo("");
    setCausaClinica("DESCONHECIDA");setDescricaoCausa("");
    setEvidenciasPerda("");
    setPrevisao(modalMatriz && a.tipo === "previsao" ? anterior ?? "" : "");
    setTentativaId(a.tipo === "vinculo" ? gestacaoEditada?.tentativaId ?? "" : "");
    setBrinco("");
    setNomeCria("");
    setErro(null);
  };
  function fechar() {
    if (enviando.current) return;
    if (modalMatriz && alterado.current) setConfirmarDescarte(true);
    else setAcao(null);
  }
  const nome = (id: string) =>
    painel.animais.find((a) => a.animalId === id)?.brinco ?? "Animal";
  const animal = painel.animais.find(a => a.animalId === animalId);
  const gestacao = painel.gestacoes?.find(g => (animal?.gestacao ? g.id === animal.gestacao.id : g.animalId === animalId && g.status === "VALIDO" && !g.encerradaEm)) ?? animal?.gestacao;
  const gestacaoDoVinculo = acao?.tipo === "vinculo"
    ? painel.gestacoes?.find(g => g.id === acao.id) ?? painel.animais.find(a => a.animalId === acao.animalId)?.gestacao
    : undefined;
  const tentativasDoVinculo = acao?.tipo === "vinculo" ? painel.tentativas.filter(t =>
    t.animalId === acao.animalId && t.status !== "ANULADO" &&
    (!gestacaoDoVinculo?.confirmadaEm || t.data.slice(0, 10) <= gestacaoDoVinculo.confirmadaEm.slice(0, 10))
  ) : [];
  const tentativa = gestacao?.tentativaId ? painel.tentativas.find(t => t.id === gestacao.tentativaId) : null;
  const avaliacao = gestacao ? painel.avaliacoes.filter(a => a.animalId === animalId && a.status !== "ANULADO" && a.gestacaoId === gestacao.id).sort((a, b) => b.data.localeCompare(a.data))[0] : null;
  const lactacoes = (painel.lactacoes ?? []).filter(l => l.animalId === animalId).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const lactacaoAtual = lactacoes.find(l => !l.encerradaEm);
  const restricoes = animal?.restricoes ?? [];
  const gestacaoAtual = modo === "gestacao" && gestacao?.status === "VALIDO" && !gestacao.encerradaEm ? gestacao : null;
  const abrirGestacao = (tipo: "previsao" | "vinculo" | "perda", botao?: HTMLElement) => {
    if (!gestacaoAtual || !animalId || !podeLancar) return;
    abrir({ tipo, id: gestacaoAtual.id, animalId, propriedadeId: gestacaoAtual.propriedadeId });
    if (botao) acionador.current = botao;
  };
  useImperativeHandle(gestacaoAtual && animalId && podeLancar ? consultaGestacao?.abrirPerda : null,
    () => () => abrirGestacao("perda"));

  function dadosGestacao() {
    if (!gestacaoAtual) return null;
    const { confirmadaEm, tentativaId, temTentativaVinculada } = gestacaoAtual;
    // O resumo considera as revisões até a data da ficha, inclusive uma previsão ainda pendente.
    const resumo = animal?.gestacao;
    const previsaoParto = resumo?.id === gestacaoAtual.id && resumo.previsaoParto !== undefined
      ? resumo.previsaoParto : gestacaoAtual.previsaoParto;
    const prazo = prazoParto(previsaoParto, consultaGestacao?.hoje ?? hoje());
    const vinculada = Boolean(tentativaId || temTentativaVinculada);
    const detalhes = consultaGestacao?.abrirDetalhes;
    const sitio = propriedadeContexto ?? animal?.propriedadeId ?? gestacaoAtual.propriedadeId;
    const tentativaRotulo = tentativa ? `${rotulosReprodutivos[tentativa.tipo ?? ""] ?? tentativa.tipo ?? "Tentativa"} · ${formatBRDateISO(tentativa.data)}`
      : vinculada ? "Vínculo fora deste histórico" : "Não informada";
    return <GradeReprodutiva titulo="Dados da gestação" icone={ClipboardList}
      acoes={(detalhes || podeLancar) && <>
        {detalhes && <BotaoGrade type="button" variant="outline" onClick={detalhes}>
          <Info aria-hidden/>Detalhes da previsão
        </BotaoGrade>}
        {podeLancar && <BotaoGrade type="button" variant="outline" onClick={e => abrirGestacao("previsao", e.currentTarget)}>
          <CalendarDays aria-hidden/>Editar previsão
        </BotaoGrade>}
        {podeLancar && <BotaoGrade type="button" variant="outline" onClick={e => abrirGestacao("vinculo", e.currentTarget)}>
          <Link2 aria-hidden/>{vinculada ? "Corrigir vínculo" : "Vincular tentativa"}
        </BotaoGrade>}
        {podeLancar && sitio && animal && consultaGestacao?.aoReverter &&
          <ReversaoGestacao key={gestacaoAtual.id + ":" + sitio} gestacao={gestacaoAtual} propriedadeId={sitio}
            animal={[animal.brinco, animal.nome].filter(Boolean).join(" · ")} tentativa={tentativaRotulo}
            avaliacoes={painel.avaliacoes.filter(a => a.animalId === animalId)}
            hoje={consultaGestacao.hoje} aoReverter={consultaGestacao.aoReverter}/>}
      </>}>
      <DadoReprodutivo rotulo="Previsão de parto" destaque>{previsaoParto ? formatBRDateISO(previsaoParto) : "Pendente"}</DadoReprodutivo>
      <DadoReprodutivo rotulo={prazo.rotulo} destaque>{prazo.valor}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Confirmação">{confirmadaEm ? formatBRDateISO(confirmadaEm) : "Não informada"}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Última avaliação">{avaliacao ? formatBRDateISO(avaliacao.data) : "Não informada"}</DadoReprodutivo>
      <DadoReprodutivo rotulo="Tentativa vinculada" inteiro>
        {tentativaRotulo}
      </DadoReprodutivo>
    </GradeReprodutiva>;
  }

  const crias = painel.partos.filter(p => p.animalId === animalId && p.status !== "ANULADO")
    .flatMap(p => (p.crias ?? []).map((cria, indice) => ({ cria, indice, nascimento: p.data }))
      .filter(({ cria }) => cria.viva && cria.animalId && cria.animal?.identificacaoProvisoria !== false));
  const restricaoEncerrando = acao?.tipo === "restricao"
    ? painel.animais.find(a => a.animalId === acao.animalId)?.restricoes.find(r => r.id === acao.id)
    : undefined;
  const comporConteudoLactacao = comporLactacao ?? ((conteudo: ReactNode, acoes: ReactNode) => <SecaoGeralAnimal id="lactacao-atual-animal" titulo="Lactação atual" icon={Milk} acao={acoes}>{conteudo}</SecaoGeralAnimal>);
  return <>
    {modo === "gestacao" ? <>
      {dadosGestacao()}
      <PerdasGestacionais painel={painel} animalId={animalId} naFicha/>
    </> : modo === "restricoes" ? <div className="repro-restricoes">
      {restricoes.length ? restricoes.map(r => (
        <article key={r.id} className="repro-restricao">
          <div>
            <strong>{rotulosReprodutivos[r.tipo] ?? r.tipo}</strong>
            <p>{r.motivo}</p>
            <small>{r.data ? `Desde ${formatBRDateISO(r.data)}` : "Início não informado"}{r.ate ? ` · Até ${formatBRDateISO(r.ate)}` : ""} · {intervencoesRestritas(r.acoes)}</small>
          </div>
          <Pill>Ativa</Pill>
          {podeLancar && permiteEncerramento(r) && (
            <Button secondary onClick={() => abrir({ tipo: "restricao", id: r.id, animalId: r.animalId, propriedadeId: r.propriedadeId })}>
              Encerrar restrição
            </Button>
          )}
        </article>
      )) : <div className="repro-vazio" role="status"><HeartPulse aria-hidden="true"/><strong>Nenhuma restrição vigente registrada</strong></div>}
    </div> : modo === "lactacao" ? renderLactacao ? renderLactacao({
      animal, lactacoes, gestacao,
      acoes: podeLancar ? {
        corrigir: setLactacaoCorrigida, encerrar: setLactacaoEncerrando, reverter: setReverter,
        pesoSecagem: setPesoSecagemMantido, informarHistorica: () => { if (animalId) setHistoricoLactacao(animalId); },
      } : null,
    }) : comporConteudoLactacao(<><dl className="repro-metricas repro-metricas-com-icone">
        <div><dt><Milk aria-hidden="true"/>Situação produtiva</dt><dd>{rotuloLactacao(animal?.situacaoProdutiva)}</dd></div>
        <div><dt><CalendarDays aria-hidden="true"/>Início da lactação</dt><dd>{lactacaoAtual ? formatBRDateISO(lactacaoAtual.inicio) : animal?.situacaoProdutiva === "SECA" ? "Não se aplica" : "Não informado"}</dd></div>
        <div><dt><Clock aria-hidden="true"/>Dias em lactação</dt><dd>{animal?.situacaoProdutiva === "LACTANTE" && animal.del != null ? `${animal.del} dias` : animal?.situacaoProdutiva === "SECA" ? "Não se aplica" : "Não informado"}</dd></div>
      </dl>
      {lactacoes.filter(l => l.encerradaEm).map(l => <article key={l.id} className="repro-lactacao-encerrada"><div><strong>{formatBRDateISO(l.inicio)} a {formatBRDateISO(l.encerradaEm!)}</strong>{(l.revisaoSecagemPendente || l.encerramentoPorPartoId) && <p>Conferir data da secagem. Médias em revisão.</p>}{l.motivoEncerramento && <p>{textoIdeagri(l.motivoEncerramento)}</p>}</div>{podeLancar && <Button secondary onClick={() => setLactacaoCorrigida(l)}>Corrigir lactação</Button>}<PesoSecagemLactacao lactacao={l} podeLancar={podeLancar} onGerenciar={() => setPesoSecagemMantido(l)}/></article>)}</>, podeLancar ? <MenuAcoesFicha rotulo="Gerenciar lactação" itens={[
      ...(lactacaoAtual ? [
        { id: "corrigir", rotulo: "Corrigir lactação", onSelect: () => setLactacaoCorrigida(lactacaoAtual) },
        ...(lactacaoAtual.partoId && lactacaoAtual.propriedadeId && (!propriedadeContexto || lactacaoAtual.propriedadeId === propriedadeContexto)
          ? [{ id: "reverter-abertura", rotulo: "Reverter abertura", onSelect: () => setReverter(lactacaoAtual) }] : []),
        { id: "encerrar", rotulo: "Encerrar lactação", onSelect: () => setLactacaoEncerrando(lactacaoAtual) },
      ] : []),
      ...(animalId ? [{ id: "historica", rotulo: "Informar lactação histórica", onSelect: () => setHistoricoLactacao(animalId) }] : []),
    ]}/> : undefined) : modo === "crias" ? <>{podeLancar && crias.map(({ cria, indice, nascimento }) => {
      const rotulo = ["Cria " + (indice + 1), cria.animal?.brinco ?? cria.brinco ?? "Cadastro provisório"].join(" · ");
      return <div className="repro-cria-identificacao" key={cria.animalId}>
        <span>{rotulo}</span>
        <BotaoGrade variant="outline" onClick={e => {
          abrir({ tipo: "identificacao", id: cria.animalId!, animalId: cria.animalId!, cria: { rotulo, nascimento } });
          acionador.current = e.currentTarget;
        }}>Completar identificação da cria</BotaoGrade>
      </div>;
    })}</> : <Panel>
      <CabecalhoTabela titulo="Gestação, restrições e lactação" />
      <div className="p-4 space-y-4">
        {painel.animais
          .filter((a) => !animalId || a.animalId === animalId)
          .map((a) => (
            <section className="text-sm space-y-2" key={a.animalId}>
              <h3 className="font-semibold">{a.brinco}</h3>
              <div className="flex flex-wrap items-center gap-3">
                <span>{a.situacaoProdutiva === "LACTANTE" && a.del != null
                  ? `Lactante · DEL ${a.del} (D0)`
                  : rotuloLactacao(a.situacaoProdutiva)}</span>
                {a.diasPosParto != null && <span>{a.diasPosParto} dias após o último parto</span>}
                {podeLancar && <Button secondary onClick={() => setHistoricoLactacao(a.animalId)}>Informar lactação histórica</Button>}
              </div>
              {a.gestacao && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Gestação aberta · previsão{" "}
                    {a.gestacao.previsaoParto?.slice(0, 10) ?? "não informada"}
                  </span>
                  {podeLancar && (
                    <Button
                      secondary
                      onClick={() =>
                        abrir({
                          tipo: "perda",
                          id: a.gestacao!.id,
                          animalId: a.animalId,
                        })
                      }
                    >
                      Registrar perda
                    </Button>
                  )}
                  {podeLancar && (
                    <>
                      <Button
                        secondary
                        onClick={() =>
                          abrir({
                            tipo: "previsao",
                            id: a.gestacao!.id,
                            animalId: a.animalId,
                          })
                        }
                      >
                        Editar previsão
                      </Button>
                      <Button
                        secondary
                        onClick={() =>
                          abrir({
                            tipo: "vinculo",
                            id: a.gestacao!.id,
                            animalId: a.animalId,
                          })
                        }
                      >
                        Corrigir vínculo da tentativa
                      </Button>
                    </>
                  )}
                </div>
              )}
              {a.restricoes.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap justify-between items-center gap-3"
                >
                  <span>
                    <Pill>{rotulosReprodutivos[r.tipo] ?? r.tipo}</Pill> {r.motivo} ·{" "}
                    {intervencoesRestritas(r.acoes)}
                  </span>
                  {podeLancar && permiteEncerramento(r) && (
                    <Button
                      secondary
                      onClick={() =>
                        abrir({
                          tipo: "restricao",
                          id: r.id,
                          animalId: a.animalId,
                          propriedadeId: r.propriedadeId,
                        })
                      }
                    >
                      Encerrar restrição
                    </Button>
                  )}
                </div>
              ))}
            </section>
          ))}
        <PerdasGestacionais painel={painel} animalId={animalId}/>
        {painel.lactacoes
          ?.filter((l) => !animalId || l.animalId === animalId)
          .map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm"
            >
              <span>
                {nome(l.animalId)} · lactação desde {l.inicio.slice(0, 10)} ·{" "}
                {l.encerradaEm
                  ? `encerrada ${l.encerradaEm.slice(0, 10)}`
                  : "aberta"}
              </span>
              {podeLancar && (
                <Button secondary onClick={() => setLactacaoCorrigida(l)}>
                  Corrigir lactação
                </Button>
              )}
              {podeLancar && !l.encerradaEm && (
                <Button
                  secondary
                  onClick={() => setLactacaoEncerrando(l)}
                >
                  Encerrar lactação
                </Button>
              )}
              <PesoSecagemLactacao lactacao={l} podeLancar={podeLancar} onGerenciar={() => setPesoSecagemMantido(l)} />
            </div>
          ))}
        {painel.partos
          .filter((p) => !animalId || p.animalId === animalId)
          .flatMap((p) =>
            (p.crias ?? [])
              .filter((c) => c.viva && c.animalId)
              .map((c) => (
                <div
                  key={c.animalId}
                  className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm"
                >
                  <span>
                    Cria de {nome(p.animalId)} ·{" "}
                    {c.animal?.brinco ?? c.brinco ?? "Cadastro provisório"}
                  </span>
                  {podeLancar &&
                    c.animal?.identificacaoProvisoria !== false && (
                      <Button
                        secondary
                        onClick={() =>
                          abrir({
                            tipo: "identificacao",
                            id: c.animalId!,
                            animalId: c.animalId!,
                          })
                        }
                      >
                        Completar identificação da cria
                      </Button>
                    )}
                </div>
              )),
          )}
      </div>
    </Panel>}
      {reverter && <ReverterAbertura lactacao={reverter} onFechar={() => setReverter(null)} onSalvo={async () => { await onMudou(); setReverter(null); }} />}
      {lactacaoEncerrando && <FormEncerrarLactacao key={`${lactacaoEncerrando.id}:${propriedadeContexto ?? animal?.propriedadeId ?? lactacaoEncerrando.propriedadeId ?? ""}`} lactacao={lactacaoEncerrando} animalRotulo={nome(lactacaoEncerrando.animalId)} propriedadeId={propriedadeContexto ?? animal?.propriedadeId ?? lactacaoEncerrando.propriedadeId ?? undefined} onFechar={() => setLactacaoEncerrando(null)} onSalvo={async () => { await onMudou(); setLactacaoEncerrando(null); }} />}
      {pesoSecagemMantido && <FormPesoSecagem key={`${pesoSecagemMantido.id}:${pesoSecagemMantido.encerramentoPropriedadeId ?? pesoSecagemMantido.propriedadeId ?? propriedadeContexto ?? ""}`} lactacao={pesoSecagemMantido} propriedadeId={pesoSecagemMantido.encerramentoPropriedadeId ?? pesoSecagemMantido.propriedadeId ?? propriedadeContexto} onFechar={() => setPesoSecagemMantido(null)} onSalvo={async () => { await onMudou(); setPesoSecagemMantido(null); }} />}
      {historicoLactacao && <FormLactacao animalId={historicoLactacao} partos={painel.partos} propriedadeId={propriedadeContexto}
        onFechar={() => setHistoricoLactacao(null)}
        onSalvo={() => { setHistoricoLactacao(null); void onMudou(); }} />}
      {lactacaoCorrigida && (
        <CorrigirFato
          tipo="lactacao"
          id={lactacaoCorrigida.id}
          animalId={lactacaoCorrigida.animalId}
          propriedadeId={(lactacaoCorrigida.revisaoSecagemPendente ? propriedadeContexto ?? getPropriedadeAtiva() : null) ?? lactacaoCorrigida.encerramentoPropriedadeId ?? lactacaoCorrigida.propriedadeId}
          partoInicial={lactacaoCorrigida.partoId}
          onFechar={() => setLactacaoCorrigida(null)}
          onSalvo={() => {
            setLactacaoCorrigida(null);
            void onMudou();
          }}
        />
      )}
      {acao && (
        <PainelAcaoReprodutiva acao={acao} modalMatriz={modalMatriz}
          animal={acao.cria?.rotulo ?? (animal ? [animal.brinco, animal.nome].filter(Boolean).join(" · ") : nome(acao.animalId))}
          contexto={acao.cria ? [animal?.brinco && `Matriz ${animal.brinco}`, `Parto de ${formatBRDateISO(acao.cria.nascimento)}`].filter(Boolean).join(" · ") : undefined}
          temVinculo={Boolean(gestacao?.tentativaId || gestacao?.temTentativaVinculada)} removendoPrevisao={!previsao && Boolean(previsaoAnteriorConferida)}
          ocupado={ocupado} onFechar={fechar} retornoFoco={acionador.current}>
          <form
            id="acao-reproducao"
            className="grid gap-4"
            onChange={() => { alterado.current = true; }}
            onSubmit={(e) => {
              e.preventDefault();
              if (enviando.current || !podeLancar) return;
              const propriedadeId = acao.tipo === "previsao"
                ? propriedadeContexto ?? getPropriedadeAtiva() ?? acao.propriedadeId
                : acao.propriedadeId ?? propriedadeContexto ?? getPropriedadeAtiva();
              if (!propriedadeId) {
                setErro("Selecione um sítio.");
                return;
              }
              enviando.current = true;
              setOcupado(true);
              setErro(null);
              const corpo =
                acao.tipo === "previsao"
                  ? {
                      propriedadeId,
                      previsaoParto: previsao || null,
                      motivo,
                      origem: "CORRECAO",
                      ...(modalMatriz ? { previsaoAnteriorConferida } : {}),
                    }
                  : acao.tipo === "vinculo"
                    ? {
                        propriedadeId,
                        tentativaId: tentativaId || null,
                        motivo,
                      }
                    : acao.tipo === "identificacao"
                      ? { propriedadeId, brinco, nome: nomeCria || undefined }
                      : acao.tipo === "perda"
                        ? {
                            chave,
                            propriedadeId,
                            animalId: acao.animalId,
                            gestacaoId: acao.id,
                            causaClinica: {estado:causaClinica,...(descricaoCausa.trim()?{descricao:descricaoCausa.trim()}: {}),
                              evidencias: evidenciasPerda.split("\n").map(e => e.trim()).filter(Boolean)},
                            data,
                            motivo,
                          }
                        : { propriedadeId, data, motivo };
              const path =
                acao.tipo === "previsao" || acao.tipo === "vinculo"
                  ? `/reproducao/gestacoes/${acao.id}/${acao.tipo === "previsao" ? "previsao" : "vinculo"}`
                  : acao.tipo === "identificacao"
                    ? `/reproducao/crias/${acao.id}/identificacao`
                    : acao.tipo === "perda"
                      ? "/reproducao/perdas"
                      : `/reproducao/${acao.tipo === "restricao" ? "restricoes" : "lactacoes"}/${acao.id}/encerramento`;
              reqV4(path, corpo)
                .then(async () => {
                  setAcao(null);
                  await onMudou();
                })
                .catch((e) => setErro(e.message))
                .finally(() => { enviando.current = false; setOcupado(false); });
            }}
          >
            <ErrorBox erro={erro} />
            {!modalMatriz && <p className="text-sm">
              Animal {nome(acao.animalId)}.
            </p>}
            {modalMatriz && restricaoEncerrando && <div className="modal-terrano-faixa">
              <strong>{rotulosReprodutivos[restricaoEncerrando.tipo] ?? restricaoEncerrando.tipo}</strong>
              <span>{restricaoEncerrando.motivo}</span>
              {restricaoEncerrando.ate && <span>Até {formatBRDateISO(restricaoEncerrando.ate)}</span>}
            </div>}
            {modalMatriz && acao.tipo !== "restricao" && acao.tipo !== "identificacao" && gestacao?.confirmadaEm && <div className="modal-terrano-faixa">
              <strong>Gestação confirmada</strong>
              <span><time dateTime={gestacao.confirmadaEm.slice(0, 10)}>{formatBRDateISO(gestacao.confirmadaEm)}</time></span>
            </div>}
            {["perda", "restricao"].includes(acao.tipo) && (
              <label>
                {modalMatriz ? acao.tipo === "perda" ? "Data da perda" : "Data do encerramento" : "Data"}
                <DatePicker required className="mt-1.5" popoverClassName={modalMatriz ? "z-[1350]" : undefined} value={data} max={restricaoEncerrando?.ate ? hoje() : undefined} min={(acao.tipo === "perda" ? gestacao?.confirmadaEm : restricaoEncerrando?.data)?.slice(0, 10)}
                  onChange={valor => { alterado.current = true; setData(valor); }} />
              </label>
            )}
            {acao.tipo === "previsao" && (
              <label>
                Previsão (vazio remove a previsão)
                <DatePicker className="mt-1.5" popoverClassName={modalMatriz ? "z-[1350]" : undefined} value={previsao} min={gestacao?.confirmadaEm?.slice(0, 10)}
                  onChange={valor => { alterado.current = true; setPrevisao(valor); }} />
              </label>
            )}
            {acao.tipo === "vinculo" && (
              <label>
                {modalMatriz && tentativa && <span className="mb-3 block rounded-lg bg-muted p-3 text-sm">
                  Vínculo atual · {rotulosReprodutivos[tentativa.tipo ?? ""] ?? "Tentativa"} · {formatBRDateISO(tentativa.data)}
                </span>}
                Tentativa comprovada
                <SelectCampo
                  className={classeInput}
                  value={tentativaId}
                  onValueChange={valor => { alterado.current = true; setTentativaId(valor); }}
                >
                  <option value="">Vínculo desconhecido</option>
                  {gestacaoDoVinculo?.tentativaId && !tentativasDoVinculo.some(t => t.id === gestacaoDoVinculo.tentativaId) &&
                    <option value={gestacaoDoVinculo.tentativaId}>Vínculo atual fora deste histórico</option>}
                  {tentativasDoVinculo.map((t) => (
                      <option key={t.id} value={t.id}>
                        {formatBRDateISO(t.data)} · {rotulosReprodutivos[t.tipo ?? ""] ?? t.tipo}
                      </option>
                    ))}
                </SelectCampo>
              </label>
            )}
            {acao.tipo === "identificacao" ? (
              <>
                <label>
                  Brinco definitivo
                  <input
                    className={classeInput}
                    required
                    maxLength={39}
                    value={brinco}
                    onChange={(e) => setBrinco(e.target.value)}
                  />
                </label>
                <label>
                  Nome (opcional)
                  <input
                    className={classeInput}
                    maxLength={120}
                    value={nomeCria}
                    onChange={(e) => setNomeCria(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <label>
                Motivo
                <textarea
                  required
                  minLength={5}
                  className={classeInput}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                />
              </label>
            )}
            {acao.tipo === "perda" && <>
              <section className={modalMatriz ? "modal-terrano-secao" : "grid gap-3"} aria-label="Causa e evidências">
                <label>Causa clínica
                  <SelectCampo className={classeInput} value={causaClinica} onValueChange={valor => { alterado.current = true; setCausaClinica(valor); }}>
                    <option value="DESCONHECIDA">Desconhecida</option><option value="SUSPEITA">Suspeita</option><option value="CONFIRMADA">Confirmada</option>
                  </SelectCampo>
                </label>
                <label>Descrição da causa (quando conhecida)
                  <textarea className={classeInput} value={descricaoCausa} required={causaClinica !== "DESCONHECIDA"} minLength={2} maxLength={1000} onChange={e => setDescricaoCausa(e.target.value)}/>
                </label>
                <label>Evidências e referências (opcional, uma por linha)
                  <textarea className={classeInput} rows={3} value={evidenciasPerda} onChange={e => setEvidenciasPerda(e.target.value)}/>
                </label>
              </section>
            </>}
          </form>
        </PainelAcaoReprodutiva>
      )}
      {modalMatriz && <ConfirmDialog open={confirmarDescarte} title="Descartar alterações?"
        message="Os dados preenchidos neste lançamento serão descartados."
        confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger"
        camada="sobreDetalhe" focoInicial="cancelar"
        onConfirm={() => { setConfirmarDescarte(false); setAcao(null); }}
        onCancel={() => setConfirmarDescarte(false)}/>}
  </>;
}

function PainelAcaoReprodutiva({ acao, modalMatriz, animal, contexto, temVinculo, removendoPrevisao, ocupado, onFechar, retornoFoco, children }: {
  acao: Acao;
  modalMatriz: boolean;
  animal: string;
  contexto?: string;
  temVinculo: boolean;
  removendoPrevisao: boolean;
  ocupado: boolean;
  onFechar: () => void;
  retornoFoco: HTMLElement | null;
  children: ReactNode;
}) {
  const titulo = acao.tipo === "vinculo" && modalMatriz && !temVinculo ? "Vincular tentativa" : titulosAcao[acao.tipo];
  const rotulo = {
    perda: "Registrar perda",
    restricao: "Encerrar restrição",
    previsao: removendoPrevisao ? "Remover previsão" : "Salvar previsão",
    vinculo: temVinculo ? "Salvar vínculo" : "Vincular tentativa",
    identificacao: "Salvar identificação",
  }[acao.tipo];
  const rodape = modalMatriz ? <RodapeReprodutivo fechar={<BotaoGrade variant="outline" type="button" disabled={ocupado} onClick={onFechar}>
    {acao.tipo === "identificacao" ? "Cancelar" : "Voltar"}
  </BotaoGrade>}>
    <BotaoGrade type="submit" form="acao-reproducao" disabled={ocupado}>{rotulo}</BotaoGrade>
  </RodapeReprodutivo> : <Button type="submit" form="acao-reproducao" disabled={ocupado}>Confirmar</Button>;
  return modalMatriz
    ? <ModalRegistroReprodutivo elevado acao={acao.tipo}
        titulo={titulo} animal={animal} contexto={contexto} bloqueado={ocupado} retornoFoco={retornoFoco} onFechar={onFechar} rodape={rodape}>
        {children}
      </ModalRegistroReprodutivo>
    : <PainelCadastro aberto titulo={titulo} onFechar={onFechar} bloqueado={ocupado} rodape={rodape}>{children}</PainelCadastro>;
}

function PerdasGestacionais({ painel, animalId, naFicha = false }: { painel: PainelReprodutivo; animalId?: string; naFicha?: boolean }) {
  const perdas = (painel.gestacoes ?? []).filter(g => g.tipoEncerramento === "PERDA" && (!animalId || g.animalId === animalId));
  if (!perdas.length) return null;
  const conteudo = perdas.map(g => <article key={g.id} className="repro-perda-gestacional">
    <div><strong>{g.encerradaEm ? formatBRDateISO(g.encerradaEm) : "Data não informada"}</strong><Pill>{g.status === "ANULADO" ? "Anulada" : "Perda registrada"}</Pill></div>
    {!naFicha && <p>{g.animal?.brinco ?? g.animal?.nome ?? painel.animais.find(a => a.animalId === g.animalId)?.brinco ?? "Animal"}</p>}
    <p>{g.motivoEncerramento ?? "Explicação histórica não informada"}</p>
    <p>Causa clínica: {g.causaClinica ? { DESCONHECIDA: "Desconhecida", SUSPEITA: "Suspeita", CONFIRMADA: "Confirmada" }[g.causaClinica.estado] : "Não informada"}</p>
    {g.causaClinica?.descricao && <p>{g.causaClinica.descricao}</p>}
    {g.causaClinica?.evidencias?.length ? <ul>{g.causaClinica.evidencias.map((e, i) => <li key={i}>{e}</li>)}</ul> : <p>Evidências não informadas.</p>}
  </article>);
  return naFicha ? <SecaoReproducaoAnimal titulo="Histórico de perdas" icon={HeartPulse}>{conteudo}</SecaoReproducaoAnimal> : <details className="rounded-lg border border-border p-4"><summary className="cursor-pointer font-semibold">Perdas gestacionais registradas</summary>{conteudo}</details>;
}
