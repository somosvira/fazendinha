import "./form-produto.css";
import { podeAcessarArea } from "../estoque/navegacao";
import { apresentacaoProduto } from "../estoque/embalagem";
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
import { UNIDADES_ORDENADAS, rotuloUnidade, rotuloUnidadeCompleto, type UnidadeMedida } from "../lib/unidades";
import { AJUDA_RASTREIO, PartidasProduto } from "../estoque/PartidasProduto";
import { SelectBuscavel } from "../components/SelectBuscavel";
import { SeletorProdutoCatalogo, type ProdutoEscolhido } from "../estoque/SeletorProdutoCatalogo";
import { SeletorCatalogoProduto } from '../estoque/CatalogosProdutos';
import { LinkInterno } from '../components/LinkInterno';
import { Package } from "lucide-react";
import { ConfirmacaoCiencia } from "../components/ConfirmacaoCiencia";
import { equivalenciaProduto, fatorEmbalagem } from "../estoque/unidadesProduto";

const TIPOS = [{ value: "usoGenetico", label: "Genético" }, { value: "usoSanitario", label: "Sanitário" }, { value: "usoNutricional", label: "Nutricional" }] as const;
const AJUDA_REFERENCIA = "Selecione uma referência para preencher a identificação comercial ou deixe o campo vazio para cadastrar manualmente. Categoria, unidade, usos e demais complementos pertencem à fazenda.";

// Multiplica decimais sem introduzir resíduos binários nos limites enviados à API.
function multiplicarDecimais(a: string, b: string): string {
  if (!/^\d+(?:\.\d+)?$/.test(a) || !/^\d+(?:\.\d+)?$/.test(b)) return a;
  const [ai, ad = ""] = a.split(".");
  const [bi, bd = ""] = b.split(".");
  const casas = ad.length + bd.length;
  const digitos = (BigInt(ai + ad) * BigInt(bi + bd)).toString().padStart(casas + 1, "0");
  return casas ? `${digitos.slice(0, -casas)}.${digitos.slice(-casas)}` : digitos;
}

// Só apresenta embalagens quando a divisão tem representação decimal exata.
function dividirDecimalExato(valor: string, fator: string): string | null {
  if (!/^\d+(?:\.\d+)?$/.test(valor) || !/^\d+(?:\.\d+)?$/.test(fator)) return null;
  const [vi, vd = ""] = valor.split(".");
  const [fi, fd = ""] = fator.split(".");
  let numerador = BigInt(vi + vd) * 10n ** BigInt(fd.length);
  const denominador = BigInt(fi + fd) * 10n ** BigInt(vd.length);
  if (!denominador) return null;
  let resultado = String(numerador / denominador);
  numerador %= denominador;
  if (numerador) resultado += ".";
  for (let i = 0; numerador && i < 12; i++) {
    numerador *= 10n;
    resultado += String(numerador / denominador);
    numerador %= denominador;
  }
  return numerador ? null : resultado;
}

type EscolhaCarencia = "" | "SEM" | "COM" | "DESCONHECIDA";
function escolhaInicialCarencia(horas: number | null | undefined, legado: boolean): EscolhaCarencia {
  return horas == null ? (legado ? "DESCONHECIDA" : "") : horas === 0 ? "SEM" : "COM";
}

