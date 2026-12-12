import { abrirRotaNovaOperacao } from "../router";
import { somenteConsulta } from "../lib/modoApp";
import type { MovimentoDTO } from "./api";
import { temAcessoArea, type AreaId } from "../lib/areas";
import { getUsuario } from "../lib/auth";

/** Atalho da tela de Estoque para "Nova operação" do tipo Ajuste de estoque.
 *  Contrato de URL (lido por OperacoesFinanceiras):
 *    /financeiro/operacoes/nova?tipo=AJUSTE_ESTOQUE[&produto=<produtoId>]
 *  O ajuste em si é uma operação financeira (não há mais contagem por modal). */
export function abrirAjusteEstoque(produtoId?: string) {
  abrirRotaNovaOperacao(produtoId ? { ajusteEstoqueProdutoId: produtoId } : { ajusteEstoque: true });
}

export const codigoOperacao = (numero: number) => `OP-${String(numero).padStart(4, "0")}`;

export type DestinoMovimento = { href: string; rotulo: string; area: AreaId };

/** Para onde um movimento leva: a operação financeira que o gerou ou, nas saídas
 *  automáticas, o talhão de origem. null = sem destino conhecido. */
export function destinoDoMovimento(m: Pick<MovimentoDTO, "operacaoId" | "operacaoNumero" | "vinculo" | "propriedadeId">): DestinoMovimento | null {
  if (m.operacaoId != null && m.operacaoNumero != null) return { href: `/financeiro/operacoes/${m.operacaoId}`, rotulo: codigoOperacao(m.operacaoNumero), area: "financeiro" };
  const v = m.vinculo;
  if (!v) return null;
  if (v.tipo === "TENTATIVA_REPRODUTIVA") return { href: `/pecuaria/reproducao?animalId=${encodeURIComponent(v.animalId)}&tentativaId=${encodeURIComponent(v.id)}${m.propriedadeId ? `&propriedadeId=${m.propriedadeId}` : ""}`, rotulo: "Procedimento reprodutivo", area: "pecuaria" };
  if (v.tipo === "APLICACAO_SANITARIA") return { href: `/pecuaria/rebanho/sanidade?aba=aplicacoes&animalId=${encodeURIComponent(v.animalId)}&aplicacaoId=${encodeURIComponent(v.id)}&detalheTipo=aplicacao&detalheId=${encodeURIComponent(v.id)}${m.propriedadeId ? `&propriedadeId=${m.propriedadeId}` : ""}`, rotulo: "Aplicação sanitária", area: "pecuaria" };
  if(v.tipo === "MES_NUTRICIONAL") return {href:`/pecuaria/nutricao?aba=fechamentos&mesId=${encodeURIComponent(v.id)}`,rotulo:"Fechamento mensal",area:"pecuaria"};
  if (v.tipo === "FECHAMENTO_NUTRICIONAL") return { href: `/pecuaria/rebanho/nutricao?aba=fechamentos&loteId=${encodeURIComponent(v.loteId)}&fechamentoId=${encodeURIComponent(v.id)}`, rotulo: "Fechamento nutricional", area: "pecuaria" };
  return null;
}

/** Sessão atual enxerga a área de destino? (sem sessão gravada = acesso aberto, como em dev) */
export function podeAcessarArea(area: AreaId): boolean {
  const u = getUsuario();
  return temAcessoArea(u?.areas, area, !!u?.dono);
}

/** Pode abrir o ajuste de estoque (operação financeira)? Exige a área financeiro E a flag
 *  `lancar` — mesmo critério de `podeLancar` que o App passa ao FinanceiroContent
 *  (dono ou flag). Sem sessão gravada = acesso aberto, como em dev. */
export function podeAjustarEstoque(): boolean {
  if (somenteConsulta()) return false;
  const u = getUsuario();
  if (!u) return true;
  return podeAcessarArea("financeiro") && (!!u.dono || u.flags.includes("lancar"));
}

export function podeDarBaixaEstoque(): boolean {
  if (somenteConsulta()) return false;
  const usuario = getUsuario();
  return !!usuario && usuario.id > 0 && (usuario.dono || usuario.flags.includes("lancar"))
    && (podeAcessarArea("financeiro") || podeAcessarArea("pecuaria"));
}
