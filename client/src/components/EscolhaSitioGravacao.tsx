import { useEffect, useRef, useState } from "react";
import { usePropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { registrarPerguntaSitio } from "../sitioNaGravacao";
import { EscolhaSitio } from "./EscolhaSitio";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

/** Pergunta o sítio de uma gravação feita em "Todos os sítios"; o registro segue com o sítio escolhido. */
export function EscolhaSitioGravacao() {
  const sitios = usePropriedadesConhecidas().filter((s) => s.ativo);
  const [aberto, setAberto] = useState(false);
  const resolver = useRef<((id: number | null) => void) | null>(null);

  useEffect(() => registrarPerguntaSitio(() => new Promise<number | null>((resolve) => {
    resolver.current?.(null);
    resolver.current = resolve;
    setAberto(true);
  })), []);

  const responder = (id: number | null) => {
    resolver.current?.(id);
    resolver.current = null;
    setAberto(false);
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) responder(null); }}>
      {/* Acima de qualquer painel de cadastro (até z-[1300]): a gravação pode vir de dentro de um deles. */}
      <DialogContent className="z-[1400] sm:max-w-xl" overlayClassName="z-[1390]">
        <DialogHeader className="border-b border-border px-5 pb-4 pt-5">
          <DialogTitle>Em qual sítio registrar?</DialogTitle>
          <DialogDescription>Você está vendo todos os sítios. O registro será gravado no sítio escolhido.</DialogDescription>
        </DialogHeader>
        <div className="px-5 py-5"><EscolhaSitio pergunta="Sítio do registro" sitios={sitios} onEscolher={(id) => responder(id)} /></div>
      </DialogContent>
    </Dialog>
  );
}
