import { useId, useState, type FormEvent } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/DatePicker";
import { Textarea } from "@/components/ui/textarea";
import { DialogFinanceiro } from "../DialogFinanceiro";
import { Button, dataBR, ErrorBox } from "../financeiro-ui";
import { atualizarVencimentosFolha, limiteItensFolha, type ItemFolha } from "./api";
import { useGravacaoFolha } from "./ui";

export function VencimentosFolhaDialog({ sitio, folhaId, vencimentoAtual, itens, onClose, onSalvo }: {
  sitio: number;
  folhaId: string;
  vencimentoAtual: string;
  itens: ItemFolha[];
  onClose: () => void;
  onSalvo: () => void;
}) {
  const idForm = useId();
  const [vencimento, setVencimento] = useState(vencimentoAtual.slice(0, 10));
  const [motivo, setMotivo] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const gravacao = useGravacaoFolha();
  const podeSalvar = !!vencimento && vencimento !== vencimentoAtual.slice(0, 10) && motivo.trim().length >= 5 && selecionados.length > 0;
  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!podeSalvar) return;
    const dados = { vencimento, motivo: motivo.trim(), itens: itens.filter(i => selecionados.includes(i.id))
      .map(i => ({ itemId: i.id, devidoEsperado: i.devido, vencimentoEsperado: i.vencimento })) };
    const resultado = await gravacao.executar(async () => { await atualizarVencimentosFolha(sitio, folhaId, dados); return true; });
    if (resultado) onSalvo();
  }

  return <DialogFinanceiro titulo="Alterar vencimentos" eyebrow={`Vencimento em ${dataBR(vencimentoAtual)}`} onClose={fechar} rodape={<div className="flex flex-wrap justify-end gap-2">
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    <Button type="submit" form={idForm} disabled={!podeSalvar} carregando={gravacao.ocupado}>Salvar vencimentos</Button>
  </div>}>
    <form id={idForm} onSubmit={salvar} className="space-y-4">
      <ErrorBox erro={gravacao.erro} />
      <label className="grid gap-2 text-sm font-medium">Novo vencimento *
        <DatePicker aria-label="Novo vencimento" required value={vencimento} onChange={setVencimento} disabled={gravacao.ocupado} />
      </label>
      <label className="grid gap-2 text-sm font-medium">Motivo da alteração *
        <Textarea required minLength={5} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)} disabled={gravacao.ocupado} />
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Pessoas neste vencimento</legend>
        {itens.length > limiteItensFolha && <p className="text-sm text-muted-foreground">Selecione até {limiteItensFolha} pessoas por alteração.</p>}
        <ul className="max-h-52 divide-y divide-border overflow-y-auto">
          {itens.map(i => {
            const marcado = selecionados.includes(i.id);
            return <li key={i.id} className="flex items-center gap-2 py-2 text-sm">
              <Checkbox id={`${idForm}-${i.id}`} checked={marcado} disabled={gravacao.ocupado || (!marcado && selecionados.length >= limiteItensFolha)}
                onCheckedChange={v => setSelecionados(ids => v ? [...ids, i.id] : ids.filter(id => id !== i.id))} />
              <label htmlFor={`${idForm}-${i.id}`}>{i.nome}</label>
            </li>;
          })}
        </ul>
      </fieldset>
    </form>
  </DialogFinanceiro>;
}
