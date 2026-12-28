import { AjudaCampo } from "@/components/Dica";
import { useCallback, useEffect } from "react";
import { Empty, Panel, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { formatarDataBR } from "../lib/rotulos";
import { consultarVisaoNutricional, listarFechamentosParaAlertas, type FechamentoAlerta, type ResumoNutricional } from "./api";
import { useConsulta } from "./consulta";
import { LinkNutricional, rotaNutricao } from "./componentes";
import { rotaFechamento, rotaOperacaoNutricional } from "./navegacao";
import { quantidadeNutricional, un } from "./quantidades";
import { consultarSituacaoFechamentos, MODELOS, type SituacaoLote } from "./situacaoFechamento";
import { BotaoProcessarDias } from "./BotaoProcessarDias";
import { LinkInterno } from "@/components/LinkInterno";
import { consultarCobertura, DIAS_ATENCAO, hrefProdutoEstoque, ingredientesEmFalta, nomeEstoqueDoIngrediente, textoCobertura, DIAS_ALERTA_VALIDADE } from "./coberturaEstoque";
import { ICONES_TABELA } from "../../../components/iconesTabela";

type Falta = ReturnType<typeof ingredientesEmFalta>[number];

/** Diferença entre conferido e previsto acima da qual o fechamento merece revisão. */
export const LIMITE_DIVERGENCIA = 0.2;

type Revisao = { fechamento: FechamentoAlerta; motivos: string[] };
/** Fechamentos confirmados com consumo muito diferente do previsto ou sem custo apurado. */
export function fechamentosParaRevisar(fechamentos: FechamentoAlerta[]): Revisao[] {
  return fechamentos.filter(f => f.status === "CONFIRMADO").map(f => {
    const motivos = (f.itens ?? []).flatMap(i => {
      const previsto = Number(i.quantidadePrevista), conferido = Number(i.quantidadeConfirmada);
      if (!(previsto > 0)) return [];
      const variacao = (conferido - previsto) / previsto;
      return Math.abs(variacao) > LIMITE_DIVERGENCIA ? [`${i.produto.nome}: conferido ${quantidadeNutricional(i.quantidadeConfirmada)} ${un(i.unidade)} para ${quantidadeNutricional(i.quantidadePrevista)} ${un(i.unidade)} previstos (${variacao > 0 ? "+" : "−"}${Math.round(Math.abs(variacao) * 100)}%)`] : [];
    });
    if (f.verValores && f.custoConhecido == null) motivos.push("Custo não apurado");
    return { fechamento: f, motivos };
  }).filter(r => r.motivos.length);
}

/** Alertas da nutrição: usados pela aba Alertas e pelo contador da aba. */
export async function carregarAlertasNutricao() {
    const resumo = consultarVisaoNutricional();
    // A leitura de estoque já pode começar quando chega o resumo, junto com os demais alertas.
    const [situacoes, visao, recentes, cobertura] = await Promise.all([
      consultarSituacaoFechamentos(), resumo, listarFechamentosParaAlertas(),
      resumo.then(v => consultarCobertura(v.lotes)).catch(() => null),
    ]);
    return { aFechar: situacoes.filter(s => s.dias > 0), aProcessar: situacoes.filter(s => (s.diarios?.dias ?? 0) > 0), semDieta: visao.lotes.filter(l => !l.vigente && l.lote.ativo !== false), revisar: fechamentosParaRevisar(recentes.itens), estoque: cobertura ? ingredientesEmFalta(cobertura, visao.lotes) : [], estoqueIndisponivel: !cobertura };
}

export function totalAlertasNutricao(d: Awaited<ReturnType<typeof carregarAlertasNutricao>>) {
  return d.aFechar.length + d.aProcessar.length + d.semDieta.length + d.revisar.length + d.estoque.length;
}

export function AlertasNutricao({ podeLancar, onTotal }: { podeLancar: boolean; onTotal?: (total: number) => void }) {
  const consulta = useConsulta(useCallback(carregarAlertasNutricao, []));
  useEffect(() => {
    if (!consulta.carregando) onTotal?.(consulta.dados ? totalAlertasNutricao(consulta.dados) : 0);
  }, [consulta.carregando, consulta.dados, onTotal]);
  if (consulta.carregando) return <EsqueletoTabela label="Carregando alertas da nutrição" colunas={3} linhas={4} />;
  if (consulta.erro) return <p role="alert" className="nutricao-aviso">{consulta.erro}</p>;
  const d = consulta.dados!;
  const nada = !d.estoqueIndisponivel && !totalAlertasNutricao(d);
  return <div className="nutricao-alertas">
    <div className="nutricao-alertas-controles">
    </div>
    {nada && <Panel className="nutricao-alertas-estado"><Empty>Nada precisa de atenção na nutrição agora.</Empty></Panel>}
    {d.aFechar.length > 0 && <Secao titulo="Consumo a fechar" total={d.aFechar.length} >
      <TabelaFinanceira icone={ICONES_TABELA.fechamento} compacta rotulo="Lotes com consumo a fechar" itens={d.aFechar} chaveDe={s => s.resumo.lote.id} colunas={[
        { chave: "lote", titulo: "Lote", principal: true, celula: (s: SituacaoLote) => <><LinkNutricional href={rotaNutricao({ aba: "lotes", loteId: s.resumo.lote.id })}>{s.resumo.lote.nome}</LinkNutricional><p className="nutricao-secundario">{s.resumo.lote.propriedade.nome}</p></> },
        { chave: "dias", titulo: "A fechar", celula: (s: SituacaoLote) => <strong>{formatarDataBR(s.inicio)} a {formatarDataBR(s.fim)}</strong> },
        ...(podeLancar ? [{ chave: "acao", titulo: "Ação", acoes: true, celula: (s: SituacaoLote) => <LinkNutricional className="nutricao-botao-secundario" href={rotaOperacaoNutricional("consumo", s.resumo.lote.id)}>Fechar período</LinkNutricional> }] : []),
      ]} />
    </Secao>}
    {d.aProcessar.length > 0 && <Secao titulo="Dias a processar" total={d.aProcessar.length}>
      <TabelaFinanceira icone={ICONES_TABELA.programacao} compacta rotulo="Lotes com dias a processar" itens={d.aProcessar} chaveDe={s => s.resumo.lote.id} colunas={[
        { chave: "lote", titulo: "Lote", principal: true, celula: (s: SituacaoLote) => <><LinkNutricional href={rotaNutricao({ aba: "lotes", loteId: s.resumo.lote.id })}>{s.resumo.lote.nome}</LinkNutricional><p className="nutricao-secundario">{s.resumo.lote.propriedade.nome}</p></> },
        { chave: "tipo", titulo: "Tipo de fechamento", celula: (s: SituacaoLote) => s.mensal ? MODELOS[s.mensal.modelo].rotulo : "—" },
        { chave: "dias", titulo: "A processar", celula: (s: SituacaoLote) => <strong>{formatarDataBR(s.diarios!.inicio)} a {formatarDataBR(s.diarios!.fim)}</strong> },
        ...(podeLancar ? [{ chave: "acao", titulo: "Ação", acoes: true, celula: (s: SituacaoLote) => <BotaoProcessarDias situacao={s} onProcessado={() => void consulta.carregar()} /> }] : []),
      ]} />
    </Secao>}
    {d.estoque.length > 0 && <Secao titulo="Estoque acabando ou vencendo" total={d.estoque.length} descricao={`Ingredientes das dietas vigentes que cobrem menos de ${DIAS_ATENCAO} dias com o efetivo de hoje, somando os lotes de animais que usam o mesmo saldo, ou que têm lotes de estoque que vencem antes do uso nos próximos ${DIAS_ALERTA_VALIDADE} dias. A disponibilidade sem apuração também aparece na lista.`}>
      <TabelaFinanceira icone={ICONES_TABELA.ingrediente} compacta rotulo="Ingredientes com estoque acabando ou vencendo" itens={d.estoque} chaveDe={i => i.chaveEstoque} colunas={[
        { chave: "produto", titulo: "Ingrediente", principal: true, celula: (i: Falta) => <>
          {i.origemLeite === "DO_SITIO" ? <strong>{nomeEstoqueDoIngrediente(i)}</strong>
            : <LinkInterno area="estoque" href={hrefProdutoEstoque(i.produtoId)}>{i.nome}</LinkInterno>}
          {i.sitio && <p className="nutricao-secundario">{i.sitio}</p>}
          {i.origemLeite === "DO_SITIO" && <p className="nutricao-secundario">{i.produtos.map(p => p.nome).join(", ")}</p>}
        </> },
        { chave: "cobre", titulo: "Cobre", celula: (i: Falta) => <><strong className={i.dias != null && i.dias < DIAS_ATENCAO ? "nutricao-alerta-texto" : undefined}>{i.origemLeite === "DE_OUTRO_SITIO" ? "Sem origem V5 no sítio" : textoCobertura(i.dias, i.saldo == null)}</strong>{i.vencendo > 0 && <p className="nutricao-secundario nutricao-alerta-texto">{quantidadeNutricional(String(Math.round(i.vencendo * 1000) / 1000))} {un(i.unidade)} vencem antes do uso</p>}</> },
        { chave: "saldo", titulo: "Saldo e consumo", celula: (i: Falta) => <>{i.saldo == null ? "—" : `${quantidadeNutricional(String(i.saldo))} ${un(i.unidade)}`}<p className="nutricao-secundario">{quantidadeNutricional(String(Math.round(i.consumoEstoqueDia * 1000) / 1000))} {un(i.unidade)}/dia</p></> },
        { chave: "lotes", titulo: "Lotes de animais", larguraFlexivel: true, celula: (i: Falta) => i.lotes.join(", ") },
        { chave: "acao", titulo: "Ação", acoes: true, celula: (i: Falta) => <LinkInterno area="estoque" aparencia="botao-secundario" href={i.origemLeite === "DO_SITIO" ? "/estoque" : hrefProdutoEstoque(i.produtoId)}>Ver no Estoque</LinkInterno> },
      ]} />
    </Secao>}
    {d.estoqueIndisponivel && <p className="nutricao-nota nutricao-alertas-estado" role="status">Não foi possível consultar o estoque das dietas agora.</p>}
    {d.semDieta.length > 0 && <Secao titulo="Lotes sem dieta vigente" total={d.semDieta.length}>
      <TabelaFinanceira icone={ICONES_TABELA.lote} compacta rotulo="Lotes sem dieta vigente" itens={d.semDieta} chaveDe={r => r.lote.id} colunas={[
        { chave: "lote", titulo: "Lote", principal: true, celula: (r: ResumoNutricional) => <><LinkNutricional href={rotaNutricao({ aba: "lotes", loteId: r.lote.id })}>{r.lote.nome}</LinkNutricional><p className="nutricao-secundario">{r.lote.propriedade.nome}</p></> },
        { chave: "animais", titulo: "Animais", alinhamento: "direita", celula: (r: ResumoNutricional) => r.lote.animaisAtivos },
        { chave: "programada", titulo: "Dieta programada", celula: (r: ResumoNutricional) => r.programada ? `${r.programada.dieta.nome} em ${formatarDataBR(r.programada.desde)}` : <span className="nutricao-secundario">Nenhuma</span> },
        ...(podeLancar ? [{ chave: "acao", titulo: "Ação", acoes: true, celula: (r: ResumoNutricional) => <LinkNutricional className="nutricao-botao-secundario" href={rotaOperacaoNutricional("atribuir", r.lote.id)}>Atribuir dieta</LinkNutricional> }] : []),
      ]} />
    </Secao>}
    {d.revisar.length > 0 && <Secao titulo="Fechamentos para revisar" total={d.revisar.length} descricao={`Entre os fechamentos confirmados mais recentes: consumo mais de ${Math.round(LIMITE_DIVERGENCIA * 100)}% diferente do previsto ou sem custo apurado.`}>
      <TabelaFinanceira icone={ICONES_TABELA.fechamento} compacta rotulo="Fechamentos para revisar" itens={d.revisar} chaveDe={r => r.fechamento.id} colunas={[
        { chave: "lote", titulo: "Lote e período", principal: true, larguraMinima: 200, celula: (r: Revisao) => <><LinkNutricional href={rotaFechamento(r.fechamento.id)}>{r.fechamento.lote.nome}</LinkNutricional><p className="nutricao-secundario">{r.fechamento.inicio.slice(0, 10) === r.fechamento.fim.slice(0, 10) ? formatarDataBR(r.fechamento.inicio) : `${formatarDataBR(r.fechamento.inicio)} a ${formatarDataBR(r.fechamento.fim)}`}</p></> },
        { chave: "motivo", titulo: "O que revisar", larguraFlexivel: true, celula: (r: Revisao) => <ul className="nutricao-motivos">{r.motivos.map(m => <li key={m}>{m}</li>)}</ul> },
        { chave: "acao", titulo: "Ação", acoes: true, celula: (r: Revisao) => <LinkNutricional className="nutricao-botao-secundario" href={rotaFechamento(r.fechamento.id)}>Ver fechamento</LinkNutricional> },
      ]} />
    </Secao>}
  </div>;
}

function Secao({ titulo, descricao, total, children }: { titulo: string; descricao?: string; total: number; children: React.ReactNode }) {
  return <Panel className="nutricao-alerta-secao overflow-hidden">
    <header className="nutricao-alerta-cabecalho">
      <h2>{titulo}{descricao && <> <AjudaCampo rotulo={`Sobre ${titulo.toLocaleLowerCase("pt-BR")}`} texto={descricao} /></>}</h2>
      <span className="nutricao-alerta-total">{total}</span>
    </header>
    {children}
  </Panel>;
}
