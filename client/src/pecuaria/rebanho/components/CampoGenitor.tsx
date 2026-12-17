import { Button } from "@/components/ui/button";
import { SeletorGenitor } from "./SeletorGenitor";
import { SelectCampo } from "@/financeiro/SelectCampo";
// Campo "Mãe"/"Pai" compartilhado por FormFiliacao (ficha do animal) e NovoAnimal
// (cadastro): três modos — animal da fazenda, genitor externo ou desconhecida/o.
// Emite o resultado já no formato de FiliacaoInput (um dos dois lados, ou nenhum).

import { useEffect, useRef, useState } from "react";
import { listarGenitores } from "../api";
import type { FiliacaoLadoDTO, GenitorDTO, Sexo } from "../types";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { BuscaAnimal, type AnimalSelecionado } from "./BuscaAnimal";

export type ValorGenitor =
  | { tipo: "ANIMAL"; id: string; brinco: string; nome: string | null }
  | { tipo: "EXTERNO"; id: string; nome?: string; fornecedor?: string | null }
  | { tipo: "NENHUM" };

type Modo = "ANIMAL" | "EXTERNO" | "NENHUM";

export function ladoParaValor(lado: FiliacaoLadoDTO | null): ValorGenitor {
  if (!lado) return { tipo: "NENHUM" };
  if (lado.tipo === "ANIMAL") return { tipo: "ANIMAL", id: lado.id, brinco: lado.brinco, nome: lado.nome };
  return { tipo: "EXTERNO", id: lado.id };
}

/** Modo animal/externo escolhido mas sem genitor selecionado — o form não pode enviar null calado. */
export function genitorIncompleto(valor: ValorGenitor): boolean {
  return valor.tipo !== "NENHUM" && !valor.id;
}

export function mensagemGenitorIncompleto(rotulo: string, sexo: Sexo): string {
  return `Escolha ${sexo === "F" ? "a" : "o"} ${rotulo.toLowerCase()} ou marque ${sexo === "F" ? "Desconhecida" : "Desconhecido"}`;
}

