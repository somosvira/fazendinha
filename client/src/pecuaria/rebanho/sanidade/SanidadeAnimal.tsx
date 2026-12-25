import { AgendaSanitaria } from "./AgendaSanitaria";
import { ResumoCustoAplicacao } from "./ResumoCustoAplicacao";
import { ConsultaAplicacoes } from "./ConsultasSanitariasVisuais";
import type { FiltrosColunas } from "@/financeiro/FiltroColunaConsulta";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { DestinoConsumo, administracaoMantida, type SituacaoAdministracao, type DestinoConsumoSanitario } from "./DestinoConsumo";
import { type ReactNode, useEffect, useState } from "react";
import { Syringe, Link2, Pencil, Ban } from "lucide-react";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { SecaoFicha } from "../components/SecaoRecolhivel";
import "./sanidade-animal.css";

import { consultarCarencia, listarAplicacoes, type AplicacaoSanitaria, type CarenciaAnimal } from "./api";
import { ReconciliarOrigem } from "./ReconciliarOrigem";
import { HistoricoSanitario } from "./HistoricoSanitario";
import { FormAplicacaoServico } from "./FormAplicacaoServico";
import { FormFatoSanitario, type TipoFatoSanitario } from "./FormFatoSanitario";
import { FormAplicacaoAnimal } from "./FormAplicacaoAnimal";
import { RodadasAnimal } from "./RodadasAnimal";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { reqSanidade, type EstadoPrazo } from "./api";

