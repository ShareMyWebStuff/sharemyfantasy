import assert from "node:assert/strict";
import test from "node:test";
import { publicMember, publicMemberSelect, signedInUserFromSession } from "../lib/member-policy";

test("owner-only profile details cannot widen shared member or authentication identity DTOs", () => {
  const profile = {
    id: "member-profile", username: "ChosenUsername", userId: "private-user",
    aboutMe: "Private personal introduction", generalArea: "Private general area", pronouns: "Private pronouns",
    hereFor: ["private-choice"], howToStart: ["private-choice"],
    user: { email: "private@example.test", role: "admin" },
    invitationDrafts: [{ description: "Private draft" }],
  };
  assert.deepEqual(publicMemberSelect, { id: true, username: true });
  assert.deepEqual(publicMember(profile), { id: "member-profile", username: "ChosenUsername" });
  const session = {
    user: { id: "private-user", emailVerified: true, role: "admin", email: "private@example.test", memberProfile: profile },
  };
  assert.deepEqual(signedInUserFromSession(session), { userId: "private-user" });
});
