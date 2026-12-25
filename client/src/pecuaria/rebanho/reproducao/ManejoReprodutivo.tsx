import type { CatalogoColunas } from "../../../components/colunas/aplicarColunas";
import { useColunasConfiguradas } from "../../../components/colunas/useColunasConfiguradas";
import "../telas/rotinas-aprovadas.css";
import {Plus} from "lucide-react";
import {VacaIcon} from "../../../components/icons/VacaIcon";
const IconeVaca = () => <VacaIcon/>;
import { incorporarAptidaoManejo } from "./manejo-aptidao";
import { listarCategorias } from "../api";
import { Input } from "../../../components/ui/input";
import { Button } from "../../../components/ui/button";
import type { ControleOrdenacao } from "../../../financeiro/OrdenarConsulta";
import { IdentificacaoReproducao, LinkReproducao } from "./ConsultaReproducaoUI";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { useEffect, useState } from "react";
import { ClipboardList, Search, Stethoscope, TriangleAlert, Venus } from "lucide-react";
import { type ColunaTabela, ErrorBox, Panel, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { formatBRDateISO, getHojeISO } from "../../../lib/hoje";
import { Paginacao } from "../ui";
import { consultarMatrizesManejo } from "./api";
import { listarPropriedades } from "../../../api/propriedades";
import { consultarIndicadores } from "./indicadores-api";
import { consultarManejoAptidao, descreverMotivo } from "./elegibilidade-api";

import { carregarAnimaisManejo, filtrarManejo, lerConsultaManejo, montarFilasManejo, type ConsultaManejo, type FilaManejo, type LinhaManejo } from "./manejo-reprodutivo";
import { EsqueletoTabela } from "../../../components/Esqueleto";

const FILAS = [
  { id: "liberadas", titulo: "Aptas", descricao: "Fêmeas com aptidão comprovada até hoje.", Icone: Venus },
  { id: "diagnostico", titulo: "Diagnóstico e reconfirmação", descricao: "Diagnósticos e reconfirmações pendentes, com a previsão registrada no acompanhamento.", Icone: Stethoscope },
  { id: "avaliacao", titulo: "Avaliação devida", descricao: "Aviso para avaliar o animal; idade e peso não determinam aptidão.", Icone: Stethoscope },
  { id: "agendamento", titulo: "Agendadas", descricao: "Avaliações de aptidão incluídas em visitas abertas.", Icone: ClipboardList },
  { id: "retorno", titulo: "Retornos de aptidão", descricao: "Retornos informados no exame, sem presumir resultado.", Icone: Stethoscope },
  { id: "aptidao", titulo: "Aptidão avaliada", descricao: "Aptidão para protocolos e tentativas, considerando o exame e as restrições vigentes.", Icone: Venus },
  { id: "pendencias", titulo: "Pendências de dados", descricao: "Evidências que precisam de conferência para aplicar as regras selecionadas.", Icone: ClipboardList },
] as const;
type LinhaComSitio = LinhaManejo & { sitio?: { id: number; nome: string } };
type DadosManejo = { propriedadeId: number | null; hoje: string; filas: Record<FilaManejo, LinhaComSitio[]>; falhas: string[] };
async function carregarFilasSitio(propriedadeId: number, hoje: string, ativo: () => boolean) {
  const [painel, snapshot, animais, categorias, aptidao] = await Promise.all([
    consultarMatrizesManejo(propriedadeId),
    consultarIndicadores({ propriedadeId, inicio: hoje, fim: hoje, corte: hoje, deslocamentoTeDias: 7 }),
    carregarAnimaisManejo(propriedadeId, ativo),
    listarCategorias(),
    consultarManejoAptidao(propriedadeId, hoje),
  ]);
  if (!snapshot.acompanhamento) throw new Error("A consulta não trouxe a fila de manejo. Tente novamente ou consulte os animais e ciclos.");
  return incorporarAptidaoManejo(montarFilasManejo(painel, snapshot.acompanhamento, animais, hoje, categorias.itens), aptidao.itens, animais, hoje);
}
/** Todos os sítios: as filas de cada sítio ativo, juntas e com o sítio de cada animal. */
async function carregarFilasConsolidadas(hoje: string, ativo: () => boolean) {
  const sitios = (await listarPropriedades()).filter(p => p.ativo !== false).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
  const respostas = await Promise.allSettled(sitios.map(s => carregarFilasSitio(s.id, hoje, ativo)));
  const filas = {} as Record<FilaManejo, LinhaComSitio[]>;
  respostas.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const sitio = { id: sitios[i].id, nome: sitios[i].apelido || sitios[i].nome };
    for (const [fila, linhas] of Object.entries(r.value) as [FilaManejo, LinhaManejo[]][]) filas[fila] = [...(filas[fila] ?? []), ...linhas.map(l => ({ ...l, sitio }))];
  });
  if (sitios.length && respostas.every(r => r.status === "rejected")) throw (respostas[0] as PromiseRejectedResult).reason;
  return { filas, falhas: respostas.flatMap((r, i) => r.status === "rejected" ? [sitios[i].apelido || sitios[i].nome] : []) };
}
const CATALOGO_COLUNAS_MANEJO: CatalogoColunas = {
  tabela: "reproducao.manejo", nome: "Reprodução › Filas de manejo", fixa: "animal", automaticasFim: ["acao"], contextuais: ["sitio"],
  padrao: ["animal", "lote", "data", "situacao", "situacaoReprodutiva", "aptidao", "motivo"],
  grupos: { animal: "Identificação", aptidao: "Identificação", sitio: "Localização", lote: "Localização", data: "Reprodução", situacao: "Reprodução", situacaoReprodutiva: "Reprodução", motivo: "Reprodução" },
};

