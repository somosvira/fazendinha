import { LembretesAutomaticos } from "./LembretesAutomaticos";
import { Button } from "../../../components/ui/button";
import { listarPropriedades } from "../../../api/propriedades";
import { LinkReproducao } from "./ConsultaReproducaoUI";
import { useFiltrosTabelaLocal } from "@/financeiro/useFiltrosTabelaLocal";
import { BuscaLista } from "@/components/BuscaLista";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { ordenarColecao, type ControleOrdenacao, type DefinicaoOrdenacao, type DirecaoOrdenacao } from "@/financeiro/OrdenarConsulta";
import { getHojeISO as hoje } from "../../../lib/hoje";
import { horarioIatf } from "./CampoDataIatf";
import { useEffect, useState } from "react";
import { dataBR, Empty, ErrorBox, Panel, Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import {
  DateRangePicker,
  dateFromIso,
  isoDate,
} from "../../../components/DateRangePicker";
import { Paginacao } from "../ui";
import { obterSugestoesVisita, type SugestoesVisita } from "./visitas-api";
import { dataValida } from "./periodo-consulta";
import { navegarPara } from "../../../router";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { AgendaMensal } from "../../../components/AgendaMensal";
import type { VisaoAgenda } from "../../../components/ControleVisaoAgenda";
import { agruparManejos, dataDoRetorno, destinoRetorno, filtrarPorManejo, lerFiltroManejo, ModalManejo, opcoesFiltroManejo, ORIGENS_AGENDA as origens, SITUACOES_AGENDA as situacoes, type RetornoAgenda } from "./agenda-reprodutiva";
function lerCampoOrdenacaoLista(p: URLSearchParams) {
  const campo = p.get("agendaCampo");
  return campo && ["animal", "acao", "sitio", "situacao"].includes(campo) ? campo : "data";
}

export function AcompanhamentoReprodutivo({
  atualizacao,
  propriedadeId,
  podeLancar = true,
}: {
  atualizacao: unknown;
  propriedadeId?: number;
  podeLancar?: boolean;
}) {
  const [diaAgenda, setDiaAgenda] = useState(() => new URLSearchParams(window.location.search).get("agendaDia") ?? "");
  // A Agenda abre no calendário do mês; a lista segue disponível para filtrar, ordenar e paginar.
  const [visaoAgenda, setVisaoAgenda] = useState<VisaoAgenda>(() => new URLSearchParams(window.location.search).get("agendaVisao") === "lista" ? "lista" : "calendario");
  const [mesAgenda, setMesAgenda] = useState(() => new URLSearchParams(window.location.search).get("agendaMes") || hoje().slice(0, 7));
  const [grupoAberto, setGrupoAberto] = useState<string | null>(null);
  // Filtros rápidos por tipo de manejo (início, meio e fim do protocolo, diagnóstico, parto) e atraso.
  const [manejos, setManejos] = useState(() => lerFiltroManejo(new URLSearchParams(window.location.search).get("agendaManejo")));
  // Todos os sítios: os retornos vêm de todos os sítios; o nome identifica cada linha.
  const consolidado = propriedadeId == null;
  const [nomesSitios, setNomesSitios] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    if (!consolidado) return;
    let ativo = true;
    void listarPropriedades().then(lista => { if (ativo) setNomesSitios(new Map(lista.map(p => [p.id, p.apelido || p.nome]))); }).catch(() => undefined);
    return () => { ativo = false; };
  }, [consolidado]);
  const [dados, setDados] = useState<SugestoesVisita | null>(null),
    [erro, setErro] = useState<string | null>(null),
    [carregando, setCarregando] = useState(true);
  const [inicio, setInicio] = useState(
      () =>
        new URLSearchParams(window.location.search).get("agendaInicio") ?? "",
    ),
    [fim, setFim] = useState(
      () => new URLSearchParams(window.location.search).get("agendaFim") ?? "",
    );
  const [campoLista, setCampoLista] = useState(() => lerCampoOrdenacaoLista(new URLSearchParams(window.location.search)));
  const [direcaoLista, setDirecaoLista] = useState<DirecaoOrdenacao>(() => new URLSearchParams(window.location.search).get("agendaDirecao") === "desc" ? "desc" : "asc");
  const [crescente, setCrescente] = useState(
      () =>
        new URLSearchParams(window.location.search).get("agendaOrdem") !==
        "desc",
    ),
    [pagina, setPagina] = useState(() =>
      Math.max(
        1,
        Math.floor(
          Number(
            new URLSearchParams(window.location.search).get("agendaPagina"),
          ) || 1,
        ),
      ),
    ),
    [revisao, setRevisao] = useState(0);
  useEffect(() => {
    let vigente = true;
    setDados(null);
    setErro(null);
    setCarregando(true);
    obterSugestoesVisita(hoje(), {}, propriedadeId)
      .then((d) => {
        if (vigente) setDados(d);
      })
      .catch((e) => {
        if (vigente) setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (vigente) setCarregando(false);
      });
    return () => {
      vigente = false;
    };
  }, [atualizacao, propriedadeId, revisao]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    ["agendaInicio", "agendaFim", "agendaOrdem", "agendaPagina", "agendaDia", "agendaVisao", "agendaMes", "agendaManejo", "agendaCampo", "agendaDirecao"].forEach((k) =>
      p.delete(k),
    );
    if (visaoAgenda === "lista") p.set("agendaVisao", "lista");
    if (manejos.length) p.set("agendaManejo", manejos.join(","));
    if (mesAgenda !== hoje().slice(0, 7)) p.set("agendaMes", mesAgenda);
    if (diaAgenda) p.set("agendaDia", diaAgenda);
    if (!crescente) p.set("agendaOrdem", "desc");
    if (campoLista !== "data" && (campoLista !== "sitio" || consolidado)) {
      p.set("agendaCampo", campoLista);
      p.set("agendaDirecao", direcaoLista);
    }
    if (pagina > 1) p.set("agendaPagina", String(pagina));
    if (inicio) p.set("agendaInicio", inicio);
    if (fim) p.set("agendaFim", fim);
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}?${p}${window.location.hash}`,
    );
  }, [inicio, fim, crescente, pagina, diaAgenda, visaoAgenda, mesAgenda, manejos, campoLista, direcaoLista, consolidado]);
  useEffect(() => {
    const restaurar = () => {
      const p = new URLSearchParams(window.location.search);
      setDiaAgenda(p.get("agendaDia") ?? "");
      setVisaoAgenda(p.get("agendaVisao") === "lista" ? "lista" : "calendario");
      setMesAgenda(p.get("agendaMes") || hoje().slice(0, 7));
      setManejos(lerFiltroManejo(p.get("agendaManejo")));
      setInicio(p.get("agendaInicio") ?? "");
      setFim(p.get("agendaFim") ?? "");
      setPagina(Math.max(1, Math.floor(Number(p.get("agendaPagina")) || 1)));
      setCrescente(p.get("agendaOrdem") !== "desc");
      setCampoLista(lerCampoOrdenacaoLista(p));
      setDirecaoLista(p.get("agendaDirecao") === "desc" ? "desc" : "asc");
    };
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  const animais = dados
    ? Array.isArray(dados.animais)
      ? dados.animais
      : dados.animais.animais
    : [];
  const invalido =
    (!!inicio && !dataValida(inicio)) ||
    (!!fim && !dataValida(fim)) ||
    (!!inicio && !!fim && inicio > fim);
  const referenciaRetorno = dataDoRetorno;
  const [busca,setBusca] = useState("");
  const consulta = useFiltrosTabelaLocal<RetornoAgenda>([
    {chave:"animal", naBarra: true,rotulo:"Animal",tipo:"texto",obter:r=>{const a=animais.find(a=>a.animalId===r.animalId);return `${a?.brinco??""} ${a?.nome??""}`;}},
    {chave:"origem",rotulo:"Origem",tipo:"opcoes",obter:r=>r.origem,opcoes:Object.entries(origens).map(([valor,texto])=>({valor,texto}))},
    {chave:"situacao",rotulo:"Situação",tipo:"opcoes",obter:r=>r.status,opcoes:Object.entries(situacoes).map(([valor,texto])=>({valor,texto}))},
  ],()=>setPagina(1));
  const retornosConsulta = consulta.filtrar(dados?.retornos ?? []).filter(r=>{const a=animais.find(a=>a.animalId===r.animalId);return `${a?.brinco??""} ${a?.nome??""}`.toLocaleLowerCase("pt-BR").includes(busca.toLocaleLowerCase("pt-BR"));})
    .filter(
      (r) =>
        !invalido &&
        (r.status === "PREVISAO_PENDENTE" ||
          !r.data ||
          ((!inicio || referenciaRetorno(r)!.slice(0, 10) >= inicio) &&
            (!fim || referenciaRetorno(r)!.slice(0, 10) <= fim))),
    )
    .sort((a, b) => {
      const da = referenciaRetorno(a), db = referenciaRetorno(b);
      if (!da && db) return 1;
      if (da && !db) return -1;
      return (
        (da && db ? (crescente ? 1 : -1) * da.localeCompare(db) : 0) ||
        `${a.animalId}:${a.origemId}`.localeCompare(
          `${b.animalId}:${b.origemId}`,
        )
      );
    });
  const retornosPeriodo = filtrarPorManejo(retornosConsulta, manejos);
  // A contagem de cada filtro considera o mês à vista e os demais recortes, mas não o próprio filtro de manejo.
  const gruposDoMes = agruparManejos(retornosConsulta).filter(g => g.evento.data.startsWith(mesAgenda));
  const gruposAgenda = agruparManejos(retornosPeriodo);
  const eventosAgenda = gruposAgenda.map(g => g.evento);
  const grupo = grupoAberto ? gruposAgenda.find(g => g.evento.id === grupoAberto) : undefined;
  const mudarManejos = (valores: string[]) => { setManejos(valores); setPagina(1); };
  const animaisPorId = new Map(animais.map(a => [a.animalId, a]));
  const camposOrdenacao: DefinicaoOrdenacao<RetornoAgenda>[] = [
    { chave: "data", rotulo: "Data prevista", tipo: "data", obter: referenciaRetorno },
    { chave: "animal", rotulo: "Animal", tipo: "texto", obter: r => animaisPorId.get(r.animalId)?.brinco },
    { chave: "acao", rotulo: "Acompanhamento", tipo: "texto", obter: r => origens[r.origem] ?? "Acompanhamento" },
    ...(consolidado ? [{ chave: "sitio", rotulo: "Sítio", tipo: "texto" as const, obter: (r: RetornoAgenda) => nomesSitios.get(r.propriedadeId) }] : []),
    { chave: "situacao", rotulo: "Situação", tipo: "texto", obter: r => situacoes[r.status] ?? "A conferir" },
  ];
  const campo = camposOrdenacao.some(c => c.chave === campoLista) ? campoLista : "data";
  const ordenacao: ControleOrdenacao = {
    campo, direcao: campo === "data" ? (crescente ? "asc" : "desc") : direcaoLista, campos: camposOrdenacao,
    mudar: v => {
      setCampoLista(v.campo);
      if (v.campo === "data") setCrescente(v.direcao === "asc");
      else setDirecaoLista(v.direcao);
      setPagina(1);
    },
    restaurar: () => { setCampoLista("data"); setCrescente(true); setPagina(1); },
  };
  const retornosDoDia = diaAgenda ? retornosPeriodo.filter(r => referenciaRetorno(r)?.slice(0, 10) === diaAgenda) : retornosPeriodo;
  // O calendário conserva a sequência dos grupos; a ordem escolhida afeta somente a lista.
  const retornos = campo === "data" ? retornosDoDia : ordenarColecao(retornosDoDia, camposOrdenacao, ordenacao);
  const totalLista = retornos.length;
  const totalPaginas = Math.max(1, Math.ceil(totalLista / 10)),
    atual = Math.min(pagina, totalPaginas);
  function destino(r: RetornoAgenda) {
    const retorno = new URL(window.location.href);
    for (const [chave, valor] of Object.entries({ agendaInicio: inicio, agendaFim: fim, agendaOrdem: crescente ? "" : "desc", agendaPagina: pagina > 1 ? String(pagina) : "" })) valor ? retorno.searchParams.set(chave, valor) : retorno.searchParams.delete(chave);
    return destinoRetorno(r, { propriedadeId, podeLancar, voltar: retorno.pathname + retorno.search + retorno.hash });
  }
  return (
    <Panel className="repro-agenda-superficie">

      <div className="p-4 space-y-4 max-sm:p-3 max-sm:space-y-3">

        <BarraConsulta ordenacao={visaoAgenda === "lista" ? ordenacao : undefined} campos={consulta.campos} edicaoFiltros={consulta.edicao} criterios={consulta.criterios}>
          <BuscaLista rotulo="Buscar animal na agenda" placeholder="Brinco ou nome" valor={busca} onChange={v=>{setBusca(v);setPagina(1);}}/>
          <DateRangePicker
            value={{
              start: dataValida(inicio) ? dateFromIso(inicio) : null,
              end: dataValida(fim) ? dateFromIso(fim) : null,
            }}
            triggerAriaLabel="Período da agenda"
            triggerLabel={!inicio && !fim ? "Todos os retornos" : undefined}
            onChange={(r) => {
              setInicio(r.start ? isoDate(r.start) : "");
              setFim(r.end ? isoDate(r.end) : "");
              setPagina(1);
            }}
          />
          {visaoAgenda === "calendario" && <Button
            variant="outline"
            onClick={() => {
              setCrescente((v) => !v);
              setPagina(1);
            }}
          >
            Data {crescente ? "crescente" : "decrescente"}
          </Button>}
          {(inicio || fim) && (
            <Button
              variant="outline"
              onClick={() => {
                setInicio("");
                setFim("");
                setPagina(1);
              }}
            >
              Limpar período
            </Button>
          )}
        </BarraConsulta>
        <ErrorBox
          erro={
            erro ??
            (invalido
              ? "Informe datas válidas e início anterior ou igual ao fim."
              : null)
          }
        />
        {erro && (
          <Button variant="outline" onClick={() => setRevisao((v) => v + 1)}>
            Tentar novamente
          </Button>
        )}
        {carregando && <EsqueletoTabela label="Carregando acompanhamento" />}
        {!carregando && !erro && dados && (
          <>
            {propriedadeId != null && <LembretesAutomaticos propriedadeId={propriedadeId} data={diaAgenda || hoje()} />}
            <div className="repro-consulta-titulo"><div><h2>Próximas atividades</h2></div></div>
            <div className="repro-agenda-mensal"><AgendaMensal mes={mesAgenda} onChangeMes={setMesAgenda} eventos={eventosAgenda}
              onAbrir={evento => setGrupoAberto(evento.id)} substantivo={["atividade", "atividades"]} vazio="Nenhuma atividade neste mês."
              filtros={{ rotulo: "Filtrar por manejo", opcoes: opcoesFiltroManejo(visaoAgenda === "calendario" ? gruposDoMes : undefined), selecionados: manejos, onChange: mudarManejos }}
              rotuloRegiao="Calendário da agenda reprodutiva" visao={visaoAgenda} onChangeVisao={v => { setVisaoAgenda(v); setPagina(1); }}
              lista={<section aria-label="Lista de próximas atividades" className="min-w-0 max-sm:-mx-3">
            {diaAgenda && <div className="mb-4 flex flex-wrap items-center gap-3"><strong>{dataBR(diaAgenda)}</strong><Button variant="outline" onClick={() => { setDiaAgenda(""); setPagina(1); }}>Ver todos os dias</Button></div>}
            {<TabelaFinanceira icone={ICONES_TABELA.agenda} ordenacao={ordenacao} filtrosColunas={consulta.colunas}
              rotulo="Agenda reprodutiva"
              itens={retornos.slice((atual - 1) * 10, atual * 10)}
              chaveDe={(r) => `${r.animalId}:${r.origem}:${r.demandaId ?? r.origemId ?? r.data}`}
              colunas={[
                {
                  chave: "data",
                  titulo: "Data prevista",
                  resumo: true,
                  larguraMinima: 150,
                  celula: (r) =>
                    r.status === "PREVISAO_PENDENTE"
                      ? "Previsão a definir"
                      : r.data
                        ? r.origem === "TAREFA_IATF"
                          ? horarioIatf(r.data, r.precisaoTemporal)
                          : dataBR(r.data)
                        : "Sem data informada",
                },
                {
                  chave: "animal",
                  titulo: "Animal",
                  principal: true,
                  larguraMinima: 120,
                  celula: (r) =>
                    animais.find((a) => a.animalId === r.animalId)?.brinco ??
                    "Animal não identificado",
                },
                {
                  chave: "acao",
                  titulo: "Acompanhamento",
                  resumo: true,
                  larguraFlexivel: true,
                  celula: (r) => origens[r.origem] ?? "Acompanhamento",
                },
                ...(consolidado ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 120, celula: (r: RetornoAgenda) => nomesSitios.get(r.propriedadeId) ?? "—" }] : []),
                {
                  chave: "situacao",
                  titulo: "Situação",
                  noTitulo: true,
                  larguraMinima: 160,
                  celula: (r) => (
                    <Pill tone={r.status === "ATRASADO" ? "red" : "amber"}>
                      {situacoes[r.status] ?? "A conferir"}
                    </Pill>
                  ),
                },
                {
                  chave: "detalhe",
                  titulo: "Ação",
                  acoes: true,
                  larguraMinima: 130,
                  celula: (r) => (
                    <LinkReproducao botao href={destino(r)} sitio={propriedadeId ?? r.propriedadeId}>Ver ação</LinkReproducao>
                  ),
                },
              ]}
            />}
            {!retornos.length && (
              <Empty>
                Nenhuma atividade encontrada.
              </Empty>
            )}
            {totalLista > 0 && <Paginacao
              paginaAtual={atual}
              totalPaginas={totalPaginas}
              totalItens={totalLista}
              itensPorPagina={10}
              onPaginaChange={setPagina}
              rotulo="acompanhamentos"
              idSelect="pagina-agenda-reprodutiva"
            />}
            </section>} /></div>
            {grupo && <ModalManejo grupo={grupo} animais={animaisPorId} destino={destino} sitio={r => propriedadeId ?? r.propriedadeId}
              onFechar={() => setGrupoAberto(null)}
              rodape={<Button variant="outline" onClick={() => { setDiaAgenda(grupo.evento.data); setVisaoAgenda("lista"); setPagina(1); setGrupoAberto(null); }}>Ver o dia na lista</Button>} />}
          </>
        )}
        {podeLancar && (
          <Button variant="outline" onClick={() => navegarPara("/pecuaria/visitas")}>
            Preparar ou retomar visita
          </Button>
        )}
      </div>
    </Panel>
  );
}
