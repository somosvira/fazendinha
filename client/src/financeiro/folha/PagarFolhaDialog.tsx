import { useCallback, useId, useState, type FormEvent } from "react";
import { usePropriedades } from "../../api/propriedades";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { ApiError, obterConfiguracaoGastos, obterConfiguracoesFinanceiras } from "../novo-api";
import { brl, Button, dataBR, ErrorBox, hoje } from "../financeiro-ui";
import { DialogFinanceiro } from "../DialogFinanceiro";
import { SelectCampo } from "../SelectCampo";
import { CampoBancoReferencia } from "../CampoBancoReferencia";
import { FORMAS_PAGAMENTO } from "../lib/parceiros";
import { deCentavos, paraCentavos } from "../lib/parcelas";
import { consultarDebitosFolha, confirmarPagamentoFolha, consultarPreviaPagamento, limiteItensFolha, type Folha, type ItemFolha, type PagamentoFolha } from "./api";
import { ConciliarDebitosFolha, conferirConciliacao, type AlocacoesPorItem } from "./ConciliarDebitosFolha";
import { competenciaPorExtenso, EstadoLeitura, useConsultaFolha, useGravacaoFolha } from "./ui";

type Registro = "UNICO" | "SEPARADO" | "CONCILIAR";
type Saida = { data: string; formaPagamento: string; contaId: string; bancoReferencia: string };

