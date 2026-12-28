import { expect, it } from "vitest";
import { ABAS, FLAGS, PAPEIS } from "./acessos";

it.each(["gestor", "consulta"])("o convite de %s explicita a consulta da folha sem permitir pagamentos", papel => {
  const perfil = PAPEIS[papel];
  expect(perfil.areas).toContain("financeiro");
  expect(perfil.flags).toContain("verValores");
  expect(perfil.flags).not.toContain("lancar");
  expect(perfil.flags).not.toContain("verSalarios");
  expect(perfil.desc).toContain("valores da folha");
  expect(perfil.desc).toContain("Não registra pagamentos");
});

it("os perfis só concedem abas e permissões existentes", () => {
  for (const p of Object.values(PAPEIS)) {
    expect(ABAS.map(a => a.id)).toEqual(expect.arrayContaining(p.abas));
    expect(FLAGS.map(a => a.id)).toEqual(expect.arrayContaining(p.flags));
  }
});
