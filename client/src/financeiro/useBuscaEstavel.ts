import { useEffect, useState } from "react";

const ATRASO_BUSCA_MS = 300;

export function useBuscaEstavel(busca: string) {
  const normalizada = busca.trim();
  const [estavel, setEstavel] = useState(normalizada);
  useEffect(() => {
    if (estavel === normalizada) return;
    const espera = window.setTimeout(() => setEstavel(normalizada), ATRASO_BUSCA_MS);
    return () => window.clearTimeout(espera);
  }, [estavel, normalizada]);
  return estavel === normalizada ? estavel : null;
}
