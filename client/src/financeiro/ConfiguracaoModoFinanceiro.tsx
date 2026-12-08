import { chaveNomeBanco, normalizarNomeBanco } from "./lib/bancoReferencia";
import { useEffect, useRef, useState } from "react";
import { usePropriedades } from "../api/propriedades";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { useConfiguracaoEstoque } from "../estoque/useConfiguracaoEstoque";
import { X } from "lucide-react";
import { useToast } from "../components/Toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAMPO, SELECT } from "./CamposOperacao";
import { ErrorBox, Panel } from "./financeiro-ui";
import { SelectCampo } from "./SelectCampo";
import { ApiError, atualizarConfiguracaoGastos, obterConfiguracaoGastos, type ConfiguracaoGastos, type ModoFinanceiro } from "./novo-api";

type AlvoModo = { id: number; nome: string };
const rotuloModo = (c: ConfiguracaoGastos) => c.modo === "GASTOS" ? "Gastos" : "Contas e extratos";

/** Um sítio, ou todos de uma vez quando o estoque é único e a fazenda opera como uma só. */
function FormModoFinanceiro({ alvos, podeEditar, onSalvo, somenteGastos = false }: {
  alvos: AlvoModo[]; podeEditar: boolean; onSalvo: () => void; somenteGastos?: boolean;
}) {
  const nome = alvos.length === 1 ? alvos[0].nome : "todos os sítios";
  const chaveAlvos = alvos.map(a => a.id).join(",");
  const [atuais, setAtuais] = useState<ConfiguracaoGastos[]>([]);
  const [modo, setModo] = useState<ModoFinanceiro | null>(null);
  const [base, setBase] = useState<ConfiguracaoGastos | null>(null);
  const [conflito, setConflito] = useState<"carregar" | "comparado" | null>(null);
  const [bancos, setBancos] = useState<string[]>([]);
  const [novoBanco, setNovoBanco] = useState("");
  const campoBanco = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const toast = useToast();
  const [salvando, setSalvando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const emCurso = useRef(false);

  useEffect(() => {
    const controle = new AbortController();
    Promise.all(alvos.map(a => obterConfiguracaoGastos(a.id, controle.signal))).then((lista) => {
      if (controle.signal.aborted) return;
      const [dados] = lista;
      setAtuais(lista);
      setBase(dados);
      setModo(somenteGastos ? "GASTOS" : dados.modo);
      setBancos(dados.bancos);
    }).catch((falha) => {
      if (!controle.signal.aborted) setErro(falha instanceof Error ? falha.message : String(falha));
    });
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave resume os sítios
  }, [chaveAlvos, tentativa]);

  if (!modo || !base) return <>
    <ErrorBox erro={erro} />
    {erro
      ? <Button variant="outline" onClick={() => { setErro(null); setTentativa(v => v + 1); }}>Tentar novamente</Button>
      : <p role="status">Carregando modo de operação…</p>}
  </>;

  const nomeDigitado = normalizarNomeBanco(novoBanco);
  const chaveDigitada = chaveNomeBanco(nomeDigitado);
  const bancoRepetido = bancos.some(banco => chaveNomeBanco(banco) === chaveDigitada);
  const limiteAtingido = !!nomeDigitado && bancos.length >= 100;
  const erroBanco = bancoRepetido ? "Esse banco já está na lista." : limiteAtingido ? "A lista aceita até 100 bancos." : "";
  const bancosExibidos = nomeDigitado && !erroBanco ? [...bancos, nomeDigitado] : bancos;
  const mudou = modo !== base.modo || (modo === "GASTOS" && (
    bancosExibidos.length !== base.bancos.length || bancosExibidos.some((banco, i) => banco !== base.bancos[i])
  ));
  const podeSalvar = podeEditar && mudou && !salvando && conflito !== "carregar" && !(modo === "GASTOS" && erroBanco);

  async function compararConfiguracao() {
    if (emCurso.current) return;
    emCurso.current = true;
    setSalvando(true);
    try {
      const lista = await Promise.all(alvos.map(a => obterConfiguracaoGastos(a.id)));
      setAtuais(lista);
      setBase(lista[0]);
      setConflito("comparado"); setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      emCurso.current = false; setSalvando(false);
    }
  }

  function adicionarBanco() {
    if (!nomeDigitado || erroBanco) return;
    setBancos(bancosExibidos);
    setNovoBanco("");
    campoBanco.current?.focus();
  }

  function removerBanco(banco: string) {
    setBancos(bancos.filter(item => item !== banco));
    if (chaveNomeBanco(banco) === chaveDigitada) setNovoBanco("");
    campoBanco.current?.focus();
  }

  return <form className="grid gap-4" onSubmit={async (evento) => {
    evento.preventDefault();
    if (!podeSalvar || emCurso.current) return;
    emCurso.current = true;
    setSalvando(true); setErro(null);
    try {
      const salvos: ConfiguracaoGastos[] = [];
      for (const [i, alvo] of alvos.entries()) {
        salvos.push(await atualizarConfiguracaoGastos({
          modo, versaoEsperada: (atuais[i] ?? base).versao,
          ...(modo === "GASTOS" ? { bancos: bancosExibidos } : {}),
        }, alvo.id));
      }
      setAtuais(salvos);
      const [dados] = salvos;
      setBase(dados); setConflito(null);
      setModo(dados.modo); setBancos(dados.bancos); setNovoBanco("");
      toast.success(`Configuração salva para ${nome}.`);
      onSalvo();
    } catch (falha) {
      if (falha instanceof ApiError && falha.status === 409) setConflito("carregar");
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      emCurso.current = false;
      setSalvando(false);
    }
  }}>
    <ErrorBox erro={erro} />
    {conflito === "carregar" && <div><Button type="button" variant="outline" disabled={salvando} onClick={compararConfiguracao}>Comparar com a configuração salva</Button></div>}
    {conflito === "comparado" && <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
      <p role="status"><strong>Configuração salva para {nome}</strong></p>
      <p>{base.modo === "GASTOS" ? `Gastos · ${base.bancos.join(", ") || "Nenhum banco informado"}` : "Contas e extratos"}</p>
      <Button type="button" variant="outline" disabled={salvando} onClick={() => {
        setModo(base.modo); setBancos(base.bancos); setNovoBanco(""); setConflito(null); setErro(null);
      }}>Usar configuração salva</Button>
    </div>}
    {alvos.length > 1 && new Set(atuais.map(c => `${c.modo}:${c.bancos.join("|")}`)).size > 1 && <ul aria-label="Modo atual de cada sítio" className="grid gap-1 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
      {alvos.map((a, i) => atuais[i] && <li key={a.id} className="flex justify-between gap-3"><span>{a.nome}</span><span className="text-ink-3">{rotuloModo(atuais[i])}</span></li>)}
    </ul>}
    <label className="text-sm font-medium">Modo de operação<SelectCampo aria-label="Modo de operação" pesquisavel={false} value={modo} onValueChange={valor => setModo(valor as ModoFinanceiro)} disabled={!podeEditar || salvando || somenteGastos} className={SELECT}>
      <option value="GASTOS">Gastos</option>
      {!somenteGastos && <option value="CONTAS">Contas e extratos</option>}
    </SelectCampo>{somenteGastos && <span data-testid="modo-gastos-estoque-unico" className="mt-1 block text-xs font-normal text-ink-3">O estoque único usa o modo Gastos em todos os sítios.</span>}</label>
    <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-ink-3">{modo === "GASTOS" ? "Registre pagamentos, recebimentos e parcelas. Você pode indicar o nome do banco em cada pagamento ou recebimento." : "Acompanhe saldos, extratos e movimentações das contas financeiras cadastradas."}</p>
    {modo === "GASTOS" && <div className="min-w-0 space-y-2">
      <label htmlFor="nome-banco-referencia" className="block text-sm font-medium">{alvos.length > 1 ? "Bancos usados pela fazenda (opcional)" : "Bancos usados pelo sítio (opcional)"}</label>
      <div className="flex items-center gap-2">
        <Input id="nome-banco-referencia" ref={campoBanco} className={CAMPO + " mt-0"} placeholder="Nome do banco" value={novoBanco} maxLength={120}
          disabled={!podeEditar || salvando} aria-invalid={!!erroBanco} aria-describedby={erroBanco ? "erro-banco-referencia" : undefined}
          onChange={evento => setNovoBanco(evento.target.value)}
          onKeyDown={evento => {
            if (evento.key === "Enter" && !evento.nativeEvent.isComposing) {
              evento.preventDefault();
              adicionarBanco();
            }
          }} />
        {podeEditar && <Button type="button" variant="outline" disabled={salvando || !nomeDigitado || !!erroBanco} onClick={adicionarBanco}>Adicionar</Button>}
      </div>
      {erroBanco && <p id="erro-banco-referencia" role="status" className="text-sm text-destructive">{erroBanco}</p>}
      {bancosExibidos.length > 0 && <ul aria-label="Bancos de referência" className="flex flex-wrap gap-2">
        {bancosExibidos.map(banco => <li key={banco} className="max-w-full">
          <Badge variant="outline" className="max-w-full gap-1 rounded-full! bg-muted pl-3 text-sm whitespace-normal">
            <span className="min-w-0 [overflow-wrap:anywhere]">{banco}</span>
            {podeEditar && <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 rounded-full"
              disabled={salvando} aria-label={`Remover ${banco}`} onClick={() => removerBanco(banco)}>
              <X aria-hidden />
            </Button>}
          </Badge>
        </li>)}
      </ul>}
    </div>}
    <div className="flex flex-wrap items-center justify-end gap-3">
      {podeEditar && <Button type="submit" disabled={!podeSalvar}>{salvando && conflito !== "carregar" ? "Salvando…" : conflito === "comparado" ? "Salvar minha edição" : "Salvar configuração"}</Button>}
    </div>
  </form>;
}

export function ConfiguracaoModoFinanceiro({ podeEditar, onSalvo, revisaoEstoque = 0 }: { podeEditar: boolean; onSalvo: () => void; revisaoEstoque?: number }) {
  const { data: sitios, loading } = usePropriedades();
  const { dados: configuracaoEstoque, recarregar } = useConfiguracaoEstoque();
  const recarregarEstoque = useRef(recarregar);
  recarregarEstoque.current = recarregar;
  useEffect(() => { if (revisaoEstoque) recarregarEstoque.current(); }, [revisaoEstoque]);
  const ativo = getPropriedadeAtiva();
  const [selecionado, setSelecionado] = useState("");
  // Estoque único: a fazenda opera como uma só, então o modo vale para todos os sítios.
  const estoqueUnico = configuracaoEstoque?.modo === "UNICO";
  const daFazenda = ativo == null && sitios.length > 1 && estoqueUnico;
  const sitio = sitios.find(item => item.id === (ativo ?? (sitios.length === 1 ? sitios[0].id : Number(selecionado))));
  return <Panel className="space-y-4 p-4 sm:p-5">
    <div><h2 className="text-lg font-semibold">{daFazenda ? "Modo de operação da fazenda" : "Modo de operação do sítio"}</h2><p className="text-sm text-ink-3">{daFazenda ? `Vale para ${sitios.map(s => s.nome).join(", ")}.` : sitio ? `Esta configuração vale para os lançamentos de ${sitio.nome}.` : "Selecione o sítio que você quer configurar."}</p></div>
    {!daFazenda && ativo == null && sitios.length > 1 && <label className="block text-sm font-medium">Sítio<SelectCampo aria-label="Sítio" className={SELECT} value={selecionado} onValueChange={setSelecionado}><option value="">Selecione</option>{sitios.map(item => <option key={item.id} value={String(item.id)}>{item.nome}</option>)}</SelectCampo></label>}
    {loading && !sitios.length ? <p role="status">Carregando sítios…</p> : !sitios.length ? <p role="alert">Não foi possível carregar os sítios ativos.</p> : null}
    {daFazenda
      ? <FormModoFinanceiro key={`fazenda:${sitios.map(s => s.id).join(",")}:${revisaoEstoque}`} alvos={sitios.map(s => ({ id: s.id, nome: s.nome }))} podeEditar={podeEditar} onSalvo={onSalvo} somenteGastos />
      : sitio && <FormModoFinanceiro key={`${sitio.id}:${estoqueUnico}:${revisaoEstoque}`} alvos={[{ id: sitio.id, nome: sitio.nome }]} podeEditar={podeEditar} onSalvo={onSalvo} somenteGastos={estoqueUnico} />}
  </Panel>;
}
