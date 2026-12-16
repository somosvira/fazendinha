import { MapPin } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { useEffect, useRef, useState } from "react";
import { usePropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { registrarPerguntaSitio } from "../sitioNaGravacao";
import { EscolhaSitio } from "./EscolhaSitio";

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
    <ModalTerrano aberto={aberto} titulo="Em qual sítio registrar?" contexto="Você está vendo todos os sítios. O registro será gravado no sítio escolhido." icone={MapPin} largura="compacta" className="z-[1400]" overlayClassName="z-[1390]" onFechar={() => responder(null)}><div><EscolhaSitio pergunta="Sítio do registro" sitios={sitios} onEscolher={(id) => responder(id)} /></div></ModalTerrano>
  );
}
