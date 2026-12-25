import { useBuscaUrl } from "@/lib/useBuscaUrl";
import { fatosDoPainel } from "./ciclo-reprodutivo";
import type { FatoHistorico } from "./fatos-historico";
import { MovimentacoesReprodutivas } from "./MovimentacoesReprodutivas";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { abrirPreparacaoIatf } from "./preparar-iatf";
import { ChevronDown } from "lucide-react";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { useOrdenacaoTabela } from "@/financeiro/OrdenarConsulta";
import { chavesHistorico, urlConsultaComSitio } from "./contexto-consulta";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, ErrorBox, Panel, Pill } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { navegarPara } from "../../../router";
import { obterReproducao, type AnimalReprodutivo, type PainelReprodutivo } from "./api";
import { FormReproducao, type AcaoReprodutiva } from "./FormReproducao";
import { Exposicoes } from "./Exposicoes";
import { Iatf } from "./Iatf";
import { DetalheFato } from "./DetalheFato";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { ICONES_TABELA } from "../../../components/iconesTabela";

function acaoDaUrl(): AcaoReprodutiva | null {
  const acao = new URLSearchParams(window.location.search).get("acao");
  return ["avaliacao", "tentativa", "parto", "situacao", "restricao"].includes(acao ?? "") ? acao as AcaoReprodutiva : null;
}
const ROTULOS: Record<string, string> = {
  VAZIA: "Vazia",
  GESTANTE: "Gestante",
  DESCONHECIDA: "Desconhecida",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
  POSITIVO: "Positivo",
  RECONFIRMACAO: "Reconfirmada",
  SEXAGEM: "Sexagem",
  NEGATIVO: "Negativo",
  NAO_AVALIADO: "Não avaliado",
  INCONCLUSIVO: "Inconclusivo",
};

