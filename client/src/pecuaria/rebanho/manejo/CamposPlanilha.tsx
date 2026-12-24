import { ChevronDown } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";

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

// A coleção pesquisável só é montada para a célula aberta, mesmo com muitos animais.
const VAZIO = "__sem_valor__";
export function EscolhaPesquisavel({ rotulo, valor, mudar, vazio, obrigatorio, invalido, desabilitado, opcoes }:
  Campo & { opcoes: { valor: string; rotulo: string }[] }) {
  const [aberta, setAberta] = useState(false);
  const texto = opcoes.find(o => o.valor === valor)?.rotulo ?? vazio;
  // O foco e a digitação em outra linha não devem renderizar de novo cada seletor fechado.
  const aoMudar = useRef(mudar);
  useLayoutEffect(() => { aoMudar.current = mudar; });
  const visiveis = aberta && !desabilitado ? opcoes : undefined;
  return useMemo(() => <Select open={!!visiveis} onOpenChange={setAberta}
    value={valor || VAZIO} disabled={desabilitado} onValueChange={v => { if (v) aoMudar.current(v === VAZIO ? "" : v); }}>
    <SelectTrigger className="pm-campo" aria-label={rotulo} value={valor} title={texto || rotulo}
      aria-required={obrigatorio} aria-invalid={invalido || undefined} data-vazio={!valor || undefined}
      onPointerDown={e => { if (e.shiftKey) e.preventDefault(); }}
      onClick={e => { if (e.shiftKey) e.preventDefault(); }}
      onKeyDown={e => { if (e.key === "F2") { e.preventDefault(); setAberta(true); } }}>
      <span className="truncate">{texto}</span>
    </SelectTrigger>
    {visiveis && <SelectContent className="z-[1300] max-w-[min(24rem,95vw)]">
      <SelectItem value={VAZIO} data-value="">{vazio || "Não informado"}</SelectItem>
      {visiveis.map(o => <SelectItem key={o.valor} value={o.valor} data-value={o.valor}>{o.rotulo}</SelectItem>)}
    </SelectContent>}
  </Select>, [visiveis, valor, desabilitado, rotulo, texto, obrigatorio, invalido, vazio]);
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
