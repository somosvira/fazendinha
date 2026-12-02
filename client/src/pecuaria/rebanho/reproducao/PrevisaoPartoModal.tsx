import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { DatePicker } from "../../../components/DatePicker";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { formatBRDateISO } from "../../../lib/hoje";
import { RebanhoApiError } from "../api";
import { rotulosReprodutivos } from "./HistoricoReprodutivo";
import { consultarPrevisaoParto, salvarPrevisaoParto, situacaoPrevisaoParto, type PrevisaoIndividual } from "./previsao-parto-api";

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-sm text-ink-3">{rotulo}</dt>
    <dd className="mt-1 break-words text-sm font-semibold">{children}</dd>
  </div>;
}

function DetalhesPrevisao({ gestacao, hoje }: { gestacao: PrevisaoIndividual; hoje: string }) {
  const { previsaoParto, revisoes, tecnica, previsaoPartoDataBase: base, previsaoPartoDuracaoDias: duracao,
    previsaoPartoIdadeEmbriaoDias: idade, previsaoPartoFonteIdadeEmbriao: fonte } = gestacao;
  const origemInicial = gestacao.previsaoPartoOrigem === "CALCULADA"
    ? rotulosReprodutivos[tecnica ?? ""] ?? "Cálculo pela tentativa"
    : gestacao.previsaoPartoOrigem === "INFORMADA" ? "Informada" : "Origem não registrada";
  const tentativa = gestacao.tentativaId
    ? [gestacao.tentativaTecnica, gestacao.tentativaData && formatBRDateISO(gestacao.tentativaData)].filter(Boolean).join(" · ")
      || "Vínculo fora deste histórico"
    : "Desconhecida";
  const diferenca = previsaoParto ? situacaoPrevisaoParto(previsaoParto, hoje) : null;
  return <>
    <div className="flex items-start gap-3 rounded-lg border border-border bg-muted p-4">
      <CalendarDays className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true"/>
      <div className="grid gap-1">
        <span className="text-sm text-ink-3">Previsão de parto</span>
        <strong className="text-xl">{previsaoParto ? formatBRDateISO(previsaoParto) : "Pendente"}</strong>
        {diferenca && <span className={diferenca.ultrapassada ? "text-sm font-medium text-[var(--warn)]" : "text-sm text-ink-3"}>{diferenca.texto}</span>}
      </div>
    </div>
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Dado rotulo="Origem da previsão">{revisoes.length ? "Revisão individual" : origemInicial}</Dado>
      <Dado rotulo="Diagnóstico positivo">{formatBRDateISO(gestacao.confirmadaEm)}</Dado>
      <Dado rotulo="Tentativa vinculada">{tentativa}</Dado>
      {revisoes.length > 0 && gestacao.previsaoPartoOrigem && <Dado rotulo="Origem inicial">{origemInicial}</Dado>}
      {duracao != null && <Dado rotulo="Referência da gestação">{duracao} dias</Dado>}
      {idade != null && <Dado rotulo="Idade do embrião">D{idade} · {fonte === "DOCUMENTADA" ? "documentada" : "estimada pelo sítio"}</Dado>}
      {base && duracao != null && <Dado rotulo="Cálculo inicial">{formatBRDateISO(base)} + {duracao - (idade ?? 0)} dias</Dado>}
    </dl>
    {revisoes.length > 0 && <section className="grid gap-2 rounded-lg border border-border p-3">
      <h3 className="text-sm font-semibold">Histórico de revisões</h3>
      <ul className="divide-y divide-border text-sm">
        {revisoes.map(revisao => <li key={revisao.id} className="grid gap-1 py-2">
          <strong>{revisao.previsaoAnterior ? formatBRDateISO(revisao.previsaoAnterior) : "Pendente"} → {revisao.previsaoNova ? formatBRDateISO(revisao.previsaoNova) : "Pendente"}</strong>
          <span>{revisao.motivo}</span>
          <span className="text-ink-3">{formatBRDateISO(revisao.criadoEm)} · {revisao.autor ?? "Autor não informado"}</span>
        </li>)}
      </ul>
    </section>}
  </>;
}

