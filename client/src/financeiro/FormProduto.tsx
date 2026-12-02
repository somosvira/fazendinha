import "./form-produto.css";
import { podeAcessarArea } from "../estoque/navegacao";
import { AjudaCampo } from "@/components/Dica";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SeletorMaterialCatalogo } from "@/pecuaria/rebanho/components/SeletorMaterialCatalogo";
import { SelectCampo } from "./SelectCampo";
import { Input } from "@/components/ui/input";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, criarProduto, editarProduto, listarCategorias, listarCentrosCusto, listarFornecedores, listarTiposAplicacaoSanitarios, type Categoria, type CentroCusto, type Parceiro, type ProdutoDTO as Produto, type ProdutoInput } from "../estoque/api";
import { Button, ErrorBox } from "./financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "./PainelCadastro";
import { papeisDoParceiro } from "./lib/parceiros";
import { MultiSelect, type MultiSelectOption } from "@/components/MultiSelect";
import { UNIDADES_ORDENADAS, rotuloUnidadeCompleto, type UnidadeMedida } from "../lib/unidades";
import { PartidasProduto } from "../estoque/PartidasProduto";
import { SelectBuscavel } from "../components/SelectBuscavel";
import { SeletorCatalogoProduto } from '../estoque/CatalogosProdutos';
import { LinkInterno } from '../components/LinkInterno';
import { Package } from "lucide-react";

const TIPOS = [{ campo: "usoGenetico", nome: "Genético" }, { campo: "usoSanitario", nome: "Sanitário" }, { campo: "usoNutricional", nome: "Nutricional" }] as const;

type EscolhaCarencia = "" | "SEM" | "COM" | "DESCONHECIDA";
function escolhaInicialCarencia(horas: number | null | undefined, legado: boolean): EscolhaCarencia {
  return horas == null ? (legado ? "DESCONHECIDA" : "") : horas === 0 ? "SEM" : "COM";
}

function CampoCarenciaProduto({ destino, escolha, prazo, permiteDesconhecida, erro, onEscolha, onPrazo }: {
  destino: "leite" | "carne"; escolha: EscolhaCarencia; prazo: string; permiteDesconhecida: boolean; erro?: string;
  onEscolha: (escolha: EscolhaCarencia) => void; onPrazo: (prazo: string) => void;
}) {
  const id = `produto-carencia-${destino}`;
  return <div role="group" aria-label={`Carência de ${destino}`} className="produto-carencia-linha">
    <span className="produto-carencia-destino text-sm font-semibold">{destino === "leite" ? "Leite" : "Carne"}{!permiteDesconhecida && <span aria-hidden="true"> *</span>}</span>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {([
        ["SEM", "Sem carência (0 horas)", `Sem carência de ${destino} (0 horas)`],
        ["COM", "Com carência", `Com carência de ${destino}`],
        ...(permiteDesconhecida ? [["DESCONHECIDA", "Não informado (legado)", `Não informado para ${destino} (legado)`]] : []),
      ] as [EscolhaCarencia, string, string][]).map(([valor, texto, acessivel]) => <label key={valor} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
        <input type="radio" name={id} value={valor} checked={escolha === valor} onChange={() => onEscolha(valor)} aria-label={acessivel}
          required={!permiteDesconhecida} aria-invalid={!!erro && escolha !== "COM"} aria-describedby={erro ? `${id}-erro` : undefined}
          className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />{texto}
      </label>)}
    </div>
    {escolha === "COM" ? <CampoFormulario id={id} rotulo={`Prazo de ${destino} (horas)`} obrigatorio erro={erro}>{(p) => <Input {...p} type="number" min="1" step="1" value={prazo} onChange={(e) => onPrazo(e.target.value)} className={classeInput} />}</CampoFormulario>
      : erro && <p id={`${id}-erro`} role="alert" className="text-xs text-destructive">{erro}</p>}
  </div>;
}

export type CampoHerdavel = "nome" | "apresentacao" | "fabricante" | "classificacaoTecnica";
const ROTULO_CAMPO: Record<CampoHerdavel, string> = { nome: "nome", apresentacao: "apresentação", fabricante: "fabricante", classificacaoTecnica: "classificação técnica" };

