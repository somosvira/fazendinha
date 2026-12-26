import { StatusManejo } from "../manejo/StatusManejo";
import { AvisoDataParto, type avisoDataParto } from "./AvisoDataParto";

type Props = {
  brinco: string;
  propriedadeId: number;
  iniciado: boolean;
  salvo: boolean;
  erro?: string;
  aviso?: ReturnType<typeof avisoDataParto>;
  repetir?: () => void;
  onRetirar?: () => void;
};

export function StatusParto({ aviso, propriedadeId, ...props }: Props) {
  return <StatusManejo {...props} aviso={aviso?.mensagem} interativo={!!aviso?.partoId}
    tituloAviso="Conferir data">
    {aviso && <AvisoDataParto aviso={aviso} propriedadeId={propriedadeId} brinco={props.brinco}/>}
  </StatusManejo>;
}