export function PagarFolhaDialog({ sitio, folha, item, onClose, onPago }: {
  sitio: number; folha: Folha; item?: ItemFolha; onClose: () => void; onPago: (resultado: PagamentoFolha) => void;
}) {
  const idForm = useId();
  const { data: sitios } = usePropriedades();
  const nomeSitio = sitios.find(s => s.id === sitio)?.nome;
  const [valor, setValor] = useState(item?.emAberto ?? "");
  const [data, setData] = useState(hoje);
  const [contaId, setContaId] = useState("");
  const [bancoReferencia, setBancoReferencia] = useState("");
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [registro, setRegistro] = useState<Registro>("UNICO");
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState(hoje);
  const [alocacoesPorItem, setAlocacoesPorItem] = useState<AlocacoesPorItem>({});
  const [transacaoPadrao, setTransacaoPadrao] = useState("");
  const [ajustes, setAjustes] = useState<Record<string, Partial<Saida>>>({});
  const [detalhando, setDetalhando] = useState<string>();
  const [divergencia, setDivergencia] = useState<ApiError["saldos"]>(undefined);
  const gravacao = useGravacaoFolha();

  const consultarPrevia = useCallback((signal: AbortSignal) =>
    consultarPreviaPagamento(sitio, folha.id, item ? [{ itemId: item.id }] : [], signal), [sitio, folha.id, item?.id]);
  const previa = useConsultaFolha(consultarPrevia);
  const emMaisDeUmLote = (previa.dados?.itens.length ?? 0) > limiteItensFolha;
  const itensLote = previa.dados?.itens.slice(0, limiteItensFolha) ?? [];
  const consultarModo = useCallback((signal: AbortSignal) => obterConfiguracaoGastos(sitio, signal), [sitio]);
  const configuracao = useConsultaFolha(consultarModo);
  const modo = configuracao.dados?.modo;
  const separados = registro === "SEPARADO";
  const conciliando = registro === "CONCILIAR";
  const consultarContas = useCallback((signal: AbortSignal) => obterConfiguracoesFinanceiras(sitio, signal, "nenhum"), [sitio]);
  const consultaContas = useConsultaFolha(consultarContas, modo === "CONTAS" && !conciliando);
  const contas = consultaContas.dados?.contas.filter(c => c.ativo && (c.propriedadeId == null || c.propriedadeId === sitio)) ?? [];
  const conta = contas.find(c => c.id === contaId);
  const periodoValido = !!inicio && !!fim && inicio <= fim && fim <= hoje() && (Date.parse(fim) - Date.parse(inicio)) / 86_400_000 <= 92;
  const consultarDebitos = useCallback((signal: AbortSignal) => consultarDebitosFolha(sitio, inicio, fim, signal), [sitio, inicio, fim]);
  const consultaDebitos = useConsultaFolha(consultarDebitos, conciliando && periodoValido);
  const debitos = consultaDebitos.dados?.itens ?? [];
  const bancos = configuracao.dados?.bancos ?? [];
  const valorCentavos = item ? paraCentavos(valor) ?? 0 : itensLote.reduce((soma, i) => soma + (paraCentavos(i.valor) ?? 0), 0);
  const total = deCentavos(valorCentavos);
  const saldo = item ? paraCentavos(itensLote[0]?.emAberto) ?? 0 : valorCentavos;
  const itensBaixa = itensLote.map(i => ({ ...i, valor: item ? total : i.valor }));
  const conferencia = conferirConciliacao(itensBaixa, alocacoesPorItem, debitos, transacaoPadrao);
  const origemGeral = { data, formaPagamento, contaId, bancoReferencia };
  const origemPorPessoa = (id: string): Saida => ({ ...origemGeral, ...ajustes[id] });
  const origemValida = (origem: Saida) => !!origem.data && origem.data <= hoje() &&
    (modo === "CONTAS" ? contas.some(c => c.id === origem.contaId) : modo === "GASTOS" && (!origem.bancoReferencia || bancos.includes(origem.bancoReferencia)));
  const possuiOrigem = conciliando ? conferencia.valida
    : separados ? itensLote.every(i => origemValida(origemPorPessoa(i.itemId))) : origemValida(origemGeral);
  const podeConfirmar = !!itensLote.length && valorCentavos > 0 &&
    valorCentavos <= saldo && possuiOrigem && !divergencia;
  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };
  const rotuloData = separados ? "Data padrão do pagamento" : "Data do pagamento";
  const rotuloConta = separados ? "Conta padrão" : "Conta de saída";
  const rotuloForma = separados ? "Forma padrão de pagamento" : "Forma de pagamento";

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (!podeConfirmar) return;
    const itens = itensBaixa.map(i => ({ itemId: i.itemId, valor: i.valor, saldoEsperado: i.emAberto }));
    const alocacoes = itens.map(({ itemId, valor: baixado }) => ({ itemId, valor: baixado }));
    const origemNova = (origem: Saida) => ({
      data: origem.data, formaPagamento: origem.formaPagamento,
      ...(modo === "CONTAS" ? { contaId: origem.contaId } : origem.bancoReferencia ? { bancoReferencia: origem.bancoReferencia } : {}),
    });
    const saidas = conciliando ? conferencia.saidas : separados
      ? alocacoes.map(a => ({ ...origemNova(origemPorPessoa(a.itemId)), alocacoes: [a] }))
      : [{ ...origemNova(origemGeral), alocacoes }];
    const dados = { itens, debitos: saidas, ...(!item && !emMaisDeUmLote && { folhaInteira: true }) };
    const resultado = await gravacao.executar(() => confirmarPagamentoFolha(sitio, folha.id, {
      chave: gravacao.chavePara(dados), ...dados,
    }), erro => {
      if (erro instanceof ApiError && (erro.code === "SALDO_ALTERADO" || (conciliando && erro.status === 409))) setDivergencia(erro.saldos ?? []);
    });
    if (resultado) onPago(resultado);
  }

  function ajustar(id: string, mudanca: Partial<Saida>) {
    setAjustes(anteriores => ({ ...anteriores, [id]: { ...anteriores[id], ...mudanca } }));
  }

  function revisar() {
    setDivergencia(undefined);
    gravacao.setErro(null);
    previa.recarregar();
    if (conciliando) consultaDebitos.recarregar();
  }

  const alteracoes = divergencia?.map(s => ({
    ...s,
    nome: previa.dados?.itens.find(i => i.itemId === s.itemId)?.nome ?? "Saldo atualizado",
  }));

  return <DialogFinanceiro titulo={item ? "Registrar baixa individual" : "Baixar folha"} onClose={fechar} rodape={<div className="flex flex-wrap justify-end gap-2">
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    <Button type="submit" form={idForm} carregando={gravacao.ocupado} disabled={!podeConfirmar}>Confirmar operação</Button>
  </div>}>
    <form id={idForm} className="space-y-4 p-5" onSubmit={confirmar}>
      <ErrorBox erro={gravacao.erro} />
      {divergencia && <div role="status" className="space-y-2 rounded-lg border border-border p-3 text-sm">
        <p>Confira os dados atualizados antes de confirmar a operação.</p>
        {alteracoes?.length ? <ul className="space-y-1">
          {alteracoes.map(a => <li key={a.itemId}>{a.nome} · Em aberto: {brl(a.emAberto)}</li>)}
        </ul> : null}
        <Button secondary onClick={revisar}>Revisar saldos</Button>
      </div>}
      <EstadoLeitura {...previa} />
      {previa.dados && <section className="space-y-2 rounded-lg bg-muted p-4" aria-label="Pagamento de folha salarial">
        <div><h3 className="font-semibold">Pagamento de folha salarial</h3><p className="text-sm">{competenciaPorExtenso(folha.competencia)}{nomeSitio && ` · ${nomeSitio}`}</p></div>
        {emMaisDeUmLote && <p className="text-sm">Este lote cobre os primeiros {limiteItensFolha} de {previa.dados.itens.length} funcionários com saldo. Abra a baixa novamente para o próximo lote.</p>}
        {itensLote.length ? <ul className="max-h-48 space-y-2 overflow-y-auto text-sm">
          {itensLote.map(i => <li className="flex flex-wrap justify-between gap-2" key={i.itemId}>
            <span>{i.nome}</span><strong className="tabular-nums">{brl(item ? i.emAberto : i.valor)}</strong>
          </li>)}
        </ul> : <p className="text-sm">Nenhum saldo em aberto para baixar.</p>}
      </section>}
      {!!itensLote.length && <>
        {!conciliando && <EstadoLeitura {...configuracao} />}
        <div className="grid gap-4 sm:grid-cols-2">
          {item && <label className="grid gap-1.5 text-sm font-medium">Valor a baixar (R$) *
            <Input required inputMode="decimal" disabled={gravacao.ocupado} value={valor} onChange={e => setValor(e.target.value)}
              aria-invalid={valorCentavos > saldo || undefined} aria-describedby={valorCentavos > saldo ? `${idForm}-valor-erro` : undefined} />
            {valorCentavos > saldo && <span id={`${idForm}-valor-erro`} className="text-destructive">O valor máximo disponível é {brl(deCentavos(saldo))}.</span>}
          </label>}
          {!conciliando && <label className="grid gap-1.5 text-sm font-medium">{rotuloData}{!separados && " *"}
            <DatePicker aria-label={rotuloData} required={!separados} max={hoje()} disabled={gravacao.ocupado} value={data} onChange={setData} />
          </label>}
          {!conciliando && <label className="grid gap-1.5 text-sm font-medium">{rotuloForma}{!separados && " *"}
            <SelectCampo aria-label={rotuloForma} disabled={gravacao.ocupado} value={formaPagamento} onValueChange={setFormaPagamento}>
              {Object.entries(FORMAS_PAGAMENTO).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
            </SelectCampo>
          </label>}
          {!conciliando && modo === "CONTAS" && <div className="sm:col-span-2">
            <EstadoLeitura {...consultaContas} />
            {consultaContas.dados && <label className="grid gap-1.5 text-sm font-medium">{rotuloConta}{!separados && " *"}
              <SelectCampo aria-label={rotuloConta} required={!separados} disabled={gravacao.ocupado || !contas.length} value={contaId} onValueChange={setContaId}>
                <option value="" disabled={!separados || !contas.length}>{contas.length ? separados ? "Sem conta padrão" : "Selecione uma conta" : "Nenhuma conta ativa neste sítio"}</option>
                {contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </SelectCampo>
            </label>}
          </div>}
          {!conciliando && modo === "GASTOS" && <div className="sm:col-span-2">
            <CampoBancoReferencia bancos={bancos} valor={bancoReferencia} onChange={setBancoReferencia} disabled={gravacao.ocupado} />
          </div>}
          <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Registro da saída
            <SelectCampo pesquisavel={false} aria-label="Registro da saída" disabled={gravacao.ocupado} value={registro} onValueChange={v => setRegistro(v as Registro)}>
              <option value="UNICO">{item ? "Registrar pagamento" : "Registrar um débito para o lote"}</option>
              {!item && itensLote.length > 1 && <option value="SEPARADO">Registrar um débito por funcionário</option>}
              <option value="CONCILIAR">Vincular débitos existentes</option>
            </SelectCampo>
          </label>
          {conciliando && <>
            <label className="grid gap-1.5 text-sm font-medium">Débitos a partir de *
              <DatePicker aria-label="Início da busca de débitos" required max={hoje()} value={inicio} disabled={gravacao.ocupado} onChange={setInicio} />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Débitos até *
              <DatePicker aria-label="Fim da busca de débitos" required max={hoje()} value={fim} disabled={gravacao.ocupado} onChange={setFim} />
            </label>
            {!periodoValido && <p role="alert" className="text-sm text-destructive sm:col-span-2">Informe um período de até 93 dias com datas até hoje.</p>}
          </>}
        </div>
        {conciliando && <>
          <EstadoLeitura {...consultaDebitos} />
          {consultaDebitos.dados?.truncado && <p role="status" className="text-sm text-muted-foreground">Há mais débitos no período. Reduza o intervalo para encontrar os demais.</p>}
          {consultaDebitos.dados && <ConciliarDebitosFolha itens={itensBaixa} debitos={debitos} alocacoes={alocacoesPorItem} conferencia={conferencia} ocupado={gravacao.ocupado} transacaoPadrao={transacaoPadrao} onPadrao={setTransacaoPadrao}
            onChange={(id, linhas) => setAlocacoesPorItem(anteriores => ({ ...anteriores, [id]: linhas }))} />}
        </>}
        {registro === "SEPARADO" && <section className="space-y-2" aria-label="Débitos por funcionário">
          <h3 className="font-semibold">Débitos por funcionário</h3>
          <p className="text-sm text-muted-foreground">Os dados acima valem para cada débito. Se alguma saída foi feita em outra data ou por outra origem, ajuste a linha correspondente.</p>
          {itensLote.map(i => {
            const origem = origemPorPessoa(i.itemId);
            const aberto = detalhando === i.itemId;
            const nomeOrigem = contas.find(c => c.id === origem.contaId)?.nome ?? origem.bancoReferencia;
            return <div className="rounded-lg border border-border p-3" key={i.itemId}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm">
                  <strong>{i.nome} · {brl(i.valor)}</strong>
                  <p className="text-muted-foreground">{[origem.data && dataBR(origem.data), nomeOrigem, FORMAS_PAGAMENTO[origem.formaPagamento]].filter(Boolean).join(" · ")}</p>
                </div>
                <Button secondary aria-expanded={aberto} aria-label={`Ajustar débito de ${i.nome}`} disabled={gravacao.ocupado} onClick={() => setDetalhando(aberto ? undefined : i.itemId)}>{aberto ? "Fechar ajuste" : "Ajustar débito"}</Button>
              </div>
              {aberto && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium">Data do débito
                  <DatePicker aria-label={`Data do débito de ${i.nome}`} value={origem.data} max={hoje()} onChange={valor => ajustar(i.itemId, { data: valor })} disabled={gravacao.ocupado} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">Forma de pagamento
                  <SelectCampo aria-label={`Forma de pagamento de ${i.nome}`} value={origem.formaPagamento} onValueChange={valor => ajustar(i.itemId, { formaPagamento: valor })} disabled={gravacao.ocupado}>
                    {Object.entries(FORMAS_PAGAMENTO).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
                  </SelectCampo>
                </label>
                {modo === "CONTAS" && <label className="grid gap-1.5 text-sm font-medium">Conta de saída
                  <SelectCampo aria-label={`Conta de saída de ${i.nome}`} value={origem.contaId} onValueChange={valor => ajustar(i.itemId, { contaId: valor })} disabled={gravacao.ocupado}>
                    <option value="" disabled>Selecione uma conta</option>
                    {contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </SelectCampo>
                </label>}
                {modo === "GASTOS" && <CampoBancoReferencia bancos={bancos} valor={origem.bancoReferencia} onChange={valor => ajustar(i.itemId, { bancoReferencia: valor })} disabled={gravacao.ocupado} />}
                {ajustes[i.itemId] && <Button secondary disabled={gravacao.ocupado} onClick={() => setAjustes(anteriores => {
                  const proximo = { ...anteriores }; delete proximo[i.itemId]; return proximo;
                })}>Usar dados gerais</Button>}
              </div>}
            </div>;
          })}
        </section>}
        <div className="space-y-1" aria-live="polite">
          <strong className="block text-lg">{conciliando ? "Valor da conciliação" : "Saída"} de {brl(total)}</strong>
          <p className="text-sm text-muted-foreground">{conciliando
            ? "A operação usará as saídas já registradas no Financeiro."
            : separados ? `${itensLote.length} débitos vinculados a uma operação.`
              : `Uma operação${conta ? ` na conta ${conta.nome}` : bancoReferencia ? ` com referência em ${bancoReferencia}` : ""} para ${itensLote.length === 1 ? "1 funcionário" : `${itensLote.length} funcionários`}.`}</p>
        </div>
      </>}
    </form>
  </DialogFinanceiro>;
}
