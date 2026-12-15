import type { ReactNode } from "react";
import { ContextoModalHistoria, ModalHistoriaCiclo, VinculoModalHistoria } from "./ModalHistoriaCiclo";
import { LinkReproducao } from "./ConsultaReproducaoUI";
import { linkFichaAnimal } from "../lib/navegacao";

export function DetalheCriaHistoria({
  titulo, animal, sintese, complemento, origem, dataOrigem, animalId, sitio, acionador, voltar, fechar, registro, children,
}: {
  titulo: string;
  animal?: string;
  sintese: string;
  complemento?: string;
  origem: string;
  dataOrigem: string;
  animalId?: string | null;
  sitio: number;
  acionador: HTMLButtonElement;
  voltar: () => void;
  fechar: () => void;
  registro: ReactNode;
  children: ReactNode;
}) {
  return <ContextoModalHistoria.Provider value={null}>
    <ModalHistoriaCiclo
      titulo={titulo} animal={animal} sintese={sintese} complemento={complemento}
      assunto="Cria" elevado aoVoltar={voltar} fechar={fechar} retornoFoco={acionador}
      acaoSintese={animalId && <LinkReproducao botao href={linkFichaAnimal(animalId)} sitio={sitio}>Ver ficha da cria</LinkReproducao>}
      vinculos={<VinculoModalHistoria motivo="Registro de origem" titulo={origem} metadado={dataOrigem} onAbrir={voltar}/>}
      registro={registro}>
      <div className="historia-dados-cria parto-consulta-grupo">{children}</div>
    </ModalHistoriaCiclo>
  </ContextoModalHistoria.Provider>;
}
