import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { Baby, CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck, HeartPulse, History, ListFilter, NotebookPen, ScanHeart, ShieldAlert, Syringe, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { BuscaLista } from "@/components/BuscaLista";
import { MultiSelect } from "../../../components/MultiSelect";
import { AlternarVisualizacaoConsulta, useVisualizacaoConsulta } from "@/components/VisualizacaoConsulta";
import { Select, SelectContent, SelectItem, SelectTrigger } from "../../../components/ui/select";
import { Button } from "../../../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../../components/ui/table";
import { DateRangePicker, dateFromIso, isoDate } from "../../../components/DateRangePicker";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { chaveFato, diaFato, TODOS_CICLOS, type MarcoHistoria, type montarHistoriaCiclo } from "./ciclo-reprodutivo";
import { dataValida } from "./periodo-consulta";
import { diferencaDiasParto } from "./previsao-parto-api";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { useConsultaHistoricoAnimal } from "./consulta-historico-animal";
import { navegarPara } from "../../../router";
import "./historico-reprodutivo.css";

export { rotulosReprodutivos, tituloFato, type FatoHistorico } from "./fatos-historico";

const filtros = [["Tentativas", "Tentativa"], ["Avaliações", "Avaliação"], ["Acompanhamentos", "Acompanhamento"], ["Gestações e perdas", "Gestação"], ["Partos", "Parto"], ["Restrições", "Restrição"], ["Situações iniciais", "Situação inicial"], ["Protocolos", "Protocolo"]] as const;
const traduzir = (valor?: string | null) => valor ? rotulosReprodutivos[valor] ?? valor : undefined;
const normalizar = (valor: string) => valor.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

export function textoOrigemManejo(f: FatoHistorico) {
  if (f.origemManejo === "AVULSA") return "Avulsa";
  if (f.origemManejo === "PROTOCOLO") return f.vinculoProtocolo?.protocolo.nome ?? "Protocolo";
  return "Origem não informada";
}

export function materialDaTentativa(f: FatoHistorico) {
  const material = f.geneticaSnapshot?.material;
  const nome = f.materialUtilizado?.nome ?? material?.nome;
  const produto = f.materialUtilizado?.nomeProduto ?? material?.nomeProduto;
  const unidade = f.materialUtilizado?.unidade ?? material?.unidadeProduto;
  const quantidade = f.quantidade == null ? undefined : `${f.quantidade}${unidade ? ` ${unidade}` : ""}`;
  return { nome, produto, quantidade, partida: f.materialUtilizado?.partida?.codigo ?? material?.partida?.codigo ?? material?.partida?.numero };
}

function origemDoMarco({ fato, tentativa }: MarcoHistoria) {
  if (fato.grupo === "Tentativa") return textoOrigemManejo(fato);
  if (fato.grupo === "Protocolo") return fato.registro;
  if (fato.grupo === "Avaliação") return fato.vinculoProtocolo?.protocolo.nome ?? fato.registro;
  if (fato.grupo !== "Parto" || fato.declarado) return undefined;
  return tentativa ? traduzir(tentativa.tipo) : fato.tentativaConfirmadaId ? "Tentativa vinculada"
    : fato.tentativaDesconhecida ? "Tentativa desconhecida"
    : fato.gestacaoId ? "Gestação vinculada" : "Tentativa não informada";
}

function detalhesDoMarco({ fato, tentativa, confirmadaPorExame }: MarcoHistoria) {
  const f = fato;
  if (f.reversao) return [traduzir(f.reversao.situacaoDepois), f.reversao.motivo].join(" · ");
  const nota = textoIdeagri(f.observacao || f.motivo || f.anotacaoOriginal);
  const status = f.status === "ANULADO" ? "Anulado" : f.status === "PENDENTE" ? "Pendente" : undefined;
  let detalhes: Array<string | null | undefined>;
  switch (f.grupo) {
    case "Tentativa": {
      const { nome, produto, quantidade } = materialDaTentativa(f);
      detalhes = [f.numeroTentativa ? `${f.numeroTentativa}ª tentativa` : undefined, nome, produto === nome ? undefined : produto, quantidade,
        f.resultado ? traduzir(f.resultado) : undefined, f.etapa?.nome && `${f.etapa.nome} · Executada`, nota];
      break;
    }
    case "Avaliação":
      detalhes = [f.exame?.realizacao === "NAO_REALIZADO" ? "Exame não realizado" : traduzir(f.resultado),
        f.resultadoAptidao ? { APTO: "Apta", NAO_APTO: "Não apta", INCONCLUSIVO: "Aptidão inconclusiva" }[f.resultadoAptidao] : undefined,
        tentativa ? `${tentativa.numeroTentativa ? `${tentativa.numeroTentativa}ª tentativa · ` : ""}${traduzir(tentativa.tipo) ?? "Tentativa"} de ${formatBRDateISO(diaFato(tentativa.data))}`
          : f.tentativaId ? "Tentativa vinculada" : undefined,
        confirmadaPorExame ? "Gestação confirmada" : undefined,
        f.etapa?.nome && `${f.etapa.nome} · Executada`, nota];
      break;
    case "Parto": {
      const previsao = f.previsaoPartoNaData;
      const desvio = previsao ? diferencaDiasParto(f.data, previsao) : null;
      const comparacao = desvio === null ? undefined : desvio === 0 ? "na data prevista"
        : `${Math.abs(desvio)} ${Math.abs(desvio) === 1 ? "dia" : "dias"} ${desvio < 0 ? "antes" : "depois"}`;
      const desfecho = f.declarado ? f.resultado
        : f.desfecho === "ABORTO" || f.tipo === "ABORTO" ? "Aborto"
          : f.tipo === "NATIMORTO" || (f.crias?.length && f.crias.every(c => !c.viva)) ? "Natimorto"
          : traduzir(f.desfecho ?? f.tipo) ?? "Desfecho não informado";
      detalhes = [desfecho, previsao ? [`Previsão ${formatBRDateISO(diaFato(previsao))}`, comparacao].filter(Boolean).join(" · ") : undefined,
        f.responsavel, nota];
      break;
    }
    case "Acompanhamento": detalhes = [
      tentativa ? `Retorno de ${traduzir(tentativa.tipo)?.toLocaleLowerCase("pt-BR") ?? "tentativa"} de ${formatBRDateISO(diaFato(tentativa.data))}`
        : f.tentativaId ? "Retorno de tentativa vinculada" : undefined,
    ]; break;
    case "Protocolo": detalhes = [f.resultado, nota]; break;
    case "Situação inicial": detalhes = [traduzir(f.tipo), f.classeReprodutiva === "NOVILHA" ? "Novilha" : f.classeReprodutiva === "VACA" ? "Vaca" : undefined, nota]; break;
    default: detalhes = [f.registro, nota, f.grupo === "Restrição" ? traduzir(f.tipo) : undefined];
  }
  return [...new Set([status, ...detalhes].filter((p): p is string => Boolean(p)))].join(" · ");
}

function linkCrias(f: FatoHistorico) {
  return f.crias?.map((c, i) => {
    const id = c.animal?.id ?? c.animalId;
    const brinco = c.animal?.brinco ?? c.brinco ?? c.filiacaoSnapshot?.brincoInformado;
    const nome = (id && f.nomesCrias?.[id]) || c.animal?.nome || c.filiacaoSnapshot?.nomeInformado;
    const sexo = c.sexo === "F" || c.sexo === "FEMEA" ? "Fêmea" : c.sexo === "M" || c.sexo === "MACHO" ? "Macho" : undefined;
    const rotulo = [brinco || nome ? undefined : "Cria", brinco, nome, sexo, !c.viva ? "Natimorta" : undefined].filter(Boolean).join(" · ");
    if (!id) return <span key={c.id ?? i}>{rotulo}</span>;
    const href = `/pecuaria/rebanho/animais/${encodeURIComponent(id)}${f.propriedadeId != null ? `?sitio=${f.propriedadeId}` : ""}`;
    return <LinkHistorico key={c.id ?? id} href={href}>{rotulo}</LinkHistorico>;
  });
}

export function LinkHistorico({ href, children, className = "text-primary underline", ariaLabel }: {
  href: string; children: React.ReactNode; className?: string; ariaLabel?: string;
}) {
  return <a className={className} href={href} aria-label={ariaLabel} onClick={e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    navegarPara(href);
  }}>{children}</a>;
}