export function CampoGenitor({ rotulo, sexo, ladoInicial, excluirAnimalId, valor, onChange, obrigatorio = false, erro, compacto = false, propriedadeId, idBase = "campo-genitor" }: {
  rotulo: string;
  sexo: Sexo;
  /** ficha atual (edição) — se ausente, começa em "Desconhecida/o" */
  ladoInicial?: FiliacaoLadoDTO | null;
  /** o próprio animal, para não poder ser seu próprio genitor */
  excluirAnimalId?: string;
  valor?: ValorGenitor;
  onChange: (valor: ValorGenitor) => void;
  /** sem a opção "Desconhecida/o" (ex.: touro e doadora de material genético) */
  obrigatorio?: boolean;
  erro?: string;
  compacto?: boolean;
  propriedadeId?: number;
  /** prefixo do id do campo (`<idBase>-mae`/`-pai`); muda quando a tela abriga outro cadastro */
  idBase?: string;
}) {
  const [expandido, setExpandido] = useState(false);
  const botaoCompacto = useRef<HTMLButtonElement>(null);
  const [interno, setInterno] = useState<ValorGenitor>(() => valor ?? ladoParaValor(ladoInicial ?? null));
  const [genitoresExternos, setGenitoresExternos] = useState<GenitorDTO[] | null>(null);

  const atual = valor ?? interno;
  const modo: Modo = atual.tipo;

  useEffect(() => { if (compacto && (atual.tipo !== "EXTERNO" || atual.nome)) return; let vigente = true; listarGenitores({ sexo }).then(r => { if (vigente) setGenitoresExternos(r); }).catch(() => { if (vigente) setGenitoresExternos([]); }); return () => { vigente = false; }; }, [sexo, compacto, atual.tipo, atual.tipo === "EXTERNO" ? atual.nome : undefined]);

  const definir = (v: ValorGenitor) => { setInterno(v); onChange(v); };

  const trocarModo = (novoModo: Modo) => {
    if (novoModo === modo) return;
    if (novoModo === "NENHUM") definir({ tipo: "NENHUM" });
    else if (novoModo === "ANIMAL") definir({ tipo: "ANIMAL", id: "", brinco: "", nome: null });
    else definir({ tipo: "EXTERNO", id: "" });
  };

  const animalSelecionado: AnimalSelecionado | null = atual.tipo === "ANIMAL" && atual.id ? { id: atual.id, brinco: atual.brinco, nome: atual.nome } : null;

  if (compacto) {
    const nome = atual.tipo === "NENHUM" ? (sexo === "F" ? "Desconhecida" : "Desconhecido") : atual.tipo === "ANIMAL" ? (atual.nome || "Sem nome") : atual.nome ?? genitoresExternos?.find(g => g.id === atual.id)?.nome ?? "Genitor externo";
    const detalhe = atual.tipo === "ANIMAL" && atual.id ? `Brinco ${atual.brinco} · Animal da fazenda` : atual.tipo === "EXTERNO" && atual.id ? ["Genitor externo", atual.fornecedor].filter(Boolean).join(" · ") : "";
    const acao = `${atual.tipo === "NENHUM" ? "Selecionar" : "Trocar"} ${rotulo.toLowerCase()}`;
    return <div id={`${idBase}-${sexo === "F" ? "mae" : "pai"}`} tabIndex={-1} className="outline-none">
      <div className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border px-4 py-2 text-sm">
        <strong className="w-12 shrink-0">{rotulo}</strong><span className="min-w-0 flex-[1_1_8rem]"><strong className="block break-words">{nome}</strong>{detalhe && <span className="block text-ink-3">{detalhe}</span>}</span>
        <Button ref={botaoCompacto} type="button" variant="outline" aria-label={`${rotulo}: ${nome}. ${acao}`} onClick={() => setExpandido(true)}>{acao}</Button>
      </div>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {expandido && <SeletorGenitor retornoFoco={botaoCompacto.current} rotulo={rotulo} sexo={sexo} valor={atual} propriedadeId={propriedadeId} onFechar={() => setExpandido(false)} onConfirmar={novo => { definir(novo); setExpandido(false); }} />}
    </div>;
  }

  return <div id={`${idBase}-${sexo === "F" ? "mae" : "pai"}`} tabIndex={-1} className="space-y-2 outline-none">
    <span className="block text-sm font-medium">{rotulo}</span>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Tipo de ${rotulo.toLowerCase()}`}>
      {([
        { valor: "ANIMAL" as const, rotulo: "Animal da fazenda" },
        { valor: "EXTERNO" as const, rotulo: "Genitor externo" },
        ...(obrigatorio ? [] : [{ valor: "NENHUM" as const, rotulo: "Desconhecida/o" }]),
      ]).map((opcao) => <button
        key={opcao.valor} type="button" onClick={() => trocarModo(opcao.valor)}
        aria-pressed={modo === opcao.valor}
        className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${modo === opcao.valor ? "border-mast bg-mast text-white" : "border-border text-ink-2 hover:bg-surface-2"}`}
      >{opcao.rotulo}</button>)}
    </div>

    {modo === "ANIMAL" && <BuscaAnimal
      sexo={sexo}
      excluirId={excluirAnimalId}
      valor={animalSelecionado}
      ariaLabel={`Buscar ${rotulo.toLowerCase()} entre os animais da fazenda`}
      onSelecionar={(a) => definir(a ? { tipo: "ANIMAL", id: a.id, brinco: a.brinco, nome: a.nome } : { tipo: "ANIMAL", id: "", brinco: "", nome: null })}
    />}

    {modo === "EXTERNO" && <SelectCampo
      aria-label={`Selecionar ${rotulo.toLowerCase()} entre os genitores externos`}
      value={atual.tipo === "EXTERNO" ? atual.id : ""}
      onValueChange={(valorSelecionado) => definir({ tipo: "EXTERNO", id: valorSelecionado })}
      className={classeInput}
    >
      <option value="">Selecione</option>
      {(genitoresExternos ?? []).map((g) => <option key={g.id} value={g.id}>{g.nome}{g.fornecedor ? ` (${g.fornecedor})` : ""}</option>)}
    </SelectCampo>}

    {modo === "NENHUM" && <p className="text-sm text-ink-3">{sexo === "F" ? `${rotulo} não informada.` : `${rotulo} não informado.`}</p>}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
  </div>;
}

/** Converte o valor dos dois campos (mãe/pai) para o body de PUT filiação ou dos campos de cadastro. */
export function valorGenitorParaCampos(mae: ValorGenitor, pai: ValorGenitor): {
  maeId: string | null; maeExternaId: string | null; paiId: string | null; paiExternoId: string | null;
} {
  return {
    maeId: mae.tipo === "ANIMAL" && mae.id ? mae.id : null,
    maeExternaId: mae.tipo === "EXTERNO" && mae.id ? mae.id : null,
    paiId: pai.tipo === "ANIMAL" && pai.id ? pai.id : null,
    paiExternoId: pai.tipo === "EXTERNO" && pai.id ? pai.id : null,
  };
}
