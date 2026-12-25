// Leilões → Condomínios: lista para comparar (mockup aprovado: docs/design/condominio/mockup-v1/condominios.html).
import { useMemo, useState } from "react";
import { brl, Destaques, Empty, type ColunaTabela, TabelaFinanceira } from "../financeiro/financeiro-ui";
import { formatarPct, type Condominio } from "./api";

/** Nossa parte em petróleo, os outros sócios em tons da paleta de séries; o percentual vai sempre escrito ao lado. */
export function BarraComposicao({ socios, mini = false }: { socios: Condominio["socios"]; mini?: boolean }) {
  return <span className={`lei-barra${mini ? " mini" : ""}`} aria-hidden>
    {socios.map((s, i) => <span key={`${s.parceiroId ?? "nos"}-${i}`} className={`lei-seg${s.propria ? " nossa" : ""}`} data-ordem={i % 5} style={{ width: `${Number(s.percentual)}%` }} />)}
  </span>;
}

export function EtiquetaLocal({ onde }: { onde: Condominio["onde"] }) {
  return <span className={`lei-local ${onde.tipo === "SITIO" ? "sitio" : "fora"}`}>{onde.tipo === "SITIO" ? onde.nome : `Com ${onde.nome}`}</span>;
}

const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const estornado = (c: Condominio) => c.origem?.operacao.status === "CANCELADA";

export function ListaCondominios({ condominios, verValores, onAbrir }: { condominios: Condominio[]; verValores: boolean; onAbrir: (c: Condominio) => void }) {
  const [filtroLocal, setFiltroLocal] = useState<"" | "SITIO" | "FORA">("");
  const [busca, setBusca] = useState("");
  const encontrados = useMemo(() => {
    const q = busca.trim().toLocaleLowerCase("pt-BR");
    return !q ? condominios : condominios.filter((c) =>
      `${c.animal.nome} ${c.animal.registro ?? ""} ${c.socios.map((s) => s.nome).join(" ")}`.toLocaleLowerCase("pt-BR").includes(q));
  }, [condominios, busca]);
  // Cada filtro informa quantas linhas abre, inclusive em "Encerrados" e "Todos".
  const total = encontrados.length;
  const noSitio = encontrados.filter((c) => c.onde.tipo === "SITIO").length;
  const rotuloTotal = encontrados.some((c) => c.encerradoEm)
    ? (total === 1 ? "condomínio" : "condomínios")
    : (total === 1 ? "animal em condomínio" : "animais em condomínio");
  const visiveis = filtroLocal ? encontrados.filter((c) => c.onde.tipo === filtroLocal) : encontrados;
  const ativos = visiveis.filter((c) => !c.encerradoEm && !estornado(c));

  const colunas: ColunaTabela<Condominio>[] = [
    { chave: "animal", titulo: "Animal", principal: true, larguraFlexivel: true, larguraMinima: 220, celula: (c) => <span><strong>{c.animal.nome}</strong><small className="block text-ink-3">{c.encerradoEm ? `Encerrado em ${dataBR(c.encerradoEm)}` : `Desde ${dataBR(c.desde)}`}</small></span> },
    { chave: "parte", titulo: "Nossa parte", larguraMinima: 130, celula: (c) => <span className="grid gap-1"><strong>{c.encerradoEm ? "—" : formatarPct(c.nossaParte)}</strong>{!c.encerradoEm && <BarraComposicao socios={c.socios} mini />}</span> },
    { chave: "socios", titulo: "Sócios", larguraMinima: 220, celula: (c) => { const outros = c.socios.filter((s) => !s.propria).map((s) => s.nome); return <span className="text-sm">{outros.slice(0, 2).join(", ")}{outros.length > 2 && <span className="text-ink-3"> +{outros.length - 2}</span>}</span>; } },
    { chave: "onde", titulo: "Onde fica", larguraMinima: 180, celula: (c) => <EtiquetaLocal onde={c.onde} /> },
    ...(verValores ? [
      { chave: "investido", titulo: "Investido", alinhamento: "direita" as const, larguraMinima: 130, celula: (c: Condominio) => estornado(c) ? "—" : brl(c.investido ?? null) },
      { chave: "aPagar", titulo: "A pagar", alinhamento: "direita" as const, larguraMinima: 130, celula: (c: Condominio) => estornado(c) ? "Compra estornada" : Number(c.aPagar ?? 0) > 0 ? brl(c.aPagar ?? null) : <span className="text-sm font-semibold text-primary">Quitado</span> },
    ] : []),
  ];

  const somar = (campo: "investido" | "aPagar") => ativos.reduce((s, c) => s + Number(c[campo] ?? 0), 0);
  return <>
    <Destaques className="mb-4" itens={[
      { chave: "todos", valor: total, rotulo: rotuloTotal, onClick: () => setFiltroLocal(""), pressionado: filtroLocal === "" },
      { chave: "sitio", valor: noSitio, rotulo: "no nosso sítio", onClick: () => setFiltroLocal("SITIO"), pressionado: filtroLocal === "SITIO" },
      { chave: "fora", valor: total - noSitio, rotulo: "com sócios ou terceiros", onClick: () => setFiltroLocal("FORA"), pressionado: filtroLocal === "FORA" },
      ...(verValores ? [{ chave: "inv", valor: brl(somar("investido")), rotulo: "nossa parte investida" }, { chave: "pagar", valor: brl(somar("aPagar")), rotulo: "a pagar das nossas parcelas" }] : []),
    ]} />
    <label className="mb-3 block max-w-md text-sm font-medium">Buscar<input type="search" className="mt-1.5 w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm" placeholder="Animal, registro ou sócio" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
    {visiveis.length
      ? <TabelaFinanceira rotulo="Condomínios" colunas={colunas} itens={visiveis} chaveDe={(c) => c.id} onAbrir={onAbrir} classeLinha={(c) => (c.encerradoEm ? "opacity-70" : "")} />
      : <Empty>Nenhum condomínio com esses filtros.</Empty>}
  </>;
}
