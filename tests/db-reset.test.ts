import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("../scripts/reset-db.mjs", import.meta.url));
// An unreachable port ensures a dry-run regression cannot erase the real DB.
const localUrl = "postgresql://reset_test:private-test-password@127.0.0.1:1/sharemyfantasy?schema=public";
function check(changes: Record<string, string | undefined>) {
  return spawnSync(process.execPath, [script, "--dry-run"], {
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "development", RAILWAY_ENVIRONMENT_ID: "", DATABASE_URL: localUrl, ...changes },
    timeout: 5000,
  });
}

test("database reset dry run validates the local target without connecting or disclosing credentials", () => {
  const result = check({});
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes("No database changes made"));
  assert.equal((result.stdout + result.stderr).includes("private-test-password"), false);
});

test("database reset refuses production, Railway, remote targets and connection overrides", () => {
  for (const changes of [
    { NODE_ENV: "production" },
    { RAILWAY_ENVIRONMENT_ID: "test-railway" },
    { DATABASE_URL: localUrl.replace("127.0.0.1", "database.example.invalid") },
    { DATABASE_URL: localUrl.replace("/sharemyfantasy", "/another_database") },
    { DATABASE_URL: localUrl.replace("schema=public", "schema=private") },
    { DATABASE_URL: localUrl + "&host=database.example.invalid" },
    { DATABASE_URL: localUrl + "&schema=public" },
    { DATABASE_URL: "invalid" },
  ]) {
    const result = check(changes);
    assert.equal(result.status, 1, result.stdout);
    assert.equal(result.stdout.includes("Dry run:"), false);
    assert.equal((result.stdout + result.stderr).includes("private-test-password"), false);
  }
});
