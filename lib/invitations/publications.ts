import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { publicMemberSelect } from "@/lib/member-policy";
import { validateInvitationDraft } from "./validation";

export type InterestStatus = "PENDING" | "ACCEPTED" | "DECLINED";
export type InterestSummary = { id: string; status: InterestStatus; createdAt: Date; decidedAt: Date | null };
export type PublishedInvitation = { id: string; title: string; description: string; publishedAt: Date; author: { id: string; username: string } };
export type PublishedInvitationDetail = PublishedInvitation & { isOwn: boolean; ownInterest: InterestSummary | null };
export type SharePreview = { draftId: string; title: string; description: string; revision: string };
export type OwnPublication = {
  id: string; draftId: string | null; publishedAt: Date; withdrawnAt: Date | null; title: string | null; description: string | null;
  interests: Array<InterestSummary & { responder: { id: string; username: string } }>;
};
export type MyInvitationResponse = InterestSummary & { withdrawn: boolean; publication: PublishedInvitation | null };
export type PublishResult = { ok: true; publication: OwnPublication; created: boolean } | { ok: false; reason: "unavailable" | "draft_changed" | "incomplete" };
export type WithdrawResult = { ok: true; publication: OwnPublication } | { ok: false; reason: "unavailable" };
export type ExpressInterestResult = { ok: true; interest: InterestSummary } | { ok: false; reason: "unavailable" | "self_response" };
export type DecideInterestResult = { ok: true; interest: InterestSummary } | { ok: false; reason: "unavailable" | "withdrawn" | "already_decided" | "invalid_decision" };

type Transaction = Prisma.TransactionClient;
const activeUser = { emailVerified: true, banned: false } as const;
const publicationSelect = { id: true, title: true, description: true, publishedAt: true, author: { select: publicMemberSelect } } as const;
const interestSelect = { id: true, status: true, createdAt: true, decidedAt: true } as const;
const ownerSelect = {
  id: true, draftId: true, title: true, description: true, publishedAt: true, withdrawnAt: true,
  interests: { where: { responder: { user: activeUser } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { ...interestSelect, responder: { select: publicMemberSelect } } },
} satisfies Prisma.PublishedMemberInvitationSelect;
type OwnerRow = Prisma.PublishedMemberInvitationGetPayload<{ select: typeof ownerSelect }>;
const interestDTO = (row: { id: string; status: string; createdAt: Date; decidedAt: Date | null }): InterestSummary => ({ id: row.id, status: row.status as InterestStatus, createdAt: row.createdAt, decidedAt: row.decidedAt });
const ownerDTO = (row: OwnerRow): OwnPublication => ({
  id: row.id, draftId: row.draftId, publishedAt: row.publishedAt, withdrawnAt: row.withdrawnAt,
  title: row.withdrawnAt ? null : row.title, description: row.withdrawnAt ? null : row.description,
  interests: row.interests.map((interest) => ({ ...interestDTO(interest), responder: interest.responder })),
});
function validId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(value);
}
type LockedDraft = { id: string; title: string; description: string; updatedAt: Date; publicationRevision: number };
async function lockDraft(tx: Transaction, ownerId: string, draftId: string): Promise<LockedDraft | null> {
  const rows = await tx.$queryRaw<LockedDraft[]>`
    SELECT d."id", d."title", d."description", d."updatedAt", d."publicationRevision" FROM "invitation_draft" d
    JOIN "member_profile" m ON m."id" = d."memberId" JOIN "user" u ON u."id" = m."userId"
    WHERE d."id" = ${draftId} AND d."memberId" = ${ownerId} AND u."emailVerified" = true AND u."banned" = false FOR UPDATE OF d`;
  return rows[0] ?? null;
}
function revision(draft: LockedDraft): string {
  return createHash("sha256").update(JSON.stringify([draft.id, draft.title, draft.description, draft.updatedAt.toISOString(), draft.publicationRevision])).digest("hex");
}
async function bumpLifecycle(tx: Transaction, ownerId: string, draftId: string): Promise<void> {
  // A sharing transition must not pretend that private draft text was edited.
  await tx.$executeRaw`UPDATE "invitation_draft" SET "publicationRevision" = "publicationRevision" + 1 WHERE "id" = ${draftId} AND "memberId" = ${ownerId}`;
}
async function lockPublication(tx: Transaction, publicationId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string; draftId: string | null; authorMemberId: string; withdrawnAt: Date | null }>>`
    SELECT p."id", p."draftId", p."authorMemberId", p."withdrawnAt" FROM "published_member_invitation" p
    JOIN "member_profile" m ON m."id" = p."authorMemberId" JOIN "user" u ON u."id" = m."userId"
    WHERE p."id" = ${publicationId} AND u."emailVerified" = true AND u."banned" = false FOR UPDATE OF p`;
  return rows[0] ?? null;
}

