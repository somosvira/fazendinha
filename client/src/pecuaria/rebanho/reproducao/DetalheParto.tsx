import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { Baby, Scale } from "lucide-react";
import { formatarLancamento } from "./data-lancamento";
import { DadoReprodutivo, GradeReprodutiva } from "./GradeReprodutiva";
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
import { OrdenarConsulta, ordenarColecao, type ControleOrdenacao, type DefinicaoOrdenacao, type EstadoOrdenacao } from "@/financeiro/OrdenarConsulta";
import { useTelaPequena } from "@/financeiro/useTelaPequena";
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
import { reqV4, type FatoReprodutivo } from "./api";
import { consultaBezerreiro } from "../bezerreiro/api";
import { useConsultaBezerreiro } from "../bezerreiro/ui";
import type { OrigemColostro, Pagina } from "../bezerreiro/types";
import { RebanhoApiError } from "../api";
import "./modais-parto.css";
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
function textoEscore(valor: unknown) {
  // A API pode serializar as medições decimais como texto. Preserve observações e escalas livres.
  return typeof valor === "string" && /^-?\d+(?:[.,]\d+)?$/.test(valor.trim())
    ? numero(valor.trim().replace(",", "."))
    : texto(valor);
}

function pesoAoNascer(cria: CriaRelatorio) {
  const peso = cria.pesos[0]?.pesoKg ?? registro(cria.filiacaoSnapshot).pesoKg;
  return peso == null ? "Não informado" : `${numero(String(peso))} kg`;
}

function PesoOriginalCria({ cria }: { cria: CriaRelatorio }) {
  const original = registro(cria.filiacaoSnapshot).pesoKg;
  if (original == null || !cria.pesos[0] || Number(original) === Number(cria.pesos[0].pesoKg)) return null;
  return <div><dt>Peso informado originalmente</dt><dd>{numero(String(original))} kg</dd></div>;
}

function identificacaoCria(c: CriaRelatorio) {
  const dados = registro(c.filiacaoSnapshot);
  return [dados.brincoInformado, dados.nomeInformado]
    .filter((valor): valor is string => typeof valor === "string" && Boolean(valor.trim())).join(" · ");
}

