import { useId, useState, type FormEvent } from "react";
import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { PainelCadastro } from "../financeiro/PainelCadastro";
import { Button, ErrorBox, hoje, mesAtual } from "../financeiro/financeiro-ui";
import { useGravacaoFolha } from "../financeiro/folha/ui";
import { deslocarMes } from "@/lib/calendario";
import { deCentavos, paraCentavos } from "../financeiro/lib/parcelas";
import { registrarRecorrenciaVinculo, type Funcionario, type Vinculo } from "./api";

export function RecorrenciaVinculoDialog({ pessoa, vinculo, onClose, onSalva }: {
  pessoa: Funcionario;
  vinculo: Vinculo;
  onClose: () => void;
  onSalva: () => void;
}) {
  const id = useId();
  const proximaCompetencia = `${deslocarMes(mesAtual(), 1)}-01`;
  const [inicial] = useState(() => ({
    habilitada: vinculo.recorrenciaFolha?.habilitada ?? true,
    valor: vinculo.recorrenciaFolha?.valorLiquido ?? "",
    vigencia: vinculo.admissao > proximaCompetencia ? vinculo.admissao : proximaCompetencia,
  }));
  const [habilitada, setHabilitada] = useState(inicial.habilitada);
  const [valor, setValor] = useState(inicial.valor);
  const [vigencia, setVigencia] = useState(inicial.vigencia);
  const gravacao = useGravacaoFolha();
  const valorLimpo = valor.trim();
  const agrupado = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(valorLimpo);
  const centavos = paraCentavos(agrupado ? valorLimpo.replaceAll(".", "") : valorLimpo);
  const valorValido = !habilitada || !valor.trim() || (centavos != null && centavos > 0);
  const alterada = habilitada !== inicial.habilitada || valor !== inicial.valor || vigencia !== inicial.vigencia;

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (!valorValido || !vigencia) return;
    const dados = { habilitada, vigencia, ...(habilitada && centavos ? { valorLiquido: deCentavos(centavos) } : {}) };
    const resultado = await gravacao.executar(() => registrarRecorrenciaVinculo(vinculo.propriedadeId, pessoa.id, vinculo.id, dados));
    if (resultado) onSalva();
  }

  return <PainelCadastro aberto titulo="Participação na folha" subtitulo={`${pessoa.nome} · ${vinculo.propriedadeNome}`}
    bloqueado={gravacao.ocupado} detectarAlteracoes={false} alteracoesExternas={alterada}
    onFechar={() => { if (!gravacao.emCurso.current) onClose(); }} rodape={fechar => <>
      <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
      <Button type="submit" form={id} carregando={gravacao.ocupado} disabled={!vigencia || !valorValido}>Salvar participação</Button>
    </>}>
    <form id={id} className="space-y-4" onSubmit={salvar}>
      <ErrorBox erro={gravacao.erro} />
      <ConfirmacaoCiencia id={`${id}-habilitada`} checked={habilitada} disabled={gravacao.ocupado} onChange={ativa => {
        setHabilitada(ativa);
        const data = ativa ? proximaCompetencia : hoje();
        setVigencia(vinculo.admissao > data ? vinculo.admissao : data);
      }} centralizado>Incluir automaticamente na folha</ConfirmacaoCiencia>
      {habilitada && <label className="grid gap-2 text-sm font-medium">Líquido mensal confirmado (R$)
        <Input value={valor} inputMode="decimal" disabled={gravacao.ocupado} onChange={e => setValor(e.target.value)} aria-invalid={!valorValido} />
        <span className="text-muted-foreground">{valorValido ? "Sem líquido confirmado, a competência exige conferência manual." : "Informe um valor maior que zero com até duas casas decimais."}</span>
      </label>}
      <label className="grid gap-2 text-sm font-medium">Início da vigência *
        <DatePicker aria-label="Início da vigência" value={vigencia} onChange={setVigencia} min={vinculo.admissao} max={vinculo.saida ?? undefined} required disabled={gravacao.ocupado} />
      </label>
    </form>
  </PainelCadastro>;
}
