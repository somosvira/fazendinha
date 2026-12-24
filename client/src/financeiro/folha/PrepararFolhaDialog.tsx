import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { DialogFinanceiro } from "../DialogFinanceiro";
import { brl, Button, dataBR, ErrorBox, limitesMes } from "../financeiro-ui";
import { deCentavos, paraCentavos } from "../lib/parcelas";
import { SelectCampo } from "../SelectCampo";
import { consultarObrigacoesFolha, corrigirItemFolha, limiteItensFolha, prepararFolha, retirarItemFolha, type CandidatoFolha, type ItemFolha } from "./api";
import { competenciaPorExtenso, EstadoLeitura, useConsultaFolha, useGravacaoFolha } from "./ui";

type EdicaoItem = { incluir: boolean; devido: string; vencimento: string; compromissoId?: string; compromissoConferido?: boolean };

function VincularObrigacao({ sitio, vinculoId, item, vencimentoPadrao, disabled, onEscolher, onConferir }: {
  sitio: number; vinculoId: string; item: EdicaoItem; vencimentoPadrao: string; disabled: boolean;
  onEscolher: (dados: Partial<EdicaoItem>) => void;
  onConferir: (vinculoId: string, conferido: boolean) => void;
}) {
  const { compromissoId, devido, vencimento } = item;
  const [aberto, setAberto] = useState(() => !!compromissoId);
  const consultar = useCallback((signal: AbortSignal) => consultarObrigacoesFolha(sitio, vinculoId, signal), [sitio, vinculoId]);
  const leitura = useConsultaFolha(consultar, aberto);
  const obrigacoes = leitura.dados?.itens ?? [];
  const selecionada = obrigacoes.find(o => o.id === compromissoId);
  const conferido = !!selecionada && selecionada.devido === devido && selecionada.vencimento === vencimento;
  useEffect(() => {
    if (compromissoId) onConferir(vinculoId, conferido);
  }, [compromissoId, conferido, onConferir, vinculoId]);

  function escolher(id: string) {
    const obrigacao = obrigacoes.find(o => o.id === id);
    onEscolher(obrigacao
      ? { compromissoId: id, devido: obrigacao.devido, vencimento: obrigacao.vencimento, compromissoConferido: true }
      : { compromissoId: undefined, devido: "", vencimento: vencimentoPadrao, compromissoConferido: undefined });
  }

  return <div className="space-y-2 sm:col-span-2">
    {!aberto && <Button secondary disabled={disabled} onClick={() => setAberto(true)}>Vincular compromisso existente</Button>}
    {aberto && <>
      <EstadoLeitura {...leitura} />
      {leitura.dados && (!obrigacoes.length && !compromissoId ? <p className="text-sm text-muted-foreground">Nenhum compromisso disponível para esta pessoa.</p> :
        <label className="grid gap-1.5 text-sm font-medium">Compromisso existente
          <SelectCampo aria-label="Compromisso existente" value={compromissoId ?? ""} disabled={disabled} onValueChange={escolher}>
            <option value="">Criar novo compromisso</option>
            {compromissoId && !selecionada && <option value={compromissoId} disabled>Compromisso indisponível</option>}
            {obrigacoes.map(o => <option key={o.id} value={o.id}>{`#${o.seq} · ${dataBR(o.vencimento)} · ${brl(o.devido)} devido · ${brl(o.pago)} pago${o.descricao ? ` · ${o.descricao}` : ""}`}</option>)}
          </SelectCampo>
        </label>)}
      {compromissoId && leitura.dados && !selecionada && <p role="status" className="text-sm text-destructive">O compromisso escolhido ficou indisponível. Selecione outro ou escolha Criar novo compromisso.</p>}
      {selecionada && !conferido && <div className="space-y-2">
        <p role="status" className="text-sm text-destructive">O valor ou o vencimento mudou. Confira os dados atualizados antes de confirmar.</p>
        <Button secondary disabled={disabled} onClick={() => escolher(selecionada.id)}>Usar dados atualizados</Button>
      </div>}
      {compromissoId && leitura.erro && <Button secondary disabled={disabled} onClick={() => escolher("")}>Criar novo compromisso</Button>}
      {conferido && <p className="text-sm text-muted-foreground">O compromisso entra com seu valor, vencimento e pagamentos já registrados. Para corrigir os dados depois, retire o vínculo com a folha e ajuste a operação original.</p>}
    </>}
  </div>;
}

