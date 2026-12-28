import { Columns3 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "../ui/button";
import type { ColunaTabela } from "../../financeiro/financeiro-ui";
import { getUsuario } from "../../lib/auth";
import { aplicarColunas, chavesEscolhidas, chavesEscolhiveis, type CatalogoColunas } from "./aplicarColunas";
import { useContextoColunas } from "./ColunasProvider";
import { EditorColunas } from "./EditorColunas";

export function podeConfigurarColunas(): boolean {
  const usuario = getUsuario();
  return !!usuario && (usuario.dono || usuario.flags.includes("gerenciarAcessos"));
}

/** Colunas da tabela segundo a escolha da fazenda, o botão que abre a escolha e a autoria. */
export function useColunasConfiguradas<T>(catalogo: CatalogoColunas, colunas: ColunaTabela<T>[], ativo = true): { colunas: ColunaTabela<T>[]; botao: ReactNode | null; autoria: string | null } {
  const contexto = useContextoColunas(ativo);
  const [aberto, setAberto] = useState(false);
  if (!ativo) return { colunas, botao: null, autoria: null };
  const salva = contexto?.porTabela.get(catalogo.tabela) ?? null;
  const finais = aplicarColunas(catalogo, colunas, salva?.colunas ?? null);
  const autoria = salva ? `Colunas definidas por ${salva.alteradoPorNome} · ${new Date(salva.alteradoEm).toLocaleDateString("pt-BR")}` : null;
  const botao = contexto && podeConfigurarColunas() ? <>
    {contexto.falhou ?
      <Button type="button" variant="outline" title="Não foi possível carregar a escolha da fazenda." onClick={contexto.recarregar}>
        <Columns3 aria-hidden size={18} />Recarregar colunas
      </Button> :
      <Button type="button" variant="outline" aria-busy={!contexto.carregado} disabled={!contexto.carregado} onClick={() => setAberto(true)}>
        <Columns3 aria-hidden size={18} />Colunas
      </Button>}
    {aberto && <EditorColunas
      catalogo={catalogo}
      titulos={Object.fromEntries(colunas.map(coluna => [coluna.chave, coluna.titulo || coluna.chave]))}
      disponiveis={chavesEscolhiveis(catalogo, colunas.map(coluna => coluna.chave))}
      atuais={chavesEscolhidas(catalogo, colunas.map(coluna => coluna.chave), salva?.colunas ?? null)}
      salva={!!salva}
      onFechar={() => setAberto(false)}
    />}
  </> : null;
  return { colunas: finais, botao, autoria };
}
