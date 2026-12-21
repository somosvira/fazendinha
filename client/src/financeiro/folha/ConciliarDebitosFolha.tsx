import { useState } from "react";
import { Input } from "@/components/ui/input";
import { brl, Button, dataBR } from "../financeiro-ui";
import { deCentavos, paraCentavos } from "../lib/parcelas";
import { SelectCampo } from "../SelectCampo";
import { limiteItensFolha, type DebitoConciliavel, type DebitoPagamento } from "./api";

type LinhaConciliacao = { id: number; transacaoId: string; valor: string };
export type AlocacoesPorItem = Partial<Record<string, LinhaConciliacao[]>>;
type ItemConciliacao = { itemId: string; nome: string; valor: string };
const linhaInicial = (transacaoId: string): LinhaConciliacao[] => [{ id: 1, transacaoId, valor: "" }];

export function conferirConciliacao(itens: ItemConciliacao[], alocacoes: AlocacoesPorItem, debitos: DebitoConciliavel[], transacaoPadrao: string) {
  const disponiveis = new Map(debitos.map(debito => [debito.id, debito]));
  const vinculados = new Map<string, { debito: DebitoConciliavel; total: number; alocacoes: DebitoPagamento["alocacoes"] }>();
  const valoresIncorretos = new Set<string>();
  let quantidade = 0;
  let incompleta = false;

  for (const item of itens) {
    const linhas = alocacoes[item.itemId] ?? linhaInicial(transacaoPadrao);
    const selecionados = new Set<string>();
    let totalItem = 0;
    quantidade += linhas.length;
    for (const linha of linhas) {
      const debito = disponiveis.get(linha.transacaoId);
      const valor = paraCentavos(linhas.length === 1 ? item.valor : linha.valor) ?? 0;
      totalItem += valor;
      if (!debito || valor <= 0 || selecionados.has(debito.id)) {
        incompleta = true;
        continue;
      }
      selecionados.add(debito.id);
      const vinculo = vinculados.get(debito.id) ?? { debito, total: 0, alocacoes: [] };
      vinculo.total += valor;
      vinculo.alocacoes.push({ itemId: item.itemId, valor: deCentavos(valor) });
      vinculados.set(debito.id, vinculo);
    }
    if (totalItem !== paraCentavos(item.valor)) valoresIncorretos.add(item.itemId);
  }

  const excedidos = [...vinculados.values()].filter(({ debito, total }) => total > (paraCentavos(debito.disponivel) ?? 0));
  const valida = !incompleta && !valoresIncorretos.size && !excedidos.length && quantidade > 0 && quantidade <= limiteItensFolha;
  const saidas: DebitoPagamento[] = [...vinculados.values()].map(({ debito, alocacoes }) => ({
    transacaoId: debito.id, data: debito.data, alocacoes,
  }));
  return { saidas, valida, disponiveis, excedidos, valoresIncorretos, quantidade };
}

function rotuloDebito(debito: DebitoConciliavel) {
  return [`#${debito.seq}`, dataBR(debito.data), `${brl(debito.disponivel)} disponível`, debito.contaNome ?? debito.bancoReferencia, debito.descricao].filter(Boolean).join(" · ");
}

