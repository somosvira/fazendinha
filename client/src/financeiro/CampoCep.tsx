import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { buscarCep, type SugestaoCep } from "./novo-api";
import { classeInput } from "./PainelCadastro";

export function CampoCep({ valor, onChange, onEscolher, ...props }: {
  valor: string; onChange: (valor: string) => void; onEscolher: (sugestao: SugestaoCep) => void;
  id: string; "aria-label": string; "aria-invalid": boolean; "aria-describedby": string | undefined;
}) {
  const [aberto, setAberto] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<{ fase: "ocioso" | "carregando" | "erro" | "pronto"; sugestoes: SugestaoCep[] }>({ fase: "ocioso", sugestoes: [] });
  const [ativo, setAtivo] = useState(0);
  const digitos = valor.replace(/\D/g, "");
  useEffect(() => {
    if (!aberto || digitos.length < 5 || digitos.length > 8) { setEstado({ fase: "ocioso", sugestoes: [] }); return; }
    const controle = new AbortController();
    setEstado({ fase: "carregando", sugestoes: [] });
    const timer = window.setTimeout(() => {
      buscarCep(digitos, controle.signal).then(({ sugestoes }) => {
        if (!controle.signal.aborted) { setEstado({ fase: "pronto", sugestoes }); setAtivo(0); }
      }).catch(() => { if (!controle.signal.aborted) setEstado({ fase: "erro", sugestoes: [] }); });
    }, 300);
    return () => { window.clearTimeout(timer); controle.abort(); };
  }, [aberto, digitos]);
  const escolher = (s: SugestaoCep) => { onEscolher(s); setAberto(false); };
  const teclado = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && digitos.length > 0) {
      e.preventDefault();
      if (!aberto) { setAberto(true); return; }
      if (estado.sugestoes.length) {
        const proximo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + estado.sugestoes.length) % estado.sugestoes.length;
        setAtivo(proximo);
        document.getElementById(`${lista}-${proximo}`)?.scrollIntoView?.({ block: "nearest" });
      }
    } else if (e.key === "Enter" && aberto && estado.sugestoes.length) { e.preventDefault(); escolher(estado.sugestoes[ativo]); }
    else if (e.key === "Tab") setAberto(false);
  };
  const lista = `${props.id}-sugestoes`;
  const mostrarLista = aberto && digitos.length > 0;
  return <Popover open={mostrarLista} onOpenChange={setAberto}><div onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAberto(false); }}>
    <PopoverAnchor asChild><Input {...props} ref={campo} role="combobox" inputMode="numeric" autoComplete="off" maxLength={9} placeholder="Digite o CEP" value={valor} className={classeInput}
      aria-expanded={mostrarLista} aria-controls={mostrarLista ? lista : undefined} aria-autocomplete="list" aria-activedescendant={aberto && estado.sugestoes.length ? `${lista}-${ativo}` : undefined}
      onFocus={() => setAberto(true)} onChange={(e) => {
        if (e.target.value.replace(/\D/g, "") !== digitos) setEstado({ fase: "ocioso", sugestoes: [] });
        onChange(e.target.value);
        setAberto(true);
      }} onKeyDown={teclado} /></PopoverAnchor>
    <PopoverContent align="start" collisionPadding={12} onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()} onInteractOutside={(e) => { if (e.target === campo.current) e.preventDefault(); }} className="z-[1300] max-h-[min(16rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] overflow-auto rounded-lg p-0 text-sm font-normal">
      {digitos.length < 5 && <p className="px-3 py-2 text-ink-3">Digite ao menos 5 números para buscar nos parceiros cadastrados.</p>}
      {digitos.length >= 5 && digitos.length < 8 && <p className="px-3 py-2 text-xs text-ink-3">Endereços de parceiros cadastrados. Complete o CEP para consultar no ViaCEP.</p>}
      {estado.fase === "carregando" && <p role="status" className="px-3 py-2 text-ink-3">Buscando CEP…</p>}
      {estado.fase === "erro" && <p role="status" className="px-3 py-2">Não foi possível consultar. Preencha o endereço manualmente.</p>}
      {estado.fase === "pronto" && !estado.sugestoes.length && <p role="status" className="px-3 py-2">{digitos.length < 8 ? "Nenhum endereço cadastrado. Complete o CEP ou preencha manualmente." : "CEP não encontrado. Preencha o endereço manualmente."}</p>}
      <div id={lista} role="listbox" aria-label="Sugestões de CEP">{estado.sugestoes.map((s, i) => <div id={`${lista}-${i}`} key={`${s.cep}-${i}`} role="option" aria-selected={i === ativo} onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setAtivo(i)} onClick={() => escolher(s)} className={`cursor-pointer px-3 py-2 ${i === ativo ? "bg-accent text-accent-foreground" : ""}`}>
        <span className="block font-medium">{s.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}</span><span className="block text-xs text-ink-3">{[s.logradouro, s.bairro, s.cidade, s.uf].filter(Boolean).join(" · ")}</span>
      </div>)}</div>
    </PopoverContent>
  </div></Popover>;
}
