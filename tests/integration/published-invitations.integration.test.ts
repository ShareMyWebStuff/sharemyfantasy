import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { createInvitationRepository } from "../../lib/invitations/repository";
import { createPublishedInvitationRepository } from "../../lib/invitations/publications";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("member invitation snapshots, private responses and serialized lifecycle transitions", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const drafts = createInvitationRepository(prisma);
  const publications = createPublishedInvitationRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 9);
  const userIds = ["Alice", "Ben", "Charlie", "Cascade"].map((name) => `sharing-${name}-${suffix}`);
  try {
    await prisma.user.createMany({ data: userIds.map((id, index) => ({ id, email: `${id}@example.test`, emailVerified: true, name: "Private login identity", role: index === 2 ? "admin" : "user" })) });
    const people = await Promise.all(userIds.map((userId, index) => prisma.memberProfile.create({ data: {
      userId, username: `${["Alice", "Ben", "Charlie", "Cascade"][index]}_${suffix}`, usernameKey: `${["alice", "ben", "charlie", "cascade"][index]}_${suffix}`, aboutMe: `Private profile text ${index}`,
    } })));
    const [alice, ben, charlie, cascade] = people;
    async function shared(title: string, memberId = alice.id) {
      const draft = await drafts.createDraft(memberId, { title, description: `Members see ${title}.` });
      const preview = await publications.getSharePreview(memberId, draft.id);
      assert.ok(preview);
      const result = await publications.publishDraft(memberId, draft.id, preview.revision);
      assert.ok(result.ok);
      return { draft, preview, publication: result.publication };
    }
    const privateDraft = await drafts.createDraft(alice.id, { title: "Private before sharing", description: "Private description." });
    await suite.test("drafts remain private and sharing requires complete unchanged explicitly previewed text", async () => {
      // Other integration suites publish their own fixtures concurrently in
      // this disposable database. Assert this owner's drafts stay private.
      assert.deepEqual((await publications.listPublishedInvitations(ben.id)).filter((item) => item.author.id === alice.id), []);
      assert.equal(await publications.getSharePreview(ben.id, privateDraft.id), null);
      const preview = await publications.getSharePreview(alice.id, privateDraft.id);
      assert.ok(preview);
      await drafts.updateDraft(alice.id, privateDraft.id, { title: "Changed after preview", description: "Private replacement." });
      assert.deepEqual(await publications.publishDraft(alice.id, privateDraft.id, preview.revision), { ok: false, reason: "draft_changed" });
      const incomplete = await drafts.createDraft(alice.id, { title: "Title only", description: "" });
      const incompletePreview = await publications.getSharePreview(alice.id, incomplete.id);
      assert.ok(incompletePreview);
      assert.deepEqual(await publications.publishDraft(alice.id, incomplete.id, incompletePreview.revision), { ok: false, reason: "incomplete" });
      assert.equal(await prisma.publishedMemberInvitation.count({ where: { authorMemberId: alice.id } }), 0);
    });

    const firstDraft = await drafts.createDraft(alice.id, { title: "A shared evening", description: "An invitation snapshot." });
    const firstPreview = await publications.getSharePreview(alice.id, firstDraft.id);
    assert.ok(firstPreview);
    const concurrent = await Promise.all(Array.from({ length: 8 }, () => publications.publishDraft(alice.id, firstDraft.id, firstPreview.revision)));
    assert.ok(concurrent.every((result) => result.ok));
    const firstResult = concurrent[0];
    assert.ok(firstResult.ok);
    const first = firstResult.publication;
    await suite.test("concurrent share retries create one active snapshot without altering private edit timestamps or DTO", async () => {
      assert.equal(new Set(concurrent.filter((result) => result.ok).map((result) => result.publication.id)).size, 1);
      assert.equal(concurrent.filter((result) => result.ok && result.created).length, 1);
      assert.equal(await prisma.publishedMemberInvitation.count({ where: { draftId: firstDraft.id, withdrawnAt: null } }), 1);
      assert.deepEqual(await drafts.getDraft(alice.id, firstDraft.id), firstDraft);
      await assert.rejects(prisma.publishedMemberInvitation.create({ data: { id: randomUUID(), draftId: firstDraft.id, authorMemberId: alice.id, title: "Duplicate", description: "Duplicate active publication." } }));
      await drafts.updateDraft(alice.id, firstDraft.id, { title: "Private edited title", description: "Private edits never update the snapshot." });
      const visible = await publications.getPublishedInvitation(ben.id, first.id);
      assert.ok(visible);
      assert.equal(visible.title, first.title);
      assert.equal(visible.description, first.description);
      assert.deepEqual(Object.keys(visible.author).sort(), ["id", "username"]);
      for (const privateText of ["Private edited title", "Private profile text", "@example.test", "Private login identity"]) assert.equal(JSON.stringify(visible).includes(privateText), false);
      assert.equal(visible.ownInterest, null);
      assert.equal((await publications.getPublishedInvitation(alice.id, first.id))?.isOwn, true);
    });

    const interestAttempts = await Promise.all(Array.from({ length: 8 }, () => publications.expressInterest(ben.id, first.id)));
    const benFirst = interestAttempts[0];
    assert.ok(benFirst.ok);
    await suite.test("one response per member is idempotent, self-responses are rejected and participant identities remain private", async () => {
      assert.ok(interestAttempts.every((result) => result.ok && result.interest.id === benFirst.interest.id));
      assert.equal(await prisma.invitationInterest.count({ where: { publicationId: first.id, responderMemberId: ben.id } }), 1);
      assert.deepEqual(await publications.expressInterest(alice.id, first.id), { ok: false, reason: "self_response" });
      assert.deepEqual(await publications.decideInterest(charlie.id, first.id, benFirst.interest.id, "accept"), { ok: false, reason: "unavailable" });
      assert.equal((await publications.getPublishedInvitation(charlie.id, first.id))?.ownInterest, null);
      assert.deepEqual(await publications.listMyResponses(charlie.id), []);
      assert.equal(await publications.getOwnPublication(charlie.id, firstDraft.id), null);
      const owner = await publications.getOwnPublication(alice.id, firstDraft.id);
      assert.deepEqual(owner?.interests[0].responder, { id: ben.id, username: ben.username });
      assert.equal(JSON.stringify(await publications.listPublishedInvitations(charlie.id)).includes(ben.username), false);
      await assert.rejects(prisma.invitationInterest.create({ data: { publicationId: first.id, responderMemberId: ben.id } }));
    });

    await suite.test("Alice can accept Ben on one publication and decline him on another without replay reversing either decision", async () => {
      const accepted = await publications.decideInterest(alice.id, first.id, benFirst.interest.id, "accept");
      assert.ok(accepted.ok && accepted.interest.status === "ACCEPTED");
      const second = await shared("A second invitation");
      const secondInterest = await publications.expressInterest(ben.id, second.publication.id);
      assert.ok(secondInterest.ok);
      const declined = await publications.decideInterest(alice.id, second.publication.id, secondInterest.interest.id, "decline");
      assert.ok(declined.ok && declined.interest.status === "DECLINED");
      assert.deepEqual(await publications.expressInterest(ben.id, second.publication.id), { ok: true, interest: declined.interest });
      assert.deepEqual(await publications.decideInterest(alice.id, second.publication.id, secondInterest.interest.id, "accept"), { ok: false, reason: "already_decided" });
      assert.deepEqual(await publications.decideInterest(alice.id, first.id, benFirst.interest.id, "accept"), accepted);
      assert.deepEqual((await publications.listMyResponses(ben.id)).map((response) => response.status).sort(), ["ACCEPTED", "DECLINED"]);
      const independent = await publications.expressInterest(charlie.id, first.id);
      assert.ok(independent.ok);
      assert.ok((await publications.decideInterest(alice.id, first.id, independent.interest.id, "decline")).ok);
      assert.equal((await publications.getPublishedInvitation(ben.id, first.id))?.ownInterest?.status, "ACCEPTED");
    });

    await suite.test("conflicting tab decisions have one terminal winner and unchanged replay timestamps", async () => {
      const item = await shared("Decision race");
      const response = await publications.expressInterest(ben.id, item.publication.id);
      assert.ok(response.ok);
      const decisions = await Promise.all([publications.decideInterest(alice.id, item.publication.id, response.interest.id, "accept"), publications.decideInterest(alice.id, item.publication.id, response.interest.id, "decline")]);
      assert.equal(decisions.filter((result) => result.ok).length, 1);
      const final = await prisma.invitationInterest.findUniqueOrThrow({ where: { id: response.interest.id } });
      assert.ok(final.decidedAt && final.status !== "PENDING");
      assert.ok((await publications.decideInterest(alice.id, item.publication.id, final.id, final.status === "ACCEPTED" ? "accept" : "decline")).ok);
      assert.deepEqual(await prisma.invitationInterest.findUniqueOrThrow({ where: { id: final.id } }), final);
    });

    await suite.test("withdrawal purges snapshot content, closes pending responses and invalidates stale sharing and withdrawal tabs", async () => {
      const item = await shared("Withdraw this content");
      const response = await publications.expressInterest(ben.id, item.publication.id);
      assert.ok(response.ok);
      const privateBefore = await drafts.getDraft(alice.id, item.draft.id);
      assert.ok((await publications.withdrawPublication(alice.id, item.draft.id, item.publication.id)).ok);
      assert.deepEqual(await drafts.getDraft(alice.id, item.draft.id), privateBefore);
      assert.equal(await publications.getPublishedInvitation(ben.id, item.publication.id), null);
      assert.deepEqual(await publications.expressInterest(ben.id, item.publication.id), { ok: false, reason: "unavailable" });
      assert.deepEqual(await publications.decideInterest(alice.id, item.publication.id, response.interest.id, "accept"), { ok: false, reason: "withdrawn" });
      const tombstone = await prisma.publishedMemberInvitation.findUniqueOrThrow({ where: { id: item.publication.id } });
      assert.equal(tombstone.title, ""); assert.equal(tombstone.description, "");
      const mine = (await publications.listMyResponses(ben.id)).find((entry) => entry.id === response.interest.id);
      assert.ok(mine?.withdrawn); assert.equal(mine.publication, null);
      assert.equal(JSON.stringify(mine).includes(item.publication.title!), false);
      assert.deepEqual(await publications.publishDraft(alice.id, item.draft.id, item.preview.revision), { ok: false, reason: "draft_changed" });
      const fresh = await publications.getSharePreview(alice.id, item.draft.id);
      assert.ok(fresh && fresh.revision !== item.preview.revision);
      const replacement = await publications.publishDraft(alice.id, item.draft.id, fresh.revision);
      assert.ok(replacement.ok && replacement.created);
      assert.notEqual(replacement.publication.id, item.publication.id);
      assert.deepEqual(replacement.publication.interests, []);
      await prisma.publishedMemberInvitation.updateMany({ where: { draftId: item.draft.id }, data: { publishedAt: item.publication.publishedAt } });
      assert.equal((await publications.getOwnPublication(alice.id, item.draft.id))?.id, replacement.publication.id);
      assert.ok((await publications.withdrawPublication(alice.id, item.draft.id, item.publication.id)).ok);
      assert.ok(await publications.getPublishedInvitation(ben.id, replacement.publication.id));
    });

    await suite.test("withdrawal racing with interest or a decision leaves no reopened content or post-withdrawal mutation", async () => {
      const item = await shared("Response versus withdrawal");
      const results = await Promise.all([publications.withdrawPublication(alice.id, item.draft.id, item.publication.id), publications.expressInterest(ben.id, item.publication.id)]);
      assert.ok(results[0].ok);
      assert.equal(await publications.getPublishedInvitation(ben.id, item.publication.id), null);
      const responses = await prisma.invitationInterest.findMany({ where: { publicationId: item.publication.id } });
      assert.ok(responses.length <= 1);
      const decisionItem = await shared("Decision versus withdrawal");
      const response = await publications.expressInterest(ben.id, decisionItem.publication.id);
      assert.ok(response.ok);
      await Promise.all([publications.withdrawPublication(alice.id, decisionItem.draft.id, decisionItem.publication.id), publications.decideInterest(alice.id, decisionItem.publication.id, response.interest.id, "accept")]);
      const before = await prisma.invitationInterest.findUniqueOrThrow({ where: { id: response.interest.id } });
      assert.deepEqual(await publications.decideInterest(alice.id, decisionItem.publication.id, response.interest.id, "decline"), { ok: false, reason: "withdrawn" });
      assert.deepEqual(await prisma.invitationInterest.findUniqueOrThrow({ where: { id: response.interest.id } }), before);
    });

    await suite.test("deleting a draft atomically withdraws sharing, preserves participant tombstones and races safely with share", async () => {
      const item = await shared("Delete an active shared draft");
      const response = await publications.expressInterest(ben.id, item.publication.id);
      assert.ok(response.ok);
      assert.equal(await drafts.deleteDraft(ben.id, item.draft.id), false);
      assert.equal(await drafts.deleteDraft(alice.id, item.draft.id), true);
      const tombstone = await prisma.publishedMemberInvitation.findUniqueOrThrow({ where: { id: item.publication.id } });
      assert.ok(tombstone.withdrawnAt); assert.equal(tombstone.draftId, null); assert.equal(tombstone.title, "");
      assert.equal((await publications.listMyResponses(ben.id)).find((entry) => entry.id === response.interest.id)?.publication, null);
      const racing = await drafts.createDraft(alice.id, { title: "Share/delete race", description: "Only an active snapshot would be public." });
      const preview = await publications.getSharePreview(alice.id, racing.id); assert.ok(preview);
      await Promise.all([publications.publishDraft(alice.id, racing.id, preview.revision), drafts.deleteDraft(alice.id, racing.id)]);
      assert.equal(await drafts.getDraft(alice.id, racing.id), null);
      assert.equal(await prisma.publishedMemberInvitation.count({ where: { authorMemberId: alice.id, title: "Share/delete race", withdrawnAt: null } }), 0);
    });

    await suite.test("raw draft and parent-account cascades close publications before SET NULL constraints run", async () => {
      const raw = await shared("Raw deletion also closes sharing");
      await publications.expressInterest(ben.id, raw.publication.id);
      await prisma.invitationDraft.delete({ where: { id: raw.draft.id } });
      const tombstone = await prisma.publishedMemberInvitation.findUniqueOrThrow({ where: { id: raw.publication.id } });
      assert.ok(tombstone.withdrawnAt); assert.equal(tombstone.draftId, null); assert.equal(tombstone.title, "");
      const parent = await shared("Parent cascade", cascade.id);
      await publications.expressInterest(ben.id, parent.publication.id);
      await prisma.user.delete({ where: { id: userIds[3] } });
      assert.equal(await prisma.publishedMemberInvitation.count({ where: { id: parent.publication.id } }), 0);
      assert.equal(await prisma.invitationInterest.count({ where: { publicationId: parent.publication.id } }), 0);
    });

    await suite.test("suspended actors, authors and responders lose query/mutation access without role shortcuts", async () => {
      const item = await shared("Suspension boundary");
      const response = await publications.expressInterest(ben.id, item.publication.id); assert.ok(response.ok);
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: true } });
      assert.deepEqual(await publications.listPublishedInvitations(ben.id), []);
      assert.deepEqual(await publications.listMyResponses(ben.id), []);
      assert.deepEqual((await publications.getOwnPublication(alice.id, item.draft.id))?.interests, []);
      assert.deepEqual(await publications.decideInterest(alice.id, item.publication.id, response.interest.id, "accept"), { ok: false, reason: "unavailable" });
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: false } });
      await prisma.user.update({ where: { id: userIds[0] }, data: { banned: true } });
      assert.equal(await publications.getPublishedInvitation(charlie.id, item.publication.id), null);
      assert.deepEqual(await publications.expressInterest(charlie.id, item.publication.id), { ok: false, reason: "unavailable" });
      assert.equal(await drafts.updateDraft(alice.id, item.draft.id, { title: "Denied", description: "Denied" }), null);
      assert.equal(await drafts.deleteDraft(alice.id, item.draft.id), false);
      await prisma.user.update({ where: { id: userIds[0] }, data: { banned: false } });
    });

    await suite.test("malformed selectors and invalid state values cannot mutate publications or responses", async () => {
      const before = await prisma.publishedMemberInvitation.findMany({ orderBy: { id: "asc" } });
      const interestsBefore = await prisma.invitationInterest.findMany({ orderBy: { id: "asc" } });
      for (const malformed of [undefined, null, {}, { not: "" }, { in: [first.id] }, [], "", " "]) {
        const id = malformed as string;
        assert.equal(await publications.getPublishedInvitation(ben.id, id), null);
        assert.ok(!(await publications.publishDraft(alice.id, id, firstPreview.revision)).ok);
        assert.ok(!(await publications.withdrawPublication(alice.id, firstDraft.id, id)).ok);
        assert.ok(!(await publications.expressInterest(ben.id, id)).ok);
        assert.ok(!(await publications.decideInterest(alice.id, first.id, id, "accept")).ok);
      }
      assert.deepEqual(await prisma.publishedMemberInvitation.findMany({ orderBy: { id: "asc" } }), before);
      assert.deepEqual(await prisma.invitationInterest.findMany({ orderBy: { id: "asc" } }), interestsBefore);
      await assert.rejects(prisma.invitationInterest.update({ where: { id: benFirst.interest.id }, data: { status: "PENDING" } }));
      await assert.rejects(prisma.invitationInterest.update({ where: { id: benFirst.interest.id }, data: { status: "UNKNOWN" } }));
      await assert.rejects(prisma.publishedMemberInvitation.update({ where: { id: first.id }, data: { withdrawnAt: new Date() } }));
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
