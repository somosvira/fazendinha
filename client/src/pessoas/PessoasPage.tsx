import { formatarDocumento } from "../financeiro/lib/validacao";
import { FORMAS_PAGAMENTO } from "../financeiro/lib/parceiros";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, FileUp, Pencil, Plus } from "lucide-react";
import { useTelaPequena } from "../financeiro/useTelaPequena";
import "../financeiro/configuracoes-financeiras.css";
import { Button as UiButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BarraConsulta } from "../financeiro/BarraConsulta";
import { brl, Button, CabecalhoTabela, dataBR, hoje, PageHeader, PaginaFinanceira, Panel, Pill, SelectFiltro, TabelaFinanceira } from "../financeiro/financeiro-ui";
import { consultarHistoricoFolha } from "../financeiro/folha/api";
import { abrirLink, competenciaPorExtenso, enderecoOperacaoFolha, EstadoLeitura, LinkOperacaoFolha, PaginacaoFolha, useConsultaFolha } from "../financeiro/folha/ui";
import type { Tab } from "../components/Shell";
import { listarPessoas, obterPessoa, type Funcionario, type ParticipacaoFolha, type SituacaoPessoas, type Vinculo } from "./api";
import { EditarPessoaDialog, type EdicaoPessoa } from "./EditarPessoaDialog";
import { RecorrenciaVinculoDialog } from "./RecorrenciaVinculoDialog";
import { ImportarPessoasDialog } from "./ImportarPessoasDialog";

const base = "/gestao/pessoas";
const unidade = { MES: "mês", DIARIA: "diária" };
const dataLocal = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
const situacoes = [
  { valor: "ATIVOS", texto: "Ativos" }, { valor: "SAIDOS", texto: "Com saída" }, { valor: "TODOS", texto: "Todos" },
];

function estaAtivo(vinculo: Vinculo) {
  const data = hoje();
  return vinculo.admissao <= data && (!vinculo.saida || vinculo.saida >= data);
}

function funcoes(pessoa: Funcionario) {
  return [...new Set(pessoa.vinculos.map(v => v.funcao).filter(Boolean))].join(", ");
}

function sitios(pessoa: Funcionario) {
  return [...new Set(pessoa.vinculos.map(v => v.propriedadeNome))].join(", ");
}

function liquidosMensais(pessoa: Funcionario) {
  return pessoa.vinculos.flatMap(v => estaAtivo(v) && v.recorrenciaFolhaAtual?.habilitada && v.recorrenciaFolhaAtual.valorLiquido
    ? [brl(v.recorrenciaFolhaAtual.valorLiquido)] : []);
}

function SeloParticipacao({ vinculos }: { vinculos: Vinculo[] }) {
  const ativos = vinculos.filter(estaAtivo).map(v => v.recorrenciaFolhaAtual).filter(r => r?.habilitada);
  if (!ativos.length) return <Pill>Fora da folha</Pill>;
  return ativos.some(r => r?.valorLiquido) ? <Pill tone="green">Ativa</Pill> : <Pill tone="amber">Valor pendente</Pill>;
}

function HistoricoVinculo({ vinculo, retorno, podeAbrirOperacao }: { vinculo: Vinculo; retorno: string; podeAbrirOperacao: boolean }) {
  const [pagina, setPagina] = useState(1);
  const consultar = useCallback((signal: AbortSignal) => consultarHistoricoFolha(vinculo.propriedadeId, vinculo.id, pagina, signal), [vinculo.id, vinculo.propriedadeId, pagina]);
  const leitura = useConsultaFolha(consultar);
  const dados = leitura.dados;

  return <section className="border-t border-border">
    <h3 className="px-5 pt-4 text-base font-semibold">Histórico de pagamentos</h3>
    <EstadoLeitura {...leitura} />
    {dados && <>
      <TabelaFinanceira rotulo="Histórico de pagamentos" itens={dados.itens} chaveDe={item => item.folhaItemId} vazio="Nenhuma folha para este vínculo."
        destinoDe={item => podeAbrirOperacao && item.operacoes.length === 1
          ? enderecoOperacaoFolha(item.operacoes[0].id, retorno, vinculo.propriedadeId) : null}
        colunas={[
          { chave: "competencia", titulo: "Competência", principal: true, larguraMinima: 155, larguraFlexivel: true, celula: item => <>
            {competenciaPorExtenso(item.competencia)}
            {item.retiradoEm && <p className="text-sm text-muted-foreground">Retirado em {dataLocal.format(new Date(item.retiradoEm))}</p>}
          </> },
          { chave: "devido", titulo: "Valor devido", alinhamento: "direita", celula: item => brl(item.devido) },
          { chave: "pago", titulo: "Pago", alinhamento: "direita", celula: item => brl(item.pago) },
          { chave: "aberto", titulo: "Em aberto", alinhamento: "direita", celula: item => brl(item.emAberto) },
          { chave: "operacoes", titulo: "Operações", alinhamento: "direita", acoes: true, larguraMinima: 170, celula: item => <ul className="grid gap-2">
            {item.operacoes.map(op => <li key={op.id} className="flex flex-wrap items-center justify-end gap-2">
              <span>{dataBR(op.data)} · {brl(op.valor)}{op.status !== "CONFIRMADA" ? " · Estornada" : ""}</span>
              {podeAbrirOperacao && <LinkOperacaoFolha id={op.id} numero={op.numero} retorno={retorno} sitio={vinculo.propriedadeId} />}
            </li>)}
          </ul> },
        ]} />
      <PaginacaoFolha dados={dados} rotulo="Páginas do histórico de pagamentos" onPagina={setPagina} />
    </>}
  </section>;
}

