import { SelectCampo } from "@/financeiro/SelectCampo";
// Cadastro de lote — sítio é fixado na criação (o servidor não aceita
// trocar de sítio via PATCH); editar só muda nome/observação/ativo.
// Mesmo padrão de client/src/financeiro/FormCadastrosGerenciais.tsx.

import { Layers } from "lucide-react";
import { rotuloComSitio } from "../../../components/RegistrandoEm";
import { FormEvent, useEffect, useRef, useState } from "react";
import { listarCentrosCusto, type CentroCusto } from "../../../estoque/api";
import { criarLote, editarLote, RebanhoApiError } from "../api";
import type { Lote, Propriedade } from "../types";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";

type Erros = Record<string, string>;

export function FormLote({ lote, propriedades, propriedadeInicialId, onSalvo, onFechar }: {
  lote: Lote | null;
  /** sítios ativos para o select — só usado na criação. */
  propriedades: Propriedade[];
  /** pré-seleciona o sítio ativo no seletor global, quando houver. */
  propriedadeInicialId?: number | null;
  onSalvo: () => Promise<void> | void;
  onFechar: () => void;
}) {
  const [nome, setNome] = useState(lote?.nome ?? "");
  const [centros, setCentros] = useState<CentroCusto[]>([]);
  const [centroCustoId, setCentroCustoId] = useState(lote?.centroCustoId ?? "");
  const [propriedadeId, setPropriedadeId] = useState<string>(
    lote ? String(lote.propriedadeId) : propriedadeInicialId != null ? String(propriedadeInicialId) : "",
  );
  const [observacao, setObservacao] = useState(lote?.observacao ?? "");
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  useEffect(() => { let vivo = true; listarCentrosCusto(true).then((c) => { if (vivo) setCentros(c); }).catch((e: unknown) => { if (vivo) setErroGeral(e instanceof Error ? e.message : String(e)); }); return () => { vivo = false; }; }, []);

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (emCurso.current) return;
    const novosErros: Erros = {};
    if (nome.trim().length < 2) novosErros.nome = "Informe um nome com pelo menos 2 caracteres";
    if (!lote && !propriedadeId) novosErros.propriedadeId = "Selecione o sítio";
    setErros(novosErros); setErroGeral(null);
    if (Object.keys(novosErros).length) return;
    emCurso.current = true; setSalvando(true);
    try {
      if (!lote) await criarLote({ nome: nome.trim(), propriedadeId: Number(propriedadeId), observacao: observacao.trim() || null, centroCustoId: centroCustoId || null });
      else await editarLote(lote.id, { nome: nome.trim(), observacao: observacao.trim() || null, centroCustoId: centroCustoId || null });
      await onSalvo();
    } catch (erro) {
      if (erro instanceof RebanhoApiError && erro.campo) setErros({ [erro.campo]: erro.message });
      else setErroGeral(erro instanceof Error ? erro.message : String(erro));
    } finally { emCurso.current = false; setSalvando(false); }
  };

  const formId = "form-lote";
  return <PainelCadastro compacto aberto icon={Layers} titulo={lote ? `Editar ${lote.nome}` : "Novo lote"} onFechar={() => { if (!emCurso.current) onFechar(); }}
    rodape={<><Button secondary onClick={onFechar} disabled={salvando}>Cancelar</Button><Button type="submit" form={formId} disabled={salvando}>{salvando ? "Salvando…" : lote ? "Salvar lote" : rotuloComSitio("Criar lote", propriedades.length >= 2 ? propriedades.find((p) => String(p.id) === propriedadeId)?.nome : null)}</Button></>}>
    <form data-pec-formulario id={formId} onSubmit={submeter} className="grid gap-4" noValidate>
      <ErrorBox erro={erroGeral} />
      <CampoFormulario id="lote-nome" rotulo="Nome do lote" obrigatorio erro={erros.nome}>{(p) => <input {...p} required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Lote 1 — Recria" className={classeInput} />}</CampoFormulario>
      {lote
        ? <CampoFormulario id="lote-sitio" rotulo="Sítio" ajuda="O sítio de um lote não pode ser alterado depois de criado.">{(p) => <input {...p} disabled value={lote.propriedade.nome} className={classeInput} />}</CampoFormulario>
        : <CampoFormulario id="lote-sitio" rotulo="Sítio" obrigatorio erro={erros.propriedadeId}>{(p) => <SelectCampo {...p} required value={propriedadeId} onValueChange={(valorSelecionado) => setPropriedadeId(valorSelecionado)} className={classeInput}>
            <option value="">Selecione</option>
            {propriedades.map((prop) => <option key={prop.id} value={prop.id}>{prop.nome}</option>)}
          </SelectCampo>}</CampoFormulario>}
      <CampoFormulario id="lote-centro" rotulo="Centro de custo do consumo">{(p) => <SelectCampo {...p} className={classeInput} value={centroCustoId} onValueChange={(valorSelecionado) => setCentroCustoId(valorSelecionado)}><option value="">Não definido</option>{centros.filter((c) => c.ativo || c.id === centroCustoId).map((c) => <option key={c.id} value={c.id} disabled={!c.ativo}>{c.nome}{c.ativo ? "" : " (inativo)"}</option>)}</SelectCampo>}</CampoFormulario>
      <CampoFormulario id="lote-observacao" rotulo="Observação" erro={erros.observacao}>{(p) => <textarea {...p} maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} className={classeInput} />}</CampoFormulario>
    </form>
  </PainelCadastro>;
}
