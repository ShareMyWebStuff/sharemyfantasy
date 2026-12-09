import assert from "node:assert/strict";
import test from "node:test";
import { createBusinessAccess } from "../lib/business/access-policy";
import { businessNameKey, isPlatformAdminRole, validBusinessId, validateBusinessApplication } from "../lib/business/validation";
import { createEligibleMemberAccess } from "../lib/member-policy";

test("business applications normalize display names and retry keys without accepting privileged fields", () => {
  const submitted = { businessName: "  Ｒiver   House  ", businessType: "HOTEL_VENUE", role: "admin", applicantId: "foreign", organizationId: "foreign" };
  assert.deepEqual(validateBusinessApplication(submitted), {
    ok: true, value: { businessName: "River House", businessType: "HOTEL_VENUE" },
  });
  assert.equal(businessNameKey("  ＲIVER   House "), businessNameKey("river house"));
  assert.equal(businessNameKey("İ".repeat(120)).length, 240);
  for (const businessType of ["HOTEL_VENUE", "HOLIDAY_PROVIDER", "EVENT_ORGANISER"]) {
    assert.equal(validateBusinessApplication({ businessName: "Venue", businessType }).ok, true);
  }
  for (const businessName of ["", " ", "x".repeat(121), "A\0B", { contains: "Venue" }, new File([], "name")]) {
    assert.equal(validateBusinessApplication({ businessName, businessType: "HOTEL_VENUE" }).ok, false);
  }
  for (const businessType of ["admin", "owner", "hotel", null, { in: ["HOTEL_VENUE"] }]) {
    assert.equal(validateBusinessApplication({ businessName: "Venue", businessType }).ok, false);
  }
});

test("IDs and platform admin roles are runtime checked independently of organization ownership", () => {
  assert.equal(validBusinessId("immutable-user-id"), true);
  for (const value of [null, undefined, {}, { not: "" }, ["id"], "", " ", "id\0", "x".repeat(129)]) assert.equal(validBusinessId(value), false);
  assert.equal(isPlatformAdminRole("admin"), true);
  for (const value of ["user", "owner", "member", "superadmin", "Admin", "user,admin", null, ["admin"]]) assert.equal(isPlatformAdminRole(value), false);
});

test("business guards require verified identity and use fixed local sign-in destinations", async () => {
  const redirected = (path: string): never => { throw new Error(path); };
  let reads = 0;
  const access = createBusinessAccess({
    readIdentity: async () => null,
    isPlatformAdmin: async () => { reads++; return false; },
    getBusiness: async () => { reads++; return null; },
    redirect: redirected, notFound: () => { throw new Error("404"); },
  });
  await assert.rejects(access.requireBusinessUser(), /next=%2Fbusiness/);
  await assert.rejects(access.requirePlatformAdmin(), /next=%2Fadmin/);
  await assert.rejects(access.requireBusinessUser("https://foreign.example"), /next=%2Fbusiness/);
  assert.equal(reads, 0);
});

test("business and admin guards recheck authorization on every call and never require dating onboarding", async () => {
  let admin = false;
  let member = true;
  const access = createBusinessAccess({
    readIdentity: async () => ({ userId: "verified-contact-without-dating-profile" }),
    isPlatformAdmin: async (id) => { assert.equal(id, "verified-contact-without-dating-profile"); return admin; },
    getBusiness: async (id, org) => member && org === "own-business" ? { id: org, name: "Venue", role: "member" } : null,
    redirect: () => { throw new Error("unexpected redirect"); }, notFound: () => { throw new Error("404"); },
  });
  assert.deepEqual(await access.requireBusinessUser(), { userId: "verified-contact-without-dating-profile" });
  await assert.rejects(access.requirePlatformAdmin(), /404/);
  admin = true;
  assert.equal((await access.requirePlatformAdmin()).userId, "verified-contact-without-dating-profile");
  admin = false;
  await assert.rejects(access.requirePlatformAdmin(), /404/);
  assert.equal((await access.requireBusinessMember("own-business")).business.role, "member");
  await assert.rejects(access.requireBusinessMember("foreign-business"), /404/);
  member = false;
  await assert.rejects(access.requireBusinessMember("own-business"), /404/);
});

test("platform and business privileges do not skip the independent dating age gate", async () => {
  for (const userId of ["platform-admin", "business-owner", "business-staff"]) {
    const guard = createEligibleMemberAccess({
      readIdentity: async () => ({ userId }), readProfile: async () => ({ id: `${userId}-profile`, username: "PrivateMember" }),
      isEligible: async () => false, redirect: (path) => { throw new Error(path); },
    });
    await assert.rejects(guard.requireEligibleMember(), /\/onboarding\/age-verification/);
  }
});
