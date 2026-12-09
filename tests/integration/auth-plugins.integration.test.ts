import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { createAppAuth } from "../../lib/auth-options";
import { grantAdminToVerifiedUser } from "../../lib/admin-grant";
import { getPrisma } from "../../lib/prisma";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

test("Admin and Organization plugins cannot bypass application approval or privilege boundaries", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);
  const prisma = getPrisma();
  const suffix = randomUUID();
  const origin = "http://localhost:3000";
  const codes = new Map<string, string>();
  const emails: string[] = [];
  const rateKeys: string[] = [];
  let counter = 0;
  const auth = createAppAuth({
    prisma,
    environment: { baseURL: origin, secret: randomBytes(32).toString("hex"), railway: true },
    async sendCode(email, code) { codes.set(email, code); },
  });

  async function request(path: string, body?: object, cookie?: string) {
    const ip = `198.19.${Math.floor(counter / 250)}.${counter++ % 250 + 1}`;
    rateKeys.push(`${ip}|${path.split("?")[0]}`);
    return auth.handler(new Request(`${origin}/api/auth${path}`, {
      method: body ? "POST" : "GET",
      headers: { origin, "content-type": "application/json", "x-real-ip": ip, ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
  }

  async function signIn(label: string) {
    const email = `plugin-${suffix}-${label}@example.test`;
    emails.push(email);
    assert.equal((await request("/email-otp/send-verification-otp", { email, type: "sign-in" })).status, 200);
    const response = await request("/sign-in/email-otp", { email, otp: codes.get(email) });
    assert.equal(response.status, 200);
    const result = await response.json() as { user: { id: string } };
    const cookie = response.headers.getSetCookie().map((entry) => entry.split(";")[0]).join("; ");
    return { id: result.user.id, email, cookie };
  }

  const ordinary = await signIn("ordinary");
  const operator = await signIn("operator");
  let organizationId: string | undefined;
  try {
    await suite.test("new email-code users default to ordinary access and only an existing verified ID can be granted Admin", async () => {
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: ordinary.id } })).role, "user");
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: operator.id } })).role, "user");
      await grantAdminToVerifiedUser(prisma, operator.id);
      await grantAdminToVerifiedUser(prisma, operator.id);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: operator.id } })).role, "admin");
      await assert.rejects(grantAdminToVerifiedUser(prisma, "missing-user-id"));
      await assert.rejects(grantAdminToVerifiedUser(prisma, ordinary.email));
      await prisma.user.update({ where: { id: ordinary.id }, data: { emailVerified: false } });
      await assert.rejects(grantAdminToVerifiedUser(prisma, ordinary.id));
      await prisma.user.update({ where: { id: ordinary.id }, data: { emailVerified: true, banned: true } });
      await assert.rejects(grantAdminToVerifiedUser(prisma, ordinary.id));
      await prisma.user.update({ where: { id: ordinary.id }, data: { banned: false } });
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: ordinary.id } })).role, "user");
    });

    await suite.test("public OTP and profile requests cannot supply privileged fields", async () => {
      const email = `plugin-${suffix}-injected@example.test`;
      emails.push(email);
      assert.equal((await request("/email-otp/send-verification-otp", { email, type: "sign-in" })).status, 200);
      for (const injected of [{ role: "admin" }, { banned: false }, { activeOrganizationId: "arbitrary" }]) {
        assert.equal((await request("/sign-in/email-otp", { email, otp: codes.get(email), ...injected })).status, 400);
        assert.equal(await prisma.user.count({ where: { email } }), 0);
      }
      const response = await request("/sign-in/email-otp", { email, otp: codes.get(email) });
      assert.equal(response.status, 200);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { email } })).role, "user");
      assert.equal((await request("/update-user", { role: "admin" }, ordinary.cookie)).status, 400);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: ordinary.id } })).role, "user");
    });

    await suite.test("ordinary users and Admins cannot invoke generic user administration, role grants or impersonation", async () => {
      for (const actor of [ordinary, operator]) {
        for (const [path, body] of [
          ["/admin/set-role", { userId: ordinary.id, role: "admin" }],
          ["/admin/impersonate-user", { userId: ordinary.id }],
          ["/admin/remove-user", { userId: ordinary.id }],
          ["/admin/create-user", { email: `forbidden-${suffix}@example.test`, name: "Forbidden", password: "not-a-real-password" }],
        ] as const) assert.equal((await request(path, body, actor.cookie)).status, 403, path);
        assert.equal((await request("/admin/list-users", undefined, actor.cookie)).status, 403);
      }
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: ordinary.id } })).role, "user");
      assert.equal(await prisma.session.count({ where: { impersonatedBy: { not: null } } }), 0);
    });

    await suite.test("organization creation is approval-only over HTTP and the plugin's server-only userId path", async () => {
      const slug = `forbidden-${suffix}`;
      for (const actor of [undefined, ordinary, operator]) {
        const response = await request("/organization/create", { name: "Unapproved", slug, userId: ordinary.id }, actor?.cookie);
        assert.equal(response.status, 403);
      }
      await assert.rejects(auth.api.createOrganization({ body: { name: "Unapproved", slug, userId: ordinary.id } }));
      assert.equal(await prisma.organization.count({ where: { slug } }), 0);
    });

    await suite.test("HTTP staff, owner and private directory APIs cannot bypass scoped application handlers", async () => {
      const organization = await prisma.organization.create({ data: { name: "Private business", slug: `private-${suffix}` } });
      organizationId = organization.id;
      const owner = await prisma.member.create({ data: { organizationId, userId: operator.id, role: "owner" } });
      const staff = await prisma.member.create({ data: { organizationId, userId: ordinary.id, role: "member" } });
      for (const actor of [ordinary, operator]) {
        assert.equal((await request(`/organization/get-full-organization?organizationId=${organizationId}`, undefined, actor.cookie)).status, 403);
        assert.equal((await request("/organization/update-member-role", { organizationId, memberId: staff.id, role: "owner" }, actor.cookie)).status, 403);
        assert.equal((await request("/organization/remove-member", { organizationId, memberIdOrEmail: owner.id }, actor.cookie)).status, 403);
        // addMember is server-only in installed Better Auth; a guessed HTTP
        // path must never expose its powerful userId/role arguments either.
        assert.notEqual((await request("/organization/add-member", { organizationId, userId: ordinary.id, role: "owner" }, actor.cookie)).status, 200);
      }
      await assert.rejects(auth.api.addMember({ body: { organizationId, userId: operator.id, role: "owner" } }));
      assert.equal((await prisma.member.findUniqueOrThrow({ where: { id: staff.id } })).role, "member");
      assert.equal(await prisma.member.count({ where: { organizationId } }), 2);
    });
  } finally {
    if (organizationId) await prisma.organization.delete({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.verification.deleteMany({ where: { identifier: { in: emails.map((email) => `sign-in-otp-${email}`) } } });
    await prisma.rateLimit.deleteMany({ where: { key: { in: rateKeys } } });
    await prisma.$disconnect();
  }
});