export function PrevisaoPartoModal({
  animalId, animal, propriedadeId, gestacaoId, hoje, podeLancar, editarInicialmente, onFechar, onSalvo,
}: {
  animalId: string;
  animal: string;
  propriedadeId: number;
  gestacaoId: string;
  hoje: string;
  podeLancar: boolean;
  editarInicialmente: boolean;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const formulario = useId();
  const [gestacao, setGestacao] = useState<PrevisaoIndividual>();
  const [editar, setEditar] = useState(false);
  const [previsao, setPrevisao] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [conflito, setConflito] = useState(false);
  const [recarregar, setRecarregar] = useState(0);
  const emEdicao = editar && podeLancar;
  useEffect(() => {
    const controle = new AbortController();
    void consultarPrevisaoParto(animalId, propriedadeId, hoje, controle.signal).then(({ gestacao: resultado }) => {
      if (controle.signal.aborted) return;
      if (!resultado || resultado.id !== gestacaoId) {
        setErro("A gestação mudou. Atualize a ficha para consultar a previsão vigente.");
        return;
      }
      setGestacao(resultado);
      setPrevisao(resultado.previsaoParto?.slice(0, 10) ?? "");
      setEditar(editarInicialmente && !resultado.previsaoParto);
    }).catch(e => {
      if (!controle.signal.aborted) setErro(e instanceof Error ? e.message : String(e));
    });
    return () => controle.abort();
  }, [animalId, propriedadeId, hoje, gestacaoId, editarInicialmente, recarregar]);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (!gestacao || !emEdicao || salvando || conflito) return;
    if (!previsao || previsao < gestacao.confirmadaEm.slice(0, 10) || motivo.trim().length < 5) {
      setErro("Informe uma data a partir do diagnóstico e descreva o motivo ou a fonte em pelo menos 5 caracteres.");
      return;
    }
    setErro("");
    setSalvando(true);
    try {
      await salvarPrevisaoParto(gestacao.id, propriedadeId, previsao, motivo.trim(), gestacao.previsaoParto?.slice(0, 10) ?? null);
      onSalvo();
    } catch (e) {
      if (e instanceof RebanhoApiError && e.campo === "previsaoAnteriorConferida") {
        setConflito(true);
        setErro("A previsão foi revisada em outra sessão. Consulte a data vigente antes de salvar.");
        return;
      }
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  }

  function consultarNovamente() {
    setErro("");
    setConflito(false);
    setEditar(false);
    setGestacao(undefined);
    setRecarregar(valor => valor + 1);
  }

  return <DialogFinanceiro titulo={emEdicao ? gestacao?.previsaoParto ? "Revisar previsão" : "Informar previsão" : "Previsão de parto"}
    eyebrow={animal} onClose={() => { if (!salvando) onFechar(); }}
    rodape={<div className="flex flex-wrap justify-end gap-2">
      <Button secondary disabled={salvando} onClick={onFechar}>{emEdicao ? "Cancelar" : "Fechar"}</Button>
      {emEdicao ? <Button type="submit" form={formulario} disabled={salvando || conflito}>{salvando ? "Salvando…" : "Salvar previsão"}</Button>
        : gestacao && podeLancar && <Button onClick={() => setEditar(true)}>{gestacao.previsaoParto ? "Revisar previsão" : "Informar previsão"}</Button>}
    </div>}>
    <div className="grid gap-4 p-5">
      <ErrorBox erro={erro}/>
      {conflito && <Button secondary onClick={consultarNovamente}>Consultar previsão vigente</Button>}
      {!gestacao && (erro ? <Button secondary onClick={consultarNovamente}>Tentar novamente</Button>
        : <p role="status" className="text-sm text-ink-3">Carregando previsão…</p>)}
      {gestacao && (emEdicao ? <form id={formulario} className="grid gap-4" onSubmit={salvar}>
        <label>Data prevista do parto
          <DatePicker required disabled={salvando} min={gestacao.confirmadaEm.slice(0, 10)} className="mt-1.5" value={previsao} onChange={setPrevisao}/>
        </label>
        <label>Motivo ou fonte da previsão
          <input required maxLength={1000} disabled={salvando} className={classeInput} value={motivo} onChange={e => setMotivo(e.target.value)}/>
        </label>
      </form> : <DetalhesPrevisao gestacao={gestacao} hoje={hoje}/>)}
    </div>
  </DialogFinanceiro>;
}
