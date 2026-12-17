import { ModalAjusteReprodutivo } from "../reproducao/ModalAjusteReprodutivo";
import { formatBRDateISO } from "../../../lib/hoje";
import { DatePicker } from "../../../components/DatePicker";
import { PreparacaoAutomacao, type PreparacaoAutomacaoEntrada, type RevisaoRetroativaAutomacao } from "./PreparacaoAutomacao";
import { useAcoesInicioProtocolo } from "./useAcoesInicioProtocolo";
import { CalendarPlus, ChevronDown, CopyPlus } from "lucide-react";
import { SeletorVersaoProtocolo } from "./SeletorVersaoProtocolo";
import { Paginacao } from "../ui";
import { horarioIatf } from "../reproducao/CampoDataIatf";
import { useCallback, useRef, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { reqProtocolo } from "./api";
import { CampoDataIatf, dataHoraISO } from "../reproducao/CampoDataIatf";
export function FormParticipacaoIndividual({ animalId, propriedadeId, onFechar, onSalvo, modalMatriz, identificacaoAnimal }: { modalMatriz?: boolean; identificacaoAnimal?: string; animalId: string; propriedadeId: number; onFechar: () => void; onSalvo: (id: string) => void }) {
  const [protocoloId, setProtocoloId] = useState("");
  const [inicio, setInicio] = useState("");
  const [diagnosticoIndividualEm,setDiagnosticoIndividualEm]=useState("");
  const modelo = useAcoesInicioProtocolo(protocoloId, propriedadeId);
  const identidadePreparo = `${protocoloId}:${inicio}:${animalId}:${propriedadeId}`;
  const [preparo, setPreparo] = useState<{identidade:string;entradas:PreparacaoAutomacaoEntrada[];pronta:boolean;revisoes:RevisaoRetroativaAutomacao[]}|null>(null);
  const temAutomaticas = modelo.etapas?.some(e=>e.momento?.politicaExecucao==="AUTOMATICA_EXCECAO")??false;
  const automacaoPronta = !temAutomaticas || preparo?.identidade===identidadePreparo && preparo.pronta;
  const receberPreparo = useCallback((entradas:PreparacaoAutomacaoEntrada[],pronta:boolean,revisoes:RevisaoRetroativaAutomacao[]=[])=>{setPreparo({identidade:identidadePreparo,entradas,pronta,revisoes});chave.current=crypto.randomUUID();},[identidadePreparo]);
  const [ciencia, setCiencia] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sobreposicao, setSobreposicao] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [previa, setPrevia] = useState<{ itens: Array<{ id: string; nome: string; previstaPara: string | null; precisaoTemporal: "DIA" | "HORA"; referenciaPrazo?: "TENTATIVA" | "GESTACAO" | null }>; total: number; pagina: number; porPagina: number; avisos: string[] } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const chave = useRef(crypto.randomUUID());
  const trava = useRef(false);

  function editar() { chave.current = crypto.randomUUID(); setPrevia(null); }
  async function salvar(pagina = 1) { if (trava.current) return; if(!modelo.etapas || !automacaoPronta){setErro("Conclua a preparação das etapas automáticas antes de confirmar.");return;} trava.current = true; setOcupado(true); setErro(null); try { const body = { tipo: "REPRODUTIVO", chave: chave.current, animalId, propriedadeId, protocoloId, inicioReferencia: dataHoraISO(inicio), ...(diagnosticoIndividualEm?{diagnosticoIndividualEm}:{}), cienciaSanitaria: ciencia, ...(sobreposicao ? { confirmarSobreposicao: true, justificativaSobreposicao: motivo.trim() } : {}) }; if (!previa || pagina !== previa.pagina) { setPrevia(await reqProtocolo("/participacoes/previa", propriedadeId, { ...body, pagina, porPagina: 10 })); return; } const p = await reqProtocolo<{ id: string }>("/participacoes", propriedadeId, { ...body, ...(temAutomaticas ? {automacoes:preparo!.entradas,revisaoRetroativa:preparo!.revisoes} : {}) }); onSalvo(p.id); } catch(e) { setErro(e instanceof Error ? e.message : String(e)); } finally { trava.current = false; setOcupado(false); } }
  const rodape = (fechar: () => void) => <div className="grid gap-2">
    <ErrorBox erro={erro} />
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" secondary disabled={ocupado} onClick={previa ? editar : fechar}>{previa ? "Voltar para ajustar" : "Cancelar"}</Button>
      <Button form="participacao-individual" type="submit" disabled={ocupado || !modelo.etapas || !automacaoPronta}>
        {ocupado ? "Conferindo…" : previa ? "Confirmar participação" : "Conferir calendário"}
      </Button>
    </div>
  </div>;
  const camadaCalendario = modalMatriz ? "z-[1300]" : undefined;
  const campos = <form id="participacao-individual" className="grid gap-4" onSubmit={e => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    void salvar(previa?.pagina ?? 1);
  }}>
    <div className={modalMatriz && previa ? "hidden" : "grid gap-4"}><SeletorVersaoProtocolo tipo="REPRODUTIVO" valor={protocoloId} propriedadeId={propriedadeId} onChange={id => { editar(); setProtocoloId(id); }} /><CampoDataIatf popoverClassName={camadaCalendario} rotulo="Início previsto" valor={inicio} onChange={v => { editar(); setInicio(v); }} /><label>Data individual para DG (opcional)<DatePicker popoverClassName={camadaCalendario} value={diagnosticoIndividualEm} onChange={v=>{editar();setDiagnosticoIndividualEm(v);}}/></label>{protocoloId && !modelo.etapas && !modelo.erro && <p role="status">Carregando etapas da versão…</p>}<ErrorBox erro={modelo.erro}/>{modelo.erro && <Button secondary onClick={modelo.recarregar}>Atualizar etapas</Button>}{temAutomaticas && modelo.etapas && <PreparacaoAutomacao camada={modalMatriz ? "sobreDetalhe" : undefined} protocoloId={protocoloId} etapas={modelo.etapas} animais={[{id:animalId,brinco:identificacaoAnimal || "Animal selecionado"}]} propriedadeId={propriedadeId} inicio={inicio} onChange={receberPreparo}/>}<label className="flex gap-2"><input required className="mt-1 size-4 shrink-0" type="checkbox" checked={ciencia} onChange={e => { editar(); setCiencia(e.target.checked); }} />Conferi o contexto sanitário e reprodutivo deste animal.</label><details className={modalMatriz ? "repro-painel-opcional" : undefined}>
      <summary>{modalMatriz && <CopyPlus aria-hidden="true" />}Sobreposição ou reentrada{modalMatriz && <ChevronDown aria-hidden="true" />}</summary>
      <div className="grid gap-2"><label className="flex gap-2"><input className="mt-1 size-4 shrink-0" type="checkbox" checked={sobreposicao} onChange={e => { editar(); setSobreposicao(e.target.checked); }} />Confirmo iniciar outra participação com protocolo pendente.</label>{sobreposicao && <label>Justificativa da sobreposição<textarea required minLength={5} maxLength={1000} className={classeInput} value={motivo} onChange={e => { editar(); setMotivo(e.target.value); }} /></label>}</div></details></div>{previa && <section className="grid gap-3" aria-label="Calendário da participação individual"><h3 className="font-semibold">Calendário previsto </h3>{previa.avisos.map(a => <p key={a} className="text-sm">{a}</p>)}
      {diagnosticoIndividualEm && <div className="rounded-lg border border-border p-3 text-sm">
        <strong>DG individual · {formatBRDateISO(diagnosticoIndividualEm)}</strong>
        <p>Agendado quando a tentativa for registrada.</p>
      </div>}
      {previa.itens.map(e => <p key={e.id}><strong>{e.nome}</strong> · {e.previstaPara ? horarioIatf(e.previstaPara, e.precisaoTemporal)
        : e.referenciaPrazo === "TENTATIVA" ? (diagnosticoIndividualEm ? "Conforme a data individual" : "Após o registro da tentativa")
        : e.referenciaPrazo === "GESTACAO" ? "Após a confirmação da gestação"
        : "Previsão a definir: hora da referência não informada"}</p>)}
      {previa.total > 10 && <Paginacao paginaAtual={previa.pagina} totalPaginas={Math.ceil(previa.total / 10)} totalItens={previa.total} itensPorPagina={10} onPaginaChange={p => void salvar(p)} rotulo="etapas previstas" idSelect="previa-individual-etapas" />}</section>}</form>;
  const titulo = "Iniciar protocolo individual";
  if (!modalMatriz) return <PainelCadastro icon={CalendarPlus} aberto titulo={titulo} onFechar={onFechar} bloqueado={ocupado} rodape={rodape}>{campos}</PainelCadastro>;
  return <ModalAjusteReprodutivo acao="protocolo" titulo={titulo} animal={identificacaoAnimal} etapa={previa ? "conferencia" : "configuracao"}
    alterado={!!(protocoloId || inicio || diagnosticoIndividualEm || ciencia || sobreposicao || motivo)}
    onFechar={onFechar} bloqueado={ocupado} rodape={rodape}>{campos}</ModalAjusteReprodutivo>;
}
