import assert from "node:assert/strict";
import test from "node:test";
import { pruneDiscoveryConsent } from "../components/profiles/discovery-consent";
import type { ProfileEditorDetails } from "../components/profiles/profile-optional-sections";

function listedProfile(): ProfileEditorDetails {
  return {
    aboutMe: "Private introduction", generalArea: "Surrey", pronouns: "", hereFor: ["conversation"], howToStart: ["coffee_or_drink"],
    details: { gender: { choices: ["man"], selfDescription: "" }, ethnicity: "Black", eyeColour: "blue", penisGirth: "thick" },
    sharedFields: ["gender", "ethnicity", "eyeColour", "penisGirth", "hereFor", "howToStart"],
    discoverable: true, discoveryFields: ["gender", "ethnicity", "eyeColour", "penisGirth", "hereFor", "howToStart"],
    interests: [
      { interestId: "social_meetups", role: null, experience: "enjoy", guide: true, shared: true, discovery: true },
      { interestId: "watersports", role: "giving", experience: "curious", guide: false, shared: true, discovery: true },
    ],
  };
}

test("turning listing off revokes every search permission without changing values or visibility, and re-enabling restores none", () => {
  const original = listedProfile();
  const before = structuredClone(original);
  const off = pruneDiscoveryConsent({ ...original, discoverable: false });
  assert.deepEqual(off.discoveryFields, []);
  assert.ok(off.interests.every((interest) => !interest.discovery));
  assert.deepEqual(off.details, original.details);
  assert.deepEqual(off.sharedFields, original.sharedFields);
  assert.deepEqual(off.interests, original.interests.map((interest) => ({ ...interest, discovery: false })));
  const on = pruneDiscoveryConsent({ ...off, discoverable: true });
  assert.deepEqual(on.discoveryFields, []);
  assert.ok(on.interests.every((interest) => !interest.discovery));
  assert.deepEqual(original, before, "revoking consent must not mutate the saved initial form values");
});

test("making a detail private or empty immediately revokes only its search consent and later text cannot restore it", () => {
  const profile = listedProfile();
  const privateGender = pruneDiscoveryConsent({ ...profile, sharedFields: profile.sharedFields.filter((key) => key !== "gender") });
  assert.ok(!privateGender.discoveryFields.includes("gender"));
  assert.ok(privateGender.discoveryFields.includes("ethnicity"));
  const cleared = pruneDiscoveryConsent({ ...privateGender, details: { ...privateGender.details, ethnicity: "  ", eyeColour: "" } });
  assert.ok(!cleared.discoveryFields.includes("ethnicity"));
  assert.ok(!cleared.discoveryFields.includes("eyeColour"));
  const refilled = pruneDiscoveryConsent({ ...cleared, details: { ...cleared.details, ethnicity: "Black", eyeColour: "blue" }, sharedFields: profile.sharedFields });
  assert.ok(!refilled.discoveryFields.includes("gender"));
  assert.ok(!refilled.discoveryFields.includes("ethnicity"));
  assert.ok(!refilled.discoveryFields.includes("eyeColour"));
  assert.ok(refilled.discoveryFields.includes("penisGirth"));
});

test("unrelated edits preserve saved permissions while private interests and unsupported fields cannot be searchable", () => {
  const profile = listedProfile();
  const edited = pruneDiscoveryConsent({ ...profile, aboutMe: "An unrelated updated introduction" });
  assert.deepEqual(edited.discoveryFields, profile.discoveryFields);
  assert.deepEqual(edited.interests, profile.interests);
  const privateInterest = pruneDiscoveryConsent({ ...edited, discoveryFields: [...edited.discoveryFields, "aboutMe"], interests: edited.interests.map((interest) => interest.interestId === "watersports" ? { ...interest, shared: false } : interest) });
  assert.ok(!privateInterest.discoveryFields.includes("aboutMe"));
  assert.equal(privateInterest.interests.find((interest) => interest.interestId === "watersports")?.discovery, false);
  assert.equal(privateInterest.interests.find((interest) => interest.interestId === "social_meetups")?.discovery, true);
  const reshared = pruneDiscoveryConsent({ ...privateInterest, interests: privateInterest.interests.map((interest) => ({ ...interest, shared: true })) });
  assert.equal(reshared.interests.find((interest) => interest.interestId === "watersports")?.discovery, false);
});
