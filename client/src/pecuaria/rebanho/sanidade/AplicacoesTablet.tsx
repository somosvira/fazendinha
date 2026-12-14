import { criarFiltroMedicamentos } from "./busca-medicamentos";
import { SeletorProdutosMultiplos } from "../../../estoque/SeletorProdutosMultiplos";
import { ConteudoReferenciaMedicamento, PendenciasMedicamento, type ConferenciaBula, type ReferenciaMedicamento } from "@/estoque/ReferenciaMedicamento";
import { TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { rotuloUnidade, type UnidadeMedida } from "@/lib/unidades";
import { useEffect, useRef, useState } from "react";
import { publicarManifestoTablet } from "../../../lib/modoApp";
import { ArrowLeft, Info, MapPin, Pencil, Pill, Plus, Star, Stethoscope, Trash2, X } from "lucide-react";
import { SubTabs } from "@/components/SubTabs";
import { lerSitioTablet, MemorizarSitioTablet } from "./SitioTablet";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SelectBuscavel, type ConsultaBuscavel } from "@/components/SelectBuscavel";
import { DatePicker } from "@/components/DatePicker";
import { AjustesTouchTablet } from "./AjustesTouchTablet";
import { CampoNumericoTablet, numeroDigitadoTablet } from "./CampoNumericoTablet";
import { HorarioAplicacao } from "./HorarioAplicacao";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/Toast";
import { VacaIcon } from "@/components/icons/VacaIcon";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getUsuario } from "@/lib/auth";
import { navegarPara } from "@/router";
import { usePropriedades } from "@/api/propriedades";
import { reqSanidade } from "./api";
import "./aplicacoes-tablet.css";

type Animal = { id: string; brinco: string; nome: string | null };
type Produto = { id: string; nome: string; unidade: UnidadeMedida; rastrearPartidas: boolean; produtoEstoqueId?: string | null };
type Item = { produtoId: string; quantidade: number; nome: string; unidade?: UnidadeMedida };
type QuantidadesTemplate = Record<string, { quantidade: number; unidade: UnidadeMedida }>;
type OpcaoTratamento = { id: string; doencaId: string; nome: string; ordem: number; destaque: boolean; produtoIds: string[]; quantidades?: QuantidadesTemplate };
type Opcoes = {
  catalogo: Produto[];
  doencas: { id: string; nome: string }[];
  templates: OpcaoTratamento[];
  partidas: { id: string; produtoId: string; codigo: string; validade: string | null }[];
};
type Envio = {
  id: string; animais: Animal[]; itens: Item[]; autorNome: string; aplicadaEm: string; enviadoEm: string;
  revisadoEm: string | null; revisorNome: string | null; devolucao: string | null;
  doencaId?: string | null; doencaNome?: string | null; observacao?: string | null;
};
type DadosMedicamento = {
 nome: string; unidade: UnidadeMedida; apresentacao: string | null; fabricante: string | null; classificacao: string | null;
 principiosAtivos: string[]; conservacao: string | null; orientacaoUso: string | null; viaPadrao: string | null; referenciaTecnica: string | null;
 carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null;
 bula: ReferenciaMedicamento | null; conferenciaBula?: ConferenciaBula | null;
};
type Conferencia = { partidaId: string; leite: string; carne: string; ciencia: boolean };
type Impacto = { animalId: string; revisao: string; itens: { protocolo: string; efeito: "AVISAR" | "BLOQUEAR" | "RETIRAR" }[] };

const base = "/pecuaria/sanidade/tablet";
const nomeAnimal = (a: Animal) => [a.brinco, a.nome].filter(Boolean).join(" · ");
const horarioLocal = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
const dataHora = (v: string) => new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const msg = (e: unknown) => e instanceof Error ? e.message : "Não foi possível concluir a operação.";
const postar = <T,>(rota: string, dados: unknown, sitio: number) => reqSanidade<T>(rota, { method: "POST", body: JSON.stringify(dados) }, sitio);
const entrada = "tablet-aplicacao-input";
const formatarDose = (q?: { quantidade: number; unidade: UnidadeMedida }) => q ? `${q.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${rotuloUnidade(q.unidade)}` : undefined;
const ordenarOpcoes = (lista: OpcaoTratamento[]) => [...lista].sort((a, b) => Number(b.destaque) - Number(a.destaque) || a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
const semAcento = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Busca local (sem servidor) para o SelectBuscavel: filtra por nome, sem diferenciar acento ou maiúscula. */
const buscarNaLista = <T extends { id: string; nome: string }>(lista: T[]) => async ({ busca, selecionadoId }: ConsultaBuscavel) => {
  const termo = semAcento(busca.trim());
  const itens = lista.filter(o => o.id === selecionadoId || !termo || semAcento(o.nome).includes(termo));
  return { itens, total: itens.length };
};
const contarOpcoes = (n: number) => n === 1 ? "1 opção" : `${n} opções`;

function ItensOpcao({ opcao, catalogo }: { opcao: OpcaoTratamento; catalogo: Produto[] }) {
  return <span className="tablet-opcao-itens">{opcao.produtoIds.map(id => {
    const produto = catalogo.find(p => p.id === id);
    if (!produto) return null;
    const dose = formatarDose(opcao.quantidades?.[id]);
    return <span key={id} className="tablet-opcao-item"><Pill size={15} aria-hidden /><span>{produto.nome}</span>{dose && <strong>{dose}</strong>}</span>;
  })}</span>;
}

export function AplicacoesTablet({ sitio: sitioGlobal, caminho }: { sitio: number | null; caminho: string }) {
  // Permite instalar esta página como app próprio do tablet.
  useEffect(() => publicarManifestoTablet(), []);
  const usuario = getUsuario();
  const { data: propriedades, loading } = usePropriedades();
  const [sitioLocal, setSitioLocal] = useState<number | null>(() => lerSitioTablet(usuario?.id));
  // O tablet fica parado no sítio memorizado; só o dono o move, escolhendo um sítio no seletor do topo.
  const preferido = (usuario?.dono ? sitioGlobal : null) ?? sitioLocal ?? sitioGlobal ?? (propriedades.length === 1 ? propriedades[0].id : null);
  const sitio = preferido && propriedades.some(p => p.id === preferido) ? preferido : null;
  const nomeSitio = propriedades.find(p => p.id === sitio)?.nome ?? "";
  const pode = (flag: string) => !!usuario && (usuario.dono || usuario.flags.includes(flag));
  const enviar = pode("enviarAplicacoesTablet");
  const revisar = pode("revisarAplicacoesTablet");
  const templates = pode("gerenciarTemplatesTablet");
  const aba = caminho.replace(/\/$/, "").endsWith("/aprovacao") ? "aprovacao" : caminho.replace(/\/$/, "").endsWith("/templates") ? "templates" : "registro";
  return <section className="tablet-aplicacao" aria-label="Aplicações no tablet"><AjustesTouchTablet />
    <SubTabs ariaLabel="Aplicações do tablet" tabs={[
      ...(enviar ? [{ id: "registro" as const, label: "Tablet" }] : []),
      ...(revisar ? [{ id: "aprovacao" as const, label: "Aprovação" }] : []),
      ...(templates ? [{ id: "templates" as const, label: "Templates" }] : []),
    ]} active={aba} onSelect={id => navegarPara(id === "registro" ? base : base + "/" + id)} />
    {sitio && usuario && <MemorizarSitioTablet usuarioId={usuario.id} sitio={sitio} />}
    {!sitio ? loading ? <p role="status">Carregando sítios…</p> : <EmptyState
      icon={MapPin}
      className="tablet-sitio-vazio"
      titulo={propriedades.length ? "Escolha um sítio" : "Nenhum sítio disponível"}
      descricao={propriedades.length ? "Selecione o sítio para continuar." : "Seu acesso não possui sítios disponíveis."}
      acao={propriedades.length > 0 ? <select aria-label="Sítio" className={entrada} value="" onChange={e => setSitioLocal(Number(e.target.value) || null)}>
        <option value="">Selecione o sítio</option>{propriedades.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select> : undefined}
    /> :
      aba === "registro" && enviar ? <Registro key={sitio} sitio={sitio} autor={usuario?.nome ?? ""} nomeSitio={nomeSitio} /> :
      aba === "aprovacao" && revisar ? <Aprovacao key={sitio} sitio={sitio} nomeSitio={nomeSitio} /> :
      aba === "templates" && templates ? <Templates key={sitio} sitio={sitio} nomeSitio={nomeSitio} /> :
      <p>Seu perfil não tem acesso a esta página.</p>}
  </section>;
}

function useOpcoes(sitio: number) {
  const [opcoes, setOpcoes] = useState<Opcoes>();
  const [erro, setErro] = useState("");
  const [tentativa, tentar] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    reqSanidade<Opcoes>(`/tablet/opcoes?propriedadeId=${sitio}`, { signal: abort.signal }, sitio)
      .then(setOpcoes).catch(e => { if (!abort.signal.aborted) setErro(msg(e)); });
    return () => abort.abort();
  }, [sitio, tentativa]);
  return { opcoes, setOpcoes, erro, repetir: () => { setErro(""); tentar(v => v + 1); } };
}

