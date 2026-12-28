import { EsqueletoTabela } from "@/components/Esqueleto";
import { ConsumoDietas } from "./ConsumoDietas";
import { textoCustoDia, PanoramaDietas } from "./PanoramaDietas";
import { useOrdenacaoTabela } from "@/financeiro/OrdenarConsulta";
import { useFiltrosTabelaLocal } from "@/financeiro/useFiltrosTabelaLocal";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { BarraConsulta } from "@/financeiro/BarraConsulta";

import { useCallback } from "react";
import { Button, Empty, Panel, Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { navegarPara } from "../../../router";

import { formatarDataBR } from "../lib/rotulos";
import { consultarVisaoNutricional } from "./api";
import { consultarCobertura, DIAS_ATENCAO, nomeEstoqueDoIngrediente, textoCobertura } from "./coberturaEstoque";
import { rotaOperacaoNutricional, useFiltrosNutricionais } from "./navegacao";
import { useConsulta } from "./consulta";
import { custoTexto, EstadoConsulta, LinkNutricional, rotaNutricao } from "./componentes";

import { BuscaLista } from "../../../components/BuscaLista";
import { PaginacaoLocal, usePaginacaoLocal } from "@/components/PaginacaoLocal";
import { ICONES_TABELA } from "../../../components/iconesTabela";

export function VisaoGeralNutricao({ podeLancar = false }: { podeLancar?: boolean }) {
  const { dados, erro, carregando, carregar } = useConsulta(
    useCallback(consultarVisaoNutricional, []),
  );
  // A cobertura de estoque chega depois da lista; a tela não espera por ela.
  const estoque = useConsulta(useCallback(async () => dados ? consultarCobertura(dados.lotes) : null, [dados]));
  const cobertura = estoque.erro ? null : estoque.dados ?? undefined;
  const { params, atualizar } = useFiltrosNutricionais();
  const busca = params.get("buscaLote") ?? "";
  const situacao = params.get("situacaoDieta") ?? "";
  const consultaColunas = useFiltrosTabelaLocal<NonNullable<typeof dados>["lotes"][number]>([
    {chave:"lote", naBarra: true,rotulo:"Lote / sítio",tipo:"texto",obter:r=>`${r.lote.nome} ${r.lote.propriedade.nome}`},
    ...(dados?.verValores ? [{chave:"custo",rotulo:"Custo histórico",tipo:"valor" as const,obter:(r: NonNullable<typeof dados>["lotes"][number])=>r.custos.custoConhecido,limiteSugerido:Math.max(1,...dados.lotes.map(r=>Number(r.custos.custoConhecido ?? 0)))}] : []),
  ]);
  const edicaoSituacao = useRascunhoConsulta({situacao},{situacao:""},v=>atualizar({situacaoDieta:v.situacao}));
  const edicao = {iniciar:()=>{edicaoSituacao.iniciar();consultaColunas.edicao.iniciar();},limpar:()=>{edicaoSituacao.limpar();consultaColunas.edicao.limpar();},aplicar:()=>{edicaoSituacao.aplicar();consultaColunas.edicao.aplicar();}};
  const campoDieta: CampoConsulta = {chave:"dieta",ativo:!!situacao,limpar:edicaoSituacao.limpar,conteudo:<CampoFiltro rotulo="Situação da dieta"><SelectCampo aria-label="Situação da dieta" value={edicaoSituacao.rascunho.situacao} onValueChange={v=>edicaoSituacao.editar("situacao",v)}><option value="">Todas as dietas</option><option value="com">Com dieta vigente</option><option value="sem">Sem dieta vigente</option><option value="programada">Com troca programada</option></SelectCampo></CampoFiltro>};
  const campos = [...consultaColunas.campos,campoDieta];
  const ordem = useOrdenacaoTabela<NonNullable<typeof dados>["lotes"][number]>([{chave:"lote",rotulo:"Lote",tipo:"texto",obter:r=>r.lote.nome},{chave:"animais",rotulo:"Animais",tipo:"numero",obter:r=>r.lote.animaisAtivos},...(dados?.verValores?[{chave:"custo",rotulo:"Custo histórico",tipo:"numero" as const,obter:(r:NonNullable<typeof dados>["lotes"][number])=>r.custos.custoConhecido}]:[])],"ordemNutricao");
  const itensBase =
    consultaColunas.filtrar(dados?.lotes ?? []).filter(
      (r) =>
        `${r.lote.nome} ${r.lote.propriedade.nome} ${r.vigente?.dieta.nome ?? ""}`
          .toLocaleLowerCase("pt-BR")
          .includes(busca.toLocaleLowerCase("pt-BR")) &&
        (!situacao || (situacao === "programada" ? !!r.programada : (situacao === "com") === !!r.vigente)),
    );
  const itens = ordem.ordenar(itensBase);
  const paginacao = usePaginacaoLocal(itens, `${ordem.controle.campo}|${ordem.controle.direcao}|${busca}|${situacao}|${consultaColunas.criterios.map(c=>c.rotulo).join("|")}`);
  return <div className="nutricao-conteudo"><EstadoConsulta erro={erro} carregando={carregando} recarregar={carregar} estrutura="panorama" label="Carregando panorama nutricional…" />{dados && <>
    <PanoramaDietas lotes={dados.lotes} verValores={dados.verValores} situacao={situacao} filtrar={valor => atualizar({situacaoDieta:valor})} cobertura={cobertura} />
    {cobertura === undefined && dados.lotes.some(r => r.vigente) && <EsqueletoTabela label="Consultando estoque e custos das dietas" linhas={5} />}
    {estoque.erro && <div role="alert" className="nutricao-aviso">Não foi possível consultar o estoque das dietas. <Button secondary onClick={estoque.carregar}>Tentar novamente</Button></div>}
    {cobertura && <ConsumoDietas cobertura={cobertura} verValores={dados.verValores} sitios={new Map(dados.lotes.map(r => [r.lote.propriedadeId, r.lote.propriedade.nome]))} />}
    <Panel>
      <div className="dietas-lista-cabecalho"><h2>Nutrição por lote <span>{itens.length} {itens.length === 1 ? "lote" : "lotes"}</span></h2></div>
      <BarraConsulta ordenacao={ordem.controle} campos={campos} edicaoFiltros={edicao} erroFiltros={consultaColunas.erro} criterios={[...consultaColunas.criterios,...(situacao?[{id:"situacao",rotulo:situacao==="programada"?"Com troca programada":situacao==="com"?"Com dieta vigente":"Sem dieta vigente",limpar:()=>atualizar({situacaoDieta:""})}]:[])]} >
        <SelectCampo aria-label="Filtrar lotes por dieta" value={situacao} onValueChange={v => atualizar({situacaoDieta:v})}><option value="">Todas as situações</option><option value="sem">Sem dieta vigente</option><option value="com">Com dieta vigente</option><option value="programada">Com troca programada</option></SelectCampo>
        <BuscaLista rotulo="Buscar lote, sítio ou dieta" valor={busca} placeholder="Buscar lote, sítio ou dieta" onChange={valor => atualizar({ buscaLote: valor })} />

      </BarraConsulta>
      {!itens.length ? (dados.lotes.length ? <Empty>Nenhum lote corresponde aos filtros.</Empty> : <Empty acao={<Button secondary onClick={() => navegarPara("/pecuaria/rebanho/lotes")}>Ver lotes do rebanho</Button>}>Nenhum lote ativo neste contexto.</Empty>) : <TabelaFinanceira icone={ICONES_TABELA.lote} ordenacao={ordem.controle} filtrosColunas={filtrosDasColunas(campos,edicao,consultaColunas.erro)} rotulo="Nutrição por lote" itens={paginacao.itens} chaveDe={(r) => r.lote.id} colunas={[
        { chave: "lote", titulo: "Lote / sítio", principal: true, celula: (r) => <><LinkNutricional href={rotaNutricao({ loteId: r.lote.id })}>{r.lote.nome}</LinkNutricional><p className="nutricao-secundario">{r.lote.propriedade.nome}</p></> },
        { chave: "animais", titulo: "Animais", alinhamento: "direita", valor: false, larguraMinima: 90, celula: (r) => r.lote.animaisAtivos },
        { chave: "dieta", titulo: "Dieta vigente", larguraMinima: 220, celula: (r) => r.vigente ? <><strong>{r.vigente.dieta.nome}</strong><p className="nutricao-secundario">desde {formatarDataBR(r.vigente.desde)}</p></> : <Pill tone="amber">Sem dieta vigente</Pill> },
        { chave: "versao", titulo: "Versão", larguraMinima: 80, celula: (r) => r.vigente ? `v${r.vigente.dieta.versao}` : <span className="nutricao-secundario">—</span> },
        { chave: "estoque", titulo: "Estoque", celula: (r: typeof itens[number]) => { const c = cobertura?.get(r.lote.id); return !r.vigente ? <span className="nutricao-secundario">—</span> : cobertura === undefined ? <span className="nutricao-secundario">…</span> : !c ? <span className="nutricao-secundario">Indisponível</span> : <><span className={c.dias != null && c.dias < DIAS_ATENCAO ? "nutricao-alerta-texto" : undefined}>{textoCobertura(c.dias, c.saldoNaoApurado)}</span>{c.limitante && c.dias != null && <p className="nutricao-secundario">{nomeEstoqueDoIngrediente(c.limitante)} acaba primeiro</p>}</>; } },
        // A coluna de troca só aparece quando algum lote tem troca programada.
        ...(dados.lotes.some(r => r.programada) ? [{ chave: "programada", titulo: "Próxima troca", celula: (r: typeof itens[number]) => r.programada ? <><Pill tone="blue">{formatarDataBR(r.programada.desde)}</Pill><p className="nutricao-secundario">{r.programada.dieta.nome} · v{r.programada.dieta.versao}</p></> : <span className="nutricao-secundario">—</span> }] : []),
        ...(dados.verValores ? [{ chave: "custoDia", titulo: "Custo diário", alinhamento: "direita" as const, valor: false, celula: (r: typeof itens[number]) => !r.vigente ? <span className="nutricao-secundario">—</span> : <>{textoCustoDia(cobertura?.get(r.lote.id), cobertura)}{cobertura?.get(r.lote.id) && cobertura.get(r.lote.id)!.custoDia == null && <p className="nutricao-secundario">Ingredientes sem custo no estoque</p>}{cobertura?.get(r.lote.id)?.custoParcial && <p className="nutricao-secundario">Parcial</p>}</> }, { chave: "custo", titulo: "Custo histórico", alinhamento: "direita" as const, valor: false, celula: (r: typeof itens[number]) => r.custos.fechamentos === 0 ? <span className="nutricao-secundario">Sem fechamentos</span> : <>{custoTexto(r.custos.custoConhecido)}{r.custos.custoConhecido != null && !r.custos.coberturaCustoCompleta && <p className="nutricao-secundario">Parcial</p>}</> }] : []),
        ...(podeLancar ? [{ chave: "acoes", titulo: "Ações", acoes: true, celula: (r: typeof itens[number]) => <LinkNutricional className="nutricao-botao-secundario" href={rotaOperacaoNutricional("atribuir", r.lote.id)}>{r.vigente ? "Trocar dieta" : "Atribuir dieta"}</LinkNutricional> }] : []),
      ]} />}
      <PaginacaoLocal controles={paginacao.controles} substantivo="lotes" id="pagina-nutricao-lotes" />
    </Panel>
  </>}</div>;
}
