import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createBusinessRepository } from "../../lib/business/repository";
import { createBusinessService } from "../../lib/business/service";
import { createInvitationRepository } from "../../lib/invitations/repository";
import { getPrisma } from "../../lib/prisma";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("business approval, private projections, current membership and owner staff boundaries", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const repository = createBusinessRepository(prisma);
  const service = createBusinessService(repository);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
  const [admin, owner, staff, otherOwner, unverified, banned] = ["admin", "owner", "staff", "other", "unverified", "banned"].map((role) => `business-${role}-${suffix}`);
  const userIds = [admin, owner, staff, otherOwner, unverified, banned];
  const organizationIds: string[] = [];
  try {
    await prisma.user.createMany({ data: userIds.map((id) => ({
      id, name: "Private Legal Name", email: `${id}@example.test`, emailVerified: id !== unverified,
      role: id === admin ? "admin" : "user", banned: id === banned,
    })) });
    const ownerProfile = await prisma.memberProfile.create({ data: { userId: owner, username: `Owner_${suffix}`, usernameKey: `owner_${suffix}` } });
    const adminProfile = await prisma.memberProfile.create({ data: { userId: admin, username: `Admin_${suffix}`, usernameKey: `admin_${suffix}` } });
    const drafts = createInvitationRepository(prisma);
    const privateDraft = await drafts.createDraft(ownerProfile.id, { title: "Private dating invitation", description: "Personal content never shown to business staff." });

    await suite.test("unverified and banned contacts cannot apply; validation rejects non-text values", async () => {
      for (const userId of [unverified, banned]) {
        assert.equal((await service.submitBusinessApplication(userId, { businessName: "Invalid contact", businessType: "HOTEL_VENUE" })).ok, false);
      }
      assert.equal((await service.submitBusinessApplication(owner, { businessName: { not: "" }, businessType: "owner" })).ok, false);
      assert.equal(await prisma.businessApplication.count({ where: { applicantId: { in: userIds } } }), 0);
    });

    const submissions = await Promise.all(Array.from({ length: 8 }, (_, index) => service.submitBusinessApplication(owner, {
      businessName: index % 2 ? "  Ｒiver   House  " : "river house", businessType: "HOTEL_VENUE",
    })));
    assert.ok(submissions.every((result) => result.ok));
    const first = submissions[0];
    assert.ok(first.ok);
    const application = first.application;
    await suite.test("submit retries converge on one original request and preserve timestamps", async () => {
      assert.equal(new Set(submissions.filter((result) => result.ok).map((result) => result.application.id)).size, 1);
      assert.equal(await prisma.businessApplication.count({ where: { applicantId: owner } }), 1);
      const retry = await service.submitBusinessApplication(owner, { businessName: "RIVER HOUSE", businessType: "HOLIDAY_PROVIDER" });
      assert.ok(retry.ok);
      assert.deepEqual(retry.application, application);
      assert.deepEqual(Object.keys(application).sort(), ["businessName", "businessType", "createdAt", "id", "organizationId", "reviewedAt", "status"]);
      assert.deepEqual(await service.listOwnApplications(staff), []);
      assert.equal(await prisma.ageVerification.count({ where: { userId: owner } }), 0);
      const unicode = await service.submitBusinessApplication(otherOwner, { businessName: "İ".repeat(120), businessType: "HOTEL_VENUE" });
      assert.ok(unicode.ok);
    });

    await suite.test("ordinary users and business roles cannot review or list all applications", async () => {
      assert.equal(await service.isPlatformAdmin(owner), false);
      assert.deepEqual(await service.listAdminApplications(owner), []);
      assert.equal((await service.reviewBusinessApplication(owner, application.id, "approve")).ok, false);
      assert.equal((await prisma.businessApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "PENDING");
    });

    const approvals = await Promise.all(Array.from({ length: 8 }, () => service.reviewBusinessApplication(admin, application.id, "approve")));
    assert.ok(approvals.every((result) => result.ok));
    const approved = approvals[0];
    assert.ok(approved.ok && approved.application.organizationId);
    const firstOrg = approved.application.organizationId;
    organizationIds.push(firstOrg);
    await suite.test("concurrent approvals create exactly one plugin organization and owner and cannot be declined later", async () => {
      assert.equal(new Set(approvals.filter((result) => result.ok).map((result) => result.application.organizationId)).size, 1);
      assert.equal(await prisma.member.count({ where: { organizationId: firstOrg, userId: owner, role: "owner" } }), 1);
      assert.equal(await prisma.organization.count({ where: { id: firstOrg } }), 1);
      const before = await prisma.businessApplication.findUniqueOrThrow({ where: { id: application.id } });
      assert.equal((await service.reviewBusinessApplication(admin, application.id, "approve")).ok, true);
      assert.equal((await service.reviewBusinessApplication(admin, application.id, "decline")).ok, false);
      assert.deepEqual(await prisma.businessApplication.findUniqueOrThrow({ where: { id: application.id } }), before);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: owner } })).role, "user");
    });

    const second = await service.submitBusinessApplication(owner, { businessName: "River Holidays", businessType: "HOLIDAY_PROVIDER" });
    assert.ok(second.ok);
    const secondApproved = await service.reviewBusinessApplication(admin, second.application.id, "approve");
    assert.ok(secondApproved.ok && secondApproved.application.organizationId);
    const secondOrg = secondApproved.application.organizationId;
    organizationIds.push(secondOrg);
    const foreign = await service.submitBusinessApplication(otherOwner, { businessName: "Other Venue", businessType: "EVENT_ORGANISER" });
    assert.ok(foreign.ok);
    const foreignApproved = await service.reviewBusinessApplication(admin, foreign.application.id, "approve");
    assert.ok(foreignApproved.ok && foreignApproved.application.organizationId);
    const foreignOrg = foreignApproved.application.organizationId;
    organizationIds.push(foreignOrg);

    await suite.test("one contact owns two businesses while a staff contact can access only their own organization", async () => {
      assert.equal(await service.addBusinessStaff(owner, firstOrg, staff), true);
      assert.equal(await service.addBusinessStaff(owner, firstOrg, staff), true);
      assert.equal(await service.addBusinessStaff(owner, firstOrg, owner), false);
      assert.equal(await prisma.member.count({ where: { organizationId: firstOrg, userId: staff } }), 1);
      assert.deepEqual((await service.listBusinesses(owner)).map((business) => business.id).sort(), [firstOrg, secondOrg].sort());
      assert.deepEqual((await service.listBusinesses(staff)).map((business) => business.id), [firstOrg]);
      assert.equal((await service.getBusiness(staff, firstOrg))?.role, "member");
      assert.equal(await service.getBusiness(staff, secondOrg), null);
      assert.equal(await service.getBusiness(staff, foreignOrg), null);
      assert.equal(await service.getBusiness(admin, firstOrg), null);
      assert.equal(await service.addBusinessStaff(staff, firstOrg, otherOwner), false);
      assert.equal(await service.addBusinessStaff(owner, foreignOrg, staff), false);
      assert.equal(await service.addBusinessStaff(owner, firstOrg, unverified), false);
      assert.equal(await service.listBusinessStaff(staff, firstOrg), null);
      assert.equal(await service.listBusinessStaff(owner, foreignOrg), null);
      const staffList = await service.listBusinessStaff(owner, firstOrg);
      assert.ok(staffList);
      assert.ok(staffList.every((entry) => Object.keys(entry).sort().join() === "id,role,userId"));
      const serialized = JSON.stringify({ applications: await service.listAdminApplications(admin), business: await service.getBusiness(owner, firstOrg), staffList });
      for (const secret of ["Private Legal Name", "@example.test", privateDraft.title, privateDraft.description, ownerProfile.username]) assert.equal(serialized.includes(secret), false);
      assert.equal(await drafts.getDraft(adminProfile.id, privateDraft.id), null);
    });

    await suite.test("staff cannot remove owners or members in another organization, and removal revokes active-organization access", async () => {
      const staffMember = await prisma.member.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: firstOrg, userId: staff } } });
      const ownerMember = await prisma.member.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: firstOrg, userId: owner } } });
      assert.equal(await service.removeBusinessStaff(staff, firstOrg, ownerMember.id), false);
      assert.equal(await service.removeBusinessStaff(owner, firstOrg, ownerMember.id), false);
      assert.equal(await service.removeBusinessStaff(owner, secondOrg, staffMember.id), false);
      await prisma.session.create({ data: { id: randomUUID(), userId: staff, token: randomUUID(), expiresAt: new Date(Date.now() + 60_000), activeOrganizationId: firstOrg } });
      assert.equal(await service.removeBusinessStaff(owner, firstOrg, staffMember.id), true);
      assert.equal(await service.getBusiness(staff, firstOrg), null);
      assert.deepEqual(await service.listBusinesses(staff), []);
      assert.equal(await service.addBusinessStaff(staff, firstOrg, otherOwner), false);
      assert.equal(await service.removeBusinessStaff(owner, firstOrg, staffMember.id), false);
    });

    await suite.test("malformed remote identifiers cannot become Prisma operators or bulk mutations", async () => {
      const before = await prisma.member.findMany({ where: { organizationId: { in: organizationIds } }, orderBy: { id: "asc" } });
      for (const malformed of [undefined, null, {}, { not: "" }, { in: organizationIds }, [firstOrg], "", " "]) {
        const id = malformed as string;
        assert.equal(await service.getBusiness(owner, id), null);
        assert.equal(await service.addBusinessStaff(owner, id, staff), false);
        assert.equal(await service.addBusinessStaff(owner, firstOrg, id), false);
        assert.equal(await service.removeBusinessStaff(owner, firstOrg, id), false);
        assert.equal((await service.reviewBusinessApplication(admin, id, "approve")).ok, false);
      }
      assert.deepEqual(await prisma.member.findMany({ where: { organizationId: { in: organizationIds } }, orderBy: { id: "asc" } }), before);
    });

    await suite.test("declines are idempotent, competing reviews have one terminal winner, and admin removal applies immediately", async () => {
      const pending = await service.submitBusinessApplication(owner, { businessName: "Declined Venue", businessType: "HOTEL_VENUE" });
      assert.ok(pending.ok);
      assert.equal((await service.reviewBusinessApplication(admin, pending.application.id, "decline")).ok, true);
      assert.equal((await service.reviewBusinessApplication(admin, pending.application.id, "decline")).ok, true);
      assert.equal((await service.reviewBusinessApplication(admin, pending.application.id, "approve")).ok, false);
      const racing = await service.submitBusinessApplication(owner, { businessName: "Competing Review", businessType: "HOTEL_VENUE" });
      assert.ok(racing.ok);
      const results = await Promise.all([service.reviewBusinessApplication(admin, racing.application.id, "approve"), service.reviewBusinessApplication(admin, racing.application.id, "decline")]);
      assert.equal(results.filter((result) => result.ok).length, 1);
      const final = await prisma.businessApplication.findUniqueOrThrow({ where: { id: racing.application.id } });
      if (final.organizationId) organizationIds.push(final.organizationId);
      assert.ok(final.status === "APPROVED" || final.status === "DECLINED");
      await prisma.user.update({ where: { id: admin }, data: { role: "user" } });
      assert.equal(await service.isPlatformAdmin(admin), false);
      assert.deepEqual(await service.listAdminApplications(admin), []);
      assert.equal((await service.reviewBusinessApplication(admin, application.id, "approve")).ok, false);
      assert.equal((await prisma.invitationDraft.findUniqueOrThrow({ where: { id: privateDraft.id } })).description, privateDraft.description);
    });
  } finally {
    await prisma.businessApplication.deleteMany({ where: { applicantId: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
