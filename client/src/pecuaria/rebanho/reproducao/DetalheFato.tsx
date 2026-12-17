import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { formatarLancamento } from "./data-lancamento";
import { nomeExame, camposExameParaExibicao } from "../sanidade/nomeExame";
import { CustosDiretos } from "../custos/CustosDiretos";
import { ColostroCria } from "./ColostroCria";
import { nomeCampoExame } from "../sanidade/CamposExame";
import { CorrigirFato } from "./CorrigirFato";
import { getUsuario } from "../../../lib/auth";
import { temAcessoArea } from "../../../lib/areas";
import { useContext, useState, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, ChevronRight, CircleDollarSign, ClipboardList, ScanHeart } from "lucide-react";
import { Button as BotaoAcao } from "../../../components/ui/button";
import { AnularFato } from "./AnularFato";
import { ContextoModalHistoria, ModalHistoriaCiclo, VinculoModalHistoria } from "./ModalHistoriaCiclo";
import { ModalTerrano } from "@/components/ModalTerrano";
import { RodapeReprodutivo } from "./GradeReprodutiva";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { tituloMarco } from "./ciclo-reprodutivo";
import { formatBRDateISO } from "../../../lib/hoje";
import { Button, brl, Pill } from "../../../financeiro/financeiro-ui";
import { navegarPara } from "../../../router";
import { LinkHistorico, materialDaTentativa, textoOrigemManejo } from "./HistoricoReprodutivo";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { urlParticipacaoReprodutiva } from "./ProtocolosReprodutivosAnimal";
import "./detalhe-fato.css";

const tiposAnulaveis: Record<string, string> = {
  Tentativa: "tentativas", Avaliação: "avaliacoes", Parto: "partos",
  "Situação inicial": "situacoes-iniciais", Restrição: "restricoes",
};
const situacaoClinica = { DESCONHECIDA: "Desconhecida", SUSPEITA: "Suspeita", CONFIRMADA: "Confirmada" };
const aptidaoNoExame: Record<string, string> = { APTO: "Apta", NAO_APTO: "Não apta", INCONCLUSIVO: "Inconclusiva" };
const termos: Record<string, string> = { TEMPORARIA: "Temporária", PERMANENTE: "Permanente", DESCARTE: "Descarte", NAO_IDENTIFICADO: "Desfecho não identificado", PARTO: "Parto" };
const traduzir = (valor?: string | null) => valor ? rotulosReprodutivos[valor] ?? termos[valor] ?? valor : undefined;

const origens: Record<string, string> = { ESTOQUE: "Estoque do sítio", DOCUMENTADA: "Origem documentada", SERVICO: "Incluído em serviço", MANUAL: "Registro manual" };
const finalidadesExame: Record<string, string> = { APTIDAO_REPRODUTIVA: "Aptidão", DIAGNOSTICO: "Diagnóstico", RECONFIRMACAO: "Reconfirmação", SEXAGEM: "Sexagem" };
const rotulosResultadoExame: Record<string, string> = { POSITIVO: "Gestação confirmada", NEGATIVO: "Gestação não confirmada", INCONCLUSIVO: "Inconclusivo", M: "Macho", F: "Fêmea" };
const condutas: Record<string, string> = { AGUARDAR: "Aguardar / organizar retorno", IATF: "Indicar protocolo IATF", DESCARTE: "Restringir reprodução / descarte" };
const decisoesIatf = { INDICAR: "Indicada", NAO_INDICAR: "Não indicada" };
const formatarDia = (valor?: string | null) => valor ? formatBRDateISO(valor.slice(0, 10)) : undefined;

type Campo = [rotulo: string, valor: ReactNode];

