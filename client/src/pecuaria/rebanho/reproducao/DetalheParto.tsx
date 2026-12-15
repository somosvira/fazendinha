import { VacaIcon } from "@/components/icons/VacaIcon";
import { BezerroIcon } from "@/components/icons/BezerroIcon";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PainelHistoria, ModalHistoriaCiclo, VinculoModalHistoria } from "./ModalHistoriaCiclo";
import { DetalheCriaHistoria } from "./DetalheCriaHistoria";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { PainelCadastro, classeInput } from "../../../financeiro/PainelCadastro";
import { DatePicker } from "../../../components/DatePicker";
import { Input } from "../../../components/ui/input";
import { nomeExame } from "../sanidade/nomeExame";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { Button } from "../../../components/ui/button";
import { IdentificacaoReproducao, LinkReproducao } from "./ConsultaReproducaoUI";
import { useEffect, useRef, useState } from "react";
import { Button as BotaoAcao } from "../../../components/ui/button";
import "./reproducao-consultas.css";
import {
  ErrorBox,
  Pill,
  type ColunaTabela,
} from "../../../financeiro/financeiro-ui";
import { formatBRDateISO } from "../../../lib/hoje";
import { navegarPara } from "../../../router";
import { SecaoRecolhivel, SecaoFicha } from "../components/SecaoRecolhivel";
import { Paginacao } from "../ui";
import { reqV4 } from "./api";
import {
  horarioRelatorio,
  type PartoRelatorio,
  type CriaRelatorio,
} from "./RelatorioPartos";
import { registro } from "./folha-regras";
import { CorrigirFato } from "./CorrigirFato";
import { AnularFato } from "./AnularFato";
import { ColostroCria } from "./ColostroCria";
import { Empty } from "@/financeiro/financeiro-ui";
import { EsqueletoFicha } from "../../../components/Esqueleto";
import { ICONES_TABELA } from "@/components/iconesTabela";
export type PartoOperacional = Omit<PartoRelatorio, "crias"> & {
  tentativaConfirmadaId?: string | null;
  tentativaDesconhecida?: boolean;
  tentativaVinculadaForaDoSitio?: boolean;
  declaracaoConciliada?: { referencia: string | null; criadoEm: string; observacao: string | null; criadoPor?: { nome: string } | null } | null;
  propriedadeId: number;
  status: string;
  crias: Array<
    CriaRelatorio & {
      filiacao?: {
        mae: string | null;
        pai: string | null;
        receptora: string | null;
      };
    }
  >;
  acompanhamentos?: Array<{
    id: string;
    data: string;
    tipo: string;
    tipoExameId?: string;
    realizacao: string;
    status: string;
  }>;
};
const rotulos: Record<string, string> = {
  NORMAL: "Normal",
  DISTOCICO: "Distócico",
  PARTO_DISTOCICO: "Distócico",
  NASCIMENTO: "Nascimento",
  ABORTO: "Aborto",
  NATIMORTO: "Natimorto",
  F: "Fêmea",
  M: "Macho",
  MAMADEIRA: "Mamadeira",
  SONDA: "Sonda",
  NATURAL: "Natural",
  FRESCO: "Fresco",
  CONGELADO: "Congelado",
  REFRATOMETRO_BRIX: "Refratômetro Brix",
  ESCORE: "Escore",
  ESCALA_MIN: "Mínimo da escala",
  ESCALA_MAX: "Máximo da escala",
  ESCALA_DESCRICAO: "Descrição da escala",
  REALIZADO: "Realizado",
  NAO_REALIZADO: "Não realizado",
  VALIDO: "Válido",
  ANULADO: "Anulado",
};
const texto = (v: unknown): string =>
  v == null
    ? "Não informado"
    : typeof v === "boolean"
      ? v
        ? "Sim"
        : "Não"
      : typeof v === "string"
        ? (rotulos[v] ?? v)
        : typeof v === "number"
          ? v.toLocaleString("pt-BR")
          : "Informação registrada";
const numero = (v: string | null) =>
  v == null
    ? "Não informado"
    : Number.isFinite(Number(v))
      ? Number(v).toLocaleString("pt-BR")
      : "A conferir";
