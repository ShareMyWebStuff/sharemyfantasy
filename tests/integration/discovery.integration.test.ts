import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { createProfileRepository } from "../../lib/profiles/repository";
import { createDiscoveryRepository } from "../../lib/discovery/repository";
import { createPhotoRepository } from "../../lib/photos/repository";
import { createMessageRepository } from "../../lib/messages/repository";
import type { ProfileDetailsFields } from "../../lib/profiles/details-validation";
import type { DiscoveryCriterion, DiscoverySearch } from "../../lib/discovery/validation";
import type { ProfileInterest } from "../../lib/profiles/catalog";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("Discover uses only explicit listing and searchable disclosed values for filtering, ranking and pages", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const profiles = createProfileRepository(prisma);
  const discovery = createDiscoveryRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 6);
  const userIds: string[] = [];
  const proof = { workflowId: `discovery-${suffix}`, policyVersion: `policy-${suffix}`, environment: "sandbox", country: "GB", status: "APPROVED", startedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) };
  const interests = (role: ProfileInterest["role"] = "giving", experience: ProfileInterest["experience"] = "enjoy", guide = true): ProfileInterest[] => [
    { interestId: "social_meetups", role: null, experience: "enjoy", guide: true, shared: true, discovery: true },
    { interestId: "watersports", role, experience, guide, shared: true, discovery: true },
  ];
  const baseline: ProfileDetailsFields = {
    aboutMe: "Private biography must never affect search", generalArea: "Private area", pronouns: "Private pronouns", hereFor: ["friendship"], howToStart: ["coffee_or_drink"],
    details: { gender: { choices: ["man"], selfDescription: "Private extra words" }, identityDescriptors: { choices: ["trans"], selfDescription: "" }, sexualOrientation: { choices: ["queer"], selfDescription: "" }, ethnicity: "Black", eyeColour: "BLUE", penisGirth: "Thick" },
    sharedFields: ["gender", "identityDescriptors", "sexualOrientation", "ethnicity", "eyeColour", "penisGirth", "hereFor", "howToStart"],
    discoverable: true, discoveryFields: ["gender", "identityDescriptors", "sexualOrientation", "ethnicity", "eyeColour", "penisGirth", "hereFor", "howToStart"], interests: interests(),
  };
  async function candidate(label: string, patch: Partial<ProfileDetailsFields> = {}, withProof = true) {
    const userId = `discover-${label}-${suffix}`; userIds.push(userId);
    await prisma.user.create({ data: { id: userId, email: `${userId}@example.test`, name: "Private login name", emailVerified: true, role: label === "Z_Hidden" ? "admin" : "user" } });
    const member = await prisma.memberProfile.create({ data: { userId, username: `${label}_${suffix}`, usernameKey: `${label}_${suffix}`.toLowerCase() } });
    if (withProof) await prisma.ageVerification.create({ data: { userId, ...proof } });
    assert.ok(await profiles.updateOwnProfileDetails(member.id, { ...baseline, ...patch }));
    return member;
  }
  const field = (key: "gender" | "identityDescriptors" | "ethnicity" | "eyeColour" | "penisGirth" | "hereFor" | "howToStart", value: string, priority: "required" | "preferred" = "required"): DiscoveryCriterion => ({ kind: "field", field: key, value, priority });
  const ws = (patch: Partial<Extract<DiscoveryCriterion, { kind: "interest" }>> = {}): DiscoveryCriterion => ({ kind: "interest", interestId: "watersports", role: "giving", experience: "enjoy", guide: null, priority: "required", ...patch });
  const search = (viewerId: string, criteria: DiscoveryCriterion[], page = 1) => discovery.searchMembers(viewerId, { criteria, page });
  try {
    const viewer = await candidate("Viewer", { discoverable: false });
    const legacyShared = await candidate("Legacy", { discoverable: false });
    const full = await candidate("Full");
    const visibleOnly = await candidate("VisibleOnly", { discoveryFields: baseline.discoveryFields.filter((key) => key !== "penisGirth") });
    const both = await candidate("Both", { interests: interests("both") });
    const receiving = await candidate("Receiving", { interests: interests("receiving") });
    const curious = await candidate("Curious", { interests: interests("giving", "curious") });
    const unspecified = await candidate("Unspecified", { interests: interests("giving", null) });
    const splitGuide = await candidate("SplitGuide", { interests: interests("giving", "enjoy", false) });
    const profileOnlyInterest = await candidate("ProfileOnly", { interests: interests().map((interest) => ({ ...interest, discovery: false })) });
    const requiredFive = [field("gender", "man"), field("identityDescriptors", "trans"), field("ethnicity", " black "), field("eyeColour", "blue"), field("penisGirth", "thick")];
    await suite.test("sharing before opt-in stays viewable but unlisted; an unlisted eligible member can use Discover", async () => {
      const shared = await profiles.getViewerProfile(viewer.id, legacyShared.id); assert.ok(shared?.details.ethnicity);
      const result = await search(viewer.id, []);
      assert.ok(result.members.some((member) => member.id === full.id));
      assert.ok(!result.members.some((member) => member.id === legacyShared.id || member.id === viewer.id));
      assert.equal((await profiles.getOwnProfileDetails(viewer.id))?.discoverable, false);
      for (const member of result.members) assert.deepEqual(Object.keys(member).sort(), ["id", "username"]);
      assert.deepEqual(Object.keys(result).sort(), ["hasMore", "members", "page"]);
    });
    await suite.test("all required criteria are enforced and profile-only text cannot satisfy one missing permission", async () => {
      const result = await search(viewer.id, requiredFive);
      assert.ok(result.members.some((member) => member.id === full.id));
      assert.ok(!result.members.some((member) => member.id === visibleOnly.id));
      assert.equal((await profiles.getViewerProfile(viewer.id, visibleOnly.id))?.details.penisGirth, "Thick");
      assert.equal((await profiles.getOwnProfileDetails(full.id))?.details.eyeColour, "BLUE", "exact matching must preserve original wording");
      assert.deepEqual((await search(viewer.id, [field("eyeColour", "blue' OR 1=1 --")])).members, []);
    });
    await suite.test("a preferred profile-only value cannot promote a member or affect ordering when changed", async () => {
      const plain = await candidate("A_Plain", { details: { ...baseline.details, eyeColour: "brown" } });
      const hidden = await candidate("Z_Hidden", { discoveryFields: baseline.discoveryFields.filter((key) => key !== "eyeColour") });
      const criterion = [field("eyeColour", "blue", "preferred")];
      const before = await search(viewer.id, criterion);
      assert.ok(before.members.findIndex((member) => member.id === plain.id) < before.members.findIndex((member) => member.id === hidden.id));
      const own = await profiles.getOwnProfileDetails(hidden.id); assert.ok(own);
      assert.ok(await profiles.updateOwnProfileDetails(hidden.id, { ...own, details: { ...own.details, eyeColour: "green" } }));
      assert.deepEqual(await search(viewer.id, criterion), before);
    });
    await suite.test("interest attributes match the same consented row with Giving/Receiving including Both", async () => {
      const giving = (await search(viewer.id, [ws()])).members.map((member) => member.id);
      assert.ok(giving.includes(full.id) && giving.includes(both.id));
      for (const excluded of [receiving, curious, unspecified, profileOnlyInterest]) assert.ok(!giving.includes(excluded.id));
      const receivingResult = (await search(viewer.id, [ws({ role: "receiving" })])).members.map((member) => member.id);
      assert.ok(receivingResult.includes(receiving.id) && receivingResult.includes(both.id));
      const guided = (await search(viewer.id, [ws({ guide: true })])).members.map((member) => member.id);
      assert.ok(guided.includes(full.id) && !guided.includes(splitGuide.id), "Social guidance must not satisfy Watersports guidance");
      const combined = await search(viewer.id, [field("howToStart", "coffee_or_drink"), { kind: "interest", interestId: "social_meetups", role: null, experience: "enjoy", guide: true, priority: "required" }]);
      assert.ok(combined.members.some((member) => member.id === full.id));
    });
    await suite.test("current proof, suspension, verification and both-direction blocks gate every search", async () => {
      const expired = await candidate("Expired");
      const declined = await candidate("Declined");
      const oldPolicy = await candidate("OldPolicy");
      const oldWorkflow = await candidate("OldWorkflow");
      const noProof = await candidate("NoProof", {}, false);
      const banned = await candidate("Banned");
      const unverified = await candidate("Unverified");
      await prisma.ageVerification.update({ where: { userId: expired.userId }, data: { expiresAt: new Date(Date.now() - 1) } });
      await prisma.ageVerification.update({ where: { userId: declined.userId }, data: { status: "DECLINED" } });
      await prisma.ageVerification.update({ where: { userId: oldPolicy.userId }, data: { policyVersion: "old-policy" } });
      await prisma.ageVerification.update({ where: { userId: oldWorkflow.userId }, data: { workflowId: "old-workflow" } });
      await prisma.user.update({ where: { id: banned.userId }, data: { banned: true } });
      await prisma.user.update({ where: { id: unverified.userId }, data: { emailVerified: false } });
      const allPages = [...(await search(viewer.id, [], 1)).members, ...(await search(viewer.id, [], 2)).members];
      for (const denied of [expired, declined, oldPolicy, oldWorkflow, noProof, banned, unverified]) assert.ok(!allPages.some((member) => member.id === denied.id));
      for (const [blockerMemberId, blockedMemberId] of [[full.id, viewer.id], [viewer.id, full.id]]) {
        await prisma.memberBlock.create({ data: { blockerMemberId, blockedMemberId } });
        assert.ok(!(await search(viewer.id, requiredFive)).members.some((member) => member.id === full.id));
        await prisma.memberBlock.delete({ where: { blockerMemberId_blockedMemberId: { blockerMemberId, blockedMemberId } } });
      }
      await prisma.ageVerification.update({ where: { userId: viewer.userId }, data: { expiresAt: new Date(Date.now() - 1) } });
      assert.deepEqual((await search(viewer.id, [])).members, []);
      await prisma.ageVerification.update({ where: { userId: viewer.userId }, data: { expiresAt: proof.expiresAt } });
    });
    await suite.test("pagination and ranking occur in SQL with stable C-order ties and no scores or counts in results", async () => {
      const group = `Pagination-${suffix}`;
      const pages = [];
      for (let index = 0; index < 17; index++) pages.push(await candidate(`Page${String(index).padStart(2, "0")}`, { details: { ethnicity: group }, sharedFields: ["ethnicity"], discoveryFields: ["ethnicity"], interests: [] }));
      const criteria = [field("ethnicity", group)];
      const first = await search(viewer.id, criteria, 1); const second = await search(viewer.id, criteria, 2);
      assert.equal(first.members.length, 12); assert.equal(first.hasMore, true); assert.equal(second.members.length, 5); assert.equal(second.hasMore, false);
      assert.deepEqual([...first.members, ...second.members].map((member) => member.id), pages.map((member) => member.id));
      assert.deepEqual(await search(viewer.id, criteria, 1), first);
      assert.deepEqual((await search(viewer.id, criteria, 3)).members, []);
      assert.equal(JSON.stringify(first).includes("score"), false); assert.equal(JSON.stringify(first).includes("count"), false);
    });
    await suite.test("private/clear/off/remove revocation is atomic and re-enabling restores no old permission", async () => {
      const own = await profiles.getOwnProfileDetails(full.id); assert.ok(own);
      assert.ok(await profiles.updateOwnProfileDetails(full.id, { ...own, sharedFields: own.sharedFields.filter((key) => key !== "penisGirth") }));
      assert.ok(!(await search(viewer.id, requiredFive)).members.some((member) => member.id === full.id));
      assert.ok(await profiles.updateOwnProfileDetails(full.id, own));
      const unrelated = await profiles.updateOwnProfileDetails(full.id, { ...own, aboutMe: "Only an unrelated biography edit" }); assert.ok(unrelated);
      assert.deepEqual(unrelated.discoveryFields, own.discoveryFields); assert.ok(unrelated.interests.every((interest) => interest.discovery));
      const off = await profiles.updateOwnProfileDetails(full.id, { ...unrelated, discoverable: false }); assert.ok(off);
      assert.deepEqual(off.discoveryFields, []); assert.ok(off.interests.every((interest) => !interest.discovery));
      assert.ok(!(await search(viewer.id, requiredFive)).members.some((member) => member.id === full.id));
      const on = await profiles.updateOwnProfileDetails(full.id, { ...off, discoverable: true }); assert.ok(on);
      assert.deepEqual(on.discoveryFields, []); assert.ok(on.interests.every((interest) => !interest.discovery));
      assert.ok(!(await search(viewer.id, requiredFive)).members.some((member) => member.id === full.id));
      assert.ok(await profiles.updateOwnProfileDetails(full.id, { ...own, details: { ...own.details, penisGirth: "" }, interests: own.interests.filter((interest) => interest.interestId !== "watersports") }));
      const cleared = await profiles.getOwnProfileDetails(full.id); assert.ok(cleared);
      assert.ok(!cleared.discoveryFields.includes("penisGirth")); assert.ok(!cleared.interests.some((interest) => interest.interestId === "watersports"));
      assert.ok(await profiles.updateOwnProfileDetails(full.id, own));
    });
    await suite.test("database revocation checks reject private search fields and interest consent while unlisted", async () => {
      await assert.rejects(prisma.memberProfile.update({ where: { id: full.id }, data: { discoveryFields: ["aboutMe"] } }));
      await assert.rejects(prisma.memberProfile.update({ where: { id: full.id }, data: { discoveryFields: ["height"] } }));
      await assert.rejects(prisma.profileInterest.update({ where: { memberId_interestId: { memberId: full.id, interestId: "watersports" } }, data: { shared: false, discovery: true } }));
      await prisma.memberProfile.update({ where: { id: full.id }, data: { discoverable: false } });
      assert.deepEqual((await prisma.memberProfile.findUniqueOrThrow({ where: { id: full.id } })).discoveryFields, []);
      assert.ok((await prisma.profileInterest.findMany({ where: { memberId: full.id } })).every((interest) => !interest.discovery));
      await assert.rejects(prisma.profileInterest.update({ where: { memberId_interestId: { memberId: full.id, interestId: "watersports" } }, data: { discovery: true } }));
      await prisma.memberProfile.update({ where: { id: full.id }, data: { discoverable: true } });
      assert.deepEqual((await profiles.getOwnProfileDetails(full.id))?.discoveryFields, []);
      assert.ok((await profiles.getOwnProfileDetails(full.id))?.interests.every((interest) => !interest.discovery));
      assert.ok(await profiles.updateOwnProfileDetails(full.id, baseline));
      const basic = await profiles.getOwnProfile(full.id); assert.ok(basic);
      await profiles.updateOwnProfile(full.id, { ...basic, howToStart: [] });
      assert.ok(!(await profiles.getOwnProfileDetails(full.id))?.discoveryFields.includes("howToStart"));
    });
    await suite.test("Discover never grants photo or messaging access, and malformed criteria cannot silently broaden a search", async () => {
      const photoId = randomUUID();
      await prisma.profilePhoto.create({ data: { id: photoId, ownerMemberId: both.id, imageKey: `photos/${photoId}/image.webp`, thumbnailKey: `photos/${photoId}/thumbnail.webp`, status: "ready", audience: "selected_members", width: 100, height: 100, byteSize: 10 } });
      await prisma.photoGrant.create({ data: { photoId, granteeMemberId: viewer.id } });
      await prisma.memberProfile.update({ where: { id: both.id }, data: { mainPhotoId: photoId, hasPhotoHistory: true } });
      assert.ok((await search(viewer.id, [])).members.some((member) => member.id === both.id));
      const photoRepository = createPhotoRepository(prisma);
      assert.equal((await photoRepository.getMainPhotoAccess(viewer.id, both.id))?.id, photoId);
      assert.equal(await photoRepository.getMainPhotoAccess(visibleOnly.id, both.id), null);
      const messages = createMessageRepository(prisma);
      const before = await prisma.conversation.count({ where: { OR: [{ participantAId: viewer.id }, { participantBId: viewer.id }] } });
      assert.ok(!(await messages.openConversation(viewer.id, both.id)).ok);
      assert.equal(await prisma.conversation.count({ where: { OR: [{ participantAId: viewer.id }, { participantBId: viewer.id }] } }), before);
      for (const malformed of [{ criteria: [{ kind: "field", field: "aboutMe", value: "private", priority: "required" }], page: 1 }, { criteria: [{ kind: "field", field: "gender", value: "unknown", priority: "required" }], page: 1 }, { criteria: [], page: 0 }]) await assert.rejects(discovery.searchMembers(viewer.id, malformed as DiscoverySearch), /Invalid discovery search/);
      assert.deepEqual((await discovery.searchMembers({ not: "" } as unknown as string, { criteria: [], page: 1 })).members, []);
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
