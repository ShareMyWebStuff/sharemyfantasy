import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { isPlatformAdminRole } from "@/lib/business/validation";
import { publicMemberSelect } from "@/lib/member-policy";
import { validMessageId, validateMessage, validateMessageReport, type ReportReason } from "./validation";

export const MESSAGE_HISTORY_LIMIT = 50;
export type Message = { id: string; body: string; mine: boolean; createdAt: Date };
export type ConversationSummary = { id: string; other: { id: string; username: string }; lastActivityAt: Date };
export type ConversationThread = ConversationSummary & { blocked: boolean; canSend: boolean; messages: Message[]; nextCursor: string | null };
export type ReportableMessage = { id: string; body: string; createdAt: Date; sender: { id: string; username: string } };
export type MessageReportEvidence = {
  id: string; reason: ReportReason; explanation: string; createdAt: Date; status: "PENDING" | "REVIEWED"; reviewedAt: Date | null;
  message: { body: string; createdAt: Date }; reporter: { id: string; username: string }; sender: { id: string; username: string };
};
export type OpenConversationResult = { ok: true; conversationId: string } | { ok: false; reason: "unavailable" | "blocked" };
export type SendMessageResult = { ok: true; message: Message } | { ok: false; reason: "unavailable" | "blocked" | "invalid" | "token_reused" };
export type ReportMessageResult = { ok: true; reportId: string } | { ok: false; reason: "unavailable" | "invalid" };
type Transaction = Prisma.TransactionClient;
type Database = PrismaClient | Transaction;
const activeUser = { emailVerified: true, banned: false } as const;
const personSelect = { ...publicMemberSelect, user: { select: { emailVerified: true, banned: true } } } as const;
const conversationSelect = { id: true, participantAId: true, participantBId: true, lastActivityAt: true, participantA: { select: personSelect }, participantB: { select: personSelect } } as const;
const messageSelect = { id: true, body: true, senderMemberId: true, createdAt: true } as const;
type ConversationRow = Prisma.ConversationGetPayload<{ select: typeof conversationSelect }>;
const dto = (row: { id: string; body: string; senderMemberId: string; createdAt: Date }, actorId: string): Message => ({ id: row.id, body: row.body, mine: row.senderMemberId === actorId, createdAt: row.createdAt });
function pair(a: string, b: string): [string, string] {
  // Match PostgreSQL's explicit C collation, independent of OS locale.
  return Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0 ? [a, b] : [b, a];
}
async function lockPair(tx: Transaction, a: string, b: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(pair(a, b))}, 0))`;
}
async function clock(tx: Transaction): Promise<Date> {
  const rows = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp()::timestamp(3) AS "now"`;
  return rows[0].now;
}

