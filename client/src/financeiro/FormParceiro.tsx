import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { MultiSelect } from "@/components/MultiSelect";
import { Textarea } from "@/components/ui/textarea";
import { SelectCampo } from "./SelectCampo";
import { Input } from "@/components/ui/input";
import { FormEvent, useRef, useState } from "react";
import { ApiError, atualizarParceiro, criarParceiro, type Parceiro, type ParceiroPatch, type PapelParceiro } from "./novo-api";
import { CampoCep } from "./CampoCep";
import { CamposCadastro } from "./CamposCadastro";
import { PAPEIS_PARCEIRO, papeisDoParceiro, FORMAS_PAGAMENTO } from "./lib/parceiros";
import { Button, ErrorBox } from "./financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro, useErrosCadastro } from "./PainelCadastro";
import { formatarDocumento, somenteDigitos, validarDocumento, validarParceiro, type ErrosCampo } from "./lib/validacao";
import { Users } from "lucide-react";

const ENDERECO = [["cep", "CEP", 9], ["logradouro", "Logradouro", 160], ["numero", "Número", 20], ["complemento", "Complemento", 100], ["bairro", "Bairro", 100], ["cidade", "Cidade", 100], ["uf", "UF", 2], ["referencia", "Referência", 240]] as const;
const OPCOES_PAPEIS = (Object.keys(PAPEIS_PARCEIRO) as PapelParceiro[]).filter(papel => papel !== "FUNCIONARIO").map((value) => ({ value, label: PAPEIS_PARCEIRO[value] }));

