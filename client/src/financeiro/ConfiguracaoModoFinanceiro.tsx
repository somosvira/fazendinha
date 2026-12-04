import { useEffect, useRef, useState } from "react";
import { usePropriedades } from "../api/propriedades";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAMPO, SELECT } from "./CamposOperacao";
import { ErrorBox, Panel } from "./financeiro-ui";
import { SelectCampo } from "./SelectCampo";
import { atualizarConfiguracaoGastos, obterConfiguracaoGastos, type ModoFinanceiro } from "./novo-api";

function FormModoFinanceiro({ sitio, nome, podeEditar, onSalvo }: {
  sitio: number; nome: string; podeEditar: boolean; onSalvo: () => void;
}) {
  const [modo, setModo] = useState<ModoFinanceiro | null>(null);
  const [bancos, setBancos] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const emCurso = useRef(false);

  useEffect(() => {
    const controle = new AbortController();
    obterConfiguracaoGastos(sitio, controle.signal).then((dados) => {
      if (controle.signal.aborted) return;
      setModo(dados.modo);
      setBancos(dados.bancos.join(", "));
    }).catch((falha) => {
      if (!controle.signal.aborted) setErro(falha instanceof Error ? falha.message : String(falha));
    });
    return () => controle.abort();
  }, [sitio, tentativa]);

  if (!modo) return <>
    <ErrorBox erro={erro} />
    {erro
      ? <Button variant="outline" onClick={() => { setErro(null); setTentativa(v => v + 1); }}>Tentar novamente</Button>
      : <p role="status">Carregando modo de operação…</p>}
  </>;

  return <form className="grid gap-4" onSubmit={async (evento) => {
    evento.preventDefault();
    if (!podeEditar || emCurso.current) return;
    emCurso.current = true;
    setSalvando(true); setSalvo(false); setErro(null);
    try {
      const dados = await atualizarConfiguracaoGastos({
        modo,
        ...(modo === "GASTOS" ? { bancos: bancos.split(",").map(banco => banco.trim()).filter(Boolean) } : {}),
      }, sitio);
      setModo(dados.modo); setBancos(dados.bancos.join(", ")); setSalvo(true);
      onSalvo();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      emCurso.current = false;
      setSalvando(false);
    }
  }}>
    <ErrorBox erro={erro} />
    <label className="text-sm font-medium">Modo de operação<SelectCampo aria-label="Modo de operação" value={modo} onValueChange={valor => { setModo(valor as ModoFinanceiro); setSalvo(false); }} disabled={!podeEditar || salvando} className={SELECT}>
      <option value="GASTOS">Gastos</option>
      <option value="CONTAS">Contas e extratos</option>
    </SelectCampo></label>
    <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-ink-3">{modo === "GASTOS" ? "Registre pagamentos, recebimentos e parcelas. Você pode indicar o nome do banco em cada pagamento ou recebimento." : "Acompanhe saldos, extratos e movimentações das contas financeiras cadastradas."}</p>
    {modo === "GASTOS" && <label className="text-sm font-medium">Bancos de referência
      <Input aria-label="Bancos de referência" className={CAMPO} value={bancos} onChange={evento => { setBancos(evento.target.value); setSalvo(false); }} disabled={!podeEditar || salvando} aria-describedby="ajuda-bancos-referencia" />
      <span id="ajuda-bancos-referencia" className="mt-1 block text-xs font-normal text-ink-3">Separe os nomes por vírgula. A escolha de banco é opcional nos lançamentos.</span>
    </label>}
    <div className="flex flex-wrap items-center justify-end gap-3">
      {salvo && <p role="status" className="text-sm text-ink-3">Configuração salva para {nome}.</p>}
      {podeEditar && <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Salvar configuração"}</Button>}
    </div>
  </form>;
}

export function ConfiguracaoModoFinanceiro({ podeEditar, onSalvo }: { podeEditar: boolean; onSalvo: () => void }) {
  const { data: sitios, loading } = usePropriedades();
  const ativo = getPropriedadeAtiva();
  const [selecionado, setSelecionado] = useState("");
  const sitio = sitios.find(item => item.id === (ativo ?? (sitios.length === 1 ? sitios[0].id : Number(selecionado))));
  return <Panel className="space-y-4 p-4 sm:p-5">
    <div><h2 className="text-lg font-semibold">Modo de operação do sítio</h2><p className="text-sm text-ink-3">{sitio ? `Esta configuração vale para os lançamentos de ${sitio.nome}.` : "Selecione o sítio que você quer configurar."}</p></div>
    {ativo == null && sitios.length > 1 && <label className="block text-sm font-medium">Sítio<SelectCampo aria-label="Sítio" className={SELECT} value={selecionado} onValueChange={setSelecionado}><option value="">Selecione</option>{sitios.map(item => <option key={item.id} value={String(item.id)}>{item.nome}</option>)}</SelectCampo></label>}
    {loading && !sitios.length ? <p role="status">Carregando sítios…</p> : !sitios.length ? <p role="alert">Não foi possível carregar os sítios ativos.</p> : null}
    {sitio && <FormModoFinanceiro key={sitio.id} sitio={sitio.id} nome={sitio.nome} podeEditar={podeEditar} onSalvo={onSalvo} />}
  </Panel>;
}