type AbrirRegistro = (fato: FatoHistorico, acionador: HTMLElement | null) => void;

const icones: Record<string, LucideIcon> = {
  Tentativa: Syringe, Avaliação: ScanHeart, Gestação: HeartPulse, Protocolo: ClipboardCheck,
  Parto: Baby, Restrição: ShieldAlert, Acompanhamento: CalendarClock,
};

function Registro({ marco, abrir }: { marco: MarcoHistoria; abrir: AbrirRegistro }) {
  const { fato, gestacao } = marco;
  const rotulo = fato.grupo === "Parto" ? fato.declarado ? "Ver relato" : "Ver parto"
    : fato.grupo === "Tentativa" ? "Ver tentativa" : fato.grupo === "Avaliação" ? "Ver avaliação"
      : fato.grupo === "Protocolo" ? fato.etapa ? "Ver etapa" : "Ver protocolo"
      : fato.grupo === "Acompanhamento" ? "Abrir retorno" : "Ver registro";
  const Icone = icones[fato.grupo] ?? NotebookPen;
  return <div className="repro-marco-acoes">
    <Button type="button" variant="ghost" aria-label={rotulo} title={marco.titulo} data-abrir-registro data-registro={marco.chave} onClick={e => abrir(fato, e.currentTarget)}>
      <span className="repro-icone-evento" data-grupo={fato.grupo}><Icone aria-hidden="true"/></span>
      <strong>{marco.titulo}</strong>
    </Button>
    {gestacao && fato.grupo === "Avaliação" && <Button type="button" variant="outline" size="icon" title="Ver gestação" aria-label="Ver gestação" data-registro={chaveFato(gestacao)} onClick={e => abrir(gestacao, e.currentTarget)}><HeartPulse aria-hidden="true"/></Button>}
  </div>;
}

