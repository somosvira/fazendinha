import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button, ErrorBox, Empty, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { PainelCadastro } from "../../../financeiro/PainelCadastro";
import { Paginacao } from "../ui";
import { caminhoContexto, consultaProtocolo, reqProtocolo, type ContextoProtocolo } from "./api";
import { formatBRDateISO } from "../../../lib/hoje";
type GrupoAgenda = { id: string; dia: string | null; nome: string; momentoId: string | null; previstaPara: string | null; etapaIds: string[]; participantes: number; atendidos: number; pendentes: number };
export function AgendaEtapasProtocolo({ contexto, propriedadeId, onFechar, onAbrir, embutida }: { embutida?: boolean; contexto: ContextoProtocolo; propriedadeId?: number; onFechar: () => void; onAbrir: (momentoId: string | null, etapaId: string) => void }) {
  const [pagina, setPagina] = useState(1), [dados, setDados] = useState<{ itens: GrupoAgenda[]; total: number; pagina: number; porPagina: number } | null>(null), [erro, setErro] = useState<string | null>(null), [revisao, setRevisao] = useState(0);
  const id = contexto.programacaoId ?? contexto.participacaoId;
  useEffect(() => { let vivo = true; setDados(null); setErro(null); reqProtocolo<NonNullable<typeof dados>>(`${caminhoContexto(contexto)}/agenda-etapas${consultaProtocolo({ pagina })}`, propriedadeId).then(d => { if (vivo) setDados(d); }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, [id, propriedadeId, pagina, revisao]);
  const conteudo = <div className="protocolos-superficie grid gap-4"><ErrorBox erro={erro} />{erro && <Button secondary onClick={() => setRevisao(v => v + 1)}>Tentar novamente</Button>}{!dados && !erro && <p role="status">Consultando agenda…</p>}{dados && <><div className="protocolo-tabela"><TabelaFinanceira compacta rotulo="Agenda por etapa" itens={dados.itens} chaveDe={(g) => g.id} podeAbrir={(g) => g.etapaIds.length > 0} onAbrir={(g) => onAbrir(g.momentoId, g.etapaIds[0])} colunas={[
  { chave: "data", titulo: "Data", resumo: true, celula: (g) => <>{g.dia ? formatBRDateISO(g.dia) : "Previsão a definir"}</> },
  { chave: "etapa", titulo: "Etapa", principal: true, celula: (g) => <>{g.nome}</> },
  { chave: "animais", titulo: "Animais", alinhamento: "direita", celula: (g) => <>{g.participantes}</> },
  { chave: "pendentes", titulo: "Pendentes", celula: (g) => <>{g.pendentes}</> },
  { chave: "ao", titulo: "Ação", acoes: true, celula: (g) => <><Button secondary disabled={!g.etapaIds.length} onClick={() => onAbrir(g.momentoId, g.etapaIds[0])}>Abrir etapa</Button></> },
]} /></div>{!dados.total && <Empty>Nenhuma tarefa na agenda deste protocolo.</Empty>}<Paginacao paginaAtual={dados.pagina} totalPaginas={Math.max(1, Math.ceil(dados.total / dados.porPagina))} totalItens={dados.total} itensPorPagina={dados.porPagina} onPaginaChange={setPagina} rotulo="etapas agendadas" idSelect="agenda-etapas-pagina" /></>}</div>;
  return embutida ? conteudo : <PainelCadastro aberto icon={CalendarDays} titulo="Agenda por etapa" onFechar={onFechar} rodape={<Button secondary onClick={onFechar}>Fechar</Button>}>{conteudo}</PainelCadastro>;
}