// The existing private delete operation uses this helper, in the same
// transaction, so publication closure cannot race a new response or sharing.
export async function deleteOwnedDraftAndWithdraw(tx: Transaction, ownerId: string, draftId: string): Promise<boolean> {
  if (!validId(ownerId) || !validId(draftId) || !await lockDraft(tx, ownerId, draftId)) return false;
  const publications = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "published_member_invitation" WHERE "draftId" = ${draftId} AND "authorMemberId" = ${ownerId}
      AND "withdrawnAt" IS NULL FOR UPDATE`;
  if (publications.length) await tx.publishedMemberInvitation.updateMany({
    where: { id: { in: publications.map(({ id }) => id) }, authorMemberId: ownerId, withdrawnAt: null },
    data: { withdrawnAt: new Date(), title: "", description: "" },
  });
  const deleted = await tx.invitationDraft.deleteMany({ where: { id: draftId, memberId: ownerId } });
  return deleted.count === 1;
}

export function createPublishedInvitationRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();
  async function activeMember(db: PrismaClient | Transaction, memberId: string): Promise<boolean> {
    return validId(memberId) && Boolean(await db.memberProfile.findFirst({ where: { id: memberId, user: activeUser }, select: { id: true } }));
  }
  async function owned(db: PrismaClient | Transaction, ownerId: string, publicationId: string): Promise<OwnPublication | null> {
    const row = await db.publishedMemberInvitation.findFirst({ where: { id: publicationId, authorMemberId: ownerId, author: { user: activeUser } }, select: ownerSelect });
    return row ? ownerDTO(row) : null;
  }
  async function listPublishedInvitations(viewerId: string): Promise<PublishedInvitation[]> {
    if (!await activeMember(database(), viewerId)) return [];
    return database().publishedMemberInvitation.findMany({ where: { withdrawnAt: null, author: { user: activeUser } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], select: publicationSelect });
  }
  async function getPublishedInvitation(viewerId: string, publicationId: string): Promise<PublishedInvitationDetail | null> {
    if (!validId(publicationId) || !await activeMember(database(), viewerId)) return null;
    const row = await database().publishedMemberInvitation.findFirst({ where: { id: publicationId, withdrawnAt: null, author: { user: activeUser } }, select: {
      ...publicationSelect, interests: { where: { responderMemberId: viewerId }, select: interestSelect },
    } });
    if (!row) return null;
    return { id: row.id, title: row.title, description: row.description, publishedAt: row.publishedAt, author: row.author,
      isOwn: row.author.id === viewerId, ownInterest: row.interests[0] ? interestDTO(row.interests[0]) : null };
  }
  async function getSharePreview(ownerId: string, draftId: string): Promise<SharePreview | null> {
    if (!validId(ownerId) || !validId(draftId)) return null;
    const draft = await database().invitationDraft.findFirst({ where: { id: draftId, memberId: ownerId, member: { user: activeUser } },
      select: { id: true, title: true, description: true, updatedAt: true, publicationRevision: true } });
    return draft ? { draftId: draft.id, title: draft.title, description: draft.description, revision: revision(draft) } : null;
  }
  async function publishDraft(ownerId: string, draftId: string, expectedRevision: string): Promise<PublishResult> {
    if (!validId(ownerId) || !validId(draftId) || typeof expectedRevision !== "string" || !/^[a-f0-9]{64}$/.test(expectedRevision)) return { ok: false, reason: "unavailable" };
    return database().$transaction(async (tx) => {
      const draft = await lockDraft(tx, ownerId, draftId);
      if (!draft) return { ok: false, reason: "unavailable" };
      const current = await tx.publishedMemberInvitation.findFirst({ where: { draftId, authorMemberId: ownerId, withdrawnAt: null }, select: ownerSelect });
      if (current) return { ok: true, publication: ownerDTO(current), created: false };
      if (revision(draft) !== expectedRevision) return { ok: false, reason: "draft_changed" };
      if (!draft.title.trim() || !draft.description.trim() || !validateInvitationDraft(draft).ok) return { ok: false, reason: "incomplete" };
      const publication = await tx.publishedMemberInvitation.create({ data: {
        id: randomUUID(), draftId, authorMemberId: ownerId, title: draft.title, description: draft.description,
      }, select: ownerSelect });
      await bumpLifecycle(tx, ownerId, draftId);
      return { ok: true, publication: ownerDTO(publication), created: true };
    });
  }
  async function getOwnPublication(ownerId: string, draftId: string): Promise<OwnPublication | null> {
    if (!validId(ownerId) || !validId(draftId)) return null;
    const where = { authorMemberId: ownerId, draftId, author: { user: activeUser } };
    const row = await database().publishedMemberInvitation.findFirst({ where: { ...where, withdrawnAt: null }, select: ownerSelect }) ??
      await database().publishedMemberInvitation.findFirst({ where, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], select: ownerSelect });
    return row ? ownerDTO(row) : null;
  }
  async function listOwnPublications(ownerId: string): Promise<OwnPublication[]> {
    if (!validId(ownerId)) return [];
    return (await database().publishedMemberInvitation.findMany({ where: { authorMemberId: ownerId, author: { user: activeUser } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], select: ownerSelect })).map(ownerDTO);
  }
  async function withdrawPublication(ownerId: string, draftId: string, expectedPublicationId: string): Promise<WithdrawResult> {
    if (![ownerId, draftId, expectedPublicationId].every(validId)) return { ok: false, reason: "unavailable" };
    return database().$transaction(async (tx) => {
      if (!await lockDraft(tx, ownerId, draftId)) return { ok: false, reason: "unavailable" };
      const publication = await lockPublication(tx, expectedPublicationId);
      if (!publication || publication.authorMemberId !== ownerId || publication.draftId !== draftId) return { ok: false, reason: "unavailable" };
      if (!publication.withdrawnAt) {
        await tx.publishedMemberInvitation.update({ where: { id: expectedPublicationId, authorMemberId: ownerId, withdrawnAt: null }, data: { withdrawnAt: new Date(), title: "", description: "" } });
        await bumpLifecycle(tx, ownerId, draftId);
      }
      const result = await owned(tx, ownerId, expectedPublicationId);
      return result ? { ok: true, publication: result } : { ok: false, reason: "unavailable" };
    });
  }
  async function expressInterest(responderId: string, publicationId: string): Promise<ExpressInterestResult> {
    if (!validId(publicationId) || !validId(responderId)) return { ok: false, reason: "unavailable" };
    return database().$transaction(async (tx) => {
      if (!await activeMember(tx, responderId)) return { ok: false, reason: "unavailable" };
      const publication = await lockPublication(tx, publicationId);
      if (!publication || publication.withdrawnAt) return { ok: false, reason: "unavailable" };
      if (publication.authorMemberId === responderId) return { ok: false, reason: "self_response" };
      const interest = await tx.invitationInterest.upsert({
        where: { publicationId_responderMemberId: { publicationId, responderMemberId: responderId } }, update: {},
        create: { id: randomUUID(), publicationId, responderMemberId: responderId }, select: interestSelect,
      });
      return { ok: true, interest: interestDTO(interest) };
    });
  }
  async function decideInterest(ownerId: string, publicationId: string, interestId: string, decision: "accept" | "decline"): Promise<DecideInterestResult> {
    if (![ownerId, publicationId, interestId].every(validId)) return { ok: false, reason: "unavailable" };
    if (decision !== "accept" && decision !== "decline") return { ok: false, reason: "invalid_decision" };
    return database().$transaction(async (tx) => {
      const publication = await lockPublication(tx, publicationId);
      if (!publication || publication.authorMemberId !== ownerId) return { ok: false, reason: "unavailable" };
      if (publication.withdrawnAt) return { ok: false, reason: "withdrawn" };
      const interest = await tx.invitationInterest.findFirst({ where: { id: interestId, publicationId, responder: { user: activeUser } }, select: interestSelect });
      if (!interest) return { ok: false, reason: "unavailable" };
      const status = decision === "accept" ? "ACCEPTED" : "DECLINED";
      if (interest.status !== "PENDING") return interest.status === status ? { ok: true, interest: interestDTO(interest) } : { ok: false, reason: "already_decided" };
      const result = await tx.invitationInterest.update({ where: { id: interestId, publicationId, status: "PENDING" }, data: { status, decidedAt: new Date() }, select: interestSelect });
      return { ok: true, interest: interestDTO(result) };
    });
  }
  async function listMyResponses(responderId: string): Promise<MyInvitationResponse[]> {
    if (!validId(responderId)) return [];
    const rows = await database().invitationInterest.findMany({ where: {
      responderMemberId: responderId, responder: { user: activeUser }, publication: { author: { user: activeUser } },
    }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { ...interestSelect, publication: { select: { ...publicationSelect, withdrawnAt: true } } } });
    return rows.map((row) => ({ ...interestDTO(row), withdrawn: Boolean(row.publication.withdrawnAt), publication: row.publication.withdrawnAt ? null : {
      id: row.publication.id, title: row.publication.title, description: row.publication.description, publishedAt: row.publication.publishedAt, author: row.publication.author,
    } }));
  }
  return { listPublishedInvitations, getPublishedInvitation, getSharePreview, publishDraft, getOwnPublication, listOwnPublications, withdrawPublication, expressInterest, decideInterest, listMyResponses };
}