function DadosPessoais({ dados }: { dados: NonNullable<Funcionario["cadastro"]> }) {
  const endereco = [dados.logradouro, dados.numero, dados.complemento, dados.bairro, dados.cidade, dados.uf, dados.cep, dados.referencia].filter(Boolean).join(", ");
  const preferencias = [
    dados.formaPagamentoPreferida && FORMAS_PAGAMENTO[dados.formaPagamentoPreferida],
    dados.condicaoPagamentoPreferida === "A_VISTA" ? "À vista" : dados.condicaoPagamentoPreferida === "A_PRAZO" ? "A prazo" : null,
    dados.intervaloPagamentoDias && dados.intervaloPagamentoDias + " dias",
  ].filter(Boolean).join(" · ");
  const campos = [
    ["CPF/CNPJ", formatarDocumento(dados.documento)], ["Nome fantasia", dados.nomeFantasia],
    ["Pessoa de contato", dados.pessoaContato], [dados.telefoneWhatsapp ? "Telefone e WhatsApp" : "Telefone", dados.telefone],
    ["E-mail", dados.email], ["Endereço", endereco], ["Preferências de pagamento", preferencias], ["Observações", dados.observacoes],
  ].filter(([, valor]) => valor);
  if (!campos.length) return null;
  return <Panel className="p-4 text-sm">
    <details>
      <summary className="cursor-pointer font-semibold">Dados pessoais e contato</summary>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">{campos.map(([campo, valor]) =>
        <div key={campo}><dt className="text-muted-foreground">{campo}</dt><dd className="break-words">{valor}</dd></div>)}</dl>
    </details>
  </Panel>;
}

