import { quantidadeNutricional, un } from "./quantidades";
import { periodoFechamento } from "./DetalhesFechamento";
import { ClipboardCheck, Undo2 } from "lucide-react";
import { formatarLitros } from "../leite/modelo";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { DetalhesFechamento, MetadadosFechamento } from "./DetalhesFechamento";
import { estornarConsumo, obterFechamento, type Fechamento } from "./api";
import { rotaFechamento } from "./navegacao";
import { useConsulta } from "./consulta";
import { EstadoConsulta, LinkNutricional } from "./componentes";

export function ConsultaFechamento({ id, onVoltar, podeLancar = false, estorno = false }: { id: string; onVoltar: () => void; podeLancar?: boolean; estorno?: boolean }) {
  const [ocupado, setOcupado] = useState(false);
  // Ao voltar do estorno o mesmo painel exibe a ficha. O motivo já foi salvo,
  // mesmo se a releitura falhar ou o parâmetro de ação sair da URL.
  const [estornadoId, setEstornadoId] = useState<string | null>(null);
  const consulta = useConsulta(useCallback(() => obterFechamento(id), [id]));
  const f = consulta.dados;
  return <PainelCadastro aberto rascunhoPersistido={estornadoId === id || f?.status === "ESTORNADO"} titulo={estorno && podeLancar && f?.status !== "ESTORNADO" ? "Conferir estorno" : f ? `Fechamento · ${f.lote.nome}` : "Detalhes do fechamento"} subtitulo={f && !estorno ? <MetadadosFechamento fechamento={f} /> : undefined} icon={estorno ? Undo2 : ClipboardCheck} onFechar={onVoltar} bloqueado={ocupado} largura="maxima" rodape={f && podeLancar && f.status === "CONFIRMADO" && !estorno && <LinkNutricional className="nutricao-botao-secundario mr-auto" href={rotaFechamento(f.id, undefined, "estorno")}><Undo2 size={18} aria-hidden />Estornar fechamento</LinkNutricional>}><div className="nutricao-conteudo"><EstadoConsulta erro={consulta.erro} carregando={consulta.carregando} recarregar={consulta.carregar} estrutura="detalhe" label="Carregando detalhes do fechamento…" />{f && (estorno && podeLancar && f.status === "CONFIRMADO" ? <FormEstorno fechamento={f} onOcupado={setOcupado} onSalvo={async () => { setEstornadoId(id); await consulta.carregar(); }} /> : <DetalhesFechamento metadadosNoCabecalho={!estorno} fechamento={f} podeLancar={podeLancar} onRecarregar={consulta.carregar} />)}</div></PainelCadastro>;
}
function FormEstorno({ fechamento: f, onOcupado, onSalvo }: { fechamento: Fechamento; onOcupado: (valor: boolean) => void; onSalvo: () => Promise<void> }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviando = useRef(false);
  useEffect(() => { onOcupado(ocupado); return () => onOcupado(false); }, [ocupado, onOcupado]);
  async function confirmar() {
    if (enviando.current || motivo.trim().length < 5) return; enviando.current = true; setOcupado(true); setErro(null);
    try { await estornarConsumo(f.id, { propriedadeId: f.propriedadeId, motivo: motivo.trim() }); await onSalvo(); }
    catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { enviando.current = false; setOcupado(false); }
  }
  return <div className="nutricao-formulario">
    <div className="nutricao-card-cabecalho"><p>{f.lote.nome} · {f.propriedade.nome} · {periodoFechamento(f)}</p></div>
    <form onSubmit={(e) => { e.preventDefault(); void confirmar(); }}>
      <fieldset disabled={ocupado} className="nutricao-card-corpo grid gap-4">
        <ErrorBox erro={erro} />
        <h3 className="font-semibold">Devolução ao estoque</h3>
        <ul className="nutricao-ingredientes">{f.itens.map((i) => <li key={i.produtoId}><strong>{i.produto.nome}</strong><span>{i.leite ? <>{formatarLitros(Number(i.leite.quantidadeLitros))} a devolver às origens leiteiras</> : i.movimentoEstoque ? <>{quantidadeNutricional(String(i.movimentoEstoque.quantidade))} {un(i.unidade)} a devolver{i.movimentoEstoque.alocacaoPartidaEstoques.map((a, n) => <small key={n}>{a.partida.nome || a.partida.codigo}: {quantidadeNutricional(String(a.quantidade))} {un(i.unidade)}</small>)}</> : "Sem devolução — não houve baixa"}</span></li>)}</ul>
        <CampoFormulario id="motivo-estorno-nutricao" rotulo="Motivo do estorno" obrigatorio
          erro={motivo && motivo.trim().length < 5 ? "Informe pelo menos 5 caracteres." : undefined}>
          {campo => <textarea {...campo} className={classeInput} value={motivo} required minLength={5} maxLength={500} onChange={e => setMotivo(e.target.value)} />}
        </CampoFormulario>
      </fieldset>
      <div className="nutricao-form-rodape">
        <Button type="submit" danger disabled={ocupado || motivo.trim().length < 5}>{ocupado ? "Estornando…" : "Confirmar estorno com motivo"}</Button>
      </div>
    </form>
  </div>;
}
