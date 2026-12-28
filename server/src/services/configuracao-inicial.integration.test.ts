import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../db.js";
import type { UsuarioContexto } from "./auth/sessao.js";
import { consultarStatus, dispensar, marcar } from "./configuracao-inicial.js";

const describeComBanco = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;
const run = crypto.randomUUID().slice(0, 8);
const propriedades: number[] = [];
const usuarios: number[] = [];

const perfil = (id: number, extra: Partial<UsuarioContexto> = {}): UsuarioContexto => ({ id, nome: "Teste", email: "", papel: "operador", abas: ["cadastros"], areas: ["pecuaria"], flags: ["lancar"], status: "ATIVO", dono: false, ...extra });

describeComBanco("configuração inicial com PostgreSQL (#412)", () => {
  afterAll(async () => {
    await prisma.conferenciaConfiguracaoInicial.deleteMany({ where: { escopo: { in: propriedades.map(String) } } });
    await prisma.configuracaoOrdenha.deleteMany({ where: { propriedadeId: { in: propriedades } } });
    await prisma.propriedade.deleteMany({ where: { id: { in: propriedades } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
  });

  it("calcula o eixo do leite por sítio, aceita 'não produz leite' e conferência das ordenhas padrão", async () => {
    const sitio = await prisma.propriedade.create({ data: { nome: `Config inicial ${run}` } });
    propriedades.push(sitio.id);
    const pessoa = await prisma.usuario.create({ data: { nome: `Gerente ${run}`, email: `gerente-${run}@example.invalid`, papel: "operador", areas: ["pecuaria"], abas: ["cadastros"], flags: ["lancar"], status: "ATIVO" } });
    usuarios.push(pessoa.id);
    const u = perfil(pessoa.id);

    const escopo = (s: Awaited<ReturnType<typeof consultarStatus>>) => s.eixos.find((e) => e.id === "leite")!.escopos.find((x) => x.sitio?.id === sitio.id)!;
    let status = await consultarStatus(u);
    expect(status.podeConfigurar).toBe(true);
    expect(status.eixos.map((e) => e.id)).not.toContain("sitios");
    const item = (id: string) => escopo(status).itens.find((i) => i.id === id)!;
    expect(item("leite.ordenhas").situacao).toBe("conferir");
    expect(item("leite.tanques").situacao).toBe("pendente");
    expect(item("leite.coleta").situacao).toBe("opcional");

    status = await marcar(u, { tipo: "CONFERIDO", item: "leite.ordenhas", propriedadeId: sitio.id, marcado: true });
    expect(item("leite.ordenhas")).toMatchObject({ situacao: "conferido", conferidoPor: pessoa.nome });

    // Produção pelo controle individual dispensa tanques.
    await prisma.configuracaoOrdenha.create({ data: { propriedadeId: sitio.id, vigenteDesde: new Date("2026-01-01T00:00:00Z"), inicial: false, fonteProducao: "INDIVIDUAL" } });
    status = await consultarStatus(u);
    expect(item("leite.ordenhas").situacao).toBe("configurado");
    expect(item("leite.tanques").situacao).toBe("nao_se_aplica");

    status = await marcar(u, { tipo: "NAO_SE_APLICA", item: "leite", propriedadeId: sitio.id, marcado: true });
    expect(escopo(status)).toMatchObject({ naoSeAplica: true, concluido: true });
    status = await marcar(u, { tipo: "NAO_SE_APLICA", item: "leite", propriedadeId: sitio.id, marcado: false });
    expect(escopo(status).naoSeAplica).toBe(false);

    await expect(marcar(u, { tipo: "CONFERIDO", item: "leite.tanques", propriedadeId: sitio.id, marcado: true })).rejects.toThrow(/próprio cadastro/);
    await expect(marcar(perfil(pessoa.id, { flags: [] }), { tipo: "CONFERIDO", item: "leite.ordenhas", propriedadeId: sitio.id, marcado: true })).rejects.toThrow(/não pode/);

    await dispensar(u);
    expect((await consultarStatus(u)).dispensado).toBe(true);
  });

  it("perfil sem permissão de configurar não fica com pendência", async () => {
    const status = await consultarStatus(perfil(0, { flags: [], abas: [] }));
    expect(status).toMatchObject({ podeConfigurar: false, pendente: false });
  });
});
