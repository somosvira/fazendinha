import { limparMovimentosValorizadosFixture } from "../../../test/estoque-valorizado.fixture.js";
// Testes do catálogo de identidades genéticas e de seus vínculos com produtos.
// Só rodam com PECUARIA_DB_INTEGRATION=1, como os demais testes de banco da pecuária.

import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../../../db.js";
import { criarGenitor, editarGenitor } from "./genitores.js";
import { criarMaterialGenetico, editarMaterialGenetico, listarMaterialGenetico } from "./materialGenetico.js";
import { atualizarProduto, criarProduto } from "../../estoque/produtos.js";
import { produtoSchema } from "../../estoque/produtos.schemas.js";
import { hojeFazendaDate } from "./regras";

const describeComBanco = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;

const RUN = crypto.randomUUID().slice(0, 8);
const genitores: string[] = [];
const categorias: string[] = [];
const materiais: string[] = [];
const produtosCriados: string[] = [];

async function categoria(usoGenetico: boolean) {
  const c = await prisma.categoria.create({ data: { nome: `Genética ${RUN} ${categorias.length}`, usoGenetico } });
  categorias.push(c.id);
  return c.id;
}

async function genitor(sexo: "F" | "M", nome: string) {
  const g = await criarGenitor({ sexo, nome: `${nome} ${RUN}`, composicao: [] }, null);
  genitores.push(g.id);
  return g;
}

afterAll(async () => {
  if (!materiais.length && !categorias.length && !genitores.length) return;
  const produtos = await prisma.produto.findMany({ where: { OR: [{ materialGeneticoId: { in: materiais } }, { id: { in: produtosCriados } }] }, select: { id: true } });
  const produtoIds = produtos.map((p) => p.id);
  await prisma.auditoriaPecuaria.deleteMany({ where: { entidadeId: { in: [...materiais, ...genitores] } } });
  await limparMovimentosValorizadosFixture(produtoIds);
  await prisma.auditoriaFinanceira.deleteMany({ where: { entidadeId: { in: produtoIds } } });
  await prisma.produto.deleteMany({ where: { id: { in: produtoIds } } });
  await prisma.materialGenetico.deleteMany({ where: { id: { in: materiais } } });
  await prisma.categoria.deleteMany({ where: { id: { in: categorias } } });
  await prisma.genitorExterno.deleteMany({ where: { id: { in: genitores } } });
});