function FichaVinculo({ pessoa, vinculo, podeEditar, podeVerSalarios, podeVerFolha, podeAbrirOperacao, editar, configurarRecorrencia }: {
  pessoa: Funcionario; vinculo: Vinculo; podeEditar: boolean; podeVerSalarios: boolean; podeVerFolha: boolean; podeAbrirOperacao: boolean; editar: (edicao: EdicaoPessoa) => void; configurarRecorrencia: () => void;
}) {
  const [historico, setHistorico] = useState(() => new URLSearchParams(window.location.search).get("pagamentos") === vinculo.id);
  const [remuneracoes, setRemuneracoes] = useState(false);
  const agora = hoje();
  const atual = estaAtivo(vinculo) ? vinculo.remuneracoes?.find(r => r.inicio <= agora && (!r.fim || r.fim >= agora)) : undefined;
  return <Panel className="min-w-0">
    <CabecalhoTabela titulo={vinculo.propriedadeNome} acao={<div className="flex flex-wrap items-center gap-2">
      <Pill tone={estaAtivo(vinculo) ? "green" : "neutral"}>{estaAtivo(vinculo) ? "Ativo" : vinculo.admissao > hoje() ? "Admissão futura" : "Desligado"}</Pill>
      {podeEditar && <Button secondary className="pessoa-editar-vinculo max-sm:size-11 max-sm:px-0" aria-label="Editar vínculo" onClick={() => editar({ tipo: "editarVinculo", pessoa, vinculo })}>
        <Pencil aria-hidden className="sm:hidden" /><span className="max-sm:hidden">Editar vínculo</span>
      </Button>}
    </div>} />
    <dl className="fin-dados-pareados grid grid-cols-2 gap-4 border-t border-border p-5 text-sm sm:grid-cols-4 max-sm:gap-3 max-sm:p-3 max-sm:text-center max-sm:break-words">
      <div><dt className="text-muted-foreground">Função</dt><dd className="font-semibold">{vinculo.funcao || "—"}</dd></div>
      <div><dt className="text-muted-foreground">Admissão</dt><dd className="font-semibold">{dataBR(vinculo.admissao)}</dd></div>
      <div><dt className="text-muted-foreground">Saída</dt><dd className="font-semibold">{vinculo.saida ? dataBR(vinculo.saida) : "—"}</dd></div>
      {podeVerSalarios && vinculo.remuneracoes && <div><dt className="text-muted-foreground">Valor combinado vigente</dt>
        <dd className="font-semibold">{atual ? `${brl(atual.valor)} por ${unidade[atual.unidade]}` : "—"}</dd>
      </div>}
    </dl>
    {podeVerSalarios && podeVerFolha && <section className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4" aria-label="Participação na folha salarial">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Participação na folha salarial</h3><SeloParticipacao vinculos={[vinculo]} /></div>
        {vinculo.recorrenciaFolha && <p className="text-sm text-muted-foreground">{vinculo.recorrenciaFolha.vigencia > agora ? "Próxima vigência em" : "Vigência desde"} {dataBR(vinculo.recorrenciaFolha.vigencia)}
          {vinculo.recorrenciaFolha.valorLiquido && ` · Líquido mensal de ${brl(vinculo.recorrenciaFolha.valorLiquido)}`}</p>}
      </div>
      {podeEditar && (!vinculo.saida || vinculo.saida >= agora) && <Button secondary className="max-sm:h-auto max-sm:min-h-11 max-sm:w-full max-sm:whitespace-normal" onClick={configurarRecorrencia}>Configurar participação na folha</Button>}
    </section>}
    {podeVerSalarios && vinculo.remuneracoes && <>
      <div className="flex flex-wrap gap-2 border-t border-border p-4 max-sm:grid max-sm:grid-cols-2 max-sm:p-3 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:h-auto max-sm:[&>button]:px-1 max-sm:[&>button:last-child:nth-child(odd)]:col-span-full">
        <Button secondary aria-expanded={remuneracoes} onClick={() => setRemuneracoes(v => !v)}>{remuneracoes ? "Ocultar vigências" : "Ver vigências"}</Button>
        {podeVerFolha && <Button secondary aria-expanded={historico} onClick={() => setHistorico(v => !v)}>{historico ? "Ocultar pagamentos" : "Ver pagamentos"}</Button>}
        {podeEditar && <Button secondary onClick={() => editar({ tipo: "remuneracao", pessoa, vinculo })}>Registrar remuneração</Button>}
      </div>
      {remuneracoes && <div className="border-t border-border">
        <h3 className="px-5 pt-4 text-base font-semibold">Vigências de remuneração</h3>
        <TabelaFinanceira rotulo="Vigências de remuneração" itens={vinculo.remuneracoes} chaveDe={r => r.id} vazio="Nenhuma remuneração registrada."
          colunas={[
            { chave: "inicio", titulo: "Início da vigência", principal: true, larguraFlexivel: true, celula: r => dataBR(r.inicio) },
            { chave: "fim", titulo: "Fim da vigência", celula: r => r.fim ? dataBR(r.fim) : "—" },
            { chave: "valor", titulo: "Valor combinado", alinhamento: "direita", celula: r => `${brl(r.valor)} por ${unidade[r.unidade]}` },
          ]} />
      </div>}
      {podeVerFolha && historico && <HistoricoVinculo vinculo={vinculo} retorno={`${base}/${encodeURIComponent(pessoa.id)}?${new URLSearchParams({ propriedadeId: String(vinculo.propriedadeId), pagamentos: vinculo.id })}`} podeAbrirOperacao={podeAbrirOperacao} />}
    </>}
  </Panel>;
}

