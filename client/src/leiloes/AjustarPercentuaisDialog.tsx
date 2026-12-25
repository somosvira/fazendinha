// Ajuste manual de percentuais entre os OUTROS sócios: a nossa parte fica travada (mudá-la tem efeito
// financeiro e terá fluxo próprio de venda/compra de cota). Cria nova versão; a anterior fica no histórico.
import { useMemo, useState } from "react";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { getHojeISO } from "@/lib/hoje";
import { CAMPO, SELECT } from "../financeiro/CamposOperacao";
import { Button, ErrorBox } from "../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import { SelectCampo } from "../financeiro/SelectCampo";
import { ajustarComposicao as ajustarApi, formatarPct, LeiloesApiError, type Condominio, type CotaEnvio, type OpcoesLeiloes } from "./api";
import { fecharSoma, percentualEmUnidades, UM_INTEIRO } from "./lib/rateio";

type Linha = { chave: number; parceiroId: string; nome: string; percentual: string; antes: string | null };
const unidades = (t: string) => { try { return t.trim() ? percentualEmUnidades(t) : null; } catch { return null; } };
const pct = (u: bigint) => `${(Number(u) / 1e10).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
const exibir = (p: string) => Number(p).toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false });

export function AjustarPercentuaisDialog({ condominio, parceiros, ajustar = ajustarApi, onFechar, onSalvo }: {
  condominio: Condominio;
  parceiros: OpcoesLeiloes["parceiros"];
  ajustar?: (id: string, input: { propriedadeId?: number; vigenteDesde: string; motivo: string; cotas: CotaEnvio[] }) => Promise<Condominio>;
  onFechar: () => void;
  onSalvo: (c: Condominio) => void;
}) {
  const nossa = condominio.socios.find((s) => s.propria)!;
  const [linhas, setLinhas] = useState<Linha[]>(() => condominio.socios.filter((s) => !s.propria).map((s, i) => ({ chave: i + 1, parceiroId: s.parceiroId ?? "", nome: s.nome, percentual: exibir(s.percentual), antes: s.percentual })));
  const [vigenteDesde, setVigenteDesde] = useState(getHojeISO());
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const situacao = useMemo(() => {
    // A tela exibe quatro casas e o banco guarda dez. Não redistribua as frações
    // de quem ficou fora do acerto, nem crie uma versão só por arredondamento.
    let ultimoEditado = -1;
    const percentuais = linhas.map((l, i) => {
      if (l.antes != null && exibir(l.antes) === l.percentual) return l.antes;
      ultimoEditado = i;
      return l.percentual;
    });
    const us = [percentualEmUnidades(nossa.percentual), ...percentuais.map(unidades)];
    const soma = us.reduce<bigint>((s, u) => s + (u ?? 0n), 0n);
    const valores = [nossa.percentual, ...percentuais];
    const fechado = ultimoEditado >= 0 ? fecharSoma(valores, ultimoEditado + 1) : { fecha: soma === UM_INTEIRO, valores };
    const finais = fechado.valores.slice(1);
    const completas = linhas.every((l, i) => l.parceiroId && (us[i + 1] ?? 0n) > 0n);
    const antes = condominio.socios.filter((s) => !s.propria).map((s) => `${s.parceiroId}:${percentualEmUnidades(s.percentual)}`).sort().join("|");
    const depois = linhas.map((l, i) => `${l.parceiroId}:${unidades(finais[i] ?? l.percentual)}`).sort().join("|");
    return { soma, fecha: fechado.fecha, finais, completas, mudou: antes !== depois };
  }, [linhas, nossa, condominio.socios]);
  const podeSalvar = !!vigenteDesde && situacao.fecha && situacao.completas && situacao.mudou && motivo.trim().length >= 5 && !salvando;

  async function salvar() {
    setErro(null); setSalvando(true);
    try {
      onSalvo(await ajustar(condominio.id, { propriedadeId: condominio.propriedadeId, vigenteDesde, motivo: motivo.trim(), cotas: [{ propria: true, percentual: nossa.percentual }, ...linhas.map((l, i) => ({ parceiroId: l.parceiroId, percentual: (situacao.finais[i] ?? l.percentual).replace(",", ".") }))] }));
    } catch (e) { setErro(e instanceof LeiloesApiError ? e.message : "Não foi possível salvar a nova composição."); }
    finally { setSalvando(false); }
  }

  const disponiveis = (atual: string) => parceiros.filter((p) => p.id === atual || !linhas.some((l) => l.parceiroId === p.id));
  return <DialogFinanceiro titulo="Ajustar percentuais" eyebrow={`${condominio.animal.nome} · a nossa parte (${formatarPct(nossa.percentual)}) fica como está`} onClose={onFechar} largura="ampla">
    <form className="grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); if (podeSalvar) void salvar(); }}>
      <p className="rounded-lg bg-[var(--campo-info-claro,#e4efff)] p-3 text-sm text-[var(--campo-info,#245e87)]">Use para registrar um acerto entre os sócios, como uma cota que trocou de dono. A nossa parte não muda aqui, porque isso gera lançamento financeiro. A venda e a compra de cota terão um fluxo próprio.</p>
      <table className="lei-socios" aria-label="Novos percentuais">
        <thead><tr><th>Sócio</th><th>Participação</th><th className="text-right">Antes</th><th><span className="sr-only">Ações</span></th></tr></thead>
        <tbody>
          <tr><td><strong>Nós</strong><small className="block text-ink-3">Não muda neste ajuste</small></td>
            <td><span className="flex items-center gap-1.5"><Input aria-label="Nossa participação" readOnly className={`${CAMPO} mt-0 bg-muted text-right`} value={exibir(nossa.percentual)} /><span className="text-ink-3">%</span></span></td>
            <td className="text-right text-ink-3">{formatarPct(nossa.percentual)}</td><td /></tr>
          {linhas.map((l) => <tr key={l.chave}>
            <td>{l.antes != null ? l.nome : <SelectCampo aria-label="Novo sócio" className={SELECT} value={l.parceiroId} onValueChange={(v) => setLinhas(linhas.map((x) => x.chave === l.chave ? { ...x, parceiroId: v, nome: parceiros.find((p) => p.id === v)?.nome ?? "" } : x))}><option value="">Selecione um sócio</option>{disponiveis(l.parceiroId).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo>}</td>
            <td><span className="flex items-center gap-1.5"><Input inputMode="decimal" aria-label={`Participação de ${l.nome || "novo sócio"}`} className={`${CAMPO} mt-0 text-right`} value={l.percentual} onChange={(e) => setLinhas(linhas.map((x) => x.chave === l.chave ? { ...x, percentual: e.target.value } : x))} /><span className="text-ink-3">%</span></span></td>
            <td className="text-right text-ink-3">{l.antes != null ? formatarPct(l.antes) : "novo"}</td>
            <td><button type="button" className="lei-remover" aria-label={`Remover ${l.nome || "sócio"}`} onClick={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))}>×</button></td>
          </tr>)}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="button" secondary onClick={() => setLinhas([...linhas, { chave: Date.now(), parceiroId: "", nome: "", percentual: "", antes: null }])}>+ Adicionar sócio</Button>
        <span role="status" className={`ml-auto text-sm font-semibold ${situacao.fecha ? "text-primary" : "text-destructive"}`}>{situacao.fecha ? "Soma 100% ✓" : `Soma ${pct(situacao.soma)} · ${situacao.soma < UM_INTEIRO ? "faltam" : "sobram"} ${pct(situacao.soma < UM_INTEIRO ? UM_INTEIRO - situacao.soma : situacao.soma - UM_INTEIRO)}`}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">Vale a partir de *<DatePicker required aria-label="Vale a partir de" className="mt-1.5" value={vigenteDesde} min={condominio.vigenteDesde ?? undefined} onChange={setVigenteDesde} /></label>
        <label className="text-sm font-medium sm:col-span-2">Motivo *<Input className={CAMPO} maxLength={500} placeholder="Ex.: João vendeu 10% para Marcos" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
      </div>
      <ErrorBox erro={erro} />
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        <Button type="button" secondary onClick={onFechar}>Cancelar</Button>
        <Button type="submit" disabled={!podeSalvar}>{salvando ? "Salvando…" : "Salvar nova composição"}</Button>
      </div>
    </form>
  </DialogFinanceiro>;
}
