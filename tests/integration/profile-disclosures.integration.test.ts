import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Prisma } from "../../generated/prisma/client";
import { getPrisma } from "../../lib/prisma";
import { createProfileRepository } from "../../lib/profiles/repository";
import { createPhotoRepository } from "../../lib/photos/repository";
import { createMessageRepository } from "../../lib/messages/repository";
import { createPublishedInvitationRepository } from "../../lib/invitations/publications";
import { publicMemberSelect } from "../../lib/member-policy";
import type { ProfileDetailsFields } from "../../lib/profiles/details-validation";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("profile disclosures filter private values in SQL and preserve independent access boundaries", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const captured: unknown[] = [];
  const observed = new Proxy(prisma, { get(target, property) {
    if (property === "$queryRaw") return async (query: Prisma.Sql) => { const rows = await target.$queryRaw(query); captured.push(rows); return rows; };
    const value = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  } });
  const repository = createProfileRepository(observed);
  const photos = createPhotoRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 8);
  const userIds = ["Alice", "Ben", "Charlie"].map((name) => `disclosure-${name}-${suffix}`);
  const photoId = randomUUID();
  try {
    await prisma.user.createMany({ data: userIds.map((id, index) => ({ id, email: `${id}@example.test`, emailVerified: true, name: "Private login identity", role: index === 2 ? "admin" : "user" })) });
    const people = await Promise.all(userIds.map((userId, index) => prisma.memberProfile.create({ data: {
      userId, username: `${["Alice", "Ben", "Charlie"][index]}_${suffix}`, usernameKey: `${["alice", "ben", "charlie"][index]}_${suffix}`,
      aboutMe: index === 0 ? "Legacy private introduction" : "Other member's private introduction",
      generalArea: "Legacy private area", pronouns: "Legacy private pronouns", hereFor: ["friendship"], howToStart: ["chat_first"],
    } })));
    const [alice, ben, charlie] = people;
    await prisma.account.create({ data: { id: randomUUID(), userId: userIds[0], providerId: "google", accountId: `disclosure-provider-${suffix}` } });
    await prisma.session.create({ data: { id: randomUUID(), userId: userIds[0], token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) } });
    await prisma.ageVerification.create({ data: { userId: userIds[0], environment: "sandbox", country: "GB", workflowId: "fixture-workflow", policyVersion: "fixture-policy", status: "APPROVED", startedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) } });
    const draft = await prisma.invitationDraft.create({ data: { memberId: alice.id, title: "Shared invitation", description: "Invitation snapshot, not profile details." } });
    const publication = await prisma.publishedMemberInvitation.create({ data: { authorMemberId: alice.id, draftId: draft.id, title: draft.title, description: draft.description } });
    await prisma.profilePhoto.create({ data: { id: photoId, ownerMemberId: alice.id, imageKey: `photos/${photoId}/image.webp`, thumbnailKey: `photos/${photoId}/thumbnail.webp`, status: "ready", audience: "selected_members", width: 640, height: 480, byteSize: 1024 } });
    await prisma.photoGrant.create({ data: { photoId, granteeMemberId: ben.id } });
    await prisma.memberProfile.update({ where: { id: alice.id }, data: { mainPhotoId: photoId, hasPhotoHistory: true } });
    const pair = [alice.id, charlie.id].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    const conversation = await prisma.conversation.create({ data: { participantAId: pair[0], participantBId: pair[1] } });
    await prisma.directMessage.create({ data: { conversationId: conversation.id, senderMemberId: charlie.id, clientToken: randomUUID(), body: "Existing private conversation message." } });
    async function untouched() {
      return {
        users: await prisma.user.findMany({ where: { id: { in: userIds } }, orderBy: { id: "asc" } }),
        account: await prisma.account.findMany({ where: { userId: userIds[0] } }), session: await prisma.session.findMany({ where: { userId: userIds[0] } }),
        age: await prisma.ageVerification.findUnique({ where: { userId: userIds[0] } }),
        draft: await prisma.invitationDraft.findUnique({ where: { id: draft.id } }), publication: await prisma.publishedMemberInvitation.findUnique({ where: { id: publication.id } }),
        photo: await prisma.profilePhoto.findUnique({ where: { id: photoId } }), grants: await prisma.photoGrant.findMany({ where: { photoId } }),
        conversation: await prisma.conversation.findUnique({ where: { id: conversation.id } }), messages: await prisma.directMessage.findMany({ where: { conversationId: conversation.id } }),
        other: await prisma.memberProfile.findUnique({ where: { id: ben.id } }),
      };
    }
    const before = await untouched();
    const initial = await repository.getOwnProfileDetails(alice.id); assert.ok(initial);
    let current: ProfileDetailsFields = { ...initial };
    async function save(patch: Partial<ProfileDetailsFields>) {
      const saved = await repository.updateOwnProfileDetails(alice.id, { ...current, ...patch }); assert.ok(saved);
      current = { ...saved };
      return saved;
    }
    await suite.test("legacy optional details default to Only me and never enter the viewer SQL result, including owner preview", async () => {
      assert.deepEqual(initial.sharedFields, []); assert.deepEqual(initial.details, {}); assert.deepEqual(initial.interests, []);
      for (const viewerId of [ben.id, charlie.id, alice.id]) {
        captured.length = 0;
        const viewer = await repository.getViewerProfile(viewerId, alice.id); assert.ok(viewer);
        assert.deepEqual(viewer, { id: alice.id, username: alice.username, details: {}, interests: [] });
        assert.equal(captured.length, 1);
        assert.deepEqual(captured[0], [viewer], "the raw SQL result must already be privacy-filtered");
        for (const secret of [alice.aboutMe, alice.generalArea, alice.pronouns, "friendship", "chat_first", "@example.test"]) assert.equal(JSON.stringify(captured).includes(secret), false);
      }
      assert.equal(await repository.canViewProfile(ben.id, alice.id), true);
    });
    await suite.test("shared but empty detail values are absent from raw SQL results", async () => {
      await prisma.profileDetail.createMany({ data: [
        { memberId: alice.id, field: "height", value: " \n\t" },
        { memberId: alice.id, field: "gender", value: { choices: [], selfDescription: "" } },
      ] });
      await prisma.memberProfile.update({ where: { id: alice.id }, data: { sharedFields: ["height", "gender", "aboutMe"] } });
      const viewer = await repository.getViewerProfile(ben.id, alice.id); assert.ok(viewer);
      assert.deepEqual(viewer.details, { aboutMe: alice.aboutMe });
      await save({});
    });
    await suite.test("social interest, experience and guidance are one disclosure without exposing a private interest or identity", async () => {
      await save({ details: { gender: { choices: ["non_binary"], selfDescription: "Private identity nuance" }, anatomy: "Private anatomy value", penisGirth: "Private girth descriptor" }, interests: [
        { interestId: "social_meetups", role: null, experience: "enjoy", guide: true, shared: true, discovery: false },
        { interestId: "bdsm", role: "submissive", experience: "curious", guide: false, shared: false, discovery: false },
      ] });
      captured.length = 0;
      const viewer = await repository.getViewerProfile(ben.id, alice.id); assert.ok(viewer);
      assert.deepEqual(viewer.details, {});
      assert.deepEqual(viewer.interests, [{ interestId: "social_meetups", role: null, experience: "enjoy", guide: true }]);
      for (const secret of ["bdsm", "submissive", "Private identity nuance", "Private anatomy value", "Private girth descriptor"]) assert.equal(JSON.stringify(captured).includes(secret), false);
      const owner = await repository.getOwnProfileDetails(alice.id); assert.ok(owner?.interests.some((interest) => interest.interestId === "bdsm"));
      await save({ interests: current.interests.map((interest) => ({ ...interest, guide: false })) });
      assert.equal((await repository.getViewerProfile(ben.id, alice.id))?.interests[0].guide, false);
      assert.equal((await repository.getViewerProfile(ben.id, alice.id))?.interests[0].experience, "enjoy");
    });
    await suite.test("watersports role stays private with its interest, then shares and revokes together on the same profile ID", async () => {
      await save({ interests: [...current.interests, { interestId: "watersports", role: "giving", experience: "curious", guide: false, shared: false, discovery: false }] });
      captured.length = 0;
      await repository.getViewerProfile(ben.id, alice.id);
      assert.equal(JSON.stringify(captured).includes("watersports"), false); assert.equal(JSON.stringify(captured).includes("giving"), false);
      await save({ interests: current.interests.map((interest) => ({ ...interest, shared: interest.interestId === "watersports" || interest.shared })) });
      assert.deepEqual((await repository.getViewerProfile(ben.id, alice.id))?.interests.find((interest) => interest.interestId === "watersports"), { interestId: "watersports", role: "giving", experience: "curious", guide: false });
      await save({ interests: current.interests.map((interest) => ({ ...interest, shared: interest.interestId === "watersports" ? false : interest.shared })) });
      captured.length = 0;
      await repository.getViewerProfile(ben.id, alice.id);
      assert.equal(JSON.stringify(captured).includes("watersports"), false); assert.equal(JSON.stringify(captured).includes("giving"), false);
    });
    await suite.test("detail visibility is per unit, self-description stays attached to its choices, and clearing resets permission", async () => {
      await save({ aboutMe: "Shared introduction", details: { ...current.details, gender: { choices: ["non_binary"], selfDescription: "Shared identity description" }, height: "Around 170 cm" }, sharedFields: ["aboutMe", "gender", "height"] });
      assert.deepEqual((await repository.getViewerProfile(ben.id, alice.id))?.details, { aboutMe: "Shared introduction", gender: { choices: ["non_binary"], selfDescription: "Shared identity description" }, height: "Around 170 cm" });
      await save({ sharedFields: ["aboutMe"] });
      captured.length = 0;
      await repository.getViewerProfile(ben.id, alice.id);
      assert.equal(JSON.stringify(captured).includes("Shared identity description"), false);
      assert.equal(JSON.stringify(captured).includes("Around 170 cm"), false);
      await save({ aboutMe: "", details: {}, sharedFields: ["aboutMe", "gender"] });
      assert.deepEqual(current.sharedFields, []); assert.deepEqual(current.details, {});
      assert.deepEqual((await repository.getViewerProfile(ben.id, alice.id))?.details, {});
    });
    await suite.test("old APIs retain five-field DTOs and preserve extensions; owner IDs and privileged fields cannot be injected", async () => {
      const extension = { details: current.details, sharedFields: current.sharedFields, interests: current.interests };
      const legacy = await repository.getOwnProfile(alice.id); assert.ok(legacy);
      assert.deepEqual(Object.keys(legacy).sort(), ["aboutMe", "generalArea", "hereFor", "howToStart", "pronouns"]);
      await repository.updateOwnProfile(alice.id, { ...legacy, aboutMe: "Legacy API private update" });
      const after = await repository.getOwnProfileDetails(alice.id); assert.ok(after);
      assert.deepEqual({ details: after.details, sharedFields: after.sharedFields, interests: after.interests }, extension);
      current = { ...after };
      const malicious = { ...current, memberId: ben.id, userId: userIds[1], username: "Hijacked", mainPhotoId: null, role: "admin" };
      assert.ok(await repository.updateOwnProfileDetails(alice.id, malicious));
      assert.deepEqual(await prisma.memberProfile.findUnique({ where: { id: ben.id } }), before.other);
      assert.deepEqual(await prisma.memberProfile.findUniqueOrThrow({ where: { id: alice.id }, select: publicMemberSelect }), { id: alice.id, username: alice.username });
      assert.deepEqual(Object.keys((await createPublishedInvitationRepository(prisma).getPublishedInvitation(ben.id, publication.id))!.author).sort(), ["id", "username"]);
    });
    await suite.test("sharing text does not grant photos or messages and does not mutate other private records", async () => {
      await save({ aboutMe: "Eligible members may see this text", sharedFields: ["aboutMe"] });
      assert.ok(await repository.getViewerProfile(charlie.id, alice.id));
      assert.equal(await photos.getMainPhotoAccess(charlie.id, alice.id), null);
      assert.equal((await photos.getMainPhotoAccess(ben.id, alice.id))?.id, photoId);
      const messaging = createMessageRepository(prisma);
      const count = await prisma.conversation.count({ where: { OR: [{ participantAId: alice.id }, { participantBId: alice.id }] } });
      assert.ok(!(await messaging.openConversation(ben.id, alice.id)).ok);
      assert.equal(await prisma.conversation.count({ where: { OR: [{ participantAId: alice.id }, { participantBId: alice.id }] } }), count);
      assert.deepEqual(await untouched(), before);
    });
    await suite.test("concurrent complete saves never combine one tab's private values with another tab's sharing flags", async () => {
      const previous = current;
      const first: ProfileDetailsFields = { ...previous, aboutMe: "Shared value from first tab", details: { anatomy: "Private first-tab detail" }, sharedFields: ["aboutMe"],
        interests: [{ interestId: "social_meetups", role: null, experience: "enjoy", guide: false, shared: true, discovery: false }] };
      const second: ProfileDetailsFields = { ...previous, aboutMe: "Private value from second tab", details: { anatomy: "Shared second-tab detail" }, sharedFields: ["anatomy"],
        interests: [{ interestId: "watersports", role: "giving", experience: null, guide: false, shared: true, discovery: false }] };
      const saves = await Promise.all([repository.updateOwnProfileDetails(alice.id, first), repository.updateOwnProfileDetails(alice.id, second)]);
      assert.ok(saves.every(Boolean));
      const final = await repository.getOwnProfileDetails(alice.id); assert.ok(final);
      const winner = final.aboutMe === first.aboutMe ? first : second;
      assert.deepEqual(final, winner);
      const viewer = await repository.getViewerProfile(ben.id, alice.id); assert.ok(viewer);
      assert.deepEqual(viewer.details, winner === first ? { aboutMe: first.aboutMe } : { anatomy: second.details.anatomy });
      assert.ok(await repository.updateOwnProfileDetails(alice.id, previous));
    });
    await suite.test("blocks deny both profile directions, including Admin viewers, with the same outward result as missing profiles", async () => {
      for (const [blockerMemberId, blockedMemberId] of [[alice.id, ben.id], [ben.id, alice.id], [charlie.id, alice.id]]) {
        await prisma.memberBlock.create({ data: { blockerMemberId, blockedMemberId } });
        const viewerId = blockerMemberId === charlie.id ? charlie.id : ben.id;
        assert.equal(await repository.canViewProfile(viewerId, alice.id), false);
        assert.equal(await repository.getViewerProfile(viewerId, alice.id), null);
        assert.equal(await repository.getViewerProfile(alice.id, viewerId), null);
        assert.equal(await repository.getViewerProfile(viewerId, `missing-${suffix}`), null);
        await prisma.memberBlock.delete({ where: { blockerMemberId_blockedMemberId: { blockerMemberId, blockedMemberId } } });
      }
      assert.ok(await repository.getViewerProfile(ben.id, alice.id));
    });
    await suite.test("suspended or unverified parties cannot view or save, while malformed selectors cannot become SQL filters", async () => {
      for (const userId of [userIds[0], userIds[1]]) {
        await prisma.user.update({ where: { id: userId }, data: { banned: true } });
        assert.equal(await repository.getViewerProfile(ben.id, alice.id), null);
        assert.equal(await repository.canViewProfile(ben.id, alice.id), false);
        await prisma.user.update({ where: { id: userId }, data: { banned: false } });
      }
      await prisma.user.update({ where: { id: userIds[0] }, data: { emailVerified: false } });
      assert.equal(await repository.getOwnProfileDetails(alice.id), null);
      assert.equal(await repository.updateOwnProfileDetails(alice.id, current), null);
      assert.equal(await repository.getViewerProfile(ben.id, alice.id), null);
      await prisma.user.update({ where: { id: userIds[0] }, data: { emailVerified: true } });
      const snapshot = await repository.getOwnProfileDetails(alice.id);
      for (const malformed of [undefined, null, {}, { not: "" }, { in: [alice.id, ben.id] }, [], "", " "]) {
        const id = malformed as string;
        assert.equal(await repository.getOwnProfileDetails(id), null);
        assert.equal(await repository.updateOwnProfileDetails(id, current), null);
        assert.equal(await repository.getViewerProfile(ben.id, id), null);
        assert.equal(await repository.getViewerProfile(id, alice.id), null);
        assert.equal(await repository.canViewProfile(ben.id, id), false);
      }
      assert.deepEqual(await repository.getOwnProfileDetails(alice.id), snapshot);
    });
    await suite.test("database limits and search-consent constraints apply to every detail and interest", async () => {
      for (const sharedFields of [["unknown"], ["aboutMe", "aboutMe"]]) await assert.rejects(prisma.memberProfile.update({ where: { id: alice.id }, data: { sharedFields } }));
      await assert.rejects(prisma.memberProfile.update({ where: { id: alice.id }, data: { discoveryFields: ["aboutMe"] } }));
      for (const data of [
        { field: "unknown", value: "text" }, { field: "height", value: "🙂".repeat(21) },
        { field: "anatomy", value: "x".repeat(301) }, { field: "intimateCharacteristics", value: "x".repeat(201) },
        { field: "gender", value: { choices: ["unknown"], selfDescription: "" } },
        { field: "gender", value: { choices: ["woman"], selfDescription: "x".repeat(81) } },
        { field: "gender", value: { choices: ["woman"], selfDescription: "", discovery: true } },
      ]) await assert.rejects(prisma.profileDetail.upsert({ where: { memberId_field: { memberId: alice.id, field: data.field } }, update: { value: data.value }, create: { memberId: alice.id, ...data } }));
      for (const data of [
        { interestId: "unknown", role: null, discovery: false }, { interestId: "social_meetups", role: "giving", discovery: false },
        { interestId: "watersports", role: "dominant", discovery: false }, { interestId: "role_play", role: null, discovery: true },
      ]) await assert.rejects(prisma.profileInterest.upsert({ where: { memberId_interestId: { memberId: alice.id, interestId: data.interestId } }, update: data, create: { memberId: alice.id, ...data } }));
      const owner = await prisma.memberProfile.findUniqueOrThrow({ where: { id: alice.id } }); assert.deepEqual(owner.discoveryFields, []);
      assert.ok((await prisma.profileInterest.findMany({ where: { memberId: alice.id } })).every((interest) => !interest.discovery));
      assert.deepEqual(await repository.getOwnProfileDetails(alice.id), current);
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
