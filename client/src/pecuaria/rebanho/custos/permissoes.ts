import { getUsuario } from "../../../lib/auth";
import { temAcessoArea } from "../../../lib/areas";

export function podeEditarCustos(podeLancar: boolean) {
  const usuario = getUsuario();
  return podeLancar && !!usuario && temAcessoArea(usuario.areas, "financeiro", !!usuario.dono)
    && (!!usuario.dono || usuario.flags.includes("verValores"));
}
