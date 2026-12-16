import { History } from "lucide-react";
import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import { useEffect, useState, type ReactNode } from "react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import { buscarAuditoriaAnimal } from "../api";
import { getPropriedadeAtiva } from "@/propriedadeScope";
import type { EntradaAuditoria, ResultadoAuditoriaAnimal } from "../types";
import { formatarDataBR } from "../lib/rotulos";
import { navegarPara } from "../../../router";
import { podeAcessarArea } from "../../../estoque/navegacao";
import { linkOperacaoFinanceira } from "../../../financeiro/navegacao";
import type { LastroFatoAnimal } from "../types";
import "./auditoria-fato.css";

const dataHora = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`; };

/** Data do fato dita do jeito de cada registro: uma pesagem é "de" um dia; os demais valem "desde". */
function quandoDoFato(entidade: string | undefined, data: string) {
  return entidade === "Pesagem" ? `pesagem de ${formatarDataBR(data)}` : `desde ${formatarDataBR(data)}`;
}

function OrigemFato({ fato }: { fato: LastroFatoAnimal }) {
  const compra = fato.compra;
  if (fato.origem === "POSTERIOR") return <span className="auditoria-tag neutra">Registro posterior ao cadastro</span>;
  if (fato.origem === "NAO_COMPROVADA") return <><span className="auditoria-tag neutra">Origem não comprovada</span> <span className="text-ink-3">sem evento de cadastro para comparar</span></>;
  if (!compra) return <span className="auditoria-tag">Cadastro do animal</span>;
  return <><span className="auditoria-tag">Cadastro pela compra</span>{" "}{podeAcessarArea("financeiro")
    ? <button type="button" className="font-semibold text-mast hover:underline" aria-label={`Abrir a operação #${compra.numero}`} onClick={() => navegarPara(linkOperacaoFinanceira(compra.operacaoId))}>Operação #{compra.numero}</button>
    : <strong>Operação #{compra.numero}</strong>} de {formatarDataBR(compra.data)}{compra.status === "CANCELADA" ? " (compra cancelada)" : ""}, lançada por {compra.autorNome ?? "responsável não informado"}</>;
}

/** O fato em destaque (o valor que a ficha mostra) e o lastro: quem registrou, quando e de onde veio. */
export function LastroFato({ fato, resumo, entidade }: { fato?: LastroFatoAnimal | null; resumo?: ReactNode; entidade?: string }) {
  return <section aria-label="Lastro do registro" className="auditoria-fato">
    {(resumo || fato?.dataFato) && <p className="auditoria-fato-valor">{resumo && <strong>{resumo}</strong>}{fato?.dataFato && <span>{quandoDoFato(entidade, fato.dataFato)}</span>}</p>}
    {fato && <dl className="auditoria-fato-lastro">
      <dt>Registrado por</dt><dd>{fato.autorNome ?? "Não informado"}{fato.registradoEm ? `, em ${dataHora(fato.registradoEm)}` : ""}</dd>
      <dt>Origem</dt><dd><OrigemFato fato={fato} /></dd>
    </dl>}
  </section>;
}

/** Sem valor anterior conhecido, o evento mostra os valores com que o registro ficou, sem coluna "antes". */
function MudancasAuditoria({ entrada }: { entrada: EntradaAuditoria }) {
  if (!entrada.alteracoes.length) return <p className="auditoria-sem-detalhe">Sem detalhes de campos disponíveis nesta consulta.</p>;
  return <ul className="auditoria-mudancas">{entrada.alteracoes.map(a => <li key={a.campo}>
    <span className="auditoria-campo">{a.rotulo}</span>
    <span className="auditoria-valor">{a.antes != null && <><span className="auditoria-antes"><span className="sr-only">de </span>{a.antes}</span><span className="auditoria-seta" aria-hidden>→</span><span className="sr-only">para </span></>}<span className="auditoria-depois">{a.depois ?? "—"}</span></span>
  </li>)}</ul>;
}

export function EventoAuditoria({ entrada }: { entrada: EntradaAuditoria }) {
  const criacao = entrada.alteracoes.length > 0 && entrada.alteracoes.every(a => a.antes == null);
  return <li className={criacao ? "auditoria-evento criacao" : "auditoria-evento"}>
    <p className="auditoria-evento-topo"><b>{entrada.acaoRotulo ?? entrada.acao}</b><span>{entrada.usuarioNome ?? "Responsável não informado"}</span><time dateTime={entrada.em}>{dataHora(entrada.em)}</time></p>
    <MudancasAuditoria entrada={entrada} />
  </li>;
}

/** Um evento isolado (aberto a partir da lista da auditoria), no mesmo desenho da linha do tempo. */
export function DadosAuditoria({ entrada }: { entrada: EntradaAuditoria }) {
  return <ol className="auditoria-linha-tempo"><EventoAuditoria entrada={entrada} /></ol>;
}

/** Consulta por identidade, nunca limitada à página da listagem do histórico. */
export function AuditoriaFatoAnimal({ animalId, entidade, entidadeId, resumo, onClose }: { animalId: string; entidade: string; entidadeId: string; resumo?: ReactNode; onClose: () => void }) {
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(20);
  const [resultado, setResultado] = useState<ResultadoAuditoriaAnimal | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const propriedadeId = getPropriedadeAtiva();
  useEffect(() => {
    let vigente = true;
    setResultado(null); setErro(null);
    buscarAuditoriaAnimal(animalId, { entidade, entidadeId, page: pagina, pageSize: porPagina })
      .then(r => { if (vigente) setResultado(r); })
      .catch((e: unknown) => { if (vigente) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vigente = false; };
  }, [animalId, entidade, entidadeId, propriedadeId, pagina, porPagina, tentativa]);
  const total = resultado?.total ?? 0, paginas = Math.max(1, Math.ceil(total / porPagina));
  return <ModalTerrano titulo="Auditoria do registro" icone={History} onFechar={onClose}>
    {erro ? <div className="space-y-3"><p role="alert">{erro}</p><Button variant="outline" onClick={() => setTentativa(v => v + 1)}>Tentar novamente</Button></div> : !resultado ? <p role="status">Consultando auditoria…</p> : <div className="auditoria-registro">
      {(resultado.fato || resumo) && <LastroFato fato={resultado.fato} resumo={resumo} entidade={entidade} />}
      <section aria-labelledby="auditoria-historico" className="auditoria-historico">
        <h3 id="auditoria-historico">Histórico{total > 0 && <small>{total} {total === 1 ? "registro" : "registros"}</small>}</h3>
        {total ? <ol className="auditoria-linha-tempo">{resultado.itens.map((entrada, i) => <EventoAuditoria key={entrada.id ?? `${entrada.em}-${i}`} entrada={entrada} />)}</ol>
          : <p className="auditoria-sem-detalhe">{!resultado.fato ? "Nenhum registro de auditoria disponível para este fato." : resultado.fato.origem === "CADASTRO" ? "Nenhuma alteração desde o cadastro." : "Nenhuma alteração desde o registro."}</p>}
      </section>
      {total > 0 && <PaginacaoTerrano pagina={pagina} totalPaginas={paginas} total={total} porPagina={porPagina} rotulo="Paginação do histórico do registro" substantivo="registros" onPagina={setPagina} onPorPagina={valor => { setPorPagina(valor); setPagina(1); }} />}
    </div>}
  </ModalTerrano>;
}
