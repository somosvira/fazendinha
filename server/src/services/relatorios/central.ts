import { modoEstoque } from "../estoque/configuracao.js";
import { prisma } from "../../db.js";
import { z } from "zod";
import type { UsuarioContexto } from "../auth/sessao.js";
import { temPermissao } from "../auth/papeis.js";
import {
  definicaoSchema,
  criarCatalogo,
  criarOrcamento,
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
      (["flags", "abas", "areas"] as const).every((k) =>
        r.data[k].every(
          (a) =>
            agora[k].includes(a) ||
            (k === "flags" && (a === "pecuariaSomenteLeitura" || a === "restringirGestao")),
        ),
      ))
  );
}
const infoModelo = { id: true, autorId: true, versao: true, definicao: true, compartilhado: true } as const;
const infoEmissao = { id: true, definicao: true, acesso: true, criadoEm: true } as const;
// O histórico não leva linhas para a biblioteca. Paginar também as definições,
// que podem conter centenas de colunas e ter permissões diferentes das atuais.
const tamanhoPagina = 12;
export async function historico(e: Escopo, cursor?: string, incluir?: string) {
  if (!e.podeExportar || e.propriedadeId == null) return { emissoes: [], proxima: null };
  const where = { propriedadeId: e.propriedadeId, autorId: e.usuario.id };
  const pagina = await prisma.emissaoRelatorioCentral.findMany({
    where,
    select: infoEmissao,
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    take: tamanhoPagina + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const registros = pagina.slice(0, tamanhoPagina);
  const proxima = pagina.length > tamanhoPagina ? registros[tamanhoPagina - 1].id : null;
  if (incluir && !registros.some((r) => r.id === incluir)) {
    const solicitada = await prisma.emissaoRelatorioCentral.findFirst({
      where: { ...where, id: incluir },
      select: infoEmissao,
    });
    if (solicitada) registros.push(solicitada);
  }
  return {
    emissoes: registros.flatMap((r) =>
      acessoMantido(r.acesso, e.assinatura) && acessivel(r.definicao, e.catalogo)
        ? [{ id: r.id, criadoEm: r.criadoEm, definicao: r.definicao }]
        : [],
    ),
    proxima,
  };
}
export async function modelosSalvos(e: Escopo, cursor?: string, incluir?: string) {
  const autorId = e.usuario.id,
    propriedadeId = e.propriedadeId;
  if (propriedadeId == null) return { salvos: [], proximosModelos: null };
  const where = { propriedadeId, OR: [{ autorId }, { compartilhado: true }] };
  const pagina = await prisma.modeloRelatorioCentral.findMany({
    where,
    select: infoModelo,
    orderBy: [{ atualizadoEm: "desc" }, { id: "desc" }],
    take: tamanhoPagina + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const registros = pagina.slice(0, tamanhoPagina);
  const proximosModelos = pagina.length > tamanhoPagina ? registros[tamanhoPagina - 1].id : null;
  if (incluir && !registros.some((r) => r.id === incluir)) {
    const solicitado = await prisma.modeloRelatorioCentral.findFirst({
      where: { ...where, id: incluir },
      select: infoModelo,
    });
    if (solicitado) registros.push(solicitado);
  }
  return {
    proximosModelos,
    salvos: registros.flatMap((r) =>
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
  };
}
export async function biblioteca(e: Escopo, incluir?: string) {
  const propriedadeId = e.propriedadeId;
  const [modelos, emissoes] = await Promise.all([
    modelosSalvos(e, undefined, incluir),
    historico(e, undefined, incluir),
  ]);
  return {
    usuarioId: e.usuario.id,
    ...modelos,
    ...emissoes,
    sitios: e.selecionados.map(({ nome, id }) => ({ nome, id })),
    propriedadeId,
    podeExportar: e.podeExportar,
    fontes: [...e.catalogo.values()].map(({ fonte: { chaveAnimal, dataEvento, ...resto } }) => ({
      ...resto,
      porAnimal: !!chaveAnimal,
      temData: !!dataEvento,
    })),
    modelos: modelosDisponiveis(e),
  };
}
// Fontes sem atribuição individual ou por sítio. No consolidado entram uma vez,
// mesmo quando o usuário mistura seções globais e locais no mesmo relatório.
const cadastrosFazenda = new Set([
  "fin-centros",
  "fin-categorias",
  "fin-grupos",
  "fin-parceiros",
  "genitores",
  "materiais",
  "dietas",
  "etapas",
  "tiposExame",
  "adm-papeis",
  "adm-acessos",
  "est-produtos",
  "est-baixas-fazenda",
]);
const posicoesEstoque = new Set(["est-lotes", "est-saldos"]);
export async function consultar(e: Escopo, d: Definicao, paginas?: number[], porPagina = 25) {
  validar(d, e.catalogo);
  if (e.propriedadeId == null && d.areaHa != null)
    throw new ErroRelatorio("Selecione um sítio para informar a área e calcular a produção por hectare.");
  // Não unir por animal entre sítios diferentes. A posição de cada sítio é independente.
  const tabelas: Tabela[] = [];
  const orcamento = criarOrcamento();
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
    const executadas = secoes.length
      ? await executar({ ...d, secoes }, e.catalogo, ctx, pg, porPagina, orcamento)
      : [];
    let j = 0;
    for (const global of globais) {
      if (global && !primeira) {
        const vazia = { linhas: [], avisos: [], total: 0, fazenda: true };
        orcamento.tabela(vazia);
        tabelas.push(vazia);
      } else {
        const t = executadas[j++];
        if (global) orcamento.bytes(15);
        tabelas.push(global ? { ...t, fazenda: true } : t);
      }
    }
  }
  return tabelas;
}
function conflitoUnico(e: unknown) {
  return e != null && typeof e === "object" && "code" in e && e.code === "P2002";
}
function mesmaDefinicao(a: unknown, b: Definicao) {
  // JSONB não preserva a ordem das chaves.
  const lida = definicaoSchema.safeParse(a);
  return lida.success && JSON.stringify(lida.data) === JSON.stringify(definicaoSchema.parse(b));
}
// A chave de repetição do cliente não pode decidir o ID de um modelo de outro autor.
async function idCriacao(autor: number, sitio: number, pedido: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`modelo:${autor}:${sitio}:${pedido}`)),
  );
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), "4" + hex.slice(13, 16), "a" + hex.slice(17, 20), hex.slice(20)].join(
    "-",
  );
}
export async function salvar(
  e: Escopo,
  definicao: Definicao,
  compartilhado: boolean,
  id?: string,
  versao?: number,
  solicitacao?: string,
) {
  validar(definicao, e.catalogo);
  const propriedadeId = sitio(e),
    autorId = e.usuario.id;
  if (!id) {
    const chave = solicitacao && (await idCriacao(autorId, propriedadeId, solicitacao));
    try {
      return await prisma.modeloRelatorioCentral.create({
        data: { ...(chave ? { id: chave } : {}), autorId, propriedadeId, definicao, compartilhado },
        select: { id: true, versao: true },
      });
    } catch (erro) {
      if (!chave || !conflitoUnico(erro)) throw erro;
      const anterior = await prisma.modeloRelatorioCentral.findFirst({
        where: { autorId, propriedadeId, id: chave },
        select: infoModelo,
      });
      if (
        !anterior ||
        anterior.versao !== 1 ||
        anterior.compartilhado !== compartilhado ||
        !mesmaDefinicao(anterior.definicao, definicao)
      )
        throw new ErroRelatorio("Esta solicitação de criação já foi usada. Confira Meus relatórios.", 409);
      return { id: anterior.id, versao: anterior.versao };
    }
  }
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
    if (!mesmaDefinicao(emissao.definicao, d))
      throw new ErroRelatorio("Esta solicitação já foi usada para outro relatório.", 409);
    return emissao;
  };
  if (anterior) return confirmar(anterior.id);
  const resultado = await consultar(e, d);
  if (!resultado.some((t) => t.total)) throw new ErroRelatorio("Não há registros para emitir.");
  let id: string;
  try {
    const r = await prisma.emissaoRelatorioCentral.upsert({
      where,
      update: {},
      create: { ...chave, acesso: e.assinatura, definicao: d, resultado },
      select: { id: true },
    });
    id = r.id;
  } catch (erro) {
    // Dois envios simultâneos podem disputar o insert quando update é vazio.
    if (!conflitoUnico(erro)) throw erro;
    const existente = await prisma.emissaoRelatorioCentral.findUnique({ where, select: { id: true } });
    if (!existente) throw erro;
    id = existente.id;
  }
  return confirmar(id);
}
