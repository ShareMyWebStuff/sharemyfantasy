import "dotenv/config";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createInvitationRepository } from "../../lib/invitations/repository";
import { getPrisma } from "../../lib/prisma";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("private invitation drafts enforce ownership, deterministic ordering and database limits", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const repository = createInvitationRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const userIds = [`draft-test-owner-${suffix}`, `draft-test-other-${suffix}`];
  const username = `DraftOwner_${suffix}`;

  try {
    await prisma.user.createMany({
      data: userIds.map((id) => ({
        id,
        name: "Private Fixture Name",
        email: `${id}@example.test`,
        emailVerified: true,
        image: "https://example.test/private-fixture-photo.png",
      })),
    });
    const owner = await prisma.memberProfile.create({
      data: { userId: userIds[0], username, usernameKey: username.toLowerCase() },
    });
    const other = await prisma.memberProfile.create({
      data: { userId: userIds[1], username: `DraftOther_${suffix}`, usernameKey: `draftother_${suffix}` },
    });
    const ageBefore = await prisma.ageVerification.create({
      data: {
        userId: userIds[0],
        environment: "sandbox",
        country: "GB",
        policyVersion: "fixture-policy",
        workflowId: "fixture-workflow",
        status: "APPROVED",
        sessionId: `fixture-session-${suffix}`,
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const primary = await repository.createDraft(owner.id, {
      title: "A quiet evening",
      description: "A private invitation draft.",
    });
    const foreign = await repository.createDraft(other.id, { title: "Another member's private draft", description: "Private content." });

    await suite.test("create stores only draft content and returns an explicit private-content DTO", async () => {
      assert.deepEqual(Object.keys(primary).sort(), ["createdAt", "description", "id", "title", "updatedAt"]);
      assert.equal(primary.title, "A quiet evening");
      assert.equal(primary.description, "A private invitation draft.");
      assert.ok(primary.createdAt instanceof Date && primary.updatedAt instanceof Date);
      assert.equal((await prisma.invitationDraft.findUnique({ where: { id: primary.id } }))?.memberId, owner.id);
      assert.equal(await prisma.invitationDraft.count({ where: { memberId: owner.id } }), 1);
    });

    await suite.test("owner-scoped lists and lookups never expose another member's draft", async () => {
      assert.deepEqual((await repository.listDrafts(owner.id)).map((draft) => draft.id), [primary.id]);
      assert.deepEqual((await repository.listDrafts(other.id)).map((draft) => draft.id), [foreign.id]);
      assert.equal(await repository.getDraft(other.id, primary.id), null);
      assert.equal(await repository.getDraft(owner.id, foreign.id), null);
      assert.equal(await repository.getDraft(owner.id, `missing-${suffix}`), null);
    });

    await suite.test("runtime filter objects and malformed IDs cannot read, update or bulk-delete drafts", async () => {
      const before = await prisma.invitationDraft.findMany({
        where: { memberId: { in: [owner.id, other.id] } }, orderBy: { id: "asc" },
      });
      const malformed: unknown[] = [
        { not: "" }, { in: [primary.id, foreign.id] }, { equals: primary.id },
        undefined, null, true, 42, [], [primary.id], "", " \t\n", "a".repeat(129), "bad\0id",
      ];
      for (const value of malformed) {
        const id = value as unknown as string;
        assert.equal(await repository.getDraft(owner.id, id), null);
        assert.equal(await repository.updateDraft(owner.id, id, { title: "Attempted bulk edit", description: "Must never be stored." }), null);
        assert.equal(await repository.deleteDraft(owner.id, id), false);
      }
      const after = await prisma.invitationDraft.findMany({
        where: { memberId: { in: [owner.id, other.id] } }, orderBy: { id: "asc" },
      });
      assert.equal(after.length, before.length);
      assert.deepEqual(after, before, "Malformed IDs must leave every row, content field and timestamp unchanged.");
    });

    await suite.test("edits combine the draft and owner match in the atomic write", async () => {
      const denied = await repository.updateDraft(other.id, primary.id, { title: "Attempted overwrite", description: "Foreign edit." });
      assert.equal(denied, null);
      assert.equal((await repository.getDraft(owner.id, primary.id))?.title, primary.title);

      const updated = await repository.updateDraft(owner.id, primary.id, { title: "Edited evening", description: "A revised private draft." });
      assert.ok(updated);
      assert.equal(updated.title, "Edited evening");
      assert.equal(updated.description, "A revised private draft.");
      assert.equal(updated.createdAt.getTime(), primary.createdAt.getTime());
      assert.ok(updated.updatedAt.getTime() >= primary.updatedAt.getTime());
      assert.equal(await repository.updateDraft(owner.id, `missing-${suffix}`, { title: "Absent", description: "Missing draft." }), null);
    });

    await suite.test("incomplete drafts allow either field to be empty without accepting an owner override", async () => {
      const input = { title: "Title only", description: "", memberId: other.id };
      const titleOnly = await repository.createDraft(owner.id, input);
      const descriptionOnly = await repository.createDraft(owner.id, { title: "", description: "Description only." });
      assert.equal(titleOnly.description, "");
      assert.equal(descriptionOnly.title, "");
      assert.equal((await prisma.invitationDraft.findUnique({ where: { id: titleOnly.id } }))?.memberId, owner.id);
      const edited = await repository.updateDraft(owner.id, titleOnly.id, { title: "", description: "Switched to description only." });
      assert.equal(edited?.title, "");
      assert.equal(edited?.description, "Switched to description only.");
      await repository.deleteDraft(owner.id, titleOnly.id);
      await repository.deleteDraft(owner.id, descriptionOnly.id);
    });

    await suite.test("lists sort by most recently updated and break timestamp ties by descending ID", async () => {
      const base = Date.now() - 60_000;
      await prisma.invitationDraft.update({ where: { id: primary.id }, data: { updatedAt: new Date(base) } });
      const tieA = `draft-sort-a-${suffix}`;
      const tieZ = `draft-sort-z-${suffix}`;
      await prisma.invitationDraft.createMany({
        data: [tieA, tieZ].map((id) => ({
          id,
          memberId: owner.id,
          title: "Same update time",
          description: "Tie-break fixture.",
          updatedAt: new Date(base + 10_000),
        })),
      });
      const newest = await repository.createDraft(owner.id, { title: "Newest", description: "Latest draft." });
      await prisma.invitationDraft.update({ where: { id: newest.id }, data: { updatedAt: new Date(base + 20_000) } });
      assert.deepEqual((await repository.listDrafts(owner.id)).map((draft) => draft.id), [newest.id, tieZ, tieA, primary.id]);

      await repository.updateDraft(owner.id, primary.id, { title: "Recently edited", description: "An edit moves this draft to the top." });
      assert.deepEqual((await repository.listDrafts(owner.id)).map((draft) => draft.id), [primary.id, newest.id, tieZ, tieA]);
    });

    await suite.test("PostgreSQL rejects both-blank content and over-limit fields for every writer", async () => {
      for (const fields of [
        { title: "", description: "" },
        { title: " \t\n", description: "\r\n\t " },
        { title: "a".repeat(121), description: "Valid description." },
        { title: "Valid title", description: "a".repeat(3001) },
      ]) {
        await assert.rejects(prisma.invitationDraft.create({ data: { memberId: owner.id, ...fields } }));
      }
      await assert.rejects(prisma.invitationDraft.update({ where: { id: primary.id }, data: { title: "", description: "" } }));
      const boundary = await repository.createDraft(owner.id, { title: "a".repeat(120), description: "b".repeat(3000) });
      assert.equal(boundary.title.length, 120);
      assert.equal(boundary.description.length, 3000);
      await repository.deleteDraft(owner.id, boundary.id);
    });

    await suite.test("deletion is owner-scoped and unknown or already-deleted IDs stay harmless", async () => {
      assert.equal(await repository.deleteDraft(other.id, primary.id), false);
      assert.ok(await repository.getDraft(owner.id, primary.id));
      assert.equal(await repository.deleteDraft(owner.id, primary.id), true);
      assert.equal(await repository.getDraft(owner.id, primary.id), null);
      assert.equal(await repository.deleteDraft(owner.id, primary.id), false);
      assert.equal(await repository.deleteDraft(owner.id, `missing-${suffix}`), false);
      assert.ok(await repository.getDraft(other.id, foreign.id));
    });

    await suite.test("draft operations preserve the existing username and age-verification record", async () => {
      const profile = await prisma.memberProfile.findUnique({ where: { id: owner.id }, select: { id: true, username: true } });
      assert.equal(profile?.username, username);
      assert.deepEqual(await prisma.ageVerification.findUnique({ where: { userId: userIds[0] } }), ageBefore);
    });

    await suite.test("member-profile removal cascades only that member's drafts", async () => {
      await prisma.memberProfile.delete({ where: { id: other.id } });
      assert.equal(await prisma.invitationDraft.count({ where: { memberId: other.id } }), 0);
      assert.ok(await prisma.invitationDraft.count({ where: { memberId: owner.id } }) > 0);
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
