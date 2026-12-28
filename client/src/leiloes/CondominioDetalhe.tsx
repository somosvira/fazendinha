// Detalhe de um condomínio: composição atual, nossas parcelas, origem e histórico de versões.
import { brl, Button } from "../financeiro/financeiro-ui";
import { navegarPara } from "../router";
import { linkFichaAnimal } from "../pecuaria/rebanho/lib/navegacao";
import { formatarPct, type Condominio } from "./api";
import { BarraComposicao, EtiquetaLocal } from "./Condominios";

const dataBR = (iso: string | null | undefined) => (iso ? iso.split("-").reverse().join("/") : "—");
const ORIGEM: Record<string, string> = { COMPRA_LEILAO: "Compra em leilão", COMPRA_PARTICULAR: "Compra particular", VENDA_COTA: "Venda de cota", COMPRA_COTA: "Compra de cota", AJUSTE: "Ajuste de percentuais" };

export function CondominioDetalhe({ condominio: c, verValores, podeLancar, podeVerFinanceiro, podeVerRebanho, onAjustar, carregandoSocios }: {
  condominio: Condominio; verValores: boolean; podeLancar: boolean; podeVerFinanceiro: boolean; podeVerRebanho: boolean; onAjustar: () => void;
  carregandoSocios?: boolean;
}) {
  const sub = [c.animal.sexo === "F" ? "Fêmea" : c.animal.sexo === "M" ? "Macho" : null, c.animal.brinco ? `Brinco ${c.animal.brinco}` : null, c.animal.registro ? `Registro ${c.animal.registro}` : null].filter(Boolean).join(" · ");
  return <div className="grid min-w-0 grid-cols-1 gap-4 [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink">{c.animal.nome}</h1>
        {sub && <p className="mt-1 text-sm text-ink-3">{sub}</p>}
        <p className="mt-2">{c.encerradoEm ? <span className="lei-local encerrado">Encerrado em {dataBR(c.encerradoEm)}</span> : <EtiquetaLocal onde={c.onde} />}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {podeVerRebanho && c.animal.animalId && !c.encerradoEm && <Button secondary onClick={() => navegarPara(linkFichaAnimal(c.animal.animalId!))}>Ficha do animal</Button>}
        {podeLancar && !c.encerradoEm && <Button secondary carregando={carregandoSocios} onClick={onAjustar}>Ajustar percentuais</Button>}
      </div>
    </header>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="lei-painel" aria-labelledby="lei-comp">
        <h2 id="lei-comp">{c.encerradoEm ? "Última composição" : "Composição atual"} {c.vigenteDesde && <span className="font-normal text-ink-3">desde {dataBR(c.vigenteDesde)}</span>}</h2>
        {c.encerradoEm && <p className="mb-2 text-sm text-ink-3">Não temos mais parte neste animal.</p>}
        <BarraComposicao socios={c.socios} />
        <ul className="lei-legenda">{c.socios.map((s, i) => <li key={`${s.parceiroId ?? "nos"}-${i}`} className={s.propria ? "nossa" : ""}><span className="lei-ponto" data-ordem={i % 5} /><span>{s.propria ? <strong>Nós</strong> : s.nome}</span><span className="tabular-nums">{formatarPct(s.percentual)}</span></li>)}</ul>
      </section>

      <section className="lei-painel" aria-labelledby="lei-parc">
        <h2 id="lei-parc">Nossas parcelas</h2>
        {c.origem?.operacao.status === "CANCELADA" ? <p className="text-sm text-ink-3">Compra estornada no Financeiro. Não há parcelas a pagar.</p> : <>
        <div className="mb-2 flex justify-between gap-2 text-sm"><span><strong>{c.pagas} de {c.totalParcelas}</strong> pagas</span>{verValores && (Number(c.aPagar ?? 0) > 0 ? <span><strong>{brl(c.aPagar ?? null)}</strong> a pagar</span> : <span className="font-semibold text-primary">Quitado</span>)}</div>
        <span className="lei-progresso" aria-hidden><span style={{ width: `${c.totalParcelas ? (c.pagas / c.totalParcelas) * 100 : 0}%` }} /></span>
        {!verValores && <p className="mt-2 text-sm text-ink-3">Os valores ficam ocultos pelo seu acesso.</p>}
        {verValores && !!c.proximasParcelas?.length && <div className="lei-rolagem-parcelas" tabIndex={0} role="region" aria-label="Parcelas a pagar">
        <table className="lei-parcelas mt-3" aria-label="Próximas parcelas">
          <thead><tr><th>Próximas</th><th>Vencimento</th><th className="text-right">Nossa parte</th></tr></thead>
          <tbody>{c.proximasParcelas.map((p, i) => <tr key={i}><td>{p.descricao}</td><td>{dataBR(p.vencimento)}</td><td className="text-right">{brl(p.valor)}</td></tr>)}</tbody>
        </table></div>}
        </>}
        {podeVerFinanceiro && c.origem && <button type="button" className="mt-2 text-sm font-semibold text-primary underline" onClick={() => navegarPara(`/financeiro/operacoes/${c.origem!.operacao.id}`)}>Ver a compra #{c.origem.operacao.numero} no Financeiro</button>}
      </section>

      <section className="lei-painel" aria-labelledby="lei-orig">
        <h2 id="lei-orig">Origem</h2>
        {c.origem ? <dl className="lei-origem">
          <div><dt>Leilão</dt><dd>{c.origem.leilao} · lote {c.origem.lote}</dd></div>
          <div><dt>Data</dt><dd>{dataBR(c.origem.data)}</dd></div>
          <div><dt>Leiloeira</dt><dd>{c.origem.leiloeira}</dd></div>
          {c.origem.vendedor && <div><dt>Vendedor</dt><dd>{c.origem.vendedor}</dd></div>}
          {verValores && c.origem.notaCheia && <div><dt>Nota cheia</dt><dd>{brl(c.origem.notaCheia)} ({c.origem.parcelas} × {brl(c.origem.lanceParcela ?? null)}{Number(c.origem.comissaoPct) > 0 ? ` + ${formatarPct(c.origem.comissaoPct)} de comissão` : ""})</dd></div>}
          {c.origem.operacao.status === "CANCELADA" && <div><dt>Compra</dt><dd>Estornada no Financeiro</dd></div>}
        </dl> : <p className="text-sm text-ink-3">Sem arremate de origem.</p>}
      </section>

      <section className="lei-painel" aria-labelledby="lei-hist">
        <h2 id="lei-hist">Histórico da composição</h2>
        <ol className="lei-historico">{c.historico.map((h, i) => <li key={h.id}>
          <span className="lei-hist-data">{dataBR(h.vigenteDesde)}</span>
          <div>
            <strong>{ORIGEM[h.origem] ?? h.origem}</strong>{i === 0 && !c.encerradoEm && <span className="lei-vigente">vigente</span>}
            <p>{h.cotas.map((q) => `${q.propria ? "Nós" : q.nome} ${formatarPct(q.percentual)}`).join(" · ")}</p>
            {h.motivo && <p className="text-ink-3">Motivo: {h.motivo}</p>}
            {h.autor && <p className="text-xs text-ink-3">Registrado por {h.autor}</p>}
          </div>
        </li>)}</ol>
      </section>
    </div>
  </div>;
}
