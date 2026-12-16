import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { formatBRDateISO } from "../../../lib/hoje";
import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { SelectBuscavel, type ConsultaBuscavel } from "@/components/SelectBuscavel";
import { Button } from "@/components/ui/button";
import { classeInput } from "@/financeiro/PainelCadastro";
import { listarMaterialGenetico } from "../api";
import { SeletorMaterialCatalogo } from "../components/SeletorMaterialCatalogo";
import { listarPartidasNutricionais, type PartidaNutricional } from "../nutricao/api";
import type { MaterialGeneticoDTO } from "../types";
import type { TentativaInput } from "./api";

import { loteVazio, quantidadeVazia, unidadeFisica, type DadosOrigemTentativa } from "./origem-tentativa";

export function OpcaoComCampos({ rotulo, ativo, onChange, children }: {
  rotulo: string;
  ativo: boolean;
  onChange: (ativo: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return <div className="grid gap-3">
    <ConfirmacaoCiencia id={id} checked={ativo} onChange={onChange}>{rotulo}</ConfirmacaoCiencia>
    {ativo && children}
  </div>;
}

function filtrarOpcoes<T extends { id: string; nome: string }>({ busca, selecionadoId }: ConsultaBuscavel, opcoes: T[]) {
  const pesquisa = busca.trim().toLocaleLowerCase("pt-BR");
  const itens = opcoes.filter(opcao => selecionadoId ? opcao.id === selecionadoId : opcao.nome.toLocaleLowerCase("pt-BR").includes(pesquisa));
  return { itens, total: itens.length };
}

export type ResumoOrigemTentativa = {
  material?: { id: string; nome: string };
  produto?: { id: string; nome: string };
  lote?: { id: string; nome: string; validade: string | null };
};

export function CamposOrigemTentativa({ tipo, origem, propriedadeId, data, dados, onChange, identificacao, onResumo }: {
  tipo: TentativaInput["tipo"];
  origem: TentativaInput["origem"];
  propriedadeId?: number | null;
  data: string;
  dados: DadosOrigemTentativa;
  onChange: (patch: Partial<DadosOrigemTentativa>) => void;
  identificacao?: string;
  onResumo?: (resumo: ResumoOrigemTentativa) => void;
}) {
  const tipoMaterial = tipo === "TE" ? "EMBRIAO" : "SEMEN";
  const rotulo = (nome: string) => identificacao ? `${nome} · ${identificacao}` : nome;
  return <div className="repro-origem-material grid gap-3">
    {tipo !== "COBERTURA" && origem === "ESTOQUE" && <CamposEstoque key={`${tipo}:${propriedadeId}`} tipo={tipo} dados={dados} onChange={onChange}
      propriedadeId={propriedadeId} data={data} identificacao={identificacao} onResumo={onResumo} />}
    {tipo !== "COBERTURA" && origem !== "ESTOQUE" && <SeletorMaterialCatalogo
      tipo={tipoMaterial} propriedadeId={propriedadeId ?? undefined} valor={dados.materialId}
      rotulo={rotulo("Material genético")} placeholder={tipo === "TE" ? "Selecionar embrião" : "Selecionar sêmen"}
      onSelecionado={onResumo ? material => onResumo({ material: material ?? undefined }) : undefined}
      onChange={materialId => onChange({ materialId })} />}
    {origem === "DOCUMENTADA" && <label className="grid gap-1.5">
      {rotulo("Descreva a origem")}
      <textarea className={classeInput} required minLength={5} maxLength={1000} value={dados.justificativaSemOrigem}
        onChange={e => onChange({ justificativaSemOrigem: e.target.value })} />
    </label>}
  </div>;
}

function rotuloLote(lote: PartidaNutricional) {
  const validade = lote.validade ? formatBRDateISO(lote.validade) : "não informada";
  const nome = lote.nome?.trim();
  return nome && nome !== lote.codigo && !nome.endsWith(` — validade ${validade}`)
    ? `${lote.codigo} · ${nome}`
    : lote.codigo;
}

function CamposEstoque({ tipo, dados, onChange, propriedadeId, data, identificacao, onResumo }: {
  tipo: "IA" | "TE";
  dados: DadosOrigemTentativa;
  onChange: (patch: Partial<DadosOrigemTentativa>) => void;
  propriedadeId?: number | null;
  data: string;
  identificacao?: string;
  onResumo?: (resumo: ResumoOrigemTentativa) => void;
}) {
  const id = useId();
  const [materiais, setMateriais] = useState<MaterialGeneticoDTO[] | null>(null);
  const [partidas, setPartidas] = useState<{ produtoId: string; itens: PartidaNutricional[] } | null>(null);
  const [erroProdutos, setErroProdutos] = useState("");
  const [erroPartidas, setErroPartidas] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [revisaoPartidas, setRevisaoPartidas] = useState(0);
  const [quantidadeAberta, setQuantidadeAberta] = useState(Boolean(dados.quantidade && Number(dados.quantidade) !== 1));
  const rotulo = (nome: string) => identificacao ? `${nome} · ${identificacao}` : nome;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!propriedadeId) return;
    let ativo = true;
    setErroProdutos("");
    listarMaterialGenetico({ tipo: tipo === "TE" ? "EMBRIAO" : "SEMEN" }, propriedadeId)
      .then(itens => { if (ativo) setMateriais(itens); })
      .catch(() => { if (ativo) setErroProdutos("Não foi possível carregar os produtos do estoque."); });
    return () => { ativo = false; };
  }, [tipo, propriedadeId, revisao]);

  const opcoes = (materiais ?? []).flatMap(material => material.produtos.filter(produto => produto.ativo && Number(produto.saldo) > 0)
    .map(produto => ({
      ...produto, nome: `${produto.nome} · saldo ${produto.saldo}`, materialId: material.id,
    })));
  const produto = opcoes.find(item => item.id === dados.produtoId);
  const possuiVinculoUnico = materiais?.find(item => item.id === dados.materialId)?.produtos.length === 1;
  const produtoPlanejado = produto ?? (!dados.produtoId && possuiVinculoUnico ? opcoes.find(item => item.materialId === dados.materialId) : undefined);
  const produtoPlanejadoId = produtoPlanejado?.id;
  const unidadePlanejada = produtoPlanejado?.unidade;
  const materialPlanejadoId = produtoPlanejado?.materialId;
  const rastrearPartidas = produtoPlanejado?.rastrearPartidas;
  useEffect(() => {
    if (produtoPlanejadoId && (produtoPlanejadoId !== dados.produtoId || unidadePlanejada !== dados.unidadeProduto || rastrearPartidas !== dados.rastrearPartidas))
      onChangeRef.current({ produtoId: produtoPlanejadoId, materialId: materialPlanejadoId, unidadeProduto: unidadePlanejada, rastrearPartidas: Boolean(rastrearPartidas) });
  }, [produtoPlanejadoId, materialPlanejadoId, unidadePlanejada, rastrearPartidas, dados.produtoId, dados.unidadeProduto, dados.rastrearPartidas]);

  useEffect(() => {
    if (!dados.produtoId || !dados.rastrearPartidas || !propriedadeId) return;
    let ativo = true;
    setErroPartidas("");
    listarPartidasNutricionais(dados.produtoId, propriedadeId)
      .then(itens => { if (ativo) setPartidas({ produtoId: dados.produtoId, itens }); })
      .catch(() => { if (ativo) setErroPartidas("Não foi possível carregar os lotes do produto."); });
    return () => { ativo = false; };
  }, [dados.produtoId, dados.rastrearPartidas, propriedadeId, revisaoPartidas]);

  const lotes = partidas?.produtoId === dados.produtoId ? partidas.itens : null;
  const lote = lotes?.find(item => item.id === dados.partidaId);
  const produtoOriginal = materiais?.find(material => material.id === dados.materialId)?.produtos.find(p => p.id === dados.produtoId);
  const nomeProduto = produtoOriginal?.nome;
  const nomeLote = lote && rotuloLote(lote);
  const validadeLote = lote?.validade ?? null;
  useEffect(() => {
    onResumo?.({
      produto: nomeProduto ? { id: dados.produtoId, nome: nomeProduto } : undefined,
      lote: nomeLote ? { id: dados.partidaId, nome: nomeLote, validade: validadeLote } : undefined,
    });
  }, [onResumo, nomeProduto, dados.produtoId, nomeLote, dados.partidaId, validadeLote]);
  const vencido = lote?.validade && lote.validade.slice(0, 10) < data;
  const unidade = dados.unidadeProduto;
  const fisica = unidadeFisica(unidade);
  const quantidade = <div className="grid gap-3">
    <label className="grid gap-1.5">{rotulo(`Quantidade utilizada (${unidade === "DOSE" ? "doses" : unidade === "UN" ? "unidades" : unidade})`)}
      <input type="number" className={classeInput} min="0.001" step="0.001" value={dados.quantidade} placeholder={fisica ? "1" : undefined}
        onChange={e => onChange({ quantidade: e.target.value })} />
    </label>
    {dados.quantidade && Number(dados.quantidade) !== 1 && <label className="grid gap-1.5">
      {rotulo("Motivo da quantidade excepcional")}
      <textarea className={classeInput} minLength={5} maxLength={1000} value={dados.motivoQuantidadeExcepcional}
        onChange={e => onChange({ motivoQuantidadeExcepcional: e.target.value })} />
    </label>}
  </div>;
  if (!propriedadeId) return <p className="text-sm text-ink-3">O estoque será consultado no sítio da tentativa.</p>;
  return <div className="grid gap-3">
    {!materiais && !erroProdutos && <p role="status" className="text-sm text-ink-3">Consultando produtos do estoque…</p>}
    {materiais && <SelectBuscavel rotulo={rotulo("Produto do estoque")} valor={dados.produtoId} opcaoExterna={produto}
      placeholder={tipo === "TE" ? "Selecionar embrião" : "Selecionar sêmen"}
      contentClassName="z-[1400]" buscar={async consulta => filtrarOpcoes(consulta, opcoes)}
      onChange={(produtoId, item) => {
        const mesmaEscolhaPlanejada = !dados.produtoId && item?.materialId === dados.materialId;
        if (!mesmaEscolhaPlanejada) setQuantidadeAberta(false);
        setErroPartidas("");
        onChange({ produtoId, materialId: item?.materialId ?? "", unidadeProduto: item?.unidade ?? "", rastrearPartidas: item?.rastrearPartidas ?? false, ...loteVazio,
          ...(mesmaEscolhaPlanejada ? {} : quantidadeVazia) });
      }} />}
    {erroProdutos && <div><p role="alert">{erroProdutos}</p><Button type="button" variant="outline" onClick={() => setRevisao(v => v + 1)}>Tentar carregar produtos novamente</Button></div>}
    {dados.produtoId && dados.rastrearPartidas && !lotes && !erroPartidas && <p role="status" className="text-sm text-ink-3">Consultando lotes do produto…</p>}
    {dados.produtoId && dados.rastrearPartidas && lotes && <SelectBuscavel rotulo={rotulo("Lote de estoque")} valor={dados.partidaId}
      contentClassName="z-[1400]" buscar={async consulta => filtrarOpcoes(consulta, lotes.map(item => ({
        id: item.id, nome: `${rotuloLote(item)} · saldo ${item.saldo} · validade ${item.validade ? formatBRDateISO(item.validade) : "desconhecida"}`,
      })))} onChange={partidaId => onChange({ ...loteVazio, partidaId })} />}
    {dados.produtoId && erroPartidas && <div><p role="alert">{erroPartidas}</p><Button type="button" variant="outline" onClick={() => setRevisaoPartidas(v => v + 1)}>Tentar carregar lotes novamente</Button></div>}
    {lote && !lote.validade && <ConfirmacaoCiencia id={`${id}-validade`} checked={dados.cienciaValidadeDesconhecida}
      onChange={cienciaValidadeDesconhecida => onChange({ cienciaValidadeDesconhecida })}>
      Estou ciente de que a validade do lote não foi informada.
    </ConfirmacaoCiencia>}
    {vencido && <OpcaoComCampos rotulo={rotulo("Documentar uso excepcional de material vencido")}
      ativo={dados.documentacaoExcepcional} onChange={documentacaoExcepcional => onChange({ documentacaoExcepcional, motivoDocumentacaoExcepcional: "" })}>
      <label className="grid gap-1.5">{rotulo("Motivo da documentação excepcional")}
        <textarea className={classeInput} minLength={5} maxLength={1000} value={dados.motivoDocumentacaoExcepcional}
          onChange={e => onChange({ motivoDocumentacaoExcepcional: e.target.value })} />
      </label>
    </OpcaoComCampos>}
    {dados.produtoId && unidade && (!fisica ? quantidade : tipo === "IA" && <OpcaoComCampos
      rotulo={rotulo("Informar quantidade excepcional")} ativo={quantidadeAberta} onChange={ativo => {
        setQuantidadeAberta(ativo);
        if (!ativo) onChange(quantidadeVazia);
      }}>{quantidade}</OpcaoComCampos>)}
  </div>;
}