/** Origem de um campo herdável de produto adotado (docs/produtos.md, Herança): "Do catálogo" ou "Alterado pela fazenda" + Restaurar. */
export function OrigemCampo({ campo, origem, ocupado, somenteLeitura, onRestaurar }: { campo: CampoHerdavel; origem: "catalogo" | "fazenda"; ocupado: boolean; somenteLeitura: boolean; onRestaurar: (campo: CampoHerdavel) => void }) {
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3" data-origem={origem}>
    <span>{origem === "catalogo" ? "Do catálogo" : "Alterado pela fazenda"}</span>
    {origem === "fazenda" && !somenteLeitura && <button type="button" disabled={ocupado} onClick={() => onRestaurar(campo)} aria-label={`Restaurar ${ROTULO_CAMPO[campo]} do catálogo`} className="min-h-8 rounded-md px-1 font-medium text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60">Restaurar</button>}
  </p>;
}

/* `parceiros`/`categorias`/`centros` são opcionais: quando quem abre o painel já
 * tem essas listas em mãos (ex.: `ConfiguracoesFinanceiras`), passa-as direto;
 * caso contrário (cadastro rápido a partir do estoque), o formulário
 * carrega sozinho de `estoque/api.ts` — mesmas rotas liberadas às três áreas
 * (pecuária/financeiro). */
const buscarTiposAplicacao = ({ busca, selecionadoId }: { busca: string; selecionadoId?: string }) => listarTiposAplicacaoSanitarios({ pagina: 1, busca, selecionadoId });

