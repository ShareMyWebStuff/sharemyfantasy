import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("the operator CLI starts with this project's tsx module mode and requires an explicit user ID", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  for (const args of [[], ["--email", "operator@example.test"]]) {
    const result = spawnSync(process.execPath, [
      "--conditions=react-server", "--import", "tsx", "scripts/grant-admin.ts", ...args,
    ], {
      cwd: root,
      encoding: "utf8",
      timeout: 15_000,
      env: { ...process.env, DATABASE_URL: "postgresql://cli_test:unused@127.0.0.1:1/cli_test" },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^Usage: npm run auth:grant-admin -- --user-id /);
    assert.equal(result.stdout, "");
  }
});