function Registro({ sitio, autor, nomeSitio }: { sitio: number; autor: string; nomeSitio: string }) {
  const { opcoes, erro: erroOpcoes, repetir } = useOpcoes(sitio);
  const [devolvidos, setDevolvidos] = useState<Envio[]>([]);
  const [corrigindo, setCorrigindo] = useState<Envio>();
  const [erroDevolvidos, setErroDevolvidos] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    reqSanidade<Envio[]>(`/tablet/devolvidos?propriedadeId=${sitio}`, { signal: abort.signal }, sitio)
      .then(setDevolvidos).catch(e => { if (!abort.signal.aborted) setErroDevolvidos(msg(e)); });
    return () => abort.abort();
  }, [sitio]);
  const [etapa, setEtapa] = useState(0);
  const [modo, setModo] = useState<"numero" | "nome">("numero");
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<Animal[] | null>(null);
  const [animais, setAnimais] = useState<Animal[]>([]);
  const [itens, setItens] = useState<Record<string, string>>({});
  const [medicamentoAberto, setMedicamentoAberto] = useState<Produto | null>(null);
  const [escolhendoDoenca, setEscolhendoDoenca] = useState(false);
  const [doencaAberta, setDoencaAberta] = useState<string | null>(null);
  const [outros, setOutros] = useState(false);
  const [doencaId, setDoencaId] = useState("");
  const [observacao, setObservacao] = useState("");
  const gatilhoDoenca = useRef<HTMLButtonElement>(null);
  const [aplicadaEm, setAplicadaEm] = useState(horarioLocal);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const toast = useToast();
  const catalogo = opcoes?.catalogo ?? [];
  const selecionados = Object.entries(itens).flatMap(([produtoId, quantidade]) => {
    const produto = catalogo.find(p => p.id === produtoId);
    return produto ? [{ produtoId, nome: produto.nome, unidade: produto.unidade, quantidade: numeroDigitadoTablet(quantidade) }] : [];
  });

  function limparBusca() { setTermo(""); setResultados(null); setErro(""); }
  function mudarModo(novo: typeof modo) {
    if (modo === novo) return;
    setModo(novo);
    limparBusca();
  }
  async function pesquisar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!termo.trim() || ocupado) return;
    setOcupado(true); setErro(""); setResultados(null);
    try {
      const query = new URLSearchParams({ propriedadeId: String(sitio), modo, termo: termo.trim() });
      const encontrados = await reqSanidade<Animal[]>(`/tablet/animais?${query}`, undefined, sitio);
      setResultados(encontrados.filter(a => !animais.some(b => b.id === a.id)));
    } catch (e) { setErro(msg(e)); } finally { setOcupado(false); }
  }
  function adicionar(ids: string[], quantidades: QuantidadesTemplate = {}) {
    setItens(atual => {
      const novos = { ...atual };
      for (const id of ids) {
        const q = quantidades[id];
        if (!novos[id]?.trim()) novos[id] = q && catalogo.find(p => p.id === id)?.unidade === q.unidade ? String(q.quantidade).replace(".", ",") : "";
      }
      return novos;
    });
  }
  const opcoesDe = (doencaId: string) => ordenarOpcoes((opcoes?.templates ?? []).filter(t => t.doencaId === doencaId && t.produtoIds.some(id => catalogo.some(p => p.id === id))));
  const doencasComOpcoes = (opcoes?.doencas ?? []).filter(d => opcoesDe(d.id).length);
  function fecharDoencas() { setEscolhendoDoenca(false); setDoencaAberta(null); }
  function aplicarOpcao(opcao: OpcaoTratamento) {
    adicionar(opcao.produtoIds.filter(id => catalogo.some(p => p.id === id)), opcao.quantidades);
    setDoencaId(opcao.doencaId);
    fecharDoencas();
  }
  function escolherDoenca(doencaId: string) {
    const lista = opcoesDe(doencaId);
    if (lista.length === 1) aplicarOpcao(lista[0]); else setDoencaAberta(doencaId);
  }
  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    setOcupado(true); setErro("");
    try {
      await postar("/tablet/envios", { id: chave, corrigeId: corrigindo?.id, propriedadeId: sitio, aplicadaEm: corrigindo?.aplicadaEm ?? aplicadaEm + ":00-03:00",
        animalIds: animais.map(a => a.id), itens: selecionados.map(({ produtoId, quantidade }) => ({ produtoId, quantidade })),
        doencaId: doencaId || undefined, observacao: observacao.trim() || undefined }, sitio);
      toast.success("Envio recebido", `A ordenha foi sinalizada para ${animais.length} ${animais.length === 1 ? "vaca" : "vacas"}.`);
      if (corrigindo) setDevolvidos(atual => atual.filter(e => e.id !== corrigindo.id));
      setCorrigindo(undefined);
      setAnimais([]); setItens({}); setDoencaId(""); setObservacao(""); limparBusca(); setEtapa(0); setChave(crypto.randomUUID()); setAplicadaEm(horarioLocal());
    } catch (e) { setErro(msg(e)); } finally { setOcupado(false); }
  }

  return <>
    <header className="tablet-registro-cabecalho">
      <div><h1>Registrar aplicações</h1><p className="tablet-secundario">{nomeSitio} · {autor}</p></div>
    </header>
    {etapa === 0 && erroDevolvidos && <p role="alert">Não foi possível carregar os envios devolvidos. {erroDevolvidos}</p>}
    {etapa === 0 && devolvidos.length > 0 && <section className="tablet-bloco" aria-label="Devolvidos para correção">
      <h3>Devolvidos para correção</h3>
      {devolvidos.map(envio => <div className="tablet-linha tablet-item" key={envio.id}><span>{envio.animais.map(nomeAnimal).join(" / ")} · {envio.devolucao}</span>
        <Button variant="outline" disabled={!!animais.length || Object.keys(itens).length > 0} onClick={() => {
          setCorrigindo(envio); setChave(crypto.randomUUID()); setAnimais(envio.animais); setDoencaId(envio.doencaId ?? ""); setObservacao(envio.observacao ?? "");
          setItens(Object.fromEntries(envio.itens.map(i => [catalogo.find(p => p.id === i.produtoId || p.produtoEstoqueId === i.produtoId)?.id ?? i.produtoId, String(i.quantidade)]))); setEtapa(1);
        }}>Corrigir</Button></div>)}
    </section>}
    <ol className="tablet-etapas">{["Vacas", "Medicamentos", "Revisão"].map((nome, i) =>
      <li key={nome} aria-current={i === etapa ? "step" : undefined} data-concluida={i < etapa || undefined}><span className="tablet-etapa-numero">{i + 1}</span><strong>{nome}</strong></li>)}</ol>
    <section className="tablet-painel">
      {erro && <p role="alert" className="tablet-aviso">{erro}</p>}
      {etapa === 0 && <>
        <div className="tablet-linha"><h2>Escolher a vaca</h2><div className="tablet-seletor" role="group" aria-label="Buscar vaca por">
          <Button variant="ghost" disabled={ocupado} aria-pressed={modo === "numero"} onClick={() => mudarModo("numero")}>Número</Button>
          <Button variant="ghost" disabled={ocupado} aria-pressed={modo === "nome"} onClick={() => mudarModo("nome")}>Nome</Button>
        </div></div>
        {animais.length > 0 && <section className="tablet-vacas-selecionadas" aria-label="Vacas selecionadas">
          <h3>Selecionadas <span>{animais.length}</span></h3>
          <ul>{animais.map(a => <li key={a.id}><Button type="button" className="tablet-vaca-chip" aria-label={`Remover ${nomeAnimal(a)}`} onClick={() => setAnimais(atual => atual.filter(v => v.id !== a.id))}>
            <strong>{a.brinco || a.nome || "Sem identificação"}</strong>{a.brinco && a.nome && <span>{a.nome}</span>}<X className="!size-4" aria-hidden />
          </Button></li>)}</ul>
        </section>}
        <form className="tablet-pilha" onSubmit={pesquisar}>
          {modo === "numero" ? <>
            <input id="tablet-busca-vaca" className={entrada} readOnly inputMode="none" value={termo} aria-label="Número da vaca" placeholder="Digite o número da vaca" />
            <div className="tablet-teclado">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Limpar", "0", "Apagar"].map(tecla =>
                <Button key={tecla} type="button" variant="outline" disabled={ocupado} onClick={() => {
                  setResultados(null);
                  setTermo(t => tecla === "Limpar" ? "" : tecla === "Apagar" ? t.slice(0, -1) : (t + tecla).slice(0, 30));
                }}>{tecla}</Button>)}
            </div>
          </> : <input autoFocus id="tablet-busca-vaca" className={entrada} type="search" inputMode="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" value={termo} disabled={ocupado} onChange={e => { setTermo(e.target.value); setResultados(null); }} aria-label="Nome da vaca" placeholder="Digite o nome ou o brinco" maxLength={100} />}
          <Button type="submit" disabled={!termo.trim() || ocupado}>{ocupado ? "Pesquisando…" : "Pesquisar"}</Button>
        </form>
        {resultados && (resultados.length ? <ul className="tablet-resultados" aria-label="Vacas encontradas">{resultados.map(a => <li key={a.id}><Button type="button" variant="outline" className="tablet-resultado" aria-label={`Adicionar ${nomeAnimal(a)}`} onClick={() => { setAnimais([...animais, a]); const restantes = resultados.filter(r => r.id !== a.id); if (modo === "numero" || !restantes.length) limparBusca(); else setResultados(restantes); }}>
          <span className="tablet-resultado-icone" aria-hidden><VacaIcon width={22} height={22} /></span><span className="tablet-resultado-id"><strong>{a.brinco || a.nome || "Sem identificação"}</strong>{a.brinco && a.nome && <span>{a.nome}</span>}</span><Plus className="!size-5" aria-hidden />
        </Button></li>)}</ul> : <p role="status">Nenhuma vaca encontrada em {nomeSitio || "este sítio"}.</p>)}
        <div className="tablet-acoes"><Button disabled={!animais.length || ocupado} onClick={() => { setErro(""); setEtapa(1); }}>Próximo</Button></div>
      </>}
      {etapa === 1 && <>
        <div className="tablet-linha"><h2>Medicamentos aplicados</h2>
          <Button ref={gatilhoDoenca} type="button" variant="outline" disabled={!opcoes} onClick={() => { repetir(); setEscolhendoDoenca(true); }}><Stethoscope size={20} aria-hidden />Selecionar doença</Button></div>
        <ul className="tablet-vacas-resumo" aria-label="Vacas desta aplicação">{animais.map(a => <li key={a.id} title={nomeAnimal(a)}><VacaIcon width={16} height={16} aria-hidden /><strong>{a.brinco || a.nome || "Sem identificação"}</strong>{a.brinco && a.nome && <span>{a.nome}</span>}</li>)}</ul>
        {!opcoes ? erroOpcoes ? <><p role="alert">{erroOpcoes}</p><Button onClick={repetir}>Tentar novamente</Button></> : <p role="status">Carregando medicamentos…</p> :
          <form onSubmit={e => { e.preventDefault(); setEtapa(2); }} className="tablet-pilha">
            {selecionados.length ? <ul className="tablet-medicamentos-selecionados" aria-label="Medicamentos selecionados">{selecionados.map(i => { const unidade = rotuloUnidade(i.unidade ?? "UN"); return <li key={i.produtoId} className="tablet-medicamento-selecionado">
              <span className="tablet-medicamento-icone" aria-hidden><Pill size={20} /></span>
              <div className="tablet-medicamento-identidade"><strong>{i.nome}</strong><Button className="tablet-medicamento-info" variant="ghost" type="button" aria-label={`Informações de ${i.nome}`} onClick={() => setMedicamentoAberto(catalogo.find(p => p.id === i.produtoId) ?? null)}><Info size={16} aria-hidden />Informações</Button></div>
              <label className="tablet-medicamento-quantidade">Quantidade *<span className="tablet-campo-unidade"><CampoNumericoTablet className={entrada} rotulo={`Quantidade em ${unidade} de ${i.nome}`} required inteiro={["UN", "CX", "SC"].includes(i.unidade ?? "UN")} valor={itens[i.produtoId]} onChange={valor => setItens({ ...itens, [i.produtoId]: valor })} /><span aria-hidden>{unidade}</span></span></label>
              <Button className="tablet-medicamento-remover" type="button" variant="ghost" aria-label={`Remover ${i.nome}`} onClick={() => setItens(Object.fromEntries(Object.entries(itens).filter(([id]) => id !== i.produtoId)))}><X size={18} aria-hidden /></Button>
            </li>; })}</ul> : <p className="tablet-medicamentos-vazio"><Pill size={22} aria-hidden />Nenhum medicamento adicionado</p>}
            <SeletorMedicamentos produtos={catalogo} selecionados={itens} alterar={(id, marcado) => setItens(atual => marcado
              ? { ...atual, [id]: atual[id] ?? "" }
              : Object.fromEntries(Object.entries(atual).filter(([produtoId]) => produtoId !== id)))} />
            <fieldset className="tablet-observacao"><legend>Observação <span>opcional</span></legend>
              <SelectBuscavel rotulo="Doença" valor={doencaId} placeholder="Não informada" onChange={id => setDoencaId(id)} buscar={buscarNaLista(opcoes.doencas)} contentClassName="z-[1200]" />
              <label>O que a vaca está tendo<textarea className={entrada} rows={3} maxLength={500} value={observacao} placeholder="Ex.: grumo no teto traseiro, febre desde ontem" onChange={e => setObservacao(e.target.value)} /></label>
            </fieldset>
            <div className="tablet-acoes"><Button variant="outline" type="button" onClick={() => { if (corrigindo) { setCorrigindo(undefined); setAnimais([]); setItens({}); setDoencaId(""); setObservacao(""); } setEtapa(0); }}>{corrigindo ? "Cancelar correção" : "Voltar"}</Button><Button type="submit" disabled={!selecionados.length}>Revisar aplicações</Button></div>
          </form>}
      </>}
      {etapa === 2 && <form className="tablet-pilha" onSubmit={enviar}>
        <h2>Revisar aplicações</h2>
        <section className="tablet-revisao-bloco" aria-labelledby="tablet-revisao-vacas">
          <div className="tablet-revisao-titulo"><h3 id="tablet-revisao-vacas">Vacas <span>{animais.length}</span></h3>
            {!corrigindo && <Button type="button" variant="ghost" disabled={ocupado} onClick={() => setEtapa(0)}><Pencil size={16} aria-hidden />Alterar</Button>}</div>
          <ul className="tablet-vacas-resumo" aria-label="Vacas desta aplicação">{animais.map(a => <li key={a.id} title={nomeAnimal(a)}><VacaIcon width={16} height={16} aria-hidden /><strong>{a.brinco || a.nome || "Sem identificação"}</strong>{a.brinco && a.nome && <span>{a.nome}</span>}</li>)}</ul>
        </section>
        <section className="tablet-revisao-bloco" aria-labelledby="tablet-revisao-medicamentos">
          <div className="tablet-revisao-titulo"><h3 id="tablet-revisao-medicamentos">Medicamentos por vaca <span>{selecionados.length}</span></h3>
            <Button type="button" variant="ghost" disabled={ocupado} onClick={() => setEtapa(1)}><Pencil size={16} aria-hidden />Alterar</Button></div>
          <ul className="tablet-revisao-medicamentos">{selecionados.map(i => { const unidade = rotuloUnidade(i.unidade ?? "UN"); const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
            return <li key={i.produtoId}><span className="tablet-medicamento-icone" aria-hidden><Pill size={20} /></span><strong>{i.nome}</strong>
              <span className="tablet-revisao-qtd"><b>{qtd(i.quantidade)} {unidade}</b>{animais.length > 1 && <small>{qtd(i.quantidade * animais.length)} {unidade} no total</small>}</span></li>; })}</ul>
        </section>
        {(doencaId || observacao.trim()) && <section className="tablet-revisao-bloco" aria-labelledby="tablet-revisao-observacao">
          <div className="tablet-revisao-titulo"><h3 id="tablet-revisao-observacao">Observação</h3>
            <Button type="button" variant="ghost" disabled={ocupado} onClick={() => setEtapa(1)}><Pencil size={16} aria-hidden />Alterar</Button></div>
          <p className="tablet-revisao-observacao">{doencaId && <strong>{opcoes?.doencas.find(d => d.id === doencaId)?.nome ?? corrigindo?.doencaNome}</strong>}{observacao.trim() && <span>{observacao.trim()}</span>}</p>
        </section>}
        {corrigindo ? <p className="tablet-revisao-bloco">Aplicado em {dataHora(corrigindo.aplicadaEm)}</p> : <div className="tablet-revisao-bloco"><fieldset className="tablet-datahora tablet-datahora-revisao">
          <legend><span className="tablet-datahora-titulo">Data e hora da aplicação<Button type="button" variant="ghost" onClick={() => setAplicadaEm(horarioLocal())}>Agora</Button></span></legend>
          <label onFocusCapture={e => { if (e.target instanceof HTMLInputElement) e.target.select(); }} onKeyDown={e => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); if (e.target.reportValidity()) e.currentTarget.parentElement?.querySelector<HTMLInputElement>('input[aria-label="Hora da aplicação"]')?.focus(); } }}>Data<DatePicker aria-label="Data da aplicação" popoverClassName="tablet-calendario" required max={horarioLocal().slice(0, 10)} value={aplicadaEm.split("T")[0]}
            onChange={valor => setAplicadaEm(`${valor}T${aplicadaEm.split("T")[1] ?? ""}`)} /></label>
          <label>Hora<HorarioAplicacao valor={aplicadaEm.split("T")[1] ?? ""}
            max={aplicadaEm.split("T")[0] === horarioLocal().slice(0, 10) ? horarioLocal().slice(11, 16) : undefined}
            onChange={valor => setAplicadaEm(`${aplicadaEm.split("T")[0]}T${valor}`)} /></label>
        </fieldset></div>}
        <div className="tablet-acoes"><Button type="button" variant="outline" disabled={ocupado} onClick={() => setEtapa(1)}>Voltar</Button><Button type="submit" disabled={ocupado}>{ocupado ? "Enviando…" : "Enviar para revisão"}</Button></div>
      </form>}
    </section>
    <InformacoesMedicamento produto={medicamentoAberto} sitio={sitio} fechar={() => setMedicamentoAberto(null)} />
    <Dialog open={escolhendoDoenca} onOpenChange={aberto => { if (aberto) setEscolhendoDoenca(true); else fecharDoencas(); }}>
      <DialogContent className="tablet-dialogo tablet-dialogo-doencas" aria-describedby={undefined}>
        {erroOpcoes ? <><DialogTitle>Selecionar doença</DialogTitle><div role="alert">{erroOpcoes} <Button type="button" variant="outline" onClick={repetir}>Tentar novamente</Button></div></>
        : doencaAberta ? <>
          <div className="tablet-dialogo-voltar"><Button type="button" variant="ghost" onClick={() => setDoencaAberta(null)}><ArrowLeft size={18} aria-hidden />Doenças</Button></div>
          <DialogTitle>{opcoes?.doencas.find(d => d.id === doencaAberta)?.nome}</DialogTitle>
          <ul className="tablet-opcoes-tratamento" aria-label="Opções de tratamento">
            {opcoesDe(doencaAberta).map(t => <li key={t.id}><Button type="button" variant="outline" className="tablet-opcao-tratamento" data-destaque={t.destaque || undefined} onClick={() => aplicarOpcao(t)}>
              <span className="tablet-opcao-topo"><strong>{t.nome}</strong>{t.destaque && <span className="tablet-opcao-selo"><Star size={13} aria-hidden />Opção do mês</span>}</span>
              <ItensOpcao opcao={t} catalogo={catalogo} />
            </Button></li>)}
            <li><Button type="button" variant="outline" className="tablet-opcao-tratamento tablet-opcao-outros" onClick={() => { setDoencaId(doencaAberta); fecharDoencas(); setOutros(true); }}>
              <span className="tablet-opcao-topo"><strong>Outros medicamentos</strong></span><span className="tablet-opcao-dica">Escolher os medicamentos na lista</span>
            </Button></li>
          </ul>
        </> : <>
          <DialogTitle>Selecionar doença</DialogTitle>
          {doencasComOpcoes.length ? <ul className="tablet-doencas" aria-label="Doenças com tratamento cadastrado">{doencasComOpcoes.map(d => <li key={d.id}><Button type="button" variant="outline" className="tablet-doenca" onClick={() => escolherDoenca(d.id)}>
            <strong>{d.nome}</strong><span>{contarOpcoes(opcoesDe(d.id).length)}</span>
          </Button></li>)}</ul>
          : <EmptyState compacto icon={Stethoscope} titulo="Nenhum tratamento cadastrado" descricao="Este sítio ainda não tem opções de tratamento por doença. Você pode escolher os medicamentos diretamente na lista." />}
        </>}
      </DialogContent>
    </Dialog>
    {outros && <SeletorProdutosMultiplos abertoInicial retornoFoco={gatilhoDoenca} rotulo="Outros medicamentos" opcoes={catalogo} valor={Object.keys(itens)} corresponde={(nome, termo) => criarFiltroMedicamentos(termo)(nome)}
      onChange={ids => setItens(atual => Object.fromEntries([...Object.entries(atual).filter(([id]) => ids.includes(id)), ...ids.filter(id => !(id in atual)).map(id => [id, ""])]))} onFechar={() => setOutros(false)} />}

  </>;
}

