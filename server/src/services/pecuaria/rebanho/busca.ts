import type { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";

import { carregarFatos } from "./busca-fatos.js";
import { comparar, predicado, type Consulta, type Valor } from "./busca.calc.js";
import { carregarRegras, manualDe, PARTOS_DA_CATEGORIA, SELECT_MANUAL_ABERTA } from "./categorias.js";
import { avaliarCategoria } from "./categoria.calc.js";
import { agregarPainel, mapearAnimalResumo, type AnimalResumo } from "./mappers.js";
import { resolverPapelReprodutivo } from "./papel-reprodutivo.calc.js";
import { totalPartosCategoria } from "./partos.calc.js";
import { hojeFazendaDate } from "./regras.js";

const baixa = {
  VENDA: "Venda",
  ABATE: "Abate",
  MORTE: "Morte",
  DOACAO: "Doação",
  EXTRAVIO: "Extravio",
  NAO_DETERMINADO: "Tipo não determinado na origem",
  CADASTRO_INDEVIDO: "Cadastro indevido",
  COMPRA_ESTORNADA: "Compra estornada",
};
const finalidade = { LEITE: "Leite", CORTE: "Corte", REPRODUCAO: "Reprodução" };
const papeis = { NENHUM: "Nenhum", DOADORA: "Doadora", RECEPTORA: "Receptora" };
const local = {
  desde: true,
  propriedade: { select: { id: true, nome: true } },
  lote: { select: { id: true, nome: true } },
};
const ordem = [{ desde: "desc" as const }, { criadoEm: "desc" as const }, { id: "desc" as const }];
type Linha = AnimalResumo & { valores: Record<string, Valor>; nascimentoEstimado: boolean };

export function escopoBusca(q: Consulta, sitio: number | null, referencia: Date): Prisma.AnimalWhereInput {
  const naData = { desde: { lte: referencia }, OR: [{ ate: null }, { ate: { gt: referencia } }] };
  const saida = { estornadaEm: null, data: { lte: referencia } };
  const ativos = {
    localizacoes: { some: { ...naData, propriedadeId: sitio ?? undefined } },
    baixas: { none: saida },
  };
  const baixados = {
    baixas: { some: { ...saida, ...(sitio == null ? {} : { localizacaoFechada: { propriedadeId: sitio } }) } },
  };
  const situacao = q.filtros.status;
  const apenasAtivos = q.somenteAtivos || (Array.isArray(situacao) && situacao.length === 1 && situacao[0] === "Ativo");
  const apenasBaixados = !apenasAtivos && Array.isArray(situacao) && situacao.length === 1 && situacao[0] === "Baixado";
  const condicoes: Prisma.AnimalWhereInput[] = [
    apenasAtivos ? ativos : apenasBaixados ? baixados : { OR: [ativos, baixados] },
    { sexo: q.sexo, dataEntrada: { lte: referencia } },
  ];
  if (q.animalIds) condicoes.push({ id: { in: q.animalIds } });
  if (q.excluirAnimalId) condicoes.push({ id: { not: q.excluirAnimalId } });
  if (q.excluirLoteId) condicoes.push({ NOT: { localizacoes: { some: { ...naData, loteId: q.excluirLoteId } } } });
  if (q.busca) {
    const termo = { contains: q.busca.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    condicoes.push({
      OR: [
        { brinco: termo },
        { nome: termo },
        { brincoEletronico: termo },
        { sisbov: termo },
        { registrosGenealogicos: { some: { registro: termo } } },
      ],
    });
  }
  return { AND: condicoes };
}

async function lerBase(q: Consulta, sitio: number | null, data: Date) {
  const vigente = { desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }] };
  const selecaoPesagens = (referencia: Date) => ({
    where: {
      data: { lte: referencia },
      precisao: { notIn: ["ESTIMADO", "INFORMADO"] },
      contextoHistorico: { not: "EXTERNO" },
    },
    orderBy: [{ data: "desc" as const }, { id: "desc" as const }],
    take: 2,
    select: { pesoKg: true, data: true },
  });
  const [regras, animais] = await Promise.all([
    carregarRegras(),
    prisma.animal.findMany({
      where: escopoBusca(q, sitio, data),
      select: {
        id: true,
        sexo: true,
        nome: true,
        brinco: true,
        dataEntrada: true,
        dataNascimento: true,
        nascimentoEstimado: true,
        origem: true,
        identificacaoProvisoria: true,
        partosAntesDaEntrada: true,
        brincoEletronico: true,
        sisbov: true,
        registrosGenealogicos: { select: { registro: true } },
        ...PARTOS_DA_CATEGORIA,
        categoriasManuais: {
          where: { desde: { lte: data } },
          select: { ...SELECT_MANUAL_ABERTA.select, desde: true, ate: true },
          orderBy: ordem,
        },
        composicao: { select: { fracao64: true, raca: { select: { sigla: true, nome: true } } } },
        localizacoes: { where: vigente, select: local, take: 1, orderBy: ordem },
        destinos: { where: vigente, select: { aptidao: true }, take: 1, orderBy: ordem },
        papeisReprodutivos: { where: { revogadoEm: null } },
        baixas: {
          where: { estornadaEm: null, data: { lte: data } },
          take: 1,
          orderBy: [{ data: "desc" }, { id: "desc" }],
          select: {
            data: true,
            tipo: true,
            motivo: { select: { nome: true } },
            localizacaoFechada: { select: local },
            destinoFechado: { select: { aptidao: true } },
          },
        },
        pesagens: selecaoPesagens(data),
      },
    }),
  ]);
  // A baixa congela a leitura. Se há pesagens posteriores no histórico,
  // consultar as duas anteriores à saída em vez de descartá-las da janela atual.
  const pesagensPorBaixa = new Map<string, string[]>();
  for (const a of animais) {
    const saida = a.baixas[0];
    if (!saida || !a.pesagens.some((p) => p.data > saida.data)) continue;
    const chave = saida.data.toISOString();
    const ids = pesagensPorBaixa.get(chave) ?? [];
    ids.push(a.id);
    pesagensPorBaixa.set(chave, ids);
  }
  for (const [chave, ids] of pesagensPorBaixa) {
    const historico = await prisma.animal.findMany({
      where: { id: { in: ids } },
      select: { id: true, pesagens: selecaoPesagens(new Date(chave)) },
    });
    const porAnimal = new Map(historico.map((a) => [a.id, a.pesagens]));
    for (const a of animais) if (porAnimal.has(a.id)) a.pesagens = porAnimal.get(a.id)!;
  }
  const linhas: Linha[] = [];
  for (const a of animais) {
    const saida = a.baixas[0];
    const referencia = saida?.data ?? data;
    const loc = saida ? saida.localizacaoFechada : a.localizacoes[0];
    if (sitio != null && loc?.propriedade.id !== sitio) continue;
    if (q.excluirLoteId && loc?.lote?.id === q.excluirLoteId) continue;
    const destino = saida ? saida.destinoFechado : a.destinos[0];
    const papel = resolverPapelReprodutivo(a.papeisReprodutivos, referencia, !!saida);
    const pesos = a.pesagens
      .filter((p) => p.data <= referencia)
      .map((p) => ({ data: p.data, pesoKg: Number(p.pesoKg) }));
    const r = mapearAnimalResumo({
      animal: a,
      hoje: referencia,
      idadeNaBaixa: !!saida,
      situacao: saida ? "BAIXADO" : "ATIVO",
      categoria: avaliarCategoria(
        { sexo: a.sexo, dataNascimento: a.dataNascimento, partos: totalPartosCategoria(a, referencia) },
        regras,
        manualDe(a.categoriasManuais.filter((c) => c.desde <= referencia && (!c.ate || c.ate > referencia))),
        referencia,
      ),
      lote: loc?.lote ?? null,
      propriedade: loc?.propriedade ?? null,
      noLocalDesde: loc?.desde ?? null,
      destino: destino ? { aptidao: destino.aptidao, papelReprodutivo: papel.papel } : null,
      papelReprodutivoEstado: papel.estado,
      baixa: saida ?? null,
      composicao: a.composicao.map((c) => ({ sigla: c.raca.sigla, fracao64: c.fracao64 })),
      ultimoPeso: pesos[0] ?? null,
      pesagemAnterior: pesos[1] ?? null,
    });
    const registros = [...(a.sisbov ? [a.sisbov] : []), ...a.registrosGenealogicos.map((g) => g.registro)];
    const valores: Record<string, Valor> = {
      id: a.brinco,
      name: a.nome,
      rfid: a.brincoEletronico,
      reg: registros.length ? registros : null,
      birth: r.dataNascimento,
      age: r.idadeMeses,
      status: saida ? "Baixado" : "Ativo",
      sex: a.sexo === "F" ? "Fêmea" : "Macho",
      cat: r.categoria?.nome ?? "Sem categoria",
      breed: a.composicao.length ? a.composicao.map((c) => c.raca.nome) : null,
      purpose: r.aptidao ? finalidade[r.aptidao] : null,
      origin: r.origem === "NASCIDO" ? "Nascimento" : "Compra",
      entry: r.dataEntrada,
      exit: saida ? baixa[saida.tipo] : null,
      exitDate: r.baixa?.data ?? null,
      reason: saida?.motivo?.nome ?? null,
      lot: r.lote?.nome ?? null,
      role: papel.estado === "CONFLITO" ? "Em conflito" : papel.papel ? papeis[papel.papel] : null,
      weight: r.ultimoPeso?.kg ?? null,
      weighed: r.ultimoPeso?.data ?? null,
      gain: r.gmdRecente,
      weightDays: pesos[0] ? Math.round((referencia.valueOf() - pesos[0].data.valueOf()) / 86400000) : null,
    };
    linhas.push({ ...r, nascimentoEstimado: a.nascimentoEstimado, valores });
  }
  return { linhas, ordemCategorias: new Map(regras.map((r) => [r.id, r.ordem])) };
}

