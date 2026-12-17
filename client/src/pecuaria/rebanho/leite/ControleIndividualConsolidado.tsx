import { destinoControleIndividual, parametrosControleIndividual } from "./destino-controle-individual";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useState } from "react";
import { Clock3, House, Milk, MinusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/DatePicker";
import { BuscaLista } from "@/components/BuscaLista";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { Empty, Paginacao, TabelaFinanceira, type ColunaTabela } from "@/financeiro/financeiro-ui";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { listarPropriedades, type PropriedadeDTO } from "../../../api/propriedades";
import { pedirTrocaSitio } from "../../../propriedadeScope";
import { obterFolha } from "./api";
import { dataValida, formatarLitros, hojeOperacional } from "./modelo";
import type { AnimalFolhaLeite, FolhaLeite, MedicaoLeite } from "./types";
import "./leite.css";

const ANIMAIS_POR_PAGINA = 25;

type FolhaSitio = { sitio: PropriedadeDTO; folha: FolhaLeite };
type Linha = { sitio: PropriedadeDTO; folha: FolhaLeite; animal: AnimalFolhaLeite };

const lerParams = () => new URLSearchParams(location.search);
const nomeSitio = (p: PropriedadeDTO) => p.apelido || p.nome;
const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function textoMedicao(m: MedicaoLeite | undefined) {
  if (!m) return <span className="text-ink-3">—</span>;
  if (m.estado === "NAO_ORDENHADO") return <span className="text-ink-3">Não ordenhado</span>;
  if (m.estado === "PENDENTE" || m.litros == null) return <span className="text-ink-3">Pendente</span>;
  return formatarLitros(m.litros);
}

const resumoFolha = (f: FolhaLeite) => {
  const animais = f.animais.length;
  return `${animais} ${animais === 1 ? "animal" : "animais"} · ${f.totais.litros == null ? "sem medição" : formatarLitros(f.totais.litros)}`;
};

/** Controle individual em "Todos os sítios": a folha do dia de cada sítio, só para consulta.
 *  Para lançar, a linha abre a folha do sítio dela. */
export function ControleIndividualConsolidado({ acoesContainer }: { acoesContainer?: HTMLElement | null }) {
  const [params, setParams] = useState(lerParams);
  const dataParam = params.get("dataOperacional");
  const data = dataValida(dataParam) ? dataParam : hojeOperacional();
  const busca = params.get("leiteBusca") ?? "";
  const pagina = Math.max(1, Number(params.get("leitePagina")) || 1);
  const [folhas, setFolhas] = useState<FolhaSitio[] | null>(null);
  const [falhas, setFalhas] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);

  useEffect(() => { const ler = () => setParams(lerParams()); window.addEventListener("popstate", ler); return () => window.removeEventListener("popstate", ler); }, []);
  function atualizar(patch: Record<string, string | null>) {
    const url = new URL(location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    history.replaceState(history.state, "", url);
    setParams(new URLSearchParams(url.search));
  }

  useEffect(() => {
    let ativo = true;
    setFolhas(null); setErro(null); setFalhas([]);
    void listarPropriedades().then(async lista => {
      const sitios = lista.filter(p => p.ativo !== false).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
      const respostas = await Promise.allSettled(sitios.map(s => obterFolha(data, s.id)));
      if (!ativo) return;
      setFolhas(respostas.flatMap((r, i) => r.status === "fulfilled" ? [{ sitio: sitios[i], folha: r.value }] : []));
      setFalhas(respostas.flatMap((r, i) => r.status === "rejected" ? [nomeSitio(sitios[i])] : []));
    }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar os sítios."); });
    return () => { ativo = false; };
  }, [data, revisao]);

  // Colunas por nome da ordenha: sítios com configurações diferentes compartilham "Manhã", "Tarde"…
  const ordenhas = useMemo(() => {
    const porNome = new Map<string, number>();
    for (const { folha } of folhas ?? []) for (const s of folha.sessoes) porNome.set(s.nome, Math.min(porNome.get(s.nome) ?? Infinity, s.ordem));
    return [...porNome].sort((a, b) => a[1] - b[1]).map(([nome]) => nome);
  }, [folhas]);

  const destino = useMemo(() => destinoControleIndividual(params), [params]);
  const termo = normalizar(busca.trim());
  const linhas = useMemo<Linha[]>(() => (folhas ?? []).flatMap(({ sitio, folha }) => folha.animais
    .filter(a => destino ? destino(a.animalId, sitio.id) : !termo || normalizar(`${a.nome ?? ""} ${a.brinco}`).includes(termo))
    .map(animal => ({ sitio, folha, animal }))), [folhas, termo, destino]);
  const paginas = Math.max(1, Math.ceil(linhas.length / ANIMAIS_POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const daPagina = linhas.slice((atual - 1) * ANIMAIS_POR_PAGINA, atual * ANIMAIS_POR_PAGINA);

  const totais = useMemo(() => (folhas ?? []).reduce((t, { folha }) => ({
    litros: folha.totais.litros == null ? t.litros : (t.litros ?? 0) + folha.totais.litros,
    medidas: t.medidas + folha.totais.medidas, esperadas: t.esperadas + folha.totais.esperadas,
    pendentes: t.pendentes + folha.totais.pendentes, naoOrdenhadas: t.naoOrdenhadas + folha.totais.naoOrdenhadas,
    animais: t.animais + folha.animais.length,
  }), { litros: null as number | null, medidas: 0, esperadas: 0, pendentes: 0, naoOrdenhadas: 0, animais: 0 }), [folhas]);

  function abrirNoSitio({ sitio, animal }: Linha) {
    atualizar({ ...parametrosControleIndividual(animal, sitio.id, data), leitePagina: null });
    pedirTrocaSitio(sitio.id);
  }

  const colunas: ColunaTabela<Linha>[] = [
    { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 240, celula: ({ animal: a }) => <span className="tabela-item-com-icone"><span className="tabela-item-icone" aria-hidden><Milk size={17} aria-hidden /></span><span className="leite-consolidado-animal"><strong>{a.nome || a.brinco}</strong><small>{a.nome ? `Brinco ${a.brinco}` : "Nome não informado"}</small></span></span> },
    ...ordenhas.map((nome): ColunaTabela<Linha> => ({ chave: `ordenha:${nome}`, titulo: nome, alinhamento: "direita", larguraMinima: 120, celula: ({ folha, animal }) => {
      const posicao = folha.sessoes.find(s => s.nome === nome)?.posicaoId;
      return posicao ? textoMedicao(animal.medicoes.find(m => m.posicaoId === posicao)) : <span className="text-ink-3">—</span>;
    } })),
    { chave: "total", titulo: "Total do dia", alinhamento: "direita", valor: true, larguraMinima: 120, celula: ({ animal }) => <strong>{animal.totais.litros == null ? "—" : formatarLitros(animal.totais.litros)}</strong> },
  ];

  const escolherDia = (dia: string) => { if (dataValida(dia)) atualizar({ dataOperacional: dia, leitePagina: null }); };
  return <div className="leite-page leite-ordenhas-consulta leite-individual-consolidado">
    {acoesContainer && createPortal(<DatePicker somenteIcone className="leite-data-icone" aria-label="Dia das ordenhas" value={data} onChange={escolherDia} />, acoesContainer)}
    <BarraConsulta>
      {!acoesContainer && <DatePicker aria-label="Dia das ordenhas" value={data} onChange={escolherDia} />}
      <BuscaLista rotulo="Buscar animal" placeholder="Buscar animal por nome ou brinco" valor={busca} onChange={valor => atualizar({ leiteBusca: valor, leitePagina: null, leiteAnimalId: null, leiteSitioId: null })} />
    </BarraConsulta>
    {erro ? <div role="alert" className="grid justify-items-start gap-3 p-5">{erro}<Button variant="outline" onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button></div>
      : folhas == null ? <EsqueletoTabela label="Carregando o controle individual" className="p-5" />
      : <>
        {falhas.length > 0 && <div role="alert" className="leite-aviso">Não foi possível carregar {falhas.join(", ")}. <Button variant="outline" onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button></div>}
        {totais.animais > 0 && <><section className="ordenhas-visao-periodo leite-consolidado-resumo" aria-label="Resumo do controle individual">
          <div className="ordenhas-volume"><span><Milk size={20} />Volume medido no dia</span><strong>{totais.litros == null ? "Sem medição" : formatarLitros(totais.litros)}</strong><span>{totais.medidas} de {totais.esperadas} medições</span></div>
          <div className="ordenhas-distribuicao"><h3>Por sítio</h3><ul className="leite-consolidado-sitios">{(folhas).filter(f => f.folha.animais.length).map(({ sitio, folha }) => <li key={sitio.id}><House size={15} aria-hidden /><span>{nomeSitio(sitio)}</span><strong>{folha.totais.litros == null ? "—" : formatarLitros(folha.totais.litros)}</strong></li>)}</ul></div>
        </section>
        <div className="ordenhas-pendencias"><span><Clock3 size={18} />{totais.pendentes} {totais.pendentes === 1 ? "medição pendente" : "medições pendentes"}</span><span><MinusCircle size={18} />{totais.naoOrdenhadas} não {totais.naoOrdenhadas === 1 ? "ordenhada" : "ordenhadas"}</span></div></>}
        {!linhas.length ? <Empty icone={Milk}><strong>{termo ? "Nenhum animal encontrado" : "Nenhum animal em ordenha neste dia"}</strong>{termo ? "Confira o nome ou o brinco." : "Os animais em lactação de cada sítio aparecem aqui."}</Empty>
          : <TabelaFinanceira compacta rotulo="Medições por animal" itens={daPagina} chaveDe={l => `${l.sitio.id}:${l.animal.animalId}`} colunas={colunas}
            onAbrir={abrirNoSitio} rotuloLinha={l => `Abrir ${l.animal.nome || l.animal.brinco} na folha de ${nomeSitio(l.sitio)}`}
            grupos={{ de: l => String(l.sitio.id), rotulo: id => `Animais de ${nomeSitio(daPagina.find(l => String(l.sitio.id) === id)!.sitio)}`,
              titulo: (_, itens) => <span className="tabela-item-com-icone ordenhas-faixa ordenhas-faixa-sitio"><span className="tabela-item-icone" aria-hidden><House size={17} aria-hidden /></span>{nomeSitio(itens[0].sitio)}</span>,
              resumo: (_, itens) => resumoFolha(itens[0].folha) }} />}
        {linhas.length > ANIMAIS_POR_PAGINA && <Paginacao pagina={atual} totalPaginas={paginas} total={linhas.length} porPagina={ANIMAIS_POR_PAGINA} rotulo="Paginação de animais" substantivo="animais" onPagina={p => atualizar({ leitePagina: String(p) })} opcoesPorPagina={[ANIMAIS_POR_PAGINA]} />}
      </>}
  </div>;
}
