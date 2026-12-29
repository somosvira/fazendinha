import { useVerificadorDownloadFinanceiro } from "./privacidadeFinanceira";
import { useDescarteTrabalhoAtivo } from "./descarteTrabalhoAtivo";
import { PageHeader } from "./financeiro-ui";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PaginaFinanceira } from "./financeiro-ui";
import { SecaoFinanceira } from "./SecaoFinanceira";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTelaPequena } from "./useTelaPequena";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, FileText, Trash2 } from "lucide-react";
import { MultiSelect, type MultiSelectOption } from "@/components/MultiSelect";
import { DateRangePicker, type DateRange } from "@/components/DateRangePicker";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { usePropriedades } from "../api/propriedades";
import { getUsuario } from "../lib/auth";
import { podeAcessarTab } from "../navegacaoAuth";
import { descartarRascunhoRelatorioFinanceiro, gerarRelatorioFinanceiro, salvarPdfRelatorioFinanceiro, salvarRascunhoRelatorioFinanceiro, type ConfiguracaoRelatorioFinanceiro, type ConfiguracoesFinanceiras, type RascunhoRelatorioFinanceiro, type RelatorioFinanceiro } from "./novo-api";
import { Button, ErrorBox, TIPO_OPERACAO } from "./financeiro-ui";
import { concluirEdicaoRascunhoRelatorio, contextoEdicaoRascunhoRelatorio, enfileirarSalvamentoRascunhoRelatorio, estadoRascunhoRelatorioAtivo, guardarEdicaoRascunhoRelatorio, marcarEdicaoRascunhoRelatorio } from "./rascunhoRelatorioAtivo";
import { SEM_VINCULO } from "../lib/ids";
import { REGIMES_RELATORIO, SEM_CATEGORIA, SEM_CENTRO, SEM_GRUPO, STATUS_RELATORIO, TIPOS_RELATORIO, configuracaoPadrao, erroPeriodo, isoLocal, mesclarRascunho, podeGerar, resumoConfiguracao, secoesDoRelatorio } from "./lib/relatorios";

const CAMPO = "mt-1.5 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-normal";
const TITULO_SECAO = "mb-3 text-sm font-semibold text-ink";
const mensagem = (falha: unknown) => falha instanceof Error ? falha.message : String(falha);
const dateFromIso = (iso: string): Date | null => {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return ano && mes && dia ? new Date(ano, mes - 1, dia) : null;
};

type Estado = "ALTERADO" | "SALVANDO" | "SALVO" | "ERRO";
type OpcaoValor = readonly [string, string];
const opcoesMultiSelect = <T extends string | number>(opcoes: readonly (readonly [T, string])[]): MultiSelectOption<T>[] =>
  opcoes.map(([value, label]) => ({ value, label }));

