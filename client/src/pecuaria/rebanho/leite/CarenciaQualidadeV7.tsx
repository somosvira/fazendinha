import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { useEffect, useId, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, FlaskConical, ShieldAlert, ShieldCheck } from "lucide-react";
import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import { Button } from "@/components/ui/button";
import { ModalTerrano } from "@/components/ModalTerrano";
import { DadoReprodutivo as Dado, GradeReprodutiva as Grade } from "../reproducao/GradeReprodutiva";
import { resumoCarencia } from "../sanidade/carenciaRotulos";
import { dataHoraSanitaria, dataSanitaria } from "../sanidade/rotulos";
import { DatasQualidade } from "./DatasQualidade";
import type { ContextoCarenciaLeite } from "./historico-types";
import type { AmostraQualidade } from "./qualidade-types";
import { consultarLeite } from "./operacoes-api";
import { hojeOperacional } from "./modelo";
import "./carencia-qualidade-ficha.css";

type Props = {
  animalId: string;
  propriedadeId: number | null;
  consolidado?: boolean;
  contexto?: ContextoCarenciaLeite | null;
  recarregarToken?: number;
};
type Pagina = { ultimoResultado?: AmostraQualidade; itens: AmostraQualidade[]; pagina: number; tamanho: number; total: number };
const parametros = [["GORDURA", "Gordura"], ["PROTEINA", "Proteína"], ["CCS", "CCS"]] as const;
const anulada = (a: AmostraQualidade) => ["ANULADO", "ANULADA"].includes(a.status);
function valor(a: AmostraQualidade, codigo: string) {
  const dado = a.resultados.find(r => r.campo === codigo);
  if (!dado) return "—";
  const campo = a.formatoSnapshot.campos.find(c => c.codigo === codigo);
  const v = typeof dado.valor === "string" && campo?.tipo === "NUMERO" ? dado.valor.replace(".", ",") : dado.valor;
  const texto = typeof v === "boolean" ? (v ? "Sim" : "Não") :
    typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 12 }) : v;
  const unidade = campo?.unidade === "mil células/mL" ? "mil/mL" : campo?.unidade;
  return unidade ? texto + " " + unidade : texto;
}

function situacao(c: Props["contexto"]) {
  if (!c || c.disponibilidade !== "DISPONIVEL") {
    return { resumo: "Consultar em Sanidade", registro: "Fora do escopo atual", prazo: "Indisponível", revisar: true };
  }
  const l = c.leite;
  if (c.revisaoLeitePendente || c.revisaoAdministracaoPendente)
    return { resumo: "Em revisão", registro: "Aplicação em revisão", prazo: "Prazo em revisão", revisar: true };
  if (l.estado === "NENHUMA")
    return { resumo: "Sem carência registrada", registro: "Sem aplicação válida", prazo: "Sem prazo registrado", revisar: false };
  const conhecido = l.estado === "CONHECIDO";
  return {
    resumo: resumoCarencia(l),
    registro: conhecido ? "Carência registrada" : l.estado === "NAO_APLICAVEL" ? "Não se aplica" : "A conferir",
    prazo: conhecido ? l.prazoZero ? "Prazo zero confirmado" : (l.precisaoAproximada ? "≈ " : "") + dataHoraSanitaria(l.ate)
      : l.estado === "NAO_APLICAVEL" ? "Não se aplica" : "Não informado",
    revisar: conhecido ? !l.prazoZero && Date.parse(l.ate) > Date.now() : l.estado === "NAO_INFORMADO",
  };
}

function Analise({ amostra: a, fechar }: { amostra: AmostraQualidade; fechar: () => void }) {
  const animal = a.animal && [a.animal.brinco, a.animal.nome, a.sitio].filter(Boolean).join(" · ");
  return <ModalTerrano aberto titulo="Análise individual" icone={FlaskConical} contexto={animal}
    onFechar={fechar} rodape={<Button variant="outline" onClick={fechar}>Fechar</Button>}>
    <Grade titulo="Coleta" icone={CalendarDays}>
      <Dado rotulo="Data">{dataSanitaria(a.data)}</Dado>
      <Dado rotulo="Situação">{anulada(a) ? "Anulada" : a.resultados.length ? "Resultado registrado" : "Aguardando laudo"}</Dado>
      <Dado rotulo="Formato">{a.formatoSnapshot.nome}</Dado>
      <Dado rotulo="Versão do registro">{a.versao}</Dado>
      {a.responsavel && <Dado inteiro rotulo="Responsável">{a.responsavel}</Dado>}
      <Dado inteiro rotulo="Datas do laudo"><DatasQualidade {...a}/></Dado>
    </Grade>
    {a.resultados.length > 0 && <Grade titulo="Resultados" icone={FlaskConical}>
      {a.resultados.map(r => <Dado key={r.campo} rotulo={a.formatoSnapshot.campos.find(c => c.codigo === r.campo)?.rotulo || r.campo}>
        {valor(a, r.campo)}
      </Dado>)}
    </Grade>}
    {a.anotacaoOriginal && <Grade titulo="Observação" icone={FlaskConical}><Dado inteiro rotulo="Registro original">{textoIdeagri(a.anotacaoOriginal)}</Dado></Grade>}
  </ModalTerrano>;
}

export function CarenciaQualidadeV7(props: Props) {
  return <Painel key={props.animalId + "/" + (props.consolidado ? "todos" : props.propriedadeId)} {...props}/>;
}

