import assert from "node:assert/strict";
import test from "node:test";
import { isInterestDecision, isPublicationRevision, validateShareConfirmation } from "../lib/invitations/sharing-validation";

test("sharing requires an explicit confirmation of a valid preview revision", () => {
  const revision = "f".repeat(64);
  assert.deepEqual(validateShareConfirmation({ revision, confirm: "yes" }), { ok: true, revision });
  for (const confirm of [undefined, null, "", "on", true, {}, new File([], "yes")]) {
    assert.equal(validateShareConfirmation({ revision, confirm }).ok, false);
  }
  for (const value of [undefined, null, {}, [revision], revision.toUpperCase(), "f".repeat(63), "f".repeat(65), "z".repeat(64), "<script>"]) {
    assert.equal(isPublicationRevision(value), false);
    assert.equal(validateShareConfirmation({ revision: value, confirm: "yes" }).ok, false);
  }
});

test("decision inputs accept only the two supported actions", () => {
  assert.equal(isInterestDecision("accept"), true);
  assert.equal(isInterestDecision("decline"), true);
  for (const value of ["ACCEPTED", "PENDING", "withdraw", {}, null, undefined, ["accept"]]) assert.equal(isInterestDecision(value), false);
});
