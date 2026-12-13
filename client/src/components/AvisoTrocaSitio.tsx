import { useEffect, useState } from "react";
import { House, Layers } from "lucide-react";
import { usePropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { EVENTO_SITIO_TROCADO } from "../propriedadeScope";
import { rotuloEscopo } from "./FarmPicker";
import "./aviso-troca-sitio.css";

/** Confirma a troca do sítio ativo: toda a tela passa a mostrar outros dados. */
export function AvisoTrocaSitio() {
  const data = usePropriedadesConhecidas();
  const [aviso, setAviso] = useState<{ id: number | null; chave: number } | null>(null);
  useEffect(() => {
    const ouvir = (e: Event) => setAviso({ id: (e as CustomEvent<number | null>).detail ?? null, chave: Date.now() });
    window.addEventListener(EVENTO_SITIO_TROCADO, ouvir);
    return () => window.removeEventListener(EVENTO_SITIO_TROCADO, ouvir);
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 4000);
    return () => window.clearTimeout(t);
  }, [aviso]);
  const ativos = data.filter((p) => p.ativo);
  if (!aviso || ativos.length < 2) return <div role="status" aria-live="polite" className="sr-only" />;
  const rotulo = rotuloEscopo(ativos, aviso.id);
  return <div role="status" aria-live="polite" className="aviso-troca-sitio print:hidden" key={aviso.chave}>
    {aviso.id == null ? <Layers size={16} aria-hidden /> : <House size={16} aria-hidden />}
    <span>{aviso.id == null ? <>Mostrando a soma de <strong>todos os sítios</strong></> : <>Mostrando os dados de <strong>{rotulo}</strong></>}</span>
  </div>;
}