const dataCurta = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });

function DataMarco({ data, compacta }: { data: string; compacta: boolean }) {
  if (!data) return <span>Data não informada</span>;
  const dia = diaFato(data);
  const completa = dia.length < 10 ? dia.split("-").reverse().join("/") : formatBRDateISO(dia);
  const texto = compacta && dataValida(dia)
    ? dataCurta.format(new Date(`${dia}T00:00:00Z`)).replace(" de ", " ").replace(".", "")
    : completa;
  return <time dateTime={dia} title={completa} aria-label={completa}>{texto}</time>;
}

function DetalhesMarco({ marco, mostrarOrigem }: { marco: MarcoHistoria; mostrarOrigem: boolean }) {
  const { fato } = marco;
  const crias = linkCrias(fato);
  const precisao = fato.dataEstimada ? "Referência estimada" : !fato.data ? null
    : fato.data.length < 10 ? "Data parcial" : fato.declarado ? "Referência informada" : null;
  const origem = origemDoMarco(marco);
  const detalhes = detalhesDoMarco(marco);
  return <div className="repro-marco-detalhes">
    <p>{origem && <><span className={!mostrarOrigem && detalhes ? "sr-only" : undefined}>{origem}</span>{mostrarOrigem && detalhes && " · "}</>}{detalhes ? <span>{detalhes}</span> : !origem && "—"}</p>
    {precisao && <small>{precisao}</small>}
    {!!crias?.length && <div className="repro-marco-crias">{crias}</div>}
  </div>;
}

