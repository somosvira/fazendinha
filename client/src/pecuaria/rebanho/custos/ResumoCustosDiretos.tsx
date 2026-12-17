import { ArrowLeft, CircleDollarSign } from "lucide-react";
import { ContextoModaisFicha, ModalTerrano } from "@/components/ModalTerrano";
import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import { rotaFechamento } from "../nutricao/navegacao";
import { navegarPara } from "../../../router";
import { AjudaCampo } from "../../../components/Dica";
import { useContext, useRef, useState } from "react";
import { CustosDiretos } from "./CustosDiretos";
import type { EscopoCustos, ProcedimentoCusto, ParcelaProcedimento } from "./api";
import { Paginacao } from "../ui";
import { LinkInterno } from "../../../components/LinkInterno";
import { linkOperacaoFinanceira } from "../../../financeiro/navegacao";
import { brl, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { Button } from "../../../components/ui/button";
import { descricaoCusto } from "./apresentacao";
import type { Componente, CustosDTO } from "./api";

const rotulos: Record<string, string> = {
  VALIDO: "Válido", ATIVA: "Ativa", CONFIRMADO: "Confirmado", INTERROMPIDA: "Interrompida",
  COMPLETO: "Completo", PARCIAL: "Parcial", DESCONHECIDO: "Desconhecido", OCULTO: "Valores ocultos", CONHECIDO: "Conhecido",
  NAO_APLICAVEL: "Não aplicável", INCLUIDO_PACOTE: "Incluído no pacote", REPRODUCAO: "Reprodução", SANIDADE: "Sanidade", ROTINA: "Rotina/manutenção",
};

function linkFato(c: Componente, propriedadeId: number) {
  if (c.tipoFonte === "MANEJO") return `/pecuaria/rebanho/animais/${encodeURIComponent(c.animalId)}`;
  if (c.tipoFonte === "NUTRICAO") return `/pecuaria/rebanho/animais/${encodeURIComponent(c.animalId)}#nutricao`;
  const query = new URLSearchParams({ animalId: c.animalId, propriedadeId: String(propriedadeId) });
  if (c.tipoFonte === "TENTATIVA") {
    query.set("fatoId", c.fonteId);
    return `/pecuaria/reproducao?${query}`;
  }
  query.set("detalheTipo", c.tipoFonte === "APLICACAO" ? "aplicacao" : c.tipoFonte === "EXAME" ? "exame" : "execucao");
  query.set("detalheId", c.fonteId);
  return `/pecuaria/sanidade?${query}`;
}

function linkOrigem(c: Componente, propriedadeId: number) {
  return c.natureza === "SERVICO" ? linkOperacaoFinanceira(c.origemId!) : `/estoque?movimentoId=${encodeURIComponent(c.origemId!)}&propriedadeId=${propriedadeId}`;
}

type Props = {
  listaComposicao?: boolean;
  mostrarMediaPorTentativa?:boolean;
  secoesEstaticas?: boolean;
  aoMudarPaginaPreparos?:(pagina:number)=>void;
  fatoEmConsulta?: Pick<Componente, "tipoFonte" | "fonteId">;
  linksJaExibidos?: readonly string[];
  dados: CustosDTO;
  propriedadeId: number;
  porAnimal: boolean;
  tentativaId?: string;
  comRecorte: boolean;
  pagina: number;
  aoMudarPagina: (pagina: number) => void;
};

export function ResumoCustosDiretos({ listaComposicao = false, mostrarMediaPorTentativa=false, secoesEstaticas=false, dados, aoMudarPaginaPreparos, propriedadeId, porAnimal, tentativaId, comRecorte, pagina, aoMudarPagina, fatoEmConsulta, linksJaExibidos = [] }: Props) {
  const animal = useContext(ContextoModaisFicha);
  const [procedimento, setProcedimento] = useState<ProcedimentoCusto | null>(null);
  const origemDetalhe = useRef<HTMLButtonElement | null>(null);
  const escopoProcedimento=(p:ProcedimentoCusto):EscopoCustos=>p.tipoFonte==="NUTRICAO"?{}:({[({TENTATIVA:"tentativaId",APLICACAO:"aplicacaoId",EXAME:"exameId",PARTICIPACAO:"participacaoId",MANEJO:"manejoId"} as const)[p.tipoFonte]]:p.fonteId});
  const mostrarFato = (c: Componente) => !fatoEmConsulta || c.tipoFonte !== fatoEmConsulta.tipoFonte || c.fonteId !== fatoEmConsulta.fonteId;
  const mostrarOrigem = (c: Componente) => !!c.origemId && dados.situacao !== "OCULTO" && !linksJaExibidos.includes(linkOrigem(c, propriedadeId));
  const temAcoes = dados.componentes.some(c => mostrarFato(c) || mostrarOrigem(c));
  const vazio = dados.totalComponentes === 0 && dados.situacao !== "OCULTO";
  const moeda=(valor:string|null|undefined)=>dados.situacao==="OCULTO"?"Valores ocultos":valor==null?"Não apurado":brl(Number(valor));
  const media=dados.mediaPorTentativa;
  const parcela=(p:ParcelaProcedimento)=>dados.situacao==="OCULTO"?"Valores ocultos":p.situacao==="NAO_APLICAVEL"?"Não aplicável":p.situacao==="INCLUIDO_PACOTE"?"Incluído no pacote":moeda(p.totalConhecido);
  const limitacoes = dados.limitacoes.map((limitacao, indice) => <p key={indice}>{limitacao}</p>);
  const contextoCobertura = porAnimal ? "Período pela data do fato." : "Os custos compõem os mesmos fatos da tentativa ou do protocolo em outras consultas.";
  return <>
    {mostrarMediaPorTentativa&&<><dl className="repro-metricas custos-ficha-metricas"><div><dt>Total conhecido</dt><dd>{moeda(dados.totalConhecido)}</dd><small>{dados.situacao==="OCULTO"?"Valores ocultos":dados.cobertura==="COMPLETO"?"Composição completa":"Custo parcial ou não apurado"}</small></div><div><dt>Material</dt><dd>{moeda(dados.totaisNatureza?.material)}</dd></div><div><dt>Serviços vinculados</dt><dd>{moeda(dados.totaisNatureza?.servico)}</dd></div><div><dt>Custo médio por tentativa</dt><dd>{moeda(media?.mediaConhecida)}</dd><small>{media?`${media.tentativas} tentativa${media.tentativas===1?"":"s"} no período · ${media.situacao==="OCULTO"?"Valores ocultos":media.cobertura==="COMPLETO"?"Custo conhecido":"Custo conhecido parcial ou desconhecido"}`:"Base não informada"}</small></div></dl>
      <div className="space-y-1 text-sm text-ink-3">
        {limitacoes}
      </div>
    </>}
    {!mostrarMediaPorTentativa && <section className="custos-cobertura" aria-label="Cobertura dos custos">
      {vazio ? <p><strong>Nenhum custo neste recorte</strong></p> : <p><strong>{rotulos[dados.situacao] ?? dados.situacao}</strong>{dados.situacao !== "OCULTO" && <> · {dados.totalConhecido == null ? "Valor ainda não comprovado" : `${brl(Number(dados.totalConhecido))}${dados.cobertura !== "COMPLETO" ? " de parcelas conhecidas" : ""}`}</>}</p>}
      <span className="custos-contagem">{dados.totalComponentes} {dados.totalComponentes === 1 ? "componente" : "componentes"}</span>
      {dados.situacao === "OCULTO" && <p className="mt-1 text-sm text-ink-3">Você não tem permissão para visualizar os valores deste item.</p>}
      {secoesEstaticas ? <div className="space-y-1 text-sm text-ink-3"><p>{contextoCobertura}</p>{limitacoes}</div>
        : <span className="custos-contagem">Cobertura <AjudaCampo rotulo="Ajuda sobre cobertura dos custos" texto={<>{limitacoes}</>}/></span>}
      {dados.componentesPendentes > 0 && <p>{dados.componentesPendentes} componente(s) com valor pendente.</p>}
    </section>}
    {dados.totalIntegral && comRecorte && <p className="text-sm">Total sem filtro: {dados.totalIntegral.situacao === "OCULTO" ? "Valores ocultos" : dados.totalIntegral.totalConhecido == null ? "Valor ainda não comprovado" : brl(Number(dados.totalIntegral.totalConhecido))}</p>}
    {mostrarMediaPorTentativa&&dados.procedimentos&&!!dados.procedimentos.total&&<><div className="overflow-x-auto rounded-lg border border-border"><TabelaFinanceira compacta rotulo="Custos diretos por fato" itens={dados.procedimentos.itens} chaveDe={p=>p.chave} colunas={[{chave:"data",titulo:"Data",resumo:true,celula:p=>p.data.split("-").reverse().join("/")},{chave:"fato",titulo:"Fato",principal:true,larguraMinima:200,celula:p=>descricaoCusto(p.descricao)},{chave:"material",titulo:"Material",alinhamento:"direita",celula:p=>parcela(p.material)},{chave:"servico",titulo:"Serviço",alinhamento:"direita",celula:p=>parcela(p.servico)},{chave:"total",titulo:"Total conhecido",alinhamento:"direita",valor:true,larguraMinima:150,celula:p=><>{moeda(p.totalConhecido)}{p.cobertura!=="COMPLETO"&&p.situacao!=="OCULTO"&&<small className="block text-ink-3">Composição {p.cobertura==="PARCIAL"?"parcial":"desconhecida"}</small>}</>},{chave:"acoes",titulo:"Ações",acoes:true,celula:p=><Button disabled={p.tipoFonte==="NUTRICAO"&&!p.fechamentoId} onClick={evento => {
      if (p.tipoFonte === "NUTRICAO") {
        if (p.fechamentoId) navegarPara(rotaFechamento(p.fechamentoId));
      } else { origemDetalhe.current = evento.currentTarget; setProcedimento(p); }
    }}>Detalhes</Button>}]} /></div>{dados.procedimentos.total>10&&<Paginacao paginaAtual={dados.procedimentos.pagina} totalPaginas={Math.ceil(dados.procedimentos.total/10)} totalItens={dados.procedimentos.total} itensPorPagina={10} onPaginaChange={aoMudarPagina} rotulo="fatos" idSelect="custos-fatos-ficha"/>}</>}
    {procedimento && procedimento.tipoFonte !== "NUTRICAO" && <ModalTerrano
      titulo="Composição do custo"
      contexto={[animal, descricaoCusto(procedimento.descricao), procedimento.data.split("-").reverse().join("/")].filter(Boolean).join(" · ")}
      icone={CircleDollarSign} largura="ampla" className="z-[1300]" overlayClassName="z-[1290]"
      onFechar={() => setProcedimento(null)}
      onCloseAutoFocus={evento => {
        const origem = origemDetalhe.current;
        if (!origem?.isConnected) return;
        evento.preventDefault();
        origem.focus({ preventScroll: true });
      }}
      rodape={<div className="flex justify-end"><Button variant="outline" onClick={() => setProcedimento(null)}>
        <ArrowLeft aria-hidden />Voltar aos custos
      </Button></div>}>
      <CustosDiretos {...escopoProcedimento(procedimento)} propriedadeId={propriedadeId} podeLancar={false} secoesEstaticas listaComposicao mostrarTitulo={false}/>
    </ModalTerrano>}
    {(!mostrarMediaPorTentativa || !dados.procedimentos) && !!dados.componentes.length && listaComposicao &&
      <ul className="grid gap-2" aria-label="Componentes do custo direto registrado">
        {dados.componentes.map(item => <li key={item.chave} className="grid min-w-0 gap-3 rounded-lg border border-border p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0 break-words">
              <strong>{descricaoCusto(item.descricao)}</strong>
              <p className="text-ink-3">{item.data.split("-").reverse().join("/")} · {item.natureza === "MATERIAL" ? "Material" : "Serviço/procedimento"}</p>
            </div>
            <strong className="tabular-nums">{dados.situacao === "OCULTO" ? "Valores ocultos" : item.valor != null ? moeda(item.valor) : rotulos[item.estado] ?? item.estado}</strong>
          </div>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div><dt className="text-ink-3">Finalidade</dt><dd>{item.finalidade ? rotulos[item.finalidade] ?? item.finalidade : "A classificar"}</dd></div>
            <div><dt className="text-ink-3">Situação do fato</dt><dd>{rotulos[item.estadoFato] ?? item.estadoFato}</dd></div>
            {item.periodoConsumo && <div className="sm:col-span-2"><dt className="text-ink-3">Consumo</dt><dd>
              {item.periodoConsumo.inicio.split("-").reverse().join("/")} a {item.periodoConsumo.fim.split("-").reverse().join("/")}
            </dd></div>}
          </dl>
          {(mostrarFato(item) || mostrarOrigem(item)) && <div className="flex flex-wrap gap-2">
            {mostrarFato(item) && <LinkInterno aparencia="botao-secundario" area="pecuaria" href={linkFato(item, propriedadeId)}>Ver fato de origem</LinkInterno>}
            {mostrarOrigem(item) && <LinkInterno aparencia="botao-secundario" area={item.natureza === "SERVICO" ? "financeiro" : "estoque"}
              href={linkOrigem(item, propriedadeId)}>{item.natureza === "SERVICO" ? "Ver Serviço" : "Ver movimento"}</LinkInterno>}
          </div>}
        </li>)}
      </ul>}
    {(!mostrarMediaPorTentativa||!dados.procedimentos)&&!!dados.componentes.length && !listaComposicao && <div className="overflow-x-auto rounded-lg border border-border">
      <TabelaFinanceira compacta rotulo="Componentes do custo direto registrado" itens={dados.componentes} chaveDe={i => i.chave} colunas={[
        { chave: "data", titulo: "Data", resumo: true, celula: i => <span className="whitespace-nowrap">{i.data.split("-").reverse().join("/")}</span> },
        { chave: "fato", titulo: "Fato de origem", principal: true, larguraMinima: 200, celula: i => <>{descricaoCusto(i.descricao)}{i.periodoConsumo && <p className="mt-1 text-xs text-ink-3">Consumo: {i.periodoConsumo.inicio.split("-").reverse().join("/")} a {i.periodoConsumo.fim.split("-").reverse().join("/")}</p>}</> },
        { chave: "componente", titulo: "Componente", celula: i => i.natureza === "MATERIAL" ? "Material" : "Serviço/procedimento" },
        { chave: "finalidade", titulo: "Finalidade", celula: i => i.finalidade ? rotulos[i.finalidade] ?? i.finalidade : "Finalidade a classificar" },
        { chave: "situacao", titulo: "Situação", noTitulo: true, celula: i => <span className="inline-flex rounded-full border border-border bg-muted/40 px-2 py-1 text-xs">{rotulos[i.estadoFato] ?? i.estadoFato}</span> },
        { chave: "valor", titulo: "Valor", alinhamento: "direita", celula: i => <span className="whitespace-nowrap tabular-nums">{dados.situacao === "OCULTO" ? "Valores ocultos" : i.valor != null ? brl(Number(i.valor)) : rotulos[i.estado] ?? i.estado}</span> },
        ...(temAcoes ? [{ chave: "acoes", titulo: "Ações", acoes: true, larguraMinima: 180, celula: (i: (typeof dados.componentes)[number]) => <div className="flex flex-col items-start gap-2">
          {mostrarFato(i) && <LinkInterno aparencia="botao-secundario" area="pecuaria" href={linkFato(i, propriedadeId)}>Ver fato de origem</LinkInterno>}
          {mostrarOrigem(i) && <LinkInterno aparencia="botao-secundario" area={i.natureza === "SERVICO" ? "financeiro" : "estoque"} href={linkOrigem(i, propriedadeId)}>{i.natureza === "SERVICO" ? "Ver Serviço" : "Ver movimento"}</LinkInterno>}
        </div> }] : []),
      ]} />
    </div>}
    {!dados.componentes.length && dados.totalComponentes > 0 && <p>Nenhum componente nesta página.</p>}
    {(!mostrarMediaPorTentativa||!dados.procedimentos)&&dados.totalComponentes > dados.limite && <PaginacaoTerrano pagina={pagina} totalPaginas={Math.ceil((dados.totalComponentes) / dados.limite)} total={dados.totalComponentes} porPagina={dados.limite} rotulo="Páginas dos componentes" substantivo="componentes" onPagina={aoMudarPagina} />}
    {(dados.atribuicoesPaginadas?.total || dados.atribuicoesPreparos.some(a => a.aAtribuir)) && !tentativaId && <section className="custos-preparos" aria-label="Preparatórios a atribuir">
      <header><h4>Preparatórios a atribuir </h4><span>{dados.atribuicoesPaginadas?.total ?? dados.atribuicoesPreparos.filter(a => a.aAtribuir).length} registros</span></header>
      <dl className="custos-preparos-linhas">{dados.atribuicoesPreparos.filter(a => a.aAtribuir).map(a => <div key={`${a.tipo}:${a.fonteId}`}>
        <dt>{descricaoCusto(a.descricao)}</dt>
        <dd>{dados.situacao === "OCULTO" ? "Valores ocultos" : a.parcelas.filter(p => p.restante != null && Number(p.restante) > 0).map(p => `${p.natureza === "MATERIAL" ? "Material" : "Serviço"}: ${brl(Number(p.restante))} a atribuir`).join(" · ") || "Valor pendente de comprovação ou atribuição"}</dd>
      </div>)}</dl>
      {!dados.atribuicoesPreparos.some(a=>a.aAtribuir)&&<p>Nenhum preparatório pendente nesta página.</p>}
      {dados.atribuicoesPaginadas&&dados.atribuicoesPaginadas.total>10&&aoMudarPaginaPreparos&&<Paginacao paginaAtual={dados.atribuicoesPaginadas.pagina} totalPaginas={Math.max(1,Math.ceil(dados.atribuicoesPaginadas.total/10))} totalItens={dados.atribuicoesPaginadas.total} itensPorPagina={10} onPaginaChange={aoMudarPaginaPreparos} rotulo="preparatórios" idSelect="custos-preparos-pagina"/>}
    </section>}
  </>;
}
