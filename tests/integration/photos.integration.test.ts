import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { MemberProfile } from "../../generated/prisma/client";
import { getPrisma } from "../../lib/prisma";
import { createPhotoRepository } from "../../lib/photos/repository";
import { publicMemberSelect } from "../../lib/member-policy";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("private photos enforce audience, stable grants, concurrent limits and permanent deletion", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const repository = createPhotoRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 9);
  const userIds = ["Alice", "Ben", "Charlie"].map((name) => `photo-${name}-${suffix}`);
  const now = new Date();
  const context = { workflowId: "photo-fixture-workflow", policyVersion: "photo-fixture-policy", now };
  const metadata = { width: 640, height: 480, byteSize: 2048 };
  try {
    await prisma.user.createMany({ data: userIds.map((id, index) => ({ id, email: `${id}@example.test`, name: "Private account name", emailVerified: true, role: index === 2 ? "admin" : "user" })) });
    const people: MemberProfile[] = [];
    for (let index = 0; index < userIds.length; index++) {
      people.push(await prisma.memberProfile.create({ data: { userId: userIds[index], username: `${["Alice", "Ben", "Charlie"][index]}_${suffix}`, usernameKey: `${["alice", "ben", "charlie"][index]}_${suffix}`, aboutMe: `Private introduction ${index}` } }));
      await prisma.ageVerification.create({ data: { userId: userIds[index], environment: "sandbox", country: "GB", status: "APPROVED", workflowId: context.workflowId, policyVersion: context.policyVersion, startedAt: now, expiresAt: new Date(now.getTime() + 86_400_000) } });
    }
    const [alice, ben, charlie] = people;
    const beforeUsers = await prisma.user.findMany({ where: { id: { in: userIds } }, orderBy: { id: "asc" } });
    const beforeAges = await prisma.ageVerification.findMany({ where: { userId: { in: userIds } }, orderBy: { userId: "asc" } });
    const beforeProfiles = people.map(({ id, userId, username, usernameKey, aboutMe, generalArea, pronouns, hereFor, howToStart, createdAt }) => ({ id, userId, username, usernameKey, aboutMe, generalArea, pronouns, hereFor, howToStart, createdAt }));
    const failed = await repository.reservePhoto(alice.id);
    assert.ok(failed.ok);
    await repository.abortUpload(alice.id, failed.upload.id);
    const first = await repository.reservePhoto(alice.id);
    const second = await repository.reservePhoto(alice.id);
    assert.ok(first.ok && second.ok);
    const firstId = first.upload.id;
    const secondId = second.upload.id;

    await suite.test("pending or failed uploads are never readable and first successful completion alone auto-selects main", async () => {
      for (const person of people) assert.equal(await repository.resolvePhotoAccess(person.id, firstId), null);
      assert.equal(await repository.getOwnPhoto(alice.id, firstId), null);
      assert.equal(await repository.finalizePhoto(ben.id, firstId, metadata), null);
      assert.equal(await repository.finalizePhoto(alice.id, failed.upload.id, metadata), null);
      const completedSecond = await repository.finalizePhoto(alice.id, secondId, metadata);
      assert.ok(completedSecond?.isMain);
      const completedFirst = await repository.finalizePhoto(alice.id, firstId, metadata);
      assert.ok(completedFirst && !completedFirst.isMain);
      assert.equal((await repository.listOwnPhotos(alice.id)).filter((photo) => photo.isMain).length, 1);
      assert.equal(await repository.abortUpload(alice.id, firstId), null);
      assert.equal((await repository.finalizePhoto(alice.id, secondId, metadata))?.isMain, true);
    });

    await suite.test("Only me denies Ben and platform-admin Charlie while owner DTO excludes storage and personal details", async () => {
      assert.ok(await repository.resolvePhotoAccess(alice.id, firstId));
      assert.equal(await repository.resolvePhotoAccess(ben.id, firstId), null);
      assert.equal(await repository.resolvePhotoAccess(charlie.id, firstId), null);
      assert.equal(await repository.resolvePhotoAccess(undefined as never, firstId), null);
      const photo = await repository.getOwnPhoto(alice.id, firstId);
      assert.ok(photo);
      assert.deepEqual(Object.keys(photo).sort(), ["audience", "createdAt", "grants", "height", "id", "isMain", "width"]);
      assert.deepEqual(photo.grants, []);
      assert.equal(await repository.getOwnPhoto(ben.id, firstId), null);
      assert.equal(await repository.setMainPhoto(ben.id, firstId), false);
      assert.equal(await repository.markPhotoDeleted(ben.id, firstId), null);
    });

    await suite.test("selected exact-username grants are atomic, case-insensitive and stable across username changes", async () => {
      const shared = await repository.savePhotoAudience(alice.id, firstId, "selected_members", [ben.username, ben.username.toLowerCase()], context);
      assert.ok(shared.ok);
      assert.deepEqual(shared.photo.grants, [{ id: ben.id, username: ben.username }]);
      assert.ok(await repository.resolvePhotoAccess(ben.id, firstId));
      assert.equal(await repository.resolvePhotoAccess(charlie.id, firstId), null);
      const withMe = await repository.listSharedWithMe(ben.id);
      assert.deepEqual(withMe.map((photo) => photo.id), [firstId]);
      assert.deepEqual(Object.keys(withMe[0].owner).sort(), ["id", "username"]);
      assert.deepEqual(await repository.listSharedWithMe(charlie.id), []);
      const stateBefore = await repository.getOwnPhoto(alice.id, firstId);
      for (const names of [[ben.username, "UnknownMember"], [alice.username], ["Ben*"], ["ab"]]) {
        const result = await repository.savePhotoAudience(alice.id, firstId, "selected_members", names, context);
        assert.ok(!result.ok && result.reason === "invalid_recipients");
      }
      assert.deepEqual(await repository.getOwnPhoto(alice.id, firstId), stateBefore);
      await prisma.memberProfile.update({ where: { id: ben.id }, data: { username: `RenamedBen_${suffix}`, usernameKey: `renamedben_${suffix}` } });
      assert.ok(await repository.resolvePhotoAccess(ben.id, firstId));
      assert.equal((await repository.getOwnPhoto(alice.id, firstId))?.grants[0].id, ben.id);
      await prisma.memberProfile.update({ where: { id: ben.id }, data: { username: ben.username, usernameKey: ben.usernameKey } });
    });

    await suite.test("revocation denies the old photo link and switching audience clears grants permanently", async () => {
      assert.ok((await repository.savePhotoAudience(alice.id, firstId, "selected_members", [], context)).ok);
      assert.equal(await repository.resolvePhotoAccess(ben.id, firstId), null);
      assert.deepEqual(await repository.listSharedWithMe(ben.id), []);
      assert.ok((await repository.savePhotoAudience(alice.id, firstId, "selected_members", [ben.username], context)).ok);
      assert.ok((await repository.savePhotoAudience(alice.id, firstId, "all_verified_members", [], context)).ok);
      assert.ok(await repository.resolvePhotoAccess(ben.id, firstId));
      assert.ok(await repository.resolvePhotoAccess(charlie.id, firstId));
      assert.equal(await prisma.photoGrant.count({ where: { photoId: firstId } }), 0);
      // A corrupted cross-owner pointer must never attribute Alice's public-
      // to-members photo to Ben, even though Charlie may view that photo.
      await prisma.memberProfile.update({ where: { id: ben.id }, data: { mainPhotoId: firstId } });
      assert.equal(await repository.getMainPhotoAccess(charlie.id, ben.id), null);
      await prisma.memberProfile.update({ where: { id: ben.id }, data: { mainPhotoId: null } });
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: true } });
      assert.equal(await repository.resolvePhotoAccess(ben.id, firstId), null);
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: false } });
      await prisma.user.update({ where: { id: userIds[0] }, data: { banned: true } });
      for (const person of people) assert.equal(await repository.resolvePhotoAccess(person.id, firstId), null);
      await prisma.user.update({ where: { id: userIds[0] }, data: { banned: false } });
      assert.ok((await repository.savePhotoAudience(alice.id, firstId, "selected_members", [], context)).ok);
      assert.equal(await repository.resolvePhotoAccess(ben.id, firstId), null);
      assert.ok((await repository.savePhotoAudience(alice.id, firstId, "only_me", [], context)).ok);
      assert.equal(await repository.resolvePhotoAccess(charlie.id, firstId), null);
    });

    await suite.test("sharing requires an unexpired matching-policy eligible recipient and never uses account roles", async () => {
      for (const mismatch of [{ status: "DECLINED" }, { expiresAt: new Date(now.getTime() - 1) }, { workflowId: "other" }, { policyVersion: "other" }]) {
        await prisma.ageVerification.update({ where: { userId: userIds[1] }, data: mismatch });
        assert.ok(!(await repository.savePhotoAudience(alice.id, firstId, "selected_members", [ben.username], context)).ok);
        await prisma.ageVerification.update({ where: { userId: userIds[1] }, data: { status: "APPROVED", expiresAt: new Date(now.getTime() + 86_400_000), workflowId: context.workflowId, policyVersion: context.policyVersion } });
      }
      assert.deepEqual(await repository.getOwnerEligibilityContext(alice.id, now), context);
      assert.equal(await repository.getOwnerEligibilityContext("missing", now), null);
    });

    await suite.test("six active/pending slots are enforced under simultaneous uploads and abandoned slots expire without resurrection", async () => {
      const attempts = await Promise.all(Array.from({ length: 12 }, () => repository.reservePhoto(alice.id)));
      const pending = attempts.filter((attempt) => attempt.ok);
      assert.equal(pending.length, 4);
      assert.ok(attempts.filter((attempt) => !attempt.ok).every((attempt) => !attempt.ok && attempt.reason === "limit"));
      assert.equal(await prisma.profilePhoto.count({ where: { ownerMemberId: alice.id, status: { in: ["uploading", "ready"] } } }), 6);
      assert.equal(await repository.expirePendingPhotos(alice.id, new Date(Date.now() + 60_000)), 4);
      for (const attempt of pending) assert.equal(await repository.finalizePhoto(alice.id, attempt.upload.id, metadata), null);
      assert.equal((await repository.listOwnPhotos(alice.id)).length, 2);
    });

    await suite.test("deleting main reverts to initials, later uploads never auto-promote, and explicit concurrent main changes keep audiences", async () => {
      const deleted = await repository.markPhotoDeleted(alice.id, secondId);
      assert.ok(deleted);
      assert.equal(await repository.getMainPhotoAccess(alice.id, alice.id), null);
      const later = await repository.reservePhoto(alice.id);
      assert.ok(later.ok);
      assert.ok((await repository.finalizePhoto(alice.id, later.upload.id, metadata)) && !(await repository.getOwnPhoto(alice.id, later.upload.id))?.isMain);
      assert.equal((await repository.listOwnPhotos(alice.id)).filter((photo) => photo.isMain).length, 0);
      await Promise.all(Array.from({ length: 10 }, (_, index) => repository.setMainPhoto(alice.id, index % 2 ? firstId : later.upload.id)));
      const photos = await repository.listOwnPhotos(alice.id);
      assert.equal(photos.filter((photo) => photo.isMain).length, 1);
      assert.ok(photos.every((photo) => photo.audience === "only_me"));
      assert.equal(await repository.getMainPhotoAccess(ben.id, alice.id), null);
      assert.equal(await repository.getMainPhotoAccess(charlie.id, alice.id), null);
    });

    await suite.test("deletion removes grants immediately, retries storage cleanup safely and rejects late finalization", async () => {
      assert.ok((await repository.savePhotoAudience(alice.id, firstId, "selected_members", [ben.username], context)).ok);
      const firstDelete = await repository.markPhotoDeleted(alice.id, firstId);
      assert.deepEqual(await repository.markPhotoDeleted(alice.id, firstId), firstDelete);
      assert.equal(await repository.resolvePhotoAccess(ben.id, firstId), null);
      assert.equal(await repository.resolvePhotoAccess(alice.id, firstId), null);
      assert.equal(await prisma.photoGrant.count({ where: { photoId: firstId } }), 0);
      assert.equal(await repository.finalizePhoto(alice.id, firstId, metadata), null);
      assert.ok((await repository.listCleanupPhotos(alice.id)).some((photo) => photo.id === firstId));
      assert.equal(await repository.markPhotoCleaned(alice.id, firstId), true);
      assert.ok(!(await repository.listCleanupPhotos(alice.id)).some((photo) => photo.id === firstId));
      assert.deepEqual(await repository.listCleanupPhotos(ben.id), []);
    });

    await suite.test("malformed selectors cannot bulk-change photos and no photo action changes profile text or public identity", async () => {
      const before = await prisma.profilePhoto.findMany({ where: { ownerMemberId: alice.id }, orderBy: { id: "asc" } });
      for (const malformed of [undefined, null, {}, { not: "" }, { in: before.map((photo) => photo.id) }, [randomUUID()], "", "not-a-uuid"]) {
        const id = malformed as string;
        assert.equal(await repository.resolvePhotoAccess(alice.id, id), null);
        assert.equal(await repository.getOwnPhoto(alice.id, id), null);
        assert.equal(await repository.setMainPhoto(alice.id, id), false);
        assert.equal(await repository.markPhotoDeleted(alice.id, id), null);
        assert.equal(await repository.finalizePhoto(alice.id, id, metadata), null);
        assert.ok(!(await repository.savePhotoAudience(alice.id, id, "all_verified_members", [], context)).ok);
      }
      assert.deepEqual(await prisma.profilePhoto.findMany({ where: { ownerMemberId: alice.id }, orderBy: { id: "asc" } }), before);
      const current = await prisma.memberProfile.findMany({ where: { userId: { in: userIds } }, orderBy: { id: "asc" } });
      const original = [...beforeProfiles].sort((a, b) => a.id.localeCompare(b.id));
      assert.deepEqual(current.map(({ id, userId, username, usernameKey, aboutMe, generalArea, pronouns, hereFor, howToStart, createdAt }) => ({ id, userId, username, usernameKey, aboutMe, generalArea, pronouns, hereFor, howToStart, createdAt })), original);
      assert.deepEqual(Object.keys(await prisma.memberProfile.findUniqueOrThrow({ where: { id: alice.id }, select: publicMemberSelect })).sort(), ["id", "username"]);
      assert.deepEqual((await prisma.user.findMany({ where: { id: { in: userIds } }, orderBy: { id: "asc" } })).map((row) => ({ ...row, updatedAt: null })), beforeUsers.map((row) => ({ ...row, updatedAt: null })));
      assert.deepEqual((await prisma.ageVerification.findMany({ where: { userId: { in: userIds } }, orderBy: { userId: "asc" } })).map((row) => ({ ...row, updatedAt: null })), beforeAges.map((row) => ({ ...row, updatedAt: null })));
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
