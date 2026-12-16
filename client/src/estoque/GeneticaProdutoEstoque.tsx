import { Dna } from "lucide-react";
import { Panel } from "../financeiro/financeiro-ui";
import { navegarPara } from "../router";
import { fracaoReduzida } from "../pecuaria/rebanho/lib/composicao";
import { linkFichaAnimal } from "../pecuaria/rebanho/lib/navegacao";
import type { GeneticaProdutoDTO, GenitorEstoqueDTO } from "./api";

function Genitor({ genitor, vazio }: { genitor: GenitorEstoqueDTO | null | undefined; vazio: string }) {
  if (!genitor) return <span className="text-ink-3">{vazio}</span>;
  const nome = [genitor.brinco, genitor.nome].filter(Boolean).join(" — ") || "Identificação não informada";
  return genitor.animalId
    ? <button type="button" onClick={() => navegarPara(linkFichaAnimal(genitor.animalId!))} className="break-words font-semibold text-mast hover:underline">{nome}</button>
    : <span className="break-words">{nome}</span>;
}

export function GeneticaProdutoEstoque({ genetica }: { genetica: GeneticaProdutoDTO }) {
  const composicao = [...(genetica.composicao ?? [])].sort((a, b) => b.fracao64 - a.fracao64);
  const soma = composicao.reduce((total, item) => total + item.fracao64, 0);
  const percentual = (fracao: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(fracao * 100 / 64)}%`;
  return <section className="mt-5" aria-labelledby="ficha-genetica"><Panel className="overflow-hidden">
    <div className="produto-ficha-secao-titulo"><h2 id="ficha-genetica" className="h2 flex items-center gap-2"><Dna size={20} aria-hidden="true" />Genética</h2></div>
    {genetica.tipo === "SEMEN" ? <div className="produto-genetica-conteudo"><dl><dt className="text-sm text-ink-3">Touro</dt><dd className="mt-1 text-sm"><Genitor genitor={genetica.touro} vazio="Não informado" /></dd></dl></div> :
      <div className="produto-genetica-conteudo produto-genetica-colunas">
        <section aria-label="Filiação"><h3 className="font-semibold">Filiação</h3><dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><dt className="text-sm text-ink-3">Mãe · Doadora</dt><dd className="mt-1 text-sm"><Genitor genitor={genetica.doadora} vazio="Não informada" /></dd></div>
          <div><dt className="text-sm text-ink-3">Pai · Touro</dt><dd className="mt-1 text-sm"><Genitor genitor={genetica.touro} vazio="Não informado" /></dd></div>
        </dl></section>
        <section aria-label="Composição racial prevista"><h3 className="font-semibold">Composição racial prevista</h3>
          {composicao.length ? <><ul className="mt-4 space-y-3.5 text-sm">{composicao.map(item => <li key={item.racaId}>
            <div className="flex flex-wrap items-baseline justify-between gap-3"><span className="min-w-0 break-words">{item.nome} <span className="text-ink-3">({item.sigla})</span></span><strong className="shrink-0 tabular-nums">{fracaoReduzida(item.fracao64)} · {percentual(item.fracao64)}</strong></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><div className="h-full rounded-full bg-[var(--cafe)]" style={{ width: `${item.fracao64 / 64 * 100}%` }} /></div>
          </li>)}</ul>{soma < 64 && <p className="mt-4 text-sm text-ink-3">Restante ({fracaoReduzida(64 - soma)} · {percentual(64 - soma)}) sem raça informada.</p>}</> : <p className="mt-4 text-sm text-ink-3">Sem composição racial prevista.</p>}
        </section>
      </div>}
  </Panel></section>;
}
