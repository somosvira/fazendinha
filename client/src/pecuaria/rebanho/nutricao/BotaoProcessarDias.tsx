import { useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { reprocessarMensal } from "./mensal-api";
import type { SituacaoLote } from "./situacaoFechamento";
import "./panorama-dietas.css";

/** Processa os dias encerrados de um lote no tipo de fechamento dele (diário ou mensal). */
export function BotaoProcessarDias({ situacao, onProcessado }: { situacao: SituacaoLote; onProcessado: () => void }) {
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  return <span className="grid justify-items-end gap-1">
    <Button secondary disabled={ocupado} onClick={async () => { setOcupado(true); setErro(null); try { await reprocessarMensal(situacao.resumo.lote.propriedadeId, situacao.resumo.lote.id); onProcessado(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setOcupado(false); } }}>{ocupado ? "Processando…" : "Processar dias"}</Button>
    {erro && <ErrorBox erro={erro} />}
  </span>;
}
