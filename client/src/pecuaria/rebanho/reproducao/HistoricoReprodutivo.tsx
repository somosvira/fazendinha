import { Baby, ClipboardList, HeartPulse, History, Syringe } from "lucide-react";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { BuscaLista } from "@/components/BuscaLista";
import { MultiSelect } from "../../../components/MultiSelect";
import { AlternarVisualizacaoConsulta, useVisualizacaoConsulta } from "@/components/VisualizacaoConsulta";
import { LinhaTempoConsulta } from "../../../components/ConsultaVisual";
import { Button } from "../../../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../../components/ui/table";
import { DateRangePicker, dateFromIso, isoDate } from "../../../components/DateRangePicker";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { Paginacao } from "../ui";
import { Empty } from "@/financeiro/financeiro-ui";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { diaFato, TODOS_CICLOS, type MarcoHistoria, type montarHistoriaCiclo } from "./ciclo-reprodutivo";
import { dataValida } from "./periodo-consulta";
import { diferencaDiasParto } from "./previsao-parto-api";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { useConsultaHistoricoAnimal } from "./consulta-historico-animal";
import { urlParticipacaoReprodutiva } from "./ProtocolosReprodutivosAnimal";
import { navegarPara } from "../../../router";
import "./historico-reprodutivo.css";

export { rotulosReprodutivos, tituloFato, type FatoHistorico } from "./fatos-historico";

const filtros = [["Tentativas", "Tentativa"], ["Avaliações", "Avaliação"], ["Gestações e perdas", "Gestação"], ["Partos", "Parto"], ["Restrições", "Restrição"], ["Situações iniciais", "Situação inicial"], ["Protocolos", "Protocolo"]] as const;
const icones = { Parto: Baby, Tentativa: Syringe, Avaliação: HeartPulse, Gestação: HeartPulse, Protocolo: ClipboardList };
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

function detalhesDoMarco({ fato, tentativa, gestacao }: MarcoHistoria) {
  const f = fato;
  const nota = f.observacao ?? f.motivo ?? f.anotacaoOriginal;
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
        gestacao && f.gestacaoCriada === true ? "Gestação confirmada" : undefined,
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

export function LinkHistorico({ href, children }: { href: string; children: React.ReactNode }) {
  return <a className="text-primary underline" href={href} onClick={e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    navegarPara(href);
  }}>{children}</a>;
}

function destinoDoMarco(fato: FatoHistorico, propriedadeId?: number) {
  if (fato.grupo === "Protocolo" && fato.participacao) {
    return urlParticipacaoReprodutiva({ ...fato.participacao, programacao: null },
      fato.propriedadeId ?? propriedadeId ?? fato.participacao.propriedadeId ?? undefined, fato.etapa?.id, fato.etapa?.tarefaId);
  }
  if (fato.grupo !== "Parto" || fato.declarado) return undefined;
  const retorno = new URL(window.location.href);
  if (propriedadeId != null && !retorno.searchParams.has("sitio")) retorno.searchParams.set("sitio", String(propriedadeId));
  retorno.hash = "#reproducao";
  const parametros = new URLSearchParams({ retorno: retorno.pathname + retorno.search + retorno.hash });
  const sitio = fato.propriedadeId ?? propriedadeId;
  if (sitio != null) parametros.set("sitio", String(sitio));
  return `/pecuaria/reproducao/partos/${encodeURIComponent(fato.id)}?${parametros}`;
}

function Registro({ marco, abrir, propriedadeId }: { marco: MarcoHistoria; abrir: (f: FatoHistorico) => void; propriedadeId?: number }) {
  const { fato, gestacao } = marco;
  const destino = destinoDoMarco(fato, propriedadeId);
  const rotulo = fato.grupo === "Parto" ? fato.declarado ? "Ver relato" : "Ver parto"
    : fato.grupo === "Tentativa" ? "Ver tentativa" : fato.grupo === "Avaliação" ? "Ver avaliação"
      : fato.grupo === "Protocolo" ? fato.etapa ? "Ver etapa" : "Ver protocolo" : "Ver registro";
  return <div className="repro-marco-acoes">
    {destino ? <Button asChild size="sm" variant="outline"><a href={destino} onClick={e => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault(); navegarPara(destino);
    }}>{rotulo}</a></Button> : <Button type="button" size="sm" variant="outline" onClick={() => abrir(fato)}>{rotulo}</Button>}
    {gestacao && fato.grupo === "Avaliação" && <Button type="button" size="sm" variant="outline" onClick={() => abrir(gestacao)}>Ver gestação</Button>}
  </div>;
}

