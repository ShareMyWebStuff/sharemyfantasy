import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { Client } from "pg";
import { createDisposableDatabase } from "./disposable-db.mjs";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const migrationRoot = new URL("../prisma/migrations/", import.meta.url);
const legacyMigrations = [
  "20261208120000_init_auth", "20261208130000_age_verification",
  "20261209120000_invitation_drafts", "20261209160000_account_roles_businesses",
];
const upgrade = "20261209200000_private_profile_details";
const tables = [
  ["user", "id"], ["session", "id"], ["account", "id"], ["verification", "id"],
  ["rateLimit", "id"], ["member_profile", "id"], ["age_verification", "userId"],
  ["invitation_draft", "id"], ["organization", "id"], ["member", "id"],
  ["invitation", "id"], ["business_application", "id"],
];
let disposable;
let client;
try {
  disposable = await createDisposableDatabase();
  client = new Client({ connectionString: disposable.url, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
  await client.connect();
  for (const name of legacyMigrations) {
    await client.query(await readFile(new URL(`${name}/migration.sql`, migrationRoot), "utf8"));
  }
  // These are synthetic records in a fresh owned database, never accounts or
  // sessions from the developer database. Cover ordinary/Admin platform roles,
  // owner/staff memberships and every table that predates editable profiles.
  await client.query(`
    INSERT INTO "user" ("id","name","email","emailVerified","role","createdAt","updatedAt") VALUES
      ('legacy-person','Private fixture name','person@migration.example.test',true,'user','2026-12-08','2026-12-08'),
      ('legacy-admin','','admin@migration.example.test',true,'admin','2026-12-08','2026-12-08'),
      ('legacy-staff','','staff@migration.example.test',true,'user','2026-12-08','2026-12-08');
    INSERT INTO "organization" ("id","name","slug","metadata","createdAt")
      VALUES ('legacy-business','Migration business','migration-business','{"synthetic":true}','2026-12-08');
    INSERT INTO "member" ("id","organizationId","userId","role","createdAt") VALUES
      ('legacy-owner-membership','legacy-business','legacy-person','owner','2026-12-08'),
      ('legacy-staff-membership','legacy-business','legacy-staff','member','2026-12-08');
    INSERT INTO "session" ("id","token","userId","activeOrganizationId","expiresAt","createdAt","updatedAt")
      VALUES ('legacy-session','synthetic-profile-migration-token','legacy-person','legacy-business','2030-01-01','2026-12-08','2026-12-08');
    INSERT INTO "account" ("id","accountId","providerId","userId","idToken","createdAt","updatedAt")
      VALUES ('legacy-account','synthetic-provider-id','google','legacy-person','synthetic-private-provider-claim','2026-12-08','2026-12-08');
    INSERT INTO "verification" ("id","identifier","value","expiresAt","createdAt","updatedAt")
      VALUES ('legacy-verification','synthetic-migration-identifier','synthetic-hashed-code','2030-01-01','2026-12-08','2026-12-08');
    INSERT INTO "rateLimit" ("id","key","count","lastRequest")
      VALUES ('legacy-rate','synthetic-migration-rate-key',2,1234567890);
    INSERT INTO "member_profile" ("id","userId","username","usernameKey","createdAt","updatedAt")
      VALUES ('legacy-profile','legacy-person','Profile_Owner','profile_owner','2026-12-08','2026-12-08');
    INSERT INTO "age_verification" ("userId","attemptId","sessionId","environment","country","policyVersion","workflowId","status","startedAt","updatedAt","expiresAt","lastCheckedAt")
      VALUES ('legacy-person','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','sandbox','GB','legacy-policy','33333333-3333-4333-8333-333333333333','APPROVED','2026-12-08','2026-12-08','2030-01-01','2026-12-08');
    INSERT INTO "invitation_draft" ("id","title","description","memberId","createdAt","updatedAt")
      VALUES ('legacy-draft','Migration fixture','Synthetic private invitation content','legacy-profile','2026-12-08','2026-12-08');
    INSERT INTO "business_application" ("id","applicantId","businessName","businessNameKey","businessType","status","organizationId","reviewedById","reviewedAt","createdAt","updatedAt")
      VALUES ('legacy-application','legacy-person','Migration business','migration business','HOTEL_VENUE','APPROVED','legacy-business','legacy-admin','2026-12-08','2026-12-08','2026-12-08');
    INSERT INTO "invitation" ("id","organizationId","email","role","status","expiresAt","inviterId","createdAt")
      VALUES ('legacy-org-invite','legacy-business','synthetic-invite@migration.example.test','member','pending','2030-01-01','legacy-person','2026-12-08');
  `);
  const snapshots = new Map();
  for (const [table, key] of tables) snapshots.set(table, (await client.query(`SELECT * FROM "${table}" ORDER BY "${key}"`)).rows);
  await client.query(await readFile(new URL(`${upgrade}/migration.sql`, migrationRoot), "utf8"));
  for (const [table, key] of tables) {
    const before = snapshots.get(table);
    const after = (await client.query(`SELECT * FROM "${table}" ORDER BY "${key}"`)).rows;
    assert.equal(after.length, before.length);
    for (const [index, previous] of before.entries()) {
      assert.deepEqual(Object.fromEntries(Object.keys(previous).map((column) => [column, after[index][column]])), previous);
    }
  }
  const fields = (await client.query(`SELECT "aboutMe","generalArea","pronouns","hereFor","howToStart" FROM "member_profile" WHERE "id"=$1`, ["legacy-profile"])).rows[0];
  assert.deepEqual(fields, { aboutMe: "", generalArea: "", pronouns: "", hereFor: [], howToStart: [] });
  console.log("Profile migration preservation passed: all legacy values, roles, memberships, age records, sessions and drafts are unchanged; new profile details are empty.");
} catch {
  console.error("Profile migration preservation check failed on its disposable database. Developer data was not migrated or reset.");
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
