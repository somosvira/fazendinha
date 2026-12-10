import { SeletorProdutoLocal } from "../../../estoque/SeletorProdutoLocal";
import "./programacao-retirada.css";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { DialogConsultaLeite as SecaoDetalhesLeite } from "./DialogConsultaLeite";
import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Settings2 } from "lucide-react";
import { PainelCadastro } from "@/financeiro/PainelCadastro";
import { listarProdutos, type ProdutoDTO } from "../../../estoque/api";
import { getPropriedadeAtiva, pedirTrocaSitio } from "../../../propriedadeScope";
import { listarPropriedades, type PropriedadeDTO } from "../../../api/propriedades";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { consultarLeite, registrarLeite } from "./operacoes-api";
import {
  dataValida,
  formatarLitros,
  hojeOperacional,
  lerLitros,
} from "./modelo";
import {
  diasSemana,
  nomeProgramacao,
  type ConsultaProgramacaoDTO,
  type TipoProgramacao,
} from "./programacao-types";
import "./operacoes.css";
import "./leite.css";
import { Empty, TabelaFinanceira } from "@/financeiro/financeiro-ui";
const dataPt = (data: string) =>
  new Date(`${data}T12:00:00Z`).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
export function ProgramacaoRetirada({ podeLancar, tituloPagina = false }: { podeLancar: boolean; tituloPagina?: boolean }) {
  const sitio = getPropriedadeAtiva();
  return sitio == null ? <ProgramacaoRetiradaConsolidada tituloPagina={tituloPagina} /> : <ProgramacaoRetiradaDoSitio key={sitio} sitio={sitio} podeLancar={podeLancar} tituloPagina={tituloPagina} />;
}

type RotinaSitio = { sitio: PropriedadeDTO; dados: ConsultaProgramacaoDTO };
const nomeSitio = (p: PropriedadeDTO) => p.apelido || p.nome;

/** Todos os sítios: a rotina vigente de cada sítio, só para consulta. A linha abre o sítio para configurar. */
function ProgramacaoRetiradaConsolidada({ tituloPagina }: { tituloPagina: boolean }) {
  const Titulo = tituloPagina ? "h1" : "h2";
  const [data, setData] = useState(hojeOperacional);
  const [rotinas, setRotinas] = useState<RotinaSitio[] | null>(null);
  const [falhas, setFalhas] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    let ativo = true;
    setRotinas(null); setFalhas([]); setErro("");
    if (!dataValida(data)) return;
    void listarPropriedades().then(async lista => {
      const sitios = lista.filter(p => p.ativo !== false).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
      const respostas = await Promise.allSettled(sitios.map(s => consultarLeite<ConsultaProgramacaoDTO>(`/programacao?data=${data}`, s.id)));
      if (!ativo) return;
      setRotinas(respostas.flatMap((r, i) => r.status === "fulfilled" ? [{ sitio: sitios[i], dados: r.value }] : []));
      setFalhas(respostas.flatMap((r, i) => r.status === "rejected" ? [nomeSitio(sitios[i])] : []));
    }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar os sítios."); });
    return () => { ativo = false; };
  }, [data, revisao]);
  return (
    <section className="leite-operacoes leite-programacao-retirada">
      <Titulo className="leite-titulo-secao">Rotina de coleta </Titulo>
      <div className="leite-form-inline">
        <label>
          Data de referência
          <DatePicker aria-label="Data de referência" value={data} onChange={setData} />
        </label>
        <Button variant="outline" className="leite-secondary" disabled={!rotinas && !erro} onClick={() => setRevisao(r => r + 1)}>Atualizar</Button>
      </div>
      {erro && <p role="alert">{erro}</p>}
      {falhas.length > 0 && <p role="alert">Não foi possível consultar: {falhas.join(", ")}.</p>}
      {!rotinas && !erro ? <EsqueletoTabela label="Consultando a programação dos sítios" />
        : rotinas && <TabelaFinanceira icone={ICONES_TABELA.sitio} rotulo="Rotina de coleta por sítio" itens={rotinas} chaveDe={r => r.sitio.id}
          onAbrir={r => pedirTrocaSitio(r.sitio.id)} rotuloLinha={r => `Abrir a rotina de coleta de ${nomeSitio(r.sitio)}`}
          vazio="Nenhum sítio ativo."
          colunas={[
            { chave: "sitio", titulo: "Sítio", principal: true, celula: r => nomeSitio(r.sitio) },
            { chave: "rotina", titulo: "Rotina vigente", larguraFlexivel: true, celula: r => r.dados.vigente ? nomeProgramacao(r.dados.vigente) : "Sem rotina" },
            { chave: "proxima", titulo: "Próxima coleta prevista", celula: r => r.dados.previsoes[0] ? dataPt(r.dados.previsoes[0].data) : "—" },
            { chave: "meta", titulo: "Meta", alinhamento: "direita", celula: r => r.dados.meta ? formatarLitros(Number(r.dados.meta.metaLitros)) : "—" },
          ]} />}
    </section>
  );
}