function SeletorMedicamentos({ produtos, selecionados, alterar }: { produtos: Produto[]; selecionados: Record<string, string>; alterar: (id: string, marcado: boolean) => void }) {
  return <SeletorProdutosMultiplos corresponde={(nome, termo) => criarFiltroMedicamentos(termo)(nome)} opcoes={produtos} valor={Object.keys(selecionados)} rotulo="Adicionar medicamentos" onChange={ids => { for (const id of Object.keys(selecionados)) if (!ids.includes(id)) alterar(id, false); for (const id of ids) if (!(id in selecionados)) alterar(id, true); }} />;
}

function ListaItens({ itens }: { itens: Item[] }) {
  return <ul>{itens.map(item => <li className="tablet-linha tablet-item" key={item.produtoId}><strong>{item.nome}</strong><span>{item.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {rotuloUnidade(item.unidade ?? "UN")}</span></li>)}</ul>;
}

function Aprovacao({ sitio, nomeSitio }: { sitio: number; nomeSitio: string }) {
  const { opcoes, erro: erroOpcoes, repetir } = useOpcoes(sitio);
  const [fila, setFila] = useState<Envio[]>();
  const [filtro, setFiltro] = useState("Pendentes");
  const [aberto, setAberto] = useState<Envio>();
  const [conferencia, setConferencia] = useState<Record<string, Conferencia>>({});
  const [impactos, setImpactos] = useState<Impacto[]>();
  const [motivosImpacto, setMotivosImpacto] = useState<Record<string, string>>({});
  const [erroImpactos, setErroImpactos] = useState("");
  const [repetirImpactos, setRepetirImpactos] = useState(0);
  const [devolvendo, setDevolvendo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [erroDecisao, setErroDecisao] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [versao, atualizar] = useState(0);
  const toast = useToast();
  const id = new URLSearchParams(window.location.search).get("envio");
  const idPendente = aberto && !aberto.revisadoEm ? aberto.id : undefined;

  useEffect(() => {
    if (!idPendente) return;
    const abort = new AbortController();
    setImpactos(undefined); setErroImpactos("");
    reqSanidade<Impacto[]>(`/tablet/envios/${idPendente}/previa?propriedadeId=${sitio}`, { signal: abort.signal }, sitio)
      .then(setImpactos).catch(e => { if (!abort.signal.aborted) setErroImpactos(msg(e)); });
    return () => abort.abort();
  }, [sitio, idPendente, repetirImpactos]);

  useEffect(() => {
    const abort = new AbortController();
    setErro("");
    const consultar = (registro?: string) => reqSanidade<Envio[]>(`/tablet/envios?propriedadeId=${sitio}${registro ? "&id=" + encodeURIComponent(registro) : ""}`, { signal: abort.signal }, sitio);
    consultar().then(setFila).catch(e => { if (!abort.signal.aborted) setErro(msg(e)); });
    if (id) consultar(id).then(([envio]) => {
      if (abort.signal.aborted) return;
      if (envio) abrir(envio);
      else setErro("Envio não encontrado neste sítio.");
    }).catch(e => { if (!abort.signal.aborted) setErro(msg(e)); });
    return () => abort.abort();
  }, [sitio, versao, id]);

  function abrir(envio: Envio) {
    setAberto(envio); setConferencia({}); setImpactos(undefined); setMotivosImpacto({}); setDevolvendo(false); setMotivo(""); setErroDecisao("");
  }
  function fechar() {
    setAberto(undefined);
    if (id) navegarPara(base + "/aprovacao");
  }
  const dados = (id: string): Conferencia => conferencia[id] ?? { partidaId: "", leite: "", carne: "", ciencia: false };
  const editar = (id: string, valores: Partial<Conferencia>) => setConferencia({ ...conferencia, [id]: { ...dados(id), ...valores } });
  async function decidir(e: React.FormEvent) {
    e.preventDefault();
    if (!aberto || ocupado) return;
    setOcupado(true); setErroDecisao("");
    const prazo = (v: string) => v === "" ? null : numeroDigitadoTablet(v);
    try {
      await postar(`/tablet/envios/${aberto.id}/revisao`, { propriedadeId: sitio, ...(devolvendo ? { motivo } : { conferencia: aberto.itens.map(i => {
        const c = dados(i.produtoId);
        return { produtoId: i.produtoId, partidaId: c.partidaId || null, cienciaValidadeDesconhecida: c.ciencia, carenciaLeiteHoras: prazo(c.leite), carenciaCarneHoras: prazo(c.carne) };
      }), impactos: impactos?.map(i => ({ animalId: i.animalId, confirmacao: { revisao: i.revisao, motivo: motivosImpacto[i.animalId] } })) }) }, sitio);
      toast.success(devolvendo ? "Envio devolvido para correção" : "Aplicações aprovadas e estoque baixado");
      fechar(); atualizar(v => v + 1);
    } catch (e) {
      setErroDecisao(msg(e));
      if (e instanceof Error && e.message.includes("prévia")) setRepetirImpactos(v => v + 1);
    } finally { setOcupado(false); }
  }
  const situacao = (e: Envio) => e.devolucao ? "Devolvidos" : e.revisadoEm ? "Aprovados" : "Pendentes";
  return <>
    <h1>Aprovação de aplicações</h1><p className="tablet-secundario">{nomeSitio}</p>
    <section className="tablet-painel tablet-painel-fila">
      <div className="tablet-linha"><div className="tablet-seletor" role="group" aria-label="Situação do envio">
        {["Pendentes", "Aprovados", "Devolvidos"].map(v => <Button key={v} variant="ghost" aria-pressed={filtro === v} onClick={() => setFiltro(v)}>{v}</Button>)}
      </div><Button variant="outline" onClick={() => atualizar(v => v + 1)}>Atualizar</Button></div>
      {erro ? <p role="alert">{erro}</p> : !fila ? <p role="status">Carregando envios…</p> : <div className="tablet-tabela">
                <TabelaFinanceira compacta rotulo={`Envios do tablet: ${filtro}`} vazio="Nenhum envio nesta situação." itens={fila.filter(e => situacao(e) === filtro)} chaveDe={(e) => e.id} colunas={[
          { chave: "vacas", titulo: "Vacas", principal: true, celula: (e) => <>{e.animais.map(nomeAnimal).join(" / ")}</> },
          { chave: "aplicacao", titulo: "Aplicação", resumo: true, celula: (e) => <>{dataHora(e.aplicadaEm)}</> },
          { chave: "enviadopor", titulo: "Enviado por", celula: (e) => <>{e.autorNome}</> },
          { chave: "itens", titulo: "Itens", celula: (e) => <>{e.itens.length}</> },
          { chave: "ordenha", titulo: "Ordenha", celula: (e) => <>{situacao(e) === "Aprovados" ? "Aplicações registradas" : "Aviso ativo"}</> },
          { chave: "acao", titulo: "Ação", acoes: true, celula: (e) => <><Button variant="outline" onClick={() => abrir(e)}>{e.revisadoEm ? "Detalhes" : "Conferir"}</Button></> },
        ]} />
      </div>}
    </section>
    <Dialog open={!!aberto} onOpenChange={v => { if (!v && !ocupado) fechar(); }}>
      <DialogContent className="tablet-dialogo">
        <DialogTitle>{aberto?.revisadoEm ? "Detalhes do envio" : "Conferir aplicações"}</DialogTitle>
        <DialogDescription>{aberto?.animais.map(nomeAnimal).join(" / ")}</DialogDescription>
        {aberto && <>
          <p>Aplicado em {dataHora(aberto.aplicadaEm)}<br />Enviado por {aberto.autorNome} em {dataHora(aberto.enviadoEm)}</p>
          {(aberto.doencaNome || aberto.observacao) && <p className="tablet-revisao-observacao" aria-label="Observação do envio">{aberto.doencaNome && <strong>{aberto.doencaNome}</strong>}{aberto.observacao && <span>{aberto.observacao}</span>}</p>}
          <ListaItens itens={aberto.itens} />
          {aberto.revisadoEm ? <p>{aberto.devolucao ? "Devolvido" : "Aprovado"} por {aberto.revisorNome} em {dataHora(aberto.revisadoEm)}{aberto.devolucao && <><br />Motivo: {aberto.devolucao}</>}</p> :
            <form onSubmit={decidir} className="tablet-pilha">
              {erroDecisao && <p role="alert" className="tablet-aviso">{erroDecisao}</p>}
              <fieldset disabled={ocupado} className="tablet-pilha">
                {devolvendo ? <label>Motivo da devolução<textarea className={entrada} value={motivo} required minLength={5} maxLength={500} onChange={e => setMotivo(e.target.value)} /></label> :
                  !opcoes ? erroOpcoes ? <><p role="alert">{erroOpcoes}</p><Button type="button" onClick={repetir}>Tentar novamente</Button></> : <p>Carregando partidas…</p> :
                  aberto.itens.map(i => {
                    const c = dados(i.produtoId);
                    const produto = opcoes.catalogo.find(p => p.id === i.produtoId || p.produtoEstoqueId === i.produtoId);
                    const partidas = opcoes.partidas.filter(p => p.produtoId === (produto?.produtoEstoqueId ?? i.produtoId));
                    const validadeDesconhecida = c.partidaId && !partidas.find(p => p.id === c.partidaId)?.validade;
                    return <fieldset className="tablet-bloco tablet-pilha" key={i.produtoId}><legend>{i.nome}</legend>
                      {produto?.rastrearPartidas && <label>Partida<select className={entrada} required value={c.partidaId} onChange={e => editar(i.produtoId, { partidaId: e.target.value, ciencia: false })}><option value="">Selecione a partida</option>{partidas.map(p => <option key={p.id} value={p.id}>{p.codigo}{p.validade ? " · " + p.validade.slice(0, 10) : " · validade desconhecida"}</option>)}</select></label>}
                      {validadeDesconhecida && <label className="tablet-check"><input type="checkbox" required checked={c.ciencia} onChange={e => editar(i.produtoId, { ciencia: e.target.checked })} />Estou ciente de que a validade da partida é desconhecida</label>}
                      <div className="tablet-linha tablet-prazos">
                        <label>Carência de leite (h)<CampoNumericoTablet className={entrada} rotulo={`Carência de leite de ${i.nome} em horas`} inteiro min={0} max={2147483647} valor={c.leite} placeholder="Não informada" onChange={valor => editar(i.produtoId, { leite: valor })} /></label>
                        <label>Carência de carne (h)<CampoNumericoTablet className={entrada} rotulo={`Carência de carne de ${i.nome} em horas`} inteiro min={0} max={2147483647} valor={c.carne} placeholder="Não informada" onChange={valor => editar(i.produtoId, { carne: valor })} /></label>
                      </div>
                    </fieldset>;
                  })}
                {!devolvendo && <>
                  {erroImpactos ? <div role="alert">{erroImpactos} <Button type="button" variant="outline" onClick={() => setRepetirImpactos(v => v + 1)}>Recarregar impactos</Button></div> :
                    !impactos ? <p role="status">Conferindo impactos em protocolos…</p> : impactos.map(i => <fieldset className="tablet-bloco tablet-pilha" key={i.animalId}>
                      <legend>Impactos em protocolos de {aberto.animais.find(a => a.id === i.animalId)?.brinco}</legend>
                      <ul>{i.itens.map((item, index) => <li key={index}>{item.protocolo} · {{ AVISAR: "Avisar", BLOQUEAR: "Bloquear", RETIRAR: "Retirar" }[item.efeito]}</li>)}</ul>
                      <label>Motivo da confirmação<textarea className={entrada} required minLength={5} maxLength={1000} value={motivosImpacto[i.animalId] ?? ""} onChange={e => setMotivosImpacto({ ...motivosImpacto, [i.animalId]: e.target.value })} /></label>
                    </fieldset>)}
                </>}
                <div className="tablet-acoes">
                  <Button type="button" variant="outline" onClick={() => setDevolvendo(!devolvendo)}>{devolvendo ? "Voltar à conferência" : "Devolver para correção"}</Button>
                  <Button type="submit" disabled={!devolvendo && (!opcoes || !impactos)}>{devolvendo ? "Confirmar devolução" : "Aprovar aplicações"}</Button>
                </div>
              </fieldset>
            </form>}
        </>}
      </DialogContent>
    </Dialog>
  </>;
}

type RascunhoOpcao = { id?: string; nome: string; destaque: boolean; ids: string[]; quantidades: Record<string, string> };

function Templates({ sitio, nomeSitio }: { sitio: number; nomeSitio: string }) {
  const { opcoes, setOpcoes, erro, repetir } = useOpcoes(sitio);
  const [doenca, setDoenca] = useState("");
  const [rascunho, setRascunho] = useState<RascunhoOpcao | null>(null);
  const [excluindo, setExcluindo] = useState<OpcaoTratamento | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const toast = useToast();
  const [erroGravacao, setErroGravacao] = useState("");
  const catalogo = opcoes?.catalogo ?? [];
  const lista = ordenarOpcoes((opcoes?.templates ?? []).filter(t => t.doencaId === doenca));
  const contagem = (id: string) => (opcoes?.templates ?? []).filter(t => t.doencaId === id).length;
  const editar = (t?: OpcaoTratamento) => { setErroGravacao(""); setRascunho(t
    ? { id: t.id, nome: t.nome, destaque: t.destaque, ids: t.produtoIds, quantidades: Object.fromEntries(Object.entries(t.quantidades ?? {}).map(([id, q]) => [id, String(q.quantidade).replace(".", ",")])) }
    : { nome: "", destaque: false, ids: [], quantidades: {} }); };
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!rascunho) return;
    setOcupado(true); setErroGravacao("");
    try {
      const salvo = await postar<OpcaoTratamento>("/tablet/templates", { id: rascunho.id, propriedadeId: sitio, doencaId: doenca, nome: rascunho.nome, destaque: rascunho.destaque, produtoIds: rascunho.ids,
        quantidades: Object.fromEntries(rascunho.ids.filter(id => rascunho.quantidades[id]?.trim()).map(id => [id, { quantidade: numeroDigitadoTablet(rascunho.quantidades[id]), unidade: catalogo.find(p => p.id === id)!.unidade }])) }, sitio);
      setOpcoes(atual => atual && ({ ...atual, templates: ordenarOpcoes([...atual.templates.filter(t => t.id !== salvo.id).map(t => salvo.destaque && t.doencaId === salvo.doencaId ? { ...t, destaque: false } : t), salvo]) }));
      setRascunho(null);
      toast.success(rascunho.id ? "Opção atualizada" : "Opção criada");
    } catch (e) { setErroGravacao(msg(e)); } finally { setOcupado(false); }
  }
  async function excluir() {
    if (!excluindo) return;
    setOcupado(true); setErroGravacao("");
    try {
      await reqSanidade(`/tablet/templates/${excluindo.id}?propriedadeId=${sitio}`, { method: "DELETE" }, sitio);
      setOpcoes(atual => atual && ({ ...atual, templates: atual.templates.filter(t => t.id !== excluindo.id) }));
      toast.success("Opção removida");
      setExcluindo(null);
    } catch (e) { setErroGravacao(msg(e)); setExcluindo(null); } finally { setOcupado(false); }
  }
  return <><h1>Templates por doença</h1><p className="tablet-secundario">{nomeSitio}</p><section className="tablet-painel">
    {erro ? <><p role="alert">{erro}</p><Button onClick={repetir}>Tentar novamente</Button></> : !opcoes ? <p role="status">Carregando templates…</p> : <>
      <SelectBuscavel rotulo="Doença" valor={doenca} placeholder="Selecione a doença" limpavel={false} onChange={id => { setDoenca(id); setRascunho(null); setErroGravacao(""); }}
        buscar={buscarNaLista(opcoes.doencas.map(d => ({ ...d, nome: contagem(d.id) ? `${d.nome} (${contarOpcoes(contagem(d.id))})` : d.nome })))} />
      {doenca && !rascunho && <>
        {lista.length ? <ul className="tablet-opcoes-tratamento" aria-label="Opções de tratamento">{lista.map(t => <li key={t.id} className="tablet-opcao-tratamento tablet-opcao-gerenciar" data-destaque={t.destaque || undefined}>
          <span className="tablet-opcao-topo"><strong>{t.nome}</strong>{t.destaque && <span className="tablet-opcao-selo"><Star size={13} aria-hidden />Opção do mês</span>}</span>
          <ItensOpcao opcao={t} catalogo={catalogo} />
          <span className="tablet-opcao-acoes"><Button type="button" variant="ghost" onClick={() => editar(t)} aria-label={`Editar ${t.nome}`}><Pencil size={16} aria-hidden />Editar</Button>
            <Button type="button" variant="ghost" onClick={() => setExcluindo(t)} aria-label={`Excluir ${t.nome}`}><Trash2 size={16} aria-hidden />Excluir</Button></span>
        </li>)}</ul> : <p className="tablet-medicamentos-vazio"><Pill size={22} aria-hidden />Nenhuma opção para esta doença</p>}
        <div><Button type="button" variant="outline" onClick={() => editar()}><Plus size={18} aria-hidden />Nova opção</Button></div>
      </>}
      {doenca && rascunho && <form onSubmit={salvar} className="tablet-pilha">
        <fieldset disabled={ocupado} className="tablet-pilha">
          <h2>{rascunho.id ? "Editar opção" : "Nova opção"}</h2>
          <label>Nome da opção<input className={entrada} required maxLength={80} value={rascunho.nome} placeholder="Ex.: Mastijet Forte + Banamine" onChange={e => setRascunho({ ...rascunho, nome: e.target.value })} /></label>
          <label className="tablet-check"><input type="checkbox" checked={rascunho.destaque} onChange={e => setRascunho({ ...rascunho, destaque: e.target.checked })} />Opção do mês (aparece primeiro e destacada)</label>
          <SeletorProdutosMultiplos corresponde={(nome, termo) => criarFiltroMedicamentos(termo)(nome)} opcoes={catalogo} valor={rascunho.ids} onChange={ids => setRascunho({ ...rascunho, ids })} />
          {catalogo.filter(p => rascunho.ids.includes(p.id)).map(p => <div key={p.id} className="tablet-linha"><span>{p.nome}</span><label className="tablet-medicamento-quantidade">Dose ({rotuloUnidade(p.unidade)})<CampoNumericoTablet className={entrada} rotulo={`Dose padrão de ${p.nome}`} inteiro={["UN", "CX", "SC"].includes(p.unidade)} valor={rascunho.quantidades[p.id] ?? ""} placeholder="—" onChange={valor => setRascunho({ ...rascunho, quantidades: { ...rascunho.quantidades, [p.id]: valor } })} /></label></div>)}
          <div className="tablet-acoes"><Button type="button" variant="outline" onClick={() => { setRascunho(null); setErroGravacao(""); }}>Cancelar</Button><Button type="submit" disabled={!rascunho.ids.length || !rascunho.nome.trim()}>Salvar opção</Button></div>
        </fieldset>
      </form>}
    </>}
    {erroGravacao && <p role="alert">{erroGravacao}</p>}
  </section>
  <ConfirmDialog open={!!excluindo} title="Excluir opção de tratamento?" message={excluindo ? `A opção “${excluindo.nome}” deixa de aparecer no tablet deste sítio.` : ""} confirmLabel="Excluir" tone="danger" processando={ocupado} onConfirm={excluir} onCancel={() => setExcluindo(null)} />
  </>;
}