export function FormProduto({ produto, parceiros: parceirosProp, categorias: categoriasProp, centros: centrosProp, onSalvo, onRestaurado, onFechar, somenteLeitura = false }: {
  produto: Produto | null; parceiros?: Parceiro[]; categorias?: Categoria[]; centros?: CentroCusto[];
  onSalvo: (salvo: Produto) => Promise<void> | void; /** Depois de restaurar um campo herdado do catálogo (o painel continua aberto). */ onRestaurado?: (produto: Produto) => void; onFechar: () => void; somenteLeitura?: boolean;
}) {
  const precisaCarregar = parceirosProp == null || categoriasProp == null || centrosProp == null;
  const [carregando, setCarregando] = useState(precisaCarregar);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [parceirosCarregados, setParceirosCarregados] = useState<Parceiro[]>([]);
  const [categoriasCarregadas, setCategoriasCarregadas] = useState<Categoria[]>([]);
  const [centrosCarregados, setCentrosCarregados] = useState<CentroCusto[]>([]);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (precisaCarregar) {
      setCarregando(true); setErroCarga(null);
      Promise.all([listarFornecedores(), listarCategorias(true), listarCentrosCusto(true)])
        .then(([fornecedores, cats, centrosCusto]) => {
          if (!alive.current) return;
          setParceirosCarregados(fornecedores); setCategoriasCarregadas(cats); setCentrosCarregados(centrosCusto);
        })
        .catch((e) => { if (alive.current) setErroCarga(e instanceof Error ? e.message : String(e)); })
        .finally(() => { if (alive.current) setCarregando(false); });
    }
    return () => { alive.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precisaCarregar]);

  const parceiros = parceirosProp ?? parceirosCarregados;
  const categorias = categoriasProp ?? categoriasCarregadas;
  const centros = centrosProp ?? centrosCarregados;

  const [materialId, setMaterialId] = useState(produto?.materialGeneticoId ?? "");
  const [codigoReferencia, setCodigoReferencia] = useState(produto?.codigoReferencia ?? '');
  const [apresentacao, setApresentacao] = useState(produto?.apresentacao ?? '');
  const [observacao, setObservacao] = useState(produto?.observacao ?? '');
  const [conservacao, setConservacao] = useState(produto?.conservacao ?? '');
  const [fabricanteId, setFabricanteId] = useState(produto?.fabricanteId ?? produto?.fabricante?.id ?? '');
  const [classificacaoTecnicaId, setClassificacaoTecnicaId] = useState(produto?.classificacaoTecnicaId ?? produto?.classificacaoTecnica?.id ?? '');
  const [catalogoAlterado, setCatalogoAlterado] = useState(false);
  // Produto adotado do catálogo: origem de cada campo herdável e o valor efetivo recebido (sem alteração, a herança é preservada ao salvar).
  const adotado = !!produto?.produtoCatalogoId;
  const [origem, setOrigem] = useState<Record<CampoHerdavel, "catalogo" | "fazenda">>(() => ({ nome: "fazenda", apresentacao: "fazenda", fabricante: "fazenda", classificacaoTecnica: "fazenda", ...produto?.origemCampos }));
  const [efetivosBase, setEfetivosBase] = useState(() => ({ apresentacao: produto?.apresentacao ?? '', fabricanteId: produto?.fabricanteId ?? produto?.fabricante?.id ?? '', classificacaoTecnicaId: produto?.classificacaoTecnicaId ?? produto?.classificacaoTecnica?.id ?? '' }));
  const [restaurando, setRestaurando] = useState(false);
  const [nome, setNome] = useState(produto?.nome ?? "");
  const [unidade, setUnidade] = useState<UnidadeMedida>(produto?.unidade ?? "UN");
  const [minimo, setMinimo] = useState(produto?.minimoEstoque ?? "");
  const [categoriaId, setCategoriaId] = useState(produto?.categoriaId ? produto.categoriaId : "");
  const [leite, setLeite] = useState(produto?.perfilSanitario?.carenciaLeiteHoras?.toString() ?? "");
  const [carne, setCarne] = useState(produto?.perfilSanitario?.carenciaCarneHoras?.toString() ?? "");
  const legadoLeiteDesconhecido = !!produto?.usoSanitario && produto.perfilSanitario?.carenciaLeiteHoras == null;
  const legadoCarneDesconhecido = !!produto?.usoSanitario && produto.perfilSanitario?.carenciaCarneHoras == null;
  const [escolhaLeite, setEscolhaLeite] = useState<EscolhaCarencia>(() => escolhaInicialCarencia(produto?.perfilSanitario?.carenciaLeiteHoras, legadoLeiteDesconhecido));
  const [escolhaCarne, setEscolhaCarne] = useState<EscolhaCarencia>(() => escolhaInicialCarencia(produto?.perfilSanitario?.carenciaCarneHoras, legadoCarneDesconhecido));
  const [via, setVia] = useState(produto?.perfilSanitario?.viaPadrao ?? "");
  const [orientacaoUso, setOrientacaoUso] = useState(produto?.perfilSanitario?.orientacaoUso ?? "");
  const [tipoAplicacaoId, setTipoAplicacaoId] = useState(produto?.perfilSanitario?.tipoAplicacaoId ?? "");
  const [materiaSeca, setMateriaSeca] = useState(produto?.perfilNutricional?.materiaSecaPercentual ?? "");
  const podeVerGenetica = podeAcessarArea("pecuaria");
  const [usos, setUsos] = useState({ usoGenetico: produto?.usoGenetico ?? false, usoSanitario: produto?.usoSanitario ?? false, usoNutricional: produto?.usoNutricional ?? false });
  const [rastrearPartidas, setRastrearPartidas] = useState(produto?.rastrearPartidas ?? false);
  const [centroCustoIds, setCentroCustoIds] = useState<string[]>(() => produto?.centroCustoIds ?? []);
  const [fornecedorIds, setFornecedorIds] = useState<string[]>(() => produto?.fornecedores?.map((f) => f.id) ?? []);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  // Só ativos entram como opção nova; os já vinculados continuam visíveis (desabilitados
  // e rotulados) para o usuário enxergar e poder remover o vínculo.
  const opcoesFornecedores: MultiSelectOption<string>[] = parceiros
    .filter((p) => papeisDoParceiro(p).includes("FORNECEDOR") && (p.ativo || fornecedorIds.includes(p.id)))
    .map((p) => ({ value: p.id, label: p.ativo ? p.nome : `${p.nome} (inativo)`, disabled: !p.ativo }));
  const opcoesCentros: MultiSelectOption<string>[] = centros
    .filter((c) => c.ativo !== false || centroCustoIds.includes(c.id))
    .map((c) => ({ value: c.id, label: c.ativo === false ? `${c.nome} (inativo)` : c.nome, disabled: c.ativo === false }));

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (somenteLeitura) return;
    const novosErros: Record<string, string> = {};
    if (nome.trim().length < 2) novosErros.nome = "Informe um nome com pelo menos 2 caracteres";
    if (minimo && Number(minimo) < 0) novosErros.minimoEstoque = "O estoque mínimo não pode ser negativo";
    if (!categoriaId) novosErros.categoriaId = "Produto precisa de uma categoria";
    if (usos.usoGenetico && (!produto?.usoGenetico || produto?.materialGeneticoId) && !materialId) novosErros.materialGeneticoId = "Selecione o material genético.";
    const ms = materiaSeca.trim().replace(",", ".");
    if (usos.usoNutricional && ms && (!/^\d+(\.\d{1,2})?$/.test(ms) || Number(ms) < 0 || Number(ms) > 100)) novosErros.materiaSecaPercentual = "Informe a matéria seca entre 0% e 100%.";
    if (usos.usoSanitario) for (const [campo, destino, escolha, valor, permiteDesconhecida] of [
      ["carenciaLeiteHoras", "leite", escolhaLeite, leite, legadoLeiteDesconhecido],
      ["carenciaCarneHoras", "carne", escolhaCarne, carne, legadoCarneDesconhecido],
    ] as const) {
      if (!escolha || (escolha === "DESCONHECIDA" && !permiteDesconhecida)) novosErros[campo] = `Escolha a carência de ${destino}.`;
      else if (escolha === "COM" && (!valor.trim() || !Number.isInteger(Number(valor)) || Number(valor) <= 0)) novosErros[campo] = `Informe um prazo de ${destino} em horas inteiras, maior que zero.`;
    }
    if (usos.usoSanitario && orientacaoUso.trim().length > 2000) novosErros.orientacaoUso = "Informe uma orientação com até 2.000 caracteres.";
    setErros(novosErros); if (Object.keys(novosErros).length || emCurso.current) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('#form-produto-financeiro [aria-invalid="true"]')?.focus()); return;
    }
    const dados: ProdutoInput = {
      nome: nome.trim(), unidade,
      codigoReferencia: codigoReferencia.trim() || null,
      observacao: observacao.trim() || null, conservacao: conservacao.trim() || null,
      // Campo herdado e não alterado fica fora do envio: gravá-lo copiaria o valor do catálogo e encerraria a herança.
      ...(adotado && origem.apresentacao === "catalogo" && apresentacao === efetivosBase.apresentacao ? {} : { apresentacao: apresentacao.trim() || null }),
      ...(adotado && origem.fabricante === "catalogo" && fabricanteId === efetivosBase.fabricanteId ? {} : { fabricanteId: fabricanteId || null }),
      ...(adotado && origem.classificacaoTecnica === "catalogo" && classificacaoTecnicaId === efetivosBase.classificacaoTecnicaId ? {} : { classificacaoTecnicaId: classificacaoTecnicaId || null }),
      minimoEstoque: minimo === "" ? null : Number(minimo), categoriaId,
      centroCustoIds, fornecedorIds,
      ...usos,
      ...(podeVerGenetica && usos.usoGenetico && materialId ? { materialGeneticoId: materialId } : {}),
      ...(podeVerGenetica && !usos.usoGenetico && produto?.materialGeneticoId ? { materialGeneticoId: null } : {}),
      ...(!produto ? { rastrearPartidas } : {}),
      ...(usos.usoSanitario ? { perfilSanitario: { carenciaLeiteHoras: escolhaLeite === "SEM" ? 0 : escolhaLeite === "COM" ? Number(leite) : null, carenciaCarneHoras: escolhaCarne === "SEM" ? 0 : escolhaCarne === "COM" ? Number(carne) : null, viaPadrao: via || null, orientacaoUso: orientacaoUso.trim() || null, tipoAplicacaoId: tipoAplicacaoId || null } } : {}),
      ...(usos.usoNutricional ? { perfilNutricional: { materiaSecaPercentual: ms === "" ? null : Number(ms) } } : {}),
    };
    emCurso.current = true; setSalvando(true); setErroGeral("");
    try {
      const salvo = produto ? await editarProduto(produto.id, dados) : await criarProduto(dados);
      await onSalvo(salvo);
    } catch (erro) {
      if (erro instanceof ApiError && erro.campo) { setErros({ [erro.campo.split(".").at(-1)!]: erro.message }); requestAnimationFrame(() => document.querySelector<HTMLElement>('#form-produto-financeiro [aria-invalid="true"]')?.focus()); }
      else setErroGeral(erro instanceof Error ? erro.message : String(erro));
    } finally { emCurso.current = false; setSalvando(false); }
  };

  /** Restaurar grava `null` (ou `restaurarNome`) na hora; o painel continua aberto com o valor do catálogo. */
  const restaurar = async (campo: CampoHerdavel) => {
    if (!produto || restaurando || emCurso.current) return;
    setRestaurando(true); setErroGeral("");
    try {
      const salvo = await editarProduto(produto.id, campo === "nome" ? { restaurarNome: true } : campo === "apresentacao" ? { apresentacao: null } : campo === "fabricante" ? { fabricanteId: null } : { classificacaoTecnicaId: null });
      setOrigem({ nome: "fazenda", apresentacao: "fazenda", fabricante: "fazenda", classificacaoTecnica: "fazenda", ...salvo.origemCampos });
      const efetivos = { apresentacao: salvo.apresentacao ?? '', fabricanteId: salvo.fabricanteId ?? salvo.fabricante?.id ?? '', classificacaoTecnicaId: salvo.classificacaoTecnicaId ?? salvo.classificacaoTecnica?.id ?? '' };
      setEfetivosBase(efetivos);
      if (campo === "nome") setNome(salvo.nome);
      if (campo === "apresentacao") setApresentacao(efetivos.apresentacao);
      if (campo === "fabricante") setFabricanteId(efetivos.fabricanteId);
      if (campo === "classificacaoTecnica") setClassificacaoTecnicaId(efetivos.classificacaoTecnicaId);
      onRestaurado?.(salvo);
    } catch (erro) { setErroGeral(erro instanceof Error ? erro.message : String(erro)); }
    finally { setRestaurando(false); }
  };
  const marca = (campo: CampoHerdavel) => adotado ? <OrigemCampo campo={campo} origem={origem[campo]} ocupado={restaurando || salvando} somenteLeitura={somenteLeitura} onRestaurar={restaurar} /> : null;

  const formId = "form-produto-financeiro";
  return <PainelCadastro icon={Package} alteracoesExternas={catalogoAlterado || materialId !== (produto?.materialGeneticoId ?? "") || JSON.stringify(centroCustoIds) !== JSON.stringify(produto?.centroCustoIds ?? []) || JSON.stringify(fornecedorIds) !== JSON.stringify(produto?.fornecedores?.map(f => f.id) ?? [])} bloqueado={salvando} aberto titulo={produto ? `${somenteLeitura ? "Consultar" : "Editar"} ${produto.nome}` : "Novo produto"} onFechar={() => { if (!emCurso.current) onFechar(); }}
    rodape={<><Button secondary onClick={onFechar} disabled={salvando}>{somenteLeitura ? "Fechar" : "Cancelar"}</Button>{!somenteLeitura && <Button type="submit" form={formId} disabled={salvando || carregando} carregando={salvando}>{salvando ? "Salvando…" : produto ? "Salvar produto" : "Criar produto"}</Button>}</>}>
    <form id={formId} onSubmit={submeter} className="grid gap-5" noValidate>
      <fieldset disabled={somenteLeitura} className="cadastro-grid grid min-w-0 gap-3 sm:grid-cols-2">

      <ErrorBox erro={erroGeral || null} />
      {erroCarga && <ErrorBox erro={`Não foi possível carregar fornecedores/categorias/centros de custo: ${erroCarga}`} />}
      {carregando && <p className="text-sm text-ink-3">Carregando fornecedores, categorias e centros de custo…</p>}
      <section className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
        <h3 className="text-sm font-semibold text-ink sm:col-span-2">Identificação comercial</h3>
      <div className="grid content-start gap-1"><CampoFormulario id="produto-nome" rotulo="Nome do produto" obrigatorio erro={erros.nome}>{(p) => <Input {...p} maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Ração 22%" className={classeInput} />}</CampoFormulario>{marca("nome")}</div>
      <CampoFormulario id="produto-categoria" rotulo="Categoria" obrigatorio erro={erros.categoriaId}>{(p) => <SelectCampo {...p} value={categoriaId} onValueChange={(valor) => setCategoriaId(valor)} className={classeInput}><option value="">Selecione</option>{categorias.filter((c) => c.ativo || c.id === produto?.categoriaId).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.ativo ? "" : " (inativa)"}</option>)}</SelectCampo>}</CampoFormulario>
      <CampoFormulario id="produto-codigo" rotulo="Código de referência">{p => <Input {...p} maxLength={80} value={codigoReferencia} onChange={e => setCodigoReferencia(e.target.value)} className={classeInput} />}</CampoFormulario>
      <div className="grid content-start gap-1"><CampoFormulario id="produto-apresentacao" rotulo="Apresentação">{p => <Input {...p} maxLength={200} value={apresentacao} onChange={e => setApresentacao(e.target.value)} placeholder="Ex.: frasco de 500 mL" className={classeInput} />}</CampoFormulario>{marca("apresentacao")}</div>
      <div className="grid content-start gap-1"><SeletorCatalogoProduto tipo="fabricantes" rotulo="Fabricante" valor={fabricanteId} onChange={id => { setFabricanteId(id); setCatalogoAlterado(true); }} somenteLeitura={somenteLeitura} />{marca("fabricante")}</div>
      <div className="grid content-start gap-1"><SeletorCatalogoProduto tipo="classificacoes-tecnicas" rotulo="Classificação técnica" valor={classificacaoTecnicaId} onChange={id => { setClassificacaoTecnicaId(id); setCatalogoAlterado(true); }} somenteLeitura={somenteLeitura} />{marca("classificacaoTecnica")}</div>
      {adotado && <section aria-labelledby="produto-principios" className="grid gap-1 text-sm sm:col-span-2"><h4 id="produto-principios" className="font-medium">Princípios ativos</h4>{produto?.principiosAtivos?.length ? <ul className="flex flex-wrap gap-2">{produto.principiosAtivos.map(pa => <li key={pa.id} className="rounded-md border border-border bg-muted px-2 py-1 text-xs">{pa.nome}</li>)}</ul> : <p className="text-ink-3">Nenhum princípio ativo informado no catálogo.</p>}<p className="text-xs text-ink-3">Do catálogo; a fazenda não edita.</p></section>}
      <CampoFormulario id="produto-observacao" rotulo="Observações do produto">{p => <textarea {...p} maxLength={2000} value={observacao} onChange={e => setObservacao(e.target.value)} className={classeInput} />}</CampoFormulario>
      </section>
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-1 text-sm font-semibold">Tipos de uso</legend>
        <ToggleGroup type="multiple" variant="outline" aria-label="Tipos de uso" className="w-full"
          value={TIPOS.filter(t => usos[t.campo]).map(t => t.campo)} disabled={somenteLeitura}
          onValueChange={escolhas => setUsos({ usoGenetico: escolhas.includes("usoGenetico"),
            usoSanitario: escolhas.includes("usoSanitario"), usoNutricional: escolhas.includes("usoNutricional") })}>
          {TIPOS.map(t => <ToggleGroupItem key={t.campo} aria-label={t.nome} disabled={somenteLeitura || (t.campo === "usoGenetico" && !podeVerGenetica)} value={t.campo} className="min-h-10 flex-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{t.nome}</ToggleGroupItem>)}
        </ToggleGroup>
        {TIPOS.filter(t => erros[t.campo]).map(t => <p key={t.campo} role="alert">{erros[t.campo]}</p>)}
      </fieldset>
      {usos.usoGenetico && podeVerGenetica && <div className="sm:col-span-2">
        <SeletorMaterialCatalogo valor={materialId} onChange={setMaterialId} somenteLeitura={somenteLeitura} erro={erros.materialGeneticoId} />
        {produto?.materialGeneticoId && <LinkInterno href={`/pecuaria/rebanho/cadastros?aba=material-genetico&material=${encodeURIComponent(produto.materialGeneticoId)}`} area="pecuaria">Consultar material genético</LinkInterno>}
      </div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoFormulario id="produto-unidade" rotulo="Unidade" obrigatorio ajuda="Unidade em que o produto é comprado e baixado. Não pode mudar depois que houver movimento." erro={erros.unidade}>{(p) => <SelectCampo {...p} value={unidade} onValueChange={(valor) => setUnidade(valor as UnidadeMedida)} className={classeInput}>{UNIDADES_ORDENADAS.map((u) => <option key={u} value={u}>{rotuloUnidadeCompleto(u)}</option>)}</SelectCampo>}</CampoFormulario>
        <CampoFormulario id="produto-minimo" rotulo="Estoque mínimo" ajuda="Abaixo dessa quantidade o produto aparece com alerta na tela de Estoque." erro={erros.minimoEstoque}>{(p) => <Input {...p} type="number" min="0" step="0.01" value={minimo} onChange={(e) => setMinimo(e.target.value)} className={classeInput} />}</CampoFormulario>
      </div>
      {usos.usoSanitario && <fieldset className="grid gap-4 rounded-lg border border-border p-3 sm:col-span-2">
        <legend className="px-1 text-sm font-semibold">Perfil sanitário — sugestões para revisão</legend>
        <div className="grid gap-3">
          <CampoCarenciaProduto destino="leite" escolha={escolhaLeite} prazo={leite} permiteDesconhecida={legadoLeiteDesconhecido} erro={erros.carenciaLeiteHoras} onEscolha={setEscolhaLeite} onPrazo={setLeite} />
          <CampoCarenciaProduto destino="carne" escolha={escolhaCarne} prazo={carne} permiteDesconhecida={legadoCarneDesconhecido} erro={erros.carenciaCarneHoras} onEscolha={setEscolhaCarne} onPrazo={setCarne} />
        </div>
        <CampoFormulario id="produto-via" rotulo="Via de aplicação sugerida" erro={erros.viaPadrao}>{(p) => <Input {...p} maxLength={80} value={via} onChange={(e) => setVia(e.target.value)} className={classeInput} />}</CampoFormulario>
        <SelectBuscavel rotulo="Tipo de aplicação padrão (opcional)" valor={tipoAplicacaoId} onChange={setTipoAplicacaoId} buscar={buscarTiposAplicacao} erroCampo={erros.tipoAplicacaoId} />

        <CampoFormulario id="produto-orientacao" rotulo="Orientação de uso (opcional)" erro={erros.orientacaoUso}>{(p) => <textarea {...p} maxLength={2000} value={orientacaoUso} onChange={e => setOrientacaoUso(e.target.value)} className={classeInput} />}</CampoFormulario>
      </fieldset>}
      {usos.usoNutricional && <CampoFormulario id="produto-ms" rotulo="Matéria seca (%)" erro={erros.materiaSecaPercentual}>{(p) => <Input {...p} type="text" inputMode="decimal" value={materiaSeca} onChange={(e) => setMateriaSeca(e.target.value)} className={classeInput} />}</CampoFormulario>}
      <CampoFormulario id="produto-conservacao" rotulo="Conservação e armazenamento">{p => <textarea {...p} maxLength={1000} value={conservacao} onChange={e => setConservacao(e.target.value)} className={classeInput} />}</CampoFormulario>
      {produto ? <PartidasProduto configuracao produtoId={produto.id} rastreado={rastrearPartidas} onMudou={() => setRastrearPartidas(true)} /> : <CampoFormulario id="produto-rastrear" rotulo="Controlar lotes por validade" ajuda="Entradas e saídas identificam o lote e a validade do produto. Depois de ativado, o controle não pode ser desligado.">{(p) => <SelectCampo {...p} pesquisavel={false} value={rastrearPartidas ? "SIM" : "NAO"} onValueChange={v => setRastrearPartidas(v === "SIM")} className={classeInput}><option value="NAO">Não</option><option value="SIM">Sim</option></SelectCampo>}</CampoFormulario>}
      <MultiSelect
        label="Centros de custo"
        placeholder="Nenhum centro de custo"
        searchPlaceholder="Buscar centro de custo…"
        emptyText="Nenhum centro de custo cadastrado."
        ajuda="Onde este produto costuma ser usado. Com um só centro, as operações e as baixas de estoque o preenchem sozinhas."
        error={erros.centroCustoIds}
        contentClassName="z-[1200]"
        options={opcoesCentros}
        value={centroCustoIds}
        onValueChange={setCentroCustoIds}
      />
      <MultiSelect
        label="Fornecedores do produto"
        placeholder="Nenhum fornecedor"
        searchPlaceholder="Buscar fornecedor…"
        emptyText="Nenhum parceiro com papel de fornecedor."
       
        error={erros.fornecedorIds}
        contentClassName="z-[1200]"
        options={opcoesFornecedores}
        value={fornecedorIds}
        onValueChange={setFornecedorIds}
      />
      </fieldset>
    </form>
  </PainelCadastro>;
}
