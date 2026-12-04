import { useState } from "react";
import { CampoBancoReferencia } from "@/financeiro/CampoBancoReferencia";
import { vinculoDaLiquidacao } from "@/financeiro/lib/modo-financeiro";
import type { ConfiguracoesFinanceiras, ModoFinanceiro } from "@/financeiro/novo-api";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useConfiguracaoLiquidacao } from "@/financeiro/useConfiguracaoLiquidacao";

export function useRecebimentoLeite(config: ConfiguracoesFinanceiras | null, propriedadeId: number, ativo: boolean) {
  const { modo, bancos, erro } = useConfiguracaoLiquidacao(ativo && config ? config : {}, propriedadeId);
  const [selecao, setSelecao] = useState<{ sitio: number; modo: ModoFinanceiro; valor: string } | null>(null);
  const contas = modo === "CONTAS" ? (config?.contas ?? []).filter(
    conta => conta.ativo && (conta.propriedadeId == null || conta.propriedadeId === propriedadeId),
  ) : [];
  const selecionado = selecao && selecao.sitio === propriedadeId && selecao.modo === modo ? selecao.valor : "";
  const contaId = contas.some(conta => conta.id === selecionado) ? selecionado : "";
  const bancoReferencia = bancos.includes(selecionado) ? selecionado : "";
  const vinculo = ativo && modo && (modo === "GASTOS" || contaId)
    ? vinculoDaLiquidacao(modo, contaId, bancoReferencia)
    : null;
  return {
    modo, bancos, contas, erro, vinculo, contaId, bancoReferencia,
    selecionar(valor: string) { if (modo) setSelecao({ sitio: propriedadeId, modo, valor }); },
  };
}

export function RecebimentoLeite({ recebimento, rotulo, disabled }: {
  recebimento: ReturnType<typeof useRecebimentoLeite>;
  rotulo: string;
  disabled?: boolean;
}) {
  const { modo, bancos, contas, erro, contaId, bancoReferencia, selecionar } = recebimento;
  if (modo === "CONTAS") {
    return <label>{rotulo}
      <SelectCampo required value={contaId} onValueChange={selecionar} disabled={disabled}>
        <option value="">Selecione uma conta ativa</option>
        {contas.map(conta => <option key={conta.id} value={conta.id}>{conta.nome}</option>)}
      </SelectCampo>
    </label>;
  }
  if (modo === "GASTOS") {
    return <>
      <CampoBancoReferencia bancos={bancos} valor={bancoReferencia} onChange={selecionar} disabled={disabled} />
      {erro && <p role="alert">Não foi possível consultar os bancos de referência.</p>}
    </>;
  }
  return erro
    ? <p role="alert">Não foi possível consultar a configuração financeira do sítio.</p>
    : <p role="status">Consultando a configuração financeira do sítio…</p>;
}