describeComBanco("material genético (banco real)", () => {
  it("sêmen de touro externo cria produto em DOSE com nome sugerido", async () => {
    const cat = await categoria(true);
    const touro = await genitor("M", "Zeus");
    const m = await criarMaterialGenetico({
      tipo: "SEMEN", tipoSemen: "SEXADO_FEMEA", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: cat },
    }, null);
    materiais.push(m.id);
    expect(m.produto).toMatchObject({ unidade: "DOSE", nome: `Sêmen Zeus ${RUN} (sexado fêmea)` });
    expect(m.touro).toMatchObject({ tipo: "EXTERNO", id: touro.id });
    expect(m.doadora).toBeNull();

    const lista = await listarMaterialGenetico({ tipo: "SEMEN" });
    expect(lista.find((x) => x.id === m.id)?.saldo).toBeNull();
  });

  it("valida o sexo dos genitores informados e cria o produto de embrião em UN", async () => {
    const cat = await categoria(true);
    const touro = await genitor("M", "Apolo");
    const doadora = await genitor("F", "Estrela");
    const m = await criarMaterialGenetico({
      tipo: "EMBRIAO", touro: { tipo: "EXTERNO", id: touro.id }, doadora: { tipo: "EXTERNO", id: doadora.id }, produto: { categoriaId: cat },
    }, null);
    materiais.push(m.id);
    expect(m.produto).toMatchObject({ unidade: "UN", nome: `Embrião Apolo ${RUN} × Estrela ${RUN}` });

    await expect(criarMaterialGenetico({
      tipo: "EMBRIAO", touro: { tipo: "EXTERNO", id: doadora.id }, doadora: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: cat, nome: `Troca ${RUN}` },
    }, null)).rejects.toMatchObject({ campo: "touro" });
  });

  it("aceita categoria financeira sem tipagem e recusa nome de produto repetido", async () => {
    const semUso = await categoria(false);
    const comUso = await categoria(true);
    const touro = await genitor("M", "Hermes");
    const geral = await criarMaterialGenetico({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: semUso, nome: `Genética categoria geral ${RUN}` } }, null);
    materiais.push(geral.id);
    expect((await prisma.produto.findUniqueOrThrow({ where: { id: geral.produtos[0].id } })).usoGenetico).toBe(true);

    const m = await criarMaterialGenetico({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: comUso } }, null);
    materiais.push(m.id);
    await expect(criarMaterialGenetico({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: comUso } }, null))
      .rejects.toMatchObject({ code: "CONFLITO" });
  });

  it("edita o tipo de sêmen e o CHECK do banco mantém a separação dos tipos", async () => {
    const cat = await categoria(true);
    const touro = await genitor("M", "Ares");
    const m = await criarMaterialGenetico({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: cat } }, null);
    materiais.push(m.id);
    expect(m.tipoSemen).toBe("CONVENCIONAL");
    const editado = await editarMaterialGenetico(m.id, { tipoSemen: "SEXADO_MACHO" }, null);
    expect(editado.tipoSemen).toBe("SEXADO_MACHO");

    await expect(prisma.materialGenetico.update({ where: { id: m.id }, data: { tipo: "EMBRIAO", tipoSemen: "SEXADO_MACHO" } })).rejects.toThrow();
  });

  it("cadastra embrião sem doadora conhecida e permite informá-la depois", async () => {
    const cat = await categoria(true);
    const touro = await genitor("M", "Desconhecida");
    const doadora = await genitor("F", "Identificada");
    const material = await criarMaterialGenetico({ tipo: "EMBRIAO", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: cat } }, null);
    materiais.push(material.id);
    expect(material.doadora).toBeNull();
    expect(material.produto?.nome).toBe(`Embrião Desconhecida ${RUN}`);
    const atualizado = await editarMaterialGenetico(material.id, { doadora: { tipo: "EXTERNO", id: doadora.id } }, null);
    expect(atualizado.doadora).toMatchObject({ id: doadora.id });
    await expect(editarMaterialGenetico(material.id, { doadora: { tipo: "EXTERNO", id: doadora.id } }, null))
      .rejects.toMatchObject({ campo: "doadora" });
  });

  it("editarGenitor recusa trocar o sexo de genitor usado em material genético", async () => {
    const cat = await categoria(true);
    const touro = await genitor("M", "Cronos");
    const m = await criarMaterialGenetico({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: cat } }, null);
    materiais.push(m.id);
    await expect(editarGenitor(touro.id, { sexo: "F" }, null)).rejects.toMatchObject({ code: "CONFLITO", campo: "sexo" });
  });

  it("serializa a documentação do touro e a troca concorrente do sexo do genitor", async () => {
    const touro = await genitor("M", "Concorrente");
    const [cadastro, alteracao] = await Promise.allSettled([
      criarMaterialGenetico({ nome: `Sêmen concorrente ${RUN}`, tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id } }, null),
      editarGenitor(touro.id, { sexo: "F" }, null),
    ]);
    if (cadastro.status === "fulfilled") {
      materiais.push(cadastro.value.id);
      expect(alteracao).toMatchObject({ status: "rejected", reason: { campo: "sexo", code: "CONFLITO" } });
    } else {
      expect(cadastro.reason).toMatchObject({ campo: "touro", code: "VALIDACAO" });
      expect(alteracao).toMatchObject({ status: "fulfilled", value: { sexo: "F" } });
    }
  });

  it("saldo aparece mesmo com categoria sem uso genético ou produto inativo", async () => {
    const cat = await categoria(true);
    const touro = await genitor("M", "Urano");
    const m = await criarMaterialGenetico({ tipo: "SEMEN", touro: { tipo: "EXTERNO", id: touro.id }, produto: { categoriaId: cat } }, null);
    materiais.push(m.id);
    await prisma.movimentoEstoque.create({
      data: { produtoId: m.produtos[0].id, tipo: "ENTRADA", origem: "COMPRA", data: hojeFazendaDate(), quantidade: 5, custoUnitario: 10, valorTotal: 50 },
    });
    await prisma.categoria.update({ where: { id: cat }, data: { usoGenetico: false } });
    await prisma.produto.update({ where: { id: m.produtos[0].id }, data: { ativo: false } });
    const lista = await listarMaterialGenetico({ incluirInativos: true });
    expect(lista.find((x) => x.id === m.id)?.saldo).toBe(5);
  });

  it("documenta filiação incompleta, associa produtos distintos e conserva os nomes comerciais", async () => {
    const cat = await categoria(true);
    const m = await criarMaterialGenetico({ tipo: "EMBRIAO", nome: `Catálogo independente ${RUN}` }, null);
    materiais.push(m.id);
    expect(m).toMatchObject({ produtos: [], produto: null, saldo: null, touro: null, doadora: null, ativo: true });
    expect(await listarMaterialGenetico({ tipo: "EMBRIAO", q: m.nome })).toContainEqual(m);

    const primeiro = await criarProduto(produtoSchema.parse({ nome: `Central A ${RUN}`, categoriaId: cat, usoGenetico: true, materialGeneticoId: m.id }), null);
    produtosCriados.push(primeiro.id);
    const segundo = await criarProduto(produtoSchema.parse({ nome: `Central B ${RUN}`, categoriaId: cat }), null);
    produtosCriados.push(segundo.id);
    await atualizarProduto(segundo.id, { usoGenetico: true, materialGeneticoId: m.id }, null);

    const touro = await genitor("M", "Touro identificado");
    const editado = await editarMaterialGenetico(m.id, { nome: `Identidade revisada ${RUN}`, touro: { tipo: "EXTERNO", id: touro.id } }, null);
    expect(editado).toMatchObject({ nome: `Identidade revisada ${RUN}`, touro: { id: touro.id }, produto: null, saldo: null });
    expect(editado.produtos.map((p) => p.nome)).toEqual([primeiro.nome, segundo.nome]);
    await expect(editarMaterialGenetico(m.id, { touro: { tipo: "EXTERNO", id: touro.id } }, null)).rejects.toMatchObject({ campo: "touro", code: "CONFLITO" });

    await editarMaterialGenetico(m.id, { ativo: false }, null);
    expect(await listarMaterialGenetico({ q: editado.nome })).toEqual([]);
    await expect(criarProduto(produtoSchema.parse({ nome: `Central C ${RUN}`, categoriaId: cat, usoGenetico: true, materialGeneticoId: m.id }), null)).rejects.toMatchObject({ campo: "materialGeneticoId" });
    await expect(atualizarProduto(primeiro.id, { nome: `Apresentação A ${RUN}` }, null)).resolves.toMatchObject({ materialGeneticoId: m.id });
  });
});
