import { diaOperacional } from "../lib/diaOperacional";
import { dataRelativaFato } from "../lib/historicoAnimal";
import { useAgoraSanitario } from "./consultaFichaSanitaria";

export function TempoDesdeFato({ data }: { data: string }) {
  const agora = useAgoraSanitario(30_000);
  const referenciaCivil = new Date(`${diaOperacional(agora)}T12:00:00`);
  return <>{dataRelativaFato(data, referenciaCivil)}</>;
}
