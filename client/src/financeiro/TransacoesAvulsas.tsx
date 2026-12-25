import { useBuscaEstavel } from "./useBuscaEstavel";
import { useColunaSitio } from "../components/colunaSitio";
import { identificarTentativa, type TentativaReenvio } from "./useChaveReenvio";
import { modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { useEffect, useRef, useState } from "react";
import { Plus, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "../components/DatePicker";
import { usePropriedades } from "../api/propriedades";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { navegarPara } from "../router";
import { linkTransacaoAvulsa } from "./navegacao";
import { CampoBancoReferencia } from "./CampoBancoReferencia";
import { CAMPO, SELECT } from "./CamposOperacao";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { SelectCampo } from "./SelectCampo";
import { BarraConsulta } from "./BarraConsulta";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { brl, dataBR, ErrorBox, hoje, Paginacao, Panel, StatusPill, TabelaFinanceira } from "./financeiro-ui";
import { FORMAS_PAGAMENTO, TIPOS_TRANSACAO } from "./lib/parceiros";
import { vinculoDaLiquidacao } from "./lib/modo-financeiro";
import { criarTransacaoAvulsa, estornarTransacao, listarTransacoesAvulsas, type CoberturaModosFinanceiros, type ConfiguracoesFinanceiras, type TransacaoAvulsa } from "./novo-api";
import { useConfiguracaoLiquidacao } from "./useConfiguracaoLiquidacao";

function NovaTransacaoAvulsa({ config, cobertura, onFechar, onSalvo }: {
  config: ConfiguracoesFinanceiras; cobertura: CoberturaModosFinanceiros; onFechar: () => void; onSalvo: (id: string) => void;
}) {
  const sitioAtivo = getPropriedadeAtiva();
  const privacidade = usePrivacidadeFinanceira();
  const { data: sitios, loading: carregandoSitios, recarregar: recarregarSitios } = usePropriedades();
  const [sitioEscolhido, setSitioEscolhido] = useState("");
  const ativos = sitios.filter(sitio => sitio.ativo);
  const elegiveis = ativos.filter(sitio => modoFinanceiroVigente(privacidade, sitio.id, cobertura.modosPorPropriedade?.[sitio.id]) === "GASTOS");
  const unico = !carregandoSitios && ativos.length === 1 ? elegiveis[0] : undefined;
  const escolhido = elegiveis.find(sitio => String(sitio.id) === sitioEscolhido);
  const escolherDestino = sitioAtivo == null && !unico;
  const sitioDestino = sitioAtivo ?? unico?.id ?? escolhido?.id ?? null;
  const nomeDestino = sitios.find(sitio => sitio.id === sitioDestino)?.nome;
  const { modo, bancos, catalogoCarregado, erro: erroModo, recarregar } = useConfiguracaoLiquidacao(cobertura, sitioDestino, sitioDestino != null);
  const [tipo, setTipo] = useState<"PAGAMENTO" | "RECEBIMENTO">("PAGAMENTO");
  const [data, setData] = useState(hoje);
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [formaPagamento, setForma] = useState("PIX");
  const [banco, setBanco] = useState("");
  const [parceiroId, setParceiro] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  const intencoes = useRef(new Map<number, TentativaReenvio>());
  const bancoValido = !banco || bancos.includes(banco);
  const valido = bancoValido && sitioDestino != null && modo === "GASTOS" && !!data && data <= hoje() && Number(valor) > 0 && descricao.trim().length >= 2;
  const fechar = () => { if (!emCurso.current) onFechar(); };
  return <DialogFinanceiro titulo="Nova transação avulsa" icon={ArrowLeftRight} onClose={fechar}
    rodape={<><Button type="submit" form="form-transacao-avulsa" disabled={!valido || salvando}>{salvando ? "Registrando…" : "Registrar transação"}</Button></>}>
    <form id="form-transacao-avulsa" className="grid gap-4" onSubmit={async evento => {
      evento.preventDefault();
      if (!valido || sitioDestino == null || emCurso.current) return;
      emCurso.current = true; setSalvando(true); setErro(null);
      try {
        const dados = {
          tipo, data, valor: Number(valor), descricao: descricao.trim(), formaPagamento,
          ...(parceiroId ? { parceiroId } : {}),
          ...vinculoDaLiquidacao("GASTOS", "", banco),
        };
        const tentativa = identificarTentativa(dados, intencoes.current.get(sitioDestino));
        intencoes.current.set(sitioDestino, tentativa);
        const transacao = await criarTransacaoAvulsa({ ...dados, chave: tentativa.chave }, sitioDestino);
        onSalvo(transacao.id);
      } catch (falha) { setErro(falha instanceof Error ? falha.message : String(falha)); }
      finally { emCurso.current = false; setSalvando(false); }
    }}>
      <ErrorBox erro={erro ?? erroModo} />
      {escolherDestino ? <>
        <label className="text-sm font-medium">Sítio de destino
          <SelectCampo aria-label="Sítio de destino" className={SELECT} value={escolhido ? sitioEscolhido : ""} onValueChange={valor => {
            setSitioEscolhido(valor); setBanco(""); setErro(null); recarregar();
          }} disabled={salvando || carregandoSitios || elegiveis.length === 0}>
            <option value="">{carregandoSitios ? "Carregando sítios…" : "Selecione o sítio"}</option>
            {elegiveis.map(sitio => <option key={sitio.id} value={sitio.id}>{sitio.nome}</option>)}
          </SelectCampo>
        </label>
        {!carregandoSitios && !elegiveis.length && <div className="space-y-2"><p role="status" className="text-sm text-ink-3">Nenhum sítio no modo Gastos está disponível para este lançamento.</p><Button type="button" variant="outline" onClick={recarregarSitios}>Recarregar sítios</Button></div>}
      </> : <p className="text-sm text-ink-3">Sítio de destino <strong>{nomeDestino ?? "Sítio selecionado"}</strong></p>}
      {erroModo && <div><Button type="button" variant="outline" onClick={recarregar}>Recarregar bancos de referência</Button></div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Tipo<SelectCampo aria-label="Tipo" className={SELECT} value={tipo} onValueChange={v => setTipo(v as typeof tipo)} disabled={salvando}><option value="PAGAMENTO">Pagamento</option><option value="RECEBIMENTO">Recebimento</option></SelectCampo></label>
        <label className="text-sm font-medium">Data<DatePicker className="mt-1.5" value={data} onChange={setData} max={hoje()} required disabled={salvando} /></label>
        <label className="text-sm font-medium">Valor<Input className={CAMPO} type="number" min="0.01" step="0.01" required value={valor} onChange={e => setValor(e.target.value)} disabled={salvando} /></label>
        <label className="text-sm font-medium">Parceiro (opcional)<SelectCampo className={SELECT} value={parceiroId} onValueChange={setParceiro} disabled={salvando}><option value="">Nenhum informado</option>{config.parceiros.filter(p => p.ativo).map(p => <option value={p.id} key={p.id}>{p.nome}</option>)}</SelectCampo></label>
        <label className="text-sm font-medium">{tipo === "PAGAMENTO" ? "Forma de pagamento" : "Forma de recebimento"}<SelectCampo className={SELECT} value={formaPagamento} onValueChange={setForma} disabled={salvando}>{Object.entries(FORMAS_PAGAMENTO).map(([id, nome]) => <option value={id} key={id}>{nome}</option>)}</SelectCampo></label>
        {modo === "GASTOS" && <div>
          <CampoBancoReferencia bancos={bancos} valor={banco} onChange={setBanco} disabled={salvando || !catalogoCarregado} idAviso={!bancoValido && catalogoCarregado ? "banco-avulso-aviso" : undefined} />
          {!bancoValido && catalogoCarregado && <p id="banco-avulso-aviso" role="status" className="text-sm text-ink-3">Escolha outro banco de referência ou selecione Nenhum informado.</p>}
        </div>}
      </div>
      <label className="text-sm font-medium">Descrição<Textarea className={CAMPO} maxLength={240} value={descricao} onChange={e => setDescricao(e.target.value)} required disabled={salvando} /></label>
    </form>
  </DialogFinanceiro>;
}

export function TransacoesAvulsas({ config, cobertura, podeLancar, podeCriar }: {
  config: ConfiguracoesFinanceiras | null; cobertura?: CoberturaModosFinanceiros; podeLancar: boolean; podeCriar: boolean;
}) {
  const privacidade = usePrivacidadeFinanceira();
  const revisaoModo = revisaoFinanceira(privacidade, getPropriedadeAtiva());
  const [periodo, setPeriodo] = useState({ inicio: "", fim: "" });
  const [busca, setBusca] = useState("");
  const buscaEstavel = useBuscaEstavel(busca);
  const sitio = useColunaSitio();
  const [pagina, setPagina] = useState(1);
  const [nova, setNova] = useState(false);
  const [resultado, setResultado] = useState({ itens: [] as TransacaoAvulsa[], total: 0, revisaoModo: 0 });
  const [revisao, setRevisao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [alvoId, setAlvoId] = useState(() => new URLSearchParams(window.location.search).get("transacao"));
  const [detalhe, setDetalhe] = useState<{ id: string; dados: TransacaoAvulsa | null; revisaoModo?: number; erro?: string } | null>(null);
  const [estornando, setEstornando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erroEstorno, setErroEstorno] = useState<string | null>(null);
  const emCurso = useRef(false);
  useEffect(() => {
    const sincronizar = () => { setAlvoId(new URLSearchParams(window.location.search).get("transacao")); setEstornando(false); setMotivo(""); setErroEstorno(null); };
    window.addEventListener("popstate", sincronizar);
    return () => window.removeEventListener("popstate", sincronizar);
  }, []);
  useEffect(() => {
    setCarregando(true); setErro(null);
    if (buscaEstavel == null) return;
    const controle = new AbortController();
    listarTransacoesAvulsas({ pagina, busca: buscaEstavel, ...periodo }, controle.signal).then(dados => {
      if (!controle.signal.aborted) setResultado({ ...dados, revisaoModo });
    }).catch(falha => {
      if (!controle.signal.aborted) setErro(falha instanceof Error ? falha.message : String(falha));
    }).finally(() => { if (!controle.signal.aborted) setCarregando(false); });
    return () => controle.abort();
  }, [pagina, buscaEstavel, periodo, revisao, revisaoModo]);
  useEffect(() => {
    if (!alvoId) return;
    let vigente = true;
    listarTransacoesAvulsas({ transacao: alvoId }).then(resultado => {
      if (vigente) setDetalhe({ id: alvoId, dados: resultado.itens[0] ?? null, revisaoModo });
    }).catch(falha => {
      if (vigente) setDetalhe({ id: alvoId, dados: null, erro: falha instanceof Error ? falha.message : String(falha) });
    });
    return () => { vigente = false; };
  }, [alvoId, revisao, revisaoModo]);

  const detalheAtual = detalhe?.id === alvoId ? detalhe : null;
  const selecionada = detalheAtual?.dados;
  const mostraBanco = (transacao: TransacaoAvulsa, revisaoConsulta: number) => !privacidade
    || (modoFinanceiroVigente(privacidade, transacao.propriedadeId) != null && revisaoFinanceira(privacidade, transacao.propriedadeId) <= revisaoConsulta);
  const totalPaginas = Math.max(1, Math.ceil(resultado.total / 15));
  useEffect(() => { if (!carregando && pagina > totalPaginas) setPagina(totalPaginas); }, [carregando, pagina, totalPaginas]);
  const abrir = (id?: string) => navegarPara(linkTransacaoAvulsa(id));
  const recarregar = () => setRevisao(valor => valor + 1);

  return <>
    <Panel className="overflow-hidden">
      <BarraConsulta>
        <label className="fin-filtro-busca"><span className="sr-only">Buscar transações avulsas</span><Input type="search" placeholder="Descrição, parceiro ou banco" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} /></label>
        <PeriodoFinanceiroControl inicio={periodo.inicio} fim={periodo.fim} allowAll label="Período das transações" onChange={valor => { setPeriodo(valor); setPagina(1); }} />
        {podeCriar && config && <Button onClick={() => setNova(true)}><Plus aria-hidden />Nova transação avulsa</Button>}
      </BarraConsulta>
      {erro ? <div className="p-4"><ErrorBox erro={erro} /><Button variant="outline" onClick={recarregar}>Tentar novamente</Button></div> : carregando ? <p className="p-4" role="status">Carregando transações avulsas…</p> : <>
        <TabelaFinanceira rotulo="Pagamentos e recebimentos avulsos" itens={resultado.itens} chaveDe={item => item.id} onAbrir={item => abrir(item.id)}
          movel={{
            titulo: item => item.descricao?.trim() || `${TIPOS_TRANSACAO[item.tipo] ?? item.tipo} #${item.seq}`,
            detalhe: item => <><span>{dataBR(item.data)}</span>{sitio.mostrar && <span className="block">{sitio.nome(item.propriedadeId)}</span>}</>,
            valor: item => brl(item.valorTotal),
            estado: item => {
              const tipo = item.descricao?.trim() && (TIPOS_TRANSACAO[item.tipo] ?? item.tipo);
              return item.status === "CONFIRMADA" ? tipo : <>{tipo}<StatusPill status={item.status} /></>;
            },
          }}
          colunas={[
          { chave: "descricao", titulo: "Transação", principal: true, larguraMinima: 190, larguraFlexivel: true, celula: item => <><strong>{item.descricao ?? TIPOS_TRANSACAO[item.tipo]}</strong><p className="text-xs text-ink-3">{TIPOS_TRANSACAO[item.tipo] ?? item.tipo} #{item.seq}</p></> },
          ...(sitio.mostrar ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 140, celula: (item: TransacaoAvulsa) => sitio.nome(item.propriedadeId) }] : []),
          { chave: "data", titulo: "Data", larguraMinima: 108, celula: item => dataBR(item.data) },
          { chave: "banco", titulo: "Banco de referência", larguraMinima: 146, celula: item => (mostraBanco(item, resultado.revisaoModo) ? item.bancoReferencia : null) ?? "—" },
          { chave: "situacao", titulo: "Situação", larguraMinima: 122, celula: item => <StatusPill status={item.status} /> },
          { chave: "valor", titulo: "Valor", alinhamento: "direita", larguraMinima: 115, celula: item => brl(item.valorTotal) },
        ]} />
        <Paginacao ocultarControlesPaginaUnica pagina={Math.min(pagina, totalPaginas)} totalPaginas={totalPaginas} total={resultado.total} porPagina={15} rotulo="Paginação de transações avulsas" substantivo="transações" idSelect="pagina-avulsos" onPagina={setPagina} />
      </>}
    </Panel>
    {nova && config && <NovaTransacaoAvulsa config={config} cobertura={cobertura ?? config} onFechar={() => setNova(false)} onSalvo={id => { setNova(false); recarregar(); abrir(id); }} />}
    {alvoId && <DialogFinanceiro titulo={selecionada ? `${TIPOS_TRANSACAO[selecionada.tipo] ?? selecionada.tipo} #${selecionada.seq}` : "Transação avulsa"} icon={ArrowLeftRight} onClose={() => { if (!emCurso.current) abrir(); }}>
      <div className="grid gap-4">
        {!detalheAtual ? <p role="status">Carregando transação…</p> : detalheAtual.erro ? <><ErrorBox erro={detalheAtual.erro} /><Button variant="outline" onClick={recarregar}>Tentar novamente</Button></> : !selecionada ? <p role="status">A transação não está disponível neste sítio.</p> : <>
          <div><h3 className="font-semibold">{selecionada.descricao}</h3><p className="text-sm text-ink-3">{dataBR(selecionada.data)} · {selecionada.parceiro?.nome ?? "Sem parceiro"}</p></div>
          {sitio.mostrar && <p className="text-sm text-ink-3">{sitio.nome(selecionada.propriedadeId)}</p>}
          <p><strong>{brl(selecionada.valorTotal)}</strong> <StatusPill status={selecionada.status} /></p>
          {selecionada.bancoReferencia && mostraBanco(selecionada, detalheAtual?.revisaoModo ?? 0) && <p>Banco de referência: {selecionada.bancoReferencia}</p>}
          {selecionada.reversaoDeId && <Button variant="outline" onClick={() => abrir(selecionada.reversaoDeId ?? undefined)}>Ver transação original</Button>}
          {selecionada.revertidaPor && <Button variant="outline" onClick={() => abrir(selecionada.revertidaPor?.id)}>Ver estorno</Button>}
          {podeLancar && selecionada.status === "CONFIRMADA" && selecionada.tipo !== "REVERSAO" && !estornando && <Button variant="outline" onClick={() => setEstornando(true)}>Estornar transação</Button>}
          {estornando && <form className="grid gap-3" onSubmit={async e => {
            e.preventDefault();
            if (motivo.trim().length < 5 || emCurso.current) return;
            emCurso.current = true; setSalvando(true); setErroEstorno(null);
            try { await estornarTransacao(selecionada.id, motivo.trim(), selecionada.propriedadeId); setEstornando(false); setMotivo(""); recarregar(); }
            catch (falha) { setErroEstorno(falha instanceof Error ? falha.message : String(falha)); }
            finally { emCurso.current = false; setSalvando(false); }
          }}>
            <ErrorBox erro={erroEstorno} />
            <label className="text-sm font-medium">Motivo do estorno<Textarea className={CAMPO} value={motivo} maxLength={300} onChange={e => setMotivo(e.target.value)} disabled={salvando} /></label>
            <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" type="button" onClick={() => { setEstornando(false); setMotivo(""); setErroEstorno(null); }} disabled={salvando}>Cancelar</Button><Button variant="destructive" disabled={motivo.trim().length < 5 || salvando}>{salvando ? "Estornando…" : "Confirmar estorno"}</Button></div>
          </form>}
        </>}
      </div>
    </DialogFinanceiro>}
  </>;
}
