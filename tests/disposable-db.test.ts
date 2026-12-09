import assert from "node:assert/strict";
import test from "node:test";
import { assertDisposableDatabaseUrl, assertLocalDatabaseSource } from "../scripts/disposable-db.mjs";

const source = "postgresql://fixture_user:fixture_password@127.0.0.1:1/sharemyfantasy?schema=public";
const temporary = source.replace("/sharemyfantasy", "/sharemyfantasy_test_0123456789abcdef0123456789abcdef");

test("disposable database guards accept only the local generated namespace for integration writes", () => {
  assert.ok(assertLocalDatabaseSource(source, { NODE_ENV: "test" }));
  assert.ok(assertDisposableDatabaseUrl(temporary));
  for (const value of [
    source,
    temporary.replace("127.0.0.1", "database.example.test"),
    temporary.replace("postgresql:", "https:"),
    temporary.replace("schema=public", "schema=private"),
    temporary + "&host=database.example.test",
    temporary + "&schema=public",
    temporary + "#fragment",
    temporary.replace("_0123456789abcdef0123456789abcdef", "_not_a_generated_name"),
    "invalid",
  ]) {
    assert.throws(() => assertDisposableDatabaseUrl(value), (error: Error) => {
      assert.equal(error.message.includes("fixture_password"), false);
      return true;
    });
  }
});

test("disposable database creation refuses production and unrelated database connections", () => {
  const environments: NodeJS.ProcessEnv[] = [{ NODE_ENV: "production" }, { NODE_ENV: "test", RAILWAY_ENVIRONMENT_ID: "fixture" }];
  for (const environment of environments) {
    assert.throws(() => assertLocalDatabaseSource(source, environment));
  }
  assert.throws(() => assertLocalDatabaseSource(source.replace("/sharemyfantasy", "/unrelated"), { NODE_ENV: "test" }));
});
