import { ContextoModaisFicha } from "@/components/ModalTerrano";
import { Dna } from "lucide-react";
import { type FormEvent, useContext, useId, useRef, useState } from "react";
import { criarMaterialGenetico, editarMaterialGenetico, RebanhoApiError } from "../api";
import type { MaterialGeneticoDTO, RefGenitorInput, TipoMaterialGenetico, TipoSemen } from "../types";
import { Button } from "@/financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "@/financeiro/PainelCadastro";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CampoGenitor, type ValorGenitor } from "../components/CampoGenitor";

const tiposMaterial = { SEMEN: "Sêmen", EMBRIAO: "Embrião" };
const tiposSemen = { NAO_INFORMADO: "Não informado", CONVENCIONAL: "Convencional", SEXADO_FEMEA: "Sexado para fêmea", SEXADO_MACHO: "Sexado para macho" };

function opcoes<T extends string>(rotulo: string, escolhas: Record<T, string>, valor: T, mudar: (v: T) => void) {
  const valores = Object.keys(escolhas) as T[];
  const maisDeDuasOpcoes = valores.length > 2;
  return <fieldset className="grid gap-2">
    <legend className="mb-1 text-sm font-medium">{rotulo}</legend>
    <ToggleGroup type="single" variant="outline" aria-label={rotulo} className={maisDeDuasOpcoes ? "grid w-full grid-cols-2 items-stretch gap-1.5 min-[600px]:grid-cols-4" : "w-full"}
      spacing={maisDeDuasOpcoes ? 1 : 0} value={valor}
      onValueChange={v => { if (Object.hasOwn(escolhas, v)) mudar(v as T); }}>
      {valores.map(v => <ToggleGroupItem key={v} value={v}
        className="h-auto min-h-10 flex-1 whitespace-normal data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{escolhas[v]}</ToggleGroupItem>)}
    </ToggleGroup>
  </fieldset>;
}

function referencia(v: ValorGenitor): RefGenitorInput | null {
  return v.tipo === "NENHUM" || !v.id ? null : { tipo: v.tipo, id: v.id };
}

export function FormMaterialGenetico({ material, tipoFixo, propriedadeId, sobreModal, onSalvo, onFechar }: {
  material: MaterialGeneticoDTO | null;
  tipoFixo?: TipoMaterialGenetico;
  propriedadeId?: number;
  sobreModal?: boolean;
  onSalvo: (material: MaterialGeneticoDTO) => Promise<void> | void;
  onFechar: () => void;
}) {
  const animal = useContext(ContextoModaisFicha);
  const formId = useId();
  const [tipo, setTipo] = useState<TipoMaterialGenetico>(material?.tipo ?? tipoFixo ?? "SEMEN");
  const [tipoSemen, setTipoSemen] = useState<TipoSemen | "NAO_INFORMADO">(material ? material.tipoSemen ?? "NAO_INFORMADO" : "CONVENCIONAL");
  const [touro, setTouro] = useState<ValorGenitor>(material?.touro ?? { tipo: "NENHUM" });
  const [doadora, setDoadora] = useState<ValorGenitor>(material?.doadora ?? { tipo: "NENHUM" });
  const [nome, setNome] = useState<string | null>(material?.nome ?? null);
  const [observacao, setObservacao] = useState(material?.observacao ?? "");
  const [erro, setErro] = useState("");
  const [campoErro, setCampoErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  const nomeGenitor = (v: ValorGenitor) => v.tipo === "NENHUM" ? "" : v.nome || (v.tipo === "ANIMAL" ? v.brinco : "");
  const genitores = [nomeGenitor(touro), tipo === "EMBRIAO" && nomeGenitor(doadora)].filter(Boolean).join(" × ");
  const sugestao = genitores ? [tiposMaterial[tipo], genitores, tipo === "SEMEN" && tipoSemen !== "NAO_INFORMADO" && tiposSemen[tipoSemen]].filter(Boolean).join(" · ") : "";
  const nomeMaterial = (nome ?? sugestao).trim();
  const escolhasAlteradas = tipo !== (material?.tipo ?? tipoFixo ?? "SEMEN")
    || tipoSemen !== (material ? material.tipoSemen ?? "NAO_INFORMADO" : "CONVENCIONAL")
    || referencia(touro)?.id !== material?.touro?.id
    || (tipo === "EMBRIAO" && referencia(doadora)?.id !== material?.doadora?.id);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (emCurso.current) return;
    if (nomeMaterial.length < 2) { setCampoErro("nome"); setErro("Informe o nome do material."); return; }
    emCurso.current = true;
    setSalvando(true);
    setErro("");
    try {
      const comum = { nome: nomeMaterial, tipoSemen: tipo === "SEMEN" ? (tipoSemen === "NAO_INFORMADO" ? null : tipoSemen) : undefined, observacao: observacao.trim() || null };
      const pai = referencia(touro);
      const mae = tipo === "EMBRIAO" ? referencia(doadora) : null;
      const salvo = material
        ? await editarMaterialGenetico(material.id, { ...comum, touro: material.touro ? undefined : pai ?? undefined, doadora: material.doadora ? undefined : mae ?? undefined })
        : await criarMaterialGenetico({ ...comum, tipo, touro: pai, doadora: mae }, propriedadeId);
      await onSalvo(salvo);
    } catch (e) {
      setCampoErro(e instanceof RebanhoApiError ? e.campo ?? "" : "");
      setErro(e instanceof Error ? e.message : String(e));
    } finally { emCurso.current = false; setSalvando(false); }
  }

  return <PainelCadastro icon={Dna} aberto camada={sobreModal ? "sobreDetalhe" : "padrao"} titulo={material ? `Editar ${material.nome}` : "Novo material genético"}
    bloqueado={salvando} alteracoesExternas={escolhasAlteradas} onFechar={onFechar} erroRodape={campoErro === "nome" ? null : erro || null}
    subtitulo={sobreModal && !material ? [animal, tiposMaterial[tipo], "Catálogo genético"].filter(Boolean).join(" · ") : undefined}
    rodape={fechar => <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" secondary disabled={salvando} onClick={fechar}>{sobreModal ? "Voltar à tentativa" : "Cancelar"}</Button>
      <Button type="submit" form={formId} disabled={salvando}>{material ? "Salvar" : "Salvar no catálogo"}</Button></div>}>
    <form id={formId} data-pec-formulario onSubmit={salvar} className="grid gap-4">
      {!tipoFixo && !material && opcoes("Tipo de material", tiposMaterial, tipo, setTipo)}
      {tipo === "SEMEN" && opcoes("Tipo de sêmen", tiposSemen, tipoSemen, setTipoSemen)}
      {!material?.touro && <CampoGenitor compacto idBase={formId} rotulo="Touro" sexo="M" valor={touro} onChange={setTouro} propriedadeId={propriedadeId} />}
      {tipo === "EMBRIAO" && !material?.doadora && <CampoGenitor compacto idBase={formId} rotulo="Doadora" sexo="F" valor={doadora} onChange={setDoadora} propriedadeId={propriedadeId} />}
      <CampoFormulario id={formId+"-nome"} rotulo="Nome do material genético" obrigatorio erro={campoErro === "nome" ? erro : undefined}>
        {p => <input {...p} className={classeInput} maxLength={120} value={nome ?? sugestao} onChange={e => setNome(e.target.value)} />}
      </CampoFormulario>
      <CampoFormulario id={formId+"-observacao"} rotulo="Observação">
        {p => <textarea {...p} maxLength={500} value={observacao} onChange={e => setObservacao(e.target.value)} className={classeInput} />}
      </CampoFormulario>
    </form>
  </PainelCadastro>;
}
