import { useCallback, useId, useState, type ReactNode, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import { useTelaPequena } from "../useTelaPequena";
import "../configuracoes-financeiras.css";
import { EsqueletoFormulario } from "@/components/Esqueleto";
import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { Button, Empty, ErrorBox, PageHeader, PaginaFinanceira, Panel } from "../financeiro-ui";
import { SelectCampo } from "../SelectCampo";
import { nomeMes } from "@/lib/calendario";
import { atualizarRecorrenciaFolha, consultarRecorrenciaFolha, type ConfiguracaoRecorrenciaFolha } from "./api";
import { EstadoLeitura, useConsultaFolha, useGravacaoFolha } from "./ui";

function PreferenciasFolha({ sitio, configuracao, podeLancar }: { sitio: number; configuracao: ConfiguracaoRecorrenciaFolha; podeLancar: boolean }) {
  const id = useId();
  const [habilitada, setHabilitada] = useState(configuracao.habilitada);
  const [diaVencimento, setDiaVencimento] = useState(configuracao.diaVencimento);
  const [antecedenciaDias, setAntecedenciaDias] = useState(configuracao.antecedenciaDias);
  const [salva, setSalva] = useState(configuracao);
  const [sucesso, setSucesso] = useState(false);
  const gravacao = useGravacaoFolha();
  const desabilitado = !podeLancar || gravacao.ocupado;
  const mudou = salva.habilitada !== habilitada || salva.diaVencimento !== diaVencimento || salva.antecedenciaDias !== antecedenciaDias;

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!podeLancar || !mudou) return;
    setSucesso(false);
    const resultado = await gravacao.executar(() => atualizarRecorrenciaFolha(sitio, { habilitada, diaVencimento, antecedenciaDias }));
    if (resultado) {
      setSalva(resultado);
      setSucesso(true);
    }
  }

  return <form onSubmit={salvar} className="grid max-w-2xl gap-4 p-5">
    <ErrorBox erro={gravacao.erro} />
    <ConfirmacaoCiencia id={id} checked={habilitada} disabled={desabilitado} onChange={setHabilitada} centralizado>Gerar folha automaticamente</ConfirmacaoCiencia>
    <p className="text-sm text-muted-foreground">A partir do dia 1º de cada competência, a rotina inclui quem tem adesão ativa e um valor líquido confirmado. Pessoas com o mesmo vencimento entram no mesmo compromisso.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-2 text-sm font-medium">Vencimento no mês seguinte
        <SelectCampo aria-label="Vencimento no mês seguinte" disabled={desabilitado} value={String(diaVencimento)} onValueChange={v => setDiaVencimento(Number(v))}>
          {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>Dia {i + 1}</option>)}
        </SelectCampo>
      </label>
      <label className="grid gap-2 text-sm font-medium">Lembrar com antecedência
        <SelectCampo aria-label="Lembrar com antecedência" disabled={desabilitado} value={String(antecedenciaDias)} onValueChange={v => setAntecedenciaDias(Number(v))}>
          {Array.from({ length: 31 }, (_, i) => <option key={i} value={i}>{i === 0 ? "No vencimento" : i === 1 ? "1 dia" : `${i} dias`}</option>)}
        </SelectCampo>
      </label>
    </div>
    {salva.habilitada && salva.competenciaInicio && <p className="text-sm">Recorrência ativa a partir de <strong>{nomeMes(salva.competenciaInicio.slice(0, 7))}</strong>.</p>}
    {sucesso && !mudou && <p role="status" className="text-sm font-medium">Configurações salvas.</p>}
    {podeLancar && <div><Button type="submit" className="max-sm:w-full max-sm:h-auto max-sm:min-h-11 max-sm:whitespace-normal" carregando={gravacao.ocupado} disabled={!mudou}>Salvar configurações</Button></div>}
  </form>;
}

export function ConfiguracaoFolha({ propriedadeId, podeLancar, voltar, children }: { children?: ReactNode; propriedadeId: number | null; podeLancar: boolean; voltar: () => void }) {
  const celular = useTelaPequena(639);
  const consultar = useCallback((signal: AbortSignal) => consultarRecorrenciaFolha(propriedadeId!, signal), [propriedadeId]);
  const leitura = useConsultaFolha(consultar, propriedadeId != null);
  return <PaginaFinanceira>
    <PageHeader titulo="Configurar folha" acao={!celular && <Button secondary onClick={voltar}><ArrowLeft size={16} aria-hidden />Voltar para Configurações</Button>}>
      {celular && <UiButton variant="ghost" className="fin-voltar-cadastro" aria-label="Voltar para Configurações" onClick={voltar}><ArrowLeft aria-hidden /></UiButton>}
    </PageHeader>
    <Panel>
      {leitura.carregando ? <EsqueletoFormulario label="Carregando configurações da folha" campos={5} className="p-5" /> : <EstadoLeitura {...leitura} />}
      {propriedadeId == null && <Empty>Selecione um sítio para configurar a folha.</Empty>}
      {propriedadeId != null && leitura.dados && <PreferenciasFolha key={propriedadeId} sitio={propriedadeId} configuracao={leitura.dados} podeLancar={podeLancar} />}
    </Panel>
    {children}
  </PaginaFinanceira>;
}
