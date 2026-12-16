import { PaginacaoNutricao } from "./PaginacaoNutricao";
import { useEffect, useState } from "react";
import { navegarPara } from "../../../router";
import { Wheat } from "lucide-react";
import { Button, ErrorBox, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { ModalTerrano } from "../../../components/ModalTerrano";
import { fmtMoneyExact } from "../../../components/charts";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { formatarDataBR } from "../lib/rotulos";
import { DetalheConsumoAnimal } from "./DetalheConsumoAnimal";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { consultarConsumoAnimal, type ConsumoAnimal } from "./api";
import { EsqueletoLista } from "../../../components/Esqueleto";

export function NutricaoAnimal({ animalId, recarregarToken = 0 }: { animalId: string; recarregarToken?: number }) {
  const [itens, setItens] = useState<ConsumoAnimal[]>([]);
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState<number>();
  const [total, setTotal] = useState(0);
  const [valores, setValores] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  const [aberto, setAberto] = useState<ConsumoAnimal | null>(null);
  useEffect(() => { setPagina(1); setItens([]); }, [animalId, recarregarToken]);
  useEffect(() => {
    let vivo = true; setCarregando(true); setErro(null);
    const consulta = limite === undefined ? consultarConsumoAnimal(animalId, pagina) : consultarConsumoAnimal(animalId, pagina, limite);
    consulta.then((r) => { if (vivo) { setItens(r.itens); setTotal(r.total); setValores(r.verValores); } })
      .catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [animalId, pagina, limite, recarregarToken, revisao]);
  return <SecaoGeralAnimal id="consumo-animal" className="nutricao-animal" icon={Wheat} titulo="Consumo atribuído ao animal">
    <ErrorBox erro={erro} />{erro && <Button secondary onClick={() => setRevisao((r) => r + 1)}>Tentar novamente</Button>}
    {carregando ? <EsqueletoLista label="Carregando consumo" itens={3} /> : !erro && (itens.length ? <TabelaFinanceira icone={ICONES_TABELA.consumo} rotulo="Consumo por fechamento" itens={itens} chaveDe={i => i.id} onAbrir={setAberto} colunas={[
      { chave: "dieta", titulo: "Dieta", principal: true, celula: i => i.dieta.nome },
      { chave: "lote", titulo: "Lote", celula: i => i.lote.nome },
      { chave: "periodo", titulo: "Período", resumo: true, celula: i => i.inicio === i.fim ? formatarDataBR(i.inicio) : `${formatarDataBR(i.inicio)} – ${formatarDataBR(i.fim)}` },
      { chave: "dias", titulo: "Dias", alinhamento: "direita", celula: i => i.dias },
      ...(valores ? [{ chave: "custo", titulo: "Custo conhecido", alinhamento: "direita" as const, celula: (i: ConsumoAnimal) => i.custoConhecido == null ? "—" : fmtMoneyExact(Number(i.custoConhecido)) }] : []),
      ...(itens.some(i => i.status !== "CONFIRMADO") ? [{ chave: "situacao", titulo: "Situação", celula: (i: ConsumoAnimal) => i.status === "CONFIRMADO" ? "Confirmado" : "Estornado" }] : []),
    ]} /> : <div className="space-y-3" role="status"><h3 className="text-base font-semibold">Nenhum consumo atribuído a este animal</h3><Button secondary onClick={() => navegarPara("/pecuaria/nutricao")}>Conferir nutrição do lote</Button></div>)}
    {!carregando && !erro && total > 0 && <PaginacaoNutricao pagina={pagina} total={total} limite={limite ?? 25} onPagina={setPagina} onLimite={valor => { setLimite(valor); setPagina(1); }} nome="fechamentos" />}
    <ModalTerrano aberto={!!aberto} titulo={aberto ? `${aberto.dieta.nome} · ${formatarDataBR(aberto.inicio)}${aberto.inicio === aberto.fim ? "" : ` a ${formatarDataBR(aberto.fim)}`}` : "Consumo"} icone={Wheat} largura="ampla" onFechar={() => setAberto(null)}>{aberto && <DetalheConsumoAnimal consumo={aberto} verValores={valores} />}</ModalTerrano>
  </SecaoGeralAnimal>;
}
