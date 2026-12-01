import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { dataHoraSanitaria, dataSanitaria } from "../sanidade/rotulos";
import type { CarenciaAnimal } from "../sanidade/api";
import { reqV4 } from "./api";

type Prazo = CarenciaAnimal["leite"] & { situacao?: "VIGENTE" | "EXPIRADA" | "NO_DIA"; previsao?: boolean };
export type SituacaoSanitaria = {
  animalId: string; data: string; tipo: "IA" | "TE" | "COBERTURA"; propriedadeId: number; propriedadeNome: string;
  cobertura: "INCOMPLETA" | "RESTRITA"; avaliacao: "SEM_ALERTAS" | "AVISO" | "BLOQUEIO"; revisaoSanitaria: string;
  alertas: Array<{ id: string; efeito: "ALERTAR" | "BLOQUEAR"; motivo: string; origem: "REGRA_ATUAL_SITIO" }>;
  ocorrencias: Array<{ id: string; nome: string; inicio: string; fim: string | null; situacao: "ATIVA" | "ENCERRADA" }>;
  aplicacoes: Array<{ id: string; nome: string; data: string; aplicadaEm: string | null; precisaoTemporal: "DIA" | "HORA" }>;
  carencias: { leite: Prazo; carne: Prazo; revisaoLeitePendente: boolean; revisaoAdministracaoPendente: boolean } | null;
  maisOcorrencias?: boolean; maisAplicacoes?: boolean;
};
export function consultarSituacaoSanitaria(animalId: string, data: string, tipo: string, signal: AbortSignal) {
  return reqV4<SituacaoSanitaria>(`/reproducao/tentativas/situacao-sanitaria?${new URLSearchParams({ animalId, data, tipo })}`, undefined, "GET", undefined, signal);
}
function prazoTexto(p: Prazo): string {
  if (p.estado === "NENHUMA") return "Sem aplicações válidas no recorte";
  if (p.estado === "NAO_APLICAVEL") return "Não se aplica — confirmado";
  if (p.estado === "NAO_INFORMADO") return "Prazo não informado — revisar";
  if (p.estado !== "CONHECIDO") return "Prazo não informado — revisar";
  if (p.prazoZero) return "Prazo zero confirmado";
  const situacao = p.situacao === "NO_DIA" ? "No dia — horário da tentativa não informado" : p.situacao === "EXPIRADA" ? "Encerrada" : "Vigente";
  const dataPrazo = dataHoraSanitaria(p.ate);
  return `${situacao} · até ${p.precisaoAproximada ? dataPrazo.split(" às ")[0] : dataPrazo}${p.precisaoAproximada ? " · horário da aplicação não informado" : ""}${p.previsao ? " · previsão" : ""}`;
}
export function SituacaoSanitariaTentativa({ dados, carregando, erro, onRepetir, ciencia, onCiencia, alterada }: {
  dados: SituacaoSanitaria | null; carregando: boolean; erro: boolean; onRepetir: () => void; ciencia: boolean; onCiencia: (valor: boolean) => void; alterada: boolean;
}) {
  const [detalhes, setDetalhes] = useState(false);
  return <section className="col-span-full grid gap-3 rounded-lg border border-border p-4 text-sm" aria-label="Situação sanitária na data do fato">
    <div><h3 className="font-semibold">Situação sanitária na data do fato</h3>{dados && <p className="text-ink-3">{dados.propriedadeNome} na data do fato · {dataSanitaria(dados.data)} · {dados.tipo}</p>}</div>
    {alterada && <p role="alert">A conferência sanitária mudou antes da gravação. Revise e confirme novamente; os dados preenchidos foram mantidos.</p>}
    {carregando && <p role="status">Consultando situação sanitária…</p>}
    {erro && <><p role="alert">Não foi possível consultar a situação sanitária. Os dados preenchidos foram mantidos.</p><div><Button type="button" variant="outline" onClick={onRepetir}>Tentar novamente</Button></div><p className="text-ink-3">A decisão será verificada pelo servidor ao confirmar.</p></>}
    {dados && <>
      {dados.cobertura === "RESTRITA" ? <p>Detalhes sanitários restritos. Procure uma pessoa com acesso à Sanidade para conferir as informações.</p> : <p className="text-ink-3">Informações incompletas: os registros disponíveis não comprovam todo o histórico sanitário.</p>}
      {dados.alertas.map(a => <div key={a.id} className="rounded-lg border border-border p-3"><strong>{a.efeito === "BLOQUEAR" ? "Registro impedido por regra sanitária" : "Aviso para esta intervenção"}</strong><p>{a.motivo}</p><p className="text-ink-3">Origem: regra sanitária atual do sítio.</p></div>)}
      {dados.avaliacao === "SEM_ALERTAS" && <p>Nenhum aviso de regra sanitária para esta intervenção.</p>}
      {dados.cobertura !== "RESTRITA" && <><div><Button type="button" variant="outline" aria-expanded={detalhes} onClick={() => setDetalhes(v => !v)}>{detalhes ? "Ocultar detalhes sanitários" : "Ver detalhes sanitários"}</Button></div>{detalhes && <div className="grid gap-3 sm:grid-cols-2">
        <div><strong>Ocorrências</strong>{dados.ocorrencias.length ? dados.ocorrencias.map(o => <p key={o.id}>{o.nome} · {o.situacao === "ATIVA" ? "ativa" : "encerrada"} · início {dataSanitaria(o.inicio)}{o.fim ? ` · fim ${dataSanitaria(o.fim)}` : ""}</p>) : <p>Nenhuma no recorte apresentado.</p>}{dados.maisOcorrencias && <p>Há outras ocorrências.</p>}</div>
        <div><strong>Aplicações registradas</strong>{dados.aplicacoes.length ? dados.aplicacoes.map(a => <p key={a.id}>{a.nome} · {a.aplicadaEm ? dataHoraSanitaria(a.aplicadaEm) : `${dataSanitaria(a.data)} · horário não informado`}</p>) : <p>Nenhuma no recorte apresentado.</p>}{dados.maisAplicacoes && <p>Há outras aplicações.</p>}</div>
        {dados.carencias && <><div><strong>Carência · leite</strong><p>{prazoTexto(dados.carencias.leite)}</p>{dados.carencias.revisaoLeitePendente && <p>Aplicabilidade pendente — revisar.</p>}</div><div><strong>Carência · carne</strong><p>{prazoTexto(dados.carencias.carne)}</p></div>{dados.carencias.revisaoAdministracaoPendente && <p>Administração pendente de revisão.</p>}</>}
      </div>}</>}
      {dados.avaliacao === "AVISO" && <ConfirmacaoCiencia id="rep-ciencia-sanitaria" checked={ciencia} onChange={onCiencia}>Estou ciente dos avisos sanitários para esta intervenção.</ConfirmacaoCiencia>}
      <p className="text-ink-3">As regras serão verificadas novamente ao confirmar o registro.</p>
    </>}
  </section>;
}
