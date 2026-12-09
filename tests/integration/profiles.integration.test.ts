import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { createProfileRepository } from "../../lib/profiles/repository";
import { validateProfile, type ProfileFields } from "../../lib/profiles/validation";
import { publicMember, publicMemberSelect } from "../../lib/member-policy";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("private profile saves isolate the actor, enforce limits and preserve existing account data", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const repository = createProfileRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
  const userIds = [`profile-owner-${suffix}`, `profile-other-${suffix}`];
  const organizationId = randomUUID();
  const empty: ProfileFields = { aboutMe: "", generalArea: "", pronouns: "", hereFor: [], howToStart: [] };
  try {
    await prisma.user.createMany({ data: userIds.map((id, index) => ({
      id, email: `${id}@example.test`, emailVerified: true, name: "Private login identity", role: index === 0 ? "admin" : "user",
    })) });
    const owner = await prisma.memberProfile.create({ data: { userId: userIds[0], username: `Profile_${suffix}`, usernameKey: `profile_${suffix}` } });
    const other = await prisma.memberProfile.create({ data: {
      userId: userIds[1], username: `Other_${suffix}`, usernameKey: `other_${suffix}`,
      aboutMe: "Other member's private introduction", generalArea: "Another region", pronouns: "they/them", hereFor: ["conversation"], howToStart: ["chat_first"],
    } });
    await prisma.session.create({ data: { id: randomUUID(), token: randomUUID(), userId: userIds[0], expiresAt: new Date(Date.now() + 86_400_000) } });
    await prisma.account.create({ data: { id: randomUUID(), userId: userIds[0], providerId: "google", accountId: `profile-google-${suffix}` } });
    await prisma.ageVerification.create({ data: {
      userId: userIds[0], environment: "sandbox", country: "GB", policyVersion: "fixture-uk-policy", workflowId: `fixture-${suffix}`,
      status: "APPROVED", sessionId: `profile-session-${suffix}`, startedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000),
    } });
    const draft = await prisma.invitationDraft.create({ data: { memberId: owner.id, title: "Existing private draft", description: "Unaffected invitation content." } });
    await prisma.organization.create({ data: { id: organizationId, name: "Existing business", slug: `profile-business-${suffix}` } });
    await prisma.member.createMany({ data: userIds.map((userId, index) => ({ organizationId, userId, role: index === 0 ? "owner" : "member" })) });

    async function preservedRecords() {
      return {
        users: await prisma.user.findMany({ where: { id: { in: userIds } }, orderBy: { id: "asc" } }),
        sessions: await prisma.session.findMany({ where: { userId: { in: userIds } }, orderBy: { id: "asc" } }),
        accounts: await prisma.account.findMany({ where: { userId: { in: userIds } }, orderBy: { id: "asc" } }),
        age: await prisma.ageVerification.findUnique({ where: { userId: userIds[0] } }),
        draft: await prisma.invitationDraft.findUnique({ where: { id: draft.id } }),
        organization: await prisma.organization.findUnique({ where: { id: organizationId } }),
        staff: await prisma.member.findMany({ where: { organizationId }, orderBy: { id: "asc" } }),
        other: await prisma.memberProfile.findUnique({ where: { id: other.id } }),
      };
    }
    const unchanged = await preservedRecords();

    await suite.test("existing-style profile creation receives empty optional fields and owner DTO is narrow", async () => {
      assert.deepEqual(await repository.getOwnProfile(owner.id), empty);
      assert.deepEqual(Object.keys((await repository.getOwnProfile(other.id))!).sort(), ["aboutMe", "generalArea", "hereFor", "howToStart", "pronouns"]);
      assert.equal((await repository.getOwnProfile(other.id))?.aboutMe, other.aboutMe);
    });

    const checked = validateProfile({
      aboutMe: "  My own introduction.\n<b>Plain text stays text.</b>  ", generalArea: "  North Yorkshire  ", pronouns: " she/her ",
      hereFor: ["friendship", "dating", "friendship"], howToStart: ["chat_first", "decide_together"],
    });
    assert.ok(checked.ok);
    await suite.test("a save updates only the server-supplied actor profile and ignores forged owner or identity fields", async () => {
      const malicious = {
        ...checked.value, id: other.id, memberId: other.id, userId: userIds[1], username: "Hijacked", usernameKey: "hijacked",
        email: "changed@example.test", role: "user", ageStatus: "DECLINED", invitationDrafts: { deleteMany: {} },
      };
      const saved = await repository.updateOwnProfile(owner.id, malicious);
      assert.deepEqual(saved, checked.value);
      assert.deepEqual(await repository.getOwnProfile(owner.id), checked.value);
      assert.deepEqual(await preservedRecords(), unchanged);
      const after = await prisma.memberProfile.findUniqueOrThrow({ where: { id: owner.id } });
      assert.equal(after.username, owner.username);
      assert.equal(after.usernameKey, owner.usernameKey);
      assert.equal(after.userId, owner.userId);
      assert.equal(after.createdAt.getTime(), owner.createdAt.getTime());
    });

    await suite.test("public identity still contains only id and username after private profile edits", async () => {
      const projection = await prisma.memberProfile.findUniqueOrThrow({ where: { id: owner.id }, select: publicMemberSelect });
      assert.deepEqual(projection, { id: owner.id, username: owner.username });
      assert.deepEqual(publicMember(await prisma.memberProfile.findUniqueOrThrow({ where: { id: owner.id } })), projection);
    });

    await suite.test("malformed actor identifiers and invalid profile fields leave every profile unchanged", async () => {
      const before = await prisma.memberProfile.findMany({ where: { userId: { in: userIds } }, orderBy: { id: "asc" } });
      for (const malformed of [undefined, null, {}, { not: "" }, { in: [owner.id, other.id] }, [owner.id], "", " ", "id\0"]) {
        assert.equal(await repository.getOwnProfile(malformed as string), null);
        assert.equal(await repository.updateOwnProfile(malformed as string, empty), null);
      }
      for (const invalid of [{ aboutMe: "x".repeat(501) }, { pronouns: { set: "they/them" } }, { hereFor: ["unknown"] }, { howToStart: ["chat_first", "social_event", "decide_together"] }]) {
        assert.equal(await repository.updateOwnProfile(owner.id, { ...empty, ...invalid } as ProfileFields), null);
      }
      assert.equal(await repository.getOwnProfile(`missing-${suffix}`), null);
      assert.equal(await repository.updateOwnProfile(`missing-${suffix}`, empty), null);
      assert.deepEqual(await prisma.memberProfile.findMany({ where: { userId: { in: userIds } }, orderBy: { id: "asc" } }), before);
    });

    await suite.test("database rejects unknown, duplicate, null or oversized choices and text beyond UTF-16 limits", async () => {
      const badData = [
        { aboutMe: "x".repeat(501) }, { aboutMe: "🙂".repeat(251) },
        { generalArea: "x".repeat(81) }, { generalArea: "🙂".repeat(41) },
        { pronouns: "x".repeat(41) }, { pronouns: "🙂".repeat(21) },
        { hereFor: ["conversation", "friendship", "dating", "attend_events"] },
        { hereFor: ["unknown"] }, { hereFor: ["conversation", "conversation"] },
        { howToStart: ["chat_first", "social_event", "decide_together"] },
        { howToStart: ["unknown"] }, { howToStart: ["chat_first", "chat_first"] },
      ];
      for (const data of badData) await assert.rejects(prisma.memberProfile.update({ where: { id: owner.id }, data }));
      await assert.rejects(prisma.$executeRaw`UPDATE "member_profile" SET "hereFor" = NULL WHERE "id" = ${owner.id}`);
      await assert.rejects(prisma.$executeRaw`UPDATE "member_profile" SET "hereFor" = ARRAY[NULL]::TEXT[] WHERE "id" = ${owner.id}`);
      await assert.rejects(prisma.$executeRaw`UPDATE "member_profile" SET "howToStart" = ARRAY[NULL]::TEXT[] WHERE "id" = ${owner.id}`);
      await assert.rejects(prisma.$executeRaw`UPDATE "member_profile" SET "hereFor" = ARRAY[ARRAY['conversation']] WHERE "id" = ${owner.id}`);
      assert.deepEqual(await repository.getOwnProfile(owner.id), checked.value);
    });

    await suite.test("maximum valid values persist and an all-blank save clears every optional field", async () => {
      const maximum: ProfileFields = {
        aboutMe: "🙂".repeat(250), generalArea: "🙂".repeat(40), pronouns: "🙂".repeat(20),
        hereFor: ["conversation", "friendship", "dating"], howToStart: ["chat_first", "social_event"],
      };
      assert.deepEqual(await repository.updateOwnProfile(owner.id, maximum), maximum);
      assert.deepEqual(await repository.getOwnProfile(owner.id), maximum);
      assert.deepEqual(await repository.updateOwnProfile(owner.id, empty), empty);
      assert.deepEqual(await repository.getOwnProfile(owner.id), empty);
      assert.deepEqual(await preservedRecords(), unchanged);
      // The existing username CHECK/unique rules remain in force after the
      // additive profile migration and a complete edit/clear round trip.
      await assert.rejects(prisma.memberProfile.update({ where: { id: owner.id }, data: { username: "Bad-Name" } }));
      await assert.rejects(prisma.memberProfile.update({ where: { id: owner.id }, data: { usernameKey: "wrong_key" } }));
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.$disconnect();
  }
});
