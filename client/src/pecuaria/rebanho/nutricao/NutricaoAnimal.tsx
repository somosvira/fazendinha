import { PaginacaoNutricao } from "./PaginacaoNutricao";
import { AjudaCampo } from "@/components/Dica";
import { useEffect, useState } from "react";
import { navegarPara } from "../../../router";
import { Wheat } from "lucide-react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { ConsumoAnimalCard } from "./ConsumoAnimalCard";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { consultarConsumoAnimal, type ConsumoAnimal } from "./api";
import { LinkNutricional, rotaNutricao } from "./componentes";
import { quantidadeNutricional } from "./quantidades";
import { EstadoConsulta } from "./componentes";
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
    {carregando ? <EsqueletoLista label="Carregando consumo" itens={3} /> : !erro && (itens.length ? <div className="space-y-3">{itens.map((item) => <ConsumoAnimalCard key={item.id} consumo={item} verValores={valores} />)}</div> : <div className="space-y-3" role="status"><h3 className="text-base font-semibold">Nenhum consumo atribuído a este animal</h3><p>Confira a dieta e os fornecimentos do lote no período de permanência do animal. A ausência de consumo conferido não comprova que o lote está sem dieta.</p><Button secondary onClick={() => navegarPara("/pecuaria/nutricao")}>Conferir nutrição do lote</Button></div>)}
    {!carregando && !erro && total > 0 && <PaginacaoNutricao pagina={pagina} total={total} limite={limite ?? 25} onPagina={setPagina} onLimite={valor => { setLimite(valor); setPagina(1); }} nome="fechamentos" />}
  </SecaoGeralAnimal>;
}
