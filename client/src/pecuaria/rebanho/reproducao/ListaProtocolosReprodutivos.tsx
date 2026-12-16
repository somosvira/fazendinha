import { TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { protocoloConcluido, type CabecalhoProtocolo } from "../protocolos/api";
import { horarioIatf } from "./CampoDataIatf";
import { LinkReproducao } from "./ConsultaReproducaoUI";
import "./ListaProtocolosReprodutivos.css";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { useEffect, useState } from "react";
import { listarPropriedades } from "../../../api/propriedades";
import { navegarConsultaComSitio } from "./contexto-consulta";

/** Nomes dos sítios, só quando a lista é de todos os sítios. */
function useNomesSitios(ativo: boolean) {
  const [nomes, setNomes] = useState<Map<number, string> | null>(null);
  useEffect(() => {
    if (!ativo) { setNomes(null); return; }
    let vivo = true;
    void listarPropriedades().then(lista => { if (vivo) setNomes(new Map(lista.map(p => [p.id, p.apelido || p.nome]))); }).catch(() => { if (vivo) setNomes(new Map()); });
    return () => { vivo = false; };
  }, [ativo]);
  return nomes;
}

const secoes = ["Em execução", "Aguardando resultados", "Programados", "Histórico", "A conferir"] as const;
type Secao = typeof secoes[number];
/** A classificação usa evidências operacionais, sem inferir execução pela data prevista. */
export function secaoProtocolo(p: CabecalhoProtocolo): Secao {
  if (p.status === "ENCERRADA" || protocoloConcluido(p)) return "Histórico";
  if (p.status !== "ABERTA") return "A conferir";
  const c = p.contagens;
  if ((c.acompanhamentosPendentes ?? 0) > 0 && (c.pendenciasOperacionais ?? c.pendentes + c.previstos + c.regularizacoes) === 0) return "Aguardando resultados";
  if (c.total > 0 && c.previstos === c.total && c.atendidos === 0 && c.semRegistro === 0 && c.adiados === 0) return "Programados";
  return "Em execução";
}

/** Sem `sitio` (Todos os sítios), cada linha mostra o sítio do protocolo e abri-lo leva a esse sítio. */
export function ListaProtocolosReprodutivos({ itens, sitio, aoAbrir }: { itens: CabecalhoProtocolo[]; sitio?: number; aoAbrir: (id: string) => void }) {
  const consolidado = sitio == null;
  const nomes = useNomesSitios(consolidado);
  const sitioDe = (p: CabecalhoProtocolo) => sitio ?? p.propriedadeId ?? p.propriedadeContextoId ?? undefined;
  const abrir = (p: CabecalhoProtocolo) => consolidado ? navegarConsultaComSitio(href(p), sitioDe(p)) : aoAbrir(p.id);
  const aoAbrirLink = (p: CabecalhoProtocolo) => consolidado ? undefined : () => aoAbrir(p.id);
  const href = (p: CabecalhoProtocolo) => `/pecuaria/reproducao/programacoes/${encodeURIComponent(p.id)}?retorno=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  const inicio = (p: CabecalhoProtocolo) => horarioIatf(p.inicioReferencia, p.precisaoTemporal).replace(" · horário não informado", "");
  return <div className="repro-protocolos-grupos">{secoes.map(secao => {
    const registros = itens.filter(p => secaoProtocolo(p) === secao);
    if (!registros.length) return null;
    return <section key={secao} className="repro-protocolos-grupo" aria-label={secao}>
      <header><h3>{secao}</h3><span>{registros.length} {registros.length === 1 ? "protocolo" : "protocolos"} nesta página</span></header>
      {<TabelaFinanceira icone={ICONES_TABELA.protocolo} rotulo={secao} itens={registros} chaveDe={p => p.id} onAbrir={abrir} colunas={[
        ...(consolidado ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 120, celula: (p: CabecalhoProtocolo) => { const id = sitioDe(p); return (id != null ? nomes?.get(id) : undefined) ?? "—"; } }] : []),
        { chave: "nome", titulo: "Programação", principal: true, larguraMinima: 200, larguraFlexivel: true, celula: p => <LinkReproducao href={href(p)} sitio={sitioDe(p)} aoAbrir={aoAbrirLink(p)}>{p.nome}</LinkReproducao> },
        { chave: "inicio", titulo: "Início programado", larguraMinima: 160, celula: inicio },
        { chave: "participantes", titulo: "Animais", larguraMinima: 90, celula: p => p.participantesTotal ?? "—" },
        { chave: "acao", titulo: "Ações", acoes: true, larguraMinima: 130, celula: p => <LinkReproducao botao href={href(p)} sitio={sitioDe(p)} aoAbrir={aoAbrirLink(p)}>Ver execução</LinkReproducao> },
      ]} />}
    </section>;
  })}</div>;
}