export function ManejoReprodutivo({ propriedadeId, podeLancar, onRegistrarEvento, recarregarToken = 0 }: {
  /** null = Todos os sítios (consulta, sem lançamento). */
  propriedadeId?: number | null; podeLancar: boolean; onRegistrarEvento?: () => void; onConsultarHistorico?: () => void; recarregarToken?: number;
}) {
  const [detalhe, setDetalhe] = useState<LinhaComSitio | null>(null);
  const [consulta, setConsulta] = useState(lerConsultaManejo);
  const [dados, setDados] = useState<DadosManejo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const hoje = getHojeISO();
  useEffect(() => {
    const atualizar = () => setConsulta(lerConsultaManejo());
    window.addEventListener("popstate", atualizar);
    return () => window.removeEventListener("popstate", atualizar);
  }, []);
  useEffect(() => {
    let ativo = true;
    setDados(null); setErro(null); setCarregando(true);
    const sitio = propriedadeId ?? null;
    void (sitio == null ? carregarFilasConsolidadas(hoje, () => ativo) : carregarFilasSitio(sitio, hoje, () => ativo).then(filas => ({ filas, falhas: [] as string[] })))
      .then(({ filas, falhas }) => { if (ativo) setDados({ propriedadeId: sitio, hoje, filas, falhas }); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar o manejo."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [propriedadeId, hoje, tentativa, recarregarToken]);
  const consolidado = propriedadeId == null;
  const visivel = dados && dados.propriedadeId === (propriedadeId ?? null) && dados.hoje === hoje ? dados : null;
  const filas = visivel?.filas;
  const filtradas = Object.fromEntries(FILAS.map(f => [f.id, filtrarManejo(filas?.[f.id] ?? [], consulta)])) as Record<FilaManejo, LinhaManejo[]>;
  const atual = FILAS.find(f => f.id === consulta.fila);
  const unicas = (itens: LinhaManejo[]) => [...new Map([...itens].reverse().map(a => [a.animalId, a])).values()];
  const todas = unicas(Object.values(filtradas).flat());
  const linhas = consulta.fila === "todas" ? filtrarManejo(todas, consulta)
    : consulta.fila === "manejo" ? filtrarManejo(unicas([...filtradas.liberadas, ...filtradas.diagnostico, ...filtradas.avaliacao, ...filtradas.agendamento, ...filtradas.retorno]), consulta)
    : filtradas[consulta.fila];
  const porAnimal = new Map<string, (typeof FILAS)[number][]>();
  for (const fila of FILAS) {
    for (const linha of filas?.[fila.id] ?? []) {
      const lista = porAnimal.get(linha.animalId) ?? [];
      if (!lista.includes(fila)) lista.push(fila);
      porAnimal.set(linha.animalId, lista);
    }
  }
  const filasDe = (id: string) => porAnimal.get(id) ?? [];
  const filaDe = (id: string) => filasDe(id).find(f => f.id === consulta.fila)?.id ?? filasDe(id)[0]?.id;
  const rotuloAptidao = (a: LinhaManejo) => a.aptidaoClinica === "APTA" ? "Apta" : a.aptidaoClinica === "NAO_APTA" ? "Não apta" : "Pendente de avaliação";
  const prazo = (a: LinhaManejo) => a.data && a.data > hoje ? `Prevista para ${formatBRDateISO(a.data)}` : a.dias === null ? "Prazo não informado" : `${a.dias} dias ${descricaoData(a)}`;
  const rotuloSituacao = (a: LinhaManejo) => ({ VAZIA: "Vazia", GESTANTE: "Gestante", AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico" }[a.situacaoReprodutiva ?? ""] ?? "Desconhecida");
  const descricaoData = (a: LinhaManejo) => filaDe(a.animalId) === "diagnostico" ? a.demandasAcompanhamento?.length ? "desde a previsão" : "desde a tentativa" : filaDe(a.animalId) === "liberadas" ? "sem serviço" : "desde a referência";
  const detalhesDiagnostico = (a: LinhaManejo) => a.demandasAcompanhamento?.length ? <ul className="space-y-1 text-sm">{a.demandasAcompanhamento.map(d => <li key={d.id}>{d.finalidade === "RECONFIRMACAO" ? "Reconfirmação" : "Diagnóstico"} · ocorrência {d.ocorrencia} · {d.previstaPara ? `Previsão: ${formatBRDateISO(d.previstaPara)}` : "Previsão não definida"}{d.pendencias.length > 0 && <span> · {d.pendencias.map(descreverMotivo).join("; ")}</span>}</li>)}</ul> : null;
  /** Só o que a linha ainda não diz: o próximo acompanhamento em outra data e as pendências. */
  const proximoAcompanhamento = (a: LinhaManejo) => {
    const demandas = a.demandasAcompanhamento ?? [];
    const proxima = demandas.find(d => d.previstaPara && d.previstaPara.slice(0, 10) !== a.data?.slice(0, 10));
    const pendencias = [...new Set(demandas.flatMap(d => d.pendencias).map(descreverMotivo))];
    if (!proxima && !pendencias.length) return "—";
    return <div className="space-y-1 text-sm">{proxima && <div>{proxima.finalidade === "RECONFIRMACAO" ? "Reconfirmação" : "Diagnóstico"} em {formatBRDateISO(proxima.previstaPara!)}</div>}{pendencias.map(p => <div key={p}>{p}</div>)}</div>;
  };
  const paginas = Math.max(1, Math.ceil(linhas.length / consulta.tamanho));
  const pagina = Math.min(consulta.pagina, paginas);
  const lotes = [...new Map(Object.values(filas ?? {}).flat().flatMap(a => a.lote ? [[a.lote.id, a.lote] as const] : [])).values()].sort((a,b) => a.nome.localeCompare(b.nome, "pt-BR"));
  function mudar(patch: Partial<ConsultaManejo>) {
    const proxima = { ...consulta, ...patch, pagina: patch.pagina ?? 1 };
    const url = new URL(window.location.href);
    for (const [chave, valor] of Object.entries({ fila: proxima.fila, q: proxima.busca, lote: proxima.lote, ordem: proxima.ordem, pagina: proxima.pagina, porPagina: proxima.tamanho })) {
      if (valor === "") url.searchParams.delete(chave); else url.searchParams.set(chave, String(valor));
    }
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsulta(proxima);
  }
    const edicaoFiltros = useRascunhoConsulta({fila:consulta.fila,busca:consulta.busca,lote:consulta.lote,ordem:consulta.ordem},{fila:"manejo" as ConsultaManejo["fila"],busca:"",lote:"",ordem:"maior-espera" as ConsultaManejo["ordem"]},v=>mudar(v));
  const campos: CampoConsulta[] = [
    {chave:"situacao",naBarra:true,ativo:consulta.fila!=="manejo",limpar:()=>edicaoFiltros.editar("fila","manejo"),conteudo:<CampoFiltro rotulo="Situação"><SelectCampo aria-label="Filtrar situação do manejo" value={edicaoFiltros.rascunho.fila} onValueChange={v=>edicaoFiltros.editar("fila",v as ConsultaManejo["fila"])}><option value="manejo">Manejo: avaliações e serviços</option><option value="todas">Todas as filas</option>{FILAS.map(f=><option key={f.id} value={f.id}>{f.titulo}</option>)}</SelectCampo></CampoFiltro>},
    {chave:"animal", naBarra: true,ativo:!!consulta.busca,limpar:()=>edicaoFiltros.editar("busca",""),conteudo:<CampoFiltro rotulo="Animal"><Input className={classeInput} aria-label="Buscar animal no filtro" value={edicaoFiltros.rascunho.busca} onChange={e=>edicaoFiltros.editar("busca",e.target.value)}/></CampoFiltro>},
    {chave:"lote",ativo:!!consulta.lote,limpar:()=>edicaoFiltros.editar("lote",""),conteudo:<CampoFiltro rotulo="Lote"><SelectCampo aria-label="Filtrar lote" value={edicaoFiltros.rascunho.lote} onValueChange={v=>edicaoFiltros.editar("lote",v)}><option value="">Todos os lotes</option><option value="sem-lote">Sem lote informado</option>{consulta.lote && consulta.lote!=="sem-lote" && !lotes.some(l=>l.id===consulta.lote) && <option value={consulta.lote}>Lote selecionado sem animais nesta consulta</option>}{lotes.map(l=><option key={l.id} value={l.id}>{l.nome}</option>)}</SelectCampo></CampoFiltro>},
    {chave:"ordem",colunas:[],ativo:consulta.ordem!=="maior-espera",limpar:()=>edicaoFiltros.editar("ordem","maior-espera"),conteudo:<CampoFiltro rotulo="Ordenar por"><SelectCampo aria-label="Ordenar animais" value={edicaoFiltros.rascunho.ordem} onValueChange={v=>edicaoFiltros.editar("ordem",v as ConsultaManejo["ordem"])}><option value="maior-espera">Maior espera</option><option value="menor-espera">Menor espera</option><option value="animal">Identificação do animal · A–Z</option><option value="animal-desc">Identificação do animal · Z–A</option></SelectCampo></CampoFiltro>},
  ];
  const ordenacao: ControleOrdenacao = { campo: consulta.ordem.startsWith("animal") ? "animal" : "espera", direcao: consulta.ordem === "menor-espera" || consulta.ordem === "animal" ? "asc" : "desc", campos: [{chave:"espera",rotulo:"Espera",tipo:"numero"},{chave:"animal",rotulo:"Animal",tipo:"texto"}], mudar: v=>mudar({ordem:v.campo==="animal"?(v.direcao==="asc"?"animal":"animal-desc"):(v.direcao==="asc"?"menor-espera":"maior-espera")}), restaurar:()=>mudar({ordem:"maior-espera"}) };
  const colunasTodas: ColunaTabela<LinhaComSitio>[] = [
      { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 160, celula: (a: LinhaComSitio) => <IdentificacaoReproducao id={a.animalId} brinco={a.brinco} nome={a.nome} sitio={a.sitio?.id ?? propriedadeId ?? undefined}/> },
      ...(consolidado ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 120, celula: (a: LinhaComSitio) => a.sitio?.nome ?? "—" }] : []),
      { chave: "lote", titulo: "Lote", larguraMinima: 110, celula: a => a.lote?.nome ?? "Não informado" },
      { chave: "data", titulo: "Data de referência", celula: a => a.data ? <div>{formatBRDateISO(a.data)}<p className="text-sm text-muted-foreground">{prazo(a)}</p></div> : "Não comprovada" },
      { chave: "situacao", titulo: "Fila de manejo", celula: a => <div><span>{filasDe(a.animalId)[0]?.titulo ?? "Conferência necessária"}</span>{filasDe(a.animalId).length > 1 && <span className="block text-sm text-muted-foreground">+{filasDe(a.animalId).length - 1} acompanhamentos</span>}</div> },
      { chave: "situacaoReprodutiva", titulo: "Situação reprodutiva", celula: a => rotuloSituacao(a) },
      { chave: "aptidao", titulo: "Aptidão", celula: a => rotuloAptidao(a) },
      { chave: "motivo", titulo: "Acompanhamento e pendências", larguraMinima: 240, celula: a => filaDe(a.animalId) === "pendencias" ? <ul className="space-y-1 text-sm">{a.motivos.map(m => <li key={m}>{descreverMotivo(m)}</li>)}</ul> : proximoAcompanhamento(a) },
      { chave: "acao", titulo: "Ação", acoes: true, celula: (a: LinhaComSitio) => <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setDetalhe(a)}>Ver acompanhamento</Button><LinkReproducao botao sitio={a.sitio?.id ?? propriedadeId ?? undefined} href={`/pecuaria/rebanho/animais/${a.animalId}#reproducao`}>Abrir ficha</LinkReproducao>{a.visitas?.map(v => <LinkReproducao key={v.id} botao sitio={a.sitio?.id ?? propriedadeId ?? undefined} href={`/pecuaria/visitas/${v.id}`}>{v.nome}</LinkReproducao>)}</div> },
  ];
  const { colunas: colunasManejo, botao: botaoColunas, autoria: autoriaColunas } = useColunasConfiguradas(CATALOGO_COLUNAS_MANEJO, colunasTodas);
  return <section className="manejo-v4 space-y-5" aria-label="Manejo reprodutivo">
    <ErrorBox erro={erro}/>
    {visivel && visivel.falhas.length > 0 && <ErrorBox erro={`Não foi possível consultar: ${visivel.falhas.join(", ")}.`}/>}
    {erro && <Button variant="outline" onClick={() => setTentativa(v => v + 1)}>Tentar novamente</Button>}
    {visivel && filtradas.pendencias.length > 0 && <aside className="reproducao-pendencias"><TriangleAlert aria-hidden size={20}/><div><strong>{filtradas.pendencias.length} animais com pendências de dados</strong></div><Button variant="outline" onClick={() => mudar({ fila: "pendencias" })}>Revisar pendências</Button></aside>}

    <Panel className="overflow-hidden">
      <header>

        <BarraConsulta ordenacao={ordenacao} campos={campos} edicaoFiltros={edicaoFiltros} acao={onRegistrarEvento && podeLancar && !consolidado ? <Button onClick={onRegistrarEvento}><Plus size={18}/>Registrar evento</Button> : undefined} criterios={[...(consulta.fila!=="manejo"?[{id:"fila",rotulo:atual?.titulo??"Todas as filas",limpar:()=>mudar({fila:"manejo"})}]:[]),...(consulta.lote?[{id:"lote",rotulo:`Lote: ${lotes.find(l=>l.id===consulta.lote)?.nome??"Sem lote informado"}`,limpar:()=>mudar({lote:""})}]:[]),...(consulta.ordem!=="maior-espera"?[{id:"ordem",rotulo:`Ordenação: ${consulta.ordem.startsWith("animal")?`Identificação (${consulta.ordem==="animal"?"A–Z":"Z–A"})`:"Menor espera"}`,limpar:()=>mudar({ordem:"maior-espera"})}]:[])]}><label className="fin-filtro-busca relative"><Search aria-hidden size={18} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground"/><Input aria-label="Buscar animal" placeholder="Buscar animal" className={`${classeInput} pl-10`} value={consulta.busca} onChange={e=>mudar({busca:e.target.value})}/></label><label className="min-w-56 text-sm">Fila de manejo<SelectCampo aria-label="Fila de manejo" value={consulta.fila} onValueChange={v => mudar({ fila: v as ConsultaManejo["fila"] })}><option value="manejo">Avaliações e serviços</option><option value="todas">Todas as filas</option>{FILAS.map(f => <option key={f.id} value={f.id}>{f.titulo}</option>)}</SelectCampo></label>{botaoColunas}</BarraConsulta>
      </header>
      {carregando && <EsqueletoTabela label="Carregando filas de manejo" className="p-5" />}
      {visivel && <>
        <div className="repro-consulta-titulo"><div><h2>Filas de manejo <span>{linhas.length} animais</span></h2>{atual?.descricao && <p>{atual.descricao}</p>}{autoriaColunas && <p className="manejo-autoria-colunas">{autoriaColunas}</p>}</div></div>
        <TabelaFinanceira icone={IconeVaca} filtrosColunas={filtrosDasColunas(campos,edicaoFiltros)} rotulo={atual?.titulo ?? "Animais e acompanhamentos"} itens={linhas.slice((pagina - 1) * consulta.tamanho, pagina * consulta.tamanho)} chaveDe={a => a.animalId} onAbrir={setDetalhe} colunas={colunasManejo}/>
        <div className="flex flex-wrap items-center justify-end border-t border-border px-4 pt-3"><label className="text-sm">Animais por página <SelectCampo className="ml-2" aria-label="Animais por página" value={String(consulta.tamanho)} onValueChange={v => mudar({ tamanho: Number(v) })}>{[4,10,25,50].map(n => <option key={n} value={n}>{n} por página</option>)}</SelectCampo></label></div>
        <Paginacao paginaAtual={pagina} totalPaginas={paginas} totalItens={linhas.length} itensPorPagina={consulta.tamanho} onPaginaChange={pagina => mudar({ pagina })} rotulo="animais" idSelect="pagina-manejo"/>
      </>}
    </Panel>
    {detalhe && <PainelCadastro icon={ClipboardList} aberto titulo={`Acompanhamento · ${detalhe.brinco}`} onFechar={() => setDetalhe(null)}><div className="grid gap-4"><p>{filasDe(detalhe.animalId).map(f => f.titulo).join(" · ")}</p><p>{detalhe.data ? formatBRDateISO(detalhe.data) : "Data não comprovada"} · {prazo(detalhe)}</p>{detalhesDiagnostico(detalhe)}{detalhe.motivos.length > 0 && <ul className="list-inside list-disc">{detalhe.motivos.map(m => <li key={m}>{descreverMotivo(m)}</li>)}</ul>}<LinkReproducao botao sitio={(detalhe as LinhaComSitio).sitio?.id ?? propriedadeId ?? undefined} href={`/pecuaria/rebanho/animais/${detalhe.animalId}#reproducao`}>Abrir ficha do animal</LinkReproducao></div></PainelCadastro>}
  </section>;
}
