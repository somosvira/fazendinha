import { useId, useState } from "react";
import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { Button, Pill } from "./financeiro-ui";
import type { ContasSemelhantes } from "./novo-api";

export function ContaSemelhanteDialog({ conflito, acao, salvando, onRevisar, onConfirmar }: {
  conflito: ContasSemelhantes;
  acao: "Criar" | "Salvar" | "Reativar";
  salvando: boolean;
  onRevisar: () => void;
  onConfirmar: (token: string) => void;
}) {
  const [ciente, setCiente] = useState(false);
  const idCiencia = useId();
  const plural = conflito.contas.length > 1;
  const fechar = () => { if (!salvando) onRevisar(); };

  return <DialogFinanceiro
    titulo={plural ? "Contas semelhantes encontradas" : "Conta semelhante encontrada"}
    eyebrow={conflito.propriedadeNome}
    tom="pendente"
    className="max-w-lg"
    onClose={fechar}
    rodape={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button secondary type="button" disabled={salvando} onClick={fechar}>{acao === "Reativar" ? "Cancelar" : "Revisar dados"}</Button>
      <Button type="button" carregando={salvando} disabled={!ciente || salvando} onClick={() => onConfirmar(conflito.token)}>{acao} mesmo assim</Button>
    </div>}
  >
    <div className="grid gap-4 p-5">
      <p className="text-sm text-ink-2">Confira os dados antes de continuar.</p>
      <ul className="grid gap-3">
        {conflito.contas.map((conta) => <li key={conta.id} className="grid gap-2 rounded-lg border border-border p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="min-w-0 break-words font-semibold">{conta.nome}</strong>
            <Pill tone={conta.ativo ? "green" : "neutral"}>{conta.ativo ? "Ativa" : "Inativa"}</Pill>
          </div>
          <p className="break-words text-ink-2">{conta.instituicao}</p>
          <dl className="grid grid-cols-2 gap-3">
            <div><dt className="text-xs text-ink-3">Agência</dt><dd className="break-words tabular-nums">{conta.agencia}</dd></div>
            <div><dt className="text-xs text-ink-3">Número da conta</dt><dd className="break-words tabular-nums">{conta.numeroConta}{conta.digito ? `-${conta.digito}` : ""}</dd></div>
          </dl>
          {conta.correspondencia === "DIGITO_AUSENTE" && <p className="text-xs text-ink-2">Um dos cadastros tem dígito não informado.</p>}
        </li>)}
      </ul>
      <ConfirmacaoCiencia id={idCiencia} checked={ciente} onChange={setCiente} disabled={salvando} centralizado>Conferi os dados e quero continuar.</ConfirmacaoCiencia>
    </div>
  </DialogFinanceiro>;
}
