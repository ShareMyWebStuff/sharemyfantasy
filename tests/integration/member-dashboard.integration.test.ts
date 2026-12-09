import "dotenv/config";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createInvitationRepository } from "../../lib/invitations/repository";
import { getPrisma } from "../../lib/prisma";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("member dashboard retrieves only the owner's latest narrow draft summary", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const repository = createInvitationRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const userIds = [`dashboard-owner-${suffix}`, `dashboard-other-${suffix}`];

  try {
    await prisma.user.createMany({
      data: userIds.map((id) => ({
        id,
        name: "Private dashboard fixture name",
        email: `${id}@example.test`,
        emailVerified: true,
        image: "https://example.test/private-dashboard-photo.png",
      })),
    });
    const owner = await prisma.memberProfile.create({
      data: { userId: userIds[0], username: `HomeOwner_${suffix}`, usernameKey: `homeowner_${suffix}` },
    });
    const other = await prisma.memberProfile.create({
      data: { userId: userIds[1], username: `HomeOther_${suffix}`, usernameKey: `homeother_${suffix}` },
    });

    await suite.test("an empty member has no latest draft", async () => {
      assert.equal(await repository.getLatestDraftSummary(owner.id), null);
    });

    const oldest = await repository.createDraft(owner.id, { title: "First draft", description: "Private details are not needed on the dashboard." });
    const newer = await repository.createDraft(owner.id, { title: "Second draft", description: "Another private description." });
    const base = Date.now() - 60_000;
    await prisma.invitationDraft.update({ where: { id: oldest.id }, data: { updatedAt: new Date(base) } });
    await prisma.invitationDraft.update({ where: { id: newer.id }, data: { updatedAt: new Date(base + 10_000) } });

    await suite.test("returning members receive only ID, title and last-edited timestamp", async () => {
      const summary = await repository.getLatestDraftSummary(owner.id);
      assert.ok(summary);
      assert.deepEqual(Object.keys(summary).sort(), ["id", "title", "updatedAt"]);
      assert.equal(summary.id, newer.id);
      assert.equal(summary.title, newer.title);
      assert.equal(summary.updatedAt.getTime(), base + 10_000);
    });

    await suite.test("editing an older draft makes it the latest without using its creation order", async () => {
      const edited = await repository.updateDraft(owner.id, oldest.id, { title: "Edited first draft", description: "Still private." });
      assert.ok(edited);
      const summary = await repository.getLatestDraftSummary(owner.id);
      assert.equal(summary?.id, oldest.id);
      assert.equal(summary?.title, "Edited first draft");
      assert.equal(summary?.updatedAt.getTime(), edited.updatedAt.getTime());
    });

    await suite.test("equal update timestamps use descending ID as a deterministic tie-breaker", async () => {
      const sameTime = new Date(base + 20_000);
      await prisma.invitationDraft.updateMany({ where: { memberId: owner.id }, data: { updatedAt: sameTime } });
      const expected = [oldest.id, newer.id].sort().reverse()[0];
      assert.equal((await repository.getLatestDraftSummary(owner.id))?.id, expected);
    });

    const foreign = await repository.createDraft(other.id, { title: "Other member's newer draft", description: "Foreign private details." });
    await prisma.invitationDraft.update({ where: { id: foreign.id }, data: { updatedAt: new Date(base + 120_000) } });

    await suite.test("a newer foreign draft never replaces the signed-in member's summary", async () => {
      const expected = [oldest.id, newer.id].sort().reverse()[0];
      assert.equal((await repository.getLatestDraftSummary(owner.id))?.id, expected);
      assert.equal((await repository.getLatestDraftSummary(other.id))?.id, foreign.id);
      assert.equal(await repository.getLatestDraftSummary(`missing-member-${suffix}`), null);
    });

    await suite.test("deleting the member's final draft returns empty while another member's draft remains", async () => {
      assert.equal(await repository.deleteDraft(owner.id, oldest.id), true);
      assert.equal((await repository.getLatestDraftSummary(owner.id))?.id, newer.id);
      assert.equal(await repository.deleteDraft(owner.id, newer.id), true);
      assert.equal(await repository.getLatestDraftSummary(owner.id), null);
      assert.equal((await repository.getLatestDraftSummary(other.id))?.id, foreign.id);
      assert.equal(await prisma.invitationDraft.count({ where: { memberId: other.id } }), 1);
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
