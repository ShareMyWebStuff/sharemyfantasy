import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

export type InvitationDraftInput = Readonly<{
  title: string;
  description: string;
}>;

export type InvitationDraft = Readonly<{
  id: string;
  title: string;
  description: string;
  createdAt: Date;
  updatedAt: Date;
}>;

export type InvitationDraftSummary = Readonly<{
  id: string;
  title: string;
  updatedAt: Date;
}>;

const draftSelect = {
  id: true,
  title: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

function validDraftId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && !value.includes("\0");
}

export function createInvitationRepository(prisma?: PrismaClient) {
  // Constructing/importing the repository during a build never opens a DB.
  const database = () => prisma ?? getPrisma();

  async function listDrafts(memberId: string): Promise<InvitationDraft[]> {
    return database().invitationDraft.findMany({
      where: { memberId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: draftSelect,
    });
  }

  async function getLatestDraftSummary(memberId: string): Promise<InvitationDraftSummary | null> {
    return database().invitationDraft.findFirst({
      where: { memberId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: { id: true, title: true, updatedAt: true },
    });
  }

  async function getDraft(memberId: string, id: string): Promise<InvitationDraft | null> {
    // Remote action arguments are runtime input despite TypeScript's type.
    // Objects/undefined must never become Prisma filters or omitted fields.
    if (!validDraftId(id)) return null;
    return database().invitationDraft.findFirst({ where: { id, memberId }, select: draftSelect });
  }

  async function createDraft(memberId: string, input: InvitationDraftInput): Promise<InvitationDraft> {
    return database().invitationDraft.create({
      data: { memberId, title: input.title, description: input.description },
      select: draftSelect,
    });
  }

  async function updateDraft(memberId: string, id: string, input: InvitationDraftInput): Promise<InvitationDraft | null> {
    if (!validDraftId(id)) return null;
    try {
      // Prisma's extended unique filter includes ownership in the same atomic
      // write. A preceding read is never used as the authorization condition.
      return await database().invitationDraft.update({
        where: { id, memberId },
        data: { title: input.title, description: input.description },
        select: draftSelect,
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2025") return null;
      throw error;
    }
  }

  async function deleteDraft(memberId: string, id: string): Promise<boolean> {
    if (!validDraftId(id)) return false;
    const result = await database().invitationDraft.deleteMany({ where: { id, memberId } });
    return result.count === 1;
  }

  return { listDrafts, getLatestDraftSummary, getDraft, createDraft, updateDraft, deleteDraft };
}
