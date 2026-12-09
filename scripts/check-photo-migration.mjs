import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { Client } from "pg";
import { createDisposableDatabase } from "./disposable-db.mjs";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const migrations = new URL("../prisma/migrations/", import.meta.url);
const previous = ["20261208120000_init_auth", "20261208130000_age_verification", "20261209120000_invitation_drafts",
  "20261209160000_account_roles_businesses", "20261209200000_private_profile_details"];
let disposable;
let client;
try {
  disposable = await createDisposableDatabase();
  client = new Client({ connectionString: disposable.url, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  await client.connect();
  for (const migration of previous) await client.query(await readFile(new URL(`${migration}/migration.sql`, migrations), "utf8"));
  await client.query(`
    INSERT INTO "user" ("id","name","email","emailVerified","image","role","createdAt","updatedAt")
      VALUES ('photo-legacy-user','Synthetic private name','photo-legacy@example.test',true,'https://provider.example.test/private-avatar','admin','2026-12-08','2026-12-08');
    INSERT INTO "member_profile" ("id","userId","username","usernameKey","aboutMe","generalArea","pronouns","hereFor","howToStart","createdAt","updatedAt")
      VALUES ('photo-legacy-member','photo-legacy-user','Legacy_Photos','legacy_photos','Private existing introduction','Surrey','they/them',ARRAY['friendship'],ARRAY['chat_first'],'2026-12-08','2026-12-08');
    INSERT INTO "invitation_draft" ("id","title","description","memberId","createdAt","updatedAt")
      VALUES ('photo-legacy-draft','Existing draft','Synthetic private description','photo-legacy-member','2026-12-08','2026-12-08');
    INSERT INTO "session" ("id","token","userId","expiresAt","createdAt","updatedAt")
      VALUES ('photo-legacy-session','synthetic-photo-migration-token','photo-legacy-user','2030-01-01','2026-12-08','2026-12-08');
    INSERT INTO "age_verification" ("userId","attemptId","sessionId","environment","country","policyVersion","workflowId","status","startedAt","updatedAt","expiresAt","lastCheckedAt")
      VALUES ('photo-legacy-user','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','sandbox','GB','synthetic-old-policy','33333333-3333-4333-8333-333333333333','APPROVED','2026-12-08','2026-12-08','2030-01-01','2026-12-08');
  `);
  const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(({ tablename }) => tablename);
  const snapshots = new Map();
  for (const table of tables) snapshots.set(table, (await client.query(`SELECT * FROM "${table}" ORDER BY ctid`)).rows);
  await client.query(await readFile(new URL("20261209220000_profile_photos/migration.sql", migrations), "utf8"));
  for (const table of tables) {
    const before = snapshots.get(table);
    const after = (await client.query(`SELECT * FROM "${table}" ORDER BY ctid`)).rows;
    assert.equal(after.length, before.length);
    for (const [index, row] of before.entries()) assert.deepEqual(Object.fromEntries(Object.keys(row).map((key) => [key, after[index][key]])), row);
  }
  assert.deepEqual((await client.query('SELECT "mainPhotoId", "hasPhotoHistory" FROM "member_profile"')).rows, [{ mainPhotoId: null, hasPhotoHistory: false }]);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "profile_photo"')).rows[0].count, 0);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "photo_grant"')).rows[0].count, 0);
  console.log("Photo migration preservation passed: existing identities, private profile text, provider image, roles, sessions, age checks and drafts are unchanged; galleries start empty.");
} catch {
  console.error("Photo migration preservation failed on its disposable database. Developer data was not changed.");
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
  if (disposable) {
    try { await disposable.dispose(); console.log("Removed this check's disposable database."); }
    catch { console.error("Could not remove this check's disposable database; developer data was not changed."); process.exitCode = 1; }
  }
}
