import "server-only";

import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

export type AgeVerificationStatus =
  | "CREATING"
  | "PENDING"
  | "IN_REVIEW"
  | "APPROVED"
  | "DECLINED"
  | "INCONCLUSIVE"
  | "ABANDONED"
  | "EXPIRED";

export type AgeVerificationRecord = Readonly<{
  userId: string;
  attemptId: string;
  sessionId: string | null;
  environment: "sandbox";
  country: "GB";
  policyVersion: string;
  workflowId: string;
  status: AgeVerificationStatus;
  startedAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  lastCheckedAt: Date | null;
}>;

export type ReserveAgeVerificationInput = {
  userId: string;
  environment: "sandbox";
  country: "GB";
  policyVersion: string;
  workflowId: string;
  now: Date;
  expiresAt: Date;
  replaceAttemptId?: string;
};

export type AgeReservation = {
  claimed: boolean;
  record: AgeVerificationRecord;
};

const terminalStatuses: AgeVerificationStatus[] = [
  "APPROVED", "DECLINED", "INCONCLUSIVE", "ABANDONED", "EXPIRED",
];
const decisionStatuses: AgeVerificationStatus[] = ["PENDING", "IN_REVIEW"];
const creationLeaseMs = 30_000;

// Database CHECKs enforce the literal scope/status values behind this cast.
function record(row: Awaited<ReturnType<PrismaClient["ageVerification"]["findUniqueOrThrow"]>>): AgeVerificationRecord {
  return row as AgeVerificationRecord;
}

export function createAgeVerificationRepository(prisma: PrismaClient) {
  async function getCurrentAgeVerification(userId: string): Promise<AgeVerificationRecord | null> {
    const row = await prisma.ageVerification.findUnique({ where: { userId } });
    return row ? record(row) : null;
  }

  async function current(userId: string): Promise<AgeVerificationRecord> {
    return record(await prisma.ageVerification.findUniqueOrThrow({ where: { userId } }));
  }

  async function reserveAgeVerification(input: ReserveAgeVerificationInput): Promise<AgeReservation> {
    const existing = await getCurrentAgeVerification(input.userId);
    const next = {
      attemptId: randomUUID(),
      sessionId: null,
      environment: input.environment,
      country: input.country,
      policyVersion: input.policyVersion,
      workflowId: input.workflowId,
      status: "CREATING",
      startedAt: input.now,
      expiresAt: input.expiresAt,
      lastCheckedAt: input.now,
    };

    if (!existing) {
      try {
        return {
          claimed: true,
          record: record(await prisma.ageVerification.create({ data: { userId: input.userId, ...next } })),
        };
      } catch (error) {
        // The userId primary key arbitrates simultaneous tabs/processes.
        if (!(error instanceof Error && "code" in error && error.code === "P2002")) throw error;
        return { claimed: false, record: await current(input.userId) };
      }
    }

    if (existing.status === "CREATING") {
      // An ambiguous create is recovered with the SAME vendor_data/reference.
      // Didit's documented unfinished-session idempotency makes that safe;
      // local time passing must never create a new opaque reference here.
      const sameScope = existing.environment === input.environment &&
        existing.country === input.country && existing.policyVersion === input.policyVersion &&
        existing.workflowId === input.workflowId;
      if (sameScope) {
        const result = await prisma.ageVerification.updateMany({
          where: {
            userId: input.userId,
            attemptId: existing.attemptId,
            status: "CREATING",
            OR: [
              { lastCheckedAt: null },
              { lastCheckedAt: { lte: new Date(input.now.getTime() - creationLeaseMs) } },
            ],
          },
          data: { lastCheckedAt: input.now },
        });
        return { claimed: result.count === 1, record: await current(input.userId) };
      }
    }

    if (input.replaceAttemptId) {
      // An explicit start may retry a terminal result or replace the expected
      // old-policy attempt. The comparison is in the same atomic write as the
      // member/attempt match: a concurrent tab cannot replace its winner, and
      // local time passing cannot rotate a current-policy active reference.
      const result = await prisma.ageVerification.updateMany({
        where: {
          userId: input.userId,
          attemptId: input.replaceAttemptId,
          environment: input.environment,
          country: input.country,
          OR: [
            { status: { in: terminalStatuses } },
            { workflowId: { not: input.workflowId } },
            { policyVersion: { not: input.policyVersion } },
          ],
        },
        data: next,
      });
      return { claimed: result.count === 1, record: await current(input.userId) };
    }

    return { claimed: false, record: await current(input.userId) };
  }

  async function attachAgeSession(input: {
    userId: string;
    attemptId: string;
    sessionId: string;
    expiresAt: Date;
  }): Promise<boolean> {
    const result = await prisma.ageVerification.updateMany({
      where: { userId: input.userId, attemptId: input.attemptId, sessionId: null, status: "CREATING" },
      data: { sessionId: input.sessionId, status: "PENDING", expiresAt: input.expiresAt, lastCheckedAt: null },
    });
    return result.count === 1;
  }

  async function claimDecisionCheck(input: {
    userId: string;
    attemptId: string;
    now: Date;
    cooldownMs: number;
  }): Promise<AgeReservation> {
    const result = await prisma.ageVerification.updateMany({
      where: {
        userId: input.userId,
        attemptId: input.attemptId,
        sessionId: { not: null },
        status: { in: decisionStatuses },
        OR: [
          { lastCheckedAt: null },
          { lastCheckedAt: { lte: new Date(input.now.getTime() - Math.max(1, input.cooldownMs)) } },
        ],
      },
      data: { lastCheckedAt: input.now },
    });
    return { claimed: result.count === 1, record: await current(input.userId) };
  }

  async function applyAgeDecision(input: {
    userId: string;
    attemptId: string;
    sessionId: string;
    checkedAt: Date;
    status: Exclude<AgeVerificationStatus, "CREATING">;
    expiresAt?: Date;
  }): Promise<boolean> {
    const result = await prisma.ageVerification.updateMany({
      where: {
        userId: input.userId,
        attemptId: input.attemptId,
        sessionId: input.sessionId,
        status: { in: decisionStatuses },
        lastCheckedAt: input.checkedAt,
      },
      data: { status: input.status, ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}) },
    });
    return result.count === 1;
  }

  return { getCurrentAgeVerification, reserveAgeVerification, attachAgeSession, claimDecisionCheck, applyAgeDecision };
}

export const getCurrentAgeVerification = (userId: string) =>
  createAgeVerificationRepository(getPrisma()).getCurrentAgeVerification(userId);
export const reserveAgeVerification = (input: ReserveAgeVerificationInput) =>
  createAgeVerificationRepository(getPrisma()).reserveAgeVerification(input);
export const attachAgeSession = (input: Parameters<ReturnType<typeof createAgeVerificationRepository>["attachAgeSession"]>[0]) =>
  createAgeVerificationRepository(getPrisma()).attachAgeSession(input);
export const claimDecisionCheck = (input: Parameters<ReturnType<typeof createAgeVerificationRepository>["claimDecisionCheck"]>[0]) =>
  createAgeVerificationRepository(getPrisma()).claimDecisionCheck(input);
export const applyAgeDecision = (input: Parameters<ReturnType<typeof createAgeVerificationRepository>["applyAgeDecision"]>[0]) =>
  createAgeVerificationRepository(getPrisma()).applyAgeDecision(input);
