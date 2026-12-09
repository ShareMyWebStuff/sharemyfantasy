import "dotenv/config";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { publicMemberSelect } from "../../lib/member-policy";
import { createAgeVerificationRepository } from "../../lib/age-verification/repository";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("private age persistence arbitrates simultaneous attempts and rejects stale or foreign decisions", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const repository = createAgeVerificationRepository(prisma);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const ids = ["age-test-a-" + suffix, "age-test-b-" + suffix, "age-test-c-" + suffix];
  const username = "Original_" + suffix;
  const now = new Date();
  const input = {
    userId: ids[0],
    environment: "sandbox" as const,
    country: "GB" as const,
    policyVersion: "uk-18-v1",
    workflowId: "sandbox-workflow-" + suffix,
    now,
    expiresAt: new Date(now.getTime() + 86_400_000),
  };

  try {
    await prisma.user.createMany({
      data: ids.map((id) => ({ id, name: "", email: `${id}@example.test`, emailVerified: true })),
    });
    await prisma.memberProfile.create({ data: { userId: ids[0], username, usernameKey: username.toLowerCase() } });

    await suite.test("an existing account keeps its public username and starts without a pass", async () => {
      assert.equal(await repository.getCurrentAgeVerification(ids[0]), null);
      const profile = await prisma.memberProfile.findUnique({ where: { userId: ids[0] }, select: publicMemberSelect });
      assert.ok(profile);
      assert.equal(profile.username, username);
      assert.deepEqual(Object.keys(profile).sort(), ["id", "username"]);
    });

    let attemptId = "";
    await suite.test("simultaneous starts reserve exactly one opaque attempt across tabs", async () => {
      const starts = await Promise.all(Array.from({ length: 6 }, () => repository.reserveAgeVerification(input)));
      assert.equal(starts.filter((result) => result.claimed).length, 1);
      attemptId = starts[0].record.attemptId;
      assert.ok(attemptId !== ids[0]);
      assert.equal(new Set(starts.map((result) => result.record.attemptId)).size, 1);
      assert.equal(await prisma.ageVerification.count({ where: { userId: ids[0] } }), 1);
      assert.equal(starts[0].record.status, "CREATING");
      assert.equal((await repository.reserveAgeVerification({ ...input, now: new Date(now.getTime() + 29_000) })).claimed, false);
    });

    await suite.test("an ambiguous create can only reclaim its same reference after the creation lease", async () => {
      const retryTime = new Date(now.getTime() + 31_000);
      const retries = await Promise.all([
        repository.reserveAgeVerification({ ...input, now: retryTime }),
        repository.reserveAgeVerification({ ...input, now: retryTime }),
      ]);
      assert.equal(retries.filter((result) => result.claimed).length, 1);
      assert.ok(retries.every((result) => result.record.attemptId === attemptId));
      const alteredScope = await repository.reserveAgeVerification({ ...input, workflowId: "different-workflow", now: new Date(now.getTime() + 120_000) });
      assert.equal(alteredScope.claimed, false);
      assert.equal(alteredScope.record.attemptId, attemptId);
    });

    const sessionId = "didit-session-" + suffix;
    await suite.test("session attachment is owner-bound, unique and idempotent", async () => {
      const second = await repository.reserveAgeVerification({ ...input, userId: ids[1] });
      assert.equal(await repository.attachAgeSession({ userId: ids[1], attemptId, sessionId, expiresAt: input.expiresAt }), false);
      assert.equal(await repository.attachAgeSession({ userId: ids[0], attemptId, sessionId, expiresAt: input.expiresAt }), true);
      assert.equal(await repository.attachAgeSession({ userId: ids[0], attemptId, sessionId, expiresAt: input.expiresAt }), false);
      await assert.rejects(repository.attachAgeSession({ userId: ids[1], attemptId: second.record.attemptId, sessionId, expiresAt: input.expiresAt }));
      const attached = await repository.getCurrentAgeVerification(ids[0]);
      assert.equal(attached?.status, "PENDING");
      assert.equal(attached?.lastCheckedAt, null);
    });

    const firstCheck = new Date(now.getTime() + 40_000);
    const secondCheck = new Date(now.getTime() + 56_000);
    await suite.test("decision polls are bounded and an older in-flight poll cannot overwrite a newer one", async () => {
      const checks = await Promise.all([
        repository.claimDecisionCheck({ userId: ids[0], attemptId, now: firstCheck, cooldownMs: 15_000 }),
        repository.claimDecisionCheck({ userId: ids[0], attemptId, now: firstCheck, cooldownMs: 15_000 }),
      ]);
      assert.equal(checks.filter((result) => result.claimed).length, 1);
      assert.equal((await repository.claimDecisionCheck({ userId: ids[0], attemptId, now: new Date(firstCheck.getTime() + 10_000), cooldownMs: 15_000 })).claimed, false);
      assert.equal((await repository.claimDecisionCheck({ userId: ids[0], attemptId, now: secondCheck, cooldownMs: 15_000 })).claimed, true);
      assert.equal(await repository.applyAgeDecision({ userId: ids[0], attemptId, sessionId, checkedAt: firstCheck, status: "APPROVED" }), false);
      assert.equal(await repository.applyAgeDecision({ userId: ids[1], attemptId, sessionId, checkedAt: secondCheck, status: "APPROVED" }), false);
      assert.equal(await repository.applyAgeDecision({ userId: ids[0], attemptId, sessionId: "foreign-session", checkedAt: secondCheck, status: "APPROVED" }), false);
      assert.equal(await repository.applyAgeDecision({ userId: ids[0], attemptId, sessionId, checkedAt: secondCheck, status: "DECLINED" }), true);
      assert.equal(await repository.applyAgeDecision({ userId: ids[0], attemptId, sessionId, checkedAt: secondCheck, status: "APPROVED" }), false);
      assert.equal((await repository.getCurrentAgeVerification(ids[0]))?.status, "DECLINED");
    });

    let replacementId = "";
    await suite.test("an explicit terminal retry rotates once and old callbacks cannot overwrite the new attempt", async () => {
      const implicit = await repository.reserveAgeVerification({ ...input, now: new Date(now.getTime() + 90_000) });
      assert.equal(implicit.claimed, false);
      const retries = await Promise.all([
        repository.reserveAgeVerification({ ...input, replaceAttemptId: attemptId, now: new Date(now.getTime() + 90_000) }),
        repository.reserveAgeVerification({ ...input, replaceAttemptId: attemptId, now: new Date(now.getTime() + 90_000) }),
      ]);
      assert.equal(retries.filter((result) => result.claimed).length, 1);
      replacementId = retries.find((result) => result.claimed)!.record.attemptId;
      assert.notEqual(replacementId, attemptId);
      assert.equal(await repository.applyAgeDecision({ userId: ids[0], attemptId, sessionId, checkedAt: secondCheck, status: "APPROVED" }), false);
      const current = await repository.getCurrentAgeVerification(ids[0]);
      assert.equal(current?.attemptId, replacementId);
      assert.equal(current?.sessionId, null);
      assert.equal(current?.status, "CREATING");
    });

    await suite.test("pending attempts cannot be replaced even after a local expiry or by a stale tab", async () => {
      const newSessionId = "didit-retry-" + suffix;
      assert.equal(await repository.attachAgeSession({ userId: ids[0], attemptId: replacementId, sessionId: newSessionId, expiresAt: new Date(now.getTime() - 1_000) }), true);
      const blocked = await repository.reserveAgeVerification({ ...input, replaceAttemptId: replacementId, now: new Date(now.getTime() + 200_000) });
      assert.equal(blocked.claimed, false);
      assert.equal(blocked.record.attemptId, replacementId);
      const checkedAt = new Date(now.getTime() + 200_000);
      assert.equal((await repository.claimDecisionCheck({ userId: ids[0], attemptId: replacementId, now: checkedAt, cooldownMs: 15_000 })).claimed, true);
      assert.equal(await repository.applyAgeDecision({ userId: ids[0], attemptId: replacementId, sessionId: newSessionId, checkedAt, status: "APPROVED", expiresAt: input.expiresAt }), true);
      const returning = await repository.reserveAgeVerification(input);
      assert.equal(returning.claimed, false);
      assert.equal(returning.record.attemptId, replacementId);
      assert.equal(returning.record.status, "APPROVED");
    });

    await suite.test("changed-policy restarts atomically replace active rows and reject late old writes", async () => {
      let caseNumber = 0;
      for (const oldStatus of ["CREATING", "PENDING", "IN_REVIEW", "APPROVED"] as const) {
        for (const change of ["workflow", "version", "challenge"] as const) {
          const userId = `age-policy-test-${suffix}-${caseNumber}`;
          const chosenUsername = `Keep_${suffix}_${caseNumber++}`;
          ids.push(userId);
          await prisma.user.create({ data: { id: userId, name: "", email: `${userId}@example.test`, emailVerified: true } });
          await prisma.memberProfile.create({ data: { userId, username: chosenUsername, usernameKey: chosenUsername.toLowerCase() } });
          const initial = {
            ...input, userId, policyVersion: "uk-18-v1:workflow-1:challenge-25",
            workflowId: "initial-workflow-" + suffix,
          };
          const original = await repository.reserveAgeVerification(initial);
          const oldAttemptId = original.record.attemptId;
          const oldSessionId = randomUUID();
          const oldCheckedAt = new Date(now.getTime() + 1_000);
          if (oldStatus !== "CREATING") {
            assert.equal(await repository.attachAgeSession({ userId, attemptId: oldAttemptId, sessionId: oldSessionId, expiresAt: input.expiresAt }), true);
            if (oldStatus !== "PENDING") {
              assert.equal((await repository.claimDecisionCheck({ userId, attemptId: oldAttemptId, now: oldCheckedAt, cooldownMs: 15_000 })).claimed, true);
              assert.equal(await repository.applyAgeDecision({ userId, attemptId: oldAttemptId, sessionId: oldSessionId, checkedAt: oldCheckedAt, status: oldStatus }), true);
            }
          }
          // Leave an old poll in flight before the policy change.
          if (oldStatus === "PENDING" || oldStatus === "IN_REVIEW") {
            assert.equal((await repository.claimDecisionCheck({ userId, attemptId: oldAttemptId, now: new Date(now.getTime() + 20_000), cooldownMs: 15_000 })).claimed, true);
          }
          const replacementInput = {
            ...initial,
            workflowId: change === "workflow" ? "replacement-workflow-" + suffix : initial.workflowId,
            policyVersion: change === "version" ? "uk-18-v1:workflow-2:challenge-25" :
              change === "challenge" ? "uk-18-v1:workflow-1:challenge-30" : initial.policyVersion,
            now: new Date(now.getTime() + 21_000),
          };
          assert.equal((await repository.reserveAgeVerification(replacementInput)).claimed, false);
          assert.equal((await repository.getCurrentAgeVerification(userId))?.attemptId, oldAttemptId);
          // A different member's stale reference never targets this member.
          assert.equal((await repository.reserveAgeVerification({ ...replacementInput, userId: ids[1], replaceAttemptId: oldAttemptId })).claimed, false);
          const restarted = await Promise.all(Array.from({ length: 6 }, () => repository.reserveAgeVerification({
            ...replacementInput, replaceAttemptId: oldAttemptId,
          })));
          assert.equal(restarted.filter((result) => result.claimed).length, 1);
          const replacement = restarted.find((result) => result.claimed)!.record;
          assert.notEqual(replacement.attemptId, oldAttemptId);
          assert.equal(new Set(restarted.map((result) => result.record.attemptId)).size, 1);
          assert.equal(replacement.workflowId, replacementInput.workflowId);
          assert.equal(replacement.policyVersion, replacementInput.policyVersion);
          assert.equal(replacement.sessionId, null);
          assert.equal(replacement.status, "CREATING");

          assert.equal(await repository.attachAgeSession({ userId, attemptId: oldAttemptId, sessionId: oldSessionId, expiresAt: input.expiresAt }), false);
          assert.equal(await repository.applyAgeDecision({ userId, attemptId: oldAttemptId, sessionId: oldSessionId, checkedAt: new Date(now.getTime() + 20_000), status: "APPROVED" }), false);
          assert.equal((await repository.claimDecisionCheck({ userId, attemptId: oldAttemptId, now: new Date(now.getTime() + 40_000), cooldownMs: 15_000 })).claimed, false);
          const newSessionId = randomUUID();
          assert.equal(await repository.attachAgeSession({ userId, attemptId: replacement.attemptId, sessionId: newSessionId, expiresAt: input.expiresAt }), true);
          // Current-policy PENDING still cannot rotate on repeated starts.
          assert.equal((await repository.reserveAgeVerification({ ...replacementInput, replaceAttemptId: replacement.attemptId, now: new Date(now.getTime() + 200_000) })).claimed, false);
          const checkedAt = new Date(now.getTime() + 201_000);
          assert.equal((await repository.claimDecisionCheck({ userId, attemptId: replacement.attemptId, now: checkedAt, cooldownMs: 15_000 })).claimed, true);
          assert.equal(await repository.applyAgeDecision({ userId, attemptId: replacement.attemptId, sessionId: newSessionId, checkedAt, status: "APPROVED", expiresAt: input.expiresAt }), true);
          const approved = await repository.getCurrentAgeVerification(userId);
          assert.equal(approved?.attemptId, replacement.attemptId);
          assert.equal(approved?.status, "APPROVED");
          assert.equal(approved?.policyVersion, replacementInput.policyVersion);
          assert.equal((await prisma.memberProfile.findUnique({ where: { userId }, select: publicMemberSelect }))?.username, chosenUsername);
        }
      }
    });

    await suite.test("database constraints exclude live/unsupported records and store only minimal private state", async () => {
      const data = {
        userId: ids[2], attemptId: randomUUID(), sessionId: null,
        environment: "live", country: "GB", policyVersion: "uk-18-v1", workflowId: input.workflowId,
        status: "CREATING", startedAt: now, expiresAt: input.expiresAt,
      };
      await assert.rejects(prisma.ageVerification.create({ data }));
      await assert.rejects(prisma.ageVerification.create({ data: { ...data, environment: "sandbox", country: "FR" } }));
      await assert.rejects(prisma.ageVerification.create({ data: { ...data, environment: "sandbox", status: "ARBITRARY_APPROVED" } }));
      const stored = await repository.getCurrentAgeVerification(ids[0]);
      assert.ok(stored);
      assert.deepEqual(Object.keys(stored).sort(), [
        "attemptId", "country", "environment", "expiresAt", "lastCheckedAt", "policyVersion",
        "sessionId", "startedAt", "status", "updatedAt", "userId", "workflowId",
      ]);
      const profile = await prisma.memberProfile.findUnique({ where: { userId: ids[0] }, select: publicMemberSelect });
      assert.equal(profile?.username, username);
      assert.deepEqual(Object.keys(profile!).sort(), ["id", "username"]);
    });
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }
});
