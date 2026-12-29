import { useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { buscarInstituicoes } from "./lib/buscarInstituicoes";
import { InstituicaoFinanceira } from "./InstituicaoFinanceira";
import { classeInput } from "./PainelCadastro";

type OpcaoInstituicao = ReturnType<typeof buscarInstituicoes>[number];

export function CampoInstituicao({ id, valor, onChange, ...props }: Omit<ComponentProps<typeof Input>, "id" | "value" | "onChange"> & {
  id: string;
  valor: string;
  onChange: (nome: string, ispb: string) => void;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const lista = `${id}-sugestoes`;
  const mostrarLista = aberto && Boolean(valor.trim());
  const opcoes = mostrarLista ? buscarInstituicoes(valor) : [];
  const escolher = (opcao: OpcaoInstituicao) => {
    onChange(opcao.nome, opcao.ispb);
    setAberto(false);
    setAtivo(-1);
  };

  const teclado = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && valor.trim()) {
      e.preventDefault();
      if (!mostrarLista) {
        setAberto(true);
        setAtivo(e.key === "ArrowDown" ? 0 : buscarInstituicoes(valor).length - 1);
        return;
      }
      if (!opcoes.length) return;
      const proximo = e.key === "ArrowDown" ? (ativo + 1) % opcoes.length : (ativo < 1 ? opcoes.length - 1 : ativo - 1);
      setAtivo(proximo);
      document.getElementById(`${lista}-${proximo}`)?.scrollIntoView?.({ block: "nearest" });
    } else if (e.key === "Enter" && mostrarLista && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (opcoes[ativo]) escolher(opcoes[ativo]);
      else setAberto(false);
    }
  };

  return <Popover open={mostrarLista} onOpenChange={setAberto}>
    <PopoverAnchor asChild>
      <Input {...props} id={id} ref={campo} role="combobox" autoComplete="off" maxLength={200}
        placeholder="Digite o nome ou o código" value={valor} className={classeInput}
        aria-expanded={mostrarLista} aria-controls={mostrarLista ? lista : undefined}
        aria-autocomplete="list" aria-activedescendant={opcoes[ativo] ? `${lista}-${ativo}` : undefined}
        onChange={e => { onChange(e.target.value, ""); setAtivo(-1); setAberto(true); }}
        onBlur={() => { setAberto(false); setAtivo(-1); }} onKeyDown={teclado} />
    </PopoverAnchor>
    <PopoverContent align="start" onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}
      onInteractOutside={e => { if (e.target === campo.current) e.preventDefault(); }}
      className="z-[1300] max-h-[min(16rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] overflow-auto rounded-lg p-0 text-sm font-normal">
      {!opcoes.length && <p role="status" className="px-3 py-2 text-ink-3">Nenhuma instituição encontrada. O nome digitado pode ser usado.</p>}
      <div id={lista} role="listbox" aria-label="Sugestões de instituições">
        {opcoes.map((opcao, i) => <div key={opcao.ispb} id={`${lista}-${i}`} role="option" aria-selected={i === ativo}
          onMouseDown={e => e.preventDefault()} onMouseMove={() => setAtivo(i)} onClick={() => escolher(opcao)}
          className={`cursor-pointer px-3 py-2 ${i === ativo ? "bg-accent text-accent-foreground" : ""}`}>
          <InstituicaoFinanceira nome={opcao.nome} detalhe={`${opcao.codigo ? `Código ${opcao.codigo} · ` : ""}ISPB ${opcao.ispb}`} />
        </div>)}
      </div>
    </PopoverContent>
  </Popover>;
}
