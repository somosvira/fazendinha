import { assinaturaCadastroAnimal, chaveCacheAnimal, gravarCacheAnimal, lerCacheAnimal, removerCacheAnimal } from "./cacheCadastroAnimal";
import { ModalCadastroAnimal } from "../pecuaria/rebanho/forms/ModalCadastroAnimal";
// Seção "Animais" da compra de animais (FormOperacao.tsx). O cadastro de cada animal é o MESMO da
// página Novo animal (pecuaria/rebanho/forms/CadastroAnimal.tsx), aberto em modal: ao confirmar, o
// animal vira uma linha de resumo na operação, com os campos financeiros do item. A operação só
// cadastra o animal no Rebanho quando é confirmada — aqui nada chama a API de cadastro.
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AjudaCampo } from "@/components/Dica";
import { Input } from "@/components/ui/input";
import { Button as UiButton } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { EsqueletoFormulario } from "../components/Esqueleto";
import { CadastroAnimalCampos, formAnimalInicial, useCadastroAnimal, type AnimalPayload, type FormAnimal, type SitioFixo } from "../pecuaria/rebanho/forms/CadastroAnimal";
import type { Aptidao, Sexo } from "../pecuaria/rebanho/types";
import { CAMPO, CampoErro, SELECT } from "./CamposOperacao";
import { brl, Button, Empty, ErrorBox } from "./financeiro-ui";
import { SelectCampo } from "./SelectCampo";
import type { Categoria, ConfiguracoesFinanceiras, Operacao } from "./novo-api";
import { linkFichaAnimal } from "../pecuaria/rebanho/lib/navegacao";
import { formatarCentavos, itemPrecoAnimal, precoMedioDoLote, reaisParaCentavos, ROTULO_UNIDADE_PRECO, type UnidadePrecoAnimal, type ValorItemAnimal } from "./lib/compra-animais";

export const PREFIXO_ANIMAL_COMPRA = "animal-compra";

/** Animal já confirmado no modal, com os campos financeiros do item da compra. */
export type AnimalCompraForm = {
  id: number;
  /** Correção: o animal já existe no Rebanho (o item vai com `animalId`, sem cadastro). */
  animalId?: string;
  /** Animal novo: tudo o que foi preenchido no cadastro — reabre o modal para editar. */
  cadastro?: FormAnimal;
  /** Animal novo: corpo do cadastro enviado em `itens[].animal`. */
  payload?: AnimalPayload;
  /** A data de entrada acompanha a data da operação enquanto o usuário não a muda no cadastro. */
  entradaSegueOperacao?: boolean;
  /** Na correção, o detalhe da compra original traz brinco, nome, sexo, raça (rótulo da composição) e finalidade; sem peso de entrada (`undefined`). */
  resumo: { brinco: string; nome: string | null; sexo?: Sexo; composicao?: string; aptidao?: Aptidao; pesoEntradaKg?: number | null };
  pesoPago: string;
  preco: string;
  categoriaId: string;
  centroCustoId: string;
  elegivelDesconto?: boolean;
};

export type ErroAnimalApi = { campo: string; mensagem: string };

const ROTULO_SEXO: Record<Sexo, string> = { F: "Fêmea", M: "Macho" };
const ROTULO_APTIDAO: Record<Aptidao, string> = { LEITE: "Leite", CORTE: "Corte", REPRODUCAO: "Reprodução" };
const UNIDADES: UnidadePrecoAnimal[] = ["CABECA", "KG", "ARROBA", "LOTE"];
const UNIDADE_PRECO_CURTA: Record<Exclude<UnidadePrecoAnimal, "LOTE">, string> = { CABECA: "cabeça", KG: "kg", ARROBA: "arroba" };

export const fmtKg = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;

