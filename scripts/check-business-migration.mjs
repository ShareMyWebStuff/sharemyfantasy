import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { Client } from "pg";
import { createDisposableDatabase } from "./disposable-db.mjs";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const migrationRoot = new URL("../prisma/migrations/", import.meta.url);
const legacyMigrations = [
  "20261208120000_init_auth", "20261208130000_age_verification", "20261209120000_invitation_drafts",
];
const upgrade = "20261209160000_account_roles_businesses";
let disposable;
let client;
try {
  disposable = await createDisposableDatabase();
  client = new Client({ connectionString: disposable.url, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
  await client.connect();
  for (const name of legacyMigrations) {
    await client.query(await readFile(new URL(`${name}/migration.sql`, migrationRoot), "utf8"));
  }
  // Fixed synthetic fixtures are inserted only into the database this script
  // just created. They cover every pre-existing account/member data table.
  await client.query(`
    INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt")
      VALUES ('legacy-user','','legacy@migration.example.test',true,'2026-12-08','2026-12-08');
    INSERT INTO "session" ("id","token","userId","expiresAt","createdAt","updatedAt")
      VALUES ('legacy-session','synthetic-migration-token','legacy-user','2030-01-01','2026-12-08','2026-12-08');
    INSERT INTO "account" ("id","accountId","providerId","userId","createdAt","updatedAt")
      VALUES ('legacy-account','synthetic-provider-id','google','legacy-user','2026-12-08','2026-12-08');
    INSERT INTO "member_profile" ("id","userId","username","usernameKey","createdAt","updatedAt")
      VALUES ('legacy-profile','legacy-user','Migration_Member','migration_member','2026-12-08','2026-12-08');
    INSERT INTO "age_verification" ("userId","attemptId","sessionId","environment","country","policyVersion","workflowId","status","startedAt","updatedAt","expiresAt")
      VALUES ('legacy-user','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','sandbox','GB','legacy-policy','33333333-3333-4333-8333-333333333333','APPROVED','2026-12-08','2026-12-08','2030-01-01');
    INSERT INTO "invitation_draft" ("id","title","description","memberId","createdAt","updatedAt")
      VALUES ('legacy-draft','Migration preservation fixture','Synthetic private text','legacy-profile','2026-12-08','2026-12-08');
  `);
  const tables = ["user", "session", "account", "member_profile", "age_verification", "invitation_draft"];
  const snapshots = new Map();
  for (const table of tables) snapshots.set(table, (await client.query(`SELECT * FROM "${table}"`)).rows);
  await client.query(await readFile(new URL(`${upgrade}/migration.sql`, migrationRoot), "utf8"));
  for (const table of tables) {
    const before = snapshots.get(table);
    const after = (await client.query(`SELECT * FROM "${table}"`)).rows;
    assert.equal(after.length, before.length);
    for (const [index, previous] of before.entries()) {
      assert.deepEqual(Object.fromEntries(Object.keys(previous).map((key) => [key, after[index][key]])), previous);
    }
  }
  const upgraded = (await client.query('SELECT "role","banned","banReason","banExpires" FROM "user" WHERE "id"=$1', ["legacy-user"])).rows[0];
  assert.deepEqual(upgraded, { role: "user", banned: false, banReason: null, banExpires: null });
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "organization"')).rows[0].count, 0);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "business_application"')).rows[0].count, 0);
  console.log("Legacy migration preservation passed: accounts, sessions, usernames, age records and private drafts are unchanged; existing users remain Members.");
} catch {
  console.error("Business migration preservation check failed on its disposable database. Developer data was not migrated or reset.");
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
  if (disposable) {
    try {
      await disposable.dispose();
      console.log("Removed this check's disposable database.");
    } catch {
      console.error("Could not remove this check's disposable database; the developer database was not changed.");
      process.exitCode = 1;
    }
  }
}