function Lista<T extends { id: string }>({
  itens,
  colunas,
  rotulo,
  camposOrdenacao,
}: {
  itens: T[];
  colunas: ColunaTabela<T>[];
  rotulo: string;
  camposOrdenacao: DefinicaoOrdenacao<T>[];
}) {
  const [pagina, setPagina] = useState(1);
  const [ordem, setOrdem] = useState<EstadoOrdenacao>({ campo: "", direcao: "asc" });
  const mudar = (v: EstadoOrdenacao) => { setOrdem(v); setPagina(1); };
  const controle: ControleOrdenacao = { ...ordem, campos: camposOrdenacao, mudar, restaurar: () => mudar({ campo: "", direcao: "asc" }) };
  const ordenados = ordenarColecao(itens, camposOrdenacao, ordem);
  const telaPequena = useTelaPequena(639);
  const total = Math.max(1, Math.ceil(itens.length / 10)),
    atual = Math.min(pagina, total);
  return (
    <>
      {telaPequena && itens.length > 1 && <div className="mb-2"><OrdenarConsulta controle={controle} /></div>}
      <ConsultaOperacional
        icone={ICONES_TABELA.cria}
        rotulo={rotulo}
        ordenacao={controle}
        itens={ordenados.slice((atual - 1) * 10, atual * 10)}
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
  const enviando = useRef(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando.current) return;
    if (!data || data < parto.data.slice(0, 10)) { setErro("A data da avaliação deve ser igual ou posterior à data do parto."); return; }
    if (!valor.trim() || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(valor.trim()) || !Number.isFinite(Number(valor.replace(",", ".")))) { setErro("Informe um valor numérico para o escore."); return; }
    const dados = { propriedadeId, data, valor: Number(valor.replace(",", ".")) };
    const payload = JSON.stringify(dados);
    if (envio.current?.payload !== payload) envio.current = { payload, chave: crypto.randomUUID() };
    enviando.current = true;
    setSalvando(true); setErro(null);
    try { await reqV4(`/reproducao/partos/${encodeURIComponent(parto.id)}/escore`, { ...dados, chave: envio.current.chave }, "POST", propriedadeId); onSalvo(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar o escore."); }
    finally { enviando.current = false; setSalvando(false); }
  }
  return <PainelCadastro icon={Scale} aberto compacto camada={sobreDetalhe ? "sobreDetalhe" : "padrao"} titulo="Registrar escore de condição corporal (ECC)" subtitulo={[parto.matriz.brinco, parto.matriz.nome, formatBRDateISO(parto.data)].filter(Boolean).join(" · ")} onFechar={onFechar} bloqueado={salvando} alteracoesExternas={!!valor || !!data} rodape={fechar => <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={fechar} disabled={salvando}>Voltar</Button><Button type="submit" form="cadastro-ecc-parto" disabled={salvando}>Registrar escore</Button></div>}>
    <form id="cadastro-ecc-parto" onSubmit={salvar} className="grid gap-4"><ErrorBox erro={erro}/><label className="grid gap-1 text-sm">Data real da avaliação<DatePicker value={data} onChange={setData}/></label><label className="grid gap-1 text-sm">Valor do escore<Input inputMode="decimal" className={classeInput} value={valor} onChange={e => setValor(e.target.value)}/></label></form>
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
  modal?: {
    titulo: string; data: string; fechar: () => void; temTentativaNaFicha: boolean;
    tentativa?: FatoReprodutivo; intervaloDias?: number; crias?: FatoReprodutivo["crias"];
  };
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
  const [indiceCria, setIndiceCria] = useState(0);
  const [acessoRestrito, setAcessoRestrito] = useState(false);
  useEffect(() => { setPosPartoAberto(false); setIndiceCria(0); }, [id, propriedadeId]);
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
    setAcessoRestrito(false);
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
        if (ativo) {
          setAcessoRestrito(e instanceof RebanhoApiError && e.status === 403);
          setErro(
            e instanceof Error
              ? e.message
              : "Não foi possível consultar o parto.",
          );
        }
      });
    return () => {
      ativo = false;
    };
  }, [id, propriedadeId, revisao]);
  if (erro || !parto) {
    const conteudo = erro ? <div className="space-y-4"><ErrorBox erro={erro}/>
      {!acessoRestrito && <Button variant="outline" onClick={() => setRevisao(v => v + 1)}>Tentar novamente</Button>}</div>
      : <EsqueletoFicha label="Carregando parto"/>;
    return modal ? <ModalHistoriaCiclo titulo={modal.titulo} assunto="Parto"
      sintese={erro ? "Consulta do parto indisponível" : "Carregando parto"} complemento={modal.data}
      fechar={modal.fechar} registro={<dl><div><dt>Data do parto</dt><dd>{modal.data}</dd></div></dl>}>{conteudo}</ModalHistoriaCiclo> : conteudo;
  }
  const p = parto;
  function rotuloCria(c: CriaRelatorio) {
    const ficha = modal?.crias?.find(item => item.id === c.id || c.animalId && item.animalId === c.animalId)?.animal;
    const atual = ficha && [ficha.brinco, ficha.nome].filter(Boolean).join(" · ");
    return atual || identificacaoCria(c) || (c.animalId ? "Identificação na ficha" : "Sem identificação");
  }
  const linkRetirada = `/pecuaria/bezerreiro?aba=colostragem&propriedadeId=${propriedadeId}&partoId=${encodeURIComponent(p.id)}`;
  const retiradaBotao = <Button variant="outline" onClick={() => navegarPara(`${linkRetirada}&novaRetirada=1`)}>Registrar retirada de colostro</Button>;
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
      valor: ["ESCORE", "ESCALA_MIN", "ESCALA_MAX"].includes(r.campo) ? textoEscore(r.valor) : texto(r.valor),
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
    <p>{p.declaracaoConciliada.referencia?.split("-").reverse().join("/") || "Data desconhecida"} · {p.declaracaoConciliada.criadoPor?.nome ?? "Autoria não informada"} · {formatarLancamento(p.declaracaoConciliada.criadoEm)}</p>
    {p.declaracaoConciliada.observacao && <p>{p.declaracaoConciliada.observacao}</p>}
  </div>;
  const clinica = <div className="repro-parto-detalhe">
      {podeEditar && <div className="flex flex-wrap gap-3">
        {!modal && retiradaBotao}
        <Button variant="outline" onClick={() => {setComplemento(undefined);setAcao("corrigir");}}>Corrigir / completar parto</Button>
      </div>}
      {!modal && p.status !== "VALIDO" && (
        <Pill tone="amber">Registro anulado · preservado no histórico</Pill>
      )}
      {!modal && <section className="repro-parto-clinica" aria-label="Desfecho e assistência"><h2>Desfecho e assistência</h2><dl className="repro-dados-grade">
        <div><dt>Desfecho</dt><dd>{texto(p.desfecho)} · {texto(p.tipo)}</dd></div>
        <div><dt>Crias</dt><dd>{p.crias.length} · {p.crias.filter(c => c.viva).length} vivas</dd></div>
        {modal && <div><dt>Parto induzido</dt><dd>{texto(p.induzido)}</dd></div>}
        <div><dt>Retenção de placenta</dt><dd>{texto(p.retencaoPlacenta)}</dd></div><div><dt>Grau de RP</dt><dd>{p.grauRetencaoPlacenta ?? "Não informado"}</dd></div>
        <div><dt>Dificuldade</dt><dd>{texto(p.dificuldade)}</dd></div>
        <div><dt>Assistência</dt><dd>{p.assistenciaDescricao ?? "Não informada"}</dd></div>
      </dl></section>}
      {!modal && <SecaoFicha className="repro-parto-crias" titulo="Crias e colostro" resumo="Identificação, filiação e situação de cada cria">
        <div className="repro-crias-grade">{p.crias.map(c => <article className="repro-cria" key={c.id}>
          <header><h3>{modal ? identificacaoCria(c) || `Cria ${c.ordem}` : c.animalId ? <IdentificacaoReproducao id={c.animalId} brinco={texto(registro(c.filiacaoSnapshot).brincoInformado ?? `Cria ${c.ordem}`)} sitio={propriedadeId}/> : <BotaoAcao variant="ghost" onClick={() => setCriaAberta(c)}>{texto(registro(c.filiacaoSnapshot).brincoInformado ?? `Cria ${c.ordem}`)}</BotaoAcao>}</h3><Pill tone={c.viva ? "green" : "neutral"}>{c.viva ? "Viva" : "Sem vida"}</Pill></header>
          <dl className="repro-dados-grade"><div><dt>Sexo</dt><dd>{texto(c.sexo)}</dd></div><div><dt>Peso ao nascer</dt><dd>{pesoAoNascer(c)}</dd></div><PesoOriginalCria cria={c} /><div><dt>Mãe genética</dt><dd>{c.filiacao?.mae ?? "Não informada"}</dd></div><div><dt>Pai</dt><dd>{c.filiacao?.pai ?? "Não informado"}</dd></div><div><dt>Receptora</dt><dd>{c.filiacao?.receptora ?? "Não informada"}</dd></div><div><dt>Colostro</dt><dd>{c.colostro.length ? `${c.colostro.length} fornecimento${c.colostro.length === 1 ? "" : "s"} registrado${c.colostro.length === 1 ? "" : "s"}` : "Nenhum fornecimento informado"}</dd></div></dl>
          <footer>{!modal && (c.animalId ? <LinkReproducao botao href={`/pecuaria/rebanho/animais/${c.animalId}`} sitio={propriedadeId}>Ver ficha</LinkReproducao> : <span>Sem cadastro de animal</span>)}{podeEditar && c.viva && <BotaoAcao variant="outline" aria-label={`Gerenciar colostro da cria ${c.ordem}`} onClick={() => setCriaColostro(c.id)}>Colostro</BotaoAcao>}</footer>
        </article>)}</div>{!p.crias.length && <p>Nenhuma cria informada.</p>}
      </SecaoFicha>}
      <div className="repro-parto-grade">
      <SecaoFicha
        titulo="Pesos vinculados"
        acoes={podeEditar ? <Button variant="outline" onClick={()=>{setComplemento("peso");setAcao("corrigir");}}>Registrar pesagem da matriz</Button> : undefined}
        resumo="Pesagens da matriz e das crias associadas ao parto"
      >
        <Lista
          rotulo="Pesos do parto"
          itens={pesos}
          camposOrdenacao={[
            { chave: "sujeito", rotulo: "Animal", tipo: "texto", obter: w => w.sujeito },
            { chave: "data", rotulo: "Data", tipo: "data", obter: w => w.data },
            { chave: "peso", rotulo: "Peso", tipo: "numero", obter: w => w.pesoKg },
          ]}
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
          camposOrdenacao={[
            { chave: "data", rotulo: "Data", tipo: "data", obter: e => e.data },
            { chave: "campo", rotulo: "Informação", tipo: "texto", obter: e => e.campo },
            { chave: "responsavel", rotulo: "Responsável", tipo: "texto", obter: e => e.responsavel },
          ]}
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
          camposOrdenacao={[
            { chave: "cria", rotulo: "Cria", tipo: "texto", obter: f => f.cria },
            { chave: "quantidade", rotulo: "Quantidade", tipo: "numero", obter: f => f.quantidadeLitros },
            { chave: "forma", rotulo: "Forma", tipo: "texto", obter: f => f.forma == null ? null : texto(f.forma) },
          ]}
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
          camposOrdenacao={[
            { chave: "data", rotulo: "Data", tipo: "data", obter: e => e.data },
            { chave: "tipo", rotulo: "Avaliação", tipo: "texto", obter: e => nomeExame(e.tipoExameId, e.tipo) },
            { chave: "realizacao", rotulo: "Realização", tipo: "texto", obter: e => texto(e.realizacao) },
            { chave: "status", rotulo: "Situação", tipo: "texto", obter: e => texto(e.status) },
          ]}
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
          camposOrdenacao={[
            { chave: "inicio", rotulo: "Início", tipo: "data", obter: o => o.inicio },
            { chave: "fim", rotulo: "Fim", tipo: "data", obter: o => o.fim },
          ]}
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
  const animalDoAjuste = [p.matriz.brinco, p.matriz.nome].filter(Boolean).join(" · ");
  const contextoDoAjuste = `Parto · ${formatBRDateISO(p.data)}`;
  const operacoes = <>
      {podeEditar && cadastroEscore && <CadastroEscore sobreDetalhe={emModal} parto={p} propriedadeId={propriedadeId} onFechar={() => setCadastroEscore(false)} onSalvo={() => { setCadastroEscore(false); atualizar(); }}/>}
      {podeEditar && acao === "corrigir" && <CorrigirFato sobreDetalhe={emModal} animal={animalDoAjuste} contexto={contextoDoAjuste} complementoInicial={complemento} tipo="parto" id={p.id} animalId={p.matriz.id} propriedadeId={propriedadeId} tipoPartoInicial={p.tipo ?? undefined} onFechar={() => setAcao(null)} onSalvo={atualizar}/>}
      {podeEditar && acao === "anular" && <AnularFato sobreDetalhe={emModal} animal={animalDoAjuste} contexto={contextoDoAjuste}
        resumo={[["Desfecho", texto(p.desfecho ?? p.tipo)], ["Responsável", p.responsavel ?? "Não informado"]]} tipo="partos" id={p.id} propriedadeId={propriedadeId} onFechar={() => setAcao(null)} onSalvo={atualizar}/>}
      {criaAberta && <DialogFinanceiro icon={Baby} titulo={`Cria ${criaAberta.ordem}`} elevado={emModal} className={emModal ? "z-[1220]" : undefined} onClose={()=>setCriaAberta(null)}><div><p>{criaAberta.viva ? "Viva · identificação provisória" : "Sem vida · sem cadastro de animal ativo"}</p><p className="mt-2">Sexo: {texto(criaAberta.sexo)}</p><p className="mt-2">Peso informado: {texto(registro(criaAberta.filiacaoSnapshot).pesoKg)}</p></div></DialogFinanceiro>}
      {podeEditar && criaSelecionada && <ColostroCria key={criaSelecionada.id} criaId={criaSelecionada.id}
        propriedadeId={propriedadeId} dataParto={p.data} podeLancar={podeLancar} onMudou={atualizar}
        modal={{ titulo: "Fornecimento de colostro", cria: identificacaoCria(criaSelecionada) || `Cria ${criaSelecionada.ordem}`,
          matriz: animalDoAjuste, fechar: () => setCriaColostro(null) }}/>}
  </>;
  const autoria = <>
        <dl className={modal ? "parto-consulta-grade" : "grid gap-3 sm:grid-cols-2"}>
          {!modal && <div>
            <dt>Responsável pelo parto</dt>
            <dd>{p.responsavel ?? "Não informado"}</dd>
          </div>}
          <div>
            <dt>Lançado por</dt>
            <dd>{p.lancador?.nome ?? "Não informado"}</dd>
          </div>
          {modal ? <>
            <div><dt>Parto induzido</dt><dd>{texto(p.induzido)}</dd></div>
            <div><dt>Dificuldade no parto</dt><dd>{texto(p.dificuldade)}</dd></div>
            <div><dt>Data do parto</dt><dd>{horarioRelatorio(formatBRDateISO(p.data), p.ocorridoEm, p.horarioEstimado)}</dd></div>
            {p.status !== "VALIDO" && <div><dt>Situação do registro</dt><dd>{texto(p.status)}</dd></div>}
          </> : <div><dt>Indução</dt><dd>{texto(p.induzido)}</dd></div>}
          <div><dt>Registro</dt><dd>Versão {p.versao} · {formatarLancamento(p.criadoEm)}</dd></div>
        </dl>
        {p.observacao && (!modal || p.desfecho !== "ABORTO" && p.tipo !== "ABORTO") && (
          <p className="mt-4 whitespace-pre-wrap">{textoIdeagri(p.observacao)}</p>
        )}
  </>;
  const anular = podeEditar && <Button variant={modal ? "outline" : "ghost"} className={modal ? "detalhe-fato-anular" : undefined} onClick={() => setAcao("anular")}>Conferir anulação</Button>;
  if (modal) {
    const animal = [p.matriz.brinco, p.matriz.nome].filter(Boolean).join(" · ");
    const desfecho = p.status === "ANULADO" ? "Parto anulado"
      : p.tipo === "NORMAL" || p.tipo === "DISTOCICO" || p.tipo === "PARTO_DISTOCICO" ? `Parto ${texto(p.tipo).toLowerCase()}`
      : texto(p.tipo ?? p.desfecho);
    const data = formatBRDateISO(p.data);
    const cria = p.crias.find(c => c.id === ocorrenciaCria?.id);
    const voltar = () => setOcorrenciaCria(null);
    const selecionada = p.crias[Math.min(indiceCria, p.crias.length - 1)];
    const aborto = p.desfecho === "ABORTO" || p.tipo === "ABORTO";
    const numeroCrias = p.crias.length === 1 ? `1 cria ${p.crias[0].viva ? "viva" : "natimorta"}`
      : p.crias.length ? `${p.crias.length} crias · ${p.crias.filter(c => c.viva).length} com vida` : "Sem crias";
    const tentativa = modal.tentativa?.id === p.tentativaConfirmadaId ? modal.tentativa : undefined;
    const genetica = tentativa?.geneticaSnapshot;
    const material = genetica?.material;
    const filiacao = selecionada?.filiacao;
    const pesoMatriz = p.pesosMatriz[0]?.pesoKg;
    const avaliacao = p.acompanhamentos?.find(e => e.status === "VALIDO" && e.realizacao === "REALIZADO");
    const retencao = p.retencaoPlacenta === true && p.grauRetencaoPlacenta != null ? `Sim · grau ${p.grauRetencaoPlacenta}` : texto(p.retencaoPlacenta);
    const rotuloGenitor = (genitor?: { nome: string | null; brinco?: string; codigo?: string | null }) =>
      [genitor?.brinco || genitor?.codigo, genitor?.nome].filter(Boolean).join(" · ");
    return <>
      <ModalHistoriaCiclo titulo={modal.titulo} animal={animal} dataCabecalho={data}
        sintese={`${desfecho} · ${data}`} ocultarSintese
        assunto="Parto" fechar={modal.fechar} acoes={anular} registro={<div className="space-y-3">{autoria}{declaracao}</div>}
        vinculos={p.crias.length > 0 && p.crias.map(c => <VinculoModalHistoria key={c.id} id={c.id}
          motivo="Cria do parto" titulo={`Cria ${c.ordem} · ${rotuloCria(c)}`}
          metadado={`${data} · ${c.viva ? "Viva" : "Natimorta"}`}
          onAbrir={acionador => setOcorrenciaCria({ id: c.id, acionador })}/>)}>
        <div className="grid gap-3">
          <div className="modal-terrano-faixa">
            <BezerroIcon aria-hidden="true" />
            <span><strong>{desfecho}</strong> · <time>{p.ocorridoEm ? horarioRelatorio(data, p.ocorridoEm, p.horarioEstimado) : data}</time></span>
            <span>{numeroCrias}</span>
          </div>
          <section aria-label="Desfecho e assistência">
            <GradeReprodutiva titulo={aborto ? "Aborto" : "Parto"} icone={Baby}>
              {!aborto && <DadoReprodutivo rotulo="Tipo de parto">{p.tipo === "NASCIMENTO" ? "Não informado" : texto(p.tipo)}</DadoReprodutivo>}
              <DadoReprodutivo rotulo="Assistência">{p.assistenciaDescricao ?? "Não informada"}</DadoReprodutivo>
              <DadoReprodutivo rotulo="Responsável">{p.responsavel ?? "Não informado"}</DadoReprodutivo>
              <DadoReprodutivo rotulo="Origem">{p.declaracaoConciliada ? "Declaração conciliada" : "Registro de parto"}</DadoReprodutivo>
              {aborto && p.observacao && <DadoReprodutivo rotulo="Explicação do aborto" inteiro>{textoIdeagri(p.observacao)}</DadoReprodutivo>}
            </GradeReprodutiva>
          </section>
          {p.crias.length > 1 && <div className="parto-crias-opcoes" role="group" aria-label="Selecionar cria">
            {p.crias.map((c, i) => <Button key={c.id} variant={i === indiceCria ? "default" : "outline"} aria-pressed={i === indiceCria}
              onClick={() => setIndiceCria(i)}>Cria {c.ordem} · {c.viva ? "Viva" : "Natimorta"}</Button>)}
          </div>}
          <Collapsible open={posPartoAberto} onOpenChange={setPosPartoAberto} className="grid gap-3">
            <div className="parto-consulta-par">
              <article>
                <small><VacaIcon aria-hidden="true"/>Matriz</small>
                <strong>{animal}</strong>
                <dl className="parto-consulta-grade">
                  <div><dt>Peso da matriz</dt><dd>{pesoMatriz == null ? "Não informado" : `${numero(pesoMatriz)} kg`}</dd></div>
                  <div><dt>ECC da matriz</dt><dd>{resumoEscore(p.escoresMatriz)}</dd></div>
                </dl>
                <CollapsibleTrigger asChild>
                  <Button variant="outline">{posPartoAberto ? "Ocultar pós-parto" : "Ver pós-parto"}</Button>
                </CollapsibleTrigger>
              </article>
              {selecionada && <article key={selecionada.id}>
                <small><BezerroIcon aria-hidden="true"/>{p.crias.length === 1 ? "Cria" : `Cria ${selecionada.ordem}`} · {selecionada.viva ? "Viva" : "Natimorta"}</small>
                <strong>{rotuloCria(selecionada)}</strong>
                <dl className="parto-consulta-grade">
                  <div><dt>Sexo</dt><dd>{texto(selecionada.sexo)}</dd></div>
                  <div><dt>Peso ao nascer</dt><dd>{pesoAoNascer(selecionada)}</dd></div>
                </dl>
                {selecionada.animalId && <LinkReproducao botao href={`/pecuaria/rebanho/animais/${selecionada.animalId}`} sitio={propriedadeId}>Ver ficha da cria</LinkReproducao>}
                <Button variant={selecionada.animalId ? "outline" : "default"} onClick={e => setOcorrenciaCria({ id: selecionada.id, acionador: e.currentTarget })}>
                  Ver dados da cria
                </Button>
              </article>}
            </div>
            <CollapsibleContent>{clinica}</CollapsibleContent>
          </Collapsible>
          <section className="parto-consulta-grupo parto-consulta-cuidados" aria-label="Cuidados do parto">
            <dl className="parto-consulta-grade">
              <div><dt>Retenção de placenta</dt><dd>{retencao}</dd></div>
              <div><dt>Avaliação pós-parto</dt><dd>{avaliacao ? `${nomeExame(avaliacao.tipoExameId, avaliacao.tipo)} · ${formatBRDateISO(avaliacao.data)}` : "Não informada"}</dd></div>
              {p.ocorrenciasRetencaoPlacenta.length > 0 && <div><dt>Ocorrência sanitária</dt><dd>Retenção de placenta · {formatBRDateISO(p.ocorrenciasRetencaoPlacenta[0].inicio)}</dd></div>}
              {modal.intervaloDias != null && <div><dt>Intervalo entre partos</dt><dd>{modal.intervaloDias} dias</dd></div>}
            </dl>
            <RetiradasParto id={p.id} sitio={propriedadeId} revisao={revisao} />
            {podeEditar && <div className="mt-3 flex flex-wrap gap-2">{retiradaBotao}
              {selecionada?.viva && <Button variant="outline" onClick={() => setCriaColostro(selecionada.id)}>Fornecimento de colostro</Button>}
            </div>}
          </section>
          <section className="parto-consulta-grupo">
            <h2>Genética e origem</h2>
            {avisoTentativa && <p className="mb-2 text-sm text-ink-3">{avisoTentativa}</p>}
            {(tentativa || filiacao) && <dl className="parto-consulta-grade">
              {material && <div><dt>Produto genético</dt><dd>{material.nome ?? material.nomeProduto ?? "Não informado"}</dd></div>}
              {material?.partida && <div><dt>Lote do material</dt><dd>{material.partida.codigo ?? material.partida.numero ?? "Não informado"}</dd></div>}
              {tentativa?.idadeEmbriaoDias != null && <div><dt>Idade do embrião</dt><dd>{tentativa.idadeEmbriaoDias} dias</dd></div>}
              {(tentativa?.tipo === "TE" || filiacao?.receptora) && <div><dt>Receptora</dt><dd>{filiacao?.receptora || animal}</dd></div>}
              <div><dt>Pai</dt><dd>{rotuloGenitor(genetica?.pai) || filiacao?.pai || "Não informado"}</dd></div>
              <div><dt>Mãe genética</dt><dd>{rotuloGenitor(genetica?.mae) || filiacao?.mae || "Não informada"}</dd></div>
            </dl>}
            {!tentativa && !filiacao && !avisoTentativa && <p className="text-sm text-ink-3">Origem genética não informada.</p>}
          </section>
        </div>
      </ModalHistoriaCiclo>
      {operacoes}
      {cria && ocorrenciaCria && <DetalheCriaHistoria
        titulo={`Cria ${cria.ordem}`} animal={rotuloCria(cria)}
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
          <div><dt>Identificação</dt><dd>{rotuloCria(cria)}</dd></div>
          <div><dt>Sexo</dt><dd>{texto(cria.sexo)}</dd></div>
          <div><dt>Peso ao nascer</dt><dd>{pesoAoNascer(cria)}</dd></div>
          <PesoOriginalCria cria={cria} />
          <div><dt>Matriz do parto</dt><dd>{animal}</dd></div>
          <div><dt>Mãe genética</dt><dd>{cria.filiacao?.mae ?? "Não informada"}</dd></div>
          <div><dt>Pai</dt><dd>{cria.filiacao?.pai ?? "Não informado"}</dd></div>
          <div><dt>Receptora</dt><dd>{cria.filiacao?.receptora ?? "Não informada"}</dd></div>
          {!cria.animalId && <div><dt>Cadastro</dt><dd>Sem cadastro de animal</dd></div>}
        </dl>
        {cria.viva && <ColostroCria key={cria.id} criaId={cria.id} propriedadeId={propriedadeId} dataParto={p.data} podeLancar={podeEditar} onMudou={atualizar}/>}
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

function resumoEscore(escores: PartoOperacional["escoresMatriz"]) {
  const exame = escores.find(e => e.resultados.some(r => r.campo === "ESCORE"));
  const valor = exame?.resultados.find(r => r.campo === "ESCORE")?.valor;
  const maximo = exame?.resultados.find(r => r.campo === "ESCALA_MAX")?.valor;
  return valor == null ? "Não informado" : [textoEscore(valor), maximo == null ? null : textoEscore(maximo)].filter(Boolean).join(" / ");
}

function RetiradasParto({ id, sitio, revisao }: { id: string; sitio: number; revisao: number }) {
  const [pagina, setPagina] = useState(1);
  const tamanho = 10;
  const { dados, erro, tentar } = useConsultaBezerreiro<Pagina<OrigemColostro>>(
    `/colostro/origens${consultaBezerreiro({ partoId: id, tipo: "NAO_ENRIQUECIDO", pagina, tamanho })}`,
    sitio, revisao,
  );
  const itens = dados?.itens ?? [];
  const titulo = "Colostro retirado";
  return <section className="mt-3 text-sm" aria-label={titulo}>
    <h3 className="font-semibold">{titulo}</h3>
    {erro ? <div className="my-2 grid justify-items-start gap-2"><ErrorBox erro={erro} />
      <Button variant="outline" onClick={tentar}>Tentar novamente</Button></div>
      : !dados ? <p role="status">Consultando retiradas confirmadas…</p>
      : itens.length === 0 ? <p>Nenhuma retirada confirmada.</p>
      : <ul className="grid gap-2 pt-1">
        {itens.map(origem => <li key={origem.id} className="flex flex-wrap gap-x-4 gap-y-1">
          <time dateTime={origem.data}>{formatBRDateISO(origem.data)}</time>
          <strong>{numero(String(origem.quantidadeLitros))} L</strong>
          <span>{origem.brix.resultado == null ? "Brix não informado" : `${numero(String(origem.brix.resultado))}% Brix`}</span>
        </li>)}
      </ul>}
    {dados && dados.total > tamanho && <Paginacao paginaAtual={pagina} totalPaginas={Math.ceil(dados.total / tamanho)} totalItens={dados.total}
      itensPorPagina={tamanho} onPaginaChange={setPagina} rotulo="retiradas confirmadas" idSelect="retiradas-parto" />}
  </section>;
}
