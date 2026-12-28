import { Client } from "pg";
import { expect, it } from "vitest";
import { criarAdaptadorPg } from "./adaptador-pg.js";

it("ativa o pipeline nativo do pg sem reservar conexão ao criar o adaptador", async () => {
  const adaptador = await criarAdaptadorPg("postgresql://127.0.0.1:1/fazendinha_seedatev3").connect();
  try {
    const pool = adaptador.underlyingDriver();
    expect(new Client(pool.options).pipeline).toBe(true);
    expect(pool.totalCount).toBe(0);
  } finally {
    await adaptador.dispose();
  }
});

it.skipIf(process.env.CI !== "true" || process.env.FINANCE_DB_INTEGRATION !== "1")(
  "mantém a ordem dos resultados, o erro original e a recuperação após rollback na mesma conexão",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(url.hostname);
    const adaptador = await criarAdaptadorPg(url.href).connect();
    try {
      const cliente = await adaptador.underlyingDriver().connect();
      try {
        await cliente.query("BEGIN READ ONLY");
        const respostas = await Promise.allSettled([
          cliente.query("SELECT $1::int AS n", [1]),
          cliente.query("SELECT 1 / $1::int AS n", [0]),
          cliente.query("SELECT $1::int AS n", [3]),
        ]);
        await cliente.query("ROLLBACK");
        expect(respostas).toMatchObject([
          { status: "fulfilled", value: { rows: [{ n: 1 }] } },
          { status: "rejected", reason: { code: "22012" } },
          { status: "rejected", reason: { code: "25P02" } },
        ]);
        expect((await cliente.query("SELECT 4 AS n")).rows).toEqual([{ n: 4 }]);
      } finally {
        cliente.release(true);
      }
    } finally {
      await adaptador.dispose();
    }
  },
);