export function ConciliarDebitosFolha({ itens, debitos, alocacoes, conferencia, transacaoPadrao, onPadrao, ocupado, onChange }: {
  itens: ItemConciliacao[];
  debitos: DebitoConciliavel[];
  alocacoes: AlocacoesPorItem;
  conferencia: ReturnType<typeof conferirConciliacao>;
  transacaoPadrao: string;
  onPadrao: (transacaoId: string) => void;
  ocupado: boolean;
  onChange: (itemId: string, linhas: LinhaConciliacao[] | undefined) => void;
}) {
  const [edicao, setEdicao] = useState<string>();
  const lote = itens.length > 1;
  if (!debitos.length) return <p className="text-sm text-muted-foreground">Nenhum débito disponível no período selecionado.</p>;

  return <section className="space-y-3" aria-label="Vincular débitos por funcionário">
    {lote && <label className="grid min-w-0 gap-1.5 text-sm font-medium">Débito para todo o lote
      <SelectCampo aria-label="Débito para todo o lote" disabled={ocupado} value={conferencia.disponiveis.has(transacaoPadrao) ? transacaoPadrao : ""} onValueChange={onPadrao}>
        <option value="">Selecionar débitos por funcionário</option>
        {debitos.map(d => <option key={d.id} value={d.id}>{rotuloDebito(d)}</option>)}
      </SelectCampo>
    </label>}
    <p className="text-sm text-muted-foreground">{lote ? "Use o mesmo débito para o lote ou ajuste os débitos de cada funcionário." : "Selecione as saídas que pagaram este funcionário."}</p>
    {itens.map(item => {
      const linhas = alocacoes[item.itemId] ?? linhaInicial(transacaoPadrao);
      const varios = linhas.length > 1;
      const aberto = !lote || edicao === item.itemId;
      const selecionados = linhas.flatMap(l => {
        const debito = conferencia.disponiveis.get(l.transacaoId);
        return debito ? [`#${debito.seq}`] : [];
      });
      return <fieldset className="min-w-0 space-y-2 rounded-lg border border-border p-3" key={item.itemId}>
        <legend className="max-w-full break-words px-1 text-sm font-semibold">{item.nome} · {brl(item.valor)}</legend>
        {lote && <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{selecionados.length ? selecionados.join(", ") : "Selecione um débito"}</p>
          <Button secondary disabled={ocupado} aria-expanded={aberto} aria-label={`Ajustar débito existente de ${item.nome}`}
            onClick={() => setEdicao(aberto ? undefined : item.itemId)}>{aberto ? "Fechar ajuste" : "Ajustar débito"}</Button>
        </div>}
        {aberto && linhas.map((linha, indice) => {
          const numero = indice + 1;
          const debito = conferencia.disponiveis.get(linha.transacaoId);
          const excedido = conferencia.excedidos.some(e => e.debito.id === linha.transacaoId);
          function editar(mudanca: Partial<LinhaConciliacao>) {
            onChange(item.itemId, linhas.map(l => l.id === linha.id ? { ...l, ...mudanca } : l));
          }
          return <div key={linha.id} className={varios ? "grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end" : "min-w-0"}>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">{varios ? `Débito ${numero}` : "Débito existente"}
              <SelectCampo aria-label={`${varios ? `Débito ${numero}` : "Débito existente"} de ${item.nome}`} disabled={ocupado}
                aria-invalid={excedido || undefined} value={debito?.id ?? ""} onValueChange={transacaoId => editar({ transacaoId })}>
                <option value="">Selecione um débito</option>
                {debitos.map(d => <option key={d.id} value={d.id} disabled={linhas.some(l => l.id !== linha.id && l.transacaoId === d.id)}>
                  {rotuloDebito(d)}
                </option>)}
              </SelectCampo>
            </label>
            {varios && <>
              <label className="grid gap-1.5 text-sm font-medium">Valor (R$)
                <Input aria-label={`Valor do débito ${numero} de ${item.nome}`} inputMode="decimal" disabled={ocupado} value={linha.valor}
                  onChange={e => editar({ valor: e.target.value })} />
              </label>
              <Button secondary disabled={ocupado} aria-label={`Remover débito ${numero} de ${item.nome}`}
                onClick={() => onChange(item.itemId, linhas.filter(l => l.id !== linha.id))}>Remover</Button>
            </>}
          </div>;
        })}
        {varios && conferencia.valoresIncorretos.has(item.itemId) && <p className="text-sm text-destructive">Some {brl(item.valor)} nos débitos deste funcionário.</p>}
        {aberto && <div className="flex flex-wrap gap-2">
          {debitos.length > linhas.length && conferencia.quantidade < limiteItensFolha && <Button secondary disabled={ocupado} aria-label={`Adicionar débito para ${item.nome}`}
            onClick={() => onChange(item.itemId, [
              ...(varios ? linhas : [{ ...linhas[0], valor: item.valor }]),
              { id: Math.max(...linhas.map(l => l.id)) + 1, transacaoId: "", valor: "" },
            ])}>Adicionar débito</Button>}
          {lote && alocacoes[item.itemId] && <Button secondary disabled={ocupado} onClick={() => onChange(item.itemId, undefined)}>Usar seleção do lote</Button>}
        </div>}
      </fieldset>;
    })}
    {conferencia.excedidos.map(({ debito, total }) => <p key={debito.id} role="alert" className="text-sm text-destructive">
      Débito #{debito.seq} com {brl(debito.disponivel)} disponíveis e {brl(deCentavos(total))} alocados.
    </p>)}
    {conferencia.quantidade >= limiteItensFolha && <p className="text-sm text-muted-foreground">Limite de {limiteItensFolha} vínculos por operação. Use baixas separadas se precisar dividir outros pagamentos.</p>}
  </section>;
}
