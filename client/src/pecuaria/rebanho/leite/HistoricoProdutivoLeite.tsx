import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, History, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBRDateISO } from "@/lib/hoje";
import { getPropriedadeAtiva, pedirTrocaSitio } from "../../../propriedadeScope";
import { navegarPara } from "../../../router";
import { LactacaoIndividual, type LactacaoIndividualProps } from "../reproducao/LactacaoIndividual";
import type { ContextoLactacaoFicha } from "../reproducao/AcoesReprodutivas";
import { AfericoesHistoricoFicha, HISTORICO_TOTAL, revisaoLactacaoFicha } from "./AfericoesHistoricoFicha";
import { CarenciaQualidadeV7 } from "./CarenciaQualidadeV7";
import { DetalheAfericaoFicha, DialogoProducaoFicha, RegistrarAfericaoFicha } from "./ModalAfericaoFicha";
import { SituacaoProducaoFicha } from "./SituacaoProducaoFicha";
import { afericaoMedida, identidadeAfericao, litrosFicha, referenciasAfericoesRepetidas, useAfericoesFicha, type AfericaoFicha } from "./afericoes-ficha";
import { parametrosControleIndividual } from "./destino-controle-individual";
import { hojeOperacional } from "./modelo";
import "./ficha-producao.css";

type ProducaoFichaProps = {
  animalId: string;
  propriedadeId: number | null;
  sitioConsulta?: number | null;
  animalRotulo?: string;
  sitioRotulo?: string;
  recarregarToken?: number;
  podeRegistrarAfericao?: boolean;
  lactacao?: Omit<LactacaoIndividualProps, "animalId" | "recarregarToken" | "compor" | "renderFicha" | "propriedadeConsulta">;
};

export function HistoricoProdutivoLeite({ lactacao, recarregarToken = 0, ...props }: ProducaoFichaProps) {
  const { animalId, propriedadeId, sitioConsulta } = props;
  const sitio = sitioConsulta === undefined ? propriedadeId : sitioConsulta;
  const chave = `${animalId}:${sitio ?? "consolidado"}`;
  if (!lactacao) return <PainelProducaoFicha key={chave} {...props} sitioConsulta={sitio} recarregarToken={recarregarToken}/>;
  return <LactacaoIndividual {...lactacao} propriedadeConsulta={sitio} animalId={animalId} recarregarToken={recarregarToken}
    renderFicha={(contextoLactacao, aviso, carregandoLactacao) => <PainelProducaoFicha key={chave} {...props} sitioConsulta={sitio}
      recarregarToken={recarregarToken} contextoLactacao={contextoLactacao} aviso={aviso} carregandoLactacao={carregandoLactacao} propriedadeLactacao={lactacao.propriedadeId} />}
  />;
}

