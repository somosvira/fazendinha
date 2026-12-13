import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { useCallback } from "react";
import { Leaf } from "lucide-react";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { consultarEstoqueLeiteNutricional, consultarVisaoNutricional, listarDietas } from "./api";
import { useConsulta } from "./consulta";
import { LinkNutricional, rotaNutricao } from "./componentes";
import { quantidadeNutricional } from "./quantidades";
import { calcularCobertura, DIAS_ATENCAO, diasDeCobertura, textoCobertura } from "./coberturaEstoque";
import { ICONES_TABELA } from "../../../components/iconesTabela";

const qtd = (n: number) => quantidadeNutricional(String(Math.round(n * 1000) / 1000));
type Uso = { loteId: string; lote: string; sitio: string; propriedadeId: number; receita: string; versao: number; porCabeca: number; animais: number; porDia: number; unidade: string };

/** Lotes de animais cujas dietas vigentes usam o produto, o consumo diário somado e para quantos dias o saldo exibido dá. */
export function UsoProdutoDietas({ produtoId, propriedadeId, saldo, unidade }: { produtoId: string; propriedadeId?: number | null; saldo: number; unidade: string }) {
  const consulta = useConsulta(useCallback(async () => {
    const [visao, dietas] = await Promise.all([consultarVisaoNutricional(propriedadeId === null), listarDietas()]);
    const porDieta = new Map(dietas.map(d => [d.id, d]));
    const usos = visao.lotes.flatMap((r): Uso[] => {
      if (!r.vigente || (propriedadeId != null && r.lote.propriedadeId !== propriedadeId)) return [];
      const item = porDieta.get(r.vigente.dieta.id)?.itens.find(i => i.produtoId === produtoId);
      if (!item) return [];
      const porCabeca = Number(item.quantidadeCabecaDia);
      return [{ loteId: r.lote.id, lote: r.lote.nome, sitio: r.lote.propriedade.nome, propriedadeId: r.lote.propriedadeId, receita: r.vigente.dieta.nome, versao: r.vigente.dieta.versao, porCabeca, animais: r.lote.animaisAtivos, porDia: porCabeca * r.lote.animaisAtivos, unidade: item.unidade }];
    });
    const podeSerLeite = propriedadeId === null && usos.length > 0
      && dietas.some(d => d.usaLeiteProprio && d.itens.some(i => i.produtoId === produtoId));
    const estoqueLeite = podeSerLeite ? await consultarEstoqueLeiteNutricional() : undefined;
    if (!estoqueLeite?.produtoIds.includes(produtoId)) return { usos, leitePorSitio: null };

    const cobertura = calcularCobertura(visao.lotes, dietas, new Map([[null, []]]), undefined, undefined, estoqueLeite);
    const porSitio = new Map<number, { sitio: string; saldo: number | null; porDia: number; semOrigem: boolean }>();
    for (const u of usos) {
      const ingrediente = cobertura.get(u.loteId)?.ingredientes.find(i => i.produtoId === produtoId);
      if (!ingrediente) continue;
      porSitio.set(u.propriedadeId, {
        sitio: u.sitio, saldo: ingrediente.saldo, porDia: ingrediente.consumoEstoqueDia,
        semOrigem: ingrediente.origemLeite === "DE_OUTRO_SITIO",
      });
    }
    return { usos, leitePorSitio: [...porSitio] };
  }, [produtoId, propriedadeId]));
  const usos = consulta.dados?.usos ?? [];
  const leitePorSitio = consulta.dados?.leitePorSitio;
  if (!consulta.carregando && !consulta.erro && !usos.length) return null;
  const porDia = usos.reduce((s, u) => s + u.porDia, 0);
  const dias = leitePorSitio ? null : diasDeCobertura(saldo, porDia);
  const variosSitios = new Set(usos.map(u => u.propriedadeId)).size > 1;
  return <section className="produto-ficha-dietas">
    <header><h3><Leaf size={16} aria-hidden />Uso nas dietas</h3>
      {usos.length > 0 && <dl className="produto-ficha-dietas-numeros">
        <div><dt>Consumo das dietas</dt><dd>{qtd(porDia)} {unidade}/dia</dd></div>
        {dias != null && <div><dt>O saldo dá para</dt><dd className={dias < DIAS_ATENCAO ? "text-destructive" : undefined}>{textoCobertura(dias)}</dd></div>}
      </dl>}
      {leitePorSitio && <ul className="mt-2 space-y-1 text-sm text-ink-3" aria-label="Cobertura pelo leite elegível no sítio">
        {leitePorSitio.map(([propriedadeId, local]) => {
          const cobertura = diasDeCobertura(local.saldo, local.porDia);
          return <li key={propriedadeId}><strong>{local.sitio}</strong> · {local.saldo == null ? "Disponibilidade não apurada" : <>
            {qtd(local.saldo)} {unidade} elegíveis · {qtd(local.porDia)} {unidade}/dia · <span className={cobertura != null && cobertura < DIAS_ATENCAO ? "text-destructive" : undefined}>{local.semOrigem ? "Sem origem V5 no sítio" : textoCobertura(cobertura)}</span>
          </>}</li>;
        })}
      </ul>}
    </header>
    {consulta.carregando ? <EsqueletoTabela label="Carregando uso nas dietas" colunas={4} linhas={2} /> : consulta.erro ? <p role="alert" className="text-sm">Não foi possível consultar as dietas agora.</p> :
      <ConsultaOperacional icone={ICONES_TABELA.lote} rotulo="Lotes de animais que usam o produto" itens={usos} chaveDe={u => u.loteId} colunas={[
        { chave: "lote", titulo: "Lote de animais", principal: true, celula: (u: Uso) => <><LinkNutricional href={rotaNutricao({ loteId: u.loteId, propriedadeId: propriedadeId === null ? String(u.propriedadeId) : undefined })}>{u.lote}</LinkNutricional>{variosSitios && <p className="text-xs text-ink-3">{u.sitio}</p>}</> },
        { chave: "receita", titulo: "Receita", celula: (u: Uso) => `${u.receita} · v${u.versao}` },
        { chave: "cabeca", titulo: "Por cabeça/dia", alinhamento: "direita", celula: (u: Uso) => `${qtd(u.porCabeca)} ${unidade}` },
        { chave: "animais", titulo: "Animais", alinhamento: "direita", celula: (u: Uso) => u.animais },
        { chave: "dia", titulo: "Consumo por dia", alinhamento: "direita", valor: true, celula: (u: Uso) => `${qtd(u.porDia)} ${unidade}` },
      ]} />}
  </section>;
}
