import { useState } from "react";
import { CampoBancoReferencia } from "@/financeiro/CampoBancoReferencia";
import { EstadoConsultaContas } from "@/financeiro/EstadoConsultaContas";
import { vinculoDaLiquidacao } from "@/financeiro/lib/modo-financeiro";
import type { ConfiguracoesFinanceiras, ModoFinanceiro } from "@/financeiro/novo-api";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useConfiguracaoLiquidacao, useContasParaLiquidacao } from "@/financeiro/useConfiguracaoLiquidacao";

export function useRecebimentoLeite(config: ConfiguracoesFinanceiras | null, propriedadeId: number, ativo: boolean) {
  const { modo, bancos, erro } = useConfiguracaoLiquidacao(ativo && config ? config : {}, propriedadeId);
  const [selecao, setSelecao] = useState<{ sitio: number; modo: ModoFinanceiro; valor: string } | null>(null);
  const consultaContas = useContasParaLiquidacao(config?.contas ?? [], propriedadeId, ativo ? modo : undefined);
  const contas = modo === "CONTAS" ? consultaContas.contas.filter(
    conta => conta.ativo && (conta.propriedadeId == null || conta.propriedadeId === propriedadeId),
  ) : [];
  const selecionado = selecao && selecao.sitio === propriedadeId && selecao.modo === modo ? selecao.valor : "";
  const contaId = contas.some(conta => conta.id === selecionado) ? selecionado : "";
  const bancoReferencia = modo === "GASTOS" ? selecionado : "";
  const bancoValido = !bancoReferencia || bancos.includes(bancoReferencia);
  const vinculo = ativo && modo && (modo === "GASTOS" ? bancoValido : !!contaId)
    ? vinculoDaLiquidacao(modo, contaId, bancoReferencia)
    : null;
  return {
    modo, bancos, contas, consultaContas, erro, vinculo, contaId, bancoReferencia, bancoValido,
    selecionar(valor: string) { if (modo) setSelecao({ sitio: propriedadeId, modo, valor }); },
  };
}

export function RecebimentoLeite({ recebimento, rotulo, disabled }: {
  recebimento: ReturnType<typeof useRecebimentoLeite>;
  rotulo: string;
  disabled?: boolean;
}) {
  const { modo, bancos, contas, consultaContas, erro, contaId, bancoReferencia, bancoValido, selecionar } = recebimento;
  if (modo === "CONTAS") {
    return <div>
      <label>{rotulo}
        <SelectCampo required value={contaId} onValueChange={selecionar} disabled={disabled || consultaContas.carregando || !!consultaContas.erro}>
          <option value="">Selecione uma conta ativa</option>
          {contas.map(conta => <option key={conta.id} value={conta.id}>{conta.nome}</option>)}
        </SelectCampo>
      </label>
      <EstadoConsultaContas consulta={consultaContas} disabled={disabled} />
    </div>;
  }
  if (modo === "GASTOS") {
    return <>
      <CampoBancoReferencia bancos={bancos} valor={bancoReferencia} onChange={selecionar} disabled={disabled} />
      {erro && <p role="alert">Não foi possível consultar os bancos de referência.</p>}
      {!bancoValido && <p role="status">Escolha outro banco de referência ou selecione Nenhum informado.</p>}
    </>;
  }
  return erro
    ? <p role="alert">Não foi possível consultar a configuração financeira do sítio.</p>
    : <p role="status">Consultando a configuração financeira do sítio…</p>;
}