function InformacoesMedicamento({ produto, sitio, fechar }: { produto: Produto | null; sitio: number; fechar: () => void }) {
 const [dados, setDados] = useState<DadosMedicamento>();
 const [erro, setErro] = useState("");
 useEffect(() => {
  setDados(undefined); setErro("");
  if (!produto) return;
  const abort = new AbortController();
  reqSanidade<DadosMedicamento>(`/tablet/medicamentos/${produto.id}?propriedadeId=${sitio}`, { signal: abort.signal }, sitio)
   .then(setDados).catch(e => { if (!abort.signal.aborted) setErro(msg(e)); });
  return () => abort.abort();
 }, [produto, sitio]);
 return <Dialog open={!!produto} onOpenChange={aberto => { if (!aberto) fechar(); }}>
  <DialogContent className="tablet-dialogo tablet-dialogo-medicamento" aria-describedby={undefined}>
   <DialogHeader><DialogTitle>{produto?.nome}</DialogTitle>
    </DialogHeader>
   {erro ? <p role="alert">{erro}</p> : !dados ? <p role="status">Carregando medicamento…</p> : <div className="tablet-pilha">
    <dl className="tablet-medicamento-dados">{[
     ["Apresentação", dados.apresentacao], ["Unidade do estoque", rotuloUnidade(dados.unidade)],
     ["Fabricante", dados.fabricante], ["Classificação", dados.classificacao], ["Princípios ativos", dados.principiosAtivos.join(", ")],
     ["Conservação", dados.conservacao], ["Orientação cadastrada na fazenda", dados.orientacaoUso],
     ["Via cadastrada", dados.viaPadrao], ["Referência técnica da fazenda", dados.referenciaTecnica],
     ["Carência de leite cadastrada", dados.carenciaLeiteHoras == null ? null : dados.carenciaLeiteHoras + " h"],
     ["Carência de carne cadastrada", dados.carenciaCarneHoras == null ? null : dados.carenciaCarneHoras + " h"],
    ].filter(([,valor]) => valor).map(([rotulo,valor]) => <div className="tablet-item" key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}</dl>
    {dados.bula ? <ConteudoReferenciaMedicamento referencia={dados.bula} /> : <PendenciasMedicamento pendencias={dados.conferenciaBula?.pendencias ?? [{ campo: "pesquisa", motivo: "A referência oficial desta apresentação ainda não foi conferida; dose, via e carências permanecem pendentes." }]} fontes={dados.conferenciaBula?.fontesParaConferencia} />}
   </div>}
  </DialogContent>
 </Dialog>;
}