export { resumoCarencia } from "./CarenciasSanitarias";
import { CarenciasSanitarias } from "./CarenciasSanitarias";
import { EstadoSanitario } from "./IndicadoresSanitarios";
import { DetalheSanitario } from "./DetalheSanitario";
import { PainelDetalheSanitario } from "./PainelDetalheSanitario";
import { dataAplicacaoSanitaria, unidadeSanitaria, tipoSanitario, origemSanitaria, nomeAnimalSanitario } from "./rotulos";
import { TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { SkeletonSanitario } from "./SkeletonSanitario";

function prazoRegistrado(estado: EstadoPrazo, horas: number | null): string {
  if (estado === "NAO_APLICAVEL") return "Não se aplica";
  if (estado !== "INFORMADO" || horas == null) return "Prazo não informado";
  return `${horas.toLocaleString("pt-BR")} h`;
}

function ConteinerSanidade({ geral, children, acao }: { geral: boolean; children: ReactNode; acao?: ReactNode }) {
  return geral ? <div className="sanidade-aplicacoes-geral">{acao}{children}</div> : <div className="sanidade-animal lg:col-span-2">{acao && <div className="sanidade-animal-acoes">{acao}</div>}{children}</div>;
}
function SecaoAplicacoes({ geral, children, somenteCarencias, acao }: { geral: boolean; children: ReactNode; somenteCarencias: boolean; acao?: ReactNode }) {
  if (geral) return <>{children}</>;
  if (!somenteCarencias) return <SecaoGeralAnimal id="aplicacoes-sanitarias-animal" icon={Syringe} titulo="Aplicações sanitárias" acao={acao}>{children}</SecaoGeralAnimal>;
  return <SecaoFicha acoes={acao} titulo={<span className="ficha-titulo-com-icone"><Syringe size={20} aria-hidden />Prazos por aplicação</span>}>{children}</SecaoFicha>;
}
export function SanidadeAnimal({ filtrosColunas, filtrosUI, resumoUI, animalId, propriedadeId, podeLancar, recarregarToken, lista, estadoLista = "pronta", onMudou, geral = false, somenteCarencias = false, abrirDetalhe, onCarencia }: {
  filtrosColunas?: FiltrosColunas;
  estadoLista?: "carregando" | "erro" | "pronta";
  somenteCarencias?: boolean;
  onCarencia?: (carencia: CarenciaAnimal | null) => void;
  animalId: string; propriedadeId: number | null; podeLancar: boolean; recarregarToken: number;
  filtrosUI?: ReactNode | ((acao: ReactNode) => ReactNode); resumoUI?: ReactNode; lista?: AplicacaoSanitaria[]; onMudou?: (id?: string, propriedadeIdFato?: number) => void; geral?: boolean; abrirDetalhe?: (tipo: string, id: string, propriedadeId?: number | null) => void;
}) {
  const [locais, setLocais] = useState<AplicacaoSanitaria[]>([]);
  const externa = lista !== undefined;
  const aplicacoes = lista ?? locais;
  const [carencia, setCarencia] = useState<CarenciaAnimal | null>(null);
  const [reconciliando, setReconciliando] = useState<AplicacaoSanitaria | null>(null);
  const [aberto, setAberto] = useState(false);
  const [novoFato, setNovoFato] = useState<TipoFatoSanitario | null>(null);
  const [versao, setVersao] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [correcao, setCorrecao] = useState<{ id: string; anular: boolean; substituta?: boolean } | null>(null);
  const [administracao, setAdministracao] = useState<SituacaoAdministracao>("");
  const [destinoConsumo, setDestinoConsumo] = useState<DestinoConsumoSanitario | "">("");
  const [motivo, setMotivo] = useState("");
  const [prazos, setPrazos] = useState<Record<"leite" | "carne", { estado: EstadoPrazo; horas: string }>>({ leite: { estado: "NAO_INFORMADO", horas: "" }, carne: { estado: "NAO_INFORMADO", horas: "" } });
  const [justificativaCarne, setJustificativaCarne] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [detalhe, setDetalhe] = useState<{ tipo: string; id: string; propriedadeId?: number | null; valor?: unknown } | null>(() => { const id = new URLSearchParams(window.location.search).get("participacaoId"); return window.location.hash === "#sanidade" && id ? { tipo: "execucao", id } : null; });
  const [conteudo, setConteudo] = useState<unknown>(null);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [retryDetalhe, setRetryDetalhe] = useState(0);
  const [carregandoDados, setCarregando] = useState(!externa || !!animalId);
  const carregando = carregandoDados || estadoLista === "carregando";
  const [erroConsulta, setErroConsulta] = useState<string | null>(null);
  useEffect(() => { const selecionar = () => { const id = new URLSearchParams(window.location.search).get("participacaoId"); if (window.location.hash === "#sanidade" && id) setDetalhe({ tipo: "execucao", id }); }; window.addEventListener("popstate", selecionar); return () => window.removeEventListener("popstate", selecionar); }, [animalId]);
  useEffect(() => {
    if (!detalhe) return;
    if (detalhe.tipo === "tarefa" && detalhe.valor != null) { setConteudo(detalhe.valor); setErroDetalhe(null); return; }
    let vivo = true;
    setConteudo(null); setErroDetalhe(null);
    const recurso = { aplicacao: "aplicacoes", ocorrencia: "ocorrencias", exame: "exames", execucao: "execucoes" }[detalhe.tipo];
    const sitio = detalhe.propriedadeId ?? aplicacoes.find((a) => a.id === detalhe.id)?.propriedadeId ?? (Number(new URLSearchParams(window.location.search).get("sitio")) || propriedadeId);
    reqSanidade<unknown>(`/${recurso}/${encodeURIComponent(detalhe.id)}${sitio != null ? `?propriedadeId=${sitio}` : ""}`, undefined, sitio ?? undefined).then((v) => { if (!vivo) return; const dado = v && typeof v === "object" ? v as Record<string, unknown> : null; if (detalhe.tipo === "execucao" && dado?.animalId && dado.animalId !== animalId) { setErroDetalhe("A participação selecionada não pertence a este animal."); return; } setConteudo(v); }).catch((e: unknown) => { if (vivo) setErroDetalhe(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [detalhe, retryDetalhe, propriedadeId, aplicacoes]);
  function verDetalhe(a: AplicacaoSanitaria) {
    if (abrirDetalhe) abrirDetalhe("aplicacao", a.id, a.propriedadeId);
    else setDetalhe({ tipo: "aplicacao", id: a.id });
  }
  function atualizar(id?: string, propriedadeIdFato?: number) { setVersao((v) => v + 1); onMudou?.(id, propriedadeIdFato); }
  async function corrigir() {
    if (!correcao || ocupado) return;
    if (correcao.anular && !correcao.substituta && !destinoConsumo) { setErro("Selecione o destino físico do material."); return; }
    if (correcao.anular && destinoConsumo === "MANTER_CONSUMO" && !administracao) { setErro("Informe a situação da administração neste animal."); return; }
    setOcupado(true); setErro(null);
    try { const sitioRegistro = aplicacoes.find((a) => a.id === correcao.id)?.propriedadeId ?? (conteudo as AplicacaoSanitaria | null)?.propriedadeId ?? propriedadeId; await reqSanidade(`/aplicacoes/${correcao.id}/${correcao.anular ? "anulacao" : "carencia"}`, { method: "POST", body: JSON.stringify(correcao.anular ? { propriedadeId: sitioRegistro, motivo, destinoConsumo: correcao.substituta ? "SOMENTE_EVIDENCIA" : destinoConsumo, ...(destinoConsumo === "MANTER_CONSUMO" && administracao ? {administracaoMantida: administracaoMantida(administracao)} : {}) } : { propriedadeId: sitioRegistro, motivo, estadoCarenciaLeite: prazos.leite.estado, estadoCarenciaCarne: prazos.carne.estado, carenciaLeiteHoras: prazos.leite.estado === "INFORMADO" && prazos.leite.horas !== "" ? Number(prazos.leite.horas) : null, carenciaCarneHoras: prazos.carne.estado === "INFORMADO" && prazos.carne.horas !== "" ? Number(prazos.carne.horas) : null, justificativaCarenciaCarne: justificativaCarne || null }) }); setCorrecao(null); setRetryDetalhe(v => v + 1); atualizar(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setOcupado(false); }
  }
  useEffect(() => {
    let vivo = true;
    setErroConsulta(null);
    if (externa && !animalId) {
      setCarencia(null);
      setCarregando(false);
      return;
    }
    setCarregando(true);
    // A lista externa é paginada pela tela. Mudanças do cabeçalho e dos
    // contadores não exigem nova consulta de carência nem uma cópia da página.
    Promise.all([externa ? null : listarAplicacoes(animalId), animalId ? consultarCarencia(animalId) : null])
      .then(([itens, prazos]) => {
        if (!vivo) return;
        if (itens) setLocais(itens);
        setCarencia(prazos);
      })
      .catch((e) => { if (vivo) setErroConsulta(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [animalId, propriedadeId, recarregarToken, versao, externa]);

  useEffect(() => { onCarencia?.(carregando || erroConsulta ? null : carencia); }, [onCarencia, carencia, carregando, erroConsulta]);

  const ListaAplicacoes = geral && !somenteCarencias ? ConsultaAplicacoes : TabelaFinanceira<AplicacaoSanitaria>;
  return <ConteinerSanidade geral={geral}
    acao={geral ? (typeof filtrosUI === "function" ? filtrosUI(podeLancar ? <Button onClick={() => setAberto(true)}>Registrar aplicação</Button> : undefined) : <div className="flex flex-wrap items-center gap-3">{resumoUI}{podeLancar && <Button onClick={() => setAberto(true)}>Registrar aplicação</Button>}</div>) : undefined}>
    {erro && <p className="text-sm text-destructive">{erro}</p>}
    {erroConsulta && <><ErrorBox erro={erroConsulta} /><Button secondary onClick={() => atualizar()}>Tentar novamente</Button></>}
    {!erroConsulta && carregando && <SkeletonSanitario label="Carregando aplicações sanitárias…" />}
    {!erroConsulta && !carregando && animalId && (geral || somenteCarencias) && <CarenciasSanitarias carencia={carencia} integrado={somenteCarencias} />}
    {typeof filtrosUI !== "function" && filtrosUI}

    {<SecaoAplicacoes geral={geral} somenteCarencias={somenteCarencias} acao={!somenteCarencias && podeLancar && propriedadeId != null ? <Button onClick={() => setAberto(true)}>Registrar aplicação</Button> : undefined}>{!geral && !somenteCarencias && !erroConsulta && !carregando && animalId && <CarenciasSanitarias carencia={carencia} integrado />}{estadoLista === "pronta" && !erroConsulta && !carregando && ((geral && !somenteCarencias || aplicacoes.length > 0) ? <ListaAplicacoes icone={Syringe} filtrosColunas={filtrosColunas} rotulo="Aplicações sanitárias" itens={aplicacoes} chaveDe={(a) => a.id} onAbrir={verDetalhe} colunas={[
      ...(geral ? [{ chave: "animal", titulo: "Animal", principal: true, larguraMinima: 160, celula: (a: AplicacaoSanitaria) => a.animal ? nomeAnimalSanitario(a.animal) : "Animal não identificado" }] : []),
      { chave: "registro", titulo: geral || somenteCarencias ? "Registro" : "Data", principal: !geral, larguraMinima: geral ? 150 : 160, celula: (a) => <><div>{dataAplicacaoSanitaria(a)}</div><div className="text-sm text-ink-3">{tipoSanitario(a)}</div></> },
      { chave: "aplicacao", titulo: "Aplicação", larguraMinima: geral ? 210 : 180, larguraFlexivel: true, celula: (a) => <><div>{a.nomeProdutoAplicado || a.produto?.nome || "Medicamento não informado"} · {a.dose} {unidadeSanitaria(a.unidadeDose)}</div><div className="text-sm text-ink-3">{origemSanitaria(a.origemInsumo)}{a.produto?.nome ? (a.produto.nome !== a.nomeProdutoAplicado ? ` · Produto vinculado: ${a.produto.nome}` : "") : " · Sem produto vinculado"}</div></> },
      ...(!geral && !somenteCarencias ? [
        { chave: "vinculo", titulo: "Vínculo", larguraMinima: 140, celula: (a: AplicacaoSanitaria) => <><div>{a.ocorrencia?.doencaNomeSnapshot || (a.tarefa?.execucaoId ? "Protocolo" : a.ocorrencia?.id ? "Ocorrência sanitária" : "Aplicação avulsa")}</div><div className="text-sm text-ink-3">{a.responsavel ? `Resp.: ${a.responsavel}` : "Responsável não informado"}</div></> },
        { chave: "custo", titulo: "Custo", larguraMinima: 125, celula: (a: AplicacaoSanitaria) => <ResumoCustoAplicacao resumo={a.resumoCusto} compacto anulado={a.status === "ANULADO" && !a.consumoMantido} /> },
      ] : []),
      ...(somenteCarencias ? [
        { chave: "leite", titulo: "Prazo para leite", larguraMinima: 140, celula: (a: AplicacaoSanitaria) => prazoRegistrado(a.estadoCarenciaLeite, a.carenciaLeiteHoras) },
        { chave: "carne", titulo: "Prazo para abate", larguraMinima: 140, celula: (a: AplicacaoSanitaria) => prazoRegistrado(a.estadoCarenciaCarne, a.carenciaCarneHoras) },
      ] : []),
      ...([{ chave: "situacao", titulo: "Situação", larguraMinima: 96, celula: (a: AplicacaoSanitaria) => <EstadoSanitario tom={a.status === "ANULADO" ? (a.consumoMantido && a.administracaoMantida == null ? "atencao" : "neutro") : !a.consumoOriginalId && a.origemInsumo === "SEM_ORIGEM_JUSTIFICADA" ? "atencao" : "verde"}>{a.status === "ANULADO" ? (a.consumoMantido && a.administracaoMantida == null ? "Anulada · Em revisão" : "Anulada") : a.consumoOriginalId ? "Substituta" : a.origemInsumo === "SEM_ORIGEM_JUSTIFICADA" ? "Origem pendente" : "Válida"}</EstadoSanitario> }]),
      { chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: geral ? 180 : 124, celula: (a) => <div className="sanidade-acoes-linha" onClick={(evento) => evento.stopPropagation()}>{podeLancar && (a.propriedadeId ?? propriedadeId) != null && a.status === "VALIDO" && <div className="contents">{!somenteCarencias && !a.consumoOriginalId && a.origemInsumo === "SEM_ORIGEM_JUSTIFICADA" && <button type="button" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-ink hover:bg-surface-2" aria-label={`Reconciliar origem de ${a.nomeProdutoAplicado}`} title="Reconciliar origem" onClick={() => setReconciliando(a)}><Link2 size={16} aria-hidden /><span className="sr-only">Origem</span></button>}<button type="button" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-ink hover:bg-surface-2" aria-label={`Corrigir carência de ${a.nomeProdutoAplicado}`} title="Corrigir carência" onClick={() => { setErro(null); setCorrecao({ id: a.id, anular: false }); setMotivo(""); setPrazos({ leite: { estado: a.estadoCarenciaLeite, horas: a.carenciaLeiteHoras?.toString() ?? "" }, carne: { estado: a.estadoCarenciaCarne, horas: a.carenciaCarneHoras?.toString() ?? "" } }); setJustificativaCarne(a.justificativaCarenciaCarne ?? ""); }}><Pencil size={16} aria-hidden /><span className="sr-only">Carência</span></button>{!somenteCarencias && <button type="button" className={`sanidade-acao-anular bg-destructive text-destructive-foreground inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-ink hover:bg-surface-2`} aria-label={`Anular aplicação de ${a.nomeProdutoAplicado}`} title="Anular com motivo" onClick={() => { setErro(null); setDestinoConsumo(""); setAdministracao(""); setCorrecao({ id: a.id, anular: true, substituta: !!a.consumoOriginalId }); setMotivo(""); }}><Ban size={16} aria-hidden /><span className="sr-only">Anular</span></button>}</div>}
</div> },
     ]} /> : <div className="sanidade-aplicacoes-vazio" role="status"><Syringe aria-hidden /><strong>Nenhuma aplicação sanitária registrada para este animal</strong></div>)}</SecaoAplicacoes>}
    {!geral && !somenteCarencias && animalId && <RodadasAnimal animalId={animalId} revisao={versao + recarregarToken} propriedadeId={propriedadeId??undefined} podeLancar={podeLancar} aoSalvar={()=>{setVersao(v=>v+1);onMudou?.();}} acao={podeLancar && propriedadeId != null ? <Button onClick={() => setNovoFato("protocolo")}>Iniciar protocolo</Button> : undefined} />}
    {!geral && !somenteCarencias && <HistoricoSanitario key={versao + recarregarToken} animalId={animalId} abrir={(tipo, id, propriedadeId) => setDetalhe({ tipo, id, propriedadeId })} onNovoFato={podeLancar && propriedadeId != null ? setNovoFato : undefined} />}
    {!geral && !somenteCarencias && <AgendaSanitaria animalId={animalId} recarregarEm={versao + recarregarToken} abrir={(tipo, id, propriedadeId, valor) => setDetalhe({ tipo, id, propriedadeId, valor })} />}
    {novoFato && <FormFatoSanitario tipo={novoFato} animalInicial={animalId} fixo onFechar={() => setNovoFato(null)} onSalvo={() => { setNovoFato(null); atualizar(); }} />}
    {detalhe && <PainelDetalheSanitario aberto={!correcao} tipo={detalhe.tipo} onFechar={() => setDetalhe(null)} acaoRodape={detalhe.tipo === "aplicacao" && podeLancar && conteudo != null && (conteudo as AplicacaoSanitaria).status === "VALIDO" && ((conteudo as AplicacaoSanitaria).propriedadeId ?? propriedadeId) != null ? <Button danger onClick={() => { setErro(null); setDestinoConsumo(""); setAdministracao(""); setCorrecao({ id: detalhe.id, anular: true, substituta: !!(conteudo as AplicacaoSanitaria).consumoOriginalId }); setMotivo(""); }}>Anular aplicação</Button> : undefined}>
      {erroDetalhe ? <><ErrorBox erro={erroDetalhe} /><Button secondary onClick={() => setRetryDetalhe((v) => v + 1)}>Tentar novamente</Button></> : conteudo == null ? <SkeletonSanitario estrutura="detalhe" label="Carregando detalhe sanitário…" /> : <DetalheSanitario tipo={detalhe.tipo} podeLancar={podeLancar} valor={conteudo} onAtualizado={() => { setRetryDetalhe(v => v + 1); atualizar(); }} abrir={(tipo, id, propriedadeIdFato) => setDetalhe({ tipo, id, propriedadeId: propriedadeIdFato ?? detalhe.propriedadeId })} />}
    </PainelDetalheSanitario>}
    {aberto && (geral ? <FormAplicacaoAnimal animalInicial={animalId} onFechar={() => setAberto(false)} onSalvo={(id, sitio) => { setAberto(false); atualizar(id, sitio); }} /> : propriedadeId != null && <FormAplicacaoServico animalId={animalId} propriedadeId={propriedadeId} onFechar={() => setAberto(false)} onSalvo={(id, sitio) => { setAberto(false); atualizar(id, sitio); }} />)}
    {reconciliando && (reconciliando.propriedadeId ?? propriedadeId) != null && <ReconciliarOrigem aplicacao={reconciliando} propriedadeId={(reconciliando.propriedadeId ?? propriedadeId)!} onFechar={() => setReconciliando(null)} onSalvo={() => { setReconciliando(null); atualizar(); }} />}
    {correcao && <PainelCadastro icon={Syringe} aberto titulo={correcao.anular ? "Anular aplicação sanitária" : "Corrigir carência"} onFechar={() => { if (!ocupado) setCorrecao(null); }} rodape={<><Button type="submit" form="correcao-sanitaria" disabled={ocupado}>Confirmar com motivo</Button></>}><form id="correcao-sanitaria" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void corrigir(); }}><ErrorBox erro={erro} />{correcao.substituta && <p>Anular a substituta reabre a revisão da administração original e preserva o consumo, sem movimentar o estoque.</p>}{correcao.anular && !correcao.substituta && <p className="text-sm">O material foi usado ou descartado?</p>}{correcao.anular && !correcao.substituta && <DestinoConsumo valor={destinoConsumo} onChange={v => {setDestinoConsumo(v); setAdministracao("");}} administracao={administracao} onAdministracao={setAdministracao} />}{!correcao.anular && (["leite", "carne"] as const).map((d) => <fieldset key={d} className="grid gap-2"><legend>{d === "leite" ? "Leite" : "Abate/carne"}</legend><SelectCampo aria-label={`Estado da carência ${d}`} className={classeInput} value={prazos[d].estado} onValueChange={(valorSelecionado) => setPrazos((p) => ({ ...p, [d]: { ...p[d], estado: valorSelecionado as EstadoPrazo } }))}><option value="NAO_INFORMADO">Não informado</option><option value="INFORMADO">Prazo informado</option><option value="NAO_APLICAVEL">Não se aplica — confirmado</option></SelectCampo>{prazos[d].estado === "INFORMADO" && <input aria-label={`Carência ${d} em horas`} required type="number" min="0" step="1" className={classeInput} value={prazos[d].horas} onChange={(e) => setPrazos((p) => ({ ...p, [d]: { ...p[d], horas: e.target.value } }))} />}</fieldset>)}{!correcao.anular && prazos.carne.estado === "NAO_APLICAVEL" && <label>Justificativa da não aplicabilidade para carne<textarea required maxLength={500} className={classeInput} value={justificativaCarne} onChange={(e) => setJustificativaCarne(e.target.value)} /></label>}<label>Motivo da correção / anulação<textarea required minLength={5} maxLength={500} className={classeInput} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label></form></PainelCadastro>}
  </ConteinerSanidade>;
}
