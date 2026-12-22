import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const config = fileURLToPath(new URL("../../next.config.ts", import.meta.url));

function loadConfig(environment: string, databaseUrl: string) {
  return spawnSync(process.execPath, ["--experimental-strip-types", config], {
    encoding: "utf8",
    env: { ...process.env, VERCEL_ENV: environment, NEXT_PUBLIC_NEON_DATABASE_URL: databaseUrl },
  });
}

test("produção exige endpoint seguro e não aceita a branch de desenvolvimento", () => {
  for (const url of ["", "não é URL", "http://prod-example.neon.tech/db", "https://example.com/db", "https://user:pass@prod-example.neon.tech/db", "https://ep-rough-wave-besels84.c-9.us-east-2.aws.neon.tech/neondb", "https://ep-rough-wave-besels84-pooler.c-9.us-east-2.aws.neon.tech/neondb"]) {
    assert.notEqual(loadConfig("production", url).status, 0, `produção aceitou endpoint inválido: ${url}`);
  }
  assert.equal(loadConfig("production", "https://prod-example.neon.tech/neondb").status, 0);
  assert.equal(loadConfig("preview", "").status, 0);
  assert.equal(loadConfig("preview", "https://ep-rough-wave-besels84.c-9.us-east-2.aws.neon.tech/neondb").status, 0);
});