export function ConteudoReproducao({
  secao = "historico",
  propriedadeId,
  podeLancar,
  programacaoId,
  onFecharDetalhe,
  solicitarProgramacao,
  paginaProgramacao,
  onCancelarProgramacao,
}: {
  paginaProgramacao?: boolean;
  onCancelarProgramacao?: () => void;
  solicitarProgramacao?: boolean;
  secao?: "historico" | "programacoes";
  programacaoId?: string;
  onFecharDetalhe?: () => void;
  propriedadeId?: number | null;
  podeLancar: boolean;
}) {
  const [fatoAberto, setFatoAberto] = useState<FatoHistorico | null>(null);
  const [ciclosAbertos, setCiclosAbertos] = useState(false);
  const [painel, setPainel] = useState<PainelReprodutivo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [acao, setAcao] = useState<AcaoReprodutiva | null>(acaoDaUrl);
  const [consultaUrl, setConsultaUrl] = useState(window.location.search);
  const parametros = new URLSearchParams(consultaUrl);
  const animalConsultado = parametros.get("animalId") ?? undefined;
  const [animalAcao, setAnimalAcao] = useState(animalConsultado);
  // As consultas de movimentos, ciclos e seleção de matrizes não compartilham filtros.
  const legado = parametros.get("visao") === "historico";
  const [q, setQ] = useBuscaUrl(legado ? "q" : "ciclosBusca");
  const [situacao, setSituacao] = useBuscaUrl(legado ? "situacao" : "ciclosSituacao");
  const consultaAtual = useRef(0);
  const carregar = useCallback(async () => {
    const sequencia = ++consultaAtual.current;
    setCarregando(true);
    setPainel(null);
    setErro(null);
    try {
      const resultado = propriedadeId
        ? await obterReproducao(animalConsultado, propriedadeId)
        : await obterReproducao(animalConsultado);
      if (sequencia === consultaAtual.current) setPainel(resultado);
    } catch (e) {
      if (sequencia === consultaAtual.current) setErro(e instanceof Error ? e.message : String(e));
    } finally {
      if (sequencia === consultaAtual.current) setCarregando(false);
    }
  }, [animalConsultado, propriedadeId]);
  useEffect(() => {
    void carregar();
    return () => { consultaAtual.current++; };
  }, [carregar]);
  useEffect(() => {
    const pop = () => {
      const p = new URLSearchParams(window.location.search);
      setConsultaUrl(window.location.search);
      setAnimalAcao(p.get("animalId") ?? undefined);
      setAcao(acaoDaUrl());
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const fecharFormulario = () => {
    setAcao(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("acao");
    if (secao === "historico") url.searchParams.set("rotina", "historico");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsultaUrl(url.search);
  };
  const abrir = (tipo: AcaoReprodutiva, id?: string) => {
    setAnimalAcao(id);
    setAcao(tipo);
  };
  const edicaoConsulta = useRascunhoConsulta({q,situacao},{q:"",situacao:""},v=>{setQ(v.q);setSituacao(v.situacao);});
  const camposConsulta: CampoConsulta[] = [
    {chave:"animal", naBarra: true,ativo:!!q,limpar:()=>edicaoConsulta.editar("q",""),conteudo:<CampoFiltro rotulo="Animal"><input aria-label="Buscar animal no filtro" className={classeInput} value={edicaoConsulta.rascunho.q} onChange={e=>edicaoConsulta.editar("q",e.target.value)}/></CampoFiltro>},
    {chave:"situacao",ativo:!!situacao,limpar:()=>edicaoConsulta.editar("situacao",""),conteudo:<CampoFiltro rotulo="Situação reprodutiva"><SelectCampo aria-label="Filtrar situação reprodutiva" value={edicaoConsulta.rascunho.situacao} onValueChange={v=>edicaoConsulta.editar("situacao",v)}><option value="">Todas as situações</option>{Array.from(new Set((painel?.animais??[]).map(a=>a.situacao))).map(s=><option key={s} value={s}>{ROTULOS[s]??s}</option>)}</SelectCampo></CampoFiltro>},
  ];
  const permiteInicial = painel?.animais.some(a => a.situacao === "DESCONHECIDA");
  const animais = !ciclosAbertos ? [] : (painel?.animais ?? []).filter(
    (a) =>
      (!situacao || a.situacao === situacao) &&
      `${a.brinco} ${a.nome ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  const fatos = useMemo(() => painel && secao === "historico" ? fatosDoPainel(painel) : [], [painel, secao]);
  const ordemAnimais = useOrdenacaoTabela<AnimalReprodutivo>([
    { chave: "animal", rotulo: "Animal", tipo: "texto", obter: a => `${a.brinco} ${a.nome ?? ""}` },
    { chave: "situacao", rotulo: "Situação", tipo: "texto", obter: a => ROTULOS[a.situacao] ?? a.situacao },
    { chave: "ciclo", rotulo: "Ciclo (partos)", tipo: "numero", obter: a => a.totalPartosHistorico ?? a.partos },
    { chave: "gestacao", rotulo: "Gestação (parto previsto)", tipo: "data", obter: a => a.gestacao?.previsaoParto?.slice(0, 10) },
    { chave: "restricoes", rotulo: "Restrições", tipo: "texto", obter: a => a.restricoes.map(r => r.motivo).join("; ") },
  ], "reproCiclosOrdem");
  const fatoId = parametros.get("fatoId");
  const tentativaId = parametros.get("tentativaId");
  useEffect(() => {
    if (fatoId) setFatoAberto(fatos.find(f => f.id === fatoId || f.exame?.id === fatoId) ?? null);
    else if (tentativaId) setFatoAberto(fatos.find(f => f.grupo === "Tentativa" && f.id === tentativaId) ?? null);
    else setFatoAberto(null);
  }, [fatos, fatoId, tentativaId]);
  function fecharFato() {
    setFatoAberto(null);
    if (!fatoId && !tentativaId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("fatoId");
    url.searchParams.delete("tentativaId");
    url.searchParams.set("rotina", "historico");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsultaUrl(url.search);
  }
  function mostrarTodos() {
    const url = new URL(window.location.href);
    url.searchParams.set("rotina", "historico");
    url.searchParams.delete("visao");
    for (const chave of chavesHistorico) url.searchParams.delete(chave);
    navegarPara(url.pathname + url.search + url.hash);
  }
  if (acao === "avaliacao" && painel && podeLancar) return <FormReproducao
    pagina acao="avaliacao" painel={painel} animalInicial={animalAcao}
    propriedadeId={propriedadeId ?? undefined}
    onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined}
    onFechar={fecharFormulario} onSalvo={() => { fecharFormulario(); void carregar(); }}/>;
  if (secao === "programacoes") return <div className="space-y-5">
    <ErrorBox erro={erro}/>
    {erro && <Button secondary onClick={() => void carregar()}>Tentar novamente</Button>}
    {carregando && <EsqueletoTabela label="Carregando programações" />}
    {!carregando && painel && <Iatf paginaProgramacao={paginaProgramacao} onCancelarProgramacao={onCancelarProgramacao} solicitarProgramacao={solicitarProgramacao} acaoProgramarNoCabecalho={!programacaoId} programacaoId={programacaoId} onFecharDetalhe={onFecharDetalhe} onMudou={carregar} animais={painel.animais} propriedadeId={propriedadeId ?? undefined} painel={painel} podeLancar={podeLancar} onAbrirProgramacao={id=>{ const retorno = paginaProgramacao ? new URLSearchParams(window.location.search).get("retorno") : window.location.pathname+window.location.search; navegarPara(urlConsultaComSitio(`/pecuaria/reproducao/programacoes/${id}?retorno=${encodeURIComponent(retorno?.startsWith("/pecuaria/") ? retorno : "/pecuaria/reproducao?rotina=programacoes")}`,propriedadeId??undefined)); }}/>}
  </div>;
  return (
    <div className="space-y-5">
      <ErrorBox erro={erro} />
      {erro && (
        <Button secondary onClick={() => void carregar()}>
          Tentar novamente
        </Button>
      )}
      {carregando && <EsqueletoTabela label="Carregando movimentações" />}
      {!carregando && !erro && painel && <MovimentacoesReprodutivas
        fatos={fatos} painel={painel} consolidado={propriedadeId == null} animalId={animalConsultado}
        mostrarTodos={mostrarTodos} onAbrir={setFatoAberto} />}
      {!carregando && !erro && painel && <button type="button" aria-expanded={ciclosAbertos}
        className="flex min-h-11 items-center gap-2 font-medium text-primary" onClick={() => setCiclosAbertos(v => !v)}>
        <ChevronDown size={18} aria-hidden className={ciclosAbertos ? "rotate-180" : ""} />Ciclos e registros por animal
      </button>}
      {ciclosAbertos && !carregando && !erro && painel && <>
        <Panel>
            <BarraConsulta campos={camposConsulta} edicaoFiltros={edicaoConsulta} ordenacao={ordemAnimais.controle} criterios={situacao?[{id:"situacao",rotulo:ROTULOS[situacao]??situacao,limpar:()=>setSituacao("")}]:[]} acao={podeLancar && (
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["avaliacao", "Avaliar"],
                      ["tentativa", "Tentativa"],
                      ["parto", "Parto"],
                      ["situacao", "Situação inicial"],
                      ["restricao", "Restrição"],
                    ] as [AcaoReprodutiva, string][]
                  ).filter(([a]) => a !== "situacao" || permiteInicial).map(([a, r]) => (
                    <Button
                      secondary
                      key={a}
                      disabled={!painel || carregando}
                      onClick={() => abrir(a)}
                    >
                      {r}
                    </Button>
                  ))}
                </div>
              )}>
              <label className="flex-1 text-sm">
                Buscar animal
                <input
                  aria-label="Buscar animal"
                  className={classeInput}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
            </BarraConsulta>
          <ConsultaOperacional icone={ICONES_TABELA.animal} filtrosColunas={filtrosDasColunas(camposConsulta,edicaoConsulta)}
              rotulo="Animais e ciclos reprodutivos"
              itens={ordemAnimais.ordenar(animais)}
              ordenacao={ordemAnimais.controle}
              chaveDe={(a) => a.animalId}
              colunas={[
                {
                  chave: "animal",
                  titulo: "Animal",
                  principal: true,
                  celula: (a) => (
                    <button
                      className="font-semibold text-mast"
                      onClick={() =>
                        navegarPara(
                          `/pecuaria/rebanho/animais/${a.animalId}#reproducao`,
                        )
                      }
                    >
                      {a.brinco} {a.nome ?? ""}
                    </button>
                  ),
                },
                {
                  chave: "situacao",
                  titulo: "Situação",
                  celula: (a) => <Pill>{ROTULOS[a.situacao] ?? a.situacao}</Pill>,
                },
                {
                  chave: "ciclo",
                  titulo: "Ciclo",
                  celula: (a) =>
                    `${a.totalPartosHistorico ?? a.partos} partos · ${a.tentativasCiclo} tentativas`,
                },
                {
                  chave: "gestacao",
                  titulo: "Gestação",
                  celula: (a) =>
                    a.gestacao
                      ? `${a.gestacao.sexoFetal ?? "Sexo pendente"} · ${a.gestacao.previsaoParto?.slice(0, 10) ?? "Previsão pendente"}`
                      : "Sem gestação confirmada",
                },
                {
                  chave: "restricoes",
                  titulo: "Restrições",
                  celula: (a) =>
                    a.restricoes.length
                      ? a.restricoes.map((r) => r.motivo).join("; ")
                      : "Nenhuma",
                },
                {
                  chave: "acao",
                  titulo: "",
                  acoes: true,
                  celula: (a) =>
                    podeLancar && (
                      <Button
                        secondary
                        onClick={() => abrir("avaliacao", a.animalId)}
                      >
                        Avaliar
                      </Button>
                    ),
                },
              ]}
          />
        </Panel>
        <AcoesReprodutivas painel={painel} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={carregar} />
        <Exposicoes podeLancar={podeLancar} propriedadeId={propriedadeId ?? undefined} />
        <a className="text-sm underline" href="/configuracoes/pecuaria/reproducao/regras-sanitarias">Gerenciar regras sanitárias da reprodução</a>
      </>}
      {fatoAberto && (
        <DetalheFato
          podeLancar={podeLancar}
          onMudou={() => {
            fecharFato();
            void carregar();
          }}
          fato={fatoAberto}
          onFechar={fecharFato}
        />
      )}

      {acao === "parto" && painel && podeLancar && <RegistrarPartoConferido modalMatriz painel={painel} animalInicial={animalAcao} propriedadeId={propriedadeId ?? undefined}
        onFechar={fecharFormulario} onSalvo={() => { fecharFormulario(); void carregar(); }} />}
      {acao && acao !== "parto" && painel && podeLancar && (
        <FormReproducao key={animalAcao} onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined}
          acao={acao}
          painel={painel}
          animalInicial={animalAcao}
          propriedadeId={propriedadeId ?? undefined}
          onFechar={fecharFormulario}
          onSalvo={() => {
            fecharFormulario();
            void carregar();
          }}
        />
      )}
    </div>
  );
}
