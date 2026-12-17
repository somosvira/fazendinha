import { CalendarClock, Syringe } from "lucide-react";
import { reqProtocolo } from "./api";
import {
  CampoResponsavel,
  responsavelIncompleto,
  responsavelDoRegistro,
  responsavelParaPayload,
  type Responsavel,
} from "../components/CampoResponsavel";
import { dataHoraISO, horarioIatf } from "../reproducao/CampoDataIatf";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { PainelCadastro, classeInput } from "../../../financeiro/PainelCadastro";
import type { AplicacaoInput } from "../sanidade/api";
import { FormAplicacaoServico } from "../sanidade/FormAplicacaoServico";
import type { EtapaIatf } from "../reproducao/Iatf";

export type RevisaoRetroativaAutomacao = {
  animalId: string;
  etapaId: string;
  decisao: "REGISTRAR_MANUALMENTE" | "DISPENSAR";
  motivo: string;
};
export type PreparacaoAutomacaoEntrada = { animalId: string; etapaId: string; dados: Record<string, unknown> };
type CamadaPreparo = { camada?: "sobreDetalhe" };
type Etapa = EtapaIatf & { id: string };
export function PreparacaoAutomacao({
  camada,
  etapas,
  animais,
  propriedadeId,
  protocoloId,
  inicio,
  onChange,
}: CamadaPreparo & {
  etapas: Etapa[];
  animais: Array<{ id: string; brinco: string }>;
  propriedadeId: number;
  protocoloId: string;
  inicio: string;
  onChange: (entradas: PreparacaoAutomacaoEntrada[], pronta: boolean, revisoes: RevisaoRetroativaAutomacao[]) => void;
}) {
  const identidade = JSON.stringify([propriedadeId, protocoloId, inicio, animais.map((a) => a.id), etapas]);
  return (
    <Preparacao
      camada={camada}
      key={identidade}
      etapas={etapas}
      animais={animais}
      propriedadeId={propriedadeId}
      protocoloId={protocoloId}
      inicio={inicio}
      onChange={onChange}
    />
  );
}
function Preparacao({
  camada,
  etapas,
  animais,
  propriedadeId,
  protocoloId,
  inicio,
  onChange,
}: CamadaPreparo & {
  etapas: Etapa[];
  animais: Array<{ id: string; brinco: string }>;
  propriedadeId: number;
  protocoloId: string;
  inicio: string;
  onChange: (entradas: PreparacaoAutomacaoEntrada[], pronta: boolean, revisoes: RevisaoRetroativaAutomacao[]) => void;
}) {
  const [previa, setPrevia] = useState<{
      automacaoHabilitada: boolean;
      itens: Array<{
        animalId: string;
        etapaId: string;
        programadaPara: string | null;
        vencida: boolean;
        previsaoPendente: boolean;
      }>;
    } | null>(null),
    [erroPrevia, setErroPrevia] = useState<string | null>(null);
  const automaticas = etapas.filter((e) => e.momento?.politicaExecucao === "AUTOMATICA_EXCECAO");
  useEffect(() => {
    if (!automaticas.length || !animais.length || !inicio) return;
    let vivo = true;
    void (async () => {
      try {
        const d = await reqProtocolo<NonNullable<typeof previa>>("/automacoes/previa-adesao", propriedadeId, {
          propriedadeId,
          protocoloId,
          animais: animais.map((a) => ({ animalId: a.id, inicioPrevisto: dataHoraISO(inicio) })),
        });
        if (vivo) setPrevia(d);
      } catch (e) {
        if (vivo) setErroPrevia(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);
  // O envio do protocolo omite campos de aplicação. A revisão individual reabre
  // o formulário com os dados conferidos, sem reaproveitar autorizações.
  const [aplicacoes, setAplicacoes] = useState<Record<string, AplicacaoInput>>({});
  const [cienciaSanitaria, setCienciaSanitaria] = useState(false);
  const [preparadas, setPreparadas] = useState<Record<string, PreparacaoAutomacaoEntrada[]>>({}),
    [aberta, setAberta] = useState<Etapa | null>(null);
  const [revisadas, setRevisadas] = useState<Record<string, RevisaoRetroativaAutomacao[]>>({}),
    [retroativa, setRetroativa] = useState<Etapa | null>(null);
  const callback = useRef(onChange);
  callback.current = onChange;
  const pronta =
    automaticas.length === 0 ||
    (!!previa &&
      !previa.itens.some((i) => i.previsaoPendente) &&
      animais.length > 0 &&
      automaticas.every((e) => (preparadas[e.id]?.length ?? revisadas[e.id]?.length) === animais.length));
  useEffect(() => {
    callback.current(Object.values(preparadas).flat(), pronta, Object.values(revisadas).flat());
  }, [preparadas, pronta, revisadas]);
  if (!automaticas.length) return null;
  const contextoAnimal = animais.length === 1 ? animais[0].brinco : undefined;
  const dataPrevista = (etapa: Etapa) => previa?.itens.find((i) => i.etapaId === etapa.id && i.vencida)?.programadaPara;

  return (
    <section className="grid gap-3" aria-label="Preparação das etapas automáticas">
      <h3 className="font-semibold">Preparar execução automática</h3>
      <ErrorBox erro={erroPrevia} />
      {!previa && !erroPrevia && <p role="status">Conferindo horários programados…</p>}
      {previa && !previa.automacaoHabilitada && (
        <p role="alert" className="text-sm">
          A execução automática está desabilitada neste ambiente. Os agendamentos dependem da habilitação operacional
          para serem executados.
        </p>
      )}
      {automaticas.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
          <div>
            <strong>
              {e.momento?.nome} · {e.nome}
            </strong>
            <p className="text-sm">
              {previa?.itens.find((i) => i.etapaId === e.id)?.programadaPara
                ? horarioIatf(previa.itens.find((i) => i.etapaId === e.id)!.programadaPara!, "HORA")
                : "Horário a conferir"}{" "}
              · {e.momento?.fusoHorario} ·{" "}
              {preparadas[e.id]
                ? `${preparadas[e.id].length} ${preparadas[e.id].length === 1 ? "animal preparado" : "animais preparados"}`
                : revisadas[e.id]
                  ? "Etapa retroativa revisada"
                  : "Dados ainda não conferidos"}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              secondary
              type="button"
              disabled={!previa || previa.itens.some((i) => i.etapaId === e.id && (i.vencida || i.previsaoPendente))}
              onClick={() => {
                setRevisadas((r) => {
                  const n = { ...r };
                  delete n[e.id];
                  return n;
                });
                setCienciaSanitaria(false);
                setAberta(e);
              }}
            >
              {preparadas[e.id] ? "Revisar preparo" : "Preparar"}
            </Button>
            {previa?.itens.some((i) => i.etapaId === e.id && i.vencida) && (
              <Button secondary type="button" onClick={() => setRetroativa(e)}>
                Revisar etapa vencida
              </Button>
            )}
          </div>
        </div>
      ))}
      {aberta &&
        (aberta.tipo === "APLICACAO" ? (
          <FormAplicacaoServico
            identificacaoPreparo={contextoAnimal}
            camada={camada}
            key={aberta.id}
            animalId={animais[0].id}
            animais={animais.map((a) => ({ ...a, propriedadeId }))}
            propriedadeId={propriedadeId}
            dataInicial={inicio.slice(0, 10)}
            momentoIatf={inicio}
            preparoGuardado={aplicacoes[aberta.id]}
            parametrosIniciais={
              aberta.planoAplicacao
                ? {
                    produtoId: aberta.planoAplicacao.produtoId,
                    dose: aberta.planoAplicacao.dose,
                    unidade: aberta.planoAplicacao.unidadeDose,
                    via: aberta.planoAplicacao.via ?? undefined,
                    tipoAplicacaoId: aberta.planoAplicacao.tipoAplicacaoId ?? undefined,
                  }
                : undefined
            }
            onFechar={() => setAberta(null)}
            onSalvo={() => {}}
            rotuloSubmeter="Guardar preparação"
            conteudoExtra={
              <div className="grid gap-3">
                <p className="text-sm">{aberta.nome}</p>
                <label className="flex gap-2">
                  <input
                    className="mt-1 size-4 shrink-0"
                    type="checkbox"
                    checked={cienciaSanitaria}
                    onChange={(e) => setCienciaSanitaria(e.target.checked)}
                  />
                  Confirmo ciência dos alertas sanitários aplicáveis a esta preparação.
                </label>
              </div>
            }
            onConferirConjunto={async (itens) => {
              if (animais.length === 1 && itens.length === 1) setAplicacoes(p => ({ ...p, [aberta.id]: itens[0] }));
              setPreparadas((p) => ({
                ...p,
                [aberta.id]: itens.map(
                  ({
                    animalId,
                    tarefaId: _tarefa,
                    propriedadeId: _propriedade,
                    data: _data,
                    aplicadaEm: _hora,
                    ...dados
                  }) => ({ animalId, etapaId: aberta.id, dados: { ...dados, tipo: "APLICACAO", cienciaSanitaria } }),
                ),
              }));
              setAberta(null);
            }}
          />
        ) : aberta.tipo === "RETIRADA" ? (
          <PrepararRetirada
            anterior={preparadas[aberta.id]?.[0]?.dados}
            contextoAnimal={contextoAnimal}
            camada={camada}
            etapa={aberta}
            etapas={etapas}
            onFechar={() => setAberta(null)}
            onPreparar={(dados) => {
              setPreparadas((p) => ({
                ...p,
                [aberta.id]: animais.map((a) => ({ animalId: a.id, etapaId: aberta.id, dados })),
              }));
              setAberta(null);
            }}
          />
        ) : (
          <ErrorBox erro="Esta ação exige atendimento manual. Revise o modelo antes de iniciar." />
        ))}
      {retroativa && (
        <RevisarRetroativo
          anterior={revisadas[retroativa.id]?.[0]}
          contextoAnimal={contextoAnimal}
          dataPrevista={dataPrevista(retroativa)}
          camada={camada}
          etapa={retroativa}
          onFechar={() => setRetroativa(null)}
          onRevisar={(decisao, motivo) => {
            setPreparadas((p) => {
              const n = { ...p };
              delete n[retroativa.id];
              return n;
            });
            setRevisadas((r) => ({
              ...r,
              [retroativa.id]: animais.map((a) => ({ animalId: a.id, etapaId: retroativa.id, decisao, motivo })),
            }));
            setRetroativa(null);
          }}
        />
      )}
    </section>
  );
}
function PrepararRetirada({
  anterior,
  camada,
  etapa,
  etapas,
  contextoAnimal,
  onFechar,
  onPreparar,
}: CamadaPreparo & {
  anterior?: Record<string, unknown>;
  contextoAnimal?: string;
  etapa: Etapa;
  etapas: Etapa[];
  onFechar: () => void;
  onPreparar: (dados: Record<string, unknown>) => void;
}) {
  const insercaoInicial = typeof anterior?.insercaoEtapaId === "string" ? anterior.insercaoEtapaId : "";
  const [responsavelInicial] = useState(() =>
    responsavelDoRegistro({
      responsavelUsuarioId:
        typeof anterior?.responsavelUsuarioId === "number" ? anterior.responsavelUsuarioId : undefined,
      responsavel: typeof anterior?.responsavel === "string" ? anterior.responsavel : undefined,
    }),
  );
  const [insercao, setInsercao] = useState(insercaoInicial),
    [responsavel, setResponsavel] = useState<Responsavel>(responsavelInicial);
  const indice = etapas.findIndex((e) => e.id === etapa.id);
  const origens = etapas.slice(0, indice).filter((e) => e.subtipo === "INSERCAO_DISPOSITIVO");
  return (
    <PainelCadastro
      icon={Syringe}
      camada={camada}
      aberto
      titulo={`Preparar ${etapa.nome}`}
      subtitulo={contextoAnimal}
      onFechar={onFechar}
      alteracoesExternas={insercao !== insercaoInicial || responsavel !== responsavelInicial}
      rodape={(fechar) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button secondary type="button" onClick={fechar}>
            Voltar à etapa
          </Button>
          <Button
            disabled={!origens.some((o) => o.id === insercao) || responsavelIncompleto(responsavel)}
            onClick={() =>
              onPreparar({ tipo: "RETIRADA", insercaoEtapaId: insercao, ...responsavelParaPayload(responsavel) })
            }
          >
            Guardar preparação
          </Button>
        </div>
      )}
    >
      <div className="grid gap-4">
        <label>
          Inserção de origem
          <select className={classeInput} value={insercao} onChange={(e) => setInsercao(e.target.value)}>
            <option value="">Selecione a inserção deste protocolo</option>
            {origens.map((e) => (
              <option key={e.id} value={e.id}>
                {e.momento?.nome} · {e.nome}
              </option>
            ))}
          </select>
        </label>
        {!origens.length && (
          <ErrorBox erro="Não há uma inserção anterior neste protocolo. Revise a origem antes de programar a retirada." />
        )}
        <CampoResponsavel
          id="automacao-responsavel"
          rotulo="Responsável"
          classeInput={classeInput}
          valor={responsavel}
          onChange={setResponsavel}
        />
      </div>
    </PainelCadastro>
  );
}

function tempoEmAtraso(prevista: string) {
  // A elegibilidade vem da prévia. Sem horário não há precisão para calcular horas.
  if (!prevista.includes("T")) return "Etapa vencida";
  const minutos = Math.floor((Date.now() - Date.parse(prevista)) / 60_000);
  if (!Number.isFinite(minutos) || minutos < 0) return "Etapa vencida";
  if (minutos < 1) return "Atraso de menos de 1 min";
  const dias = Math.floor(minutos / 1440);
  const horas = Math.floor((minutos % 1440) / 60);
  const duracao = dias
    ? [dias === 1 ? "1 dia" : dias + " dias", horas && horas + " h"]
    : [horas && horas + " h", minutos % 60 && (minutos % 60) + " min"];
  return "Atraso de " + duracao.filter(Boolean).join(" e ");
}

function RevisarRetroativo({
  anterior,
  camada,
  etapa,
  contextoAnimal,
  dataPrevista,
  onFechar,
  onRevisar,
}: CamadaPreparo & {
  anterior?: RevisaoRetroativaAutomacao;
  contextoAnimal?: string;
  dataPrevista?: string | null;
  etapa: Etapa;
  onFechar: () => void;
  onRevisar: (decisao: RevisaoRetroativaAutomacao["decisao"], motivo: string) => void;
}) {
  const [decisao, setDecisao] = useState<RevisaoRetroativaAutomacao["decisao"] | "">(anterior?.decisao ?? ""),
    [motivo, setMotivo] = useState(anterior?.motivo ?? "");
  return (
    <PainelCadastro
      icon={CalendarClock}
      camada={camada}
      aberto
      titulo={`Revisar etapa vencida · ${etapa.nome}`}
      subtitulo={contextoAnimal}
      onFechar={onFechar}
      rodape={(fechar) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button secondary type="button" onClick={fechar}>
            Voltar à etapa
          </Button>
          <Button
            disabled={!decisao || motivo.trim().length < 5}
            onClick={() => {
              if (decisao) onRevisar(decisao, motivo.trim());
            }}
          >
            Guardar revisão
          </Button>
        </div>
      )}
    >
      <div className="grid gap-4">
        {dataPrevista && (
          <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            Horário previsto · {horarioIatf(dataPrevista, "HORA")}
            <strong className="mt-1 block">{tempoEmAtraso(dataPrevista)}</strong>
          </p>
        )}
        <label>
          Como tratar esta etapa?
          <select
            className={classeInput}
            value={decisao}
            onChange={(e) => setDecisao(e.target.value as typeof decisao)}
          >
            <option value="">Escolha o tratamento</option>
            <option value="REGISTRAR_MANUALMENTE">Manter pendente para registrar os dados reais</option>
            <option value="DISPENSAR">Dispensar com justificativa</option>
          </select>
        </label>
        <label>
          Motivo
          <textarea
            className={classeInput}
            minLength={5}
            maxLength={1000}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </label>
      </div>
    </PainelCadastro>
  );
}