export function useCadastroParceiro(parceiro: Parceiro | null, colaborador = false) {
  const [nome, setNome] = useState(parceiro?.nome ?? "");
  const [documento, setDocumento] = useState(formatarDocumento(parceiro?.documento));
  const papeisIniciais = parceiro ? papeisDoParceiro(parceiro) : [];
  const [papeis, setPapeis] = useState<PapelParceiro[]>(papeisIniciais);
  const [telefone, setTelefone] = useState(parceiro?.telefone ?? "");
  const [email, setEmail] = useState(parceiro?.email ?? "");
  const [erros, setErros] = useState<ErrosCampo>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const { formulario, mensagem } = useErrosCadastro(erros, erroGeral);
  const [extras, setExtras] = useState({ nomeFantasia: parceiro?.nomeFantasia ?? "", pessoaContato: parceiro?.pessoaContato ?? "", cep: parceiro?.cep ?? "", logradouro: parceiro?.logradouro ?? "", numero: parceiro?.numero ?? "", complemento: parceiro?.complemento ?? "", bairro: parceiro?.bairro ?? "", cidade: parceiro?.cidade ?? "", uf: parceiro?.uf ?? "", referencia: parceiro?.referencia ?? "", observacoes: parceiro?.observacoes ?? "" });
  const [exibirEndereco, setExibirEndereco] = useState(() => colaborador || ENDERECO.some(([campo]) => Boolean(parceiro?.[campo])));
  const [telefoneWhatsapp, setTelefoneWhatsapp] = useState(parceiro?.telefoneWhatsapp ?? false);
  const [formaPreferida, setFormaPreferida] = useState(parceiro?.formaPagamentoPreferida ?? "");
  const [condicaoPreferida, setCondicaoPreferida] = useState<"" | "A_VISTA" | "A_PRAZO">(parceiro?.condicaoPagamentoPreferida ?? "");
  const [intervalo, setIntervalo] = useState(parceiro?.intervaloPagamentoDias?.toString() ?? "");

  function validar() {
    const validacao = validarParceiro({ nome, documento, email });
    if (colaborador && telefoneWhatsapp && !telefone.trim()) validacao.telefone = "Informe o telefone do WhatsApp.";
    if (!colaborador && !papeis.some(papel => papel !== "FUNCIONARIO")) validacao.papeis = "Selecione pelo menos um papel";
    const dias = condicaoPreferida === "A_PRAZO" && intervalo.trim() !== "" ? Number(intervalo) : null;
    if (condicaoPreferida === "A_PRAZO" && ((dias == null && !parceiro?.prazosPagamento?.length) || (dias != null && (!/^\d+$/.test(intervalo) || !Number.isInteger(dias) || dias < 1 || dias > 3650)))) validacao.intervaloPagamentoDias = "Informe um intervalo inteiro entre 1 e 3650 dias";
    if (extras.cep && somenteDigitos(extras.cep).length !== 8) validacao.cep = "Informe um CEP com 8 dígitos";
    mostrarErros(validacao);
    setErroGeral(null);
    if (Object.keys(validacao).length) return;
    const texto = (v: string) => (v.trim() === "" ? null : v.trim());
    const doc = somenteDigitos(documento) || null;
    return { ...Object.fromEntries(Object.entries(extras).filter(([k]) => !colaborador || k !== "pessoaContato").map(([k, v]) => [k, texto(v)])), cep: somenteDigitos(extras.cep) || null, uf: texto(extras.uf)?.toUpperCase() ?? null, nome: nome.trim(), documento: doc, papeis, telefone: texto(telefone), email: texto(email), telefoneWhatsapp, formaPagamentoPreferida: formaPreferida || null, condicaoPagamentoPreferida: condicaoPreferida || null, intervaloPagamentoDias: dias };
  }

  function mostrarErros(errosCampo: ErrosCampo) {
    if (ENDERECO.some(([campo]) => Boolean(errosCampo[campo]))) setExibirEndereco(true);
    setErros(errosCampo);
  }

  const alteracoesExternas = ENDERECO.some(([campo]) => extras[campo] !== (parceiro?.[campo] ?? ""))
    || papeis.length !== papeisIniciais.length || papeis.some((papel) => !papeisIniciais.includes(papel));
  const identificacao = (
      <section className={colaborador ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
        {!colaborador && <h3 className="text-sm font-semibold text-ink">Identificação e papéis</h3>}
      <CampoFormulario id="parceiro-nome" rotulo={colaborador ? "Nome" : "Nome / razão social"} obrigatorio erro={erros.nome}>{(p) => <Input {...p} required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} className={classeInput} />}</CampoFormulario>
      <CampoFormulario id="parceiro-documento" rotulo="CPF/CNPJ" erro={erros.documento}>{(p) => <Input {...p} inputMode="numeric" value={documento} onChange={(e) => setDocumento(e.target.value)} onBlur={() => { if (!validarDocumento(documento)) setDocumento(formatarDocumento(documento)); }} placeholder="Opcional" className={classeInput} />}</CampoFormulario>
      {(somenteDigitos(documento).length === 14 || extras.nomeFantasia) && <CampoFormulario id="parceiro-fantasia" rotulo="Nome fantasia" erro={erros.nomeFantasia}>{(p) => <Input {...p} maxLength={120} value={extras.nomeFantasia} onChange={(e) => setExtras((s) => ({ ...s, nomeFantasia: e.target.value }))} className={classeInput} />}</CampoFormulario>}
      {!colaborador && <MultiSelect
        label="Papéis do parceiro"
        obrigatorio
        rotuloFormulario
        placeholder="Selecione pelo menos um papel"
        searchPlaceholder="Buscar papel…"
        ajuda="Para cadastrar um cliente, basta informar o nome e selecionar o papel Cliente."
        error={erros.papeis}
        contentClassName="z-[1300] min-w-0"
        options={OPCOES_PAPEIS}
        value={papeis.filter(papel => papel !== "FUNCIONARIO")}
        onValueChange={valores => setPapeis(papeisIniciais.includes("FUNCIONARIO") ? [...valores, "FUNCIONARIO"] : valores)}
      />}
      </section>
  );
  const complementos = <>
      <section className="grid gap-4 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-ink">Contato</h3>
      <div className={colaborador ? undefined : "grid gap-4 sm:grid-cols-2"}>
        {!colaborador && <CampoFormulario id="parceiro-contato" rotulo="Pessoa de contato" erro={erros.pessoaContato}>{(p) => <Input {...p} maxLength={120} value={extras.pessoaContato} onChange={(e) => setExtras((s) => ({ ...s, pessoaContato: e.target.value }))} className={classeInput} />}</CampoFormulario>}
        <CampoFormulario id="parceiro-email" rotulo="E-mail" erro={erros.email}>{(p) => <Input {...p} type="text" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Opcional" className={classeInput} />}</CampoFormulario>
      </div>
      <div role="group" aria-label="Telefone e WhatsApp">
        <CampoFormulario id="parceiro-telefone" rotulo="Telefone" erro={erros.telefone} acaoAoLado={
          <ConfirmacaoCiencia id="parceiro-whatsapp" checked={telefoneWhatsapp} onChange={setTelefoneWhatsapp} centralizado className="font-normal">
            Este telefone possui WhatsApp
          </ConfirmacaoCiencia>
        }>{(p) => <Input {...p} type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="Opcional" className={classeInput} />}</CampoFormulario>
      </div>
      </section>
      <section className="grid gap-4 border-t border-border pt-4">
        {colaborador ? <h3 className="text-sm font-semibold text-ink">Endereço</h3> : <div data-controle-de-exibicao>
          <ConfirmacaoCiencia id="parceiro-exibir-endereco" checked={exibirEndereco} onChange={setExibirEndereco} centralizado className="font-medium">
            Informar endereço
          </ConfirmacaoCiencia>
        </div>}
        {exibirEndereco && <div className="grid gap-4 sm:grid-cols-2">
          <CampoFormulario id="parceiro-cep" rotulo="CEP" erro={erros.cep}>{(p) => <CampoCep {...p} valor={extras.cep} onChange={(cep) => setExtras((s) => ({ ...s, cep }))} onEscolher={(sugestao) => setExtras((s) => ({ ...s, cep: sugestao.cep, ...(sugestao.logradouro && { logradouro: sugestao.logradouro }), ...(sugestao.bairro && { bairro: sugestao.bairro }), ...(sugestao.cidade && { cidade: sugestao.cidade }), ...(sugestao.uf && { uf: sugestao.uf }) }))} />}</CampoFormulario>
          <CamposCadastro className="contents" prefixo="parceiro" campos={ENDERECO.slice(1)} valores={extras} onChange={(k, v) => setExtras((s) => ({ ...s, [k]: v }))} erros={erros} />
        </div>}
      </section>
      <fieldset className="grid gap-3 border-t border-border pt-3"><legend className="font-medium">Preferências de pagamento</legend>

        <div className={condicaoPreferida === "A_PRAZO" ? "grid gap-3 sm:grid-cols-2" : undefined}>
          <CampoFormulario id="parceiro-condicao" rotulo="Condição sugerida" erro={erros.condicaoPagamentoPreferida}>{(p) => <SelectCampo {...p} value={condicaoPreferida} onValueChange={(valor) => setCondicaoPreferida(valor as typeof condicaoPreferida)} className={classeInput}><option value="">Sem preferência</option><option value="A_VISTA">À vista</option><option value="A_PRAZO">A prazo</option></SelectCampo>}</CampoFormulario>
          {condicaoPreferida === "A_PRAZO" && <CampoFormulario id="parceiro-intervalo" rotulo="Intervalo em dias" erro={erros.intervaloPagamentoDias}>{(p) => <Input {...p} inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} placeholder="Ex.: 30" className={classeInput} />}</CampoFormulario>}
        </div>
        <CampoFormulario id="parceiro-forma" rotulo="Forma de pagamento sugerida" erro={erros.formaPagamentoPreferida}>{(p) => <SelectCampo {...p} value={formaPreferida} onValueChange={(valor) => setFormaPreferida(valor)} className={classeInput}><option value="">Sem preferência</option>{Object.entries(FORMAS_PAGAMENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectCampo>}</CampoFormulario>
      </fieldset>
      <CampoFormulario id="parceiro-observacoes" rotulo="Observações" erro={erros.observacoes}>{(p) => <Textarea {...p} maxLength={1000} value={extras.observacoes} onChange={(e) => setExtras((s) => ({ ...s, observacoes: e.target.value }))} className={classeInput} />}</CampoFormulario>
  </>;
  return { identificacao, complementos, validar, formulario, mensagem, erroGeral, setErroGeral, mostrarErros, alteracoesExternas };
}

/* `parceiro === null` é criação. Documento vai ao servidor só em dígitos. */
export function FormParceiro({ parceiro, aberto, onSalvo, onFechar }: { parceiro: Parceiro | null; aberto: boolean; onSalvo: () => Promise<void> | void; onFechar: () => void }) {
  const { identificacao, complementos, validar, formulario, mensagem, erroGeral, setErroGeral, mostrarErros, alteracoesExternas } = useCadastroParceiro(parceiro);
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (emCurso.current) return;
    const dados = validar();
    if (!dados) return;
    emCurso.current = true; setSalvando(true);
    try {
      if (!parceiro) {
        await criarParceiro(dados);
      } else {
        const anterior = { ...parceiro, papeis: papeisDoParceiro(parceiro), telefoneWhatsapp: parceiro.telefoneWhatsapp ?? false, prazosPagamento: parceiro.prazosPagamento ?? [] };
        const patch: ParceiroPatch = Object.fromEntries(Object.entries(dados).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(anterior[k as keyof typeof anterior] ?? null)));
        if (Object.keys(patch).length) await atualizarParceiro(parceiro.id, patch);
      }
      await onSalvo();
    } catch (e) {
      if (e instanceof ApiError && e.campo) mostrarErros({ [e.campo]: e.message });
      else setErroGeral(e instanceof Error ? e.message : String(e));
    } finally { emCurso.current = false; setSalvando(false); }
  };

  const formId = "form-parceiro";
  return <PainelCadastro alteracoesExternas={alteracoesExternas} erroRodape={mensagem} icon={Users} bloqueado={salvando} aberto={aberto} titulo={parceiro ? `Editar ${parceiro.nome}` : "Novo parceiro"} onFechar={() => { if (!emCurso.current) onFechar(); }}
    rodape={<><Button type="submit" form={formId} disabled={salvando} carregando={salvando}>{salvando ? "Salvando…" : parceiro ? "Salvar parceiro" : "Criar parceiro"}</Button></>}>
    <form ref={formulario} id={formId} onSubmit={submeter} noValidate className="cadastro-grid grid grid-cols-1 gap-5">
      <ErrorBox erro={erroGeral} />
      {identificacao}
      {complementos}
    </form>
  </PainelCadastro>;
}
