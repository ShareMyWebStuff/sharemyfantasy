import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { businessNameKey, isPlatformAdminRole, validBusinessId, validateBusinessApplication, type BusinessApplicationFields, type BusinessType } from "./validation";

export type BusinessApplication = Readonly<{
  id: string; businessName: string; businessType: BusinessType;
  status: "PENDING" | "APPROVED" | "DECLINED"; organizationId: string | null;
  createdAt: Date; reviewedAt: Date | null;
}>;
export type Business = Readonly<{ id: string; name: string; role: "owner" | "member" }>;
export type BusinessStaff = Readonly<{ id: string; userId: string; role: "owner" | "member" }>;
export type ReviewResult = { ok: true; application: BusinessApplication } | { ok: false };
const applicationSelect = {
  id: true, businessName: true, businessType: true, status: true,
  organizationId: true, createdAt: true, reviewedAt: true,
} as const;
const verified = { emailVerified: true, banned: { not: true } } as const;
type Database = PrismaClient | Prisma.TransactionClient;
const applicationDTO = (row: Omit<BusinessApplication, "businessType" | "status"> & { businessType: string; status: string }): BusinessApplication => ({
  ...row, businessType: row.businessType as BusinessType, status: row.status as BusinessApplication["status"],
});

export function createBusinessRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();
  async function verifiedAccount(db: Database, userId: string): Promise<boolean> {
    if (!validBusinessId(userId)) return false;
    return Boolean(await db.user.findFirst({ where: { id: userId, ...verified }, select: { id: true } }));
  }
  async function adminAccount(db: Database, userId: string): Promise<boolean> {
    if (!validBusinessId(userId)) return false;
    const user = await db.user.findFirst({ where: { id: userId, ...verified }, select: { role: true } });
    return isPlatformAdminRole(user?.role);
  }
  async function isPlatformAdmin(userId: string): Promise<boolean> {
    return adminAccount(database(), userId);
  }
  async function submitBusinessApplication(userId: string, input: BusinessApplicationFields): Promise<BusinessApplication | null> {
    const checked = validateBusinessApplication(input);
    if (!checked.ok || !await verifiedAccount(database(), userId)) return null;
    const data = checked.value;
    const key = businessNameKey(data.businessName);
    try {
      const row = await database().businessApplication.create({
        data: { applicantId: userId, businessName: data.businessName, businessNameKey: key, businessType: data.businessType },
        select: applicationSelect,
      });
      return applicationDTO(row);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "P2002")) throw error;
      // A retry returns the original request without rewriting its review or
      // timestamps. A transaction that lost a uniqueness race has ended here.
      const row = await database().businessApplication.findUnique({
        where: { applicantId_businessNameKey: { applicantId: userId, businessNameKey: key } }, select: applicationSelect,
      });
      return row ? applicationDTO(row) : null;
    }
  }
  async function listOwnApplications(userId: string): Promise<BusinessApplication[]> {
    if (!await verifiedAccount(database(), userId)) return [];
    const rows = await database().businessApplication.findMany({
      where: { applicantId: userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: applicationSelect,
    });
    return rows.map(applicationDTO);
  }
  async function listAdminApplications(userId: string): Promise<BusinessApplication[]> {
    if (!await adminAccount(database(), userId)) return [];
    return (await database().businessApplication.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: applicationSelect,
    })).map(applicationDTO);
  }
  async function reviewBusinessApplication(userId: string, applicationId: string, decision: "approve" | "decline"): Promise<ReviewResult> {
    if (!validBusinessId(userId) || !validBusinessId(applicationId) || !["approve", "decline"].includes(decision)) return { ok: false };
    return database().$transaction(async (tx) => {
      // Keep the current permission valid through this mutation. A role
      // revocation serializes with this lock rather than racing the review.
      const admins = await tx.$queryRaw<Array<{ role: string }>>`
        SELECT "role" FROM "user" WHERE "id" = ${userId}
          AND "emailVerified" = true AND "banned" IS NOT TRUE FOR SHARE`;
      if (!isPlatformAdminRole(admins[0]?.role)) return { ok: false };
      const status = decision === "approve" ? "APPROVED" : "DECLINED";
      // Lock before constructing the complete terminal state, preserving the
      // immediate SQL CHECK and serializing competing approve/decline clicks.
      await tx.$queryRaw`SELECT "id" FROM "business_application" WHERE "id" = ${applicationId} FOR UPDATE`;
      const request = await tx.businessApplication.findFirst({
        where: { id: applicationId, status: "PENDING", applicant: verified }, select: { applicantId: true, businessName: true },
      });
      if (request) {
        let organizationId: string | null = null;
        if (decision === "approve") {
          organizationId = randomUUID();
          await tx.organization.create({ data: { id: organizationId, name: request.businessName, slug: `business-${organizationId}`, createdAt: new Date() } });
          await tx.member.create({ data: { id: randomUUID(), userId: request.applicantId, organizationId, role: "owner", createdAt: new Date() } });
        }
        await tx.businessApplication.update({
          where: { id: applicationId, status: "PENDING" },
          data: { status, organizationId, reviewedById: userId, reviewedAt: new Date() },
        });
      }
      const row = await tx.businessApplication.findUnique({ where: { id: applicationId }, select: applicationSelect });
      // Replaying the same decision succeeds. A conflicting terminal decision
      // cannot change the request, organisation or its owner.
      return row?.status === status ? { ok: true, application: applicationDTO(row) } : { ok: false };
    });
  }
  async function listBusinesses(userId: string): Promise<Business[]> {
    if (!validBusinessId(userId)) return [];
    const rows = await database().member.findMany({
      where: { userId, user: verified, role: { in: ["owner", "member"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { role: true, organization: { select: { id: true, name: true } } },
    });
    return rows.map(({ role, organization }) => ({ ...organization, role: role as Business["role"] }));
  }
  async function getBusiness(userId: string, organizationId: string): Promise<Business | null> {
    if (!validBusinessId(userId) || !validBusinessId(organizationId)) return null;
    const row = await database().member.findFirst({
      where: { userId, organizationId, user: verified, role: { in: ["owner", "member"] } },
      select: { role: true, organization: { select: { id: true, name: true } } },
    });
    return row ? { ...row.organization, role: row.role as Business["role"] } : null;
  }
  async function listBusinessStaff(userId: string, organizationId: string): Promise<BusinessStaff[] | null> {
    if (!validBusinessId(userId) || !validBusinessId(organizationId)) return null;
    // Ownership is part of the staff query itself, never activeOrganizationId.
    const rows = await database().member.findMany({
      where: { organizationId, organization: { members: { some: { userId, role: "owner", user: verified } } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, userId: true, role: true },
    });
    return rows.length ? rows.map((row) => ({ ...row, role: row.role as BusinessStaff["role"] })) : null;
  }
  async function lockOwner(tx: Prisma.TransactionClient, userId: string, organizationId: string): Promise<boolean> {
    const owners = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT m."id" FROM "member" m JOIN "user" u ON u."id" = m."userId"
      WHERE m."userId" = ${userId} AND m."organizationId" = ${organizationId}
        AND m."role" = 'owner' AND u."emailVerified" = true AND u."banned" IS NOT TRUE
      FOR UPDATE OF m`;
    return owners.length === 1;
  }
  async function addBusinessStaff(userId: string, organizationId: string, staffUserId: string): Promise<boolean> {
    if (![userId, organizationId, staffUserId].every(validBusinessId)) return false;
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, userId, organizationId) || !await verifiedAccount(tx, staffUserId)) return false;
      const member = await tx.member.upsert({
        where: { organizationId_userId: { organizationId, userId: staffUserId } }, update: {},
        create: { id: randomUUID(), organizationId, userId: staffUserId, role: "member", createdAt: new Date() },
        select: { role: true },
      });
      return member.role === "member";
    });
  }
  async function removeBusinessStaff(userId: string, organizationId: string, membershipId: string): Promise<boolean> {
    if (![userId, organizationId, membershipId].every(validBusinessId)) return false;
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, userId, organizationId)) return false;
      const removed = await tx.member.deleteMany({ where: { id: membershipId, organizationId, role: "member" } });
      return removed.count === 1;
    });
  }
  return {
    isPlatformAdmin, submitBusinessApplication, listOwnApplications, listAdminApplications, reviewBusinessApplication,
    listBusinesses, getBusiness, listBusinessStaff, addBusinessStaff, removeBusinessStaff,
  };
}