function Painel({ contexto, animalId, propriedadeId, consolidado, recarregarToken }: Props) {
  const id = useId();
  const [aberto, expandir] = useState(false);
  const [pagina, ir] = useState(1);
  const [revisao, repetir] = useState(0);
  const [dados, receber] = useState<Pagina | null>(null);
  const [ultima, resumir] = useState<AmostraQualidade | null>(null);
  const [erro, falha] = useState(false);
  const [selecao, selecionar] = useState<AmostraQualidade | null>(null);
  useEffect(() => {
    ir(1); selecionar(null); resumir(null);
  }, [recarregarToken]);
  useEffect(() => {
    if (!consolidado && propriedadeId == null) return;
    let vigente = true;
    receber(null); falha(false);
    const params = new URLSearchParams({ animalId, sujeito: "ANIMAL", fim: hojeOperacional(), pagina: String(pagina), tamanho: "20" });
    void consultarLeite<Pagina>("/qualidade/amostras?" + params, consolidado ? null : propriedadeId).then(res => {
      if (!vigente) return;
      const pertence = (a: AmostraQualidade) => a.sujeito.tipo === "ANIMAL" && a.sujeito.animalId === animalId && (consolidado || a.propriedadeId === propriedadeId);
      const itens = res.itens.filter(pertence);
      receber({ ...res, itens });
      if (pagina === 1) {
        const candidatas = res.ultimoResultado && pertence(res.ultimoResultado) ? [...itens, res.ultimoResultado] : itens;
        resumir(candidatas.find(a => !anulada(a) && a.resultados.length) ?? null);
      }
    }).catch(() => { if (vigente) falha(true); });
    return () => { vigente = false; };
  }, [animalId, propriedadeId, consolidado, pagina, revisao, recarregarToken]);
  const estado = situacao(contexto);
  const Icone = estado.revisar ? ShieldAlert : ShieldCheck;
  const rotulo = !consolidado && propriedadeId == null ? "Sítio indisponível" : erro ? "Falha na consulta" :
    ultima ? "Coleta de " + dataSanitaria(ultima.data) : !dados ? "Consultando…" : dados.total ? "Sem resultado registrado" : "Sem amostras individuais";
  return <section className="cq-ficha" aria-label="Qualidade e carência do leite">
    <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => expandir(v => !v)} className="cq-resumo">
      <span className="cq-qualidade" id="qualidade-individual-leite">
        <span className="cq-titulo"><strong><FlaskConical/>Qualidade do leite</strong><span>{rotulo}</span></span>
        {ultima && !erro && <span className="cq-valores">{parametros.map(([codigo, nome]) =>
          <span key={codigo}>{nome}<b>{valor(ultima, codigo)}</b></span>)}</span>}
      </span>
      <span className="cq-carencia" id="carencia-producao-leite" data-alerta={estado.revisar}>
        <span className="cq-titulo"><strong><Icone/>Carência do leite</strong><span>{estado.resumo}</span></span>
        <ChevronDown className="cq-seta"/>
      </span>
    </button>
    <div hidden={!aberto} id={id} className="cq-detalhes">
      <section aria-label="Histórico da qualidade" className="cq-historico">
        {erro ? <Button variant="outline" onClick={() => repetir(v => v+1)}>Tentar novamente</Button>
          : !consolidado && propriedadeId == null ? "Selecione o sítio autorizado" : !dados ? "Consultando…" : !dados.itens.length ? "Sem análises individuais" :
          <><table aria-label="Análises individuais do leite"><thead>
            <tr><th scope="col">Data</th>{parametros.map(([c,n]) => <th key={c} scope="col">{n}</th>)}<th scope="col" aria-label="Detalhes"/></tr>
          </thead><tbody>{dados.itens.map(a =>
            <tr key={a.id} onClick={() => selecionar(a)}>
              <td><button type="button" onClick={e => {e.stopPropagation(); selecionar(a);}}>{dataSanitaria(a.data)}</button></td>
              {anulada(a) || !a.resultados.length ? <td colSpan={3}>{anulada(a) ? "Anulada" : "Aguardando laudo"}</td> :
                parametros.map(([codigo]) => <td key={codigo}>{valor(a,codigo)}</td>)}
              <td><ChevronRight size={16}/></td>
            </tr>)}</tbody></table>
            {dados.total > dados.tamanho && <PaginacaoTerrano pagina={pagina} totalPaginas={Math.ceil(dados.total/dados.tamanho)} total={dados.total} porPagina={dados.tamanho} rotulo="Paginação das análises individuais" substantivo="análises" onPagina={ir}/>}
          </>}
      </section>
      <div className="cq-prazo">
        <dl aria-label="Detalhes da carência do leite">
          <div><dt>Referência</dt><dd>{contexto ? dataSanitaria(contexto.dataReferencia) : "Indisponível"}</dd></div>
          <div><dt>Registro sanitário</dt><dd>{estado.registro}</dd></div>
          <div><dt>Prazo</dt><dd>{estado.prazo}</dd></div>
        </dl>
        <a href="#sanidade">Ver carências em Sanidade <ChevronRight size={16}/></a>
      </div>
    </div>
    {selecao && <Analise amostra={selecao} fechar={() => selecionar(null)}/>}
  </section>;
}
