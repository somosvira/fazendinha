// Usuário da requisição em andamento, para regras que valem em qualquer serviço sem repassar o usuário
// por toda a cadeia (ex.: quem pode escolher o responsável de um registro da Pecuária, #404).
// Fora de uma requisição (jobs, automações agendadas) não há usuário: cada regra decide o padrão.
import { AsyncLocalStorage } from "node:async_hooks";
import type { UsuarioContexto } from "./sessao.js";

const contexto = new AsyncLocalStorage<UsuarioContexto>();

export function comUsuario<T>(usuario: UsuarioContexto, executar: () => T): T {
  return contexto.run(usuario, executar);
}

export function usuarioDaRequisicao(): UsuarioContexto | null {
  return contexto.getStore() ?? null;
}