export function PrepararFolhaDialog({ sitio, competencia, candidatos, folhaId, onClose, onPreparada }: {
  sitio: number; competencia: string; candidatos: CandidatoFolha[]; folhaId?: string; onClose: () => void; onPreparada: () => void;
}) {
  const idForm = useId();
  const fim = limitesMes(competencia).fim.slice(0, 10);
  const [itens, setItens] = useState<Record<string, EdicaoItem>>(() => Object.fromEntries(
    candidatos.map((c, indice) => [c.vinculoId, { incluir: indice < limiteItensFolha, devido: "", vencimento: fim }]),
  ));
  const gravacao = useGravacaoFolha();
  const selecionados = Object.entries(itens).filter(([, i]) => i.incluir);
  const quantidade = selecionados.length;
  const pendenteConferencia = selecionados.some(([, i]) => i.compromissoId && !i.compromissoConferido);
  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };
  const atualiza = (id: string, parcial: Partial<EdicaoItem>) =>
    setItens(anteriores => ({ ...anteriores, [id]: { ...anteriores[id], ...parcial } }));
  const conferir = useCallback((id: string, compromissoConferido: boolean) => {
    setItens(anteriores => anteriores[id].compromissoConferido === compromissoConferido ? anteriores
      : { ...anteriores, [id]: { ...anteriores[id], compromissoConferido } });
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!quantidade || quantidade > limiteItensFolha || pendenteConferencia) return;
    const dados = selecionados.map(([vinculoId, i]) => {
      const centavos = paraCentavos(i.devido);
      return { vinculoId, devido: centavos && centavos > 0 ? deCentavos(centavos) : "", vencimento: i.vencimento, compromissoId: i.compromissoId };
    });
    if (dados.some(i => !i.devido || !i.vencimento)) {
      gravacao.setErro("Confira o valor líquido e o vencimento de cada pessoa incluída.");
      return;
    }
    const resultado = await gravacao.executar(() => prepararFolha(sitio, competencia, gravacao.chavePara(dados), dados, folhaId));
    if (resultado) onPreparada();
  }

  return <DialogFinanceiro titulo={folhaId ? "Incluir funcionários na folha" : "Preparar folha"} eyebrow={competenciaPorExtenso(competencia)} className="max-w-3xl" onClose={fechar} rodape={<div className="flex flex-wrap justify-end gap-2">
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    <Button type="submit" form={idForm} carregando={gravacao.ocupado} disabled={!quantidade || quantidade > limiteItensFolha || pendenteConferencia}>
      <span>Confirmar <span className="max-sm:sr-only">{folhaId ? "inclusão" : "preparação"}</span></span>
    </Button>
  </div>}>
    <form id={idForm} onSubmit={salvar} className="space-y-4 p-5">
      <ErrorBox erro={gravacao.erro} />
      <p className="text-sm text-muted-foreground">Confira os funcionários no demonstrativo. Informe o valor líquido devido ou vincule o compromisso existente de cada pessoa.</p>
      {candidatos.length > limiteItensFolha && <p className="text-sm text-muted-foreground">Selecione até {limiteItensFolha} funcionários por vez. Depois, use Incluir funcionários para os demais. Selecionados: {quantidade}.</p>}
      {candidatos.map(c => {
        const item = itens[c.vinculoId];
        return <fieldset key={c.vinculoId} className="space-y-3 rounded-lg border border-border p-3">
          <legend className="max-w-full px-1 font-semibold">{c.nome}</legend>
          {c.pendenciaRecorrencia && <p className="rounded-md bg-muted p-2 text-sm"><strong>Conferência pendente</strong> · {c.pendenciaRecorrencia}</p>}
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={item.incluir} disabled={gravacao.ocupado} aria-label={`Incluir ${c.nome}`} onCheckedChange={v => atualiza(c.vinculoId, { incluir: v === true, compromissoConferido: false })} />Incluir na folha</label>
          {item.incluir && <>
            <p className="text-sm text-muted-foreground">{[c.funcao, c.remuneracaoBase ? `Valor combinado: ${brl(c.remuneracaoBase)} por ${c.unidade === "DIARIA" ? "diária" : "mês"}` : "Valor combinado não cadastrado"].filter(Boolean).join(" · ")}</p>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium">Valor líquido devido (R$) *
                <Input aria-label={`Valor líquido de ${c.nome}`} name={`valor-${c.vinculoId}`} value={item.devido} onChange={e => atualiza(c.vinculoId, { devido: e.target.value })} required inputMode="decimal" disabled={gravacao.ocupado || !!item.compromissoId} />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">Vencimento *
                <DatePicker aria-label={`Vencimento de ${c.nome}`} value={item.vencimento} onChange={v => atualiza(c.vinculoId, { vencimento: v })} required disabled={gravacao.ocupado || !!item.compromissoId} />
              </label>
              <VincularObrigacao sitio={sitio} vinculoId={c.vinculoId} item={item} vencimentoPadrao={fim} disabled={gravacao.ocupado}
                onEscolher={v => atualiza(c.vinculoId, v)} onConferir={conferir} />
            </div>
          </>}
        </fieldset>;
      })}
    </form>
  </DialogFinanceiro>;
}

