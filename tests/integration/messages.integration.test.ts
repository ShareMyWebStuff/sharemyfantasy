import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { createInvitationRepository } from "../../lib/invitations/repository";
import { createPublishedInvitationRepository } from "../../lib/invitations/publications";
import { createMessageRepository, MESSAGE_HISTORY_LIMIT } from "../../lib/messages/repository";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("accepted-pair private messaging, idempotent sends, scoped reports and serialized blocking", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const messages = createMessageRepository(prisma);
  const drafts = createInvitationRepository(prisma);
  const publications = createPublishedInvitationRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 8);
  const userIds = ["Alice", "Ben", "Charlie"].map((name) => `message-${name}-${suffix}`);
  try {
    await prisma.user.createMany({ data: userIds.map((id, index) => ({ id, email: `${id}@example.test`, emailVerified: true, name: "Private account identity", role: index === 2 ? "admin" : "user" })) });
    const people = await Promise.all(userIds.map((userId, index) => prisma.memberProfile.create({ data: {
      userId, username: `${["Alice", "Ben", "Charlie"][index]}_${suffix}`, usernameKey: `${["alice", "ben", "charlie"][index]}_${suffix}`, aboutMe: "Private profile fields never enter messaging DTOs.",
    } })));
    const [alice, ben, charlie] = people;
    async function response(authorId: string, responderId: string, status: "PENDING" | "ACCEPTED" | "DECLINED" = "ACCEPTED") {
      const draft = await drafts.createDraft(authorId, { title: "Invitation content stays outside the thread", description: "Private snapshot text is not conversation content." });
      const preview = await publications.getSharePreview(authorId, draft.id); assert.ok(preview);
      const shared = await publications.publishDraft(authorId, draft.id, preview.revision); assert.ok(shared.ok);
      const expressed = await publications.expressInterest(responderId, shared.publication.id); assert.ok(expressed.ok);
      if (status !== "PENDING") assert.ok((await publications.decideInterest(authorId, shared.publication.id, expressed.interest.id, status === "ACCEPTED" ? "accept" : "decline")).ok);
      return { draft, publication: shared.publication, interest: expressed.interest };
    }
    const pending = await response(alice.id, ben.id, "PENDING");
    const declined = await response(alice.id, ben.id, "DECLINED");
    await suite.test("pending, declined, withdrawn-before-acceptance and unrelated actors cannot open arbitrary threads", async () => {
      assert.ok(!(await messages.openConversation(ben.id, pending.interest.id)).ok);
      assert.ok(!(await messages.openConversation(alice.id, declined.interest.id)).ok);
      await publications.withdrawPublication(alice.id, pending.draft.id, pending.publication.id);
      assert.ok(!(await messages.openConversation(ben.id, pending.interest.id)).ok);
      const withdrawn = await prisma.publishedMemberInvitation.findUniqueOrThrow({ where: { id: pending.publication.id } }); assert.ok(withdrawn.withdrawnAt);
      await prisma.invitationInterest.update({ where: { id: pending.interest.id }, data: { status: "ACCEPTED", decidedAt: new Date(withdrawn.withdrawnAt.getTime() + 1) } });
      assert.ok(!(await messages.openConversation(ben.id, pending.interest.id)).ok, "acceptance recorded after withdrawal cannot qualify");
      assert.deepEqual(await messages.listConversations(alice.id), []);
    });
    const accepted = await response(alice.id, ben.id);
    const opened = await Promise.all(Array.from({ length: 8 }, (_, index) => messages.openConversation(index % 2 ? alice.id : ben.id, accepted.interest.id)));
    const first = opened[0]; assert.ok(first.ok);
    const threadId = first.conversationId;
    await suite.test("simultaneous opens and reverse-role acceptances converge on one canonical unordered pair", async () => {
      assert.ok(opened.every((item) => item.ok && item.conversationId === threadId));
      const reversed = await response(ben.id, alice.id);
      assert.deepEqual(await messages.openConversation(alice.id, reversed.interest.id), first);
      assert.deepEqual(await messages.openConversation(ben.id, reversed.interest.id), first);
      assert.ok(!(await messages.openConversation(charlie.id, accepted.interest.id)).ok);
      assert.equal(await prisma.conversation.count({ where: { OR: [
        { participantAId: alice.id, participantBId: ben.id }, { participantAId: ben.id, participantBId: alice.id },
      ] } }), 1);
      const row = await prisma.conversation.findUniqueOrThrow({ where: { id: threadId } });
      assert.ok(Buffer.compare(Buffer.from(row.participantAId), Buffer.from(row.participantBId)) < 0);
      await assert.rejects(prisma.conversation.create({ data: { participantAId: row.participantBId, participantBId: row.participantAId } }));
      await assert.rejects(prisma.conversation.create({ data: { participantAId: row.participantAId, participantBId: row.participantAId } }));
      await assert.rejects(prisma.conversation.create({ data: { participantAId: row.participantAId, participantBId: row.participantBId } }));
    });
    const benToken = randomUUID();
    const coffee = await messages.sendMessage(ben.id, threadId, { body: "  Would you like to meet for a coffee first?\nSomewhere quiet.  ", clientToken: benToken }); assert.ok(coffee.ok);
    const reply = await messages.sendMessage(alice.id, threadId, { body: "Yes, that sounds good.", clientToken: randomUUID() }); assert.ok(reply.ok);
    await suite.test("messages preserve line breaks, identify the current sender, and remain scoped from platform-admin Charlie", async () => {
      const aliceThread = await messages.getConversation(alice.id, threadId); assert.ok(aliceThread);
      assert.deepEqual(aliceThread.other, { id: ben.id, username: ben.username });
      assert.equal(aliceThread.messages.find((message) => message.id === coffee.message.id)?.mine, false);
      assert.equal(aliceThread.messages.find((message) => message.id === reply.message.id)?.mine, true);
      assert.equal(coffee.message.body, "Would you like to meet for a coffee first?\nSomewhere quiet.");
      assert.deepEqual(await messages.listConversations(charlie.id), []);
      assert.equal(await messages.getConversation(charlie.id, threadId), null);
      assert.ok(!(await messages.sendMessage(charlie.id, threadId, { body: "Cannot enter", clientToken: randomUUID() })).ok);
      assert.equal(await messages.blockMember(charlie.id, threadId), false);
      assert.equal(await messages.getReportableMessage(charlie.id, threadId, coffee.message.id), null);
      assert.ok(!(await messages.reportMessage(charlie.id, threadId, coffee.message.id, { reason: "other", explanation: "Denied" })).ok);
      for (const value of ["@example.test", "Private account", "Private profile", "Invitation content", "snapshot text"]) assert.equal(JSON.stringify(aliceThread).includes(value), false);
      assert.deepEqual(Object.keys(aliceThread.messages[0]).sort(), ["body", "createdAt", "id", "mine"]);
    });
    await suite.test("a stable send token is exactly-once under concurrency and never resets activity on retry", async () => {
      const token = randomUUID();
      const attempts = await Promise.all(Array.from({ length: 8 }, (_, index) => messages.sendMessage(ben.id, threadId, { body: "One logical send", clientToken: index % 2 ? token : token.toUpperCase() })));
      const successful = attempts[0]; assert.ok(successful.ok);
      assert.ok(attempts.every((item) => item.ok && item.message.id === successful.message.id));
      assert.equal(await prisma.directMessage.count({ where: { conversationId: threadId, senderMemberId: ben.id, clientToken: token } }), 1);
      const before = await prisma.conversation.findUniqueOrThrow({ where: { id: threadId } });
      assert.ok((await messages.sendMessage(ben.id, threadId, { body: "One logical send", clientToken: token })).ok);
      assert.deepEqual(await messages.sendMessage(ben.id, threadId, { body: "Changed payload", clientToken: token }), { ok: false, reason: "token_reused" });
      assert.deepEqual(await prisma.conversation.findUniqueOrThrow({ where: { id: threadId } }), before);
      await assert.rejects(prisma.directMessage.create({ data: { conversationId: threadId, senderMemberId: ben.id, clientToken: token, body: "Duplicate" } }));
      const boundary = await messages.sendMessage(alice.id, threadId, { body: "🙂".repeat(1000), clientToken: randomUUID() });
      assert.ok(boundary.ok && boundary.message.body.length === 2000);
      // Multipart forms normalize line endings to CRLF. Validation/storage
      // must canonicalize before length checks and logical-send comparison.
      const canonical = `${"x".repeat(1998)}\ny`;
      assert.equal(canonical.length, 2000);
      const newlineToken = randomUUID();
      const multiline = await messages.sendMessage(alice.id, threadId, { body: canonical.replaceAll("\n", "\r\n"), clientToken: newlineToken });
      assert.ok(multiline.ok);
      assert.equal(multiline.message.body, canonical);
      assert.equal((await prisma.directMessage.findUniqueOrThrow({ where: { id: multiline.message.id } })).body, canonical);
      assert.deepEqual(await messages.sendMessage(alice.id, threadId, { body: canonical, clientToken: newlineToken }), multiline);
      assert.equal(await prisma.directMessage.count({ where: { conversationId: threadId, senderMemberId: alice.id, clientToken: newlineToken } }), 1);
      assert.deepEqual(await messages.sendMessage(alice.id, threadId, { body: `${canonical}z`, clientToken: randomUUID() }), { ok: false, reason: "invalid" });
    });
    const oldAccepted = await response(alice.id, charlie.id);
    await prisma.invitationInterest.update({ where: { id: oldAccepted.interest.id }, data: { createdAt: new Date("2026-01-01"), decidedAt: new Date("2026-01-02") } });
    await publications.withdrawPublication(alice.id, oldAccepted.draft.id, oldAccepted.publication.id);
    await drafts.deleteDraft(alice.id, oldAccepted.draft.id);
    const oldOpen = await messages.openConversation(charlie.id, oldAccepted.interest.id); assert.ok(oldOpen.ok);
    const otherThreadId = oldOpen.conversationId;
    await suite.test("preexisting accepted responses can open after withdrawal and threads survive deletion without invitation text", async () => {
      await publications.withdrawPublication(alice.id, accepted.draft.id, accepted.publication.id);
      await drafts.deleteDraft(alice.id, accepted.draft.id);
      assert.deepEqual(await messages.openConversation(ben.id, accepted.interest.id), first);
      assert.ok((await messages.sendMessage(alice.id, threadId, { body: "Still our conversation.", clientToken: randomUUID() })).ok);
      assert.equal((await messages.listConversations(alice.id))[0].id, threadId);
      const commonTime = new Date(Date.now() - 60_000);
      await prisma.conversation.updateMany({ where: { id: { in: [threadId, otherThreadId] } }, data: { lastActivityAt: commonTime } });
      assert.deepEqual((await messages.listConversations(alice.id)).map((item) => item.id), [threadId, otherThreadId].sort().reverse());
      assert.equal((await messages.getConversation(ben.id, threadId))?.messages[0].body, coffee.message.body);
    });
    await suite.test("history is bounded, chronological and cursor-scoped without gaps on tied timestamps", async () => {
      for (let index = 0; index < 56; index++) assert.ok((await messages.sendMessage(ben.id, threadId, { body: `History ${index}`, clientToken: randomUUID() })).ok);
      const sameTime = new Date(Date.now() - 30_000);
      await prisma.directMessage.updateMany({ where: { conversationId: threadId }, data: { createdAt: sameTime } });
      const recent = await messages.getConversation(alice.id, threadId); assert.ok(recent?.nextCursor);
      assert.equal(recent.messages.length, MESSAGE_HISTORY_LIMIT);
      assert.deepEqual(recent.messages.map((message) => message.id), recent.messages.map((message) => message.id).sort());
      const earlier = await messages.getConversation(alice.id, threadId, recent.nextCursor); assert.ok(earlier);
      assert.equal(earlier.nextCursor, null);
      const all = [...earlier.messages, ...recent.messages];
      assert.equal(new Set(all.map((message) => message.id)).size, await prisma.directMessage.count({ where: { conversationId: threadId } }));
      assert.deepEqual(all.map((message) => message.id), all.map((message) => message.id).sort());
      const foreign = await messages.sendMessage(charlie.id, otherThreadId, { body: "Other thread message", clientToken: randomUUID() }); assert.ok(foreign.ok);
      assert.equal(await messages.getConversation(alice.id, threadId, foreign.message.id), null);
      assert.equal(await messages.getConversation(alice.id, threadId, randomUUID()), null);
    });
    const report = await messages.reportMessage(alice.id, threadId, coffee.message.id, { reason: "other", explanation: "Please review this specific received message." }); assert.ok(report.ok);
    await suite.test("reports are received-message/conversation bound and retried submissions keep one original report", async () => {
      assert.equal(await messages.getReportableMessage(ben.id, threadId, coffee.message.id), null);
      assert.ok(!(await messages.reportMessage(alice.id, threadId, reply.message.id, { reason: "other", explanation: "Cannot report my own message" })).ok);
      assert.ok(!(await messages.reportMessage(alice.id, otherThreadId, coffee.message.id, { reason: "other", explanation: "Wrong conversation" })).ok);
      const before = await prisma.messageReport.findUniqueOrThrow({ where: { id: report.reportId } });
      const retries = await Promise.all(Array.from({ length: 8 }, () => messages.reportMessage(alice.id, threadId, coffee.message.id, { reason: "spam", explanation: "Changed retry must not overwrite evidence." })));
      assert.ok(retries.every((result) => result.ok && result.reportId === report.reportId));
      assert.equal(await prisma.messageReport.count({ where: { reporterMemberId: alice.id, messageId: coffee.message.id } }), 1);
      assert.deepEqual(await prisma.messageReport.findUniqueOrThrow({ where: { id: report.reportId } }), before);
    });
    await suite.test("suspended recipients cannot receive sends but eligible participants retain readable/reportable history", async () => {
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: true } });
      const readable = await messages.getConversation(alice.id, threadId); assert.ok(readable && !readable.canSend && !readable.blocked);
      assert.ok(await messages.getReportableMessage(alice.id, threadId, coffee.message.id));
      assert.ok((await messages.reportMessage(alice.id, threadId, coffee.message.id, { reason: "other", explanation: "Still reportable." })).ok);
      assert.ok(!(await messages.sendMessage(alice.id, threadId, { body: "Cannot send", clientToken: randomUUID() })).ok);
      assert.equal(await messages.getConversation(ben.id, threadId), null);
      assert.deepEqual(await messages.listConversations(ben.id), []);
      assert.ok(!(await messages.sendMessage(ben.id, threadId, { body: "Denied", clientToken: randomUUID() })).ok);
      assert.ok(!(await messages.reportMessage(ben.id, threadId, reply.message.id, { reason: "other", explanation: "Denied" })).ok);
      assert.equal(await messages.blockMember(ben.id, threadId), false);
      assert.equal((await messages.listMessageReports(userIds[2])).find((entry) => entry.id === report.reportId)?.message.body, coffee.message.body);
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: false } });
    });
    await suite.test("a send waits for an in-flight recipient suspension and rechecks its committed state", async () => {
      let release!: () => void;
      let entered!: (pid: number) => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const ready = new Promise<number>((resolve) => { entered = resolve; });
      const count = await prisma.directMessage.count({ where: { conversationId: threadId } });
      const suspension = prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS "pid"`;
        await tx.user.update({ where: { id: userIds[1] }, data: { banned: true } });
        entered(rows[0].pid);
        await gate;
      });
      const blockerPid = await ready;
      const sending = messages.sendMessage(alice.id, threadId, { body: "Suspension raced this send", clientToken: randomUUID() });
      try {
        let waiting = false;
        for (let turn = 0; turn < 30 && !waiting; turn++) {
          const rows = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
            SELECT EXISTS(SELECT 1 FROM pg_stat_activity a WHERE ${blockerPid} = ANY(pg_blocking_pids(a.pid))) AS "waiting"`;
          waiting = rows[0].waiting;
        }
        assert.equal(waiting, true, "the send must wait on the recipient User lock before mutating the conversation");
        assert.equal(await prisma.directMessage.count({ where: { conversationId: threadId } }), count);
      } finally { release(); }
      await suspension;
      assert.deepEqual(await sending, { ok: false, reason: "unavailable" });
      assert.equal(await prisma.directMessage.count({ where: { conversationId: threadId } }), count);
      await prisma.user.update({ where: { id: userIds[1] }, data: { banned: false } });
    });
    await suite.test("Admin report review exposes only reported evidence and rechecks permission without granting thread access", async () => {
      assert.deepEqual(await messages.listMessageReports(userIds[0]), []);
      assert.equal(await messages.markMessageReportReviewed(userIds[0], report.reportId), false);
      const evidence = (await messages.listMessageReports(userIds[2])).find((entry) => entry.id === report.reportId); assert.ok(evidence);
      assert.deepEqual(Object.keys(evidence).sort(), ["createdAt", "explanation", "id", "message", "reason", "reporter", "reviewedAt", "sender", "status"]);
      assert.deepEqual(Object.keys(evidence.message).sort(), ["body", "createdAt"]);
      assert.deepEqual(Object.keys(evidence.sender).sort(), ["id", "username"]);
      assert.equal(JSON.stringify(evidence).includes(reply.message.body), false);
      assert.equal(JSON.stringify(evidence).includes(threadId), false);
      assert.equal(await messages.getConversation(charlie.id, threadId), null);
      assert.equal(await messages.markMessageReportReviewed(userIds[2], report.reportId), true);
      const reviewed = await prisma.messageReport.findUniqueOrThrow({ where: { id: report.reportId } }); assert.ok(reviewed.reviewedAt);
      assert.equal(await messages.markMessageReportReviewed(userIds[2], report.reportId), true);
      assert.deepEqual(await prisma.messageReport.findUniqueOrThrow({ where: { id: report.reportId } }), reviewed);
      await prisma.user.update({ where: { id: userIds[2] }, data: { role: "user" } });
      assert.deepEqual(await messages.listMessageReports(userIds[2]), []);
      assert.equal(await messages.markMessageReportReviewed(userIds[2], report.reportId), false);
      await prisma.user.update({ where: { id: userIds[2] }, data: { role: "admin" } });
    });
    await suite.test("a committed block rejects new messages in either direction while history and reports remain available", async () => {
      assert.equal(await messages.blockMember(alice.id, threadId), true);
      const savedBlock = await prisma.memberBlock.findUniqueOrThrow({ where: { blockerMemberId_blockedMemberId: { blockerMemberId: alice.id, blockedMemberId: ben.id } } });
      assert.equal(await messages.blockMember(alice.id, threadId), true);
      assert.deepEqual(await prisma.memberBlock.findUniqueOrThrow({ where: { blockerMemberId_blockedMemberId: { blockerMemberId: alice.id, blockedMemberId: ben.id } } }), savedBlock);
      const before = await prisma.directMessage.count({ where: { conversationId: threadId } });
      for (const actor of [alice.id, ben.id]) {
        assert.deepEqual(await messages.sendMessage(actor, threadId, { body: "An old open tab cannot send", clientToken: randomUUID() }), { ok: false, reason: "blocked" });
        const history = await messages.getConversation(actor, threadId); assert.ok(history?.blocked && !history.canSend && history.messages.length);
      }
      const laterAccepted = await response(ben.id, alice.id);
      assert.deepEqual(await messages.openConversation(alice.id, laterAccepted.interest.id), first);
      assert.equal(await prisma.conversation.count({ where: { OR: [{ participantAId: alice.id, participantBId: ben.id }, { participantAId: ben.id, participantBId: alice.id }] } }), 1);
      assert.equal(await prisma.directMessage.count({ where: { conversationId: threadId } }), before);
      assert.ok(await messages.getReportableMessage(alice.id, threadId, coffee.message.id));
    });
    await suite.test("send racing with block serializes and every post-commit retry is denied without new rows", async () => {
      const results = await Promise.all([messages.sendMessage(charlie.id, otherThreadId, { body: "Racing message", clientToken: randomUUID() }), messages.blockMember(alice.id, otherThreadId)]);
      assert.equal(results[1], true);
      const before = await prisma.directMessage.findMany({ where: { conversationId: otherThreadId }, orderBy: { id: "asc" } });
      const afterBlock = await Promise.all(Array.from({ length: 6 }, (_, index) => messages.sendMessage(index % 2 ? alice.id : charlie.id, otherThreadId, { body: "Too late", clientToken: randomUUID() })));
      assert.ok(afterBlock.every((result) => !result.ok && result.reason === "blocked"));
      assert.deepEqual(await prisma.directMessage.findMany({ where: { conversationId: otherThreadId }, orderBy: { id: "asc" } }), before);
    });
    await suite.test("malformed selectors, invalid inputs and database length/state violations cannot mutate private messaging", async () => {
      const before = await prisma.directMessage.findMany({ orderBy: { id: "asc" } });
      for (const malformed of [undefined, null, {}, { not: "" }, { in: [threadId] }, [], "", " "]) {
        const id = malformed as string;
        assert.equal(await messages.getConversation(alice.id, id), null);
        assert.ok(!(await messages.openConversation(alice.id, id)).ok);
        assert.ok(!(await messages.sendMessage(alice.id, id, { body: "Denied", clientToken: randomUUID() })).ok);
        assert.equal(await messages.blockMember(alice.id, id), false);
        assert.ok(!(await messages.reportMessage(alice.id, id, coffee.message.id, { reason: "other", explanation: "Denied" })).ok);
      }
      for (const body of ["", " \n\t", "x".repeat(2001), "🙂".repeat(1001), new File([], "message"), { set: "unsafe" }]) assert.ok(!(await messages.sendMessage(alice.id, threadId, { body, clientToken: randomUUID() })).ok);
      assert.deepEqual(await prisma.directMessage.findMany({ orderBy: { id: "asc" } }), before);
      for (const body of ["", " \n\t", "x".repeat(2001), "🙂".repeat(1001)]) await assert.rejects(prisma.directMessage.create({ data: { conversationId: threadId, senderMemberId: alice.id, clientToken: randomUUID(), body } }));
      await assert.rejects(prisma.messageReport.update({ where: { id: report.reportId }, data: { reason: "unknown" } }));
      await assert.rejects(prisma.messageReport.update({ where: { id: report.reportId }, data: { explanation: "🙂".repeat(251) } }));
      await assert.rejects(prisma.messageReport.update({ where: { id: report.reportId }, data: { status: "PENDING" } }));
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