export function createMessageRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();
  async function lockActor(tx: Transaction, actorId: string): Promise<boolean> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT m."id" FROM "member_profile" m JOIN "user" u ON u."id" = m."userId"
      WHERE m."id" = ${actorId} AND u."emailVerified" = true AND u."banned" = false FOR SHARE OF u`;
    return rows.length === 1;
  }
  async function activeMember(db: Database, id: string): Promise<boolean> {
    return Boolean(await db.memberProfile.findFirst({ where: { id, user: activeUser }, select: { id: true } }));
  }
  async function lockParticipantUsers(tx: Transaction, a: string, b: string): Promise<void> {
    // Acquire all User locks in a canonical order BEFORE the pair/thread lock.
    // A recipient suspension must serialize with the send, just like a block.
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT u."id" FROM "user" u JOIN "member_profile" m ON m."userId" = u."id"
      WHERE m."id" IN (${a}, ${b}) ORDER BY u."id" COLLATE "C" FOR SHARE OF u`;
  }
  async function readable(db: Database, actorId: string, id: string): Promise<ConversationRow | null> {
    return db.conversation.findFirst({ where: { id, OR: [
      { participantAId: actorId, participantA: { user: activeUser } },
      { participantBId: actorId, participantB: { user: activeUser } },
    ] }, select: conversationSelect });
  }
  async function locked(tx: Transaction, actorId: string, id: string) {
    const existing = await readable(tx, actorId, id);
    if (!existing) return null;
    await lockPair(tx, existing.participantAId, existing.participantBId);
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "conversation" WHERE "id" = ${id}
      AND ("participantAId" = ${actorId} OR "participantBId" = ${actorId}) FOR UPDATE`;
    return rows.length ? readable(tx, actorId, id) : null;
  }
  async function blocked(db: Database, a: string, b: string): Promise<boolean> {
    return Boolean(await db.memberBlock.findFirst({ where: { OR: [
      { blockerMemberId: a, blockedMemberId: b }, { blockerMemberId: b, blockedMemberId: a },
    ] }, select: { blockerMemberId: true } }));
  }
  function other(row: ConversationRow, actorId: string) { return row.participantAId === actorId ? row.participantB : row.participantA; }
  function summary(row: ConversationRow, actorId: string): ConversationSummary {
    const person = other(row, actorId);
    return { id: row.id, other: { id: person.id, username: person.username }, lastActivityAt: row.lastActivityAt };
  }

  async function openConversation(actorId: string, acceptedInterestId: string): Promise<OpenConversationResult> {
    if (!validMessageId(actorId) || !validMessageId(acceptedInterestId)) return { ok: false, reason: "unavailable" };
    return database().$transaction(async (tx) => {
      const accepted = await tx.invitationInterest.findFirst({ where: {
        id: acceptedInterestId, status: "ACCEPTED", decidedAt: { not: null },
        OR: [{ responderMemberId: actorId }, { publication: { authorMemberId: actorId } }],
      }, select: { responderMemberId: true, decidedAt: true, publication: { select: { authorMemberId: true, withdrawnAt: true } } } });
      if (!accepted || (accepted.publication.withdrawnAt && accepted.decidedAt! > accepted.publication.withdrawnAt)) return { ok: false, reason: "unavailable" };
      const [participantAId, participantBId] = pair(accepted.responderMemberId, accepted.publication.authorMemberId);
      if (participantAId === participantBId) return { ok: false, reason: "unavailable" };
      await lockParticipantUsers(tx, participantAId, participantBId);
      if (!await activeMember(tx, actorId)) return { ok: false, reason: "unavailable" };
      await lockPair(tx, participantAId, participantBId);
      const existing = await tx.conversation.findUnique({ where: { participantAId_participantBId: { participantAId, participantBId } }, select: { id: true } });
      // Existing history remains available after withdrawal, a block or the
      // other participant's suspension. This never restores permission to send.
      if (existing) return { ok: true, conversationId: existing.id };
      if (!await activeMember(tx, participantAId) || !await activeMember(tx, participantBId)) return { ok: false, reason: "unavailable" };
      if (await blocked(tx, participantAId, participantBId)) return { ok: false, reason: "blocked" };
      const now = await clock(tx);
      const conversation = await tx.conversation.create({ data: { id: randomUUID(), participantAId, participantBId, createdAt: now, lastActivityAt: now }, select: { id: true } });
      return { ok: true, conversationId: conversation.id };
    });
  }
  async function listConversations(actorId: string): Promise<ConversationSummary[]> {
    if (!validMessageId(actorId)) return [];
    const rows = await database().conversation.findMany({ where: { OR: [
      { participantAId: actorId, participantA: { user: activeUser } }, { participantBId: actorId, participantB: { user: activeUser } },
    ] }, orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }], select: conversationSelect });
    return rows.map((row) => summary(row, actorId));
  }
  async function getConversation(actorId: string, conversationId: string, cursor?: string): Promise<ConversationThread | null> {
    if (!validMessageId(actorId) || !validMessageId(conversationId) || (cursor !== undefined && !validMessageId(cursor))) return null;
    const row = await readable(database(), actorId, conversationId);
    if (!row) return null;
    const anchor = cursor ? await database().directMessage.findFirst({ where: { id: cursor, conversationId }, select: { id: true, createdAt: true } }) : null;
    if (cursor && !anchor) return null;
    const messages = await database().directMessage.findMany({ where: { conversationId, ...(anchor ? { OR: [
      { createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } },
    ] } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MESSAGE_HISTORY_LIMIT + 1, select: messageSelect });
    const selected = messages.slice(0, MESSAGE_HISTORY_LIMIT);
    const nextCursor = messages.length > MESSAGE_HISTORY_LIMIT ? selected[selected.length - 1].id : null;
    const isBlocked = await blocked(database(), row.participantAId, row.participantBId);
    const recipient = other(row, actorId);
    return { ...summary(row, actorId), blocked: isBlocked, canSend: !isBlocked && recipient.user.emailVerified && !recipient.user.banned,
      messages: selected.reverse().map((message) => dto(message, actorId)), nextCursor };
  }
  async function sendMessage(actorId: string, conversationId: string, input: { body: unknown; clientToken: unknown }): Promise<SendMessageResult> {
    if (!validMessageId(actorId) || !validMessageId(conversationId)) return { ok: false, reason: "unavailable" };
    const checked = validateMessage(input);
    if (!checked.ok) return { ok: false, reason: "invalid" };
    return database().$transaction(async (tx) => {
      const initial = await readable(tx, actorId, conversationId);
      if (!initial) return { ok: false, reason: "unavailable" };
      await lockParticipantUsers(tx, initial.participantAId, initial.participantBId);
      if (!await activeMember(tx, actorId) || !await activeMember(tx, other(initial, actorId).id)) return { ok: false, reason: "unavailable" };
      const row = await locked(tx, actorId, conversationId);
      if (!row) return { ok: false, reason: "unavailable" };
      const recipient = other(row, actorId);
      if (!recipient.user.emailVerified || recipient.user.banned) return { ok: false, reason: "unavailable" };
      if (await blocked(tx, row.participantAId, row.participantBId)) return { ok: false, reason: "blocked" };
      const clientToken = checked.value.clientToken.toLowerCase();
      const existing = await tx.directMessage.findUnique({ where: { conversationId_senderMemberId_clientToken: { conversationId, senderMemberId: actorId, clientToken } }, select: messageSelect });
      if (existing) return existing.body === checked.value.body ? { ok: true, message: dto(existing, actorId) } : { ok: false, reason: "token_reused" };
      const now = await clock(tx);
      const message = await tx.directMessage.create({ data: { id: randomUUID(), conversationId, senderMemberId: actorId, clientToken, body: checked.value.body, createdAt: now }, select: messageSelect });
      await tx.$executeRaw`UPDATE "conversation" SET "lastActivityAt" = GREATEST("lastActivityAt", ${now}) WHERE "id" = ${conversationId}`;
      return { ok: true, message: dto(message, actorId) };
    });
  }
  async function blockMember(actorId: string, conversationId: string): Promise<boolean> {
    if (!validMessageId(actorId) || !validMessageId(conversationId)) return false;
    return database().$transaction(async (tx) => {
      if (!await lockActor(tx, actorId)) return false;
      const row = await locked(tx, actorId, conversationId);
      if (!row) return false;
      const blockedMemberId = other(row, actorId).id;
      await tx.memberBlock.upsert({ where: { blockerMemberId_blockedMemberId: { blockerMemberId: actorId, blockedMemberId } },
        update: {}, create: { blockerMemberId: actorId, blockedMemberId } });
      return true;
    });
  }
  async function reportable(db: Database, actorId: string, conversationId: string, messageId: string): Promise<ReportableMessage | null> {
    const row = await readable(db, actorId, conversationId);
    if (!row) return null;
    return db.directMessage.findFirst({ where: { id: messageId, conversationId, senderMemberId: other(row, actorId).id }, select: { id: true, body: true, createdAt: true, sender: { select: publicMemberSelect } } });
  }
  async function getReportableMessage(actorId: string, conversationId: string, messageId: string): Promise<ReportableMessage | null> {
    if (![actorId, conversationId, messageId].every(validMessageId)) return null;
    return reportable(database(), actorId, conversationId, messageId);
  }
  async function reportMessage(actorId: string, conversationId: string, messageId: string, input: { reason: unknown; explanation: unknown }): Promise<ReportMessageResult> {
    if (![actorId, conversationId, messageId].every(validMessageId)) return { ok: false, reason: "unavailable" };
    const checked = validateMessageReport(input);
    if (!checked.ok) return { ok: false, reason: "invalid" };
    return database().$transaction(async (tx) => {
      if (!await lockActor(tx, actorId) || !await reportable(tx, actorId, conversationId, messageId)) return { ok: false, reason: "unavailable" };
      const report = await tx.messageReport.upsert({ where: { reporterMemberId_messageId: { reporterMemberId: actorId, messageId } }, update: {},
        create: { id: randomUUID(), reporterMemberId: actorId, messageId, reason: checked.value.reason, explanation: checked.value.explanation }, select: { id: true } });
      return { ok: true, reportId: report.id };
    });
  }
  async function listMessageReports(adminUserId: string): Promise<MessageReportEvidence[]> {
    if (!validMessageId(adminUserId)) return [];
    const admin = await database().user.findFirst({ where: { id: adminUserId, ...activeUser }, select: { role: true } });
    if (!isPlatformAdminRole(admin?.role)) return [];
    const reports = await database().messageReport.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: {
      id: true, reason: true, explanation: true, createdAt: true, status: true, reviewedAt: true,
      reporter: { select: publicMemberSelect }, message: { select: { body: true, createdAt: true, sender: { select: publicMemberSelect } } },
    } });
    return reports.map((report) => ({ id: report.id, reason: report.reason as ReportReason, explanation: report.explanation, createdAt: report.createdAt,
      status: report.status as "PENDING" | "REVIEWED", reviewedAt: report.reviewedAt, reporter: report.reporter,
      message: { body: report.message.body, createdAt: report.message.createdAt }, sender: report.message.sender }));
  }
  async function markMessageReportReviewed(adminUserId: string, reportId: string): Promise<boolean> {
    if (!validMessageId(adminUserId) || !validMessageId(reportId)) return false;
    return database().$transaction(async (tx) => {
      const admins = await tx.$queryRaw<Array<{ role: string }>>`
        SELECT "role" FROM "user" WHERE "id" = ${adminUserId} AND "emailVerified" = true AND "banned" = false FOR SHARE`;
      if (!isPlatformAdminRole(admins[0]?.role)) return false;
      await tx.messageReport.updateMany({ where: { id: reportId, status: "PENDING" }, data: { status: "REVIEWED", reviewedAt: await clock(tx), reviewedById: adminUserId } });
      return Boolean(await tx.messageReport.findUnique({ where: { id: reportId }, select: { id: true } }));
    });
  }
  return { openConversation, listConversations, getConversation, sendMessage, blockMember, getReportableMessage, reportMessage, listMessageReports, markMessageReportReviewed };
}
