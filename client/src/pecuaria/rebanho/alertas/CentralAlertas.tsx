import { EsqueletoTabela } from "@/components/Esqueleto";
import { useConsultaCuidados } from "./useConsultaCuidados";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox, PageHeader, PaginaFinanceira, Panel, Paginacao } from "@/financeiro/financeiro-ui";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { BuscaLista } from "@/components/BuscaLista";
import { navegarPara } from "../../../router";
import { listarLotes } from "../api";
import { consultarAlertas, type ConsultaAlertas, type FiltrosAlertas, type DisposicaoAlertas } from "./api";
import { CuidadosAlertas } from "./CuidadosAlertas";
import { CoberturaAlertas } from "./ResumoAlertas";
import { EmptyState } from "@/components/EmptyState";
import { Bell, ClipboardList, ListChecks, Users } from "lucide-react";
import { IndicadorFinanceiro } from "@/financeiro/DashboardResumo";
import "@/financeiro/dashboard-grid.css";
import { filtrosDaUrl, urlConsulta, urlParticipantes, rotuloTipo, rotuloSituacao } from "./consulta";
export function CentralAlertas() {
  const historico = window.location.pathname.endsWith("/historico");
  // Mantém as contagens da consulta anterior enquanto a próxima carrega, sem piscar os rótulos.
  const contagens = useRef<ConsultaAlertas["cuidadosPorDisposicao"]>(undefined);
  const [filtros, setFiltros] = useState<FiltrosAlertas>(filtrosDaUrl);
  const [repetir, setRepetir] = useState(0);
  const { dados, erro, carregando } = useConsultaCuidados(filtros, repetir, consultarAlertas);
  const [lotes, setLotes] = useState<{ id: string; nome: string }[]>([]),
    [erroLotes, setErroLotes] = useState<string | null>(null);
  const aplicar = (f: FiltrosAlertas) => {
    setFiltros(f);
    const nova = urlConsulta(f, window.location.pathname);
    const atual = new URL(nova, window.location.origin);
    const visualAtual = new URLSearchParams(window.location.search).get(
      historico ? "visualHistoricoAlertas" : "visualCentralAlertas",
    );
    if (visualAtual) atual.searchParams.set(historico ? "visualHistoricoAlertas" : "visualCentralAlertas", visualAtual);
    window.history.replaceState(window.history.state, "", atual.pathname + atual.search);
  };
  const rascunho = useRascunhoConsulta(
    {
      loteId: filtros.loteId ?? "",
      situacao: filtros.situacao ?? "",
      produtor: filtros.produtor ?? "",
      tipo: filtros.tipo ?? "",
      disposicao: filtros.disposicao ?? (historico ? "HISTORICO" : "ATENCAO"),
    },
    { loteId: "", situacao: "", produtor: "", tipo: "", disposicao: historico ? "HISTORICO" : "ATENCAO" },
    (v) => aplicar({ ...filtros, ...v, disposicao: v.disposicao as DisposicaoAlertas, pagina: 1 }),
  );

  useEffect(() => {
    const restaurar = () => setFiltros(filtrosDaUrl());
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  useEffect(() => {
    let vigente = true;
    listarLotes()
      .then((v) => {
        if (vigente) setLotes(v);
      })
      .catch(() => {
        if (vigente) setErroLotes("Não foi possível carregar os lotes.");
      });
    return () => {
      vigente = false;
    };
  }, []);
  const limpar = () =>
    aplicar({
      propriedadeId: filtros.propriedadeId,
      disposicao: historico ? "HISTORICO" : "ATENCAO",
      pagina: 1,
      tamanho: 20,
    });
  const criterios = [
    ...(filtros.regraId
      ? [{ id: "regra", rotulo: "Regra selecionada", limpar: () => aplicar({ ...filtros, regraId: "", pagina: 1 }) }]
      : []),
    ...(filtros.programacaoId
      ? [
          {
            id: "programacao",
            rotulo: "Programação selecionada",
            limpar: () => aplicar({ ...filtros, programacaoId: "", pagina: 1 }),
          },
        ]
      : []),
    ...(!historico && filtros.disposicao && filtros.disposicao !== "ATENCAO"
      ? [
          {
            id: "disposicao",
            rotulo: filtros.disposicao === "PROXIMOS" ? "Próximos" : "Programados / adiados",
            limpar: () => aplicar({ ...filtros, disposicao: "ATENCAO", pagina: 1 }),
          },
        ]
      : []),
    ...(filtros.produtor
      ? [
          {
            id: "produtor",
            rotulo: filtros.produtor === "reproducao" ? "Reprodução" : "Sanidade",
            limpar: () => aplicar({ ...filtros, produtor: "", pagina: 1 }),
          },
        ]
      : []),
    ...(filtros.tipo
      ? [
          {
            id: "tipo",
            rotulo: rotuloTipo(filtros.tipo, filtros.produtor),
            limpar: () => aplicar({ ...filtros, tipo: "", pagina: 1 }),
          },
        ]
      : []),
    ...(filtros.loteId
      ? [
          {
            id: "lote",
            rotulo: lotes.find((l) => l.id === filtros.loteId)?.nome ?? "Lote selecionado",
            limpar: () => aplicar({ ...filtros, loteId: "", pagina: 1 }),
          },
        ]
      : []),
    ...(filtros.situacao
      ? [
          {
            id: "situacao",
            rotulo: rotuloSituacao(filtros.situacao),
            limpar: () => aplicar({ ...filtros, situacao: "", pagina: 1 }),
          },
        ]
      : []),
    ...(filtros.animalId
      ? [{ id: "animal", rotulo: "Animal selecionado", limpar: () => aplicar({ ...filtros, animalId: "", pagina: 1 }) }]
      : []),
  ];
  const filtrando = criterios.length > 0 || !!filtros.busca?.trim();
  if (dados?.cuidadosPorDisposicao) contagens.current = dados.cuidadosPorDisposicao;
  return (
    <PaginaFinanceira>
      <PageHeader titulo={historico ? "Histórico de alertas" : "Alertas da Pecuária"} />
      <Panel className="overflow-hidden">
        <BarraConsulta
          acao={
            <Button
              secondary
              onClick={() =>
                navegarPara(
                  urlConsulta(
                    { ...filtros, pagina: 1, disposicao: historico ? "ATENCAO" : "HISTORICO" },
                    historico ? "/pecuaria/rebanho/alertas" : "/pecuaria/rebanho/alertas/historico",
                  ),
                )
              }
            >
              {historico ? "Voltar aos cuidados ativos" : "Histórico de alertas"}
            </Button>
          }
          criterios={criterios}
          onLimpar={limpar}
          edicaoFiltros={rascunho}
          erroFiltros={erroLotes}
          adicionais={
            <>
              {!historico && (
                <CampoFiltro rotulo="Situação dos cuidados">
                  <SelectCampo
                    aria-label="Situação dos cuidados"
                    value={rascunho.rascunho.disposicao}
                    onValueChange={(v) => rascunho.editar("disposicao", v)}
                  >
                    {[
                      { valor: "ATENCAO", texto: "Demandam atenção" },
                      { valor: "PROXIMOS", texto: "Próximos" },
                      { valor: "PROGRAMADOS", texto: "Programados / adiados" },
                    ].map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {contagens.current?.[o.valor as "ATENCAO"] != null
                          ? `${o.texto} (${contagens.current[o.valor as "ATENCAO"]})`
                          : o.texto}
                      </option>
                    ))}
                  </SelectCampo>
                </CampoFiltro>
              )}
              <CampoFiltro rotulo="Área do cuidado">
                <SelectCampo
                  value={rascunho.rascunho.produtor}
                  onValueChange={(v) => rascunho.editar("produtor", v)}
                  aria-label="Área do cuidado"
                >
                  <option value="">Todas as áreas</option>
                  <option value="sanidade">Sanidade</option>
                  <option value="reproducao">Reprodução</option>
                </SelectCampo>
              </CampoFiltro>
              <CampoFiltro rotulo="Tipo de cuidado">
                <SelectCampo
                  value={rascunho.rascunho.tipo}
                  onValueChange={(v) => rascunho.editar("tipo", v)}
                  aria-label="Tipo de cuidado"
                >
                  <option value="">Todos os tipos</option>
                  {dados?.tiposDisponiveis.map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {rotuloTipo(tipo, rascunho.rascunho.produtor)}
                    </option>
                  ))}
                </SelectCampo>
              </CampoFiltro>
              <CampoFiltro rotulo="Lote">
                <SelectCampo
                  value={rascunho.rascunho.loteId}
                  onValueChange={(v) => rascunho.editar("loteId", v)}
                  aria-label="Lote"
                >
                  <option value="">Todos os lotes</option>
                  {lotes.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                    </option>
                  ))}
                </SelectCampo>
              </CampoFiltro>
              <CampoFiltro rotulo="Situação">
                <SelectCampo
                  value={rascunho.rascunho.situacao}
                  onValueChange={(v) => rascunho.editar("situacao", v)}
                  aria-label="Situação"
                >
                  <option value="">Todas</option>
                  {[
                    "PENDENTE",
                    "ATRASADO",
                    "CONFERENCIA_INICIAL",
                    "NECESSITA_REVISAO",
                    "PLANEJAMENTO_PENDENTE",
                    "SUSPENSO",
                    "ADIADO",
                    "PROGRAMADO",
                    "REALIZADO",
                    "RESOLVIDO",
                    "DISPENSADO",
                  ].map((s) => (
                    <option value={s} key={s}>
                      {rotuloSituacao(s)}
                    </option>
                  ))}
                </SelectCampo>
              </CampoFiltro>
            </>
          }
        >
          <BuscaLista
            maxLength={120}
            rotulo="Buscar animal ou cuidado"
            placeholder="Buscar animal ou cuidado"
            valor={filtros.busca ?? ""}
            onChange={(busca) => aplicar({ ...filtros, busca, pagina: 1 })}
          />
        </BarraConsulta>
        {erro ? (
          <div className="p-5">
            <ErrorBox erro={erro} />
            <Button secondary onClick={() => setRepetir((n) => n + 1)}>
              Tentar novamente
            </Button>
          </div>
        ) : carregando ? (
          <EsqueletoTabela label="Consultando alertas" className="p-5" />
        ) : (
          dados && (
            <>
              <CoberturaAlertas cobertura={dados.cobertura} />
              {dados.itens.length ? (
                <>
                  <div className="dashboard-indicadores alertas-indicadores border-b border-border p-4">
                    <IndicadorFinanceiro
                      label="Cuidados"
                      icon={ClipboardList}
                      tom="neutro"
                      valorFormatado={dados.totaisFiltrados.cuidados.toLocaleString("pt-BR")}
                    />
                    <IndicadorFinanceiro
                      label="Animais"
                      icon={Users}
                      tom="neutro"
                      valorFormatado={dados.totaisFiltrados.animais.toLocaleString("pt-BR")}
                    />
                    <IndicadorFinanceiro
                      label="Necessidades"
                      icon={ListChecks}
                      tom="neutro"
                      valorFormatado={dados.totaisFiltrados.necessidades.toLocaleString("pt-BR")}
                    />
                  </div>
                  <CuidadosAlertas
                    grupos={dados.itens}
                    onAbrir={(g) =>
                      navegarPara(urlParticipantes(g, filtros, window.location.pathname + window.location.search))
                    }
                  />
                </>
              ) : (
                <EmptyState
                  icon={Bell}
                  variant={filtrando ? "filtro" : "vazio"}
                  className="m-4"
                  titulo={
                    filtrando
                      ? "Nenhum alerta com estes filtros"
                      : historico
                        ? "Nenhum alerta encerrado"
                        : dados.cobertura.estado === "ATUALIZADA"
                          ? "Nenhum cuidado pendente"
                          : "Alertas ainda não avaliados"
                  }
                  descricao={
                    filtrando
                      ? "Ajuste ou limpe os filtros para ver os demais cuidados."
                      : historico
                        ? "Os cuidados encerrados aparecem aqui com suas evidências."
                        : dados.cobertura.estado === "ATUALIZADA"
                          ? "As regras ativas não encontraram animais que precisem de acompanhamento agora."
                          : "Os cuidados aparecem aqui depois que as regras ativas forem avaliadas para o rebanho."
                  }
                />
              )}
              {!dados.itens.length && filtrando && (
                <div className="-mt-2 mb-4 flex justify-center">
                  <Button secondary onClick={limpar}>
                    Limpar filtros
                  </Button>
                </div>
              )}
              <Paginacao
                pagina={dados.pagina}
                totalPaginas={Math.max(1, Math.ceil(dados.total / dados.tamanho))}
                total={dados.total}
                porPagina={dados.tamanho}
                substantivo="cuidados"
                rotulo="Paginação dos cuidados"
                idSelect="pagina-alertas"
                onPagina={(pagina) => aplicar({ ...filtros, pagina })}
              />
            </>
          )
        )}
      </Panel>
    </PaginaFinanceira>
  );
}
