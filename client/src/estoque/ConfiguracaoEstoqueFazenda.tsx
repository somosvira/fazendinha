import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { SELECT } from "@/financeiro/CamposOperacao";
import { ErrorBox, Panel } from "@/financeiro/financeiro-ui";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { EVENTO_CONFIGURACAO_GASTOS } from "@/financeiro/novo-api";
import { ApiError, salvarConfiguracaoEstoque, type ModoEstoque } from "./api";
import { useConfiguracaoEstoque } from "./useConfiguracaoEstoque";

const ROTULOS_IMPEDIMENTOS: Record<string, string> = {
  MOVIMENTOS: "Há movimentos de estoque registrados.",
  BASES_VALORIZACAO: "Há bases de valorização de estoque registradas.",
  PARTIDAS: "Há lotes de produtos registrados.",
  RASCUNHOS_ESTOQUE: "Há operações de estoque em rascunho.",
  CONSUMO_NUTRICIONAL_PENDENTE: "Há consumo nutricional pendente.",
  APLICACOES_PENDENTES: "Há aplicações pendentes vinculadas ao estoque.",
};

export function ConfiguracaoEstoqueFazenda({ podeEditar, onSalvo }: { podeEditar: boolean; onSalvo?: () => void }) {
  const { dados, setDados, erro, carregando, recarregar } = useConfiguracaoEstoque();
  const [escolha, setEscolha] = useState<ModoEstoque | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState<string | null>(null);
  const [conflito, setConflito] = useState(false);
  const emCurso = useRef(false);
  const toast = useToast();
  const modo = escolha ?? dados?.modo;
  const unico = modo === "UNICO";
  const podeSalvar = !!dados && podeEditar && modo !== dados.modo && dados.impedimentos.length === 0 && !salvando && !conflito && !carregando && !erro;

  async function salvar() {
    if (!podeSalvar || !modo || !dados || emCurso.current) return;
    emCurso.current = true;
    setSalvando(true);
    setErroSalvar(null);
    try {
      const atualizado = await salvarConfiguracaoEstoque(modo, dados.versao);
      setDados(atualizado);
      // O estoque único passa todos os sítios para o modo Gastos: o app reconfere os modos.
      if (atualizado.modo === "UNICO") window.dispatchEvent(new CustomEvent(EVENTO_CONFIGURACAO_GASTOS));
      onSalvo?.();
      setEscolha(null);
      toast.success(atualizado.modo === "UNICO" ? "Estoque único ativado para todos os sítios." : "Estoque por sítio ativado.");
    } catch (falha) {
      setErroSalvar(falha instanceof Error ? falha.message : String(falha));
      if (falha instanceof ApiError && falha.status === 409) {
        setConflito(true);
        setEscolha(null);
        recarregar();
      }
    } finally {
      emCurso.current = false;
      setConfirmando(false);
      setSalvando(false);
    }
  }

  return <Panel className="space-y-4 p-4 sm:p-5">
    <div>
      <h2 id="estoque-da-fazenda" className="text-lg font-semibold">Estoque da fazenda</h2>
      <p className="text-sm text-ink-3">Esta escolha vale para todos os sítios da fazenda.</p>
    </div>
    <ErrorBox erro={erro ?? erroSalvar} />
    {erro && <Button type="button" variant="outline" onClick={recarregar}>Tentar novamente</Button>}
    {carregando && <p role="status">{dados ? "Atualizando controle de estoque…" : "Carregando controle de estoque…"}</p>}
    {dados && <form className="grid gap-4" onSubmit={evento => {
      evento.preventDefault();
      if (podeSalvar) setConfirmando(true);
    }}>
      <label className="text-sm font-medium">Controle de estoque
        <SelectCampo aria-label="Controle de estoque" pesquisavel={false} className={SELECT} value={modo} disabled={!podeEditar || salvando || conflito || carregando} onValueChange={valor => { setEscolha(valor as ModoEstoque); setErroSalvar(null); }}>
          <option value="POR_SITIO">Por sítio</option>
          <option value="UNICO">Estoque único</option>
        </SelectCampo>
      </label>
      <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-ink-3">
        {unico ? "Os sítios usam o mesmo saldo. Cada consumo continua identificado pelo sítio que usou o produto." : "Cada sítio tem seu saldo. Para usar um produto de outro sítio, registre uma transferência."}
      </p>
      {podeEditar && dados.impedimentos.length > 0 && <div role="status" className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">
        <p className="font-medium">Impedimentos para alterar o estoque</p>
        <ul className="ml-5 list-disc">{dados.impedimentos.map(motivo => <li key={motivo}>{ROTULOS_IMPEDIMENTOS[motivo] ?? motivo}</li>)}</ul>
        <Button type="button" variant="outline" size="sm" className="mt-2" disabled={carregando} onClick={recarregar}>Atualizar impedimentos</Button>
      </div>}
      {conflito && <Button type="button" variant="outline" disabled={!!erro || carregando} onClick={() => {
        setEscolha(null);
        setConflito(false);
        setErroSalvar(null);
      }}>Usar configuração salva</Button>}
      {podeEditar && <div className="flex justify-end"><Button type="submit" disabled={!podeSalvar}>Salvar configuração de estoque</Button></div>}
    </form>}
    <ConfirmDialog
      open={confirmando}
      title={unico ? "Usar estoque único em todos os sítios?" : "Separar o estoque por sítio?"}
      message={<div className="space-y-3">
        <p>{unico ? "Todos os sítios passarão a usar um saldo comum por produto." : "Cada sítio passará a controlar seus próprios saldos."}</p>
        <p>{unico ? "O financeiro de todos os sítios passa a usar o modo Gastos." : "Cada operação continua vinculada ao seu sítio e ao modo de operação escolhido nele."}</p>
        <p>Depois da primeira movimentação de estoque, esta escolha fica bloqueada.</p>
      </div>}
      cancelLabel="Voltar"
      confirmLabel={unico ? "Ativar estoque único" : "Usar estoque por sítio"}
      focoInicial="cancelar"
      processando={salvando}
      onCancel={() => setConfirmando(false)}
      onConfirm={() => { void salvar(); }}
    />
  </Panel>;
}
