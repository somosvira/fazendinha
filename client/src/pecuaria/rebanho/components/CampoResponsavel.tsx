// Responsável por um procedimento (#404): escolhe uma pessoa da fazenda (usuário ativo com acesso à
// Pecuária) ou "Pessoa de fora da fazenda", com o nome digitado. Quem lança o registro é gravado à parte.
import { useEffect, useState } from "react";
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

/** Ligado e incompleto: pessoa de fora sem nome. */
export const responsavelIncompleto = (valor: Responsavel) => valor.tipo === "externo" && !valor.nome.trim();

let cache: Promise<{ id: number; nome: string }[]> | null = null;
/** A lista muda pouco: uma consulta por carregamento da página. */
function carregarPessoas() {
  cache ??= listarResponsaveis().then((r) => r.itens).catch((e) => { cache = null; throw e; });
  return cache;
}
/** Só para testes: esquece a lista carregada. */
export function esquecerPessoasResponsaveis() { cache = null; }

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
  useEffect(() => {
    let vivo = true;
    carregarPessoas().then((lista) => { if (vivo) setPessoas(lista); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, []);
  const eu = getUsuario()?.id;
  // Você primeiro: na maioria das vezes quem lança também fez o procedimento.
  const ordenadas = [...(pessoas ?? [])].sort((a, b) => Number(b.id === eu) - Number(a.id === eu));
  const selecionado = valor.tipo === "usuario" ? String(valor.id) : valor.tipo === "externo" ? EXTERNO : "";
  // Pessoa que saiu da lista (desativada) continua aparecendo enquanto estiver escolhida.
  const foraDaLista = valor.tipo === "usuario" && pessoas && !pessoas.some((p) => p.id === valor.id);

  return <>
    <CampoFormulario id={id} rotulo={rotulo} obrigatorio={obrigatorio} ajuda="Pessoas ativas com acesso à Pecuária. Para quem não usa o sistema, escolha Pessoa de fora da fazenda."
      erro={erro ? "Não foi possível carregar as pessoas da fazenda. Use Pessoa de fora da fazenda ou tente de novo." : undefined}>
      {(p) => <SelectCampo {...p} className={classeInput} required={obrigatorio} value={selecionado}
        onValueChange={(v) => onChange(v === "" ? RESPONSAVEL_VAZIO : v === EXTERNO ? { tipo: "externo", nome: valor.tipo === "externo" ? valor.nome : "" } : { tipo: "usuario", id: Number(v), nome: pessoas?.find((p) => p.id === Number(v))?.nome ?? "" })}>
        <option value="">{obrigatorio ? "Escolha quem fez" : "Não informado"}</option>
        {ordenadas.map((pessoa) => <option key={pessoa.id} value={String(pessoa.id)}>{pessoa.id === eu ? `${pessoa.nome} (você)` : pessoa.nome}</option>)}
        {foraDaLista && <option value={String(valor.id)}>{valor.nome || "Pessoa escolhida"} (inativa)</option>}
        <option value={EXTERNO}>Pessoa de fora da fazenda…</option>
      </SelectCampo>}
    </CampoFormulario>
    {valor.tipo === "externo" && <CampoFormulario id={`${id}-externo`} rotulo="Nome de quem fez" obrigatorio ajuda="Veterinário, técnico ou prestador que não usa o sistema.">
      {(p) => <Input {...p} className={classeInput} required maxLength={160} autoFocus value={valor.nome} onChange={(e) => onChange({ tipo: "externo", nome: e.target.value })} />}
    </CampoFormulario>}
  </>;
}