function CamposConsulta({ campos, className }: { campos: Campo[]; className?: string }) {
  return <dl className={className}>
    {campos.filter(([, valor]) => valor != null && valor !== "").map(([rotulo, valor]) =>
      <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
  </dl>;
}

function resultadosDoExame(exame: NonNullable<FatoHistorico["exame"]>): Campo[] {
  const campos = camposExameParaExibicao(exame.tipoExameId, exame.formatoSnapshot.campos ?? []);
  return exame.resultados.map(r => {
    const campo = campos.find(c => c.codigo === r.campo);
    const valor = typeof r.valor === "boolean" ? (r.valor ? "Sim" : "Não")
      : ["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(r.campo) ? rotulosResultadoExame[String(r.valor)] ?? String(r.valor)
      : String(r.valor);
    return [nomeCampoExame(campo ?? { codigo: r.campo }), `${valor}${r.unidade ? ` ${r.unidade}` : ""}`];
  });
}

export function DetalheFato({
  fato,
  onFechar,
  podeLancar,
  onMudou,
  naFicha = false, tentativaVinculada, diagnosticoPrevisto, onRegistrarDiagnostico,
  titulo,
}: {
  fato: FatoHistorico;
  onFechar: () => void;
  podeLancar: boolean;
  onMudou: () => void;
  naFicha?: boolean;
  tentativaVinculada?: FatoHistorico;
  diagnosticoPrevisto?: string | null;
  onRegistrarDiagnostico?: () => void;
  titulo?: string;
}) {
  const ficha = useContext(ContextoModalHistoria);
  const [corrigindo, setCorrigindo] = useState(false);
  const [custosAbertos, setCustosAbertos] = useState(false);
  const acionadorCustos = useRef<HTMLButtonElement>(null);
  const [anulando, setAnulando] = useState(false);
  const usuario = getUsuario();
  const podeFinanceiro =
    !!usuario && temAcessoArea(usuario.areas, "financeiro", !!usuario.dono);
  const podeVerValores =
    podeFinanceiro &&
    (!!usuario?.dono || !!usuario?.flags.includes("verValores"));
  const tentativa = fato.grupo === "Tentativa";
  const origem = fato.origemMaterial ?? (tentativa ? undefined : fato.origem);
  const tipoAnulavel = tiposAnulaveis[fato.grupo];
  const procedimento = fato.tipo ?? fato.resultado;
  const data = fato.data ? formatBRDateISO(fato.data.slice(0, 10)) : "Data não informada";
  const infoPorGrupo: Array<[string, string | null | undefined]> = [];
  switch (fato.grupo) {
    case "Protocolo":
      infoPorGrupo.push(["Etapa", fato.etapa?.nome], ["Ocorrência", fato.resultado !== fato.etapa?.nome ? fato.resultado : undefined]);
      break;
    case "Gestação":
      if (fato.reversao) {
        infoPorGrupo.push(["Confirmação anulada", formatarDia(fato.confirmadaEm)],
          ["Situação após a reversão", traduzir(fato.reversao.situacaoDepois)]);
        break;
      }
      infoPorGrupo.push(["Confirmação", fato.confirmadaEm && formatBRDateISO(fato.confirmadaEm)],
        ["Encerramento", fato.encerradaEm && formatBRDateISO(fato.encerradaEm)], ["Resultado", traduzir(procedimento)],
        ["Previsão de parto", fato.previsaoParto && formatBRDateISO(fato.previsaoParto)],
        ["Causa clínica", fato.causaClinica && situacaoClinica[fato.causaClinica.estado]],
        ["Descrição da causa", fato.causaClinica?.descricao], ["Evidências", fato.causaClinica?.evidencias?.join(" · ")]);
      break;
    case "Restrição":
      infoPorGrupo.push(["Restrição", traduzir(procedimento)], ["Vigência até", fato.ate && formatBRDateISO(fato.ate)],
        ["Intervenções abrangidas", fato.acoes?.length ? fato.acoes.map(traduzir).join(", ") : "Todas as intervenções"]);
      break;
    case "Situação inicial":
      infoPorGrupo.push(["Situação informada", traduzir(procedimento)], ["Classe reprodutiva",
        fato.classeReprodutiva === "NOVILHA" ? "Novilha" : fato.classeReprodutiva === "VACA" ? "Vaca" : undefined],
        ["Apta desde", fato.aptaDesde && formatBRDateISO(fato.aptaDesde)]);
      break;
    case "Avaliação":
      if (!fato.exame) infoPorGrupo.push(["Resultado", traduzir(fato.resultado ?? procedimento)]);
      break;
    default:
      infoPorGrupo.push(["Procedimento / resultado", traduzir(procedimento)]);
      if (!tentativa && fato.resultado && fato.resultado !== procedimento) infoPorGrupo.push(["Resultado", traduzir(fato.resultado)]);
  }
  const snapshot = fato.geneticaSnapshot;
  const usouEstoque = fato.origemMaterial === "ESTOQUE" || !!fato.movimentoEstoqueId;
  const material = materialDaTentativa(fato);
  const partidaId = fato.materialUtilizado?.partida?.id ?? snapshot?.material?.partida?.id ?? fato.partidaId;
  const fatoDoProtocolo = naFicha && !fato.vinculoProtocolo && !fato.participacao && tentativaVinculada ? tentativaVinculada : fato;
  const vinculo = fatoDoProtocolo.vinculoProtocolo;
  const participacaoId = vinculo?.participacaoId ?? fatoDoProtocolo.participacao?.id;
  const participacao = fatoDoProtocolo.participacao?.id === participacaoId ? fatoDoProtocolo.participacao : undefined;
  const etapa = participacao && (!vinculo?.tarefaId || fatoDoProtocolo.etapa?.tarefaId === vinculo.tarefaId) ? fatoDoProtocolo.etapa : undefined;
  const sitioDoRegistro = fatoDoProtocolo.propriedadeId ?? vinculo?.propriedadeId ?? participacao?.propriedadeId ?? undefined;
  const destinoParticipacao = participacaoId && urlParticipacaoReprodutiva(
    { id: participacaoId, programacao: null }, sitioDoRegistro, etapa?.id, vinculo?.tarefaId ?? etapa?.tarefaId ?? undefined,
  );
  const produtoId = snapshot?.material?.produtoId;
  const rotuloGenitor = (g: NonNullable<typeof snapshot>["pai"], ausente: string) =>
    g?.nome || g?.brinco || g?.codigo || (g?.id ? (g.externo ? "Genitor externo" : "Animal da fazenda") : ausente);
  const temCustos = tentativa && fato.propriedadeId != null && podeVerValores;
  const custos = custosAbertos && fato.propriedadeId != null && temCustos && (
    <div className={naFicha ? "min-w-0" : "min-w-0 p-4"}>
      <CustosDiretos tentativaId={fato.id} propriedadeId={fato.propriedadeId} podeLancar={podeLancar}
        secoesEstaticas={naFicha} edicaoPorModal={naFicha} identificacaoAnimal={ficha?.animal} mostrarTitulo={!naFicha}/>
    </div>
  );
  const correcao = corrigindo && podeLancar && fato.grupo === "Parto" && fato.status !== "ANULADO" && (
    <CorrigirFato
      tipo="parto" id={fato.id} animalId={fato.animalId} propriedadeId={fato.propriedadeId}
      tipoPartoInicial={fato.tipo} gestacaoInicial={fato.gestacaoId} sobreDetalhe={naFicha}
      onFechar={() => setCorrigindo(false)} onSalvo={onMudou}
    />
  );
  const anulacao = anulando && podeLancar && tipoAnulavel && !fato.previsto && fato.status !== "ANULADO" &&
    <AnularFato tipo={tipoAnulavel} id={fato.id} propriedadeId={fato.propriedadeId} sobreDetalhe={naFicha}
      animal={ficha?.animal} contexto={naFicha ? `${titulo ?? tituloMarco(fato)} · ${data}` : undefined}
      onFechar={() => setAnulando(false)} onSalvo={onMudou}/>;
  if (!naFicha && custos) {
    return <DialogFinanceiro titulo="Custos da tentativa" icon={CircleDollarSign} largura="ampla" onClose={() => setCustosAbertos(false)}>{custos}</DialogFinanceiro>;
  }
  if (!naFicha && (correcao || anulacao)) return correcao || anulacao;

  const agendado = Boolean(fato.previsto);
  const nome = titulo ?? tituloMarco(fato);
  const status = agendado ? "Agendado" : fato.status === "VALIDO" ? "Válido" : traduzir(fato.status) ?? "Registrado";
  const resultadoExame = fato.exame?.resultados.find(r => r.campo === "CONCLUSAO_GESTACIONAL")?.valor;
  const conclusao = typeof resultadoExame === "string" ? resultadoExame : fato.resultado;
  const realizouExame = fato.exame?.realizacao === "REALIZADO";
  const conclusaoGestacional: Record<string, string> = {
    POSITIVO: "Resultado positivo", NEGATIVO: "Resultado negativo", INCONCLUSIVO: "Resultado inconclusivo",
  };
  const resultadoAptidao = fato.resultadoAptidao ? aptidaoNoExame[fato.resultadoAptidao] : undefined;
  const causaClinica = fato.causaClinica && situacaoClinica[fato.causaClinica.estado];
  const resumoPorGrupo: Record<string, string | undefined> = {
    Tentativa: ({ IA: "Inseminação realizada", TE: "Transferência de embrião realizada", COBERTURA: "Cobertura registrada" } as Record<string, string>)[fato.tipo ?? ""],
    Avaliação: fato.exame?.realizacao === "NAO_REALIZADO" ? "Exame não realizado"
      : conclusaoGestacional[conclusao ?? ""] ?? (realizouExame ? "Exame realizado sem conclusão gestacional" : traduzir(conclusao)) ?? "Avaliação registrada",
    Restrição: fato.ate ? `Restrição até ${formatBRDateISO(fato.ate)}`
      : traduzir(fato.tipo) && `Restrição ${traduzir(fato.tipo)?.toLocaleLowerCase("pt-BR")}`,
    "Situação inicial": fato.tipo && `Situação informada como ${traduzir(fato.tipo)?.toLocaleLowerCase("pt-BR")}`,
    Gestação: tituloMarco(fato),
    Protocolo: fato.etapa?.nome ? `${fato.etapa.nome} · ${agendado ? "Etapa prevista" : "Etapa registrada"}` : tituloMarco(fato),
    Parto: traduzir(fato.desfecho ?? fato.tipo),
  };
  const sintese = fato.status === "ANULADO" ? `${nome} · Registro anulado` : resumoPorGrupo[fato.grupo] ?? nome;
  const protocolo = vinculo?.protocolo.nome ?? (fatoDoProtocolo.grupo === "Protocolo" ? fatoDoProtocolo.registro : undefined)
    ?? "Participação vinculada";
  const mesmoProtocolo = !tentativaVinculada || fatoDoProtocolo === tentativaVinculada
    || participacaoId === (tentativaVinculada.vinculoProtocolo?.participacaoId ?? tentativaVinculada.participacao?.id);
  const diaDiagnostico = mesmoProtocolo ? formatarDia(diagnosticoPrevisto) : undefined;
  const faixaProtocolo = destinoParticipacao ? <LinkHistorico href={destinoParticipacao} className="detalhe-fato-atalho detalhe-fato-protocolo"
    ariaLabel={`Ver participação no protocolo ${protocolo}${diaDiagnostico ? `, diagnóstico previsto em ${diaDiagnostico}` : ""}`}>
    <ClipboardList size={18} aria-hidden="true"/>
    <span>Protocolo <strong>{protocolo}</strong></span>
    {diaDiagnostico && <span>Diagnóstico previsto em <strong>{diaDiagnostico}</strong></span>}
    <span className="text-sm">Abrir participação</span>
    <ArrowUpRight size={17} aria-hidden="true"/>
  </LinkHistorico> : null;
  const custosBotao = temCustos && <Button secondary onClick={() => setCustosAbertos(true)}>Consultar composição dos custos</Button>;
  const acoesRegistro = podeLancar && (fato.grupo === "Parto" || tipoAnulavel && !fato.previsto) && fato.status !== "ANULADO" && <>
    {podeLancar && fato.grupo === "Parto" && fato.status !== "ANULADO" &&
      <Button secondary onClick={() => setCorrigindo(true)}>Corrigir / completar parto</Button>}
    {podeLancar && tipoAnulavel && !fato.previsto && fato.status !== "ANULADO" &&
      <Button danger={!naFicha} secondary={naFicha} className={naFicha ? "detalhe-fato-anular" : ""} onClick={() => setAnulando(true)}>Conferir anulação</Button>}
  </>;
  const produto = usouEstoque && produtoId ? `/estoque/produtos/${encodeURIComponent(produtoId)}${partidaId ? `?partidaId=${encodeURIComponent(partidaId)}` : ""}` : undefined;
  const movimento = usouEstoque && fato.movimentoEstoqueId && fato.propriedadeId != null
    ? `/estoque?movimentoId=${encodeURIComponent(fato.movimentoEstoqueId)}&propriedadeId=${fato.propriedadeId}` : undefined;
  const servico = podeFinanceiro && fato.operacaoServicoId ? `/financeiro/operacoes/${fato.operacaoServicoId}` : undefined;
  const metadado = `${data} · ${status}`;
  const vinculos = (produto || movimento || servico) && <>
    {produto && <VinculoModalHistoria
      motivo="Produto aplicado na tentativa" titulo="Material no estoque" metadado={material.partida ? `${data} · ${material.partida}` : metadado} href={produto}/>}
    {movimento && <VinculoModalHistoria motivo="Consumo registrado" titulo="Ver movimento de estoque" metadado={metadado} href={movimento}/>}
    {servico && <VinculoModalHistoria motivo="Operação financeira associada" titulo="Serviço associado" metadado={metadado} href={servico}/>}
  </>;
  const responsavel = <div>
    <dt className="text-ink-3">Responsável</dt>
    <dd>{fato.responsavel ? <>{fato.responsavel}{fato.responsavelUsuarioId == null && <span className="ml-1.5 rounded-full bg-muted px-2 text-xs text-ink-3">nome informado</span>}</> : "Não informado"}</dd>
  </div>;
  const autoria = <div>
    <dt className="text-ink-3">Lançado por</dt>
    <dd>{naFicha ? (formatarLancamento(fato.criadoEm) ?? "Data não informada") : fato.criadoEm?.slice(0, 10) ?? "—"} ·{" "}
      {fato.criadoPorId == null ? "Autoria histórica não informada" : `Usuário ${fato.criadoPorId}`}</dd>
  </div>;
  const observacao = <p className="text-sm whitespace-pre-wrap">{textoIdeagri(fato.motivo || fato.observacao || fato.anotacaoOriginal) || "Sem observação"}</p>;
  const conteudo = (
      <div className="space-y-4">
        {!naFicha && <Pill>{status}</Pill>}
        {(snapshot || (tentativa && (material.nome || material.produto || material.partida || partidaId))) && <section className="grid min-w-0 gap-3 rounded-lg border border-border bg-surface-2 p-4">
          <h3 className="font-semibold">{snapshot ? "Genética na data da tentativa" : "Material utilizado"}</h3>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            {[
              ["Material do catálogo", material.nome ?? (!usouEstoque ? material.produto : null)],
              ["Produto utilizado", usouEstoque && material.produto !== material.nome ? material.produto : null],
              ["Lote / partida", material.partida ?? (partidaId ? "Partida registrada" : null)],
              ["Pai genético", snapshot && rotuloGenitor(snapshot.pai, "Não informado")],
              ["Mãe genética", snapshot && rotuloGenitor(snapshot.mae, "Não informada")],
              ["Receptora", snapshot?.receptora?.brinco || (snapshot?.receptoraId === fato.animalId ? "Animal desta ficha" : null)],
              ["Origem documentada", snapshot?.justificativaSemOrigem],
            ].filter(([, valor]) => valor).map(([rotulo, valor]) => <div key={rotulo} className="min-w-0 break-words"><dt className="text-ink-3">{rotulo}</dt><dd>{valor}</dd></div>)}
          </dl>
        </section>}
        {!naFicha && fato.grupo === "Parto" && fato.tentativaConfirmadaId && <Button type="button" secondary onClick={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete("fatoId");
          url.searchParams.set("tentativaId", fato.tentativaConfirmadaId!);
          navegarPara(`/pecuaria/rebanho/animais/${encodeURIComponent(fato.animalId)}${url.search}#reproducao`);
        }}>Abrir tentativa vinculada</Button>}
        {fato.exame && <section className="rounded-lg border border-border p-4"><h3 className="font-semibold">{nomeExame(fato.exame.tipoExameId, fato.exame.formatoSnapshot.nome ?? "Exame reprodutivo")}</h3><p className="text-sm">Finalidades: {fato.exame.finalidades.map(f => ({APTIDAO_REPRODUTIVA:"Aptidão",DIAGNOSTICO:"Diagnóstico",RECONFIRMACAO:"Reconfirmação",SEXAGEM:"Sexagem"} as Record<string,string>)[f] ?? f).join(" · ")}</p><p className="text-sm">{fato.exame.realizacao === "NAO_REALIZADO" ? "Exame não realizado" : "Exame realizado"}</p><dl className="grid gap-3 mt-3">{fato.exame.resultados.map(r => { const campo=camposExameParaExibicao(fato.exame?.tipoExameId, fato.exame?.formatoSnapshot.campos ?? []).find(c => c.codigo===r.campo); const rotulos:Record<string,string>={POSITIVO:"Gestação confirmada",NEGATIVO:"Gestação não confirmada",INCONCLUSIVO:"Inconclusivo",M:"Macho",F:"Fêmea"}; return <div key={r.campo}><dt className="text-sm text-ink-3">{nomeCampoExame(campo ?? {codigo:r.campo})}</dt><dd>{typeof r.valor === "boolean" ? r.valor ? "Sim" : "Não" : ["CONCLUSAO_GESTACIONAL","SEXO_FETAL"].includes(r.campo) ? rotulos[String(r.valor)] ?? String(r.valor) : String(r.valor)}{r.unidade ? ` ${r.unidade}` : ""}</dd></div>; })}</dl></section>}
        {fato.resultadoAptidao && <section><h3>Aptidão no exame</h3><p>{resultadoAptidao ?? traduzir(fato.resultadoAptidao)}</p>{fato.retornoAptidaoEm && <p>Retorno de aptidão: {fato.retornoAptidaoEm.slice(0,10).split("-").reverse().join("/")}</p>}</section>}
        <dl className="grid grid-cols-1 gap-4 break-words text-sm sm:grid-cols-2">
          {(naFicha ? infoPorGrupo : [["Procedimento / resultado", traduzir(procedimento) ?? "—"]]).filter(([, valor]) => valor).map(([rotulo, valor]) => <div key={rotulo}>
            <dt className="text-ink-3">{rotulo}</dt><dd>{valor}</dd>
          </div>)}
          {(tentativa || !naFicha) && <div><dt className="text-ink-3">Ordem registrada da tentativa</dt><dd>{fato.ordem == null ? "Não informada" : `${fato.ordem}ª`}</dd></div>}
          {tentativa && <div><dt className="text-ink-3">Origem do manejo</dt><dd>{textoOrigemManejo(fato)}</dd></div>}
          {(tentativa || !naFicha) && <>
            <div><dt className="text-ink-3">Origem do material</dt><dd>{origem ? origens[origem] ?? origem : tentativa ? "Não informada" : "—"}</dd></div>
            <div><dt className="text-ink-3">Quantidade</dt><dd>{material.quantidade ?? "Não informada"}</dd></div>
          </>}
          {!naFicha && <>{responsavel}{autoria}</>}
          {podeVerValores && fato.valorProdutoAtribuido != null && (
            <div>
              <dt className="text-ink-3">Custo do material</dt>
              <dd>{brl(fato.valorProdutoAtribuido)}</dd>
            </div>
          )}
          {podeVerValores && fato.valorServicoAtribuido != null && (
            <div>
              <dt className="text-ink-3">Valor de serviço atribuído</dt>
              <dd>{brl(fato.valorServicoAtribuido)}</dd>
            </div>
          )}
        </dl>
        {custosBotao}
        {fato.grupo === "Parto" && <section className="grid gap-3 rounded-lg border border-border p-4"><h3 className="font-semibold">Parto e pós-parto</h3><dl className="grid grid-cols-2 gap-3 text-sm">{[
          ["Desfecho", fato.desfecho ?? (fato.tipo === "ABORTO" ? "Aborto" : fato.tipo === "NORMAL" || fato.tipo === "DISTOCICO" || fato.tipo === "NATIMORTO" ? "Nascimento" : "Não informado")],
          ["Horário", fato.ocorridoEm ? `${new Date(fato.ocorridoEm).toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit"})}${fato.horarioEstimado ? " · estimado" : ""}` : "Não informado"],
          ["Parto induzido", fato.induzido == null ? "Não informado" : fato.induzido ? "Sim" : "Não"],
          ["Dificuldade", fato.dificuldade == null ? "Não informada" : fato.dificuldade ? "Sim" : "Não"],
          ["Assistência", fato.assistenciaDescricao || "Não informada"],
          ["Grau de RP", fato.grauRetencaoPlacenta == null ? "Não informado" : String(fato.grauRetencaoPlacenta)],
          ["Retenção de placenta", fato.retencaoPlacenta == null ? "Não informada" : fato.retencaoPlacenta ? "Sim" : "Não"],
        ].map(([rotulo,valor])=><div key={rotulo}><dt className="text-ink-3">{rotulo}</dt><dd>{valor}</dd></div>)}</dl>{fato.vinculosPesagem?.filter(v=>!v.revogadoEm).map(v=><p key={v.id} className="text-sm">{v.sujeito === "MATRIZ" ? "Peso da matriz" : "Peso da cria"}: {v.pesagem.pesoKg} kg · pesagem em {v.pesagem.data.slice(0,10).split("-").reverse().join("/")}</p>)}{fato.examesPosParto?.map(exame=><div key={exame.id} className="text-sm rounded border border-border p-2"><p>Escore de condição corporal (ECC) · {exame.data.slice(0,10)} · {exame.status}</p><dl className="grid grid-cols-2 gap-2">{exame.resultados.map(r=><div key={r.campo}><dt className="text-ink-3">{({ESCORE:"Escore",ESCALA_MIN:"Mínimo da escala",ESCALA_MAX:"Máximo da escala",ESCALA_DESCRICAO:"Escala"} as Record<string,string>)[r.campo]??r.campo}</dt><dd>{String(r.valor)}</dd></div>)}</dl></div>)}{fato.ocorrenciasRetencaoPlacenta?.map(o=><p key={o.id} className="text-sm">Ocorrência vinculada: {o.doenca.nome}</p>)}</section>}
        {!naFicha && observacao}
        {fato.crias?.map((c, i) => (
          <div key={c.id ?? i} className="border border-border p-3 rounded-lg text-sm">
            Cria {i + 1} · {c.viva ? "Viva" : "Sem sobrevivência"} ·{" "}
            {c.sexo === "F" ? "Fêmea" : c.sexo === "M" ? "Macho" : "Sexo não informado"} · Peso ao nascer: {c.pesoKg == null ? "Não informado" : `${c.pesoKg} kg`}
            {c.viva && c.id && fato.propriedadeId && fato.status !== "ANULADO" && <ColostroCria criaId={c.id} propriedadeId={fato.propriedadeId} dataParto={fato.data} podeLancar={podeLancar} onMudou={onMudou}/>}
            {!naFicha && c.animalId && (
              <Button
                secondary
                onClick={() =>
                  navegarPara(`/pecuaria/rebanho/animais/${c.animalId}`)
                }
              >
                Abrir cadastro da cria
              </Button>
            )}
          </div>
        ))}
      </div>
  );
  if (!naFicha) return <DialogFinanceiro
    titulo={`${fato.grupo} · ${data}`} icon={ClipboardList} onClose={onFechar}
    rodape={<>
        {destinoParticipacao && <LinkHistorico href={destinoParticipacao}>Ver participação no protocolo</LinkHistorico>}
        {produto && <Button secondary onClick={() => navegarPara(produto)}>Material no estoque</Button>}
        {movimento && <LinkHistorico href={movimento}>Ver movimento de estoque</LinkHistorico>}
        {servico && <Button secondary onClick={() => navegarPara(servico)}>Serviço associado</Button>}
        {acoesRegistro}
    </>}>
    {conteudo}
  </DialogFinanceiro>;

  const transferencia = fato.tipo === "TE";
  const receptora = snapshot?.receptora;
  const origemRegistro = fato.origem ? origens[fato.origem] ?? traduzir(fato.origem) : undefined;
  const principal = tentativa && <CamposConsulta className="detalhe-fato-principal" campos={[
    ["Tentativa", fato.numeroTentativa != null ? `${fato.numeroTentativa}ª tentativa` : "Ordem não confirmada"],
    ["Reprodutor", rotuloGenitor(snapshot?.pai, "Não informado")],
    ["Doadora genética", transferencia ? rotuloGenitor(snapshot?.mae, "Não informada") : undefined],
    ["Receptora", transferencia ? [receptora?.brinco, receptora?.nome].filter(Boolean).join(" · ") || "Animal desta ficha" : undefined],
  ]}/>;
  const camposTentativa: Campo[] = [
    ["Método", traduzir(fato.tipo)],
    ["Origem do material", origem ? origens[origem] ?? origem : "Não informada"],
    ["Produto genético", material.nome ?? material.produto],
    ["Produto no estoque", usouEstoque && material.nome && material.produto !== material.nome ? material.produto : undefined],
    ["Lote / partida", material.partida ?? (partidaId ? "Partida registrada" : null)],
    ["Validade do lote", formatarDia(snapshot?.material?.partida?.validade)],
    ["Quantidade", material.quantidade ?? "Não informada"],
    ["Origem do manejo", destinoParticipacao && fato.origemManejo === "PROTOCOLO" ? undefined : textoOrigemManejo(fato)],
    ["Diagnóstico previsto", !destinoParticipacao ? formatarDia(diagnosticoPrevisto) : undefined],
    ["Ordem registrada da tentativa", fato.ordem != null && fato.ordem !== fato.numeroTentativa ? `${fato.ordem}ª` : undefined],
    ["Idade do embrião", transferencia && fato.idadeEmbriaoDias != null ? `${fato.idadeEmbriaoDias} ${fato.idadeEmbriaoDias === 1 ? "dia" : "dias"}` : undefined],
    ["Origem documentada", snapshot?.justificativaSemOrigem],
  ];
  const exame = fato.exame;
  const camposAvaliacao: Campo[] = [
    ["Exame", exame && nomeExame(exame.tipoExameId, exame.formatoSnapshot.nome ?? "Exame reprodutivo")],
    ["Finalidade", exame?.finalidades.map(f => finalidadesExame[f] ?? f).join(" · ")],
    ["Atendimento", exame?.realizacao === "NAO_REALIZADO" ? "Exame não realizado" : exame?.realizacao === "REALIZADO" ? "Exame realizado" : undefined],
    ...(exame ? resultadosDoExame(exame) : []),
    ["Sexo fetal", !exame?.resultados.some(r => r.campo === "SEXO_FETAL") && fato.sexoFetal ? rotulosResultadoExame[fato.sexoFetal] ?? traduzir(fato.sexoFetal) : undefined],
    ["Aptidão no exame", !exame?.resultados.some(r => r.campo === "APTIDAO_REPRODUTIVA") ? resultadoAptidao : undefined],
    ["Retorno de aptidão", formatarDia(fato.retornoAptidaoEm)],
    ["Conduta", fato.conduta && !(fato.conduta === "IATF" && fato.decisaoIatf === "INDICAR") ? condutas[fato.conduta] ?? traduzir(fato.conduta) : undefined],
    ["Nova IATF", fato.decisaoIatf ? decisoesIatf[fato.decisaoIatf] : undefined],
    ["Retorno", formatarDia(fato.retornoEm)],
  ];
  const anotacao = textoIdeagri(fato.anotacaoOriginal);
  const observacoes = textoIdeagri(fato.observacao);
  const campos: Campo[] = [
    ...(tentativa ? camposTentativa : infoPorGrupo),
    ...(fato.grupo === "Avaliação" ? camposAvaliacao : []),
    ["Protocolo", fato.grupo === "Protocolo" && !destinoParticipacao ? fato.registro : undefined],
    ["Responsável", fato.responsavel ?? exame?.responsavel ?? "Não informado"],
    ["Lançado por", fato.criadoPorId == null ? "Autoria histórica não informada" : `Usuário ${fato.criadoPorId}`],
    ["Data do lançamento", formatarLancamento(fato.criadoEm)],
    ["Origem do registro", origemRegistro],
    ["Situação do registro", status],
    ["Motivo", textoIdeagri(fato.motivo)],
    ["Anotação original", anotacao === observacoes ? undefined : anotacao],
    [fato.reversao ? "Justificativa" : "Observações", observacoes],
  ];
  const valoresAtribuidos = podeVerValores && [fato.valorProdutoAtribuido, fato.valorServicoAtribuido].filter(valor => valor != null);
  const custoAtribuido = valoresAtribuidos && valoresAtribuidos.length ? brl(valoresAtribuidos.reduce((total, valor) => total + Number(valor), 0)) : undefined;
  const atalhoCusto = temCustos && <button type="button" ref={acionadorCustos} className="detalhe-fato-atalho detalhe-fato-custo"
    aria-label={`Consultar composição dos custos${custoAtribuido ? `, valor atribuído ${custoAtribuido}` : ""}`}
    onClick={() => setCustosAbertos(true)}>
    <CircleDollarSign size={18} aria-hidden="true"/>
    <strong>Custo da tentativa</strong>
    <span>{custoAtribuido ?? "Consultar composição"}</span>
    <ChevronRight size={17} aria-hidden="true"/>
  </button>;

  return <>
    <ModalHistoriaCiclo titulo={nome} dataCabecalho={data} sintese={sintese}
      ocultarSintese={!!fato.reversao || (tentativa && fato.status !== "ANULADO")}
      assunto={fato.grupo === "Situação inicial" ? "Situação" : fato.grupo} fechar={onFechar}
      registro={<CamposConsulta className="detalhe-fato-dados" campos={campos}/>}
      aposRegistro={atalhoCusto}
      acoes={(acoesRegistro || podeLancar && onRegistrarDiagnostico) && <>{acoesRegistro}{podeLancar && onRegistrarDiagnostico && <BotaoAcao type="button" onClick={onRegistrarDiagnostico}>
        <ScanHeart aria-hidden="true"/>Registrar diagnóstico
      </BotaoAcao>}</>}
      vinculos={vinculos || undefined}>
      {principal}
      {faixaProtocolo}
      {fato.grupo === "Parto" && <div className="historia-dados-fato">{conteudo}</div>}
    </ModalHistoriaCiclo>
    {custos && <ModalTerrano titulo="Custos da tentativa" icone={CircleDollarSign} contexto={[ficha?.animal, nome, data].filter(Boolean).join(" · ")}
      onFechar={() => setCustosAbertos(false)} className="repro-consulta z-[1220]" overlayClassName="z-[1210]"
      onCloseAutoFocus={e => { e.preventDefault(); requestAnimationFrame(() => acionadorCustos.current?.focus({ preventScroll: true })); }}
      rodape={<RodapeReprodutivo fechar={<BotaoAcao variant="outline" onClick={() => setCustosAbertos(false)}><ArrowLeft/>Voltar à tentativa</BotaoAcao>}>{null}</RodapeReprodutivo>}>
      {custos}
    </ModalTerrano>}
    {correcao}{anulacao}
  </>;
}