export function NovoRelatorioFinanceiro({ cadastros, rascunho, onVoltar, onGerado }: {
  cadastros: ConfiguracoesFinanceiras;
  rascunho: RascunhoRelatorioFinanceiro | null;
  onVoltar: () => void;
  onGerado: (relatorio: RelatorioFinanceiro, avisoDownload: string | null) => void;
}) {
  const [rascunhoInicial] = useState(() => { const atual = estadoRascunhoRelatorioAtivo(); return atual.conhecido ? atual.rascunho : rascunho; });
  const [recuperacao] = useState(() => estadoRascunhoRelatorioAtivo().recuperacao);
  const [mesmoContexto] = useState(contextoEdicaoRascunhoRelatorio);
  const [config, setConfig] = useState(() => recuperacao?.configuracao ?? mesclarRascunho(rascunhoInicial?.configuracao));
  const [estado, setEstado] = useState<Estado>(recuperacao ? "ALTERADO" : rascunhoInicial ? "SALVO" : "ALTERADO");
  const [temRascunho, setTemRascunho] = useState(!!rascunhoInicial || !!recuperacao);
  const [erro, setErro] = useState<string | null>(null);
  const [erroRascunho, setErroRascunho] = useState<string | null>(recuperacao?.erro ?? null);
  const [gerando, setGerando] = useState(false);
  const { data: propriedades } = usePropriedades();
  const configRef = useRef(config);
  configRef.current = config;
  const versaoRef = useRef(rascunhoInicial?.versao);
  // Um salvamento por vez, sempre com a configuração mais recente: dois
  // salvamentos sobre a mesma versão gerariam conflito falso.
  const filaRef = useRef<Promise<void>>(Promise.resolve());
  const timerRef = useRef<number | null>(null);
  const pendenteRef = useRef(!!recuperacao);
  // Enquanto gera ou descarta, nada grava: o servidor consome ou apaga o rascunho.
  const pausadoRef = useRef(false);
  // Só uma mudança real da configuração cria rascunho: abrir a tela, ajustes automáticos de período
  // e a segunda execução dos efeitos em desenvolvimento repetem a mesma configuração.
  const baseRef = useRef(JSON.stringify(config));

  const executarSalvamento = async () => {
    if (!mesmoContexto() || pausadoRef.current || !pendenteRef.current || estadoRascunhoRelatorioAtivo().recuperacao?.configuracao !== configRef.current) return;
    pendenteRef.current = false;
    setEstado("SALVANDO");
    try {
      const configuracao = configRef.current;
      const versao = estadoRascunhoRelatorioAtivo().rascunho?.versao ?? versaoRef.current;
      const salvo = await salvarRascunhoRelatorioFinanceiro(configuracao, versao);
      if (!mesmoContexto()) return;
      concluirEdicaoRascunhoRelatorio(configuracao, salvo);
      versaoRef.current = salvo.versao;
      setTemRascunho(true); setErroRascunho(null); setEstado(pendenteRef.current ? "ALTERADO" : "SALVO");
    } catch (falha) {
      if (!mesmoContexto()) return;
      pendenteRef.current = true;
      concluirEdicaoRascunhoRelatorio(configRef.current, null, mensagem(falha));
      setEstado("ERRO"); setErroRascunho(mensagem(falha));
    }
  };
  const enfileirar = () => { filaRef.current = enfileirarSalvamentoRascunhoRelatorio(executarSalvamento); return filaRef.current; };
  const cancelarTimer = () => { if (timerRef.current != null) { window.clearTimeout(timerRef.current); timerRef.current = null; } };

  useEffect(() => {
    if (pausadoRef.current) return;
    if (!pendenteRef.current && JSON.stringify(config) === baseRef.current) return;
    pendenteRef.current = true; guardarEdicaoRascunhoRelatorio(config); setTemRascunho(true); setEstado("ALTERADO");
    cancelarTimer();
    timerRef.current = window.setTimeout(() => { timerRef.current = null; void enfileirar(); }, 700);
    return cancelarTimer;
    // `config` é todo o estado editável; o resto são refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  useEffect(() => () => {
    cancelarTimer();
    if (pendenteRef.current && !pausadoRef.current && mesmoContexto()) void enfileirar();
    // Refs guardam a última edição; a fila continua mesmo após desmontar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mantém a sidebar e o leitor de tela informados sobre qual trabalho está aberto.
  useEffect(() => marcarEdicaoRascunhoRelatorio(), []);
  useEffect(() => {
    if (!temRascunho || (estado !== "ALTERADO" && estado !== "SALVANDO")) return;
    const avisar = (evento: BeforeUnloadEvent) => { evento.preventDefault(); evento.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [estado, temRascunho]);

  const alterar = <K extends keyof ConfiguracaoRelatorioFinanceiro>(campo: K, valor: ConfiguracaoRelatorioFinanceiro[K]) => setConfig((atual) => ({ ...atual, [campo]: valor }));
  const sair = async () => {
    cancelarTimer();
    if (pendenteRef.current) void enfileirar();
    await filaRef.current;
    if (mesmoContexto()) onVoltar();
  };
  const descartarNoContexto = () => {
    if (!mesmoContexto()) throw new Error("O sítio ou a sessão mudou. Reabra o relatório no contexto original.");
    return descartarRascunhoRelatorioFinanceiro();
  };
  const limpar = async () => {
    setErro(null); cancelarTimer(); pausadoRef.current = true;
    try {
      await filaRef.current;
      await enfileirarSalvamentoRascunhoRelatorio(descartarNoContexto);
      if (!mesmoContexto()) return;
      const padrao = configuracaoPadrao();
      versaoRef.current = undefined; pendenteRef.current = false; baseRef.current = JSON.stringify(padrao);
      setTemRascunho(false); setErroRascunho(null); setEstado("ALTERADO"); setConfig(padrao);
    } catch (falha) { setErro(mensagem(falha)); }
    finally { pausadoRef.current = false; }
  };
  useDescarteTrabalhoAtivo("relatorio", async () => {
    if (!mesmoContexto()) throw new Error("O sítio ou a sessão mudou. Reabra o relatório no contexto original.");
    if (gerando || pausadoRef.current) throw new Error("Aguarde o processamento do relatório antes de excluir o rascunho.");
    cancelarTimer(); pausadoRef.current = true;
    try {
      await enfileirarSalvamentoRascunhoRelatorio(descartarNoContexto);
      pendenteRef.current = false;
    } catch (falha) {
      pausadoRef.current = false;
      if (mesmoContexto()) { pendenteRef.current = true; guardarEdicaoRascunhoRelatorio(configRef.current); }
      throw falha;
    }
  });

  const verificarDownload = useVerificadorDownloadFinanceiro();
  const usuario = getUsuario();
  const podeVerFolha = !!usuario && podeAcessarTab(usuario, "recorrentes") && (usuario.dono || usuario.flags.includes("verValores"));
  const filtroIndisponivel = !podeVerFolha && config.tipos.includes("FOLHA_SALARIAL");
  const gerar = async () => {
    if (!podeGerar(config) || gerando || filtroIndisponivel) return;
    setErro(null); setGerando(true); cancelarTimer();
    try {
      // A versão enviada precisa representar a configuração efetivamente gerada.
      // Salva antes de pausar o autosave e só então congela o formulário.
      if (pendenteRef.current) await enfileirar();
      await filaRef.current;
      if (!mesmoContexto()) throw new Error("O sítio ou a sessão mudou. Reabra o relatório no contexto original.");
      pausadoRef.current = true;
      const relatorio = await gerarRelatorioFinanceiro(configRef.current, versaoRef.current);
      if (!mesmoContexto()) return;
      // A API já publicou a ausência do rascunho consumido. Voltar ao estado
      // desconhecido aqui desmontaria o editor e cancelaria o download em curso.
      let aviso: string | null = null;
      try { await salvarPdfRelatorioFinanceiro(relatorio, verificarDownload(relatorio.propriedadeId)); }
      catch { aviso = `O relatório “${relatorio.nome}” foi gerado, mas o download não começou. Use “Baixar PDF” no histórico.`; }
      if (mesmoContexto()) onGerado(relatorio, aviso);
    } catch (falha) {
      // A falha não consome o rascunho: volta a salvar o que está na tela.
      pausadoRef.current = false; setGerando(false); setErro(mensagem(falha));
      if (pendenteRef.current && mesmoContexto()) void enfileirar();
    }
  };

  const range: DateRange = { start: dateFromIso(config.dataInicio), end: dateFromIso(config.dataFim) };
  const problemaPeriodo = erroPeriodo(config);
  const tipos = useMemo(() => TIPOS_RELATORIO.filter(tipo => podeVerFolha || tipo !== "FOLHA_SALARIAL")
    .map(tipo => [tipo, TIPO_OPERACAO[tipo] ?? tipo] as const), [podeVerFolha]);
  const tiposVisiveis = filtroIndisponivel ? config.tipos.filter(tipo => tipo !== "FOLHA_SALARIAL") : config.tipos;
  const centros = useMemo<OpcaoValor[]>(() => [[SEM_VINCULO, SEM_CENTRO], ...cadastros.centrosCusto.map((c): OpcaoValor => [c.id, `${c.nome}${c.ativo ? "" : " (inativo)"}`])], [cadastros.centrosCusto]);
  const categorias = useMemo<OpcaoValor[]>(() => [[SEM_VINCULO, SEM_CATEGORIA], ...cadastros.categorias.map((c): OpcaoValor => [c.id, `${c.nome}${c.ativo ? "" : " (inativa)"}`])], [cadastros.categorias]);
  const gruposCadastrados = cadastros.gruposCategorias;
  const grupos = useMemo<OpcaoValor[]>(() => [[SEM_VINCULO, SEM_GRUPO], ...(gruposCadastrados ?? []).map((g): OpcaoValor => [g.id, `${g.nome}${g.ativo ? "" : " (inativo)"}`])], [gruposCadastrados]);
  const parceiros = useMemo<OpcaoValor[]>(() => [[SEM_VINCULO, "Sem parceiro"], ...cadastros.parceiros.map((p): OpcaoValor => [p.id, `${p.nome}${p.ativo ? "" : " (inativo)"}`])], [cadastros.parceiros]);
  const resumo = resumoConfiguracao(config, { grupos: gruposCadastrados ?? [], categorias: cadastros.categorias, centrosCusto: cadastros.centrosCusto, parceiros: cadastros.parceiros,
    tipos: filtroIndisponivel ? { ...TIPO_OPERACAO, FOLHA_SALARIAL: "Filtro indisponível" } : TIPO_OPERACAO });
  const telaEstreita = useTelaPequena(385);
  const quantidadeFiltros = config.tipos.length + config.status.length + config.centroCustoIds.length + config.parceiroIds.length + config.categoriaIds.length + config.grupoIds.length;
  const bloqueio = filtroIndisponivel ? "Remova o filtro indisponível para gerar o relatório." : !config.nome.trim() ? "Informe um nome para o relatório." : problemaPeriodo;
  // Fazenda de um sítio não vê a camada; na visão consolidada o servidor emite para a principal.
  const ativas = propriedades.filter((p) => p.ativo);
  const idAtivo = getPropriedadeAtiva();
  const destino = ativas.length > 1 ? (idAtivo != null ? ativas.find((p) => p.id === idAtivo)?.nome : `${ativas.find((p) => p.principal)?.nome ?? "Propriedade principal"} (principal)`) : null;

  return <PaginaFinanceira colorida>
    <div className="fin-criacao-layout">
      <div className="fin-criacao-form space-y-5 rounded-[var(--fin-radius-panel)] border border-border bg-card p-4">
        <PageHeader titulo="Novo relatório">
          {temRascunho && <p aria-live="polite" className={`mt-2 text-xs font-medium ${estado === "ERRO" ? "text-destructive" : "text-ink-3"}`}>{estado === "SALVANDO" ? "Salvando…" : estado === "SALVO" ? "Rascunho salvo" : estado === "ERRO" ? "Falha ao salvar" : "Alterações não salvas"}</p>}
        </PageHeader>
        <ErrorBox erro={erro} />
        <ErrorBox erro={erroRascunho} />
        <section className="grid gap-3">
          <h3 className={TITULO_SECAO}>Identificação</h3>
          <label className="block text-sm font-medium">Nome do relatório *
            {telaEstreita
              ? <Textarea aria-label="Nome do relatório" rows={2} maxLength={120} className={CAMPO} value={config.nome}
                  onChange={e => alterar("nome", e.target.value.replace(/[\r\n]+/g, " "))} />
              : <Input aria-label="Nome do relatório" maxLength={120} className={CAMPO} value={config.nome} onChange={e => alterar("nome", e.target.value)} />}
          </label>
        </section>

        <section className="grid gap-3 border-t border-border pt-4">
          <h3 className={TITULO_SECAO}>Período</h3>
          <DateRangePicker value={range} triggerAriaLabel="Período do relatório" onChange={({ start, end }) => {
            if (start && end) setConfig(atual => ({ ...atual, dataInicio: isoLocal(start), dataFim: isoLocal(end) }));
          }} />
          {problemaPeriodo && <p role="alert" className="mt-2 text-sm text-destructive">{problemaPeriodo}</p>}
        </section>

        <fieldset className="border-t border-border pt-4">
          <legend className={`${TITULO_SECAO} pt-4`}>Leitura financeira</legend>
          <RadioGroup aria-label="Leitura financeira" value={config.regime} onValueChange={valor => alterar("regime", valor as typeof config.regime)} className="grid gap-2 md:grid-cols-3">{REGIMES_RELATORIO.map((regime) => <label key={regime.id} className="flex cursor-pointer gap-3 rounded-lg border border-border p-3 text-sm has-checked:border-mast has-checked:bg-muted">
            <RadioGroupItem value={regime.id} className="mt-1" />
            <span><strong className="block">{regime.rotulo}</strong><span className="mt-0.5 block text-xs text-ink-3">{regime.dica}</span></span>
          </label>)}</RadioGroup>
        </fieldset>

        <SecaoFinanceira titulo="Filtros avançados" detalhe={`${quantidadeFiltros} ${quantidadeFiltros === 1 ? "selecionado" : "selecionados"}`}>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <MultiSelect label="Tipos de operação" placeholder="Todos os tipos" options={opcoesMultiSelect(tipos)} value={tiposVisiveis}
              onValueChange={value => alterar("tipos", filtroIndisponivel ? [...value, "FOLHA_SALARIAL"] : value)} />
            {filtroIndisponivel && <Button secondary onClick={() => alterar("tipos", tiposVisiveis)}>Remover filtro indisponível</Button>}
          </div>
          <MultiSelect label="Situação da operação" placeholder="Todas as situações" ajuda="O filtro vale para operações e itens; o caixa inclui todo movimento." options={opcoesMultiSelect(STATUS_RELATORIO)} value={config.status} onValueChange={(value) => alterar("status", value)} />
          <MultiSelect label="Centro de custo" placeholder={telaEstreita ? "Todos os centros" : "Todos os centros de custo"} options={opcoesMultiSelect(centros)} value={config.centroCustoIds} onValueChange={(value) => alterar("centroCustoIds", value)} />
          <MultiSelect label="Parceiro" placeholder="Todos os parceiros" options={opcoesMultiSelect(parceiros)} value={config.parceiroIds} onValueChange={(value) => alterar("parceiroIds", value)} />
          <MultiSelect label="Categoria dos itens" placeholder="Todas as categorias" ajuda="Sem seleção, inclui todas as categorias. Categoria e grupo de categorias valem por item: numa compra com itens de categorias diferentes, entra só a parte de cada item que corresponde ao filtro." options={opcoesMultiSelect(categorias)} value={config.categoriaIds} onValueChange={(value) => alterar("categoriaIds", value)} />
          <MultiSelect label="Grupos de categorias" placeholder="Todos os grupos" options={opcoesMultiSelect(grupos)} value={config.grupoIds} onValueChange={(value) => alterar("grupoIds", value)} />
        </div>
        </SecaoFinanceira>

        <footer className="flex flex-wrap gap-3 border-t border-border pt-4">
          <Button secondary disabled={gerando} onClick={() => void sair()}><ArrowLeft size={15} /> Relatórios</Button>
          {temRascunho && <Button secondary disabled={gerando} onClick={() => void limpar()}><Trash2 size={15} /> Limpar rascunho</Button>}
        </footer>
      </div>

      <aside aria-label="Resumo do relatório" className="fin-criacao-resumo overflow-hidden rounded-[var(--fin-radius-panel)] border border-border bg-card text-ink">
        <div className="flex flex-col">
          <div className="min-h-0 p-4">
          <div className="flex items-center gap-3"><span className="fin-section-icon" aria-hidden="true"><FileText /></span><h2 className="text-sm font-semibold text-ink">Resumo do relatório</h2></div>
          <div className="mt-2 break-words font-sans text-xl">{config.nome.trim() || "Sem nome"}</div>
          <dl className="mt-3 grid grid-cols-1 gap-3 border-y border-border py-3 text-sm sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">{(destino ? [["Propriedade", destino] as [string, string], ...resumo] : resumo).map(([rotulo, valor]) => <div key={rotulo}><dt className="text-xs font-medium text-ink-3">{rotulo}</dt><dd className="mt-0.5 break-words leading-5 text-ink">{valor}</dd></div>)}</dl>
          <div className="mt-3"><SecaoFinanceira titulo="Conteúdo do PDF"><div className="space-y-2 text-sm">{secoesDoRelatorio(config).map(secao => <p key={secao}>{secao}</p>)}</div></SecaoFinanceira></div>
          </div>
          <div className="mt-auto shrink-0 border-t border-border bg-card p-3">

            <Button carregando={gerando} onClick={() => void gerar()} disabled={!!bloqueio || gerando} className="mt-2 w-full">{!gerando && <FileText size={16} strokeWidth={1.8} aria-hidden="true" />} {gerando ? "Gerando…" : "Gerar relatório"}</Button>
            {bloqueio && <p className="mt-2 text-center text-[11px] text-[var(--fin-pendente)]">{bloqueio}</p>}
          </div>
        </div>
      </aside>
    </div>
  </PaginaFinanceira>;
}
