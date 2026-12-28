import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./postgres-ci.sh", import.meta.url));

function executar(t, falha) {
  const pasta = mkdtempSync(join(tmpdir(), "postgres-ci-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  // Isola todos os comandos externos. Nenhum cenário inicia contêiner ou conecta a um banco.
  for (const [nome, corpo] of Object.entries({
    timeout: 'shift; exec "$@"',
    docker: `echo "$*"
case "$*" in
  "pull "*) [ "$FALHA" != ambos ] || exit 1 ;;
  "run "*) [ "$FALHA" != inicio ] || exit 1 ;;
esac
case "$*" in
  "pull --quiet public.ecr.aws/"*) [ "$FALHA" != espelho ] || exit 1 ;;
esac`,
  })) {
    const destino = join(pasta, nome);
    writeFileSync(destino, "#!/bin/sh\n" + corpo + "\n");
    chmodSync(destino, 0o755);
  }
  return spawnSync("/bin/bash", [script, "17", "fazendinha", "fazendinha_local"], {
    env: { GITHUB_ACTIONS: "true", RUNNER_OS: "Linux", PATH: pasta, FALHA: falha }, encoding: "utf8",
  });
}

test("PostgreSQL usa a imagem do espelho e confirma a disponibilidade por TCP", t => {
  const r = executar(t, "");
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /docker\.io/);
  assert.match(r.stdout, /run .*127\.0\.0\.1:5432:5432 .*public\.ecr\.aws\/docker\/library\/postgres:17-alpine/);
  assert.match(r.stdout, /pg_isready .*127\.0\.0\.1 -U fazendinha -d fazendinha_local/);
});

test("limite de download no espelho usa a mesma versão no registro oficial", t => {
  const r = executar(t, "espelho");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /run .*docker\.io\/library\/postgres:17-alpine/);
});

test("falhas nos dois registros ou ao iniciar o banco interrompem o CI", t => {
  const downloads = executar(t, "ambos");
  assert.equal(downloads.status, 1);
  assert.doesNotMatch(downloads.stdout, /run /);
  const inicio = executar(t, "inicio");
  assert.equal(inicio.status, 1);
  assert.doesNotMatch(inicio.stdout, /docker\.io|pg_isready/);
});
