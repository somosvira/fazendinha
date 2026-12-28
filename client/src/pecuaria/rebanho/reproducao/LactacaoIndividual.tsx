import type { ReactNode } from "react";
import { Button } from "../../../components/ui/button";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { usePainelAnimal } from "./usePainelAnimal";
import { AcoesReprodutivas, type ContextoLactacaoFicha } from "./AcoesReprodutivas";
import "./reproducao-individual.css";
import { EsqueletoFicha } from "../../../components/Esqueleto";

export type LactacaoIndividualProps = {
  animalId: string; propriedadeId?: number | null; podeLancar: boolean;
  propriedadeConsulta?: number | null;
  recarregarToken?: number; onMudou?: () => void;
  renderFicha?: (contexto: ContextoLactacaoFicha | null, aviso: ReactNode, carregando?: boolean) => ReactNode;
  compor?: (conteudo: ReactNode, acoes: ReactNode) => ReactNode;
};

/** A leitura e os formulários seguem o mesmo núcleo da lactação reprodutiva. */
export function LactacaoIndividual(props: LactacaoIndividualProps) {
  const consulta = props.propriedadeConsulta === undefined ? props.propriedadeId : props.propriedadeConsulta;
  return <ConteudoLactacao key={`${props.animalId}:${props.propriedadeId ?? "consolidado"}:${consulta ?? "consolidado"}`} {...props}/>;
}
function ConteudoLactacao({ animalId, propriedadeId, podeLancar, propriedadeConsulta = propriedadeId, recarregarToken = 0, onMudou, compor, renderFicha }: LactacaoIndividualProps) {
  const { painel, carregando, erro, carregar } = usePainelAnimal(animalId, propriedadeConsulta, recarregarToken);
  const aviso = <><ErrorBox erro={erro}/>{erro && <Button variant="outline" onClick={() => void carregar()}>Tentar carregar lactação novamente</Button>}{carregando && <EsqueletoFicha label="Carregando lactação" />}</>;
  return painel ? <AcoesReprodutivas modo="lactacao" renderLactacao={renderFicha ? contexto => renderFicha(contexto, aviso, carregando) : undefined} painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} comporLactacao={compor ? (conteudo, acoes) => compor(<>{aviso}{conteudo}</>, acoes) : undefined} onMudou={async () => { await carregar(); onMudou?.(); }}/>
    : renderFicha ? renderFicha(null, aviso, carregando) : compor ? compor(aviso, null) : <div className="repro-individual lactacao-individual">{aviso}</div>;
}
