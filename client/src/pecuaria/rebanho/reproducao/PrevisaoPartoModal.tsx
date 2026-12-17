import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { formatarLancamento } from "./data-lancamento";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, CalendarClock, ArrowLeft } from "lucide-react";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { formatBRDateISO } from "../../../lib/hoje";
import { rotulosReprodutivos } from "./HistoricoReprodutivo";
import { consultarPrevisaoParto, situacaoPrevisaoParto, type PrevisaoIndividual } from "./previsao-parto-api";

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
          <span>{textoIdeagri(revisao.motivo)}</span>
          <span className="text-ink-3">{formatarLancamento(revisao.criadoEm)} · {revisao.autor ?? "Autor não informado"}</span>
        </li>)}
      </ul>
    </section>}
  </>;
}

export function PrevisaoPartoModal({
  animalId, animal, propriedadeId, gestacaoId, hoje, onFechar,
}: {
  animalId: string;
  animal: string;
  propriedadeId: number;
  gestacaoId: string;
  hoje: string;
  onFechar: () => void;
}) {
  const [gestacao, setGestacao] = useState<PrevisaoIndividual>();
  const [erro, setErro] = useState("");
  const [recarregar, setRecarregar] = useState(0);
  useEffect(() => {
    const controle = new AbortController();
    void consultarPrevisaoParto(animalId, propriedadeId, hoje, controle.signal).then(({ gestacao: resultado }) => {
      if (controle.signal.aborted) return;
      if (!resultado || resultado.id !== gestacaoId) {
        setErro("A gestação mudou. Atualize a ficha para consultar a previsão vigente.");
        return;
      }
      setGestacao(resultado);
    }).catch(e => {
      if (!controle.signal.aborted) setErro(e instanceof Error ? e.message : String(e));
    });
    return () => controle.abort();
  }, [animalId, propriedadeId, hoje, gestacaoId, recarregar]);

  return <DialogFinanceiro icon={CalendarClock} titulo="Previsão de parto" eyebrow={animal} onClose={onFechar} largura="compacta"
    rodape={<Button secondary onClick={onFechar}><ArrowLeft aria-hidden="true"/>Voltar à gestação</Button>}>
    <div className="grid gap-4">
      <ErrorBox erro={erro}/>
      {gestacao ? <DetalhesPrevisao gestacao={gestacao} hoje={hoje}/>
        : erro ? <Button secondary onClick={() => { setErro(""); setRecarregar(valor => valor + 1); }}>Tentar novamente</Button>
        : <p role="status" className="text-sm text-ink-3">Carregando previsão…</p>}
    </div>
  </DialogFinanceiro>;
}