function PainelProducaoFicha({ animalId, propriedadeId, sitioConsulta = propriedadeId, recarregarToken = 0, animalRotulo, sitioRotulo,
  podeRegistrarAfericao, contextoLactacao, propriedadeLactacao, aviso, carregandoLactacao = false,
}: Omit<ProducaoFichaProps, "lactacao"> & {
  contextoLactacao?: ContextoLactacaoFicha | null; propriedadeLactacao?: number | null; aviso?: ReactNode; carregandoLactacao?: boolean;
}) {
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [registrando, setRegistrando] = useState(false);
  const [detalhe, setDetalhe] = useState<AfericaoFicha | null>(null);
  const [mesmoDia, setMesmoDia] = useState<AfericaoFicha[]>([]);
  const [recibo, setRecibo] = useState<AfericaoFicha | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const retorno = useRef<HTMLElement | null>(null);
  const lactacoes = contextoLactacao?.lactacoes ?? [];
  const lactacaoAberta = lactacoes.find(l => !l.encerradaEm);
  const padrao = lactacoes[0]?.id ?? HISTORICO_TOTAL;
  const periodo = selecionado && (selecionado === HISTORICO_TOTAL || lactacoes.some(l => l.id === selecionado)) ? selecionado : padrao;
  const corrente = useAfericoesFicha(animalId, sitioConsulta, padrao === HISTORICO_TOTAL ? null : padrao, recarregarToken + revisao, !carregandoLactacao);
  const recorte = useAfericoesFicha(animalId, sitioConsulta, periodo === HISTORICO_TOTAL ? null : periodo, recarregarToken + revisao, periodo !== padrao);
  const consulta = periodo === padrao ? corrente : recorte;
  const dados = corrente.dados;
  const itens = consulta.dados?.itens ?? [];
  const sitioRegistro = dados?.propriedadeIdParaRegistrar;
  const podeRegistrar = !!(lactacaoAberta && sitioRegistro != null && dados?.podeRegistrar && podeRegistrarAfericao !== false);
  const contextoAnimal = animalRotulo || [contextoLactacao?.animal?.brinco, contextoLactacao?.animal?.nome].filter(Boolean).join(" · ");
  const contextoRegistro = [contextoAnimal, sitioRotulo].filter(Boolean).join(" · ");
  const revisaoPendente = lactacoes.find(l => l.encerradaEm && revisaoLactacaoFicha(l));
  function guardarFoco() {
    retorno.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  function abrir(item: AfericaoFicha, grupo?: AfericaoFicha[]) {
    guardarFoco();
    if (grupo && grupo.length > 1) setMesmoDia(grupo);
    else setDetalhe(item);
  }
  function abrirControle() {
    if (propriedadeId == null) return;
    const brinco = contextoLactacao?.animal?.brinco;
    if (!brinco) return;
    const params = parametrosControleIndividual({ animalId, brinco }, propriedadeId, hojeOperacional());
    navegarPara("/pecuaria/leite?" + new URLSearchParams(params));
    if (getPropriedadeAtiva() !== propriedadeId) pedirTrocaSitio(propriedadeId);
  }
  function atualizar(item: AfericaoFicha, novo: boolean) {
    setDetalhe(null); setRegistrando(false);
    setRecibo(novo ? item : null);
    setMensagem(novo ? "Aferição salva." : item.estado === "EXCLUIDO" ? "Aferição anulada." : "Aferição corrigida.");
    if (novo) setSelecionado(null);
    setRevisao(r => r + 1);
  }
  const lactacaoDetalhe = detalhe && lactacoes.find(l => l.id === detalhe.lactacaoId);
  const itensDetalhe = detalhe?.lactacaoId === padrao ? dados?.itens ?? [] : itens;
  const registrosDetalhe = detalhe && itensDetalhe.filter(item => item.lactacaoId === detalhe.lactacaoId).filter(afericaoMedida);
  const referencias = detalhe || mesmoDia.length ? referenciasAfericoesRepetidas(itensDetalhe) : null;
  const indiceDetalhe = registrosDetalhe && detalhe ? registrosDetalhe.findIndex(i => identidadeAfericao(i) === identidadeAfericao(detalhe)) : -1;
  const anteriorDetalhe = indiceDetalhe >= 0 && registrosDetalhe ? registrosDetalhe[indiceDetalhe + 1] : undefined;
  return <div id="historico-produtivo-leite" className="ficha-producao">
    {aviso}
    {corrente.erro && periodo !== padrao && <div className="ficha-producao-carga"><p role="alert">{corrente.erro}</p><Button variant="outline" onClick={corrente.tentarNovamente}>Recarregar situação produtiva</Button></div>}
    {revisaoPendente && <div className="ficha-producao-aviso" role="status">
      <TriangleAlert size={20} aria-hidden="true"/><span><b>Falta confirmar a secagem anterior.</b>{lactacaoAberta && ` A nova lactação começou em ${formatBRDateISO(lactacaoAberta.inicio)}.`} As médias do rebanho estão em revisão.</span>
    </div>}
    {mensagem && <div className="ficha-producao-aviso ficha-producao-confirmacao" role="status">
      <Check size={20} aria-hidden="true"/><span><b>{mensagem}</b> {recibo && afericaoMedida(recibo) && `${formatBRDateISO(recibo.data)} · ${litrosFicha(recibo.litros)} L`}</span>
      {recibo && <Button variant="ghost" onClick={() => abrir(dados?.itens.find(i => identidadeAfericao(i) === identidadeAfericao(recibo)) ?? recibo)}>Ver aferição</Button>}
      <Button variant="ghost" onClick={() => { setMensagem(null); setRecibo(null); }}>Dispensar</Button>
    </div>}
    <div id="historico-produtivo-leite-conteudo" className="ficha-producao-painel">
      <SituacaoProducaoFicha dados={contextoLactacao ?? null} planejamento={dados?.secagemPrevista} proxima={dados?.controleIndividual?.proximaAfericao}
        situacaoConsulta={dados ? "concluida" : corrente.erro ? "indisponivel" : "carregando"} controleDisponivel={!!dados?.controleIndividual}
        propriedadeId={propriedadeLactacao} contexto={contextoAnimal} podeRegistrar={podeRegistrar}
        aoRegistrar={() => { guardarFoco(); setRegistrando(true); }} aoControle={propriedadeId != null && contextoLactacao?.animal?.brinco && dados?.controleIndividual ? abrirControle : undefined}/>
      <AfericoesHistoricoFicha lactacoes={lactacoes} periodo={periodo} selecionar={setSelecionado} itens={itens}
        abrir={abrir} contexto={contextoAnimal} erro={consulta.erro} carregando={carregandoLactacao || consulta.carregando} tentarNovamente={consulta.tentarNovamente}/>
    </div>
    {!carregandoLactacao && <CarenciaQualidadeV7 consolidado={sitioConsulta === null} contexto={dados?.carenciaLeite} animalId={animalId} propriedadeId={propriedadeId} recarregarToken={recarregarToken}/>}
    {registrando && lactacaoAberta && sitioRegistro != null && <RegistrarAfericaoFicha animalId={animalId} propriedadeId={sitioRegistro}
      inicio={lactacaoAberta.inicio.slice(0, 10)} contexto={contextoRegistro} itens={dados?.itens ?? []} retornoFoco={retorno.current}
      fechar={() => setRegistrando(false)} salvo={item => atualizar(item, true)}/>}
    {detalhe && <DetalheAfericaoFicha key={identidadeAfericao(detalhe)} afericao={detalhe} inicio={lactacaoDetalhe ? lactacaoDetalhe.inicio : undefined}
      anterior={anteriorDetalhe} contexto={contextoAnimal} referencia={referencias?.get(identidadeAfericao(detalhe))} retornoFoco={retorno.current}
      fechar={() => setDetalhe(null)} alterada={item => atualizar(item, false)}/>}
    {!!mesmoDia.length && <DialogoProducaoFicha titulo={`Aferições de ${formatBRDateISO(mesmoDia[0].data)}`} contexto={contextoAnimal} icone={History}
      retornoFoco={retorno.current} onFechar={() => setMesmoDia([])}>
      <div className="ficha-producao-opcoes">{mesmoDia.map((ponto, i) => <button key={identidadeAfericao(ponto)} type="button"
        onClick={() => { setMesmoDia([]); setDetalhe(ponto); }}><span><b>Aferição {i + 1}</b><small>{afericaoMedida(ponto) ? `${litrosFicha(ponto.litros)} L` : "Volume indisponível"}{referencias?.has(identidadeAfericao(ponto)) && ` · Ref. ${referencias.get(identidadeAfericao(ponto))}`}</small></span>
        <ChevronRight size={16} aria-hidden="true"/>
      </button>)}</div>
    </DialogoProducaoFicha>}
  </div>;
}