function CampoCarenciaProduto({ destino, escolha, prazo, permiteDesconhecida, erro, somenteLeitura, onEscolha, onPrazo }: {
  destino: "leite" | "carne"; escolha: EscolhaCarencia; prazo: string; permiteDesconhecida: boolean; erro?: string; somenteLeitura: boolean;
  onEscolha: (escolha: EscolhaCarencia) => void; onPrazo: (prazo: string) => void;
}) {
  const id = `produto-carencia-${destino}`;
  const erroEscolha = escolha !== "COM" ? erro : undefined;
  return <div className="grid min-w-0 content-start gap-1.5">
    <span className="campo-formulario-rotulo inline-flex min-h-6 items-center gap-1 text-sm font-medium">{destino === "leite" ? "Leite" : "Carne"}{!permiteDesconhecida && <span aria-hidden="true">*</span>}</span>
    <ToggleGroup type="single" role="radiogroup" aria-label={`Carência de ${destino}`} aria-required={!permiteDesconhecida || undefined} aria-invalid={!!erroEscolha || undefined} aria-describedby={erroEscolha ? `${id}-erro` : undefined} disabled={somenteLeitura}
      value={escolha} onValueChange={(valor) => { if (valor) onEscolha(valor as EscolhaCarencia); }} variant="outline" size="lg" spacing={permiteDesconhecida ? 1 : 0} className={`produto-segmentos w-full ${permiteDesconhecida ? "grid grid-cols-2 gap-1" : ""}`}>
      <ToggleGroupItem value="SEM" aria-label={`Sem carência de ${destino} (0 horas)`}>Sem carência</ToggleGroupItem>
      <ToggleGroupItem value="COM" aria-label={`Com carência de ${destino}`}>Com carência</ToggleGroupItem>
      {permiteDesconhecida && <ToggleGroupItem value="DESCONHECIDA" aria-label={`Não informado para ${destino} (legado)`} className="col-span-2">Não informado (legado)</ToggleGroupItem>}
    </ToggleGroup>
    {escolha === "COM" && <CampoFormulario id={id} rotulo={`Prazo de ${destino} (horas)`} obrigatorio erro={erro}>{(p) => <Input {...p} required type="number" min="1" step="1" value={prazo} onChange={(e) => onPrazo(e.target.value)} className={classeInput} />}</CampoFormulario>}
    {erroEscolha && <p id={`${id}-erro`} role="alert" className="text-xs text-destructive">{erroEscolha}</p>}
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

export function FormProduto({ produto, parceiros: parceirosProp, categorias: categoriasProp, centros: centrosProp, onSalvo, onRestaurado, onRastreioMudou, propriedadeId, onFechar, contextoPreparo, usoInicial, somenteLeitura = false }: {
  contextoPreparo?: string;
  usoInicial?: "sanitario";
  produto: Produto | null; parceiros?: Parceiro[]; categorias?: Categoria[]; centros?: CentroCusto[];
  onSalvo: (salvo: Produto) => Promise<void> | void; /** Depois de restaurar um campo herdado do catálogo (o painel continua aberto). */ onRestaurado?: (produto: Produto) => void; onRastreioMudou?: () => void; propriedadeId?: number; onFechar: () => void; somenteLeitura?: boolean;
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
  const [apresentacao, setApresentacao] = useState(() => apresentacaoProduto(produto));
  const [observacao, setObservacao] = useState(produto?.observacao ?? '');
  const [conservacao, setConservacao] = useState(produto?.conservacao ?? '');
  const [fabricanteId, setFabricanteId] = useState(produto?.fabricanteId ?? produto?.fabricante?.id ?? '');
  const [classificacaoTecnicaId, setClassificacaoTecnicaId] = useState(produto?.classificacaoTecnicaId ?? produto?.classificacaoTecnica?.id ?? '');
  const [controlesAlterados, setControlesAlterados] = useState(false);
  // Produto adotado do catálogo: origem de cada campo herdável e o valor efetivo recebido (sem alteração, a herança é preservada ao salvar).
  const identidadeManual = useRef<{ nome: string; apresentacao: string; fabricanteId: string; classificacaoTecnicaId: string; unidade: UnidadeMedida; usos: { usoGenetico: boolean; usoSanitario: boolean; usoNutricional: boolean } } | null>(null);
  const categoriaEditada = useRef(false);
  const categoriaManual = useRef("");
  const unidadeEditada = useRef(false);
  const usosEditados = useRef({ usoGenetico: false, usoSanitario: false, usoNutricional: false });
  const [referencia, setReferencia] = useState<ProdutoEscolhido | null>(null);
  const servico = produto?.servico || (referencia?.tipo === "catalogo" && referencia.item?.servico);
  const adotado = !!produto?.produtoCatalogoId || !!referencia;
  const [origem, setOrigem] = useState<Record<CampoHerdavel, "catalogo" | "fazenda">>(() => ({ nome: "fazenda", apresentacao: "fazenda", fabricante: "fazenda", classificacaoTecnica: "fazenda", ...produto?.origemCampos, ...(produto?.embalagemPropria && { apresentacao: "fazenda" }) }));
  const [efetivosBase, setEfetivosBase] = useState(() => ({ apresentacao: apresentacaoProduto(produto), fabricanteId: produto?.fabricanteId ?? produto?.fabricante?.id ?? '', classificacaoTecnicaId: produto?.classificacaoTecnicaId ?? produto?.classificacaoTecnica?.id ?? '' }));
  const [restaurando, setRestaurando] = useState(false);
  const [nome, setNome] = useState(produto?.nome ?? "");
  const [unidade, setUnidade] = useState<UnidadeMedida>(produto?.unidade ?? "UN");
  // Os limites permanecem na unidade de estoque. A edição na unidade principal
  // mantém o texto separado para não modificar valores apenas ao abrir o formulário.
  const [minimo, setMinimo] = useState(produto?.minimoEstoque ?? "");
  const [avisoReposicao, setAvisoReposicao] = useState(produto?.avisoReposicao ?? "");
  const [controlePorCaixa, setControlePorCaixa] = useState(produto?.controlePorCaixa ?? false);
  const [nomeEmbalagem, setNomeEmbalagem] = useState(produto?.unidadeContagem || produto?.rotuloEmbalagem || produto?.rotuloRetirada || (produto?.controlePorCaixa ? "Caixa" : ""));
  const embalagemInicial = produto?.controlePorCaixa && !produto.unidadeContagem ? (produto.conteudoEmbalagem || (produto.unidade !== "CX" && produto.unidade !== "SC" ? produto.fatorCaixa : "") || "") : "";
  const [conteudoCaixa, setConteudoCaixa] = useState(embalagemInicial);
  const [unidadePrincipal, setUnidadePrincipal] = useState<"BASE" | "EMBALAGEM">(produto?.unidadePrincipal ?? (produto?.controlePorCaixa ? "EMBALAGEM" : "BASE"));
  const [permiteFracionamento, setPermiteFracionamento] = useState(produto?.permiteFracionamento ?? false);
  const [textoMinimo, setTextoMinimo] = useState<string | null>(null);
  const [textoAviso, setTextoAviso] = useState<string | null>(null);
  const [minimoEmBase, setMinimoEmBase] = useState(false);
  const [avisoEmBase, setAvisoEmBase] = useState(false);
  const semConteudo = !conteudoCaixa.trim();
  const configuracaoUnidades = { unidade, controlePorCaixa, unidadePrincipal, conteudoEmbalagem: conteudoCaixa || null, rotuloEmbalagem: nomeEmbalagem, unidadeContagem: semConteudo && controlePorCaixa ? nomeEmbalagem : null };
  const fatorCaixa = controlePorCaixa ? fatorEmbalagem(configuracaoUnidades) : 0;
  const principalEmbalagem = controlePorCaixa && (semConteudo || unidadePrincipal === "EMBALAGEM") && fatorCaixa > 0;
  const unidadeEstoque = rotuloUnidade(unidade);
  const rotuloPrincipal = principalEmbalagem ? nomeEmbalagem || "embalagem" : unidadeEstoque;
  const usaBaseNoLimite = (valor: string, texto: string | null) => principalEmbalagem && texto === null && !!valor && dividirDecimalExato(valor, String(fatorCaixa)) === null;
  const textoLimite = (valor: string, texto: string | null) => texto ?? (valor && principalEmbalagem ? dividirDecimalExato(valor, String(fatorCaixa)) ?? valor : valor);
  const atualizarLimite = (valor: string, setBase: (v: string) => void, setTexto: (v: string | null) => void, emBase: boolean) => {
    setTexto(valor);
    setBase(valor === "" ? "" : principalEmbalagem && !emBase ? multiplicarDecimais(valor, String(fatorCaixa)).replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1") : valor);
  };
  const limparTextosLimites = () => { setTextoMinimo(null); setTextoAviso(null); setMinimoEmBase(false); setAvisoEmBase(false); };
  const equivalenciaLimite = (valor: string) => {
    if (!controlePorCaixa || !valor) return null;
    const equivalencia = equivalenciaProduto(configuracaoUnidades, valor);
    return equivalencia ? <p className="text-sm text-muted-foreground">Equivale a {equivalencia}</p> : null;
  };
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
  const [usos, setUsos] = useState({ usoGenetico: produto?.usoGenetico ?? false, usoSanitario: produto?.usoSanitario ?? (usoInicial === "sanitario"), usoNutricional: produto?.usoNutricional ?? false });
  const [rastrearPartidas, setRastrearPartidas] = useState(produto?.rastrearPartidas ?? false);
  const [centroCustoIds, setCentroCustoIds] = useState<string[]>(() => produto?.centroCustoIds ?? []);
  const [fornecedorIds, setFornecedorIds] = useState<string[]>(() => produto?.fornecedores?.map((f) => f.id) ?? []);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, setSalvando] = useState(false);
  const emCurso = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);
  const focarAoValidar = useRef(false);
  useEffect(() => {
    if (!focarAoValidar.current) return;
    const quadro = requestAnimationFrame(() => {
      focarAoValidar.current = false;
      const invalido = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      const alvo = invalido?.matches('[role="radiogroup"]')
        ? invalido.querySelector<HTMLElement>('[role="radio"]') : invalido;
      if (!alvo) {
        setErroGeral(Object.values(erros)[0] ?? "");
        setErros({});
        return;
      }
      alvo.scrollIntoView?.({ block: "center" });
      alvo.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(quadro);
  }, [erros]);

  const limparErro = (campo: string) => {
    setErros((atuais) => {
      if (!atuais[campo]) return atuais;
      const proximos = { ...atuais };
      delete proximos[campo];
      return proximos;
    });
  };
  // Só ativos entram como opção nova; os já vinculados continuam visíveis (desabilitados
  // e rotulados) para o usuário enxergar e poder remover o vínculo.
  const opcoesFornecedores: MultiSelectOption<string>[] = parceiros
    .filter((p) => papeisDoParceiro(p).includes("FORNECEDOR") && (p.ativo || fornecedorIds.includes(p.id)))
    .map((p) => ({ value: p.id, label: p.ativo ? p.nome : `${p.nome} (inativo)`, disabled: !p.ativo }));
  const opcoesCentros: MultiSelectOption<string>[] = centros
    .filter((c) => c.ativo !== false || centroCustoIds.includes(c.id))
    .map((c) => ({ value: c.id, label: c.ativo === false ? `${c.nome} (inativo)` : c.nome, disabled: c.ativo === false }));

  const submeter = async (e: FormEvent) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    if (somenteLeitura || emCurso.current) return;
    const novosErros: Record<string, string> = {};
    if (nome.trim().length > 80) novosErros.nome = "O nome da referência ultrapassa 80 caracteres. Edite o nome para criar o produto.";
    if (nome.trim().length < 2) novosErros.nome = "Informe um nome com pelo menos 2 caracteres";
    if (!servico && minimo !== "" && !/^\d{1,10}(\.\d{1,2})?$/.test(minimo)) novosErros.minimoEstoque = "Informe um valor que resulte em até duas casas decimais na unidade de estoque.";
    if (!servico && avisoReposicao !== "" && !/^\d{1,10}(\.\d{1,2})?$/.test(avisoReposicao)) novosErros.avisoReposicao = "Informe um valor a partir de zero que resulte em até duas casas decimais na unidade de estoque.";
    if (!novosErros.avisoReposicao && minimo !== "" && avisoReposicao !== "" && Number(avisoReposicao) < Number(minimo)) novosErros.avisoReposicao = "O aviso de reposição precisa ser igual ou maior que o estoque mínimo.";
    if (!servico && controlePorCaixa && !nomeEmbalagem.trim()) novosErros.rotuloEmbalagem = "Informe o nome da embalagem.";
    if (!servico && controlePorCaixa && semConteudo && !["UN", "CX", "SC"].includes(unidade)) novosErros.conteudoEmbalagem = "Informe o conteúdo da embalagem para esta unidade.";
    if (!servico && controlePorCaixa && !semConteudo && (!/^\d{1,9}(\.\d{1,3})?$/.test(conteudoCaixa) || !(fatorCaixa > 0) || (unidade === "UN" && !Number.isInteger(fatorCaixa))))
      novosErros.conteudoEmbalagem = "Informe um conteúdo válido, com até três casas decimais e unidades inteiras quando aplicável.";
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
    setErroGeral("");
    focarAoValidar.current = Object.keys(novosErros).length > 0;
    setErros(novosErros);
    if (focarAoValidar.current) return;
    const textoApresentacao = apresentacao.trim();
    const mudouApresentacao = textoApresentacao !== efetivosBase.apresentacao.trim();
    let dadosApresentacao: Partial<ProdutoInput> = {};
    if (produto && mudouApresentacao) {
      if (!textoApresentacao && adotado) dadosApresentacao = { restaurarApresentacao: true };
      else dadosApresentacao = {
        apresentacao: textoApresentacao || null,
        ...(!textoApresentacao && produto.embalagemPropria && { conteudoEmbalagem: null, unidadeConteudoEmbalagem: null, rotuloEmbalagem: null }),
      };
    } else if (!produto && (!adotado || origem.apresentacao === "fazenda" || mudouApresentacao)) {
      dadosApresentacao = { apresentacao: textoApresentacao || null };
    }
    const mudouEmbalagem = controlePorCaixa !== (produto?.controlePorCaixa ?? false) || conteudoCaixa !== embalagemInicial || nomeEmbalagem !== (produto?.unidadeContagem || produto?.rotuloEmbalagem || produto?.rotuloRetirada || (produto?.controlePorCaixa ? "Caixa" : "")) || unidade !== produto?.unidade;
    if (!servico && controlePorCaixa && (mudouEmbalagem || mudouApresentacao)) {
      if (dadosApresentacao.restaurarApresentacao) dadosApresentacao = { apresentacao: null };
      dadosApresentacao = { ...dadosApresentacao, conteudoEmbalagem: semConteudo ? null : conteudoCaixa, unidadeConteudoEmbalagem: semConteudo ? null : unidade, rotuloEmbalagem: semConteudo ? null : nomeEmbalagem.trim() };
    }
    const dados: ProdutoInput = {
      nome: nome.trim(), unidade,
      ...(!produto && referencia?.tipo === "catalogo" ? { produtoCatalogoId: referencia.produtoCatalogoId } : {}),
      codigoReferencia: codigoReferencia.trim() || null,
      observacao: observacao.trim() || null, conservacao: conservacao.trim() || null,
      // Campo herdado e não alterado fica fora do envio: gravá-lo copiaria o valor do catálogo e encerraria a herança.
      ...dadosApresentacao,
      ...(adotado && origem.fabricante === "catalogo" && fabricanteId === efetivosBase.fabricanteId ? {} : { fabricanteId: fabricanteId || null }),
      ...(adotado && origem.classificacaoTecnica === "catalogo" && classificacaoTecnicaId === efetivosBase.classificacaoTecnicaId ? {} : { classificacaoTecnicaId: classificacaoTecnicaId || null }),
      minimoEstoque: minimo === "" ? null : Number(minimo), categoriaId,
      ...(!servico && { controlePorCaixa, unidadePrincipal: controlePorCaixa ? semConteudo ? "EMBALAGEM" : unidadePrincipal : "BASE", permiteFracionamento: controlePorCaixa && !semConteudo && permiteFracionamento, ...(controlePorCaixa ? { unidadeContagem: semConteudo ? nomeEmbalagem.trim() : null } : produto?.controlePorCaixa ? { unidadeContagem: null } : {}), avisoReposicao: avisoReposicao === "" ? null : Number(avisoReposicao) }),
      centroCustoIds, fornecedorIds,
      ...usos,
      ...(podeVerGenetica && usos.usoGenetico && materialId ? { materialGeneticoId: materialId } : {}),
      ...(podeVerGenetica && !usos.usoGenetico && produto?.materialGeneticoId ? { materialGeneticoId: null } : {}),
      ...(!produto ? { rastrearPartidas } : {}),
      ...(usos.usoSanitario ? { perfilSanitario: { carenciaLeiteHoras: escolhaLeite === "SEM" ? 0 : escolhaLeite === "COM" ? Number(leite) : null, carenciaCarneHoras: escolhaCarne === "SEM" ? 0 : escolhaCarne === "COM" ? Number(carne) : null, viaPadrao: via || null, orientacaoUso: orientacaoUso.trim() || null, tipoAplicacaoId: tipoAplicacaoId || null } } : {}),
      ...(usos.usoNutricional ? { perfilNutricional: { materiaSecaPercentual: ms === "" ? null : Number(ms) } } : {}),
    };
    emCurso.current = true; setSalvando(true);
    try {
      const salvo = produto ? await editarProduto(produto.id, dados) : await criarProduto(dados);
      await onSalvo(salvo);
    } catch (erro) {
      if (erro instanceof ApiError && erro.campo) {
        const campo = erro.campo.replace(/\.\d+$/, "").split(".").at(-1)!;
        focarAoValidar.current = true;
        setErros({ [campo]: erro.message });
      }
      else setErroGeral(erro instanceof Error ? erro.message : String(erro));
    } finally { emCurso.current = false; setSalvando(false); }
  };

  /** Restaura o campo na hora e mantém o painel aberto com o valor do catálogo. */
  const restaurar = async (campo: CampoHerdavel) => {
    if (!produto && referencia?.tipo === "catalogo" && referencia.item) {
      const item = referencia.item;
      if (campo === "nome") setNome(item.nomeCompleto);
      if (campo === "apresentacao") setApresentacao(item.apresentacao ?? "");
      if (campo === "fabricante") setFabricanteId(item.fabricante?.id ?? "");
      if (campo === "classificacaoTecnica") setClassificacaoTecnicaId(item.classificacaoTecnica?.id ?? "");
      setOrigem(o => ({ ...o, [campo]: "catalogo" })); return;
    }
    if (!produto || restaurando || emCurso.current) return;
    setRestaurando(true); setErroGeral("");
    try {
      const salvo = await editarProduto(produto.id, campo === "nome" ? { restaurarNome: true } : campo === "apresentacao" ? { restaurarApresentacao: true } : campo === "fabricante" ? { fabricanteId: null } : { classificacaoTecnicaId: null });
      setOrigem({ nome: "fazenda", apresentacao: "fazenda", fabricante: "fazenda", classificacaoTecnica: "fazenda", ...salvo.origemCampos, ...(salvo.embalagemPropria && { apresentacao: "fazenda" }) });
      const efetivos = { apresentacao: apresentacaoProduto(salvo), fabricanteId: salvo.fabricanteId ?? salvo.fabricante?.id ?? '', classificacaoTecnicaId: salvo.classificacaoTecnicaId ?? salvo.classificacaoTecnica?.id ?? '' };
      setEfetivosBase(efetivos);
      if (campo === "nome") setNome(salvo.nome);
      if (campo === "apresentacao") setApresentacao(efetivos.apresentacao);
      if (campo === "fabricante") setFabricanteId(efetivos.fabricanteId);
      if (campo === "classificacaoTecnica") setClassificacaoTecnicaId(efetivos.classificacaoTecnicaId);
      onRestaurado?.(salvo);
    } catch (erro) { setErroGeral(erro instanceof Error ? erro.message : String(erro)); }
    finally { setRestaurando(false); }
  };
  const marca = (campo: CampoHerdavel) => {
    const limparAoSalvar = !!produto?.produtoCatalogoId && origem[campo] === "fazenda" && ((campo === "apresentacao" && !apresentacao) || (campo === "fabricante" && !fabricanteId) || (campo === "classificacaoTecnica" && !classificacaoTecnicaId));
    if (limparAoSalvar) return <AjudaCampo rotulo={`Ajuda: restaurar ${ROTULO_CAMPO[campo]}`} texto="Ao salvar este campo vazio, o produto volta a usar o valor do catálogo." />;
    return adotado && origem[campo] === "fazenda" ? <OrigemCampo campo={campo} origem="fazenda" ocupado={restaurando || salvando} somenteLeitura={somenteLeitura} onRestaurar={restaurar} /> : null;
  };

  const selecionarReferencia = (escolha: ProdutoEscolhido | null) => {
    limparErro("produtoCatalogoId");
    if (!escolha && identidadeManual.current) {
      const manual = identidadeManual.current;
      if (origem.nome === "catalogo") setNome(manual.nome);
      if (origem.apresentacao === "catalogo") setApresentacao(manual.apresentacao);
      if (origem.fabricante === "catalogo") setFabricanteId(manual.fabricanteId);
      if (origem.classificacaoTecnica === "catalogo") setClassificacaoTecnicaId(manual.classificacaoTecnicaId);
      if (!unidadeEditada.current) setUnidade(manual.unidade);
      setUsos(atuais => ({ usoGenetico: usosEditados.current.usoGenetico ? atuais.usoGenetico : manual.usos.usoGenetico, usoSanitario: usosEditados.current.usoSanitario ? atuais.usoSanitario : manual.usos.usoSanitario, usoNutricional: usosEditados.current.usoNutricional ? atuais.usoNutricional : manual.usos.usoNutricional }));
      if (!categoriaEditada.current) setCategoriaId(categoriaManual.current);
      identidadeManual.current = null;
    }
    if (!referencia && escolha?.tipo === "catalogo") { identidadeManual.current = { nome, apresentacao, fabricanteId, classificacaoTecnicaId, unidade, usos }; categoriaManual.current = categoriaId; }
    setReferencia(escolha);
    if (escolha?.tipo !== "catalogo" || !escolha.item) return;
    const item = escolha.item;
    if (!categoriaEditada.current && !categoriaManual.current) setCategoriaId(item.categoriaSugeridaId && categorias.some(c => c.id === item.categoriaSugeridaId && c.ativo) ? item.categoriaSugeridaId : "");
    if (!referencia || origem.nome === "catalogo") setNome(item.nomeCompleto);
    if (!referencia || origem.apresentacao === "catalogo") setApresentacao(item.apresentacao ?? "");
    if (!referencia || origem.fabricante === "catalogo") setFabricanteId(item.fabricante?.id ?? "");
    if (!referencia || origem.classificacaoTecnica === "catalogo") setClassificacaoTecnicaId(item.classificacaoTecnica?.id ?? "");
    if (!unidadeEditada.current) setUnidade(item.unidadeSugerida);
    setEfetivosBase({ apresentacao: item.apresentacao ?? "", fabricanteId: item.fabricante?.id ?? "", classificacaoTecnicaId: item.classificacaoTecnica?.id ?? "" });
    setOrigem(atual => referencia ? atual : { nome: "catalogo", apresentacao: "catalogo", fabricante: "catalogo", classificacaoTecnica: "catalogo" });
    if (item.servico) {
      setMinimo("");
      setAvisoReposicao("");
      setControlePorCaixa(false);
      setConteudoCaixa("");
      setRastrearPartidas(false);
    }
    if (!item.servico && !controlePorCaixa) {
      const caixa = /^(caixa|cx)$/i.test(item.rotuloEmbalagem?.trim() ?? "") && (!unidadeEditada.current || unidade === item.unidadeSugerida);
      setConteudoCaixa(caixa ? item.conteudoEmbalagem ?? "" : "");
    }
    setUsos(atuais => {
      if (item.servico) return { usoGenetico: false, usoSanitario: false, usoNutricional: false };
      return { usoGenetico: podeVerGenetica && !usosEditados.current.usoGenetico ? item.usoGenetico : atuais.usoGenetico, usoSanitario: !usosEditados.current.usoSanitario ? item.usoSanitario : atuais.usoSanitario, usoNutricional: !usosEditados.current.usoNutricional ? item.usoNutricional : atuais.usoNutricional };
    });
    setControlesAlterados(true);
  };

  const formId = "form-produto-financeiro";
  return <PainelCadastro icon={Package} subtitulo={contextoPreparo} camada={contextoPreparo ? "sobreDetalhe" : undefined} alteracoesExternas={controlesAlterados || materialId !== (produto?.materialGeneticoId ?? "") || JSON.stringify(centroCustoIds) !== JSON.stringify(produto?.centroCustoIds ?? []) || JSON.stringify(fornecedorIds) !== JSON.stringify(produto?.fornecedores?.map(f => f.id) ?? [])} bloqueado={salvando} aberto titulo={produto ? `${somenteLeitura ? "Consultar" : "Editar"} ${produto.nome}` : "Novo produto"} onFechar={() => { if (!emCurso.current) onFechar(); }}
    erroRodape={erroGeral || (Object.keys(erros).length ? `Revise os campos indicados para ${produto ? "salvar" : "criar"} o produto.` : null)}
    onOpenAutoFocus={produto || somenteLeitura || document.querySelector("[data-design-operacional]") ? undefined : (evento) => {
      const alvo = formulario.current?.querySelector<HTMLElement>("#produto-referencia");
      if (!alvo) return;
      evento.preventDefault();
      alvo.focus();
    }}
    rodape={fechar => !somenteLeitura && <div className="flex flex-wrap justify-end gap-2">{contextoPreparo && <Button secondary type="button" onClick={fechar} disabled={salvando}>Voltar à seleção</Button>}<Button type="submit" form={formId} disabled={salvando || carregando} carregando={salvando}>{salvando ? "Salvando…" : produto ? "Salvar produto" : contextoPreparo ? "Salvar no catálogo" : "Criar produto"}</Button></div>}>
    <form ref={formulario} id={formId} onSubmit={submeter} noValidate>
      <fieldset disabled={somenteLeitura} className="cadastro-grid grid min-w-0 gap-6">

      {erroCarga && <ErrorBox erro={`Não foi possível carregar fornecedores/categorias/centros de custo: ${erroCarga}`} />}
      {carregando && <p className="text-sm text-ink-3">Carregando fornecedores, categorias e centros de custo…</p>}
      <section aria-labelledby="produto-identificacao" className="grid min-w-0 gap-4 sm:grid-cols-2">
        <h3 id="produto-identificacao" className="text-sm font-semibold text-ink sm:col-span-2">Identificação comercial</h3>
        {!produto && <div className="sm:col-span-2">
          <CampoFormulario id="produto-referencia" rotulo="Referência do catálogo" ajuda={AJUDA_REFERENCIA} erro={erros.produtoCatalogoId}>{(p) => <SeletorProdutoCatalogo id={p.id} rotulo={p["aria-label"]} somenteCatalogo disabled={somenteLeitura} invalido={p["aria-invalid"]} descricaoId={p["aria-describedby"]} value={referencia} onChange={selecionarReferencia} />}</CampoFormulario>
        </div>}
        <div className="grid min-w-0 content-start gap-1 sm:col-span-2">
          <CampoFormulario id="produto-nome" rotulo="Nome do produto" obrigatorio erro={erros.nome}>{(p) => <Input {...p} required maxLength={80} value={nome} onChange={(e) => { setNome(e.target.value); setOrigem(o => ({ ...o, nome: "fazenda" })); limparErro("nome"); }} placeholder="Ex.: Ração 22%" className={classeInput} />}</CampoFormulario>
          {marca("nome")}
        </div>
        <CampoFormulario id="produto-categoria" rotulo="Categoria" obrigatorio erro={erros.categoriaId}>{(p) => <SelectCampo {...p} required disabled={somenteLeitura} value={categoriaId} onValueChange={(valor) => { categoriaEditada.current = true; setCategoriaId(valor); limparErro("categoriaId"); }} className={classeInput}><option value="">Selecione</option>{categorias.filter((c) => c.ativo || c.id === produto?.categoriaId).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.ativo ? "" : " (inativa)"}</option>)}</SelectCampo>}</CampoFormulario>
        <CampoFormulario id="produto-codigo" rotulo="Código de referência" erro={erros.codigoReferencia}>{p => <Input {...p} maxLength={80} value={codigoReferencia} onChange={e => { setCodigoReferencia(e.target.value); limparErro("codigoReferencia"); }} className={classeInput} />}</CampoFormulario>
        <div className="grid min-w-0 content-start gap-1 sm:col-span-2">
          <CampoFormulario id="produto-apresentacao" rotulo="Apresentação" erro={erros.apresentacao}>{p => <Input {...p} maxLength={200} value={apresentacao} onChange={e => { setApresentacao(e.target.value); setOrigem(o => ({ ...o, apresentacao: "fazenda" })); limparErro("apresentacao"); }} onBlur={() => { if (referencia && !apresentacao) { setApresentacao(efetivosBase.apresentacao); setOrigem(o => ({ ...o, apresentacao: "catalogo" })); } }} placeholder="Ex.: frasco de 500 mL" className={classeInput} />}</CampoFormulario>
          {marca("apresentacao")}
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <SeletorCatalogoProduto tipo="fabricantes" rotulo="Fabricante" valor={fabricanteId} onChange={id => { setFabricanteId(referencia && !id ? efetivosBase.fabricanteId : id); setOrigem(o => ({ ...o, fabricante: referencia && !id ? "catalogo" : "fazenda" })); setControlesAlterados(true); limparErro("fabricanteId"); }} somenteLeitura={somenteLeitura} erroCampo={erros.fabricanteId} />
          {marca("fabricante")}
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <SeletorCatalogoProduto tipo="classificacoes-tecnicas" rotulo="Classificação técnica" valor={classificacaoTecnicaId} onChange={id => { setClassificacaoTecnicaId(referencia && !id ? efetivosBase.classificacaoTecnicaId : id); setOrigem(o => ({ ...o, classificacaoTecnica: referencia && !id ? "catalogo" : "fazenda" })); setControlesAlterados(true); limparErro("classificacaoTecnicaId"); }} somenteLeitura={somenteLeitura} erroCampo={erros.classificacaoTecnicaId} />
          {marca("classificacaoTecnica")}
        </div>
        {produto?.produtoCatalogoId && <section aria-labelledby="produto-principios" className="grid gap-1 text-sm sm:col-span-2">
          <h4 className="flex items-center gap-1 font-medium">
            <span id="produto-principios">Princípios ativos</span><AjudaCampo rotulo="Ajuda: princípios ativos" texto="Os princípios ativos são consultados na referência do catálogo." />
          </h4>
          {produto.principiosAtivos?.length ? <ul className="flex flex-wrap gap-2">{produto.principiosAtivos.map(pa => <li key={pa.id} className="rounded-md border border-border bg-muted px-2 py-1 text-xs">{pa.nome}</li>)}</ul> : <p className="text-ink-3">Nenhum princípio ativo informado no catálogo.</p>}
        </section>}
        <div className="sm:col-span-2">
          <CampoFormulario id="produto-observacao" rotulo="Observações do produto" erro={erros.observacao}>{p => <textarea {...p} rows={2} maxLength={2000} value={observacao} onChange={e => { setObservacao(e.target.value); limparErro("observacao"); }} className={classeInput} />}</CampoFormulario>
        </div>
      </section>

      <section aria-labelledby="produto-dados-fazenda" className="grid min-w-0 gap-4 sm:grid-cols-2">
        <h3 id="produto-dados-fazenda" className="text-sm font-semibold text-ink sm:col-span-2">Dados da fazenda</h3>
        {!servico && <div className="sm:col-span-2">
          <MultiSelect
            label="Tipos de uso"
            rotuloFormulario
            placeholder="Selecionar tipos de uso"
            contentClassName="z-[1200]"
            disabled={somenteLeitura}
            error={erros.usoGenetico || erros.usoSanitario || erros.usoNutricional}
            options={TIPOS.map(opcao => ({ ...opcao, disabled: opcao.value === "usoGenetico" && !podeVerGenetica }))}
            value={TIPOS.filter(({ value }) => usos[value]).map(({ value }) => value)}
            onValueChange={(selecionados) => {
              const novosUsos = { ...usos };
              for (const { value } of TIPOS) {
                if (value === "usoGenetico" && !podeVerGenetica) continue;
                const selecionado = selecionados.includes(value);
                if (selecionado === usos[value]) continue;
                novosUsos[value] = selecionado;
                usosEditados.current[value] = true;
                limparErro(value);
              }
              if (!novosUsos.usoSanitario) for (const campo of ["carenciaLeiteHoras", "carenciaCarneHoras", "viaPadrao", "tipoAplicacaoId", "orientacaoUso"]) limparErro(campo);
              if (!novosUsos.usoGenetico) limparErro("materialGeneticoId");
              if (!novosUsos.usoNutricional) limparErro("materiaSecaPercentual");
              setUsos(novosUsos);
              setControlesAlterados(true);
            }}
          />
        </div>}
        <CampoFormulario id="produto-unidade" rotulo="Unidade" obrigatorio ajuda="Unidade em que o produto é comprado e baixado. Não pode mudar depois que houver movimento." erro={erros.unidade}>{(p) => <SelectCampo {...p} required disabled={somenteLeitura} value={unidade} onValueChange={(valor) => { unidadeEditada.current = true; setUnidade(valor as UnidadeMedida); setConteudoCaixa(""); limparTextosLimites(); limparErro("unidade"); limparErro("conteudoEmbalagem"); }} className={classeInput}>{UNIDADES_ORDENADAS.map((u) => <option key={u} value={u}>{rotuloUnidadeCompleto(u)}</option>)}</SelectCampo>}</CampoFormulario>
        {!servico && <section aria-labelledby="produto-reposicao" className="grid min-w-0 gap-4 border-t border-border pt-4 sm:col-span-2 sm:grid-cols-2">
          <h4 id="produto-reposicao" className="text-sm font-semibold sm:col-span-2">Controle de estoque e reposição</h4>
          <div className="flex items-center gap-2 sm:col-span-2">
            <ConfirmacaoCiencia id="produto-controle-caixas" checked={controlePorCaixa} disabled={somenteLeitura} erro={erros.controlePorCaixa}
              onChange={valor => { setControlePorCaixa(valor); if (!valor) { setUnidadePrincipal("BASE"); setPermiteFracionamento(false); } limparTextosLimites(); limparErro("controlePorCaixa"); setControlesAlterados(true); }}>Possui embalagem?</ConfirmacaoCiencia>
            <AjudaCampo rotulo="Ajuda: possui embalagem" texto="Cadastre a embalagem usada para contar e movimentar este produto." />
          </div>
          {controlePorCaixa && <>
            <CampoFormulario id="produto-nome-embalagem" rotulo="Nome da embalagem" obrigatorio erro={erros.rotuloEmbalagem || erros.unidadeContagem}>{p => <Input {...p} value={nomeEmbalagem} onChange={e => { setNomeEmbalagem(e.target.value); limparErro("unidadeContagem"); limparErro("rotuloEmbalagem"); }} placeholder="Ex.: Caixa, Frasco, Saco" className={classeInput} />}</CampoFormulario>
            <CampoFormulario id="produto-conteudo-caixa" rotulo={`Conteúdo da embalagem (${unidadeEstoque})`} ajuda="Informe o conteúdo na unidade de estoque. Deixe vazio para contar embalagens sem conteúdo informado." erro={erros.conteudoEmbalagem || erros.unidadeConteudoEmbalagem}>{p => <Input {...p} type="number" min="0.001" step="any" value={conteudoCaixa} onChange={e => { setConteudoCaixa(e.target.value); if (!e.target.value) setPermiteFracionamento(false); limparTextosLimites(); limparErro("conteudoEmbalagem"); }} className={classeInput} />}</CampoFormulario>
            {!semConteudo && <div className="grid gap-1.5"><span className="flex items-center gap-1 text-sm font-medium">Unidade principal <AjudaCampo rotulo="Ajuda: unidade principal" texto="Define como exibir o saldo, o consumo e os limites de reposição." /></span>
              <ToggleGroup type="single" role="radiogroup" aria-label="Unidade principal" value={unidadePrincipal} onValueChange={v => { if (v) { setUnidadePrincipal(v as "BASE" | "EMBALAGEM"); limparTextosLimites(); setControlesAlterados(true); } }} variant="outline" size="lg" className="produto-segmentos w-full"><ToggleGroupItem value="BASE">{unidadeEstoque}</ToggleGroupItem><ToggleGroupItem value="EMBALAGEM">{nomeEmbalagem || "Embalagem"}</ToggleGroupItem></ToggleGroup>
            </div>}
            {!semConteudo && <div className="flex items-center gap-2"><ConfirmacaoCiencia id="produto-fracionamento" checked={permiteFracionamento} disabled={somenteLeitura} erro={erros.permiteFracionamento} onChange={v => { setPermiteFracionamento(v); setControlesAlterados(true); }}>Permitir retirada fracionada</ConfirmacaoCiencia><AjudaCampo rotulo="Ajuda: retirada fracionada" texto="Permite retirar parte de uma embalagem usando a unidade de estoque." /></div>}
          </>}
          <div className="grid min-w-0 content-start gap-1">
            <CampoFormulario id="produto-minimo" rotulo={`Estoque mínimo (${minimoEmBase || usaBaseNoLimite(minimo, textoMinimo) ? unidadeEstoque : rotuloPrincipal})`} ajuda="O produto entra em Repor agora quando o saldo chegar ao mínimo ou ficar abaixo dele." erro={erros.minimoEstoque}>{p => <Input {...p} type="number" min="0" step="any" value={textoLimite(minimo, textoMinimo)} onChange={e => { const emBase = minimoEmBase || usaBaseNoLimite(minimo, textoMinimo); setMinimoEmBase(emBase); atualizarLimite(e.target.value, setMinimo, setTextoMinimo, emBase); limparErro("minimoEstoque"); limparErro("avisoReposicao"); }} className={classeInput} />}</CampoFormulario>
            {equivalenciaLimite(minimo)}
          </div>
          <div className="grid min-w-0 content-start gap-1">
            <CampoFormulario id="produto-aviso-reposicao" rotulo={`Aviso de reposição (${avisoEmBase || usaBaseNoLimite(avisoReposicao, textoAviso) ? unidadeEstoque : rotuloPrincipal})`} ajuda="Opcional. Ao atingir este saldo, o produto aparece como próximo do mínimo na Reposição." erro={erros.avisoReposicao}>{p => <Input {...p} type="number" min="0" step="any" value={textoLimite(avisoReposicao, textoAviso)} onChange={e => { const emBase = avisoEmBase || usaBaseNoLimite(avisoReposicao, textoAviso); setAvisoEmBase(emBase); atualizarLimite(e.target.value, setAvisoReposicao, setTextoAviso, emBase); limparErro("avisoReposicao"); }} className={classeInput} />}</CampoFormulario>
            {equivalenciaLimite(avisoReposicao)}
          </div>
        </section>}
        {usos.usoSanitario && <section aria-labelledby="produto-perfil-sanitario" className="grid min-w-0 gap-4 border-t border-border pt-4 sm:col-span-2 sm:grid-cols-2">
          <h4 className="flex items-center gap-1 text-sm font-semibold sm:col-span-2">
            <span id="produto-perfil-sanitario">Perfil sanitário</span><AjudaCampo rotulo="Ajuda: perfil sanitário" texto="Revise as sugestões de uso e carência antes de salvar o produto." />
          </h4>
          <CampoCarenciaProduto destino="leite" escolha={escolhaLeite} prazo={leite} permiteDesconhecida={legadoLeiteDesconhecido} somenteLeitura={somenteLeitura} erro={erros.carenciaLeiteHoras} onEscolha={v => { setEscolhaLeite(v); limparErro("carenciaLeiteHoras"); setControlesAlterados(true); }} onPrazo={v => { setLeite(v); limparErro("carenciaLeiteHoras"); }} />
          <CampoCarenciaProduto destino="carne" escolha={escolhaCarne} prazo={carne} permiteDesconhecida={legadoCarneDesconhecido} somenteLeitura={somenteLeitura} erro={erros.carenciaCarneHoras} onEscolha={v => { setEscolhaCarne(v); limparErro("carenciaCarneHoras"); setControlesAlterados(true); }} onPrazo={v => { setCarne(v); limparErro("carenciaCarneHoras"); }} />
          <CampoFormulario id="produto-via" rotulo="Via de aplicação sugerida" erro={erros.viaPadrao}>{(p) => <Input {...p} maxLength={80} value={via} onChange={(e) => { setVia(e.target.value); limparErro("viaPadrao"); }} className={classeInput} />}</CampoFormulario>
          <div className="min-w-0 [&_label]:inline-flex [&_label]:min-h-6 [&_label]:items-center">
            {somenteLeitura && <p className="text-sm font-medium">Tipo de aplicação padrão</p>}
            <SelectBuscavel rotulo="Tipo de aplicação padrão" valor={tipoAplicacaoId} onChange={v => { setTipoAplicacaoId(v); limparErro("tipoAplicacaoId"); setControlesAlterados(true); }} buscar={buscarTiposAplicacao} erroCampo={erros.tipoAplicacaoId} somenteLeitura={somenteLeitura} contentClassName="z-[1200]" />
          </div>
          <div className="sm:col-span-2">
            <CampoFormulario id="produto-orientacao" rotulo="Orientação de uso" erro={erros.orientacaoUso}>{(p) => <textarea {...p} rows={2} maxLength={2000} value={orientacaoUso} onChange={e => { setOrientacaoUso(e.target.value); limparErro("orientacaoUso"); }} className={classeInput} />}</CampoFormulario>
          </div>
        </section>}
        {usos.usoNutricional && <div className="sm:col-span-2"><CampoFormulario id="produto-ms" rotulo="Matéria seca (%)" erro={erros.materiaSecaPercentual}>{(p) => <Input {...p} type="text" inputMode="decimal" value={materiaSeca} onChange={(e) => { setMateriaSeca(e.target.value); limparErro("materiaSecaPercentual"); }} className={classeInput} />}</CampoFormulario></div>}
        {usos.usoGenetico && podeVerGenetica && <section aria-labelledby="produto-identidade-genetica" className="grid min-w-0 gap-2 text-sm sm:col-span-2">
          <h4 id="produto-identidade-genetica" className="font-semibold">Identidade genética</h4>
          <SeletorMaterialCatalogo valor={materialId} onChange={id => { setMaterialId(id); limparErro("materialGeneticoId"); }} somenteLeitura={somenteLeitura} erro={erros.materialGeneticoId} />
          {produto?.materialGeneticoId && materialId === produto.materialGeneticoId &&
            <LinkInterno href={`/pecuaria/rebanho/cadastros?aba=material-genetico&material=${encodeURIComponent(produto.materialGeneticoId)}`} area="pecuaria">Consultar material genético</LinkInterno>}
        </section>}
        <div className="sm:col-span-2">
          <CampoFormulario id="produto-conservacao" rotulo="Conservação e armazenamento" erro={erros.conservacao}>{p => <textarea {...p} rows={2} maxLength={1000} value={conservacao} onChange={e => { setConservacao(e.target.value); limparErro("conservacao"); }} className={classeInput} />}</CampoFormulario>
        </div>
        {!servico && <div className="sm:col-span-2">
          {produto ? <PartidasProduto configuracao produtoId={produto.id} propriedadeId={propriedadeId} rastreado={rastrearPartidas} onMudou={() => { setRastrearPartidas(true); onRastreioMudou?.(); }} />
            : <section className="estoque-rastreio-config" aria-labelledby="produto-rastrear-titulo">
              <h4 id="produto-rastrear-titulo">Lotes e validade</h4>
              <div className="flex items-center gap-2">
                <ConfirmacaoCiencia id="produto-rastrear" checked={rastrearPartidas} disabled={somenteLeitura} erro={erros.rastrearPartidas}
                  onChange={v => { setRastrearPartidas(v); limparErro("rastrearPartidas"); setControlesAlterados(true); }}>Controlar lotes por validade</ConfirmacaoCiencia>
                <AjudaCampo rotulo="Ajuda: controlar lotes por validade" texto={AJUDA_RASTREIO} />
              </div>
              {rastrearPartidas && <p className="estoque-rastreio-estado">Depois de salvar, não será possível desligar esse controle.</p>}
            </section>}
        </div>}
        <div className="grid min-w-0 gap-4 sm:col-span-2 sm:grid-cols-2 sm:gap-y-0 sm:[&>div]:row-span-3 sm:[&>div]:grid sm:[&>div]:grid-rows-subgrid">
          <MultiSelect
            label="Centros de custo"
            rotuloFormulario
            placeholder="Nenhum centro de custo"
            searchPlaceholder="Buscar centro de custo…"
            emptyText="Nenhum centro de custo cadastrado."
            ajuda="Onde este produto costuma ser usado. Com um só centro, as operações e as baixas de estoque o preenchem sozinhas."
            error={erros.centroCustoIds}
            contentClassName="z-[1200]"
            disabled={somenteLeitura}
            options={opcoesCentros}
            value={centroCustoIds}
            onValueChange={v => { setCentroCustoIds(v); limparErro("centroCustoIds"); }}
          />
          <MultiSelect
            label="Fornecedores do produto"
            rotuloFormulario
            placeholder="Nenhum fornecedor"
            searchPlaceholder="Buscar fornecedor…"
            emptyText="Nenhum parceiro com papel de fornecedor."
            error={erros.fornecedorIds}
            contentClassName="z-[1200]"
            disabled={somenteLeitura}
            options={opcoesFornecedores}
            value={fornecedorIds}
            onValueChange={v => { setFornecedorIds(v); limparErro("fornecedorIds"); }}
          />
        </div>
      </section>
      </fieldset>
    </form>
  </PainelCadastro>;
}
