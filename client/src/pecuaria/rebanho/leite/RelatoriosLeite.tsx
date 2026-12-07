import { PainelCadastro } from "@/financeiro/PainelCadastro";
import { useBuscaUrl } from "../../../lib/useBuscaUrl";
import {BarraRelatorio,AcoesRelatorio} from "../../relatorios/ConsultaRelatorioUI";
import {Card} from "@/components/ui/card";
import {CalendarDays} from "lucide-react";
import {DatePicker} from "@/components/DatePicker";
import {Badge} from "@/components/ui/badge";
import {ResumoRelatorioLeite} from "../../relatorios/ResumoRelatorioLeite";
import {Dialog,DialogContent,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {Input} from "@/components/ui/input";
import {History,SlidersHorizontal} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExportacaoProducaoLeite } from "./ExportacaoProducaoLeite";
import { SecaoDetalhesLeite } from "./SecaoDetalhesLeite";
import { useEffect, useId, useRef, useState } from "react";
import { getPropriedadeAtiva, comPropriedade } from "../../../propriedadeScope";
import { consultarLeite, registrarLeite } from "./operacoes-api";
import { hojeOperacional, formatarLitros } from "./modelo";
import { RitmoLeite, type DiaRitmoLeite } from "./RitmoLeite";
import { DatasQualidade } from "./DatasQualidade";
import type { AmostraQualidade } from "./qualidade-types";
import { Empty, TabelaFinanceira } from "@/financeiro/financeiro-ui";
interface ListaEmissoes {
  propriedadeId: number | null;
  consolidado?: boolean;
  total: number;
  pagina: number;
  tamanho: number;
  itens: {
    id: string;
    inicio: string;
    fim: string;
    corteEm: string;
    versaoCalculo: string;
    valoresIncluidos: boolean;
    sitio?: string | null;
  }[];
}
interface Balanco {
  produtoId: string;
  produtoNome: string;
  abertura: string;
  producaoConfirmada: string;
  vendas: string;
  interno: string;
  descarte: string;
  outrosMovimentos: string;
  encerramentoRazao: string | null;
  medicaoCampo?: {
    litrosObservados: string;
    data: string;
    referencia: string;
    versao: number;
  } | null;
  divergenciaLitros?: string | null;
  confiavel: boolean;
  pendencias: string[];
}
interface ComercialDocumental {
  entregas: {
    id: string;
    referencia: string;
    produtoNome: string;
    data: string;
    numeroOperacao: number | null;
    parceiroNome: string;
    expedidoLitros: string;
    volumeAceito: string | null;
    quantidadeFaturadaLitros: string;
    motivo: string | null;
  }[];
  demonstrativos: {
    id: string;
    referencia: string;
    inicio: string;
    fim: string;
    parceiroNome: string;
    versao: number;
    volumeReconhecidoLitros: string;
    alocacoes: {
      id: string;
      dataEntrega: string;
      numeroOperacao: number;
      quantidadeLitros: string;
    }[];
  }[];
}
interface ValoresDocumentais {
  faturamento: {
    quantidadeLitros: string;
    valorFaturado: string;
    precoFaturadoPorLitro: string | null;
  };
  demonstrativos: {
    id: string;
    precoBase: string;
    valorComercial: string;
    valorPagamentoInformado: string | null;
    componentes: { natureza: string; valor: number; referencia: string }[];
  }[];
}
interface OperacaoPeriodoPreservada {
  id: string;
  parceiroNome: string;
  referencia: string;
  inicio: string;
  fim: string;
  parcialForaFiltro: boolean;
  situacao: string;
  fechamento: null | {
    id: string;
    versao: number;
    numeroOperacao: number;
    data: string;
    statusFinanceiro: string;
    volumeReconhecidoLitros: string;
    amostras: { amostraId: string; versaoAmostra: number; data?: string | null; dataResultadoLaboratorial?: string | null; dataRecebimentoLaudo?: string | null; criadoEm?: string }[];
  };
}
interface ValorOperacaoPeriodo {
  comercialId: string;
  fechamentoId: string;
  precoUnitario: string;
  ajuste: string;
  valorTotal: string;
}
interface Emissao {
  id: string;
  criadoEm: string;
  snapshot: {
    corteEm: string;
    versaoCalculo: string;
    propriedade: { id: number; nome: string };
    filtros: { inicio: string; fim: string };
    valoresIncluidos: boolean;
    cobertura: {
      producao: {
        diasInformados: number;
        diasSemFolha: string[];
        diasParciais: string[];
        completa: boolean;
      };
      producaoNaoConfirmadaLitros: string | null;
    };
    dados: {
      producao: {
        ritmo: DiaRitmoLeite[];
        consolidado: { litros: number | null };
        animais: {
          animalId: string;
          nome: string | null;
          brinco: string | null;
          producao: { litros: number | null; pendentes: number };
        }[];
      };
      qualidade: AmostraQualidade[];
      destinos: {
        id: string;
        data: string;
        natureza: string;
        quantidadeLitros: string;
      }[];
      descartes: {
        id: string;
        data: string;
        quantidadeLitros: string;
        motivo: string;
      }[];
      balanco: Balanco[];
      comercial?: { movimentoId: string; data: string; produtoNome: string; quantidadeLitros: string; tipo: string; numeroOperacao: number | null; naturezaComercial?: string }[];
      comercialDocumental?: ComercialDocumental;
      operacoesComerciais?: OperacaoPeriodoPreservada[];
    };
    valores: null | {
      custos: {
        consolidado: {
          custoPorLitro: string | null;
          custos: { totalConhecido: string | null };
        };
      };
      comercial: { operacaoId: string; valorTotal: string }[];
      documental?: ValoresDocumentais;
      operacoesComerciais?: ValorOperacaoPeriodo[];
    };
    limitacoes: string[];
  };
}
const dinheiro = (v: string | null) =>
  v === null
    ? "Não apurado"
    : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataPt = (data: string) =>
  data.slice(0, 10).split("-").reverse().join("/");