function identificacaoCria(c: CriaRelatorio) {
  const dados = registro(c.filiacaoSnapshot);
  return [dados.brincoInformado, dados.nomeInformado]
    .filter((valor): valor is string => typeof valor === "string" && Boolean(valor.trim())).join(" · ");
}

function Lista<T extends { id: string }>({
  itens,
  colunas,
  rotulo,
}: {
  itens: T[];
  colunas: ColunaTabela<T>[];
  rotulo: string;
}) {
  const [pagina, setPagina] = useState(1);
  const total = Math.max(1, Math.ceil(itens.length / 10)),
    atual = Math.min(pagina, total);
  return (
    <>
      <ConsultaOperacional
        icone={ICONES_TABELA.cria}
        rotulo={rotulo}
        itens={itens.slice((atual - 1) * 10, atual * 10)}
        chaveDe={(x) => x.id}
        colunas={colunas}
      />
      {!itens.length && (
        <Empty>Nenhum registro informado.</Empty>
      )}
      {itens.length > 10 && (
        <Paginacao
          paginaAtual={atual}
          totalPaginas={total}
          totalItens={itens.length}
          itensPorPagina={10}
          onPaginaChange={setPagina}
          rotulo="registros"
          idSelect={`pagina-${rotulo}`}
        />
      )}
    </>
  );
}
function CadastroEscore({ parto, propriedadeId, onFechar, onSalvo, sobreDetalhe }: { parto: PartoOperacional; propriedadeId: number; onFechar: () => void; onSalvo: () => void; sobreDetalhe?: boolean }) {
  const [data, setData] = useState("");
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const envio = useRef<{ payload: string; chave: string } | null>(null);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!data || data < parto.data.slice(0, 10)) { setErro("A data da avaliação deve ser igual ou posterior à data do parto."); return; }
    if (!valor.trim() || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(valor.trim()) || !Number.isFinite(Number(valor.replace(",", ".")))) { setErro("Informe um valor numérico para o escore."); return; }
    const dados = { propriedadeId, data, valor: Number(valor.replace(",", ".")) };
    const payload = JSON.stringify(dados);
    if (envio.current?.payload !== payload) envio.current = { payload, chave: crypto.randomUUID() };
    setSalvando(true); setErro(null);
    try { await reqV4(`/reproducao/partos/${encodeURIComponent(parto.id)}/escore`, { ...dados, chave: envio.current.chave }, "POST", propriedadeId); onSalvo(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar o escore."); }
    finally { setSalvando(false); }
  }
  return <PainelCadastro aberto compacto camada={sobreDetalhe ? "sobreDetalhe" : "padrao"} titulo="Registrar escore de condição corporal (ECC)" onFechar={onFechar} bloqueado={salvando} alteracoesExternas={!!valor || !!data} rodape={<><Button variant="outline" onClick={onFechar} disabled={salvando}>Cancelar</Button><Button type="submit" form="cadastro-ecc-parto" disabled={salvando}>Registrar escore</Button></>}>
    <form id="cadastro-ecc-parto" onSubmit={salvar} className="grid gap-4"><ErrorBox erro={erro}/><dl className="grid grid-cols-2 gap-3"><div><dt>Matriz</dt><dd>{parto.matriz.brinco}{parto.matriz.nome ? ` · ${parto.matriz.nome}` : ""}</dd></div><div><dt>Data do parto</dt><dd>{formatBRDateISO(parto.data)}</dd></div></dl><label className="grid gap-1 text-sm">Data real da avaliação<DatePicker value={data} onChange={setData}/></label><label className="grid gap-1 text-sm">Valor do escore<Input inputMode="decimal" className={classeInput} value={valor} onChange={e => setValor(e.target.value)}/></label></form>
  </PainelCadastro>;
}

