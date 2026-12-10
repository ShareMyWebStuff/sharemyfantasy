import assert from "node:assert/strict";
import test from "node:test";
import { discoveryCriterionLabel, suggestDiscoveryInterests, validateDiscoverySearch } from "../lib/discovery/validation";

test("Discover validates combined filters without weakening required criteria or changing original wording", () => {
  const criteria = [
    { kind: "field", field: "gender", value: "man", priority: "required" },
    { kind: "field", field: "identityDescriptors", value: "trans", priority: "required" },
    { kind: "field", field: "ethnicity", value: "  Black  ", priority: "required" },
    { kind: "field", field: "eyeColour", value: "BLUE", priority: "preferred" },
    { kind: "field", field: "penisGirth", value: "thick", priority: "required" },
  ];
  const checked = validateDiscoverySearch({ criteria, page: 2 });
  assert.ok(checked.ok);
  assert.equal(checked.value.page, 2);
  assert.deepEqual(checked.value.criteria[2], { ...criteria[2], value: "Black" });
  assert.deepEqual(checked.value.criteria[3], criteria[3]);
  assert.match(discoveryCriterionLabel(checked.value.criteria[0]), /Gender: Man/);
  assert.deepEqual(validateDiscoverySearch({}), { ok: true, value: { criteria: [], page: 1 } });
});

test("invalid, unknown, duplicate or oversized Discover criteria reject the whole search", () => {
  const valid = { kind: "field", field: "gender", value: "man", priority: "required" };
  for (const input of [
    null, [], { memberId: "other", criteria: [] }, { criteria: "gender=man" }, { criteria: null }, { page: null }, { page: 0 }, { page: 1.5 }, { page: "2" }, { page: 10001 },
    { criteria: [{ ...valid, field: "aboutMe" }] }, { criteria: [{ ...valid, field: "generalArea" }] },
    { criteria: [{ ...valid, value: "unknown" }] }, { criteria: [{ ...valid, priority: "ignore" }] },
    { criteria: [{ ...valid, discovery: true }] }, { criteria: [valid, { ...valid, priority: "preferred" }] },
    { criteria: [{ kind: "field", field: "ethnicity", value: " ", priority: "required" }] },
    { criteria: [{ kind: "field", field: "eyeColour", value: "x".repeat(41), priority: "required" }] },
    { criteria: [{ kind: "field", field: "penisGirth", value: "bad\0value", priority: "required" }] },
    { criteria: Array.from({ length: 33 }, () => valid) },
  ]) assert.equal(validateDiscoverySearch(input).ok, false);
});

test("interest filters keep role, enjoyment and guidance on one known interest", () => {
  const interest = { kind: "interest", interestId: "watersports", role: "giving", experience: "enjoy", guide: true, priority: "required" };
  const checked = validateDiscoverySearch({ criteria: [interest] });
  assert.ok(checked.ok);
  assert.deepEqual(checked.value.criteria, [interest]);
  assert.match(discoveryCriterionLabel(checked.value.criteria[0]), /Watersports · Giving · Enjoy it · Happy to guide/);
  const optional = validateDiscoverySearch({ criteria: [{ kind: "interest", interestId: "social_meetups", priority: "preferred" }] });
  assert.ok(optional.ok);
  assert.deepEqual(optional.value.criteria[0], { kind: "interest", interestId: "social_meetups", role: null, experience: null, guide: null, priority: "preferred" });
  for (const invalid of [
    { ...interest, role: "dominant" }, { ...interest, experience: "expert" }, { ...interest, guide: "yes" },
    { ...interest, interestId: "unknown" }, { ...interest, interestId: "social_meetups" }, { ...interest, selfDescription: "scan this" },
  ]) assert.equal(validateDiscoverySearch({ criteria: [invalid] }).ok, false);
  assert.equal(validateDiscoverySearch({ criteria: [interest, { ...interest, priority: "preferred" }] }).ok, false);
});

test("interest aliases suggest only fixed catalogue entries without searching member text", () => {
  for (const term of ["pee play", " PEE  PLAY ", "golden showers", "golden", "watersports"]) {
    assert.deepEqual(suggestDiscoveryInterests(term).map((interest) => interest.id), ["watersports"]);
  }
  assert.deepEqual(suggestDiscoveryInterests(""), []);
  assert.deepEqual(suggestDiscoveryInterests("a private member introduction"), []);
});
