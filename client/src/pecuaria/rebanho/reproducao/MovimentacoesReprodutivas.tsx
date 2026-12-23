import { useMemo, useState } from "react";
import { usePropriedadesConhecidas } from "@/api/propriedadesConhecidas";
import { BuscaLista } from "@/components/BuscaLista";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { ICONES_TABELA } from "@/components/iconesTabela";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { Empty, Panel, Pill } from "@/financeiro/financeiro-ui";
import { useOrdenacaoTabela } from "@/financeiro/OrdenarConsulta";
import { useFiltrosTabelaLocal } from "@/financeiro/useFiltrosTabelaLocal";
import { formatBRDateISO } from "@/lib/hoje";
import { useBuscaUrl } from "@/lib/useBuscaUrl";
import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { Paginacao } from "../ui";
import type { PainelReprodutivo } from "./api";
import { chaveFato, diaFato, examesCriadoresPorGestacao, tituloMarco } from "./ciclo-reprodutivo";
import { IdentificacaoReproducao } from "./ConsultaReproducaoUI";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

function descricao(f: FatoHistorico) {
  const anotacao = textoIdeagri(f.motivo || f.observacao || f.anotacaoOriginal);
  if (anotacao) return anotacao;
  if (f.grupo === "Parto" && f.crias?.length) {
    const vivas = f.crias.filter(c => c.viva).length;
    return f.crias.length === 1 ? (vivas ? "1 cria viva" : "1 cria natimorta") : `${f.crias.length} crias · ${vivas} vivas`;
  }
  if (f.grupo === "Tentativa") return f.vinculoProtocolo?.protocolo.nome ?? f.materialUtilizado?.nome;
  return f.responsavel;
}

function evento(f: FatoHistorico) {
  const complemento = f.grupo === "Avaliação" ? f.resultado
    : f.grupo === "Situação inicial" || f.grupo === "Restrição" ? f.tipo : undefined;
  return [tituloMarco(f), rotulosReprodutivos[complemento ?? ""]].filter(Boolean).join(" · ");
}

// Uma confirmação pelo exame e um encerramento pelo parto são apresentados junto ao fato que os originou.
function movimentacoes(fatos: FatoHistorico[]) {
  const exames = examesCriadoresPorGestacao(fatos);
  const partos = new Map(fatos.flatMap(f => f.grupo === "Parto" && f.status === "VALIDO" && f.gestacaoId
    ? [[f.gestacaoId, f] as const] : []));
  return fatos.filter(f => {
    if (f.grupo !== "Gestação" || f.status !== "VALIDO") return true;
    if (f.tipo === "GESTANTE" && exames.has(f.id)) return false;
    const parto = partos.get(f.id);
    return !(f.tipo === "PARTO" && parto?.animalId === f.animalId && diaFato(parto.data) === diaFato(f.data));
  }).sort((a, b) => diaFato(b.data).localeCompare(diaFato(a.data))
    || (b.criadoEm ?? "").localeCompare(a.criadoEm ?? "") || chaveFato(b).localeCompare(chaveFato(a)));
}

type Props = {
  fatos: FatoHistorico[];
  painel: PainelReprodutivo;
  consolidado: boolean;
  animalId?: string;
  mostrarTodos: () => void;
  onAbrir: (fato: FatoHistorico) => void;
};

