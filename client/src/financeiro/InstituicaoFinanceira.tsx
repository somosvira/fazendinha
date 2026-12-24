import { Landmark } from "lucide-react";
import instituicoes from "./dados/instituicoes.json";

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const catalogo = instituicoes.map(({ ispb, nome, codigo, nomeReduzido }) => ({
  ispb, nome, codigo, termos: normalizar(`${nome} ${nomeReduzido} ${codigo ?? ""} ${ispb}`),
}));

export function buscarInstituicoes(busca: string) {
  const termo = normalizar(busca.trim());
  if (!termo) return [];
  const correspondeAoCodigo = (i: typeof catalogo[number]) => i.codigo === termo || i.ispb === termo;
  return catalogo.filter(i => i.termos.includes(termo))
    .sort((a, b) => Number(correspondeAoCodigo(b)) - Number(correspondeAoCodigo(a)))
    .slice(0, 50);
}

export function InstituicaoFinanceira({ nome, detalhe }: { nome?: string | null; detalhe?: string }) {
  if (!nome) return <>—</>;
  return <span className="fin-instituicao inline-flex min-w-0 items-center gap-2">
    <span className={`inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 ${detalhe ? "min-h-10 w-10 self-stretch" : "size-8"}`} aria-hidden="true">
      <Landmark size={detalhe ? 20 : 16} />
    </span>
    <span className="grid min-w-0 gap-0.5 break-words">
      <span>{nome}</span>
      {detalhe && <span className="text-xs text-ink-3">{detalhe}</span>}
    </span>
  </span>;
}
