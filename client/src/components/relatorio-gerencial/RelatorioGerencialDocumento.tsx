/* Documento do relatório gerencial — o MESMO nó serve de pré-visualização e de
 * fonte do PDF (html2pdf). Identidade Terrano: papel creme, Newsreader nos
 * títulos, DM Sans no corpo, latão nos eyebrows. Estilos em base.css (.rg-*). */
import { forwardRef, type ReactNode } from "react";
import { TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { TerranoSymbol } from "../TerranoLogo";
import { fmtMoneyExact } from "../charts";
import { rotuloSaldoContas, ROTULO_ATIVIDADE, ROTULO_MES, ROTULO_REGIME, ROTULO_TIPO } from "./export";
import { rotuloSecao, secoesVisiveis } from "./template";
import type { BlocoCompromisso, RelatorioGerencialDTO, SecaoId, TemplateRelatorio } from "./types";

const dataBR = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
const dataHoraBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const money = (n: number) => fmtMoneyExact(n);
const sinal = (n: number) => (n < 0 ? "rg-neg" : n > 0 ? "rg-pos" : "");

function Vazio() {
  return <p className="rg-vazio">Sem registros no período</p>;
}

function Secao({ id, regime, children }: { id: SecaoId; regime: "Realizado" | "Previsto" | "Recorte"; children: ReactNode }) {
  const titulo = rotuloSecao(id);
  return (
    <section className="rg-secao rg-bloco" role="region" aria-labelledby={`rg-sec-${id}`}>
      <div className="rg-secao-cabecalho">
        <span className={`rg-regime rg-regime-${regime.toLowerCase()}`}>{regime}</span>
        <h2 id={`rg-sec-${id}`}>{titulo}</h2>
      </div>
      {children}
    </section>
  );
}

function Kpi({ rotulo, valor, className }: { rotulo: string; valor: string; className?: string }) {
  return <div className="rg-kpi"><span className="rg-kpi-rotulo">{rotulo}</span><strong className={className}>{valor}</strong></div>;
}

function TabelaCompromissos({ titulo, bloco }: { titulo: string; bloco: BlocoCompromisso }) {
  return (
    <div className="rg-bloco">
      <h3>{titulo} <small>{bloco.quantidade} {bloco.quantidade === 1 ? "título" : "títulos"} · vencido {money(bloco.vencido)} · a vencer {money(bloco.aVencer)}</small></h3>
      {bloco.itens.length === 0 ? <Vazio /> : (
        <TabelaFinanceira documento rotulo={`Compromissos ${titulo.toLowerCase()}`} itens={bloco.itens.map((i, indice) => ({ i, indice }))} chaveDe={({ i, indice }) => `${i.id}-${indice}`} rodape={{ descricao: "Total", valor: money(bloco.total) }} colunas={[
          { chave: "descricao", titulo: "Descrição", principal: true, celula: ({ i }) => i.descricao ?? "—" },
          { chave: "parceiro", titulo: "Fornecedor/cliente", celula: ({ i }) => i.fornecedor ?? "—" },
          { chave: "categoria", titulo: "Categoria", celula: ({ i }) => i.categoria },
          { chave: "vencimento", titulo: "Vencimento", celula: ({ i }) => <span className="rg-data">{dataBR(i.dataVencimento)}</span> },
          { chave: "valor", titulo: "Valor", alinhamento: "direita", celula: ({ i }) => money(i.valor) },
          { chave: "situacao", titulo: "Situação", celula: ({ i }) => i.vencido ? `Vencido há ${i.diasAtraso} d` : "A vencer" },
        ]} />
      )}
      {bloco.quantidade > bloco.itens.length && <p className="rg-nota">Lista limitada a {bloco.itens.length} títulos; os totais consideram todos os {bloco.quantidade}.</p>}
    </div>
  );
}

function renderSecao(id: SecaoId, dto: RelatorioGerencialDTO): ReactNode {
  switch (id) {
    case "resumo": {
      const r = dto.resumo;
      return (
        <Secao id={id} regime={r.entradas != null ? "Realizado" : "Previsto"}>
          {r.entradas != null && (
            <div className="rg-kpis">
              <Kpi rotulo="Entradas realizadas" valor={money(r.entradas)} />
              <Kpi rotulo="Saídas realizadas" valor={money(r.saidas ?? 0)} />
              <Kpi rotulo="Resultado do período" valor={money(r.resultado ?? 0)} className={sinal(r.resultado ?? 0)} />
              {r.saldoContasFinal != null && <Kpi rotulo={rotuloSaldoContas(dto, "Saldo das contas no fim do período")} valor={money(r.saldoContasFinal)} />}
            </div>
          )}
          {r.entradas != null && <p className="rg-nota">{r.nLancamentos ?? 0} lançamentos realizados no período.</p>}
          {r.aPagar != null && (
            <div className="rg-kpis rg-kpis-previsto">
              <Kpi rotulo="Previsto — a pagar" valor={money(r.aPagar)} />
              <Kpi rotulo="Previsto — a receber" valor={money(r.aReceber ?? 0)} />
            </div>
          )}
          {r.aPagar != null && <p className="rg-nota">Compromissos futuros não são somados ao saldo atual.</p>}
        </Secao>
      );
    }
    case "saldoContas": {
      const s = dto.saldoContas;
      if (!s) return null;
      return (
        <Secao id={id} regime="Realizado">
          {s.somenteSitiosModoContas && <p className="rg-nota">{rotuloSaldoContas(dto, "Saldo das contas")}</p>}
          {s.contas.length === 0 ? <Vazio /> : (
            <TabelaFinanceira documento rotulo="Saldo das contas" itens={s.contas} chaveDe={(c) => c.id} rodape={{ conta: "Total", inicial: money(s.total.saldoInicial), entradas: money(s.total.entradas), saidas: money(s.total.saidas), final: money(s.total.saldoFinal) }} colunas={[
              { chave: "conta", titulo: "Conta", principal: true, celula: (c) => c.nome },
              { chave: "banco", titulo: "Banco", celula: (c) => c.banco ?? "—" },
              { chave: "inicial", titulo: "Saldo inicial", alinhamento: "direita", celula: (c) => money(c.saldoInicial) },
              { chave: "entradas", titulo: "Entradas", alinhamento: "direita", celula: (c) => money(c.entradas) },
              { chave: "saidas", titulo: "Saídas", alinhamento: "direita", celula: (c) => money(c.saidas) },
              { chave: "final", titulo: "Saldo final", alinhamento: "direita", celula: (c) => <span className={sinal(c.saldoFinal)}>{money(c.saldoFinal)}</span> },
            ]} />
          )}
          <p className="rg-nota">Saldo inicial = saldo de abertura da conta + movimentos liquidados antes do período. Transferências entre contas movem saldo, mas não entram em entradas e saídas operacionais.</p>
        </Secao>
      );
    }
    case "entradasSaidas": {
      const e = dto.entradasSaidas;
      if (!e) return null;
      const temMovimento = e.total.entradas !== 0 || e.total.saidas !== 0;
      return (
        <Secao id={id} regime="Realizado">
          {!temMovimento ? <Vazio /> : (
            <TabelaFinanceira documento rotulo="Entradas e saídas por mês" itens={e.meses} chaveDe={(m) => m.mes} rodape={{ mes: "Total", entradas: money(e.total.entradas), saidas: money(e.total.saidas), resultado: <span className={sinal(e.total.resultado)}>{money(e.total.resultado)}</span> }} colunas={[
              { chave: "mes", titulo: "Mês", principal: true, celula: (m) => ROTULO_MES(m.mes) },
              { chave: "entradas", titulo: "Entradas", alinhamento: "direita", celula: (m) => money(m.entradas) },
              { chave: "saidas", titulo: "Saídas", alinhamento: "direita", celula: (m) => money(m.saidas) },
              { chave: "resultado", titulo: "Resultado", alinhamento: "direita", celula: (m) => <span className={sinal(m.resultado)}>{money(m.resultado)}</span> },
            ]} />
          )}
        </Secao>
      );
    }
    case "resultado": {
      const r = dto.resultado;
      if (!r) return null;
      return (
        <Secao id={id} regime="Realizado">
          {r.porAtividade.length === 0 || (r.receita === 0 && r.despesa === 0) ? <Vazio /> : (
            <TabelaFinanceira documento rotulo="Resultado por atividade" itens={r.porAtividade} chaveDe={(a) => a.atividade} rodape={{ atividade: "Total", receita: money(r.receita), despesa: money(r.despesa), resultado: <span className={sinal(r.resultado)}>{money(r.resultado)}</span> }} colunas={[
              { chave: "atividade", titulo: "Atividade", principal: true, celula: (a) => ROTULO_ATIVIDADE[a.atividade] ?? a.atividade },
              { chave: "receita", titulo: "Receita", alinhamento: "direita", celula: (a) => money(a.receita) },
              { chave: "despesa", titulo: "Despesas", alinhamento: "direita", celula: (a) => money(a.despesa) },
              { chave: "resultado", titulo: "Resultado", alinhamento: "direita", celula: (a) => <span className={sinal(a.resultado)}>{money(a.resultado)}</span> },
            ]} />
          )}
        </Secao>
      );
    }
    case "compromissos": {
      const c = dto.compromissos;
      if (!c) return null;
      return (
        <Secao id={id} regime="Previsto">
          <p className="rg-nota">Títulos em aberto com vencimento no período, posição em {dataBR(c.hoje)}. Não compõem o saldo realizado.</p>
          <TabelaCompromissos titulo="A pagar" bloco={c.aPagar} />
          <TabelaCompromissos titulo="A receber" bloco={c.aReceber} />
        </Secao>
      );
    }
    case "categorias": {
      const c = dto.categorias;
      if (!c) return null;
      return (
        <Secao id={id} regime="Realizado">
          <div className="rg-bloco">
            <h3>Por categoria</h3>
            {c.itens.length === 0 ? <Vazio /> : (
              <TabelaFinanceira documento rotulo="Saídas por categoria" itens={c.itens} chaveDe={(k) => k.categoria} colunas={[
                { chave: "categoria", titulo: "Categoria", principal: true, celula: (k) => k.categoria },
                { chave: "total", titulo: "Total", alinhamento: "direita", celula: (k) => money(k.total) },
                { chave: "pct", titulo: "% das saídas", alinhamento: "direita", celula: (k) => `${k.pct.toLocaleString("pt-BR")}%` },
              ]} />
            )}
          </div>
          <div className="rg-bloco">
            <h3>Por centro de custo</h3>
            {c.centros.length === 0 ? <Vazio /> : (
              <TabelaFinanceira documento rotulo="Saídas por centro de custo" itens={c.centros} chaveDe={(k) => k.centro} colunas={[
                { chave: "centro", titulo: "Centro de custo", principal: true, celula: (k) => k.centro },
                { chave: "total", titulo: "Total", alinhamento: "direita", celula: (k) => money(k.total) },
                { chave: "pct", titulo: "% das saídas", alinhamento: "direita", celula: (k) => `${k.pct.toLocaleString("pt-BR")}%` },
              ]} />
            )}
          </div>
        </Secao>
      );
    }
    case "operacoes": {
      const comMovimento = dto.operacoes.filter((o) => o.quantidade > 0);
      return (
        <Secao id={id} regime="Recorte">
          {comMovimento.length === 0 ? <Vazio /> : (
            <TabelaFinanceira documento rotulo="Operações do período" itens={comMovimento} chaveDe={(o) => o.tipo} colunas={[
              { chave: "tipo", titulo: "Tipo", principal: true, celula: (o) => ROTULO_TIPO[o.tipo] },
              { chave: "quantidade", titulo: "Quantidade", alinhamento: "direita", celula: (o) => o.quantidade },
              { chave: "valor", titulo: "Valor", alinhamento: "direita", celula: (o) => money(o.valor) },
              { chave: "total", titulo: "Entra nos totais", celula: (o) => o.entraNoTotal ? "Sim" : "Não" },
            ]} />
          )}
          <p className="rg-nota">Estornos, liquidações parciais, transferências e compromissos em aberto são listados para auditoria e não inflam os totais realizados.</p>
        </Secao>
      );
    }
    case "rastreabilidade": {
      const r = dto.rastreabilidade;
      return (
        <Secao id={id} regime="Recorte">
          <dl className="rg-lista">
            <div><dt>Lançamentos no recorte</dt><dd>{r.totalLancamentos}</dd></div>
            <div><dt>Estornados (fora dos totais)</dt><dd>{r.estornados}</dd></div>
            <div><dt>Com número de documento</dt><dd>{r.comDocumento}</dd></div>
            <div><dt>Sem número de documento</dt><dd>{r.semDocumento}</dd></div>
            <div><dt>Com nota fiscal anexada</dt><dd>{r.comNotaFiscal}</dd></div>
            <div><dt>Sem nota fiscal anexada</dt><dd>{r.semNotaFiscal}</dd></div>
            <div><dt>Sem centro de custo (transferências)</dt><dd>{r.semCentroCusto}</dd></div>
            <div><dt>Meses fechados</dt><dd>{r.mesesFechados.map(ROTULO_MES).join(", ") || "nenhum"}</dd></div>
            <div><dt>Meses abertos</dt><dd>{r.mesesAbertos.map(ROTULO_MES).join(", ") || "nenhum"}</dd></div>
          </dl>
        </Secao>
      );
    }
  }
}

export const RelatorioGerencialDocumento = forwardRef<HTMLDivElement, { dto: RelatorioGerencialDTO; template: TemplateRelatorio }>(
  function RelatorioGerencialDocumento({ dto, template }, ref) {
    const escopo = dto.meta.propriedade?.nome ?? "Consolidado (todas as propriedades)";
    const periodo = `${dataBR(dto.meta.periodo.inicio)} a ${dataBR(dto.meta.periodo.fim)}`;
    const regime = `Regime: ${ROTULO_REGIME[dto.meta.regime]}`;
    return (
      <article ref={ref} className="rg-doc">
        <header className="rg-capa rg-bloco">
          <div className="rg-marca"><TerranoSymbol size={34} tone="light" strokeWidth={4.4} /><span>Terrano · Fazenda Rio Novo</span></div>
          <p className="rg-eyebrow">Financeiro · Relatório gerencial</p>
          <h1>{template.titulo}</h1>
          {template.subtitulo && <p className="rg-subtitulo">{template.subtitulo}</p>}
          <p className="rg-meta">Gerado em {dataHoraBR(dto.meta.geradoEm)} · {escopo} · Período {periodo} · {regime}</p>
        </header>
        {secoesVisiveis(template, dto.meta.regime).map((id) => <div key={id}>{renderSecao(id, dto)}</div>)}
        {template.observacoes && (
          <section className="rg-secao rg-bloco" aria-label="Observações">
            <div className="rg-secao-cabecalho"><h2>Observações</h2></div>
            <p className="rg-observacoes">{template.observacoes}</p>
          </section>
        )}
        <footer className="rg-rodape">
          Filtros: {escopo} · {periodo} · {regime}. Valores em reais, regime de caixa; estornos excluídos. Documento gerencial, sem valor contábil ou fiscal.
        </footer>
      </article>
    );
  },
);
