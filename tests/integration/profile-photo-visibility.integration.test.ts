import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { createPhotoRepository } from "../../lib/photos/repository";
import { createProfileRepository } from "../../lib/profiles/repository";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("profile disclosures never grant photo access and either-direction blocks protect old avatar references", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const photos = createPhotoRepository(prisma);
  const profiles = createProfileRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 8);
  const userIds = ["Alice", "Ben", "Charlie"].map((name) => `profile-photo-${name}-${suffix}`);
  try {
    await prisma.user.createMany({ data: userIds.map((id, index) => ({ id, name: "Private identity", email: `${id}@example.test`, emailVerified: true, role: index === 2 ? "admin" : "user" })) });
    const people = await Promise.all(userIds.map((userId, index) => prisma.memberProfile.create({ data: { userId, username: `${["Alice", "Ben", "Charlie"][index]}_${suffix}`, usernameKey: `${["alice", "ben", "charlie"][index]}_${suffix}` } })));
    const [alice, ben, charlie] = people;
    const now = new Date();
    const eligibility = { workflowId: "profile-photo-workflow", policyVersion: "profile-photo-policy", now };
    await prisma.ageVerification.createMany({ data: userIds.map((userId) => ({ userId, environment: "sandbox", country: "GB", status: "APPROVED", workflowId: eligibility.workflowId, policyVersion: eligibility.policyVersion, startedAt: now, expiresAt: new Date(now.getTime() + 86400_000) })) });
    const reservation = await photos.reservePhoto(alice.id);
    assert.ok(reservation.ok);
    const photo = await photos.finalizePhoto(alice.id, reservation.upload.id, { width: 100, height: 80, byteSize: 100 });
    assert.ok(photo?.isMain);

    await suite.test("sharing text leaves an Only me main photo private", async () => {
      const own = await profiles.getOwnProfileDetails(alice.id);
      assert.ok(own);
      assert.ok(await profiles.updateOwnProfileDetails(alice.id, { ...own, aboutMe: "A shared introduction.", sharedFields: ["aboutMe"] }));
      assert.equal((await profiles.getViewerProfile(ben.id, alice.id))?.details.aboutMe, "A shared introduction.");
      for (const viewer of [ben, charlie]) assert.equal(await photos.getMainPhotoAccess(viewer.id, alice.id), null);
      assert.equal((await photos.getOwnPhoto(alice.id, photo.id))?.audience, "only_me");
    });

    await suite.test("a selected main-photo grant allows Ben while unrelated Admin Charlie sees initials", async () => {
      assert.ok((await photos.savePhotoAudience(alice.id, photo.id, "selected_members", [ben.username], eligibility)).ok);
      assert.equal((await photos.getMainPhotoAccess(ben.id, alice.id))?.id, photo.id);
      assert.equal(await photos.getMainPhotoAccess(charlie.id, alice.id), null);
      assert.deepEqual((await photos.listSharedWithMe(ben.id)).map(({ id }) => id), [photo.id]);
    });

    await suite.test("blocks in either direction deny viewer data and every photo variant policy without changing grants", async () => {
      for (const [blockerMemberId, blockedMemberId] of [[alice.id, ben.id], [ben.id, alice.id]]) {
        await prisma.memberBlock.create({ data: { blockerMemberId, blockedMemberId } });
        assert.equal(await profiles.getViewerProfile(ben.id, alice.id), null);
        assert.equal(await profiles.canViewProfile(ben.id, alice.id), false);
        assert.equal(await photos.resolvePhotoAccess(ben.id, photo.id), null);
        assert.equal(await photos.getMainPhotoAccess(ben.id, alice.id), null);
        assert.deepEqual(await photos.listSharedWithMe(ben.id), []);
        assert.equal((await photos.getMainPhotoAccess(alice.id, alice.id))?.id, photo.id);
        assert.deepEqual((await photos.getOwnPhoto(alice.id, photo.id))?.grants, [{ id: ben.id, username: ben.username }]);
        await prisma.memberBlock.delete({ where: { blockerMemberId_blockedMemberId: { blockerMemberId, blockedMemberId } } });
      }
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