export function PessoasPage({ pessoaId, propriedadeId, podeVerSalarios, podeLancar, podeVerFolha, podeAbrirOperacao, onAbrirPessoa, onVoltarPessoas }: {
  pessoaId?: string | null;
  propriedadeId: number | null;
  podeVerSalarios: boolean;
  podeLancar: boolean;
  podeVerFolha: boolean;
  podeAbrirOperacao: boolean;
  onAbrirPessoa: (id: string) => void;
  onVoltarPessoas: () => void;
  onNav: (tab: Tab) => void;
}) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const texto = busca.trim();
  const digitando = texto !== termo;
  const [participacao, setParticipacao] = useState<ParticipacaoFolha | "">("");
  const [recorrencia, setRecorrencia] = useState<Vinculo | null>(null);
  const [situacao, setSituacao] = useState<SituacaoPessoas>("ATIVOS");
  const [pagina, setPagina] = useState(1);
  const [editor, setEditor] = useState<EdicaoPessoa | null>(null);
  const [importando, setImportando] = useState(false);
  const [sucesso, setSucesso] = useState("");
  useEffect(() => {
    if (!digitando) return;
    const aplicar = () => { setTermo(texto); setPagina(1); };
    if (!texto) { aplicar(); return; }
    const tempo = window.setTimeout(aplicar, 250);
    return () => window.clearTimeout(tempo);
  }, [digitando, texto]);
  const consultarLista = useCallback((signal: AbortSignal) => listarPessoas(propriedadeId, termo, situacao, pagina, (podeVerSalarios && podeVerFolha && participacao) || undefined, signal), [propriedadeId, termo, situacao, pagina, participacao, podeVerSalarios, podeVerFolha]);
  const consultarDetalhe = useCallback((signal: AbortSignal) => obterPessoa(propriedadeId, pessoaId!, signal), [propriedadeId, pessoaId]);
  const lista = useConsultaFolha(consultarLista, !pessoaId && !digitando);
  const detalhe = useConsultaFolha(consultarDetalhe, !!pessoaId);
  const pessoa = detalhe.dados;
  const dados = lista.dados;
  const mostrarFolha = podeVerSalarios && dados?.podeVerSalarios && podeVerFolha;
  const podeEditar = podeLancar && propriedadeId != null && (pessoaId ? !!pessoa : dados?.podeLancar === true);

  const celular = useTelaPequena(639);
  const voltar = <UiButton asChild variant="ghost" className={celular ? "fin-voltar-cadastro" : "mb-2 self-start"}>
    <a href={base} aria-label="Voltar para Pessoas" onClick={e => abrirLink(e, onVoltarPessoas)}><ArrowLeft aria-hidden />{!celular && "Voltar para Pessoas"}</a>
  </UiButton>;

  return <PaginaFinanceira>
    {pessoaId ? <>
      {!celular && voltar}
      <PageHeader titulo={pessoa?.nome ?? "Ficha da pessoa"} acao={pessoa && podeEditar && !pessoa.vinculos.some(v => v.propriedadeId === propriedadeId && !v.saida) &&
        <Button onClick={() => setEditor({ tipo: "vinculo", pessoa })}><Plus size={16} aria-hidden />Novo vínculo</Button>}>
        {celular && voltar}
      </PageHeader>
      <EstadoLeitura {...detalhe} />
      {pessoa?.cadastro && <DadosPessoais dados={pessoa.cadastro} />}
      {pessoa && (pessoa.vinculos.length ? pessoa.vinculos.map(v => <FichaVinculo key={v.id} pessoa={pessoa} vinculo={v} podeEditar={podeEditar && v.propriedadeId === propriedadeId}
        podeVerSalarios={podeVerSalarios} podeVerFolha={podeVerFolha} podeAbrirOperacao={podeAbrirOperacao} editar={setEditor} configurarRecorrencia={() => setRecorrencia(v)} />)
        : <Panel className="p-5 text-sm text-muted-foreground">Nenhum vínculo neste sítio.</Panel>)}
    </> : <>
      <PageHeader titulo="Pessoas" acao={podeEditar && <div className="flex flex-wrap gap-2">
        {podeVerSalarios && dados?.podeVerSalarios && <Button secondary className="fin-importar" onClick={() => setImportando(true)}><FileUp size={16} aria-hidden /><span className="max-sm:sr-only">Importar Excel</span></Button>}
        <Button onClick={() => setEditor({ tipo: "cadastro" })}><Plus size={16} aria-hidden />Novo colaborador</Button>
      </div>} />
      {!!sucesso && <p role="status" className="text-sm text-foreground">{sucesso}</p>}
      {podeLancar && propriedadeId == null && <p className="text-sm text-muted-foreground">Selecione um sítio para cadastrar pessoas ou importar uma planilha.</p>}
      <Panel className="fin-painel min-w-0 overflow-hidden">
        <BarraConsulta>
          <Input className="fin-filtro-busca min-w-40 flex-1" type="search" maxLength={100} aria-label="Buscar pessoas" placeholder="Buscar por nome ou função" value={busca} onChange={e => setBusca(e.target.value)} />
          <SelectFiltro rotulo="Situação do vínculo" valor={situacao} opcoes={situacoes} onChange={valor => { setSituacao(valor as SituacaoPessoas); setPagina(1); }} />
          {podeVerFolha && podeVerSalarios && <SelectFiltro rotulo="Participação na folha" valor={participacao} opcoes={[
            { valor: "", texto: "Todas" }, { valor: "NA_FOLHA", texto: "Na folha" }, { valor: "FORA_DA_FOLHA", texto: "Fora da folha" },
          ]} onChange={valor => { setParticipacao(valor as ParticipacaoFolha | ""); setPagina(1); }} />}
        </BarraConsulta>
        <EstadoLeitura {...lista} carregando={digitando || lista.carregando} />
        {dados && <>
          <TabelaFinanceira compacta rotulo="Pessoas" itens={dados.itens} chaveDe={p => p.id} vazio="Nenhuma pessoa encontrada."
            destinoDe={p => `${base}/${encodeURIComponent(p.id)}`} onAbrir={p => onAbrirPessoa(p.id)}
            movel={{
              titulo: p => p.nome,
              detalhe: p => [funcoes(p), propriedadeId == null && sitios(p)].filter(Boolean).join(" · "),
              valor: p => {
                if (!p.vinculos.some(estaAtivo)) return <Pill>Inativo</Pill>;
                if (!mostrarFolha) return null;
                const valores = liquidosMensais(p);
                if (!valores.length) return <SeloParticipacao vinculos={p.vinculos} />;
                return valores.map((valor, indice) => (
                  <span key={indice} className="block"><span className="sr-only">Líquido mensal </span>{valor}</span>
                ));
              },
              estado: p => mostrarFolha && liquidosMensais(p).length > 0 && <Pill tone="green">Na folha</Pill>,
            }}
            colunas={[
              { chave: "nome", titulo: "Nome", principal: true, larguraFlexivel: true, larguraMinima: 175, celula: p => <strong>{p.nome}</strong> },
              { chave: "funcao", titulo: "Função", larguraMinima: 155, celula: p => funcoes(p) || "—" },
              ...(propriedadeId == null ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 150, celula: (p: Funcionario) => sitios(p) || "—" }] : []),
              ...(mostrarFolha ? [
                { chave: "liquido", titulo: "Líquido mensal", alinhamento: "direita" as const, larguraMinima: 130, celula: (p: Funcionario) => liquidosMensais(p).join(" · ") || "—" },
                { chave: "participacao", titulo: "Participação", larguraMinima: 125, celula: (p: Funcionario) => <SeloParticipacao vinculos={p.vinculos} /> },
              ] : []),
              { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 110, celula: p => p.vinculos.some(estaAtivo) ? <Pill tone="green">Ativo</Pill> : <Pill>Inativo</Pill> },
              { chave: "acao", titulo: "Ação", acoes: true, alinhamento: "direita", larguraMinima: 110, celula: p => <UiButton variant="outline" asChild className="min-h-10">
                <a href={`${base}/${encodeURIComponent(p.id)}`} onClick={e => { e.stopPropagation(); abrirLink(e, () => onAbrirPessoa(p.id)); }}>{`Ver ficha`}</a>
              </UiButton> },
            ]} />
          <PaginacaoFolha dados={dados} rotulo="Páginas de pessoas" onPagina={setPagina} />
        </>}
      </Panel>
    </>}
    {recorrencia && pessoa && podeEditar && podeVerSalarios && podeVerFolha && propriedadeId === recorrencia.propriedadeId &&
      <RecorrenciaVinculoDialog pessoa={pessoa} vinculo={recorrencia} onClose={() => setRecorrencia(null)} onSalva={() => { setRecorrencia(null); detalhe.recarregar(); }} />}
    {editor && podeEditar && propriedadeId != null && <EditarPessoaDialog edicao={editor} sitio={propriedadeId} podeVerSalarios={podeVerSalarios && (pessoaId ? true : dados?.podeVerSalarios === true)}
      onClose={() => {
        if (editor.tipo === "editarVinculo") detalhe.recarregar();
        setEditor(null);
      }} onSalva={salva => {
        setEditor(null);
        if (editor.tipo === "cadastro") onAbrirPessoa(salva.id);
        else detalhe.recarregar();
      }} />}
    {importando && podeEditar && propriedadeId != null && podeVerSalarios && dados?.podeVerSalarios &&
      <ImportarPessoasDialog sitio={propriedadeId} onClose={() => setImportando(false)} onImportar={res => {
        setImportando(false);
        setSucesso(`Importação concluída. ${res.criados} criados, ${res.vinculados} vinculados e ${res.ignorados} ignorados.`);
        lista.recarregar();
      }} />}
  </PaginaFinanceira>;
}
