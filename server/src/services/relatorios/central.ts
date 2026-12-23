import { modoEstoque } from "../estoque/configuracao.js";
import { prisma } from "../../db.js";
import { z } from "zod";
import type { UsuarioContexto } from "../auth/sessao.js";
import { temPermissao } from "../auth/papeis.js";
import {
  definicaoSchema,
  criarCatalogo,
  validar,
  executar,
  acessivel,
  type Definicao,
  type Tabela,
} from "./consulta.js";
import { provedorModulos } from "./modulos.js";
import { provedorPecuaria } from "./pecuaria.js";
import { ErroRelatorio, type Modelo, type Provedor } from "./tipos.js";

export async function abrirEscopo(usuario: UsuarioContexto, propriedadeId: number | null) {
  const sitios = await prisma.propriedade.findMany({
    where: { ativo: true },
    select: { id: true, nome: true, modoFinanceiro: true },
    orderBy: [{ principal: "desc" }, { ordem: "asc" }, { id: "asc" }],
  });
  if (!sitios.length || (propriedadeId !== null && !sitios.some((x) => x.id === propriedadeId)))
    throw new ErroRelatorio("Selecione um sítio ativo.", 403);
  const selecionados = sitios.filter((x) => propriedadeId == null || x.id === propriedadeId);
  // No consolidado só oferecer fontes permitidas em TODOS os sítios.
  const modo = selecionados.every((x) => x.modoFinanceiro === selecionados[0].modoFinanceiro)
    ? selecionados[0].modoFinanceiro
    : undefined;
  const provedores: Provedor[] = [provedorPecuaria(usuario), provedorModulos(usuario, modo)];
  const catalogo = criarCatalogo(provedores);
  if (!catalogo.size) throw new ErroRelatorio("Sem acesso a relatórios.", 403);
  const assinatura = {
    modo: modo ?? "MISTO",
    dono: usuario.dono,
    areas: [...usuario.areas].sort(),
    abas: [...usuario.abas].sort(),
    flags: [...usuario.flags].sort(),
  };
  const podeExportar = temPermissao(usuario, "exportar");
  return { usuario, propriedadeId, selecionados, provedores, catalogo, assinatura, podeExportar };
}
type Escopo = Awaited<ReturnType<typeof abrirEscopo>>;
const sitio = (e: Escopo) => {
  if (e.propriedadeId == null) throw new ErroRelatorio("Escolha um sítio para salvar ou emitir este relatório.");
  return e.propriedadeId;
};
const exportar = (e: Escopo) => {
  if (!e.podeExportar) throw new ErroRelatorio("Sem permissão para emitir ou baixar relatórios.", 403);
};
export function modelosDisponiveis(e: Pick<Escopo, "catalogo" | "provedores">) {
  const pode = (m: Modelo, id: string) => {
    const [fonte, campo] = id.includes(".") ? id.split(".") : [m.fonte, id];
    return e.catalogo.get(fonte)?.fonte.campos.some((k) => k.id === campo);
  };
  return e.provedores
    .flatMap((p) => p.modelos)
    .filter(
      (m) =>
        m.campos.length &&
        m.campos.every((k) => pode(m, k)) &&
        m.filtros?.every((f) => pode(m, f.campo)) !== false,
    )
    .map((m) => ({
      ...m,
      variacoes: m.variacoes?.filter(
        (v) =>
          (!v.filtro || pode(m, v.filtro.campo)) &&
          (!v.ordenar || pode(m, v.ordenar)) &&
          v.campos?.every((k) => pode(m, k)) !== false,
      ),
    }));
}
const assinaturaSchema = z.object({
  modo: z.string(),
  dono: z.boolean(),
  areas: z.array(z.string()),
  abas: z.array(z.string()),
  flags: z.array(z.string()),
});
export function acessoMantido(antes: unknown, agora: Escopo["assinatura"]) {
  const r = assinaturaSchema.safeParse(antes);
  if (!r.success || r.data.modo !== agora.modo) return false;
  return (
    agora.dono ||
    (!r.data.dono &&
      (["flags", "abas", "areas"] as const).every((k) => r.data[k].every((a) => agora[k].includes(a))))
  );
}
const infoModelo = { id: true, autorId: true, versao: true, definicao: true, compartilhado: true } as const;
const infoEmissao = { id: true, definicao: true, acesso: true, criadoEm: true } as const;
export async function biblioteca(e: Escopo) {
  const autorId = e.usuario.id,
    propriedadeId = e.propriedadeId;
  const salvos =
    propriedadeId == null
      ? []
      : await prisma.modeloRelatorioCentral.findMany({
          where: { propriedadeId, OR: [{ autorId }, { compartilhado: true }] },
          select: infoModelo,
          orderBy: { atualizadoEm: "desc" },
        });
  const historico =
    propriedadeId == null || !e.podeExportar
      ? []
      : await prisma.emissaoRelatorioCentral.findMany({
          where: { propriedadeId, autorId },
          select: infoEmissao,
          orderBy: { criadoEm: "desc" },
        });
  return {
    sitios: e.selecionados.map(({ nome, id }) => ({ nome, id })),
    propriedadeId,
    podeExportar: e.podeExportar,
    fontes: [...e.catalogo.values()].map(({ fonte: { chaveAnimal, dataEvento, ...resto } }) => ({
      ...resto,
      porAnimal: !!chaveAnimal,
      temData: !!dataEvento,
    })),
    modelos: modelosDisponiveis(e),
    salvos: salvos.flatMap((r) =>
      acessivel(r.definicao, e.catalogo)
        ? [
            {
              id: r.id,
              proprio: r.autorId === autorId,
              compartilhado: r.compartilhado,
              versao: r.versao,
              definicao: r.definicao,
            },
          ]
        : [],
    ),
    emissoes: historico.flatMap((r) =>
      acessoMantido(r.acesso, e.assinatura) && acessivel(r.definicao, e.catalogo)
        ? [{ id: r.id, criadoEm: r.criadoEm, definicao: r.definicao }]
        : [],
    ),
  };
}
// Fontes sem atribuição individual ou por sítio. No consolidado entram uma vez,
// mesmo quando o usuário mistura seções globais e locais no mesmo relatório.
const cadastrosFazenda = new Set([
  "fin-centros",
  "fin-categorias",
  "fin-grupos",
  "fin-parceiros",
  "adm-papeis",
  "adm-acessos",
  "est-produtos",
  "est-baixas-fazenda",
]);
const posicoesEstoque = new Set(["est-lotes", "est-saldos"]);
export async function consultar(e: Escopo, d: Definicao, paginas?: number[], porPagina = 25) {
  validar(d, e.catalogo);
  // Não unir por animal entre sítios diferentes. A posição de cada sítio é independente.
  const tabelas: Tabela[] = [];
  const unico = d.secoes.some((secao) => posicoesEstoque.has(secao.fonte)) && (await modoEstoque()) === "UNICO";
  const globais = d.secoes.map(
    (secao) => cadastrosFazenda.has(secao.fonte) || (unico && posicoesEstoque.has(secao.fonte)),
  );
  for (const s of e.selecionados) {
    const ctx = {
      usuario: e.usuario,
      propriedadeId: s.id,
      inicio: d.inicio,
      fim: d.fim,
      limite: 100000,
      areaHa: d.areaHa,
      classeA: d.classeA,
      classeB: d.classeB,
      animalId: d.animalId,
      loteId: d.loteId,
    };
    const primeira = tabelas.length === 0;
    const incluir = (_: unknown, i: number) => primeira || !globais[i];
    const secoes = d.secoes.filter(incluir);
    const pg = paginas && d.secoes.map((_, i) => paginas[tabelas.length + i] ?? 1).filter(incluir);
    const executadas = secoes.length ? await executar({ ...d, secoes }, e.catalogo, ctx, pg, porPagina) : [];
    let j = 0;
    for (const global of globais) {
      if (global && !primeira) tabelas.push({ linhas: [], avisos: [], total: 0, fazenda: true });
      else {
        const t = executadas[j++];
        tabelas.push(global ? { ...t, fazenda: true } : t);
      }
    }
  }
  return tabelas;
}
export async function salvar(
  e: Escopo,
  definicao: Definicao,
  compartilhado: boolean,
  id?: string,
  versao?: number,
) {
  validar(definicao, e.catalogo);
  const propriedadeId = sitio(e),
    autorId = e.usuario.id;
  if (!id)
    return prisma.modeloRelatorioCentral.create({
      data: { autorId, propriedadeId, definicao, compartilhado },
      select: { id: true, versao: true },
    });
  if (!versao) throw new ErroRelatorio("Versão do modelo ausente.");
  const res = await prisma.modeloRelatorioCentral.updateMany({
    where: { id, autorId, propriedadeId, versao },
    data: { definicao, compartilhado, versao: { increment: 1 } },
  });
  if (!res.count) throw new ErroRelatorio("O modelo foi alterado ou não está disponível. Atualize a página.", 409);
  return { id, versao: versao + 1 };
}
export async function excluir(e: Escopo, id: string, versao: number) {
  const res = await prisma.modeloRelatorioCentral.deleteMany({
    where: { id, versao, propriedadeId: sitio(e), autorId: e.usuario.id },
  });
  if (!res.count) throw new ErroRelatorio("Modelo indisponível ou atualizado em outra aba.", 409);
  return { id };
}
export async function lerEmissao(e: Escopo, id: string) {
  exportar(e);
  const r = await prisma.emissaoRelatorioCentral.findFirst({
    where: { id, autorId: e.usuario.id, propriedadeId: sitio(e) },
    select: { ...infoEmissao, resultado: true },
  });
  if (!r || !acessoMantido(r.acesso, e.assinatura) || !acessivel(r.definicao, e.catalogo))
    throw new ErroRelatorio("Emissão indisponível para o seu acesso atual.", 404);
  return { id: r.id, definicao: r.definicao, criadoEm: r.criadoEm, tabelas: r.resultado };
}
export async function emitir(e: Escopo, d: Definicao, solicitacao: string) {
  exportar(e);
  validar(d, e.catalogo);
  const chave = { autorId: e.usuario.id, propriedadeId: sitio(e), solicitacao };
  const where = { autorId_propriedadeId_solicitacao: chave };
  const anterior = await prisma.emissaoRelatorioCentral.findUnique({ where, select: { id: true } });
  const confirmar = async (id: string) => {
    const emissao = await lerEmissao(e, id);
    // A ordem de chaves do jsonb pode diferir da ordem do pedido. O schema as normaliza.
    if (JSON.stringify(definicaoSchema.parse(emissao.definicao)) !== JSON.stringify(definicaoSchema.parse(d)))
      throw new ErroRelatorio("Esta solicitação já foi usada para outro relatório.", 409);
    return emissao;
  };
  if (anterior) return confirmar(anterior.id);
  const resultado = await consultar(e, d);
  if (!resultado.some((t) => t.total)) throw new ErroRelatorio("Não há registros para emitir.");
  if (new TextEncoder().encode(JSON.stringify(resultado)).length > 8_000_000)
    throw new ErroRelatorio(
      "Esta emissão excede o tamanho suportado. Divida o período em intervalos menores.",
      413,
    );
  const r = await prisma.emissaoRelatorioCentral.upsert({
    where,
    update: {},
    create: { ...chave, acesso: e.assinatura, definicao: d, resultado },
    select: { id: true },
  });
  return confirmar(r.id);
}