function ProgramacaoRetiradaDoSitio({ sitio, podeLancar, tituloPagina }: { sitio: number; podeLancar: boolean; tituloPagina: boolean }) {
  const Titulo = tituloPagina ? "h1" : "h2";
  const [data, setData] = useState(hojeOperacional);
  const [dados, setDados] = useState<ConsultaProgramacaoDTO | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [config, setConfig] = useState(false);
  const [aviso, setAviso] = useState("");
  const geracao = useRef(0);
  useEffect(() => {
    const atual = ++geracao.current;
    setDados(null);
    setErro("");
    setCarregando(true);
    if (!dataValida(data)) {
      setCarregando(false);
      return;
    }
    void consultarLeite<ConsultaProgramacaoDTO>(
      `/programacao?data=${data}`,
      sitio,
    )
      .then((r) => {
        if (atual === geracao.current) setDados(r);
      })
      .catch((e) => {
        if (atual === geracao.current)
          setErro(
            e instanceof Error
              ? e.message
              : "Não foi possível consultar a programação.",
          );
      })
      .finally(() => {
        if (atual === geracao.current) setCarregando(false);
      });
    return () => {
      geracao.current++;
    };
  }, [data, sitio, revisao]);
  return (
    <section className="leite-operacoes leite-programacao-retirada">
      <Titulo className="leite-titulo-secao">Rotina de coleta </Titulo>

      <div className="leite-form-inline">
        <label>
          Data de referência
          <DatePicker aria-label="Data de referência" value={data} onChange={setData} />
        </label>
        <Button variant="outline" className="leite-secondary"
          disabled={carregando}
          onClick={() => setRevisao((r) => r + 1)}>
          Atualizar
        </Button>
        {podeLancar && (
          <Button disabled={!dados || carregando}
            onClick={() => setConfig(true)}>
            <Settings2 size={16} aria-hidden /> Configurar rotina de coleta
          </Button>
        )}
      </div>
      {carregando && <p role="status">Consultando a programação…</p>}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {dados && (
        <>
          <h2>Rotina vigente na referência</h2>
          {dados.vigente ? (
            <p>
              <strong>{nomeProgramacao(dados.vigente)}</strong> · versão{" "}
              {dados.vigente.versao} · vigente desde{" "}
              {dataPt(dados.vigente.vigenteDesde)}
            </p>
          ) : (
            <Empty>Nenhuma programação vigente nesta data.</Empty>
          )}
          {dados.meta && (
            <div>
              <h2>Conferência da meta </h2>
              <p>
                {dados.meta.estado === "NAO_AFERIVEL"
                  ? "Meta não aferível"
                  : dados.meta.estado === "ATINGIDA"
                    ? "Meta atingida: conferir a necessidade de retirada"
                    : "Saldo abaixo da meta"}
              </p>
              <dl className="leite-indicadores">
                <div>
                  <dt>Meta configurada</dt>
                  <dd>{formatarLitros(Number(dados.meta.metaLitros))}</dd>
                </div>
                <div>
                  <dt>Saldo físico disponível</dt>
                  <dd>
                    {dados.meta.saldoLitros === null
                      ? "Não aferível"
                      : formatarLitros(Number(dados.meta.saldoLitros))}
                  </dd>
                </div>
              </dl>
              {dados.meta.motivo && <p>{dados.meta.motivo}</p>}

            </div>
          )}
          <h2>
            <CalendarDays size={20} aria-hidden /> Próximos 14 dias · previsão
          </h2>
          <div className="leite-lista-opcoes"></div>
          {dados.previsoes.length ? ((
            <div className="leite-tabela-scroll">
                            <TabelaFinanceira compacta rotulo="Datas previstas de coleta" itens={dados.previsoes} chaveDe={(p) => p.data} colunas={[
                { chave: "data", titulo: "Data", principal: true, celula: (p) => <>{dataPt(p.data)}</> },
                { chave: "programao", titulo: "Programação", celula: (p) => <>{nomeProgramacao(
                          dados.historico.find(
                            (h) => h.id === p.programacaoId,
                          )!,
                        )}</> },
                { chave: "natureza", titulo: "Natureza", celula: (_) => <>Previsão</> },
              ]} />
            </div>
          )) : (
            <p>
              {dados.vigente?.tipo === "META_LITROS"
                ? "A meta de litros não determina uma data de retirada."
                : "Nenhuma retirada prevista no intervalo."}
            </p>
          )}
          <SecaoDetalhesLeite  titulo={<>
              Histórico da rotina de coleta ({dados.historico.length})
            </>}>

            {dados.historico.length ? (
              <div className="leite-tabela-scroll">
                                <TabelaFinanceira compacta rotulo="Histórico da programação" itens={dados.historico} chaveDe={(p) => p.id} colunas={[
                  { chave: "verso", titulo: "Versão", principal: true, celula: (p) => <>{p.versao}</> },
                  { chave: "vigncia", titulo: "Vigência", celula: (p) => <>{dataPt(p.vigenteDesde)}</> },
                  { chave: "regra", titulo: "Regra", larguraFlexivel: true, celula: (p) => <>{nomeProgramacao(p)}</> },
                ]} />
              </div>
            ) : (
              <Empty>Ainda não há versões registradas.</Empty>
            )}
          </SecaoDetalhesLeite>
          {config && (
            <ConfigurarRetirada
              dados={dados}
              aoFechar={() => setConfig(false)}
              aoSalvar={() => {
                setConfig(false);
                setAviso(
                  "Nova rotina de coleta salva. As versões anteriores foram preservadas.",
                );
                setRevisao((r) => r + 1);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
function ConfigurarRetirada({
  dados,
  aoFechar,
  aoSalvar,
}: {
  dados: ConsultaProgramacaoDTO;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const ultima = dados.historico[0];
  const vigente = dados.vigente;
  const proximaData = ultima
    ? new Date(`${ultima.vigenteDesde}T12:00:00Z`)
    : null;
  if (proximaData) proximaData.setUTCDate(proximaData.getUTCDate() + 1);
  const minima =
    proximaData && proximaData.toISOString().slice(0, 10) > hojeOperacional()
      ? proximaData.toISOString().slice(0, 10)
      : hojeOperacional();
  const [vigencia, setVigencia] = useState(minima);
  const [tipo, setTipo] = useState<TipoProgramacao>(vigente?.tipo ?? "DIARIA");
  const [dia, setDia] = useState(vigente?.diaSemana ?? 1);
  const [dias, setDias] = useState(vigente?.diasSemana ?? []);
  const [meta, setMeta] = useState(vigente?.metaLitros ?? "");
  const [produto, setProduto] = useState(vigente?.produtoId ?? "");
  const [produtos, setProdutos] = useState<ProdutoDTO[]>([]);
  const [erro, setErro] = useState("");
  const [erroProdutos, setErroProdutos] = useState("");
  const [revisaoProdutos, setRevisaoProdutos] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  useEffect(() => {
    let atual = true;
    setErroProdutos("");
    void listarProdutos({ ativo: true })
      .then((r) => {
        if (atual)
          setProdutos(
            r.filter((p) => p.unidade === "L" && !p.rastrearPartidas),
          );
      })
      .catch((e) => {
        if (atual)
          setErroProdutos(
            e instanceof Error
              ? e.message
              : "Não foi possível consultar produtos.",
          );
      });
    return () => {
      atual = false;
    };
  }, [revisaoProdutos]);
  async function salvar() {
    if (salvando) return;
    setErro("");
    let extra: Record<string, unknown> = {};
    if (tipo === "SEMANAL") extra = { diaSemana: dia };
    else if (tipo === "DIAS_ESCOLHIDOS") {
      if (!dias.length) {
        setErro("Escolha ao menos um dia da semana.");
        return;
      }
      extra = { diasSemana: [...dias].sort() };
    } else if (tipo === "META_LITROS") {
      try {
        const litros = lerLitros(meta);
        if (litros === null || litros <= 0 || !produto) {
          setErro("Informe uma meta positiva e selecione o produto de leite.");
          return;
        }
        extra = { produtoId: produto, metaLitros: litros };
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Meta inválida");
        return;
      }
    }
    setSalvando(true);
    try {
      await registrarLeite("/programacao", dados.propriedadeId, {
        propriedadeId: dados.propriedadeId,
        versaoEsperada: dados.versaoAtual,
        vigenteDesde: vigencia,
        tipo,
        ...extra,
      });
      if (vivo.current) aoSalvar();
    } catch (e) {
      if (vivo.current)
        setErro(
          e instanceof Error
            ? e.message
            : "Não foi possível salvar. Os campos foram preservados.",
        );
    } finally {
      if (vivo.current) setSalvando(false);
    }
  }
  const formId = useId();
  return (
    <PainelCadastro aberto titulo="Configurar rotina de coleta" onFechar={aoFechar} bloqueado={salvando}
      alteracoesExternas={vigencia !== minima || tipo !== (vigente?.tipo ?? "DIARIA") ||
        dia !== (vigente?.diaSemana ?? 1) || dias.length !== (vigente?.diasSemana?.length ?? 0) ||
        dias.some((d, i) => d !== vigente?.diasSemana?.[i]) || produto !== (vigente?.produtoId ?? "")}
      rodape={fechar => <>
        <Button variant="outline" type="button" disabled={salvando} onClick={fechar}>Cancelar</Button>
        <Button type="submit" form={formId} disabled={salvando}>{salvando ? "Salvando…" : "Salvar rotina de coleta"}</Button>
      </>}>
        
        <form id={formId} className="leite-operacoes"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <fieldset disabled={salvando}>
            <label>
              Vigente desde
              <DatePicker aria-label="Vigente desde" required min={minima} disabled={salvando} value={vigencia} onChange={setVigencia} />
            </label>
            <label>
              Frequência da coleta
              <SelectCampo disabled={salvando}
                value={tipo}
                onValueChange={valor => setTipo(valor as TipoProgramacao)}
              >
                <option value="DIARIA">Diária</option>
                <option value="SEMANAL">Semanal</option>
                <option value="DIAS_ESCOLHIDOS">Dias escolhidos</option>
                <option value="META_LITROS">Meta de litros</option>
              </SelectCampo>
            </label>
            {tipo === "SEMANAL" && (
              <label>
                Dia da semana
                <SelectCampo disabled={salvando}
                  value={dia}
                  onValueChange={valor => setDia(Number(valor))}
                >
                  {diasSemana.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </SelectCampo>
              </label>
            )}
            {tipo === "DIAS_ESCOLHIDOS" && (
              <fieldset>
                <legend>Dias da semana</legend>
                {diasSemana.map((d, i) => (
                  <label
                    key={d}
                    style={{
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <Input
                      style={{ width: 20, minHeight: 20 }}
                      type="checkbox"
                      checked={dias.includes(i)}
                      onChange={(e) =>
                        setDias((atual) =>
                          e.target.checked
                            ? [...atual, i]
                            : atual.filter((v) => v !== i),
                        )
                      }
                    />
                    {d}
                  </label>
                ))}
              </fieldset>
            )}
            {tipo === "META_LITROS" && (
              <>
                <label>
                  Produto de leite
                  <SeletorProdutoLocal rotulo="Produto de leite" disabled={salvando} obrigatorio valor={produto} opcoes={produtos} onChange={setProduto} />
                </label>
                {erroProdutos && (
                  <p role="alert">
                    {erroProdutos}
                    <Button variant="outline" type="button"
                      className="leite-secondary"
                      onClick={() => setRevisaoProdutos((r) => r + 1)}>
                      Consultar produtos novamente
                    </Button>
                  </p>
                )}
                <label>
                  Meta de litros
                  <Input
                    inputMode="decimal"
                    required
                    value={meta}
                    onChange={(e) => setMeta(e.target.value)}
                  />
                </label>
                
              </>
            )}
            {erro && <p role="alert">{erro}</p>}
          </fieldset>
        </form>
    </PainelCadastro>
  );
}
