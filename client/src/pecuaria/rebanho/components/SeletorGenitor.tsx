import { ContextoModaisFicha } from "@/components/ModalTerrano";
import { Dna } from "lucide-react";
import { useContext, useEffect, useState } from "react";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { Button } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { listarAnimais, listarGenitores } from "../api";
import type { AnimalResumo, GenitorDTO, Sexo } from "../types";
import type { ValorGenitor } from "./CampoGenitor";

import { ANIMAIS_POR_PAGINA as TAMANHO, ListaSelecaoAnimal, PaginacaoSelecaoAnimal } from "./ListaSelecaoAnimal";
type Fonte = "ANIMAL" | "EXTERNO";

export function SeletorGenitor({ rotulo, sexo, valor, propriedadeId, retornoFoco, onConfirmar, onFechar }: {
  rotulo: string; sexo: Sexo; valor: ValorGenitor; propriedadeId?: number; retornoFoco?: HTMLElement | null;
  onConfirmar: (valor: ValorGenitor) => void; onFechar: () => void;
}) {
  const animal = useContext(ContextoModaisFicha);
  const [fonte, setFonte] = useState<Fonte>(valor.tipo === "EXTERNO" ? "EXTERNO" : "ANIMAL");
  const [selecionado, setSelecionado] = useState<ValorGenitor | null>(valor.tipo === "NENHUM" ? null : valor);
  const [texto, setTexto] = useState("");
  const [pagina, setPagina] = useState(1);
  const [animais, setAnimais] = useState<AnimalResumo[]>([]);
  const [externos, setExternos] = useState<GenitorDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);

  useEffect(() => {
    if (fonte !== "ANIMAL") return;
    let vigente = true;
    setCarregando(true); setErro("");
    const timer = setTimeout(() => {
      listarAnimais({ sexo, situacao: "TODOS", busca: texto.trim() || undefined, page: pagina, pageSize: TAMANHO }, propriedadeId)
        .then(r => { if (vigente) { setAnimais(r.itens); setTotal(r.total); } })
        .catch(() => { if (vigente) setErro("Não foi possível carregar os genitores."); })
        .finally(() => { if (vigente) setCarregando(false); });
    }, 250);
    return () => { vigente = false; clearTimeout(timer); };
  }, [fonte, texto, pagina, sexo, propriedadeId, revisao]);
  useEffect(() => {
    if (fonte !== "EXTERNO") return;
    let vigente = true;
    setCarregando(true); setErro("");
    const timer = setTimeout(() => {
      listarGenitores({ sexo, q: texto.trim() || undefined }, propriedadeId)
        .then(r => { if (vigente) { setExternos(r); setTotal(r.length); } })
        .catch(() => { if (vigente) setErro("Não foi possível carregar os genitores."); })
        .finally(() => { if (vigente) setCarregando(false); });
    }, 250);
    return () => { vigente = false; clearTimeout(timer); };
  }, [fonte, texto, sexo, propriedadeId, revisao]);

  const itens = fonte === "ANIMAL" ? animais.map(a => ({ id: a.id, nome: a.nome || "Sem nome", detalhe: a.brinco, origem: `${a.propriedade?.nome ?? "Sítio não informado"}${a.situacao === "BAIXADO" ? " · Baixado" : ""}`, valor: { tipo: "ANIMAL", id: a.id, nome: a.nome, brinco: a.brinco } as ValorGenitor }))
    : externos.slice((pagina - 1) * TAMANHO, pagina * TAMANHO).map(g => ({ id: g.id, nome: g.nome, detalhe: g.codigo || "—", origem: g.fornecedor || "Genitor externo", valor: { tipo: "EXTERNO", id: g.id, nome: g.nome, fornecedor: g.fornecedor } as ValorGenitor }));
  const trocarFonte = (nova: Fonte) => { setFonte(nova); setTexto(""); setPagina(1); };
  return <DialogFinanceiro icon={Dna} titulo={`Selecionar ${rotulo.toLowerCase()}`} eyebrow={[animal, "Genética"].filter(Boolean).join(" · ")} onClose={onFechar} className="z-[1420]" overlayClassName="z-[1410]" retornoFoco={retornoFoco} rodape={<div className="flex flex-wrap items-center justify-end gap-2">
    <Button type="button" secondary onClick={onFechar}>Voltar</Button>
    {valor.tipo !== "NENHUM" && <Button type="button" secondary className="mr-auto" onClick={() => onConfirmar({ tipo: "NENHUM" })}>Remover {rotulo.toLowerCase()}</Button>}
    <Button type="button" disabled={!selecionado || selecionado.tipo !== fonte} onClick={() => { if (selecionado) onConfirmar(selecionado); }}>Usar como {rotulo.toLowerCase()}</Button>
  </div>}>
    <div className="space-y-4">
      <div role="group" aria-label="Fonte do genitor" className="flex flex-wrap border-b border-border">
        {([['ANIMAL', 'Animais da fazenda'], ['EXTERNO', 'Genitores externos']] as const).map(([chave, nome]) => <button key={chave} type="button" aria-pressed={fonte === chave} onClick={() => trocarFonte(chave)} className={`min-h-11 px-4 text-sm font-semibold ${fonte === chave ? "border-b-2 border-mast text-mast" : "text-ink-2"}`}>{nome}</button>)}
      </div>
      <label className="block text-sm font-medium">{fonte === "ANIMAL" ? "Buscar por brinco ou nome" : "Buscar por nome"}<input className={classeInput} value={texto} onChange={e => { setTexto(e.target.value); setPagina(1); }} /></label>
      {carregando ? <p role="status">Carregando…</p> : erro ? <div role="alert">{erro} <button type="button" className="text-mast underline" onClick={() => setRevisao(n => n + 1)}>Tentar novamente</button></div> : <ListaSelecaoAnimal
        rotulo={`Selecionar ${rotulo.toLowerCase()}`}
        colunas={fonte === "ANIMAL" ? ["Animal", "Brinco", "Sítio"] : ["Genitor", "Código", "Fornecedor"]}
        itens={itens.map(item => ({ ...item, detalhe: `${fonte === "ANIMAL" ? "Brinco" : "Código"} ${item.detalhe}` }))}
        selecionado={selecionado?.tipo === fonte ? selecionado.id : undefined}
        onSelecionar={id => setSelecionado(itens.find(item => item.id === id)?.valor ?? null)}
      />}
      {!carregando && !erro && <PaginacaoSelecaoAnimal pagina={pagina} total={total} onMudar={setPagina} rotulo="Paginação de genitores" substantivo="genitores" />}
    </div>
  </DialogFinanceiro>;
}