export function DetalheParto({
  id,
  propriedadeId,
  podeLancar = false,
  retornoFicha,
  emModal = false,
  onMudou,
  onAbrirTentativa,
  modal,
}: {
  id: string;
  propriedadeId: number;
  podeLancar?: boolean;
  retornoFicha?: string;
  emModal?: boolean;
  modal?: { titulo: string; data: string; fechar: () => void; temTentativaNaFicha: boolean };
  onMudou?: () => void;
  onAbrirTentativa?: (id: string) => boolean;
}) {
  const [parto, setParto] = useState<PartoOperacional | null>(null),
    [erro, setErro] = useState<string | null>(null),
    [revisao, setRevisao] = useState(0);
  const [acao, setAcao] = useState<"corrigir" | "anular" | null>(null);
  const [cadastroEscore, setCadastroEscore] = useState(false);
  const [criaAberta, setCriaAberta] = useState<CriaRelatorio | null>(null);
  const [posPartoAberto, setPosPartoAberto] = useState(false);
  useEffect(() => setPosPartoAberto(false), [id, propriedadeId]);
  const [ocorrenciaCria, setOcorrenciaCria] = useState<{ id: string; acionador: HTMLButtonElement } | null>(null);
  const [complemento, setComplemento] = useState<"peso" | "retencao" | undefined>();
  const [criaColostro, setCriaColostro] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    setParto(null);
    setCadastroEscore(false);
    setCriaAberta(null);
    setOcorrenciaCria(null);
    setCriaColostro(null);
    setComplemento(undefined);
    setAcao(null);
    setErro(null);
    void reqV4<PartoOperacional>(
      `/reproducao/partos/${encodeURIComponent(id)}`,
      undefined,
      "GET",
      propriedadeId,
    )
      .then((p) => {
        if (ativo) setParto(p);
      })
      .catch((e) => {
        if (ativo)
          setErro(
            e instanceof Error
              ? e.message
              : "Não foi possível consultar o parto.",
          );
      });
    return () => {
      ativo = false;
    };
  }, [id, propriedadeId, revisao]);
  if (erro || !parto) {
    const conteudo = erro ? <div className="space-y-4"><ErrorBox erro={erro}/>
      <Button variant="outline" onClick={() => setRevisao(v => v + 1)}>Tentar novamente</Button></div>
      : <EsqueletoFicha label="Carregando parto"/>;
    return modal ? <ModalHistoriaCiclo titulo={modal.titulo} assunto="Parto"
      sintese={erro ? "Consulta do parto indisponível" : "Carregando parto"} complemento={modal.data}
      fechar={modal.fechar} registro={<dl><div><dt>Data do parto</dt><dd>{modal.data}</dd></div></dl>}>{conteudo}</ModalHistoriaCiclo> : conteudo;
  }
  const p = parto;
  const podeEditar = podeLancar && p.status === "VALIDO";
  const fichaMatriz = `/pecuaria/rebanho/animais/${encodeURIComponent(p.matriz.id)}`;
  function abrirTentativaVinculada(id: string) {
    if (onAbrirTentativa?.(id)) return;
    const consulta = new URL(retornoFicha ?? fichaMatriz, window.location.origin).searchParams;
    consulta.set("sitio", String(propriedadeId));
    consulta.delete("fatoId");
    consulta.set("tentativaId", id);
    navegarPara(`${fichaMatriz}?${consulta}#reproducao`);
  }
  const criaSelecionada = p.crias.find(c => c.id === criaColostro && c.viva);
  const atualizar = () => {
    setAcao(null);
    setCriaColostro(null);
    setRevisao(v => v + 1);
    onMudou?.();
  };
  const escores = p.escoresMatriz.flatMap((e) =>
    e.resultados.map((r) => ({
      id: e.id + ":" + r.campo,
      data: e.data,
      campo: rotulos[r.campo] ?? "Observação do escore",
      valor: texto(r.valor),
      responsavel: e.responsavel,
    })),
  );
  const colostro = p.crias.flatMap((c) =>
    c.colostro.map((f) => ({ ...f, cria: `Cria ${c.ordem}` })),
  );
  const pesos = [
    ...p.pesosMatriz.map((w) => ({ ...w, sujeito: "Matriz" })),
    ...p.crias.flatMap((c) =>
      c.pesos.map((w) => ({ ...w, sujeito: `Cria ${c.ordem}` })),
    ),
  ];
  const avisoTentativa = p.tentativaVinculadaForaDoSitio ? "Tentativa vinculada em outro sítio."
    : p.tentativaDesconhecida ? "Parto acompanhado sem tentativa vinculada."
    : modal && p.tentativaConfirmadaId && !modal.temTentativaNaFicha ? "A tentativa vinculada não está disponível nesta ficha." : undefined;
  const declaracao = p.declaracaoConciliada && <div className="rounded border border-border p-3 text-sm">
    <strong>Declaração conciliada</strong>
    <p>{p.declaracaoConciliada.referencia?.split("-").reverse().join("/") || "Data desconhecida"} · {p.declaracaoConciliada.criadoPor?.nome ?? "Autoria não informada"} · {formatBRDateISO(p.declaracaoConciliada.criadoEm)}</p>
    {p.declaracaoConciliada.observacao && <p>{p.declaracaoConciliada.observacao}</p>}
  </div>;
  const clinica = <div className="repro-parto-detalhe">
      {podeEditar && <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => navegarPara(`/pecuaria/bezerreiro?aba=colostragem&propriedadeId=${propriedadeId}&partoId=${encodeURIComponent(p.id)}&novaRetirada=1`)}>Registrar retirada de colostro</Button>
        <Button variant="outline" onClick={() => {setComplemento(undefined);setAcao("corrigir");}}>Corrigir / completar parto</Button>
      </div>}
      {!modal && p.status !== "VALIDO" && (
        <Pill tone="amber">Registro anulado · preservado no histórico</Pill>
      )}
      <section className="repro-parto-clinica" aria-label="Desfecho e assistência"><h2>Desfecho e assistência</h2><dl className="repro-dados-grade">
        <div><dt>Desfecho</dt><dd>{texto(p.desfecho)} · {texto(p.tipo)}</dd></div>
        <div><dt>Crias</dt><dd>{p.crias.length} · {p.crias.filter(c => c.viva).length} vivas</dd></div>
        {modal && <div><dt>Parto induzido</dt><dd>{texto(p.induzido)}</dd></div>}
        <div><dt>Retenção de placenta</dt><dd>{texto(p.retencaoPlacenta)}</dd></div><div><dt>Grau de RP</dt><dd>{p.grauRetencaoPlacenta ?? "Não informado"}</dd></div>
        <div><dt>Dificuldade</dt><dd>{texto(p.dificuldade)}</dd></div>
        <div><dt>Assistência</dt><dd>{p.assistenciaDescricao ?? "Não informada"}</dd></div>
      </dl></section>
      <SecaoFicha className="repro-parto-crias" titulo="Crias e colostro" resumo="Identificação, filiação e situação de cada cria">
        <div className="repro-crias-grade">{p.crias.map(c => <article className="repro-cria" key={c.id}>
          <header><h3>{modal ? identificacaoCria(c) || `Cria ${c.ordem}` : c.animalId ? <IdentificacaoReproducao id={c.animalId} brinco={texto(registro(c.filiacaoSnapshot).brincoInformado ?? `Cria ${c.ordem}`)} sitio={propriedadeId}/> : <BotaoAcao variant="ghost" onClick={() => setCriaAberta(c)}>{texto(registro(c.filiacaoSnapshot).brincoInformado ?? `Cria ${c.ordem}`)}</BotaoAcao>}</h3><Pill tone={c.viva ? "green" : "neutral"}>{c.viva ? "Viva" : "Sem vida"}</Pill></header>
          <dl className="repro-dados-grade"><div><dt>Sexo</dt><dd>{texto(c.sexo)}</dd></div><div><dt>Peso ao nascer</dt><dd>{registro(c.filiacaoSnapshot).pesoKg == null ? "Não informado" : `${texto(registro(c.filiacaoSnapshot).pesoKg)} kg`}</dd></div><div><dt>Mãe genética</dt><dd>{c.filiacao?.mae ?? "Não informada"}</dd></div><div><dt>Pai</dt><dd>{c.filiacao?.pai ?? "Não informado"}</dd></div><div><dt>Receptora</dt><dd>{c.filiacao?.receptora ?? "Não informada"}</dd></div><div><dt>Colostro</dt><dd>{c.colostro.length ? `${c.colostro.length} fornecimento${c.colostro.length === 1 ? "" : "s"} registrado${c.colostro.length === 1 ? "" : "s"}` : "Nenhum fornecimento informado"}</dd></div></dl>
          <footer>{!modal && (c.animalId ? <LinkReproducao botao href={`/pecuaria/rebanho/animais/${c.animalId}`} sitio={propriedadeId}>Ver ficha</LinkReproducao> : <span>Sem cadastro de animal</span>)}{podeEditar && c.viva && <BotaoAcao variant="outline" aria-label={`Gerenciar colostro da cria ${c.ordem}`} onClick={() => setCriaColostro(c.id)}>Colostro</BotaoAcao>}</footer>
        </article>)}</div>{!p.crias.length && <p>Nenhuma cria informada.</p>}
      </SecaoFicha>
      <div className="repro-parto-grade">
      <SecaoFicha
        titulo="Pesos vinculados"
        acoes={podeEditar ? <Button variant="outline" onClick={()=>{setComplemento("peso");setAcao("corrigir");}}>Registrar pesagem da matriz</Button> : undefined}
        resumo="Pesagens da matriz e das crias associadas ao parto"
      >
        <Lista
          rotulo="Pesos do parto"
          itens={pesos}
          colunas={[
            {
              chave: "sujeito",
              titulo: "Animal",
              principal: true,
              celula: (w) => w.sujeito,
            },
            {
              chave: "data",
              titulo: "Data",
              celula: (w) => formatBRDateISO(w.data),
            },
            {
              chave: "peso",
              titulo: "Peso",
              celula: (w) => `${numero(w.pesoKg)} kg`,
            },
          ]}
        />
      </SecaoFicha>
      <SecaoFicha titulo="Escore de condição corporal (ECC) da matriz">
        <Lista
          rotulo="Escores da matriz"
          itens={escores}
          colunas={[
            {
              chave: "data",
              titulo: "Data",
              principal: true,
              celula: (e) => formatBRDateISO(e.data),
            },
            { chave: "campo", titulo: "Informação", celula: (e) => e.campo },
            { chave: "valor", titulo: "Valor", celula: (e) => e.valor },
            {
              chave: "responsavel",
              titulo: "Responsável",
              celula: (e) => e.responsavel ?? "Não informado",
            },
          ]}
        />
      </SecaoFicha>
      <SecaoFicha
        titulo="Fornecimentos de colostro"
        resumo="Quantidade em litros; unidade original preservada nos detalhes"
      >
        <Lista
          rotulo="Fornecimentos de colostro"
          itens={colostro}
          colunas={[
            {
              chave: "cria",
              titulo: "Cria",
              principal: true,
              celula: (f) => f.cria,
            },
            {
              chave: "data",
              titulo: "Data e hora",
              celula: (f) =>
                horarioRelatorio(
                  formatBRDateISO(f.data),
                  f.ocorridoEm,
                  f.horarioEstimado,
                ),
            },
            {
              chave: "quantidade",
              titulo: "Quantidade",
              celula: (f) =>
                f.quantidadeLitros == null
                  ? "Não informada"
                  : `${numero(f.quantidadeLitros)} L`,
            },
            {
              chave: "qualidade",
              titulo: "Qualidade",
              celula: (f) =>
                f.qualidadeBrix != null
                  ? `Brix: ${numero(f.qualidadeBrix)}%`
                  : texto(f.qualidadeClassificacao),
            },
            { chave: "forma", titulo: "Forma", celula: (f) => texto(f.forma) },
            {
              chave: "detalhes",
              titulo: "Detalhes",
              acoes: true,
              celula: (f) => {
                const dados = (
                  <dl className="mt-3 space-y-2">
                    <div>
                      <dt>Unidade informada originalmente</dt>
                      <dd>{texto(f.unidadeInformada)}</dd>
                    </div>
                    <div>
                      <dt>Método</dt>
                      <dd>{texto(f.metodoQualidade)}</dd>
                    </div>
                    <div>
                      <dt>Tipo</dt>
                      <dd>{texto(f.tipo)}</dd>
                    </div>
                    <div>
                      <dt>Responsável</dt>
                      <dd>{texto(f.responsavel)}</dd>
                    </div>
                    <div>
                      <dt>Observações</dt>
                      <dd>{texto(f.observacao)}</dd>
                    </div>
                  </dl>
                );
                return modal ? <PainelHistoria titulo="Ver detalhes">{dados}</PainelHistoria>
                  : <details><summary className="ficha-link-contorno cursor-pointer">Ver detalhes</summary>{dados}</details>;
              },
            },
          ]}
        />
      </SecaoFicha>
      <SecaoFicha titulo="Avaliações pós-parto" acoes={podeEditar && !p.escoresMatriz.length ? <Button variant="outline" onClick={()=>setCadastroEscore(true)}>Registrar escore de condição corporal (ECC)</Button> : undefined}>
        <Lista
          rotulo="Avaliações vinculadas ao parto"
          itens={p.acompanhamentos ?? []}
          colunas={[
            {
              chave: "data",
              titulo: "Data",
              principal: true,
              celula: (e) => formatBRDateISO(e.data),
            },
            {
              chave: "tipo",
              titulo: "Avaliação",
              larguraFlexivel: true,
              celula: (e) => nomeExame(e.tipoExameId, e.tipo),
            },
            {
              chave: "realizacao",
              titulo: "Realização",
              celula: (e) => texto(e.realizacao),
            },
            {
              chave: "status",
              titulo: "Situação",
              celula: (e) => texto(e.status),
            },
          ]}
        />
      </SecaoFicha>
      <SecaoFicha titulo="Retenção de placenta" acoes={podeEditar ? <Button variant="outline" onClick={()=>{setComplemento("retencao");setAcao("corrigir");}}>Completar retenção de placenta</Button> : undefined}>
        <Lista
          rotulo="Ocorrências pós-parto"
          itens={p.ocorrenciasRetencaoPlacenta}
          colunas={[
            {
              chave: "inicio",
              titulo: "Início",
              principal: true,
              celula: (o) => formatBRDateISO(o.inicio),
            },
            {
              chave: "fim",
              titulo: "Fim",
              celula: (o) => (o.fim ? formatBRDateISO(o.fim) : "Em aberto"),
            },
          ]}
        />
      </SecaoFicha>
      </div>
  </div>;
  const operacoes = <>
      {podeEditar && cadastroEscore && <CadastroEscore sobreDetalhe={emModal} parto={p} propriedadeId={propriedadeId} onFechar={() => setCadastroEscore(false)} onSalvo={() => { setCadastroEscore(false); atualizar(); }}/>}
      {podeEditar && acao === "corrigir" && <CorrigirFato sobreDetalhe={emModal} complementoInicial={complemento} tipo="parto" id={p.id} animalId={p.matriz.id} propriedadeId={propriedadeId} tipoPartoInicial={p.tipo ?? undefined} onFechar={() => setAcao(null)} onSalvo={atualizar}/>}
      {podeEditar && acao === "anular" && <AnularFato sobreDetalhe={emModal} tipo="partos" id={p.id} propriedadeId={propriedadeId} onFechar={() => setAcao(null)} onSalvo={atualizar}/>}
      {criaAberta && <DialogFinanceiro titulo={`Cria ${criaAberta.ordem}`} elevado={emModal} className={emModal ? "z-[1220]" : undefined} onClose={()=>setCriaAberta(null)}><div className="p-5"><p>{criaAberta.viva ? "Viva · identificação provisória" : "Sem vida · sem cadastro de animal ativo"}</p><p className="mt-2">Sexo: {texto(criaAberta.sexo)}</p><p className="mt-2">Peso informado: {texto(registro(criaAberta.filiacaoSnapshot).pesoKg)}</p></div></DialogFinanceiro>}
      {podeEditar && criaSelecionada && <DialogFinanceiro titulo={`Colostro · cria ${criaSelecionada.ordem}`} elevado={emModal} className={emModal ? "z-[1220]" : undefined} onClose={() => setCriaColostro(null)}>
        <div className="p-5"><ColostroCria key={criaSelecionada.id} criaId={criaSelecionada.id} propriedadeId={propriedadeId} dataParto={p.data} podeLancar={podeLancar} onMudou={atualizar}/></div>
      </DialogFinanceiro>}
  </>;
  const autoria = <>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt>Responsável pelo parto</dt>
            <dd>{p.responsavel ?? "Não informado"}</dd>
          </div>
          <div>
            <dt>Registro</dt>
            <dd>
              Versão {p.versao} · {formatBRDateISO(p.criadoEm)}
            </dd>
          </div>
          <div>
            <dt>Lançador</dt>
            <dd>{p.lancador?.nome ?? "Não informado"}</dd>
          </div>
          {modal ? <>
            <div><dt>Data do parto</dt><dd>{horarioRelatorio(formatBRDateISO(p.data), p.ocorridoEm, p.horarioEstimado)}</dd></div>
            <div><dt>Situação do registro</dt><dd>{texto(p.status)}</dd></div>
          </> : <div><dt>Indução</dt><dd>{texto(p.induzido)}</dd></div>}
        </dl>
        {p.observacao && (
          <p className="mt-4 whitespace-pre-wrap">{p.observacao}</p>
        )}
  </>;
  const anular = podeEditar && <Button variant="ghost" onClick={() => setAcao("anular")}>Conferir anulação</Button>;
  if (modal) {
    const animal = [p.matriz.brinco, p.matriz.nome].filter(Boolean).join(" · ");
    const desfecho = p.status === "ANULADO" ? "Parto anulado"
      : p.tipo === "NORMAL" || p.tipo === "DISTOCICO" || p.tipo === "PARTO_DISTOCICO" ? `Parto ${texto(p.tipo).toLowerCase()}`
      : texto(p.tipo ?? p.desfecho);
    const data = formatBRDateISO(p.data);
    const cria = p.crias.find(c => c.id === ocorrenciaCria?.id);
    const voltar = () => setOcorrenciaCria(null);
    return <>
      <ModalHistoriaCiclo titulo={modal.titulo} animal={animal}
        sintese={`${desfecho} · ${data}`}
        complemento={p.crias.length ? `${p.crias.length} ${p.crias.length === 1 ? "cria" : "crias"} · ${p.crias.filter(c => c.viva).length} com vida` : "Nenhuma cria informada"}
        assunto="Parto" fechar={modal.fechar} registro={<div className="space-y-3">{autoria}{declaracao}{anular}</div>}
        vinculos={p.crias.length > 0 && p.crias.map(c => <VinculoModalHistoria key={c.id} id={c.id}
          motivo="Cria do parto" titulo={`Cria ${c.ordem}${identificacaoCria(c) ? ` · ${identificacaoCria(c)}` : ""}`}
          metadado={`${data} · ${c.viva ? "Viva" : "Sem vida"}`}
          onAbrir={acionador => setOcorrenciaCria({ id: c.id, acionador })}/>)}>
        {avisoTentativa && <p className="text-sm text-ink-3">{avisoTentativa}</p>}
        <Collapsible open={posPartoAberto} onOpenChange={setPosPartoAberto}>
          <div className="historia-pares">
            <article>
              <small><VacaIcon aria-hidden="true"/>Matriz</small>
              <strong>{animal}</strong>
              <span>{p.assistenciaDescricao || "Assistência não informada"}</span>
              <CollapsibleTrigger asChild>
                <Button variant="outline">{posPartoAberto ? "Ocultar pós-parto" : "Ver pós-parto"}</Button>
              </CollapsibleTrigger>
            </article>
            {p.crias.map(c => {
              const peso = registro(c.filiacaoSnapshot).pesoKg;
              return <article key={c.id}>
                <small><BezerroIcon aria-hidden="true"/>{p.crias.length === 1 ? "Cria" : "Cria " + c.ordem}</small>
                <strong>{identificacaoCria(c) || "Sem identificação"}</strong>
                <span>{[texto(c.sexo), c.viva ? "Viva" : "Sem vida", peso == null ? null : texto(peso) + " kg"].filter(Boolean).join(" · ")}</span>
                <Button onClick={e => setOcorrenciaCria({ id: c.id, acionador: e.currentTarget })}>
                  Ver dados da cria
                </Button>
              </article>;
            })}
          </div>
          <CollapsibleContent>{clinica}</CollapsibleContent>
        </Collapsible>
      </ModalHistoriaCiclo>
      {operacoes}
      {cria && ocorrenciaCria && <DetalheCriaHistoria
        titulo={`Cria ${cria.ordem}`} animal={identificacaoCria(cria) || undefined}
        sintese={`${cria.viva ? "Cria viva" : "Cria sem vida"} · ${data}`}
        complemento={`Parto de ${animal}`} origem={modal.titulo} dataOrigem={data}
        animalId={cria.animalId} sitio={propriedadeId} acionador={ocorrenciaCria.acionador} voltar={voltar} fechar={modal.fechar}
        registro={<dl className="repro-dados-grade">
          <div><dt>Data do parto</dt><dd>{data}</dd></div>
          <div><dt>Situação do parto</dt><dd>{texto(p.status)}</dd></div>
          <div><dt>Responsável pelo parto</dt><dd>{p.responsavel ?? "Não informado"}</dd></div>
          <div><dt>Lançador do parto</dt><dd>{p.lancador?.nome ?? "Não informado"}</dd></div>
        </dl>}>
        <dl className="repro-dados-grade">
          <div><dt>Identificação</dt><dd>{identificacaoCria(cria) || "Não informada"}</dd></div>
          <div><dt>Sexo</dt><dd>{texto(cria.sexo)}</dd></div>
          <div><dt>Peso ao nascer</dt><dd>{registro(cria.filiacaoSnapshot).pesoKg == null ? "Não informado" : `${texto(registro(cria.filiacaoSnapshot).pesoKg)} kg`}</dd></div>
          <div><dt>Matriz do parto</dt><dd>{animal}</dd></div>
          <div><dt>Mãe genética</dt><dd>{cria.filiacao?.mae ?? "Não informada"}</dd></div>
          <div><dt>Pai</dt><dd>{cria.filiacao?.pai ?? "Não informado"}</dd></div>
          <div><dt>Receptora</dt><dd>{cria.filiacao?.receptora ?? "Não informada"}</dd></div>
          {!cria.animalId && <div><dt>Cadastro</dt><dd>Sem cadastro de animal</dd></div>}
        </dl>
      </DetalheCriaHistoria>}
    </>;
  }
  return <div className="repro-parto-detalhe">
      <div className="repro-parto-identidade flex flex-wrap justify-between items-center gap-3">
        <div>
          {!emModal && <h2 className="text-2xl font-semibold">Parto de {p.matriz.brinco}</h2>}
          <p className="mt-2 text-sm text-ink-3">
            {horarioRelatorio(
              formatBRDateISO(p.data),
              p.ocorridoEm,
              p.horarioEstimado,
            )}
          </p>
        </div>
        {!retornoFicha && !emModal && <Button
          variant="outline"
          onClick={() => navegarPara(`${fichaMatriz}?sitio=${propriedadeId}#reproducao`)}
        >
          Ver ficha da matriz
        </Button>}
      </div>
    {p.tentativaDesconhecida && <p className="text-sm text-ink-3">Parto acompanhado sem tentativa vinculada.</p>}
    {p.tentativaVinculadaForaDoSitio && <p className="text-sm text-ink-3">Tentativa vinculada em outro sítio.</p>}
    {p.tentativaConfirmadaId && <Button variant="outline" onClick={() => abrirTentativaVinculada(p.tentativaConfirmadaId!)}>Abrir tentativa vinculada</Button>}
    {declaracao}{clinica}{operacoes}
    <SecaoRecolhivel titulo="Autoria e observações" abertaInicial={false} acoes={anular}>{autoria}</SecaoRecolhivel>
  </div>;
}
