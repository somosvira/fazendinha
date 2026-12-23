import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

type Campo = {
  rotulo: string;
  valor: string;
  mudar: (valor: string) => void;
  vazio?: string;
  obrigatorio?: boolean;
  invalido?: boolean;
  desabilitado?: boolean;
  titulo?: string;
};

export function AtalhosPlanilha({ arrastavel }: { arrastavel: boolean }) {
  return arrastavel ? <span>Arraste o quadrado para repetir o valor</span> :
    <span><kbd>Tab</kbd> Próxima célula <kbd>Enter</kbd> Abrir opções ou descer</span>;
}

// Um controle nativo ocupa a célula inteira, inclusive quando ainda não há valor.
export function Escolha({ rotulo, valor, mudar, vazio = "", obrigatorio, invalido, desabilitado, titulo, semVazio, children }: Campo & { semVazio?: boolean; children: ReactNode }) {
  return <div className="pm-escolha">
    <select className="pm-campo" aria-label={rotulo} value={valor} title={titulo}
      data-vazio={!valor ? vazio ? "dica" : "sim" : undefined} disabled={desabilitado} aria-required={obrigatorio}
      aria-invalid={invalido || undefined} onChange={e => mudar(e.target.value)}>
      {!semVazio && <option value="">{vazio || "Não informado"}</option>}
      {children}
    </select>
    <ChevronDown aria-hidden/>
  </div>;
}

export function Texto({ rotulo, valor, mudar, vazio = "", obrigatorio, invalido, desabilitado, titulo, decimal, limite, hora, leitura, multilinha }: Campo & {
  decimal?: boolean; multilinha?: boolean; limite?: number; hora?: boolean; leitura?: boolean;
}) {
  if (multilinha) return <textarea className="pm-campo" rows={1} aria-label={rotulo} placeholder={vazio}
    title={titulo ?? (valor || rotulo)} aria-required={obrigatorio} aria-invalid={invalido || undefined}
    maxLength={limite} value={valor} onChange={e => mudar(e.target.value)} />;
  return <input className="pm-campo" type={hora ? "time" : "text"} autoComplete="off" aria-label={rotulo}
    title={titulo ?? (valor || rotulo)} placeholder={vazio} aria-required={obrigatorio} aria-invalid={invalido || undefined}
    readOnly={leitura} disabled={desabilitado} maxLength={limite} inputMode={decimal ? "decimal" : undefined}
    value={valor} onChange={e => mudar(e.target.value)} />;
}

export function SimNao(props: Campo) {
  return <Escolha {...props}><option value="SIM">Sim</option><option value="NAO">Não</option></Escolha>;
}
