import assert from "node:assert/strict";
import test from "node:test";
import { createEligibleMemberAccess, createMemberAccess } from "../lib/member-policy";

class Redirect extends Error {
  constructor(readonly destination: string) { super(destination); }
}
const redirect = (path: string): never => { throw new Redirect(path); };
const redirectedTo = (path: string) => (error: unknown) => error instanceof Redirect && error.destination === path;

test("protected page and action boundary rejects guests, missing usernames and unverified members", async () => {
  for (const scenario of ["guest", "username", "age"] as const) {
    let protectedMutation = 0;
    let ageChecks = 0;
    const access = createEligibleMemberAccess({
      readIdentity: async () => scenario === "guest" ? null : { userId: "private-id" },
      readProfile: async () => scenario === "username" ? null : { id: "profile", username: "RiverMoon" },
      isEligible: async () => { ageChecks++; return false; },
      redirect,
    });
    const destination = scenario === "guest" ? "/sign-in" : scenario === "username" ? "/onboarding/username" : "/onboarding/age-verification";
    await assert.rejects(access.requireEligibleMember(), redirectedTo(destination));
    const serverAction = async () => {
      await access.requireEligibleMember();
      protectedMutation++;
    };
    await assert.rejects(serverAction(), redirectedTo(destination));
    assert.equal(protectedMutation, 0);
    if (scenario !== "age") assert.equal(ageChecks, 0);
  }
});

test("age onboarding remains reachable with only a username while eligibility exposes only public identity", async () => {
  const privateProfile = {
    id: "profile-id", username: "RiverMoon", userId: "private-id",
    email: "private@example.test", name: "Private", image: "https://example.test/private.png",
  };
  const dependencies = {
    readIdentity: async () => ({ userId: "private-id" }),
    readProfile: async () => privateProfile,
    redirect,
  };
  const onboarding = createMemberAccess(dependencies);
  assert.deepEqual(await onboarding.requireMember(), { id: "profile-id", username: "RiverMoon" });
  const protectedAccess = createEligibleMemberAccess({ ...dependencies, isEligible: async () => true });
  assert.deepEqual(await protectedAccess.requireEligibleMember(), {
    member: { id: "profile-id", username: "RiverMoon" }, ageStatus: "verified",
  });
});
