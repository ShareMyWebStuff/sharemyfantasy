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
  "20261209160000_account_roles_businesses", "20261209200000_private_profile_details", "20261209220000_profile_photos",
  "20261209230000_member_invitation_sharing", "20261210000000_private_messaging", "20261210010000_profile_disclosures",
];
const tables = [
  ["user", "id"], ["session", "id"], ["account", "id"], ["verification", "id"], ["rateLimit", "id"],
  ["member_profile", "id"], ["age_verification", "userId"], ["invitation_draft", "id"], ["organization", "id"],
  ["member", "id"], ["invitation", "id"], ["business_application", "id"], ["profile_photo", "id"], ["photo_grant", "photoId"],
  ["published_member_invitation", "id"], ["invitation_interest", "id"],
  ["conversation", "id"], ["direct_message", "id"], ["member_block", "blockerMemberId"], ["message_report", "id"], ["profile_detail", "memberId"], ["profile_interest", "memberId"],
];
let disposable;
let client;
try {
  disposable = await createDisposableDatabase();
  client = new Client({ connectionString: disposable.url, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
  await client.connect();
  for (const name of legacyMigrations) await client.query(await readFile(new URL(`${name}/migration.sql`, migrationRoot), "utf8"));
  // Synthetic records are inserted only into this script's fresh database.
  await client.query(`
    INSERT INTO "user" ("id","name","email","emailVerified","role","createdAt","updatedAt") VALUES
      ('legacy-alice','Private fixture','alice@sharing-migration.example.test',true,'user','2026-12-08','2026-12-08'),
      ('legacy-ben','','ben@sharing-migration.example.test',true,'admin','2026-12-08','2026-12-08');
    INSERT INTO "session" ("id","token","userId","expiresAt","createdAt","updatedAt")
      VALUES ('legacy-session','synthetic-sharing-token','legacy-alice','2030-01-01','2026-12-08','2026-12-08');
    INSERT INTO "account" ("id","accountId","providerId","userId","createdAt","updatedAt")
      VALUES ('legacy-account','synthetic-google-id','google','legacy-alice','2026-12-08','2026-12-08');
    INSERT INTO "verification" ("id","identifier","value","expiresAt","createdAt","updatedAt")
      VALUES ('legacy-code','synthetic-login','synthetic-hash','2030-01-01','2026-12-08','2026-12-08');
    INSERT INTO "rateLimit" ("id","key","count","lastRequest") VALUES ('legacy-rate','synthetic-key',2,1234567890);
    INSERT INTO "member_profile" ("id","userId","username","usernameKey","aboutMe","generalArea","pronouns","hereFor","howToStart","createdAt","updatedAt") VALUES
      ('legacy-alice-profile','legacy-alice','LegacyAlice','legacyalice','Private introduction','Yorkshire','she/her',ARRAY['friendship'],ARRAY['chat_first'],'2026-12-08','2026-12-08'),
      ('legacy-ben-profile','legacy-ben','LegacyBen','legacyben','Private second profile','','',ARRAY[]::TEXT[],ARRAY[]::TEXT[],'2026-12-08','2026-12-08');
    INSERT INTO "age_verification" ("userId","attemptId","sessionId","environment","country","policyVersion","workflowId","status","startedAt","updatedAt","expiresAt")
      VALUES ('legacy-alice','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','sandbox','GB','legacy-policy','legacy-workflow','APPROVED','2026-12-08','2026-12-08','2030-01-01');
    INSERT INTO "invitation_draft" ("id","title","description","memberId","createdAt","updatedAt") VALUES
      ('legacy-title-only','Private title','','legacy-alice-profile','2026-12-08','2026-12-08'),
      ('legacy-description-only','','Private description','legacy-ben-profile','2026-12-08','2026-12-08');
    INSERT INTO "organization" ("id","name","slug","metadata","createdAt")
      VALUES ('legacy-org','Existing business','legacy-business','{"synthetic":true}','2026-12-08');
    INSERT INTO "member" ("id","organizationId","userId","role","createdAt") VALUES
      ('legacy-owner','legacy-org','legacy-alice','owner','2026-12-08'),
      ('legacy-staff','legacy-org','legacy-ben','member','2026-12-08');
    INSERT INTO "invitation" ("id","organizationId","email","role","status","expiresAt","inviterId","createdAt")
      VALUES ('legacy-business-invitation','legacy-org','invited@sharing-migration.example.test','member','pending','2030-01-01','legacy-alice','2026-12-08');
    INSERT INTO "business_application" ("id","applicantId","businessName","businessNameKey","businessType","status","organizationId","reviewedById","reviewedAt","createdAt","updatedAt")
      VALUES ('legacy-business-request','legacy-alice','Existing business','existing business','HOTEL_VENUE','APPROVED','legacy-org','legacy-ben','2026-12-08','2026-12-08','2026-12-08');
    INSERT INTO "profile_photo" ("id","ownerMemberId","imageKey","thumbnailKey","audience","status","width","height","byteSize","createdAt","updatedAt")
      VALUES ('33333333-3333-4333-8333-333333333333','legacy-alice-profile','photos/33333333-3333-4333-8333-333333333333/image.webp','photos/33333333-3333-4333-8333-333333333333/thumbnail.webp','selected_members','ready',640,480,2048,'2026-12-08','2026-12-08');
    UPDATE "member_profile" SET "mainPhotoId"='33333333-3333-4333-8333-333333333333',"hasPhotoHistory"=true WHERE "id"='legacy-alice-profile';
    INSERT INTO "photo_grant" ("photoId","granteeMemberId","createdAt")
      VALUES ('33333333-3333-4333-8333-333333333333','legacy-ben-profile','2026-12-08');
    INSERT INTO "invitation_draft" ("id","title","description","memberId","publicationRevision","createdAt","updatedAt")
      VALUES ('legacy-shared-draft','Previously shared invitation','Keep this snapshot unchanged.','legacy-alice-profile',1,'2026-12-08','2026-12-08');
    INSERT INTO "published_member_invitation" ("id","draftId","authorMemberId","title","description","publishedAt")
      VALUES ('44444444-4444-4444-8444-444444444444','legacy-shared-draft','legacy-alice-profile','Previously shared invitation','Keep this snapshot unchanged.','2026-12-08');
    INSERT INTO "invitation_interest" ("id","publicationId","responderMemberId","status","createdAt","decidedAt")
      VALUES ('55555555-5555-4555-8555-555555555555','44444444-4444-4444-8444-444444444444','legacy-ben-profile','ACCEPTED','2026-12-08','2026-12-08 12:00:00');
    INSERT INTO "conversation" ("id","participantAId","participantBId","createdAt","lastActivityAt")
      VALUES ('66666666-6666-4666-8666-666666666666','legacy-alice-profile','legacy-ben-profile','2026-12-08','2026-12-08 13:00:00');
    INSERT INTO "direct_message" ("id","conversationId","senderMemberId","clientToken","body","createdAt")
      VALUES ('77777777-7777-4777-8777-777777777777','66666666-6666-4666-8666-666666666666','legacy-ben-profile','88888888-8888-4888-8888-888888888888','Private existing message, never inferred into a profile.','2026-12-08 13:00:00');
    INSERT INTO "member_block" ("blockerMemberId","blockedMemberId","createdAt")
      VALUES ('legacy-alice-profile','legacy-ben-profile','2026-12-08 14:00:00');
    INSERT INTO "message_report" ("id","messageId","reporterMemberId","reason","explanation","status","createdAt","reviewedAt","reviewedById")
      VALUES ('99999999-9999-4999-8999-999999999999','77777777-7777-4777-8777-777777777777','legacy-alice-profile','other','Private report explanation','REVIEWED','2026-12-08 14:00:00','2026-12-08 15:00:00','legacy-ben');
    UPDATE "member_profile" SET "sharedFields"=ARRAY['aboutMe','gender'] WHERE "id"='legacy-alice-profile';
    INSERT INTO "profile_detail" ("memberId","field","value") VALUES
      ('legacy-alice-profile','gender','{"choices":["man"],"selfDescription":"Previously shared self-description"}'::JSONB),
      ('legacy-alice-profile','penisGirth','"Private legacy descriptor"'::JSONB);
    INSERT INTO "profile_interest" ("memberId","interestId","experience","guide","shared","discovery")
      VALUES ('legacy-alice-profile','social_meetups','enjoy',true,true,false);
  `);
  const snapshots = new Map();
  for (const [table, key] of tables) snapshots.set(table, (await client.query(`SELECT * FROM "${table}" ORDER BY "${key}"`)).rows);
  await client.query(await readFile(new URL("20261210020000_member_discovery/migration.sql", migrationRoot), "utf8"));
  for (const [table, key] of tables) {
    const after = (await client.query(`SELECT * FROM "${table}" ORDER BY "${key}"`)).rows;
    if (table === "member_profile") {
      for (const row of after) {
        assert.equal(row.discoverable, false);
        delete row.discoverable;
      }
    }
    assert.deepEqual(after, snapshots.get(table), `Existing ${table} records must remain unchanged.`);
  }
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "member_profile" WHERE "discoverable" = true')).rows[0].count, 0);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "profile_interest" WHERE "discovery" = true')).rows[0].count, 0);
  console.log("Discovery migration preservation passed: all existing data and profile visibility are unchanged; previously shared profiles remain unlisted, and no field or interest becomes searchable.");
} catch {
  console.error("Discovery migration preservation failed; the developer database was not touched.");
  process.exitCode = 1;
} finally {
  if (client) await client.end();
  if (disposable) {
    await disposable.dispose();
    console.log("Removed this check's disposable database.");
  }
}
