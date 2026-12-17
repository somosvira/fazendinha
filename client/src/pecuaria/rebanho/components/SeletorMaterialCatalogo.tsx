import { podeLancarPecuaria } from "../../../lib/areas";
import { useCallback, useEffect, useRef, useState } from "react";
import { SelectBuscavel, type ConsultaBuscavel } from "@/components/SelectBuscavel";
import { getUsuario } from "@/lib/auth";
import { podeAcessarArea } from "@/estoque/navegacao";
import { FormMaterialGenetico } from "../cadastros/FormMaterialGenetico";
import { listarMaterialGenetico } from "../api";
import type { MaterialGeneticoDTO, TipoMaterialGenetico } from "../types";

export function SeletorMaterialCatalogo({ valor, onChange, tipo, propriedadeId, erro, rotulo = "Material genético do catálogo", placeholder, somenteLeitura, onSelecionado }: {
  valor: string; onChange: (id: string) => void; tipo?: TipoMaterialGenetico; propriedadeId?: number;
  onSelecionado?: (opcao: { id: string; nome: string } | null) => void;
  erro?: string; rotulo?: string; placeholder?: string; somenteLeitura?: boolean;
}) {
  const [criando, setCriando] = useState(false);
  const [novo, setNovo] = useState<MaterialGeneticoDTO | null>(null);
  const selecionadoRef = useRef(onSelecionado);
  selecionadoRef.current = onSelecionado;
  useEffect(() => { if (!valor) selecionadoRef.current?.(null); }, [valor]);
  const usuario = getUsuario();
  const podeCriar = podeAcessarArea("pecuaria") && (!usuario || podeLancarPecuaria(usuario));
  const buscar = useCallback(async ({ busca, selecionadoId }: ConsultaBuscavel) => {
    const materiais = await listarMaterialGenetico({ tipo, q: selecionadoId ? undefined : busca.trim().slice(0, 120) || undefined, incluirInativos: !!selecionadoId }, propriedadeId);
    const itens = materiais.filter(m => !selecionadoId || m.id === selecionadoId)
      .map(m => ({ id: m.id, nome: m.nome, ativo: m.ativo }));
    if (selecionadoId) selecionadoRef.current?.(itens.find(item => item.id === selecionadoId) ?? null);
    if (podeCriar && !selecionadoId) itens.push({ id: "novo-material", nome: "＋ Cadastrar material genético", ativo: true });
    return { itens, total: itens.length };
  }, [tipo, propriedadeId, podeCriar]);
  return <>
    <SelectBuscavel rotulo={rotulo} valor={valor} placeholder={placeholder} buscar={buscar} somenteLeitura={somenteLeitura}
      opcaoExterna={novo?.id === valor ? novo : undefined} erroCampo={erro} contentClassName="z-[1400]"
      onChange={(id, item) => {
        if (id === "novo-material") setCriando(true);
        else { selecionadoRef.current?.(item ?? null); onChange(id); }
      }} />
    {criando && <FormMaterialGenetico material={null} tipoFixo={tipo} sobreModal propriedadeId={propriedadeId} onFechar={() => setCriando(false)}
      onSalvo={material => { selecionadoRef.current?.(material); setNovo(material); onChange(material.id); setCriando(false); }} />}
  </>;
}
