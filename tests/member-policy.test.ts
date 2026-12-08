import assert from "node:assert/strict";
import test from "node:test";
import {
  createMemberAccess,
  isValidUsername,
  publicMember,
  publicMemberSelect,
  signedInUserFromSession,
  usernameKey,
} from "../lib/member-policy";

class Redirect extends Error {
  constructor(readonly destination: string) {
    super(destination);
  }
}

function redirect(destination: string): never {
  throw new Redirect(destination);
}

test("username validation accepts only 3–24 ASCII letters, digits and underscores", () => {
  for (const valid of ["RiverMoon", "rivermoon", "A_3", "a".repeat(24)]) {
    assert.equal(isValidUsername(valid), true, valid);
  }
  for (const invalid of ["ab", "a".repeat(25), " RiverMoon", "RiverMoon ", "river-moon", "rivérmoon", "moon\n", "", null, new File([], "username")]) {
    assert.equal(isValidUsername(invalid), false, String(invalid));
  }
  assert.equal(usernameKey("RiverMoon"), usernameKey("rivermoon"));
});

test("only a verified authentication identity is allowed into onboarding", () => {
  assert.equal(signedInUserFromSession(null), null);
  assert.equal(signedInUserFromSession({ user: { id: "unverified", emailVerified: false } }), null);
  const session = {
    user: { id: "private-user-id", emailVerified: true, name: "Private Name", email: "private@example.test", image: "https://example.test/private.jpg" },
    session: { token: "private-token" },
  };
  assert.deepEqual(signedInUserFromSession(session), { userId: "private-user-id" });
});

test("a guest cannot access member data or bypass a server guard", async () => {
  let profileReads = 0;
  const access = createMemberAccess({
    readIdentity: async () => null,
    readProfile: async () => { profileReads++; return null; },
    redirect,
  });
  await assert.rejects(access.requireMember(), (error: unknown) => error instanceof Redirect && error.destination === "/sign-in");
  await assert.rejects(access.requireSignedIn(), (error: unknown) => error instanceof Redirect && error.destination === "/sign-in");
  assert.equal(profileReads, 0);
});

test("a signed-in member without a username must complete onboarding", async () => {
  const access = createMemberAccess({
    readIdentity: async () => ({ userId: "member-without-profile" }),
    readProfile: async (userId) => { assert.equal(userId, "member-without-profile"); return null; },
    redirect,
  });
  assert.deepEqual(await access.requireSignedIn(), { userId: "member-without-profile" });
  await assert.rejects(access.requireMember(), (error: unknown) => error instanceof Redirect && error.destination === "/onboarding/username");
});

test("completed onboarding returns only the explicit public identity fields", async () => {
  const privateProfile = {
    id: "profile-id",
    username: "RiverMoon",
    usernameKey: "rivermoon",
    userId: "private-user-id",
    user: { email: "private@example.test", name: "Private Name", image: "https://example.test/photo.jpg" },
    session: { token: "private-token" },
  };
  const access = createMemberAccess({
    readIdentity: async () => ({ userId: "private-user-id" }),
    readProfile: async () => privateProfile,
    redirect,
  });
  const result = await access.requireMember();
  assert.deepEqual(result, { id: "profile-id", username: "RiverMoon" });
  assert.deepEqual(publicMember(privateProfile), result);
  assert.deepEqual(publicMemberSelect, { id: true, username: true });
  assert.equal(JSON.stringify(result).includes("private"), false);
});