// O valor persistido contém o ID. O rótulo serve apenas à apresentação da opção.
function opcaoCadastro(k: string, a: Linha, consolidado: boolean) {
  if (k === "cat" && a.categoria) {
    return [a.categoria.id, a.categoria.nome + (a.sexo === "F" ? " · Fêmea" : " · Macho")];
  }
  if (k === "lot" && a.lote) {
    return [a.lote.id, a.lote.nome + (consolidado && a.propriedade ? " · " + a.propriedade.nome : "")];
  }
  return null;
}

function opcoesPara(k: string, linhas: Linha[], q: Consulta) {
  const valores = new Set<string>();
  if (k === "status") {
    valores.add("Ativo");
    if (!q.somenteAtivos) valores.add("Baixado");
  }
  if (k === "sex") {
    if (q.sexo !== "M") valores.add("Fêmea");
    if (q.sexo !== "F") valores.add("Macho");
  }
  if (k === "cat") {
    valores.add("Manual");
    valores.add("Sem categoria");
  }
  for (const a of linhas) {
    const opcao = opcaoCadastro(k, a, q.propriedadeId == null);
    if (opcao) {
      valores.add(opcao[1] + "\u001f" + opcao[0]);
      continue;
    }
    const v = a.valores[k];
    if (Array.isArray(v)) v.forEach((s) => valores.add(s));
    else valores.add(v == null ? "Sem informação" : String(v));
  }
  return Array.from(valores).sort((a, b) => comparar(a, b, "asc"));
}

