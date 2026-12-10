import { CabecalhoRotinaLeite } from "./CabecalhoRotinaLeite";
import { Ellipsis, FileText, Plus, Wallet } from "lucide-react";
import { AjudaCampo } from "@/components/Dica";
import { ListaConsultaLeite } from "./ListaConsultaLeite";
import { useEffect, useRef, useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Paginacao, Pill } from "../../../financeiro/financeiro-ui";
import { obterConfiguracoesFinanceiras, type ConfiguracoesFinanceiras } from "../../../financeiro/novo-api";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { OperacoesComerciaisLeite } from "./OperacoesComerciaisLeite";
import { ComercialLeite } from "./ComercialLeite";
import { HistoricoVendasLeite } from "./HistoricoVendasLeite";
import { NovaVendaAvulsaLeite } from "./NovaVendaAvulsaLeite";
import { consultarLeite } from "./operacoes-api";
import { formatarLitros } from "./modelo";
import { BarraComercialLeite, DialogComercialLeite, filtrosComerciaisIniciais, lerFiltrosComerciais, preservarFiltrosComerciais } from "./ComercialConsultaLeite";
import { Empty } from "@/financeiro/financeiro-ui";
import { EsqueletoFormulario } from "../../../components/Esqueleto";
interface VendaUnificada { propriedadeId?: number; sitio?: string | null; id: string; modalidade: "PERIODO" | "AVULSA"; comercialId: string | null; operacaoId: string | null; referencia: string; inicio: string; fim: string; data: string; parceiroId: string | null; parceiroNome: string | null; quantidadeLitros: string; valorTotal: string | null; situacao: string; versaoComercial: number | null }
interface Consulta { propriedadeId: number | null; consolidado?: boolean; itens: VendaUnificada[]; total: number; pagina: number; porPagina: number; resumo: { totalLitros: string; valorTotal: string | null; vendas: number; precoPendente: number } }
const situacoes: Record<string,string> = { ABERTA: "Aberta", FECHADA: "Fechada", CONFIRMADA: "Confirmada", CANCELADA: "Cancelada" };
const dataPt = (v: string) => v.split("-").reverse().join("/");
export function VendasLeite({ podeLancar, podeFinanceiro }: { podeLancar: boolean; podeFinanceiro: boolean }) {
  const sitio = getPropriedadeAtiva();
  const [porPagina, setPorPagina] = useState(20);
  const [filtros, setFiltros] = useState(() => lerFiltrosComerciais("vendas")), [pagina, setPagina] = useState(1), [revisao, setRevisao] = useState(0);
  const [dados, setDados] = useState<Consulta | null>(null), [erro, setErro] = useState("");
  const [config, setConfig] = useState<ConfiguracoesFinanceiras | null>(null), [cadastros, setCadastros] = useState<{ parceiros: { id: string; nome: string }[]; produtos: { id: string; nome: string }[] }>({ parceiros: [], produtos: [] });
  const [selecionada, setSelecionada] = useState<string | null>(() => new URLSearchParams(location.search).get("operacaoLeiteId"));
  const [nova, setNova] = useState(() => new URLSearchParams(location.search).get("novaOperacaoLeite") === "1"), [avulsa, setAvulsa] = useState(false), [historico, setHistorico] = useState<VendaUnificada | null>(null), [documentos, setDocumentos] = useState(() => { const q = new URLSearchParams(location.search); return q.get("leiteSecao") === "comercial" || q.get("vendasVisao") === "documentos"; }), [aviso, setAviso] = useState("");
  const { de, ate, comprador, busca, situacao, modalidade } = filtros;
  const sitioDaConsulta = sitio ?? dados?.propriedadeId ?? null;
  const filtrosIniciais = filtrosComerciaisIniciais();
  const consultaAlterada = !!(comprador || busca || situacao || modalidade || de !== filtrosIniciais.de || ate !== filtrosIniciais.ate);
  const ultimoSitio = useRef(sitio);
  useEffect(() => {
    const sync = () => { const q = new URLSearchParams(location.search); setFiltros(lerFiltrosComerciais("vendas")); setSelecionada(q.get("operacaoLeiteId")); setNova(q.get("novaOperacaoLeite") === "1"); setDocumentos(q.get("leiteSecao") === "comercial" || q.get("vendasVisao") === "documentos"); setPagina(1); };
    window.addEventListener("popstate", sync); return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => { setAvulsa(false); setHistorico(null); setConfig(null); if (ultimoSitio.current !== sitio) { ultimoSitio.current = sitio; fecharDetalhe(); setDocumentos(false); } }, [sitio]);
  useEffect(() => {
    let ativa = true;
    void consultarLeite<typeof cadastros>("/comercial/operacoes/cadastros", sitio).then(r => { if (ativa) setCadastros(r); }).catch(e => { if (ativa) setErro(e instanceof Error ? e.message : "Cadastros indisponíveis."); });
    if (podeFinanceiro) void obterConfiguracoesFinanceiras(undefined, undefined, "nenhum").then(r => { if (ativa) setConfig(r); }).catch(e => { if (ativa) setErro(e instanceof Error ? e.message : "Cadastros financeiros indisponíveis."); });
    return () => { ativa = false; };
  }, [sitio, podeFinanceiro]);
  useEffect(() => {
    let ativa = true; setDados(null); setErro("");
    if (!de || !ate || de > ate) { setErro("Informe um período válido."); return; }
    preservarFiltrosComerciais("vendas", filtros);
    const status = Object.entries(situacoes).find(([, nome]) => nome === situacao)?.[0];
    const q = new URLSearchParams({ de, ate, pagina: String(pagina), porPagina: String(porPagina), ...(comprador ? { parceiroId: comprador } : {}), ...(busca ? { busca } : {}), ...(status ? { situacao: status } : {}), ...(modalidade ? { modalidade: modalidade === "periodo" ? "PERIODO" : "AVULSA" } : {}) });
    void consultarLeite<Consulta>(`/comercial/vendas-unificadas?${q}`, sitio).then(r => { if (ativa) setDados(r); }).catch(e => { if (ativa) setErro(e instanceof Error ? e.message : "Não foi possível consultar as vendas."); });
    return () => { ativa = false; };
  }, [de, ate, comprador, busca, situacao, modalidade, pagina, porPagina, sitio, revisao]);
  function fecharDetalhe() { setSelecionada(null); setNova(false); const url = new URL(location.href); url.searchParams.delete("operacaoLeiteId"); url.searchParams.delete("novaOperacaoLeite"); history.replaceState(null, "", url); }
  function abrir(v: VendaUnificada) { if (v.comercialId) { setSelecionada(v.comercialId); const url = new URL(location.href); url.searchParams.set("operacaoLeiteId", v.comercialId); history.replaceState(null,"",url); } else setHistorico(v); }
  return <section className="leite-operacoes leite-comercial-consulta" aria-label="Vendas do leite">
    <CabecalhoRotinaLeite titulo="Vendas de leite" acao={dados?.consolidado ? undefined : <div className="leite-vendas-acoes">
      {podeLancar && (podeFinanceiro
        ? <Button onClick={() => setAvulsa(true)}><Plus aria-hidden />Venda avulsa</Button>
        : <Button onClick={() => setNova(true)}><Plus aria-hidden />Nova operação por período</Button>)}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="size-10" aria-label="Mais ações de vendas" title="Mais ações de vendas"><Ellipsis aria-hidden /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {podeLancar && podeFinanceiro && <DropdownMenuItem onSelect={() => setNova(true)}><Plus aria-hidden />Nova operação por período</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => setDocumentos(true)}><FileText aria-hidden />Entregas e demonstrativos</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>} />
    <BarraComercialLeite vendas filtros={filtros} parceiros={cadastros.parceiros} onChange={f => { setFiltros(f); setPagina(1); }} />
    {aviso && <p role="status">{aviso}</p>}
    {erro ? <p role="alert">{erro} <Button variant="outline" onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button></p> : !dados ? <p role="status">Consultando vendas…</p> : dados.total === 0 ? (
      <Empty acao={consultaAlterada ? <Button variant="outline" onClick={() => { setFiltros(filtrosIniciais); setPagina(1); }}>Limpar filtros</Button> : undefined}>
        Nenhuma venda encontrada.
      </Empty>
    ) : <>
      <dl className="leite-consulta-resumo"><div><dt>Operações no recorte</dt><dd>{dados.resumo.vendas}</dd></div><div><dt>Volume do recorte<AjudaCampo rotulo="Sobre o volume comercial do recorte" texto="Volume retirado nas operações abertas e avulsas mais o volume reconhecido nos fechamentos, pelo período inteiro de cada acordo. Não é a produção dos dias filtrados."/></dt><dd>{formatarLitros(Number(dados.resumo.totalLitros))}</dd></div><div><dt>Preço pendente</dt><dd>{dados.resumo.precoPendente}</dd></div><div><dt>Total comercial conhecido</dt><dd>{!podeFinanceiro ? "Restrito" : dados.resumo.valorTotal === null ? "Sem valor" : Number(dados.resumo.valorTotal).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd></div></dl>
      <ListaConsultaLeite icone={Wallet} rotulo="Vendas por período e avulsas" itens={dados.itens} chaveDe={v => `${v.modalidade}:${v.id}`} colunas={[
        { chave: "referencia", titulo: "Operação", principal: true, larguraMinima: 160, celula: v => <strong>{v.referencia}</strong> },
        { chave: "comprador", titulo: "Comprador", larguraMinima: 150, celula: v => v.parceiroNome ?? "Não informado" },
        ...(dados.consolidado ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 130, celula: (v: VendaUnificada) => v.sitio ?? "—" }] : []),
        { chave: "periodo", titulo: "Período", larguraMinima: 185, celula: v => v.modalidade === "AVULSA" ? dataPt(v.data) : `${dataPt(v.inicio)} a ${dataPt(v.fim)}` },
        { chave: "modalidade", titulo: "Modalidade", larguraMinima: 115, celula: v => v.modalidade === "PERIODO" ? "Por período" : "Avulsa" },
        { chave: "litros", titulo: "Volume", alinhamento: "direita", celula: v => formatarLitros(Number(v.quantidadeLitros)) },
        { chave: "valor", titulo: "Total comercial", alinhamento: "direita", celula: v => !podeFinanceiro ? "Restrito" : v.valorTotal === null ? "Preço pendente" : Number(v.valorTotal).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) },
        { chave: "situacao", titulo: "Situação", larguraMinima: 130, celula: v => <Pill tone={v.situacao === "ABERTA" ? "amber" : v.situacao === "CANCELADA" ? "red" : "green"}>{situacoes[v.situacao] ?? v.situacao}</Pill> },
        { chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 150, celula: v => <Button variant="outline" onClick={() => abrir(v)}>Abrir operação</Button> },
      ]} rodape={<Paginacao pagina={pagina} totalPaginas={Math.max(1, Math.ceil(dados.total / dados.porPagina))} total={dados.total} porPagina={dados.porPagina} rotulo="Paginação de vendas" substantivo="vendas" idSelect="pagina-vendas-leite" onPagina={setPagina} onPorPagina={valor => { setPorPagina(valor); setPagina(1); }} />} />
    </>}
    <DialogComercialLeite titulo={nova ? "Nova operação por período" : "Detalhe da operação"} aberto={!!selecionada || nova} onFechar={fecharDetalhe}>
      <OperacoesComerciaisLeite key={nova ? "nova" : selecionada!} integrado operacaoId={selecionada} iniciarNova={nova} podeLancar={podeLancar && dados?.consolidado !== true} podeFinanceiro={podeFinanceiro} onMudou={id => { setRevisao(r => r + 1); setSelecionada(id); setNova(false); const url = new URL(location.href); url.searchParams.delete("novaOperacaoLeite"); if (id) url.searchParams.set("operacaoLeiteId", id); history.replaceState(null,"",url); }} />
    </DialogComercialLeite>
    {avulsa && podeFinanceiro && podeLancar && !dados?.consolidado && (config && sitioDaConsulta !== null
      ? <NovaVendaAvulsaLeite key={sitioDaConsulta} sitio={sitioDaConsulta} config={config} produtos={cadastros.produtos} onCancelar={() => setAvulsa(false)} onSalvar={() => { setAvulsa(false); setRevisao(r => r + 1); setAviso("Retirada e venda registradas. Acompanhe o recebimento no Financeiro."); }} />
      : <DialogComercialLeite titulo="Venda avulsa" aberto onFechar={() => setAvulsa(false)}>
          <EsqueletoFormulario label="Carregando cadastros financeiros" />
        </DialogComercialLeite>)}
    <DialogComercialLeite titulo={historico?.referencia ?? "Venda avulsa"} aberto={!!historico} onFechar={() => setHistorico(null)}>
      {historico && <><dl className="leite-comercial-fatos"><div><dt>Comprador</dt><dd>{historico.parceiroNome ?? "Não informado"}</dd></div><div><dt>Data</dt><dd>{dataPt(historico.data)}</dd></div><div><dt>Retirado</dt><dd>{formatarLitros(Number(historico.quantidadeLitros))}</dd></div><div><dt>Situação</dt><dd>{situacoes[historico.situacao] ?? historico.situacao}</dd></div></dl>
        {podeFinanceiro ? <HistoricoVendasLeite produtoId="" data={historico.data} de={historico.data} propriedadeId={historico.propriedadeId ?? sitioDaConsulta} config={config} podeLancar={podeLancar} revisao={revisao} onMudou={() => { setHistorico(null); setRevisao(r => r + 1); setAviso("Correção comercial confirmada. Os litros e a saída física única foram preservados."); }} operacaoInicial={historico.operacaoId ?? undefined} /> : <p>Valores e correções comerciais exigem acesso ao Financeiro.</p>}</>}
    </DialogComercialLeite>
    <DialogComercialLeite titulo="Entregas e demonstrativos" aberto={documentos} onFechar={() => { setDocumentos(false); const url = new URL(location.href); url.searchParams.delete("vendasVisao"); url.searchParams.set("leiteSecao", "vendas"); history.replaceState(null,"",url); }}><ComercialLeite podeLancar={podeLancar} podeFinanceiro={podeFinanceiro} /></DialogComercialLeite>
  </section>;
}
