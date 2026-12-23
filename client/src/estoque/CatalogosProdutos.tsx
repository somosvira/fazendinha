import { useTelaPequena } from "@/financeiro/useTelaPequena";
import { BookOpen } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { navegarPara } from "../router";
import { ConteudoReferenciaMedicamento, PendenciasMedicamento } from "./ReferenciaMedicamento";
import { useCallback, useEffect, useState } from 'react';
import { ErrorBox } from '../financeiro/financeiro-ui';
import { SelectBuscavel } from '../components/SelectBuscavel';
import { listarCatalogo, obterReferenciaCatalogo, type ItemCatalogo, type ItemCatalogoProduto, type TipoCatalogo } from './catalogos-api';

/** Dropdown buscável de fabricante, classificação técnica ou princípio ativo (cadastros do catálogo do sistema, só leitura). */
export function SeletorCatalogoProduto({ tipo, rotulo, valor, onChange, somenteLeitura, erroCampo }: { tipo: TipoCatalogo; rotulo: string; valor: string; onChange: (id: string, item?: ItemCatalogo) => void; somenteLeitura?: boolean; erroCampo?: string }) {
  const celular = useTelaPequena(639);
  const buscar = useCallback(({ busca, selecionadoId }: { busca: string; selecionadoId?: string }) => listarCatalogo(tipo, { busca, pagina: 1, porPagina: 50, selecionadoId, ...(selecionadoId ? {} : { ativo: true }) }), [tipo]);
  if (somenteLeitura && !valor) return <p className="text-sm">{rotulo}: Não informado</p>;
  return <SelectBuscavel<ItemCatalogo> placeholder={celular ? "Selecione" : undefined} rotulo={rotulo} valor={valor} onChange={onChange} buscar={buscar} somenteLeitura={somenteLeitura} erroCampo={erroCampo} />;
}

/** Referência oficial de um item do catálogo do sistema, aberta pelo endereço (`?referenciaCatalogo=`), como faz a busca global. */
export function ReferenciaCatalogoPorEndereco() {
  const [referenciaId, setReferenciaId] = useState(() => new URLSearchParams(location.search).get("referenciaCatalogo"));
  const [referencia, setReferencia] = useState<ItemCatalogoProduto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    const atualizar = () => setReferenciaId(new URLSearchParams(location.search).get("referenciaCatalogo"));
    window.addEventListener("popstate", atualizar);
    return () => window.removeEventListener("popstate", atualizar);
  }, []);
  useEffect(() => {
    setErro(null);
    if (!referenciaId) { setReferencia(null); return; }
    let vivo = true;
    obterReferenciaCatalogo(referenciaId).then(item => {
      if (!vivo) return;
      if (item.orientacaoBula || item.conferenciaBula) setReferencia(item);
      else setErro("Este item ainda não possui referência oficial conferida.");
    }).catch(e => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [referenciaId]);
  function fechar() {
    setReferencia(null); setErro(null); setReferenciaId(null);
    const url = new URL(location.href);
    url.searchParams.delete("referenciaCatalogo"); url.searchParams.delete("buscaCatalogo");
    navegarPara(url.pathname + url.search);
  }
  return <>
    {erro && <div className="mt-4"><ErrorBox erro={erro} /></div>}
    <ModalTerrano aberto={!!referencia} titulo={referencia?.nomeCompleto} icone={BookOpen} onFechar={fechar}>{referencia?.orientacaoBula ? <ConteudoReferenciaMedicamento referencia={referencia.orientacaoBula} /> : referencia?.conferenciaBula && <PendenciasMedicamento pendencias={referencia.conferenciaBula.pendencias} fontes={referencia.conferenciaBula.fontesParaConferencia} />}</ModalTerrano>
  </>;
}