function DataMarco({ data }: { data: string }) {
  if (!data) return <span>Data não informada</span>;
  const dia = diaFato(data);
  return <time dateTime={dia}>{dia.length < 10 ? dia.split("-").reverse().join("/") : formatBRDateISO(dia)}</time>;
}

function DetalhesMarco({ marco }: { marco: MarcoHistoria }) {
  const { fato } = marco;
  const crias = linkCrias(fato);
  const precisao = fato.dataEstimada ? "Referência estimada" : !fato.data ? null
    : fato.data.length < 10 ? "Data parcial" : fato.declarado ? "Referência informada" : null;
  return <div className="repro-marco-detalhes">
    <p>{detalhesDoMarco(marco) || "—"}</p>
    {precisao && <small>{precisao}</small>}
    {!!crias?.length && <div className="repro-marco-crias">{crias}</div>}
  </div>;
}

export function HistoricoReprodutivo({ historia, consulta, atualizar, onAbrir, propriedadeId }: {
  propriedadeId?: number;
  historia: ReturnType<typeof montarHistoriaCiclo>;
  consulta: ReturnType<typeof useConsultaHistoricoAnimal>[0];
  atualizar: ReturnType<typeof useConsultaHistoricoAnimal>[1];
  onAbrir: (fato: FatoHistorico) => void;
}) {
  const { tipos, busca, inicio, fim, tamanho, pagina } = consulta;
  const preferencia = useVisualizacaoConsulta("historicoVisual", "reproducao", "visual");
  const visual = consulta.visual ?? (preferencia.modo === "visual" ? "linha" : "tabela");
  const { atual, ciclos, marcos } = historia;
  const ciclo = consulta.ciclo || atual.id;
  const selecionado = ciclos.find(c => c.id === ciclo);
  const edicao = useRascunhoConsulta({ tipos }, { tipos: [] as string[] }, v => atualizar({ tipos: v.tipos, pagina: 1 }));
  const campos: CampoConsulta[] = [{
    chave: "evento", ativo: Boolean(tipos.length), limpar: () => edicao.editar("tipos", []),
    conteudo: <MultiSelect compacto label="Tipos de registro" placeholder="Todos os tipos" options={filtros.map(([label, value]) => ({ label, value }))}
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
  const primeiroDia = marcos.find(m => dataValida(diaFato(m.fato.data)));
  const hoje = getHojeISO();
  const inicioSeletor = dataValida(inicio) ? inicio : primeiroDia ? diaFato(primeiroDia.fato.data) : hoje;
  const fimSeletor = dataValida(fim) ? fim : hoje;
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / tamanho));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const itens = filtrados.slice((paginaAtual - 1) * tamanho, paginaAtual * tamanho);

  return <div className="repro-historico">
    <div className="repro-historia-controles">
      <label className="repro-historia-ciclo">Ciclo
        <SelectCampo aria-label="Ciclo reprodutivo" value={ciclo} pesquisavel={false}
          onValueChange={valor => atualizar({ ciclo: valor, pagina: 1 })}>
          {ciclos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          {ciclo !== TODOS_CICLOS && !selecionado && <option value={ciclo}>Ciclo indisponível</option>}
          <option value={TODOS_CICLOS}>Todo o histórico</option>
        </SelectCampo>
      </label>
      <AlternarVisualizacaoConsulta modo={visual === "linha" ? "visual" : "tabela"} visual="Linha do tempo"
        rotulo="Visualização do histórico reprodutivo" mudar={valor => {
          atualizar({ visual: valor === "visual" ? "linha" : "tabela" });
          preferencia.mudar(valor);
        }}/>
    </div>
    {selecionado?.parcial && <p className="repro-historia-limite">{!selecionado.inicio && ciclo !== "sem-data"
      ? "Início do ciclo não comprovado. São exibidos os registros disponíveis."
      : ciclo === "sem-data" ? "Relatos e registros sem dia confirmado."
        : "Ciclo com histórico parcial."}</p>}
    <BarraConsulta campos={campos} edicaoFiltros={edicao} criterios={[
      ...tipos.map(tipo => ({
        id: tipo, rotulo: filtros.find(([, valor]) => valor === tipo)?.[0] ?? tipo,
        limpar: () => atualizar({ tipos: tipos.filter(t => t !== tipo), pagina: 1 }),
      })),
      ...(inicio || fim ? [{
        id: "periodo", rotulo: "Período aplicado",
        limpar: () => atualizar({ inicio: "", fim: "", pagina: 1 }),
      }] : []),
    ]}>
      <BuscaLista rotulo="Buscar evento" placeholder="Evento ou resultado" valor={busca} onChange={v => atualizar({ busca: v, pagina: 1 })}/>
      <div className="repro-periodo">
        <DateRangePicker value={{ start: dateFromIso(inicioSeletor), end: dateFromIso(fimSeletor) }}
          onChange={range => atualizar({ inicio: range.start ? isoDate(range.start) : "", fim: range.end ? isoDate(range.end) : "", pagina: 1 })}
          showPresets={false} triggerAriaLabel="Período do histórico reprodutivo" showIcon triggerLabel={!inicio && !fim ? "Todo o período" : undefined}/>
      </div>
    </BarraConsulta>
    {invalido && <p role="alert">O início deve ser anterior ou igual ao fim do período.</p>}
    {visual === "linha" && itens.length > 0 && <LinhaTempoConsulta rotulo="Histórico reprodutivo por data" itens={itens}
      dataDe={m => m.fato.data} chaveDe={m => m.chave}
      renderData={m => <DataMarco data={m.fato.data}/>}
      render={m => {
        const Icone = icones[m.fato.grupo as keyof typeof icones] ?? History;
        return <article className="repro-marco">
          <h3><span className="pec-icone"><Icone size={16} aria-hidden/></span>{m.titulo}</h3>
          <div className="repro-marco-contexto">
            {origemDoMarco(m) && <p className="repro-marco-origem">{origemDoMarco(m)}</p>}
            <DetalhesMarco marco={m}/>
          </div>
          <Registro marco={m} abrir={onAbrir} propriedadeId={propriedadeId}/>
        </article>;
      }}/>}
    {visual === "tabela" && itens.length > 0 && <Table aria-label="Histórico reprodutivo" containerLabel="Tabela do histórico reprodutivo" className="repro-historia-tabela">
      <TableHeader><TableRow>{["Data", "Evento", "Origem ou protocolo", "Detalhe ou resultado", "Ação"].map(t => <TableHead key={t} scope="col">{t}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{itens.map(m => <TableRow key={m.chave}>
        <TableCell><DataMarco data={m.fato.data}/></TableCell>
        <TableCell>{m.titulo}</TableCell>
        <TableCell>{origemDoMarco(m) ?? "—"}</TableCell>
        <TableCell><DetalhesMarco marco={m}/></TableCell>
        <TableCell><Registro marco={m} abrir={onAbrir} propriedadeId={propriedadeId}/></TableCell>
      </TableRow>)}</TableBody>
    </Table>}
    {!itens.length && <Empty>Nenhum evento registrado neste período e tipo.</Empty>}
    {filtrados.length > 0 && <div className="repro-historico-rodape">
      <Paginacao paginaAtual={paginaAtual} totalPaginas={totalPaginas} totalItens={filtrados.length} itensPorPagina={tamanho} onPaginaChange={valor => atualizar({ pagina: valor })} rotulo="registros" idSelect="pagina-historico-animal"/>
      <div className="repro-historico-tamanho"><label>Por página
        <SelectCampo aria-label="Registros por página" pesquisavel={false} value={tamanho} onValueChange={valor => atualizar({ tamanho: valor === "5" ? 5 : 10, pagina: 1 })}>
          <option value="5">5</option><option value="10">10</option>
        </SelectCampo>
      </label></div>
    </div>}
  </div>;
}