export function RelatoriosLeite({
  podeExportar,
  podeFinanceiro,
  propriedadeId,
}: {
  podeExportar: boolean;
  podeFinanceiro: boolean;
  propriedadeId?: number;
}) {
  const formPeriodoId = useId();
  const sitio = propriedadeId ?? getPropriedadeAtiva();
  const [historicoAberto,setHistoricoAberto]=useState(false),[filtrosAbertos,setFiltrosAbertos]=useState(false);

  const [inicio, setInicio] = useState(
    () =>
      new URLSearchParams(location.search).get("inicio") ??
      `${hojeOperacional().slice(0, 7)}-01`,
  );
  const [fim, setFim] = useState(
    () => new URLSearchParams(location.search).get("fim") ?? hojeOperacional(),
  );
  const [periodoAtual,setPeriodoAtual]=useState(() => ({inicio,fim}));
  const [incluirValores, setIncluirValores] = useState(false);
  const [lista, setLista] = useState<ListaEmissoes | null>(null),
    [pagina, setPagina] = useState(1),
    [revisao, setRevisao] = useState(0);
  const [emissao, setEmissao] = useState<Emissao | null>(null),
    [erro, setErro] = useState(""),
    [ocupado, setOcupado] = useState(false);
  // Sem sítio na sidebar e fora do Consolidado (fazenda com um sítio), usa o sítio resolvido pelo servidor.
  const sitioRelatorio = sitio ?? (lista && !lista.consolidado ? lista.propriedadeId : null);
  const trava = useRef(false),
    geracao = useRef(0);
  useEffect(() => {
    const atual = ++geracao.current;
    setLista(null);
    setErro("");
    setEmissao(null);
    void consultarLeite<ListaEmissoes>(
      `/relatorios/emissoes?pagina=${pagina}`,
      sitio,
    )
      .then((r) => {
        if (atual === geracao.current) setLista(r);
      })
      .catch((e) => {
        if (atual === geracao.current)
          setErro(
            e instanceof Error ? e.message : "Falha na consulta dos relatórios",
          );
      });
    return () => {
      geracao.current++;
    };
  }, [sitio, pagina, revisao]);
  const [emissaoConsultaId] = useBuscaUrl("emissaoId");
  useEffect(() => { if (emissaoConsultaId) void abrir(emissaoConsultaId); }, [emissaoConsultaId, sitio]);
  async function emitir() {
    if (!podeExportar || trava.current) return;
    trava.current = true;
    setOcupado(true);
    setErro("");
    const atual = geracao.current;
    try {
      const r = await registrarLeite<Emissao>(
        "/relatorios/emissoes",
        lista?.propriedadeId ?? sitio,
        { inicio, fim, incluirValores: podeFinanceiro && incluirValores },
      );
      if (atual === geracao.current) {
        setEmissao(r);setFiltrosAbertos(false);
      }
    } catch (e) {
      if (atual === geracao.current)
        setErro(e instanceof Error ? e.message : "Falha na emissão");
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }
  async function abrir(id: string) {
    const atual = ++geracao.current;
    setErro("");
    setEmissao(null);
    try {
      const r = await consultarLeite<Emissao>(
        `/relatorios/emissoes/${id}`,
        lista?.propriedadeId ?? sitio,
      );
      if (atual === geracao.current) {setEmissao(r);setHistoricoAberto(false);}
    } catch (e) {
      if (atual === geracao.current)
        setErro(e instanceof Error ? e.message : "Falha ao abrir emissão");
    }
  }
  async function baixar() {
    if (!emissao || trava.current) return;
    trava.current = true;
    setOcupado(true);
    setErro("");
    try {
      const r = await fetch(
        `/api/pecuaria/rebanho/leite/relatorios/emissoes/${emissao.id}/csv`,
        {
          headers: {
            ...comPropriedade(),
            "X-Propriedade-Id": String(emissao.snapshot.propriedade.id),
          },
        },
      );
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error ?? "Falha na exportação");
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `leite-${emissao.snapshot.filtros.inicio}-${emissao.snapshot.filtros.fim}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha na exportação");
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }
  return (
    <section className="leite-operacoes leite-comercial-consulta rel-leite">
      <BarraRelatorio acoes={<AcoesRelatorio imprimir={emissao?()=>window.print():undefined} impressaoDesabilitada={ocupado} acoes={[
        ...(podeExportar?[{rotulo:'Exportar esta emissão em CSV',executar:()=>{void baixar()},desabilitado:!emissao||ocupado}]:[]),
        ...(podeExportar&&!lista?.consolidado?[{rotulo:'Emitir relatório preservado',executar:()=>setFiltrosAbertos(true),desabilitado:ocupado||!lista}]:[]),
        {rotulo:'Emissões anteriores',executar:()=>setHistoricoAberto(true),icone:<History size={16}/>},
        ...(emissao?[{rotulo:'Voltar à consulta atual',executar:()=>setEmissao(null)}]:[]),
      ]}/>}><Card className="rel-periodo-compacto"><CalendarDays size={19} aria-hidden/><strong>{dataPt(emissao?.snapshot.filtros.inicio??periodoAtual.inicio)} a {dataPt(emissao?.snapshot.filtros.fim??periodoAtual.fim)}</strong><Button variant="outline" size="sm" onClick={()=>setFiltrosAbertos(true)}><SlidersHorizontal size={15}/>Período e emissão</Button></Card>{emissao&&<Badge variant="outline">Emissão preservada</Badge>}</BarraRelatorio>
      {!emissao && sitioRelatorio!=null && <ResumoRelatorioLeite key={`${sitioRelatorio}:${periodoAtual.inicio}:${periodoAtual.fim}`} propriedadeId={sitioRelatorio} inicio={periodoAtual.inicio} fim={periodoAtual.fim}/>}
      {!emissao && lista?.consolidado && <p className="text-sm text-ink-3">O relatório do período é calculado por sítio: escolha um sítio na barra lateral. As emissões de todos os sítios estão em “Emissões anteriores”.</p>}
      <PainelCadastro aberto={filtrosAbertos} titulo="Período e emissão de leite"
        onFechar={() => setFiltrosAbertos(false)} bloqueado={ocupado} rascunhoPersistido
        largura="sm:max-w-5xl"
        rodape={<>
          <Button variant="outline" type="button" onClick={()=>{setEmissao(null);setPeriodoAtual({inicio,fim});setFiltrosAbertos(false)}} disabled={ocupado||!inicio||!fim||inicio>fim||fim>hojeOperacional()}>Consultar produção atual</Button>
          {podeExportar && !lista?.consolidado && <Button type="submit" form={formPeriodoId} disabled={ocupado || !lista}>Emitir relatório preservado</Button>}
        </>}><div className="leite-operacoes rel-emissao-grupos"><section aria-label="Exportar consulta de produção"><ExportacaoProducaoLeite propriedadeId={sitio} podeExportar={podeExportar} /></section><section aria-label="Consultar ou preservar relatório"><h3>Período do relatório </h3>

      <form id={formPeriodoId}
          className="leite-form-inline"
          onSubmit={(e) => {
            e.preventDefault();
            if (podeExportar) void emitir();
            else {setEmissao(null);setPeriodoAtual({inicio,fim});setFiltrosAbertos(false);}
          }}
        >
          <label>
            Início do relatório
            <DatePicker
              required
              value={inicio}
              max={fim}
              onChange={setInicio}/>
          </label>
          <label>
            Fim do relatório
            <DatePicker
              required
              value={fim}
              min={inicio}
              max={hojeOperacional()}
              onChange={setFim}/>
          </label>
          {podeFinanceiro && podeExportar && (
            <label className="leite-checkbox">
              <Input
                type="checkbox"
                checked={incluirValores}
                onChange={(e) => setIncluirValores(e.target.checked)}
              />
              Incluir valores financeiros
            </label>
          )}
        </form>
        </section></div>
      </PainelCadastro>
      {erro && <p role="alert">{erro}</p>}
      <Dialog open={historicoAberto} onOpenChange={setHistoricoAberto}><DialogContent className="rel-detalhe-dialog leite-relatorio-dialog leite-operacoes" aria-describedby={undefined}><DialogHeader><DialogTitle>Emissões preservadas de leite</DialogTitle></DialogHeader>{lista && (
        <section aria-label="Emissões disponíveis">

          {lista.itens.length ? (
            <div className="leite-tabela-scroll">
              <TabelaFinanceira compacta rotulo={lista.consolidado ? "Relatórios emitidos em todos os sítios" : "Relatórios emitidos neste sítio"} itens={lista.itens} chaveDe={i => i.id} colunas={[
                { chave: "periodo", titulo: "Período", principal: true, celula: i => <>{dataPt(i.inicio)} a {dataPt(i.fim)}</> },
                ...(lista.consolidado ? [{ chave: "sitio", titulo: "Sítio", celula: (i: (typeof lista.itens)[number]) => i.sitio ?? "—" }] : []),
                { chave: "corte", titulo: "Corte da consulta", celula: i => new Date(i.corteEm).toLocaleString("pt-BR") },
                { chave: "conteudo", titulo: "Conteúdo", celula: i => i.valoresIncluidos ? "Operacional e financeiro" : "Operacional" },
                { chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 220, celula: i => <Button variant="outline" className="leite-secondary" onClick={() => void abrir(i.id)}>Abrir relatório de {dataPt(i.inicio)}</Button> },
              ]} />
            </div>
          ) : (
            <Empty>Nenhum relatório emitido neste sítio.</Empty>
          )}
          <div className="leite-form-inline">
            <Button variant="outline" className="leite-secondary"
              disabled={pagina === 1}
              onClick={() => setPagina((p) => p - 1)}>
              Emissões anteriores
            </Button>
            <span>Página {pagina}</span>
            <Button variant="outline" className="leite-secondary"
              disabled={pagina * lista.tamanho >= lista.total}
              onClick={() => setPagina((p) => p + 1)}>
              Próximas emissões
            </Button>
            <Button variant="outline" className="leite-secondary"
              onClick={() => setRevisao((r) => r + 1)}>
              Atualizar lista de emissões
            </Button>
          </div>
        </section>
      )}</DialogContent></Dialog>
      {emissao && (
        <>
          <ConteudoEmissao key={emissao.id} emissao={emissao} podeFinanceiro={podeFinanceiro} />
        </>
      )}
    </section>
  );
}
function ConteudoEmissao({ emissao, podeFinanceiro }: { emissao: Emissao; podeFinanceiro: boolean }) {
  const ancora = (secao: string) => `leite-relatorio-${emissao.id}-${secao}`;
  const s = { ...emissao.snapshot, valores: podeFinanceiro ? emissao.snapshot.valores : null };
  const [paginaAnimal, setPaginaAnimal] = useState(1),
    [paginaQualidade, setPaginaQualidade] = useState(1),
    [paginaSaida, setPaginaSaida] = useState(1);
  return (
    <article aria-label="Relatório de leite preservado">
      <div className="hidden print:block rel-identificacao-impressao"><h2>{s.propriedade.nome} · {dataPt(s.filtros.inicio)} a {dataPt(s.filtros.fim)}</h2><p>Consulta preservada em {new Date(s.corteEm).toLocaleString('pt-BR')} · metodologia {s.versaoCalculo}.</p></div>
      <header className="rel-resultado-topo"><h2>Produção preservada</h2></header>
      <dl id={ancora("producao")} className="leite-indicadores">
        <div>
          <dt>Litros medidos</dt>
          <dd>{formatarLitros(s.dados.producao.consolidado.litros)}</dd>
        </div>
        <div>
          <dt>Dias sem folha</dt>
          <dd>{s.cobertura.producao.diasSemFolha.length}</dd>
        </div>
        <div>
          <dt>Dias parciais</dt>
          <dd>{s.cobertura.producao.diasParciais.length}</dd>
        </div>
      </dl>
      <nav aria-label="Seções da emissão" className="leite-sumario-emissao">{[["producao","Produção"],["estoque","Estoque"],["qualidade","Qualidade"],["destinos","Destinos"],["comercial","Comercial"]].map(([id,nome])=><a key={id} href={`#${ancora(id)}`}>{nome}</a>)}</nav>
      <RitmoLeite dias={s.dados.producao.ritmo} />
      <div className="leite-tabela-scroll">
                <TabelaFinanceira compacta rotulo="Produção individual preservada" itens={s.dados.producao.animais.slice((paginaAnimal-1)*50,paginaAnimal*50)} chaveDe={(a) => a.animalId} colunas={[
          { chave: "animal", titulo: "Animal", principal: true, celula: (a) => <>{a.brinco ?? "Sem brinco"} · {a.nome ?? "Sem nome"}</> },
          { chave: "litrosmedidos", titulo: "Litros medidos", alinhamento: "direita", celula: (a) => <>{formatarLitros(a.producao.litros)}</> },
          { chave: "mediespende", titulo: "Medições pendentes", celula: (a) => <>{a.producao.pendentes}</> },
        ]} />
      </div>
      <PaginasPreservadas
        titulo="Animais"
        pagina={paginaAnimal}
        total={s.dados.producao.animais.length}
        onChange={setPaginaAnimal}
      />
      <div className="leite-secao-visual-cab" id={ancora("estoque")}><h2>Balanço do estoque</h2></div>
      {(
      <div className="leite-tabela-scroll">
        <TabelaFinanceira compacta rotulo="Balanço do razão de estoque" itens={s.dados.balanco} chaveDe={b => b.produtoId} colunas={[
          { chave: "produto", titulo: "Produto", principal: true, larguraMinima: 160, celula: b => <>{b.produtoNome}{!b.confiavel && <small className="block">Há pendências no lastro.</small>}</> },
          ...([["abertura", "Abertura"], ["producaoConfirmada", "Produção confirmada"], ["vendas", "Vendas"], ["interno", "Alimentação"], ["descarte", "Descarte"], ["outrosMovimentos", "Outros movimentos"], ["encerramentoRazao", "Encerramento calculado"]] as const).map(([campo, titulo]) => ({
            chave: campo, titulo, alinhamento: "direita" as const, larguraMinima: 110,
            celula: (b: (typeof s.dados.balanco)[number]) => formatarLitros(b[campo] === null ? null : Number(b[campo])),
          })),
          { chave: "medicao", titulo: "Medição física", alinhamento: "direita", larguraMinima: 110, celula: b => b.medicaoCampo ? formatarLitros(Number(b.medicaoCampo.litrosObservados)) : "Não informada" },
          { chave: "diferenca", titulo: "Diferença observada", alinhamento: "direita", larguraMinima: 110, celula: b => formatarLitros(b.divergenciaLitros == null ? null : Number(b.divergenciaLitros)) },
        ]} />
      </div>
      )}
      <div className="leite-balanco-cobertura">Produção medida não confirmada: {formatarLitros(s.cobertura.producaoNaoConfirmadaLitros===null?null:Number(s.cobertura.producaoNaoConfirmadaLitros))}</div>
      <h2 id={ancora("qualidade")}>Qualidade nas amostras</h2>
      {!s.dados.qualidade.length && (
        <p>
          Nenhuma análise registrada neste período. Isso não comprova qualidade
          nem ausência de restrição.
        </p>
      )}
      {s.dados.qualidade
        .slice((paginaQualidade - 1) * 50, paginaQualidade * 50)
        .map((a) => (
          <section key={a.id}>
            <h3>
              {a.formatoSnapshot.nome} · versão {a.formatoSnapshot.versao ?? 1}
            </h3>
            <p>
              {dataPt(a.data)} ·{" "}
              {a.sujeito.tipo === "COLETIVO"
                ? a.sujeito.origem
                : `${a.animal?.brinco ?? "Sem brinco"} · ${a.animal?.nome ?? "Sem nome"}`}
            </p>
            {("dataResultadoLaboratorial" in a || "dataRecebimentoLaudo" in a) && <DatasQualidade {...a} />}
            {a.resultados.length ? (
              <dl>
                {a.resultados.map((r) => {
                  const c = a.formatoSnapshot.campos.find(
                    (c) => c.codigo === r.campo,
                  );
                  return (
                    <div key={r.campo}>
                      <dt>{c?.rotulo ?? "Resultado"}</dt>
                      <dd>
                        {typeof r.valor === "boolean"
                          ? r.valor
                            ? "Sim"
                            : "Não"
                          : typeof r.valor === "number"
                            ? r.valor.toLocaleString("pt-BR", {
                                maximumFractionDigits: 12,
                              })
                            : String(r.valor)}{" "}
                        {c?.unidade ?? ""}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <p>Aguardando resultado.</p>
            )}
          </section>
        ))}
      <PaginasPreservadas
        titulo="Amostras"
        pagina={paginaQualidade}
        total={s.dados.qualidade.length}
        onChange={setPaginaQualidade}
      />
      <h2 id={ancora("destinos")}>Consumo interno e descarte</h2>
      <div className="leite-tabela-scroll">
        <TabelaFinanceira compacta rotulo="Saídas internas preservadas" itens={[
          ...s.dados.destinos.slice((paginaSaida - 1) * 50, paginaSaida * 50).map(d => ({ id: `destino-${d.id}`, data: d.data, litros: d.quantidadeLitros, motivo: "Conforme registro do destino",
            destino: d.natureza === "CASA" ? "Retirada para Casa" : d.natureza === "FUNCIONARIOS" ? "Retirada para Funcionários" : d.natureza === "COLOSTRO" ? "Colostro aos animais" : ["LEITE_NAO_COMERCIAL", "NAO_COMERCIAL"].includes(d.natureza) ? "Leite não comercial aos animais" : d.natureza === "MISTA" ? "Mistura de origens aos animais" : "Leite comum aos animais" })),
          ...s.dados.descartes.slice((paginaSaida - 1) * 50, paginaSaida * 50).map(d => ({ id: `descarte-${d.id}`, data: d.data, litros: d.quantidadeLitros, motivo: d.motivo, destino: "Descarte físico" })),
        ]} chaveDe={d => d.id} colunas={[
          { chave: "data", titulo: "Data", resumo: true, celula: d => dataPt(d.data) },
          { chave: "destino", titulo: "Destino", principal: true, celula: d => d.destino },
          { chave: "litros", titulo: "Litros", alinhamento: "direita", celula: d => formatarLitros(Number(d.litros)) },
          { chave: "motivo", titulo: "Motivo", celula: d => d.motivo },
        ]} />
      </div>
      <PaginasPreservadas
        titulo="Saídas"
        pagina={paginaSaida}
        total={Math.max(s.dados.destinos.length, s.dados.descartes.length)}
        onChange={setPaginaSaida}
      />
      <div id={ancora("comercial")}/>
      {!!s.dados.comercial?.length && <section aria-label="Retiradas comerciais preservadas">
        <h2>Retiradas comerciais </h2>

        <div className="leite-tabela-scroll" tabIndex={0} aria-label="Retiradas preservadas, com rolagem horizontal"><TabelaFinanceira compacta rotulo="Retiradas comerciais e inversos no período" itens={s.dados.comercial} chaveDe={(r) => r.movimentoId} colunas={[
  { chave: "data", titulo: "Data", principal: true, celula: (r) => <>{dataPt(r.data)}</> },
  { chave: "produto", titulo: "Produto", celula: (r) => <>{r.produtoNome}</> },
  { chave: "litros", titulo: "Litros", alinhamento: "direita", celula: (r) => <>{formatarLitros(Number(r.quantidadeLitros))}</> },
  { chave: "movimento", titulo: "Movimento", celula: (r) => <>{r.tipo === "ENTRADA" ? "Inverso" : "Retirada"}</> },
  { chave: "venda", titulo: "Venda", celula: (r) => <>{r.numeroOperacao === null ? "Preço não inferido" : `Nº ${r.numeroOperacao}`}</> },
]} /></div>
      </section>}
      {s.dados.operacoesComerciais && <OperacoesPeriodoPreservadas dados={s.dados.operacoesComerciais} valores={s.valores?.operacoesComerciais} />}
      {s.dados.comercialDocumental && (
        <ComercialPreservado
          dados={s.dados.comercialDocumental}
          valores={s.valores?.documental ?? null}
        />
      )}
      {s.valores ? (
        <>
          <h2>Valores preservados </h2>
          <dl className="leite-indicadores">
            <div>
              <dt>Custo direto registrado</dt>
              <dd>
                {dinheiro(s.valores.custos.consolidado.custos.totalConhecido)}
              </dd>
            </div>
            <div>
              <dt>Custo por litro</dt>
              <dd>{dinheiro(s.valores.custos.consolidado.custoPorLitro)}</dd>
            </div>
          </dl>

        </>
      ) : (
        <p>
          Valores financeiros não incluídos ou ocultos pela permissão atual.
        </p>
      )}
      <SecaoDetalhesLeite  titulo={<>Fontes e limites desta emissão</>}>

        <ul>
          {s.limitacoes.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </SecaoDetalhesLeite>
    </article>
  );
}

function PaginasPreservadas({
  titulo,
  pagina,
  total,
  onChange,
}: {
  titulo: string;
  pagina: number;
  total: number;
  onChange: (n: number) => void;
}) {
  return total > 50 ? (
    <div className="leite-form-inline">
      <Button variant="outline" className="leite-secondary"
        disabled={pagina === 1}
        onClick={() => onChange(pagina - 1)}>
        {titulo} anteriores
      </Button>
      <span>
        Página {pagina} de {Math.ceil(total / 50)}
      </span>
      <Button variant="outline" className="leite-secondary"
        disabled={pagina * 50 >= total}
        onClick={() => onChange(pagina + 1)}>
        Próximos registros de {titulo.toLowerCase()}
      </Button>
    </div>
  ) : null;
}

function ComercialPreservado({
  dados,
  valores,
}: {
  dados: ComercialDocumental;
  valores: ValoresDocumentais | null;
}) {
  const [pagina, setPagina] = useState(1);
  const total = Math.max(dados.entregas.length, dados.demonstrativos.length);
  return (
    <section aria-label="Comercial preservado no relatório">
      <h2>Expedição, aceite e faturamento  </h2>

      <div className="leite-tabela-scroll">
                <TabelaFinanceira compacta rotulo="Entregas e volumes preservados" itens={dados.entregas.slice((pagina - 1) * 50, pagina * 50)} chaveDe={(e) => e.id} colunas={[
          { chave: "dataecomprov", titulo: "Data e comprovante", principal: true, celula: (e) => <>{dataPt(e.data)} · {e.referencia}
                  <small>{e.produtoNome}</small></> },
          { chave: "compradoreve", titulo: "Comprador e venda", resumo: true, celula: (e) => <>{e.parceiroNome}
                  <small>
                    {e.numeroOperacao === null
                      ? "Venda sem número informado"
                      : `Venda #${e.numeroOperacao}`}
                  </small></> },
          { chave: "expedido", titulo: "Expedido", alinhamento: "direita", celula: (e) => <>{formatarLitros(Number(e.expedidoLitros))}</> },
          { chave: "aceito", titulo: "Aceito", celula: (e) => <>{formatarLitros(
                    e.volumeAceito === null ? null : Number(e.volumeAceito),
                  )}</> },
          { chave: "faturadodocum", titulo: "Faturado documentado", celula: (e) => <>{formatarLitros(Number(e.quantidadeFaturadaLitros))}</> },
        ]} />
      </div>
      {valores && (
        <dl className="leite-indicadores">
          <div>
            <dt>Volume faturado no recorte</dt>
            <dd>
              {formatarLitros(Number(valores.faturamento.quantidadeLitros))}
            </dd>
          </div>
          <div>
            <dt>Valor faturado documentado</dt>
            <dd>{dinheiro(valores.faturamento.valorFaturado)}</dd>
          </div>
          <div>
            <dt>Preço por litro faturado</dt>
            <dd>{dinheiro(valores.faturamento.precoFaturadoPorLitro)}</dd>
          </div>
        </dl>
      )}
      {!dados.demonstrativos.length && (
        <Empty>Nenhum demonstrativo alocado às entregas deste período.</Empty>
      )}
      {dados.demonstrativos.slice((pagina - 1) * 50, pagina * 50).map((d) => {
        const v = valores?.demonstrativos.find((v) => v.id === d.id);
        return (
          <SecaoDetalhesLeite key={d.id} titulo={<>
              {d.referencia} · {d.parceiroNome} · versão {d.versao}
            </>}>

            <p>
              Documento integral de {dataPt(d.inicio)} a {dataPt(d.fim)} ·{" "}
              {formatarLitros(Number(d.volumeReconhecidoLitros))} reconhecidos.
            </p>
            {v && (
              <>
                <p>
                  Preço-base:{" "}
                  {Number(v.precoBase).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                    minimumFractionDigits: 4,
                    maximumFractionDigits: 4,
                  })}
                  /L · valor comercial: {dinheiro(v.valorComercial)}.
                </p>
                <p>
                  Pagamento informado:{" "}
                  {v.valorPagamentoInformado === null
                    ? "Não informado"
                    : dinheiro(v.valorPagamentoInformado)}
                  . Não comprova recebimento.
                </p>
                <ul>
                  {v.componentes.map((c, i) => (
                    <li key={i}>
                      {(
                        {
                          BONUS: "Bônus",
                          DESCONTO: "Desconto",
                          RETENCAO: "Retenção",
                          ADIANTAMENTO: "Adiantamento",
                        } as Record<string, string>
                      )[c.natureza] ?? "Componente informado"}
                      : {dinheiro(String(c.valor))} · {c.referencia}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ul>
              {d.alocacoes.map((a) => (
                <li key={a.id}>
                  {dataPt(a.dataEntrega)} · venda #{a.numeroOperacao} ·{" "}
                  {formatarLitros(Number(a.quantidadeLitros))}
                </li>
              ))}
            </ul>
          </SecaoDetalhesLeite>
        );
      })}
      <PaginasPreservadas
        titulo="Documentos"
        pagina={pagina}
        total={total}
        onChange={setPagina}
      />

    </section>
  );
}


function OperacoesPeriodoPreservadas({ dados, valores }: { dados: OperacaoPeriodoPreservada[]; valores?: ValorOperacaoPeriodo[] }) {
  const [pagina, setPagina] = useState(1);
  const linhas = dados.slice((pagina - 1) * 50, pagina * 50);
  return <section aria-label="Operações comerciais preservadas">
    <h2>Operações comerciais por período integral  </h2>


    {!dados.length ? <Empty>Nenhuma operação comercial com período sobreposto ao filtro.</Empty> : <div className="leite-tabela-scroll" tabIndex={0} aria-label="Operações por período integral, com rolagem horizontal">
      <TabelaFinanceira compacta rotulo="Operações e última versão de fechamento no corte da emissão" itens={linhas} chaveDe={o => o.id} colunas={[
        { chave: "comprador", titulo: "Comprador e referência", principal: true, larguraMinima: 180, celula: o => <>{o.parceiroNome}<small className="block">{o.referencia}</small></> },
        { chave: "periodo", titulo: "Período integral", resumo: true, celula: o => <>{dataPt(o.inicio)} a {dataPt(o.fim)}</> },
        { chave: "abrangencia", titulo: "Abrangência", celula: o => o.parcialForaFiltro ? "Abrange datas fora do filtro" : "Integral dentro do filtro" },
        { chave: "situacao", titulo: "Situação", noTitulo: true, celula: o => o.situacao === "PRECO_PENDENTE" ? "Preço pendente" : o.situacao === "FECHADA" ? "Fechada" : "Inativa" },
        { chave: "venda", titulo: "Venda nº", celula: o => o.fechamento?.numeroOperacao ?? "—" },
        { chave: "versao", titulo: "Versão do fechamento", celula: o => o.fechamento?.versao ?? "—" },
        { chave: "data", titulo: "Data financeira", celula: o => o.fechamento ? dataPt(o.fechamento.data) : "—" },
        { chave: "estado", titulo: "Estado financeiro", celula: o => o.fechamento?.statusFinanceiro ?? "—" },
        { chave: "volume", titulo: "Volume reconhecido integral (L)", alinhamento: "direita", larguraMinima: 150, celula: o => o.fechamento ? formatarLitros(Number(o.fechamento.volumeReconhecidoLitros)) : "Não reconhecido" },
        ...(valores ? (() => { const valor = (o: (typeof linhas)[number]) => valores.find(v => v.comercialId === o.id && v.fechamentoId === o.fechamento?.id); return [
          { chave: "preco", titulo: "Preço negociado (BRL/L)", alinhamento: "direita" as const, celula: (o: (typeof linhas)[number]) => { const v = valor(o); return v ? `${Number(v.precoUnitario).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 4, maximumFractionDigits: 4 })}/L` : "—"; } },
          { chave: "ajuste", titulo: "Ajuste (BRL)", alinhamento: "direita" as const, celula: (o: (typeof linhas)[number]) => { const v = valor(o); return v ? dinheiro(v.ajuste) : "—"; } },
          { chave: "total", titulo: "Valor integral da venda (BRL)", alinhamento: "direita" as const, celula: (o: (typeof linhas)[number]) => { const v = valor(o); return v ? dinheiro(v.valorTotal) : "—"; } },
        ]; })() : []),
      ]} />
    </div>}
    {linhas.filter(o => o.fechamento?.amostras.length).map(o => <SecaoDetalhesLeite key={o.id} titulo={<>Amostras vinculadas ao fechamento · {o.referencia} · versão {o.fechamento!.versao}</>}>

      <div className="flex items-center gap-1"><span>Datas da versão preservada</span></div>
      {o.fechamento!.amostras.map(a => <div key={a.amostraId}>
        <p>Amostra {a.amostraId} · versão {a.versaoAmostra}{a.data ? ` · coleta em ${dataPt(a.data)}` : ""}</p>
        <DatasQualidade {...a} />
      </div>)}
    </SecaoDetalhesLeite>)}
    <PaginasPreservadas titulo="Operações comerciais" pagina={pagina} total={dados.length} onChange={setPagina} />
  </section>;
}