export function CorrigirFolhaDialog({ sitio, folhaId, item, onClose, onCorrigida }: {
  sitio: number; folhaId: string; item: ItemFolha; onClose: () => void; onCorrigida: () => void;
}) {
  const idForm = useId();
  const [devido, setDevido] = useState(item.devido);
  const [vencimento, setVencimento] = useState(item.vencimento);
  const [motivo, setMotivo] = useState("");
  const gravacao = useGravacaoFolha();
  const centavos = paraCentavos(devido);
  const pago = paraCentavos(item.pago) ?? 0;
  const valido = centavos != null && centavos > 0 && centavos >= pago && vencimento && motivo.trim().length >= 5;
  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!valido) return;
    const resultado = await gravacao.executar(async () => {
      await corrigirItemFolha(sitio, folhaId, item.id, { devido: deCentavos(centavos!), vencimento, devidoEsperado: item.devido, vencimentoEsperado: item.vencimento, motivo: motivo.trim() });
      return true;
    });
    if (resultado) onCorrigida();
  }

  return <DialogFinanceiro titulo="Corrigir valor devido" eyebrow={item.nome} onClose={fechar} rodape={<div className="flex flex-wrap justify-end gap-2">
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    <Button type="submit" form={idForm} carregando={gravacao.ocupado} disabled={!valido}>Salvar correção</Button>
  </div>}>
    <form id={idForm} onSubmit={salvar} className="space-y-4 p-5">
      <ErrorBox erro={gravacao.erro} />
      <p className="text-sm text-muted-foreground">Pago até agora: {brl(item.pago)}.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">Valor líquido devido (R$) *
          <Input inputMode="decimal" value={devido} disabled={gravacao.ocupado} onChange={e => setDevido(e.target.value)} required />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">Vencimento *
          <DatePicker aria-label="Vencimento" value={vencimento} disabled={gravacao.ocupado} onChange={setVencimento} required />
        </label>
      </div>
      {centavos != null && centavos < pago && <p role="alert" className="text-sm text-destructive">O valor devido deve cobrir o que já foi pago.</p>}
      <label className="grid gap-1.5 text-sm font-medium">Motivo da correção *
        <Textarea required minLength={5} maxLength={500} value={motivo} disabled={gravacao.ocupado} onChange={e => setMotivo(e.target.value)} />
      </label>
    </form>
  </DialogFinanceiro>;
}

export function RetirarItemFolhaDialog({ sitio, folhaId, item, onClose, onRetirado }: {
  sitio: number; folhaId: string; item: ItemFolha; onClose: () => void; onRetirado: () => void;
}) {
  const idForm = useId();
  const [motivo, setMotivo] = useState("");
  const gravacao = useGravacaoFolha();
  const valido = item.podeRetirar && motivo.trim().length >= 5;
  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };

  async function retirar(e: FormEvent) {
    e.preventDefault();
    if (!valido) return;
    const resultado = await gravacao.executar(() => retirarItemFolha(sitio, folhaId, item.id, {
      devidoEsperado: item.devido, vencimentoEsperado: item.vencimento, motivo: motivo.trim(),
    }));
    if (resultado) onRetirado();
  }

  return <DialogFinanceiro titulo="Retirar da folha" eyebrow={item.nome} tom="alerta" onClose={fechar} rodape={<div className="flex flex-wrap justify-end gap-2">
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    <Button danger type="submit" form={idForm} carregando={gravacao.ocupado} disabled={!valido}>Confirmar retirada</Button>
  </div>}>
    <form id={idForm} onSubmit={retirar} className="space-y-4 p-5">
      <ErrorBox erro={gravacao.erro} />
      <p className="text-sm">{item.adotado
        ? "A folha deixa de somar este compromisso. O compromisso e seus pagamentos anteriores ficam na operação original."
        : "O compromisso será cancelado e sairá dos totais desta folha. A retirada ficará registrada no histórico."}</p>
      <label className="grid gap-1.5 text-sm font-medium">Motivo da retirada *
        <Textarea required minLength={5} maxLength={500} value={motivo} disabled={gravacao.ocupado} onChange={e => setMotivo(e.target.value)} />
      </label>
    </form>
  </DialogFinanceiro>;
}