export function MovimentacoesReprodutivas({ fatos, painel, consolidado, animalId, mostrarTodos, onAbrir }: Props) {
  const [busca, setBusca] = useBuscaUrl("historicoBusca");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(25);
  const sitios = usePropriedadesConhecidas();
  const identidades = useMemo(() => {
    const animais = new Map<string, { brinco: string | null; nome: string | null }>();
    for (const g of painel.gestacoes ?? []) if (g.animal) animais.set(g.animal.id, g.animal);
    for (const a of painel.identidadesHistoricas ?? []) animais.set(a.id, a);
    for (const a of painel.animais) animais.set(a.animalId, a);
    return animais;
  }, [painel]);
  const linhas = useMemo(() => movimentacoes(fatos).map(f => {
    const animal = identidades.get(f.animalId);
    const matriz = [animal?.brinco, animal?.nome].filter(Boolean).join(" ");
    const sitio = sitios.find(s => s.id === f.propriedadeId)?.nome ?? (f.propriedadeId ? `Sítio ${f.propriedadeId}` : undefined);
    const titulo = evento(f);
    const texto = descricao(f);
    const pesquisa = normalizar([matriz, f.grupo, titulo, texto, f.status === "ANULADO" && "Anulado", consolidado && sitio].filter(Boolean).join(" "));
    return { fato: f, animal, matriz, sitio, titulo, texto, pesquisa };
  }), [fatos, identidades, sitios, consolidado]);
  type Linha = typeof linhas[number];
  const primeiraPagina = () => setPagina(1);
  const filtros = useFiltrosTabelaLocal<Linha>([
    { chave: "data", rotulo: "Data do evento", tipo: "data", obter: l => l.fato.data || null },
    { chave: "grupo", rotulo: "Evento", tipo: "opcoes", obter: l => l.fato.grupo,
      opcoes: [...new Set(linhas.map(l => l.fato.grupo))].sort((a, b) => a.localeCompare(b, "pt-BR")).map(valor => ({ valor, texto: valor })) },
  ], primeiraPagina);
  const ordem = useOrdenacaoTabela<Linha>([
    { chave: "data", rotulo: "Data", tipo: "data", obter: l => diaFato(l.fato.data) },
    { chave: "animal", rotulo: "Animal", tipo: "texto", obter: l => l.matriz },
    ...(consolidado ? [{ chave: "sitio", rotulo: "Sítio", tipo: "texto" as const, obter: (l: Linha) => l.sitio }] : []),
    { chave: "grupo", rotulo: "Evento", tipo: "texto", obter: l => l.titulo },
    { chave: "observacao", rotulo: "Registro", tipo: "texto", obter: l => l.texto },
  ], "reproHistoricoOrdem", primeiraPagina);
  const controle = ordem.controle.campos.some(c => c.chave === ordem.controle.campo)
    ? ordem.controle : { ...ordem.controle, campo: "data", direcao: "desc" as const };
  const termo = normalizar(busca.trim());
  const resultado = ordem.ordenar(filtros.filtrar(linhas).filter(l => l.pesquisa.includes(termo)));
  const paginas = Math.max(1, Math.ceil(resultado.length / porPagina));
  const atual = Math.min(pagina, paginas);
  const alvo = animalId && identidades.get(animalId);
  const criterios = [...filtros.criterios];
  if (animalId) criterios.unshift({ id: "animal", rotulo: alvo ? [alvo.brinco, alvo.nome].filter(Boolean).join(" · ") : "Animal selecionado", limpar: mostrarTodos });

  return <Panel>
    <BarraConsulta campos={filtros.campos} edicaoFiltros={filtros.edicao} erroFiltros={filtros.erro}
      criterios={criterios} onLimpar={() => { filtros.limpar(); if (animalId) mostrarTodos(); }} ordenacao={controle}>
      <BuscaLista rotulo="Buscar movimentações" placeholder="Brinco, nome, evento ou registro" valor={busca}
        onChange={v => { setBusca(v); primeiraPagina(); }} />
    </BarraConsulta>
    {!resultado.length ? <Empty>{linhas.length ? "Nenhuma movimentação corresponde à busca ou aos filtros." : "Nenhuma movimentação reprodutiva registrada."}</Empty> :
      <ConsultaOperacional<Linha> icone={ICONES_TABELA.reproducao} rotulo="Histórico reprodutivo"
        itens={resultado.slice((atual - 1) * porPagina, atual * porPagina)} ordenacao={controle}
        chaveDe={l => chaveFato(l.fato)} onAbrir={l => onAbrir(l.fato)}
        colunas={[
          { chave: "data", titulo: "Data", larguraMinima: 125, celula: l => l.fato.data ? formatBRDateISO(diaFato(l.fato.data)) : "—" },
          { chave: "animal", titulo: "Animal", principal: true, larguraMinima: 186, celula: l =>
            l.animal ? <IdentificacaoReproducao id={l.fato.animalId} brinco={l.animal.brinco} nome={l.animal.nome} sitio={l.fato.propriedadeId ?? undefined}/> : "Sem identificação" },
          ...(consolidado ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 120, celula: (l: Linha) => l.sitio ?? "—" }] : []),
          { chave: "grupo", titulo: "Evento", larguraMinima: 264, celula: l => <>{l.titulo}{l.fato.status === "ANULADO" && <> <Pill>Anulado</Pill></>}</> },
          { chave: "observacao", titulo: "Registro", larguraFlexivel: true, larguraMinima: 165, celula: l => l.texto || "—" },
        ]}/>}
    {resultado.length > 0 && <Paginacao paginaAtual={atual} totalPaginas={paginas} totalItens={resultado.length}
      itensPorPagina={porPagina} onPaginaChange={setPagina} rotulo="movimentações" idSelect="pagina-movimentacoes"
      onItensPorPaginaChange={n => { setPorPagina(n); primeiraPagina(); }} />}
  </Panel>;
}