// Avaliar filtros e ordenação antes de fatiar. Campos apenas de exibição são lidos em lote na página.
export async function consultarBusca(q: Consulta, propriedadeEscopo: number | null) {
  if (propriedadeEscopo != null && q.propriedadeId != null && q.propriedadeId !== propriedadeEscopo) {
    return { itens: [], total: 0, painel: agregarPainel([]), opcoes: {} };
  }
  const sitio = propriedadeEscopo ?? q.propriedadeId ?? null;
  const data = q.data ? new Date(q.data) : hojeFazendaDate();
  const { linhas, ordemCategorias } = await lerBase(q, sitio, data);
  async function projetar(para: Linha[], chaves: string[]) {
    if (!para.length) return;
    const necessarios = new Set(chaves.filter((k) => para.some((a) => !Object.hasOwn(a.valores, k))));
    if (!necessarios.size) return;
    // Baixados congelam os indicadores na saída. A mesma data compartilha uma leitura.
    const grupos = new Map<string, Linha[]>();
    for (const a of para) {
      if (![...necessarios].some((k) => !Object.hasOwn(a.valores, k))) continue;
      const dia = a.baixa?.data ?? data.toISOString().slice(0, 10);
      const lote = grupos.get(dia);
      if (lote) lote.push(a);
      else grupos.set(dia, [a]);
    }
    for (const [dia, lote] of grupos) {
      const fatos = await carregarFatos(
        lote.map((a) => a.id),
        necessarios,
        new Date(dia),
        sitio,
      );
      for (const a of lote) {
        const resultado = fatos.get(a.id);
        for (const k of necessarios) a.valores[k] = resultado?.[k] ?? null;
      }
    }
  }
  const testes = Object.entries(q.filtros).map(([k, f]) => {
    if (Array.isArray(f) && (k === "lot" || k === "cat")) {
      const ids = new Set(f.filter((s) => s.includes("\u001f")).map((s) => s.split("\u001f").at(-1)));
      const literal = predicado(f.filter((s) => !s.includes("\u001f")));
      return {
        k,
        testar: (a: Linha) => {
          const entidade = k === "lot" ? a.lote : a.categoria;
          if (entidade && ids.has(entidade.id)) return true;
          if (k === "cat" && a.categoriaOrigem === "MANUAL" && f.includes("Manual")) return true;
          return literal(a.valores[k]);
        },
      };
    }
    const aceita = predicado(f);
    return { k, testar: (a: Linha) => aceita(k === "cat" && !a.categoria ? null : a.valores[k]) };
  });
  const simples = testes.filter((t) => linhas.length && Object.hasOwn(linhas[0].valores, t.k));
  const opcoes: Record<string, string[]> = {};
  if (q.opcoes) {
    // Os catálogos respeitam os filtros básicos aplicados, exceto a própria
    // lista consultada, para conservar as demais opções disponíveis.
    const outros = simples.filter((t) => t.k !== q.opcoes);
    const universo = linhas.filter((a) => outros.every((t) => t.testar(a)));
    await projetar(universo, [q.opcoes]);
    opcoes[q.opcoes] = opcoesPara(q.opcoes, universo, q);
  }
  const candidatos = linhas.filter((a) => simples.every((t) => t.testar(a)));
  await projetar(candidatos, [...Object.keys(q.filtros), q.ordenar]);
  const resultado = candidatos.filter((a) => testes.every((t) => t.testar(a)));
  resultado.sort(
    (a, b) =>
      comparar(a.valores[q.ordenar], b.valores[q.ordenar], q.direcao) ||
      comparar(a.brinco, b.brinco, "asc") ||
      a.id.localeCompare(b.id),
  );
  const itens = resultado.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
  await projetar(itens, q.colunas);
  return { itens, total: resultado.length, painel: agregarPainel(resultado, ordemCategorias), opcoes };
}
