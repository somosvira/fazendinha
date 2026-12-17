import { useRef, useState } from "react";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { reqV4, type LactacaoReprodutiva } from "./api";

export function ReverterAbertura({ lactacao, onFechar, onSalvo }: {
  lactacao: LactacaoReprodutiva; onFechar: () => void; onSalvo: () => Promise<void>;
}) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const envio = useRef<{ chave: string; motivo: string } | null>(null);
  async function confirmar() {
    if (!lactacao.propriedadeId || ocupado || motivo.trim().length < 5) return;
    if (envio.current?.motivo !== motivo.trim()) envio.current = { chave: crypto.randomUUID(), motivo: motivo.trim() };
    setOcupado(true);
    setErro(null);
    try {
      await reqV4(`/reproducao/lactacoes/${lactacao.id}/reversao-abertura`, {
        ...envio.current, propriedadeId: lactacao.propriedadeId, animalId: lactacao.animalId, versaoEsperada: lactacao.versao,
      }, "POST", lactacao.propriedadeId);
      await onSalvo();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível reverter a abertura."); }
    finally { setOcupado(false); }
  }
  return <PainelCadastro aberto titulo="Reverter abertura de lactação" onFechar={onFechar} bloqueado={ocupado}
    rodape={<><Button secondary disabled={ocupado} onClick={onFechar}>Cancelar</Button>
      <Button disabled={ocupado || motivo.trim().length < 5} onClick={() => void confirmar()}>Confirmar reversão</Button></>}>
    <ErrorBox erro={erro} />
    <p>O parto continuará registrado. Se houve produção e a vaca foi seca depois, use Encerrar lactação.</p>
    <label className="grid gap-1">Motivo da reversão<textarea required minLength={5} maxLength={500}
      className={classeInput} value={motivo} disabled={ocupado} onChange={e => setMotivo(e.target.value)} /></label>
  </PainelCadastro>;
}
