// Responsável por um procedimento (#404): escolhe uma pessoa da fazenda (usuário ativo com acesso à
// Pecuária) ou "Pessoa de fora da fazenda", com o nome digitado. Quem lança o registro é gravado à parte.
import { useEffect, useRef, useState } from "react";
import { CampoFormulario } from "../../../financeiro/PainelCadastro";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { Input } from "../../../components/ui/input";
import { getUsuario } from "../../../lib/auth";
import { listarResponsaveis } from "./responsaveis-api";

export type Responsavel = { tipo: "nenhum" } | { tipo: "usuario"; id: number; nome: string } | { tipo: "externo"; nome: string };

/** Nome para conferência e resumo ("" quando não informado). */
export const nomeResponsavel = (valor: Responsavel) => valor.tipo === "nenhum" ? "" : valor.nome.trim();
export const RESPONSAVEL_VAZIO: Responsavel = { tipo: "nenhum" };
const EXTERNO = "externo";

/** Campos enviados à API: o id da pessoa da fazenda ou o nome de quem é de fora. */
export function responsavelParaPayload(valor: Responsavel): { responsavelUsuarioId?: number; responsavel?: string } {
  if (valor.tipo === "usuario") return { responsavelUsuarioId: valor.id };
  if (valor.tipo === "externo" && valor.nome.trim()) return { responsavel: valor.nome.trim() };
  return {};
}

/** Registro gravado → valor do campo: com vínculo é a pessoa da fazenda; só com nome, alguém de fora (ou registro antigo). */
export function responsavelDoRegistro(registro: { responsavel?: string | null; responsavelUsuarioId?: number | null }): Responsavel {
  if (registro.responsavelUsuarioId != null) return { tipo: "usuario", id: registro.responsavelUsuarioId, nome: registro.responsavel ?? "" };
  return registro.responsavel?.trim() ? { tipo: "externo", nome: registro.responsavel } : RESPONSAVEL_VAZIO;
}

/** Rascunhos de antes do campo guardavam o texto: normaliza para o valor do campo. */
export function comoResponsavel(valor: unknown): Responsavel {
  if (typeof valor === "string") return valor.trim() ? { tipo: "externo", nome: valor } : RESPONSAVEL_VAZIO;
  if (valor && typeof valor === "object" && "tipo" in valor) return valor as Responsavel;
  return RESPONSAVEL_VAZIO;
}

/** Ligado e incompleto: pessoa de fora sem nome. */
export const responsavelIncompleto = (valor: Responsavel) => valor.tipo === "externo" && !valor.nome.trim();

let cache: Promise<{ id: number; nome: string }[]> | null = null;
/** A lista muda pouco: uma consulta por carregamento da página. */
export function carregarPessoasResponsaveis() {
  cache ??= Promise.resolve().then(() => listarResponsaveis()).then((r) => r?.itens ?? []).catch((e) => { cache = null; throw e; });
  return cache;
}
/** Só para testes: esquece a lista carregada. */
export function esquecerPessoasResponsaveis() { cache = null; }

/**
 * Quem pode escolher o responsável: o dono e quem gerencia acessos (admin). Os demais registram em nome
 * próprio e veem o nome travado; o servidor aplica a mesma regra (#404).
 */
export function podeEscolherResponsavel(usuario = getUsuario()): boolean {
  return !usuario || !!usuario.dono || (usuario.flags ?? []).includes("gerenciarAcessos");
}

export function CampoResponsavel({ id, rotulo, valor, onChange, obrigatorio = false, classeInput }: {
  id: string;
  rotulo: string;
  valor: Responsavel;
  onChange: (valor: Responsavel) => void;
  obrigatorio?: boolean;
  classeInput?: string;
}) {
  const [pessoas, setPessoas] = useState<{ id: number; nome: string }[] | null>(null);
  const [erro, setErro] = useState(false);
  const campoNome = useRef<HTMLInputElement>(null);
  const livre = podeEscolherResponsavel();
  useEffect(() => {
    if (!livre) return;
    let vivo = true;
    carregarPessoasResponsaveis().then((lista) => { if (vivo) setPessoas(lista); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [livre]);
  if (!livre) {
    // Registro novo fica em nome de quem lança; na correção, o responsável gravado não muda.
    const nome = valor.tipo === "nenhum" ? getUsuario()?.nome ?? "" : nomeResponsavel(valor);
    return <CampoFormulario id={id} rotulo={rotulo} ajuda="Registrado em nome de quem lança. Só quem gerencia acessos escolhe outra pessoa.">
      {(p) => <Input {...p} className={`${classeInput ?? ""} cursor-default !bg-muted text-ink-2`} readOnly aria-readonly value={nome} />}
    </CampoFormulario>;
  }
  const eu = getUsuario()?.id;
  // Você primeiro: na maioria das vezes quem lança também fez o procedimento.
  const ordenadas = [...(pessoas ?? [])].sort((a, b) => Number(b.id === eu) - Number(a.id === eu));
  const selecionado = valor.tipo === "usuario" ? String(valor.id) : valor.tipo === "externo" ? EXTERNO : "";
  // Pessoa que saiu da lista (desativada) continua aparecendo enquanto estiver escolhida.
  const foraDaLista = valor.tipo === "usuario" && pessoas && !pessoas.some((p) => p.id === valor.id);

  return <>
    <CampoFormulario id={id} rotulo={rotulo} obrigatorio={obrigatorio} ajuda="Pessoas ativas com acesso à Pecuária. Para quem não usa o sistema, escolha Pessoa de fora da fazenda.">
      {(p) => <SelectCampo {...p} className={classeInput} required={obrigatorio} value={selecionado}
        onValueChange={(v) => {
          onChange(v === "" ? RESPONSAVEL_VAZIO : v === EXTERNO ? { tipo: "externo", nome: valor.tipo === "externo" ? valor.nome : "" } : { tipo: "usuario", id: Number(v), nome: pessoas?.find((p) => p.id === Number(v))?.nome ?? "" });
          // O seletor devolve o foco a si mesmo ao fechar; o nome recebe o foco logo depois.
          if (v === EXTERNO) window.setTimeout(() => campoNome.current?.focus(), 0);
        }}>
        <option value="">{obrigatorio ? "Escolha quem fez" : "Não informado"}</option>
        {ordenadas.map((pessoa) => <option key={pessoa.id} value={String(pessoa.id)}>{pessoa.id === eu ? `${pessoa.nome} (você)` : pessoa.nome}</option>)}
        {foraDaLista && <option value={String(valor.id)}>{valor.nome || "Pessoa escolhida"} (inativa)</option>}
        <option value={EXTERNO}>Pessoa de fora da fazenda…</option>
      </SelectCampo>}
    </CampoFormulario>
    {/* Falha ao carregar não invalida o campo: ainda dá para informar alguém de fora. */}
    {erro && <p role="status" className="-mt-2 text-xs text-ink-3">Não foi possível carregar as pessoas da fazenda. Use Pessoa de fora da fazenda ou tente de novo mais tarde.</p>}
    {valor.tipo === "externo" && <CampoFormulario id={`${id}-externo`} rotulo="Nome do responsável" obrigatorio ajuda="Veterinário, técnico ou prestador que não usa o sistema.">
      {(p) => <Input {...p} ref={campoNome} className={classeInput} required maxLength={160} value={valor.nome} onChange={(e) => onChange({ tipo: "externo", nome: e.target.value })} />}
    </CampoFormulario>}
  </>;
}