/** O que falta no preço de um animal (vazio quando está completo). */
export function pendenciaPrecoAnimal(unidade: UnidadePrecoAnimal, animal: Pick<AnimalCompraForm, "pesoPago" | "preco">, valor: ValorItemAnimal | null): string {
  if (unidade === "LOTE") return valor ? valor.centavos > 0 ? "" : "O valor do lote é pequeno demais para dividir entre os animais." : "Informe o valor total do lote.";
  if (unidade !== "CABECA" && !(Number(animal.pesoPago) > 0)) return "Informe o peso pago deste animal.";
  if (!valor || animal.preco.trim() === "") return "Informe o preço deste animal.";
  return valor.centavos > 0 ? "" : "O valor deste animal precisa ser maior que zero.";
}

/** Categoria única dos animais (#395): a escolhida no bloco de preço; sem ela, a que o animal já tinha (correção). */
export const categoriaEfetivaAnimal = (categoriaAnimais: string, animal: Pick<AnimalCompraForm, "categoriaId">) => categoriaAnimais || animal.categoriaId;

/** Categoria comum a todos os animais ("" se algum está sem categoria ou se diferem). */
export function categoriaComumDosAnimais(animais: Pick<AnimalCompraForm, "categoriaId">[]): string {
  const categorias = new Set(animais.map((animal) => animal.categoriaId));
  return categorias.size === 1 ? [...categorias][0] : "";
}

/** Categoria que a compra nova já traz escolhida: a "Aquisição de animais" dos cadastros padrão, se ativa. */
export const categoriaPadraoAnimais = (categorias: Categoria[]) =>
  categorias.find((c) => c.ativo && c.nome.trim().toLocaleLowerCase("pt-BR") === "aquisição de animais")?.id ?? "";

/** Categorias do seletor agrupadas pelo grupo financeiro; o grupo da escolhida vem primeiro. */
export function gruposDeCategorias(categorias: Categoria[], escolhida: string): [string, Categoria[]][] {
  const grupos = new Map<string, { ordem: number; categorias: Categoria[] }>();
  for (const c of [...categorias].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"))) {
    const nome = c.grupo?.nome ?? "Outras";
    const grupo = grupos.get(nome) ?? { ordem: c.grupo?.ordem ?? Number.MAX_SAFE_INTEGER, categorias: [] };
    grupo.categorias.push(c);
    grupos.set(nome, grupo);
  }
  const daEscolhida = categorias.find((c) => c.id === escolhida)?.grupo?.nome ?? null;
  return [...grupos].sort(([a, ga], [b, gb]) => Number(b === daEscolhida) - Number(a === daEscolhida) || ga.ordem - gb.ordem || a.localeCompare(b, "pt-BR")).map(([nome, g]) => [nome, g.categorias]);
}

/** Correção de compra lançada com categorias diferentes por animal: quantos animais em cada uma. */
export function categoriasDistintas(animais: Pick<AnimalCompraForm, "categoriaId">[]): Map<string, number> {
  const contagem = new Map<string, number>();
  for (const animal of animais) contagem.set(animal.categoriaId, (contagem.get(animal.categoriaId) ?? 0) + 1);
  return contagem;
}