export function HistoricoReprodutivo({ historia, consulta, atualizar, onAbrir, avisos }: {
  avisos?: ReactNode;
  historia: ReturnType<typeof montarHistoriaCiclo>;
  consulta: ReturnType<typeof useConsultaHistoricoAnimal>[0];
  atualizar: ReturnType<typeof useConsultaHistoricoAnimal>[1];
  onAbrir: AbrirRegistro;
}) {
  const { tipos, busca, inicio, fim, tamanho, pagina } = consulta;
  const [opcoesAbertas, setOpcoesAbertas] = useState(false);
  const preferencia = useVisualizacaoConsulta("historicoVisual", "reproducao", "tabela");
  const visual = consulta.visual ?? (preferencia.modo === "visual" ? "linha" : "tabela");
  const { atual, ciclos, marcos } = historia;
  const ciclo = consulta.ciclo || atual.id;
  const selecionado = ciclos.find(c => c.id === ciclo);
  const descricaoCiclo = ciclo === TODOS_CICLOS ? "Toda a vida"
    : selecionado?.inicio && selecionado.fim ? [selecionado.inicio, selecionado.fim].map(dia => formatBRDateISO(dia)).join(" – ")
    : selecionado?.nome.replace(" · desde ", " · ") ?? "Ciclo indisponível";
  const linha = visual === "linha";
  const edicao = useRascunhoConsulta({ tipos }, { tipos: [] as string[] }, v => atualizar({ tipos: v.tipos, pagina: 1 }));
  const campos: CampoConsulta[] = [{
    chave: "evento", ativo: Boolean(tipos.length), limpar: () => edicao.editar("tipos", []),
    conteudo: <MultiSelect label="Tipos de registro" placeholder="Todos os tipos" options={filtros.map(([label, value]) => ({ label, value }))}
      value={edicao.rascunho.tipos} onValueChange={v => edicao.editar("tipos", v)}/>,
  }];
  const invalido = (!!inicio && !dataValida(inicio)) || (!!fim && !dataValida(fim)) || (!!inicio && !!fim && inicio > fim);
  const termo = normalizar(busca);
  const filtrados = invalido ? [] : marcos.filter(m => {
    if (ciclo !== TODOS_CICLOS && !m.ciclos.includes(ciclo)) return false;
    if (tipos.length && !tipos.includes(m.fato.grupo)
      && !(tipos.includes("Protocolo") && (m.fato.vinculoProtocolo || m.fato.participacao || m.fato.origemManejo === "PROTOCOLO"))
      && !(tipos.includes("Gestação") && m.gestacao)) return false;
    const dia = diaFato(m.fato.data);
    if ((inicio || fim) && (!dia || (inicio && dia < inicio.slice(0, dia.length)) || (fim && dia > fim.slice(0, dia.length)))) return false;
    const crias = m.fato.crias?.flatMap(c => [c.animal?.brinco, c.animal?.nome, c.brinco, c.animalId && m.fato.nomesCrias?.[c.animalId]]);
    return !termo || normalizar([m.titulo, m.fato.grupo, origemDoMarco(m), detalhesDoMarco(m), ...(crias ?? [])].filter(Boolean).join(" ")).includes(termo);
  });
  // A ordem de origem desempata fatos do mesmo dia. Relatos sem data permanecem ao final.
  if (consulta.recentesPrimeiro) filtrados.sort((a,b) => diaFato(b.fato.data).localeCompare(diaFato(a.fato.data)));
  const primeiroDia = marcos.find(m => dataValida(diaFato(m.fato.data)));
  const hoje = getHojeISO();
  const inicioSeletor = dataValida(inicio) ? inicio : primeiroDia ? diaFato(primeiroDia.fato.data) : hoje;
  const fimSeletor = dataValida(fim) ? fim : hoje;
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / tamanho));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const itens = filtrados.slice((paginaAtual - 1) * tamanho, paginaAtual * tamanho);

  return <section id="historico-reprodutivo-animal" className="repro-historico" aria-labelledby="historico-reprodutivo-animal-titulo">
    <header className="repro-historia-cabecalho">
      <h2 id="historico-reprodutivo-animal-titulo">Vida reprodutiva</h2>
      <div className="repro-historia-controles">
        <Button type="button" variant="outline" aria-label="Opções do histórico" title="Filtrar eventos"
          data-ativo={Boolean(tipos.length || termo)} aria-expanded={opcoesAbertas} aria-controls="opcoes-historico-animal"
          onClick={() => setOpcoesAbertas(v => !v)}>
          <ListFilter aria-hidden="true"/><span>Filtrar</span>
        </Button>
        <div className="repro-historia-periodo">
          <Select value={ciclo} onValueChange={valor => atualizar({ ciclo: valor, pagina: 1 })}>
            <SelectTrigger className="repro-historia-ciclo" aria-label="Trocar ciclo" title={descricaoCiclo}>
              <History aria-hidden="true"/><span>{descricaoCiclo}</span>
            </SelectTrigger>
            <SelectContent position="popper" align="end" pesquisavel={false}>
              <SelectItem value={TODOS_CICLOS} data-value={TODOS_CICLOS}>Toda a vida</SelectItem>
              {ciclos.map(c => <SelectItem key={c.id} value={c.id} data-value={c.id}>{c.nome}</SelectItem>)}
              {ciclo !== TODOS_CICLOS && !selecionado && <SelectItem value={ciclo}>Ciclo indisponível</SelectItem>}
            </SelectContent>
          </Select>
          <DateRangePicker value={{ start: dateFromIso(inicioSeletor), end: dateFromIso(fimSeletor) }}
            onChange={range => atualizar({ inicio: range.start ? isoDate(range.start) : "", fim: range.end ? isoDate(range.end) : "", pagina: 1 })}
            anchor="right" showPresets={false} triggerAriaLabel="Período do histórico reprodutivo" iconOnly/>
        </div>
      </div>
    </header>
    {(inicio || fim) && <Button variant="outline" className="repro-limpar-periodo" onClick={() => atualizar({ inicio: "", fim: "", pagina: 1 })}>
      {invalido ? "Período inválido" : [inicio && formatBRDateISO(inicio), fim && formatBRDateISO(fim)].map(v => v || "…").join(" – ")} · Limpar período
    </Button>}
    {avisos}
    <div id="opcoes-historico-animal" className="repro-historia-opcoes" hidden={!opcoesAbertas}>
      <div className="repro-historia-exibicao">
        <AlternarVisualizacaoConsulta modo={linha ? "visual" : "tabela"} visual="Linha do tempo"
          rotulo="Visualização do histórico reprodutivo" mudar={valor => {
            atualizar({ visual: valor === "visual" ? "linha" : "tabela" });
            preferencia.mudar(valor);
          }}/>
        <SelectCampo aria-label="Ordem dos eventos" pesquisavel={false} value={consulta.recentesPrimeiro ? "recentes" : "antigos"}
          onValueChange={valor => atualizar({ recentesPrimeiro: valor === "recentes", pagina: 1 })}>
          <option value="recentes">Mais recentes</option>
          <option value="antigos">Mais antigos</option>
        </SelectCampo>
        <SelectCampo aria-label="Registros por página" pesquisavel={false} value={tamanho} onValueChange={valor => atualizar({ tamanho: valor === "5" ? 5 : valor === "7" ? 7 : 10, pagina: 1 })}>
          {[5,7,10].map(n => <option key={n} value={n}>{n} por página</option>)}
        </SelectCampo>
      </div>
      <BarraConsulta filtrosCompactos campos={campos} edicaoFiltros={edicao} criterios={tipos.map(tipo => ({
        id: tipo, rotulo: filtros.find(([, valor]) => valor === tipo)?.[0] ?? tipo,
        limpar: () => atualizar({ tipos: tipos.filter(t => t !== tipo), pagina: 1 }),
      }))}>
        <BuscaLista rotulo="Buscar evento" placeholder="Evento ou resultado" valor={busca} onChange={v => atualizar({ busca: v, pagina: 1 })}/>
      </BarraConsulta>
    </div>
    {invalido && <p role="alert">O início deve ser anterior ou igual ao fim do período.</p>}
    <div className="repro-historia-corpo" style={{ height: `calc(37px + var(--altura-evento) * ${Math.min(tamanho, Math.max(1, marcos.length))})` }}>
      {selecionado?.parcial && <p className="repro-historia-limite">{!selecionado.inicio && ciclo !== "sem-data"
        ? "Início do ciclo não comprovado. São exibidos os registros disponíveis."
        : ciclo === "sem-data" ? "Relatos e registros sem dia confirmado."
          : "Ciclo com histórico parcial."}</p>}
      <Table role="table" aria-label={linha ? "Histórico reprodutivo por data" : "Histórico reprodutivo"}
        containerLabel="Registros do ciclo" className={linha ? "repro-historia-linhas" : "repro-historia-tabela"}>
        <TableHeader role="rowgroup"><TableRow role="row">
          <TableHead scope="col">Data</TableHead>
          <TableHead scope="col">{linha ? "Registro" : "Evento"}</TableHead>
          <TableHead scope="col">Detalhe</TableHead>
        </TableRow></TableHeader>
        <TableBody role="rowgroup">{itens.map(m => <TableRow role="row" key={m.chave} data-agendado={m.fato.previsto || undefined}
          onClick={evento => {
            if (!(evento.target instanceof Element) || evento.target.closest("a, button")) return;
            onAbrir(m.fato, evento.currentTarget.querySelector<HTMLButtonElement>("[data-abrir-registro]"));
          }}>
          <TableCell role="cell" className="repro-historia-data"><DataMarco data={m.fato.data} compacta={linha}/></TableCell>
          <TableCell role="cell" className="repro-historia-evento">
            <Registro marco={m} abrir={onAbrir}/>
            {m.fato.previsto && <span className="repro-historia-agendado">Agendado</span>}
          </TableCell>
          <TableCell role="cell" className="repro-historia-detalhes"><DetalhesMarco marco={m} mostrarOrigem={linha}/></TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {!itens.length && <p role="status" className="repro-vazio">Nenhum evento registrado neste período e tipo.</p>}
    </div>
    <div className="repro-historico-rodape">
      {(tipos.length > 0 || busca) && <Button variant="outline" onClick={() => atualizar({ tipos: [], busca: "", pagina: 1 })}>Limpar filtros</Button>}
      <span aria-live="polite">{filtrados.length ? (paginaAtual - 1) * tamanho + 1 + "–" + Math.min(filtrados.length, paginaAtual * tamanho) : 0} de {filtrados.length} registros</span>
      <Button variant="outline" size="icon" aria-label="Anterior" disabled={paginaAtual === 1} onClick={() => atualizar({ pagina: paginaAtual - 1 })}><ChevronLeft/></Button>
      <Button variant="outline" size="icon" aria-label="Próxima" disabled={paginaAtual === totalPaginas} onClick={() => atualizar({ pagina: paginaAtual + 1 })}><ChevronRight/></Button>
    </div>
  </section>;
}