export function SecaoAnimais({
  categoriaAnimais, onCategoriaAnimais, animais, valores, unidade, onUnidade, valorLote, onValorLote, sitio, motivoSemSitio, dataOperacao, config, porItem, centroCustoOperacao,
  campoInvalido, limparCampoInvalido, erros, correcao = false, contextoCache, rascunhoCacheId, onAdicionar, onSalvar, onAtualizar, onRemover,
}: {
  /** Categoria financeira de todos os animais; "" na correção mantém a de cada animal. */
  categoriaAnimais: string;
  onCategoriaAnimais: (categoriaId: string) => void;
  animais: AnimalCompraForm[];
  valores: (ValorItemAnimal | null)[];
  unidade: UnidadePrecoAnimal;
  onUnidade: (unidade: UnidadePrecoAnimal) => void;
  valorLote: string;
  onValorLote: (valor: string) => void;
  /** Sítio da operação; `null` enquanto não dá para definir (ver `motivoSemSitio`). */
  sitio: SitioFixo | null;
  motivoSemSitio: string;
  dataOperacao: string;
  config: ConfiguracoesFinanceiras;
  porItem: boolean;
  centroCustoOperacao: string;
  campoInvalido: string | null;
  limparCampoInvalido: (campo: string) => void;
  /** Recusas da API por animal (índice do animal na lista). */
  erros: Record<number, ErroAnimalApi>;
  /** Correção de uma compra: os animais são os da original; só os dados da compra mudam. */
  correcao?: boolean;
  contextoCache: string | null; rascunhoCacheId: string | null;
  onAdicionar: (animal: Omit<AnimalCompraForm, "id">) => void;
  /** Substitui o cadastro de um animal já resumido, mantendo seus campos financeiros. */
  onSalvar: (id: number, cadastro: Pick<AnimalCompraForm, "cadastro" | "payload" | "entradaSegueOperacao" | "resumo">) => void;
  onAtualizar: (id: number, patch: Partial<AnimalCompraForm>) => void;
  onRemover: (id: number) => void;
}) {
  const [modal, setModal] = useState<{ id: number | null; erro?: ErroAnimalApi } | null>(null);
  const emEdicao = modal?.id != null ? animais.find((animal) => animal.id === modal.id) ?? null : null;
  const total = valores.reduce((soma, valor) => soma + (valor?.centavos ?? 0), 0);
  const lote = unidade === "LOTE";
  const erroSecao = campoInvalido === "animais";
  const erroLote = campoInvalido === "valorLote";
  const ultimo = animais.at(-1);
  const totalLote = lote ? reaisParaCentavos(valorLote) : null;
  const precoMedio = animais.length ? precoMedioDoLote(lote ? totalLote ?? 0 : total, animais.length) : null;
  const pesoPagoTotal = unidade === "KG" || unidade === "ARROBA" ? animais.reduce((soma, animal) => soma + (Number(animal.pesoPago) > 0 ? Number(animal.pesoPago) : 0), 0) : 0;
  const categoriasAtivas = config.categorias.filter((c) => c.ativo);
  const nomeCategoria = (id: string) => config.categorias.find((c) => c.id === id)?.nome ?? "Sem categoria";
  const mistas = correcao && !categoriaAnimais ? categoriasDistintas(animais) : new Map<string, number>();
  const categoriasMistas = mistas.size > 1;
  /** A compra original tinha categorias diferentes: "" mantém a de cada animal, mesmo depois de escolher uma. */
  const originalMista = correcao && categoriasDistintas(animais).size > 1;
  const erroCategoria = campoInvalido === "categoriaAnimais";

  return <section id="secao-animais" tabIndex={-1} className="outline-none">
    <div aria-labelledby="titulo-preco-animais" role="group" className="mb-6 grid gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h4 id="titulo-preco-animais" className="text-sm font-semibold text-ink">Preço e categoria dos animais</h4>
      {categoriasMistas && <div role="note" className="rounded-lg border border-border bg-[var(--fin-warning-bg,var(--muted))] p-3 text-sm">
        <p><strong>Esta compra foi lançada com categorias diferentes por animal.</strong> Ela continua assim até você escolher uma categoria única. Nenhum valor muda.</p>
        <ul className="mt-2 list-disc space-y-0.5 pl-5">{[...mistas].map(([id, quantidade]) => <li key={id || "sem"}>{quantidade} {quantidade === 1 ? "animal" : "animais"} em <strong>{nomeCategoria(id)}</strong></li>)}</ul>
      </div>}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium">{originalMista ? "Usar uma categoria para todos" : correcao ? "Categoria financeira" : "Categoria financeira *"}
          <SelectCampo id="campo-categoriaAnimais" aria-label="Categoria financeira dos animais" aria-invalid={erroCategoria || undefined} aria-describedby={erroCategoria ? "erro-categoriaAnimais" : undefined} className={SELECT + (erroCategoria ? " border-destructive ring-2 ring-destructive/20" : "")} value={categoriaAnimais} onValueChange={(valorSelecionado) => { onCategoriaAnimais(valorSelecionado); limparCampoInvalido("categoriaAnimais"); }}>
            {(correcao || !categoriaAnimais) && <option value="">{originalMista ? "Manter a categoria de cada animal" : correcao ? "Sem categoria" : "Selecione"}</option>}
            {gruposDeCategorias(categoriasAtivas, categoriaAnimais).map(([grupo, categorias]) => <optgroup key={grupo} label={grupo}>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}
          </SelectCampo>
          {erroCategoria && <CampoErro id="erro-categoriaAnimais">Escolha a categoria financeira dos animais.</CampoErro>}
        </label>
        <div className="text-sm font-medium">
          <span id="rotulo-unidade-preco" className="flex items-center gap-0.5">Como o preço foi combinado *<AjudaCampo rotulo="Sobre a forma de preço" texto={lote ? "O valor do lote é dividido igualmente entre os animais; os centavos que sobram ficam no último. Trocar a forma de preço limpa os preços já digitados." : "Por cabeça, kg ou arroba, o preço é digitado em cada animal e o total é a soma. Trocar a forma de preço limpa os preços já digitados."} /></span>
          <RadioGroup value={unidade} onValueChange={(valor) => onUnidade(valor as UnidadePrecoAnimal)} aria-labelledby="rotulo-unidade-preco" className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
            {UNIDADES.map((opcao) => <label key={opcao} className="flex min-h-6 items-center gap-1.5 font-normal"><RadioGroupItem value={opcao} /> {ROTULO_UNIDADE_PRECO[opcao]}</label>)}
          </RadioGroup>
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg bg-[var(--fin-positive-bg)] px-4 py-3">
        {lote
          ? <label className="block w-full max-w-xs text-sm font-semibold">Valor total do lote (R$) *<Input id="campo-valorLote" aria-label="Valor total do lote" aria-invalid={erroLote || undefined} aria-describedby={erroLote ? "erro-valorLote" : undefined} min="0" step="0.01" type="number" className={CAMPO + " bg-card text-lg font-semibold" + (erroLote ? " border-destructive ring-2 ring-destructive/20" : "")} value={valorLote} onChange={(e) => { onValorLote(e.target.value); limparCampoInvalido("valorLote"); }} />{erroLote && <CampoErro id="erro-valorLote">Informe o valor total do lote.</CampoErro>}</label>
          : <div role="status" aria-label="Total dos animais"><span className="block text-sm font-semibold">Total dos animais</span><strong className="block text-2xl tabular-nums">{brl(total / 100)}</strong><span className="block text-xs text-ink-3">{unidade === "CABECA" ? "Soma do preço de cada animal" : unidade === "KG" ? "Soma de peso × preço de cada animal" : "Soma de arrobas × preço de cada animal"}</span></div>}
        <div role="status" aria-label="Preço médio por animal" className="text-right text-sm"><span className="block text-ink-3">Média por animal</span><strong className="block text-lg tabular-nums">{precoMedio === null ? "—" : brl(precoMedio / 100)}</strong><span className="block text-xs text-ink-3">{animais.length} {animais.length === 1 ? "animal" : "animais"}{pesoPagoTotal > 0 ? ` · ${fmtKg(pesoPagoTotal)}` : ""}{lote ? " · calculada" : ""}</span></div>
      </div>
    </div>

    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">Animais{animais.length > 0 && ` (${animais.length})`}<AjudaCampo rotulo="Sobre os animais da compra" texto={correcao ? "São os animais da compra original: continuam os mesmos no Rebanho (os que estavam baixados pelo estorno voltam ao rebanho). Aqui só mudam os dados da compra; corrija os dados do animal na ficha." : "Cada animal é cadastrado no Rebanho quando a compra é confirmada. Nada é cadastrado antes disso."} /></h3>
      </div>
      {!correcao && <Button type="button" secondary disabled={!sitio} onClick={() => setModal({ id: null })}><Plus size={15} /> Adicionar animal</Button>}
    </div>
    {!correcao && !sitio && <p role="status" className="mb-4 rounded-lg border border-border bg-muted p-3 text-sm text-[var(--warn)]">{motivoSemSitio}</p>}

    {animais.length === 0
      ? <div id="lista-animais" className={erroSecao ? "rounded-xl ring-2 ring-destructive/30" : undefined}><Empty>Nenhum animal adicionado.</Empty></div>
      : <ul aria-label="Animais da compra" className="space-y-3">{animais.map((animal, indice) => {
        const valor = valores[indice] ?? null;
        const pendencia = pendenciaPrecoAnimal(unidade, animal, valor);
        const erroApi = erros[indice];
        const invalidoLocal = campoInvalido === `animal-${animal.id}` && !!pendencia;
        const destacado = invalidoLocal || !!erroApi;
        const campoCentro = `itens.${indice}.centroCustoId`;
        const centroInvalido = campoInvalido === campoCentro;
        const { resumo } = animal;
        const rotulo = resumo.brinco;
        return <li key={animal.id} id={`animal-${animal.id}`} tabIndex={-1} aria-invalid={destacado || undefined} className={`rounded-xl border p-4 outline-none ${destacado ? "border-destructive bg-[var(--fin-danger-bg)] ring-2 ring-destructive/20" : "border-border bg-muted"}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <strong className="break-words text-sm">Animal {resumo.brinco}</strong>{resumo.nome && <span className="text-sm text-ink-3"> · {resumo.nome}</span>}
              {animal.animalId && <p className="mt-1 text-sm text-ink-3"><a className="font-semibold underline" href={linkFichaAnimal(animal.animalId)} target="_blank" rel="noopener noreferrer" aria-label={`Dados do animal ${rotulo} na ficha (abre em nova aba)`}>Dados do animal na ficha</a></p>}
              {(!animal.animalId || resumo.sexo) && <p className="mt-1 break-words text-sm text-ink-3">{resumo.sexo ? ROTULO_SEXO[resumo.sexo] : "Sexo não informado"} · {resumo.composicao || "Raça não informada"} · {resumo.aptidao ? ROTULO_APTIDAO[resumo.aptidao] : "Finalidade não informada"}{resumo.pesoEntradaKg !== undefined && <> · {resumo.pesoEntradaKg !== null ? `${fmtKg(resumo.pesoEntradaKg)} na entrada` : "Sem peso de entrada"}</>}</p>}
            </div>
            {!correcao && <div className="flex shrink-0 gap-1">
              <UiButton type="button" variant="ghost" aria-label={`Editar animal ${rotulo}`} onClick={() => setModal({ id: animal.id })} className="min-h-11 min-w-11 rounded-lg p-2 hover:bg-card"><Pencil size={16} /></UiButton>
              <UiButton type="button" variant="ghost" aria-label={`Remover animal ${rotulo}`} onClick={() => onRemover(animal.id)} className="min-h-11 min-w-11 rounded-lg p-2 text-destructive hover:bg-[var(--fin-danger-bg)]"><Trash2 size={16} /></UiButton>
            </div>}
          </div>
          {erroApi && <div className="mt-3 flex flex-wrap items-center gap-3"><CampoErro className="mt-0">{erroApi.mensagem}</CampoErro>{erroApi.campo.startsWith("animal.") && <Button type="button" secondary onClick={() => setModal({ id: animal.id, erro: erroApi })}>Corrigir no cadastro</Button>}</div>}
          {invalidoLocal && !erroApi && <CampoErro className="mt-3">{pendencia}</CampoErro>}
          <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
            {unidade !== "CABECA" && !lote && <label className="block w-full text-sm font-medium">Peso pago (kg) *<Input aria-label={`Peso pago do animal ${rotulo}`} min="0.001" step="0.001" type="number" className={CAMPO} value={animal.pesoPago} onChange={(e) => { onAtualizar(animal.id, { pesoPago: e.target.value }); limparCampoInvalido(`animal-${animal.id}`); }} /></label>}
            {!lote && <label className="block w-full text-sm font-medium">Preço por {UNIDADE_PRECO_CURTA[unidade as Exclude<UnidadePrecoAnimal, "LOTE">]} (R$) *<Input aria-label={`Preço do animal ${rotulo}`} min="0" step="0.0001" type="number" className={CAMPO} value={animal.preco} onChange={(e) => { onAtualizar(animal.id, { preco: e.target.value }); limparCampoInvalido(`animal-${animal.id}`); }} /></label>}
            <div className="w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm"><span className="text-ink-3">{lote ? "Valor rateado" : "Valor do animal"}</span><output aria-label={`Valor do animal ${rotulo}`} className="float-right font-semibold">{valor ? brl(valor.centavos / 100) : "—"}</output>{valor && unidade !== "CABECA" && !lote && <span className="mt-1 block text-xs text-ink-3">{valor.quantidade.replace(".", ",")} {valor.unidade}</span>}</div>
            {categoriasMistas && <div className="w-full text-sm"><span className="block font-medium">Categoria atual</span><span className="mt-1 block py-2">{nomeCategoria(animal.categoriaId)}</span></div>}
            {porItem && <label className="block w-full text-sm font-medium">Centro de custo<SelectCampo id={`campo-itens-${indice}-centroCustoId`} aria-label={`Centro de custo do animal ${rotulo}`} aria-invalid={centroInvalido || undefined} aria-describedby={centroInvalido ? `erro-${campoCentro}` : undefined} className={SELECT + (centroInvalido ? " border-destructive ring-2 ring-destructive/20" : "")} value={animal.centroCustoId} onValueChange={(valorSelecionado) => { onAtualizar(animal.id, { centroCustoId: valorSelecionado }); limparCampoInvalido(campoCentro); }}><option value="">Padrão da operação{centroCustoOperacao ? ` (${config.centrosCusto.find((c) => String(c.id) === centroCustoOperacao)?.nome ?? ""})` : ""}</option>{config.centrosCusto.filter((centro) => centro.ativo).map((centro) => <option key={centro.id} value={centro.id}>{centro.nome}</option>)}</SelectCampo>{centroInvalido && <CampoErro id={`erro-${campoCentro}`}>Informe o centro de custo deste animal ou um centro padrão para a operação.</CampoErro>}</label>}
          </div>
        </li>;
      })}</ul>}
    {erroSecao && <CampoErro id="erro-animais" className="mt-3">{sitio ? "Adicione ao menos um animal à compra." : motivoSemSitio}</CampoErro>}

    {!correcao && modal && sitio && <ModalAnimalCompra
      key={modal.id ?? "novo"}
      sitio={sitio}
      dataOperacao={dataOperacao}
      inicial={emEdicao}
      erro={modal.erro}
      chaveCache={contextoCache ? chaveCacheAnimal(contextoCache, rascunhoCacheId, modal.id == null ? "novo" : `edicao:${modal.id}`) : null}
      brincosReservados={animais.filter((animal) => animal.id !== modal.id).map((animal) => animal.resumo.brinco)}
      onFechar={() => setModal(null)}
      onConfirmar={(resultado) => {
        if (emEdicao) onSalvar(emEdicao.id, resultado);
        else onAdicionar({ ...resultado, pesoPago: "", preco: "", categoriaId: categoriaAnimais, centroCustoId: porItem ? ultimo?.centroCustoId ?? "" : "" });
        setModal(null);
      }}
    />}
  </section>;
}

/** Modal com o cadastro compartilhado. "Confirmar" valida como o cadastro e só devolve os dados. */
function ModalAnimalCompra({ sitio, dataOperacao, inicial, erro, brincosReservados, chaveCache, onFechar, onConfirmar }: {
  sitio: SitioFixo;
  dataOperacao: string;
  inicial: AnimalCompraForm | null;
  erro?: ErroAnimalApi;
  brincosReservados: string[];
  chaveCache: string | null;
  onFechar: () => void;
  onConfirmar: (resultado: Pick<AnimalCompraForm, "cadastro" | "payload" | "entradaSegueOperacao" | "resumo">) => void;
}) {
  const errosIniciais = erro?.campo.startsWith("animal.") ? { [erro.campo.slice("animal.".length).split(".")[0]]: erro.mensagem } : undefined;
  const baseCache = inicial?.cadastro ? assinaturaCadastroAnimal(inicial.cadastro) : "novo";
  const [formInicial] = useState(() => lerCacheAnimal(chaveCache, baseCache, dataOperacao));
  const cadastro = useCadastroAnimal({
    prefixo: PREFIXO_ANIMAL_COMPRA, sitioFixo: sitio, dataEntradaInicial: dataOperacao, brincosReservados, errosIniciais,
    valorInicial: formInicial ?? (inicial?.cadastro ? { ...inicial.cadastro, dataEntrada: inicial.entradaSegueOperacao ? dataOperacao : inicial.cadastro.dataEntrada } : null),
  });
  const { catalogos, erroCatalogos, categoriaPrevista } = cadastro;
  const [revisaoCampos, setRevisaoCampos] = useState(0);
  const [baseForm] = useState(() => inicial?.cadastro ? { ...inicial.cadastro, dataEntrada: inicial.entradaSegueOperacao ? dataOperacao : inicial.cadastro.dataEntrada } : formAnimalInicial(dataOperacao));
  const naoGravar = useRef(false);
  useEffect(() => { if (naoGravar.current) { naoGravar.current = false; return; } if (assinaturaCadastroAnimal(cadastro.form) !== assinaturaCadastroAnimal(baseForm)) gravarCacheAnimal(chaveCache, baseCache, cadastro.form, dataOperacao); else removerCacheAnimal(chaveCache); }, [cadastro.form, chaveCache, baseCache, baseForm, dataOperacao]);

  // A recusa da API aponta um campo: leva até ele assim que o cadastro carrega.
  useEffect(() => {
    if (catalogos && errosIniciais) cadastro.irParaPrimeiroErro(errosIniciais);
    // só na abertura, quando os campos passam a existir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!catalogos]);

  const confirmar = () => {
    const validacao = cadastro.validar();
    cadastro.setErros(validacao);
    if (Object.keys(validacao).length) { cadastro.irParaPrimeiroErro(validacao); return; }
    const payload = cadastro.montarPayload();
    removerCacheAnimal(chaveCache);
    onConfirmar({
      cadastro: cadastro.form,
      payload,
      entradaSegueOperacao: cadastro.form.dataEntrada === dataOperacao,
      resumo: { brinco: payload.brinco, nome: payload.nome ?? null, sexo: payload.sexo, composicao: cadastro.rotuloComposicao(), aptidao: payload.aptidao, pesoEntradaKg: payload.pesoEntradaKg ?? null },
    });
  };

  return <ModalCadastroAnimal
    titulo={inicial ? `Editar animal ${inicial.resumo.brinco}` : "Adicionar animal"}
    contexto={`Compra de animais · ${sitio.nome}.`}
    onFechar={onFechar}
    rodape={<div className="flex flex-wrap items-center justify-end gap-3">
      {categoriaPrevista && <span className="mr-auto text-sm">Categoria prevista: <strong>{categoriaPrevista.nome}</strong></span>}
      {assinaturaCadastroAnimal(cadastro.form) !== assinaturaCadastroAnimal(baseForm) && <Button type="button" secondary onClick={() => { removerCacheAnimal(chaveCache); naoGravar.current = true; cadastro.resetarForm(baseForm); cadastro.setErros(errosIniciais ?? {}); setRevisaoCampos(v => v + 1); }}>Limpar</Button>}
      <Button type="button" secondary onClick={onFechar}>Cancelar</Button>
      <Button type="button" disabled={!catalogos} onClick={confirmar}>Adicionar à compra</Button>
    </div>}
  >
    {/* O modal é um portal React dentro do formulário da operação: o envio daqui não pode subir até lá. */}
    <form noValidate onSubmit={(evento) => { evento.preventDefault(); evento.stopPropagation(); confirmar(); }} className="space-y-7 p-5 sm:p-6 [&>section+section]:border-t [&>section+section]:border-border [&>section+section]:pt-5">
      <ErrorBox erro={erroCatalogos} />
      {!catalogos && !erroCatalogos && <EsqueletoFormulario label="Carregando cadastro" campos={8} />}
      <CadastroAnimalCampos key={revisaoCampos} cadastro={cadastro} />
    </form>
  </ModalCadastroAnimal>;
}

/**
 * Seção Animais de uma correção: os animais e os dados da compra vêm do detalhe da operação original.
 * Unidade e preços saem de `unidade`/`valorUnitario`/`valorTotal` do item; na original por cabeça não dá
 * para saber se o preço foi por cabeça ou por lote, então volta por cabeça (o usuário pode trocar).
 */
export function animaisDaCompraOriginal(operacao: Pick<Operacao, "itens" | "composicaoComercial" | "precoAnimais">): { animais: AnimalCompraForm[]; unidade: UnidadePrecoAnimal; valorLote?: string } {
  const deAnimal = operacao.itens.filter((item) => item.animalId);
  const pelaUnidade: UnidadePrecoAnimal = deAnimal[0]?.unidade === "kg" ? "KG" : deAnimal[0]?.unidade === "@" ? "ARROBA" : "CABECA";
  // A forma de preço gravada (#395) vale; compras anteriores a ela saem da unidade dos itens ("cab" volta por cabeça).
  const lote = operacao.precoAnimais === "LOTE" && pelaUnidade === "CABECA";
  const unidade: Exclude<UnidadePrecoAnimal, "LOTE"> = pelaUnidade;
  const animais = deAnimal.map((item, indice): AnimalCompraForm => {
    const comercial = operacao.composicaoComercial?.itens.find((parte) => parte.ordem === item.ordem);
    const bruto = comercial?.bruto ?? item.valorTotal ?? "";
    const quantidade = Number(item.quantidade);
    let pesoPago = "", preco = "";
    if (unidade === "CABECA") preco = bruto;
    else {
      const unitario = comercial ? (quantidade > 0 ? Number(bruto) / quantidade : 0) : Number(item.valorUnitario);
      preco = unitario > 0 ? String(Number(unitario.toFixed(4))) : "";
      // arroba = peso ÷ 15 com 3 casas: o peso exato sai do valor ÷ preço, não da quantidade arredondada
      const pesoKg = unidade === "KG" ? quantidade : unitario > 0 && Number(bruto) > 0 ? Number(bruto) * 15 / unitario : quantidade * 15;
      pesoPago = pesoKg > 0 ? String(Number(pesoKg.toFixed(3))) : "";
      // O servidor grava valorUnitario = valor ÷ quantidade (ex.: 299,9963/@). Se o preço com 2 casas
      // e o peso derivado dele reproduzem os mesmos centavos e a mesma quantidade, mostra esses números.
      const precoRedondo = unitario > 0 ? Number(unitario.toFixed(2)) : 0;
      const pesoRedondo = unidade === "KG" ? quantidade : precoRedondo > 0 ? Number((Number(bruto) * 15 / precoRedondo).toFixed(3)) : 0;
      const conferido = precoRedondo > 0 ? itemPrecoAnimal({ unidade, preco: precoRedondo, pesoPagoKg: pesoRedondo }) : null;
      if (conferido && conferido.centavos === reaisParaCentavos(bruto) && Number(conferido.quantidade) === quantidade) {
        preco = String(precoRedondo); pesoPago = String(pesoRedondo);
      }
    }
    return {
      id: indice + 1, animalId: item.animalId!, resumo: {
        brinco: item.animal?.brinco ?? item.descricao.replace(/^Animal\s+/, ""), nome: item.animal?.nome ?? null,
        ...(item.animal ? { sexo: item.animal.sexo, composicao: item.animal.rotuloComposicao, aptidao: (item.animal.aptidao as Aptidao | null) ?? undefined } : {}),
      },
      pesoPago, preco, categoriaId: item.categoriaId ?? "", centroCustoId: item.centroCustoId ?? "", elegivelDesconto: comercial?.elegivel,
    };
  });
  if (!lote) return { animais, unidade };
  const totalCentavos = animais.reduce((soma, animal) => soma + (reaisParaCentavos(animal.preco) ?? 0), 0);
  return { animais: animais.map((animal) => ({ ...animal, preco: "" })), unidade: "LOTE", valorLote: formatarCentavos(totalCentavos) };
}
