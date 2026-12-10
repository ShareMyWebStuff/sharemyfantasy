import assert from "node:assert/strict";
import test from "node:test";
import { readProfileDetailsForm, validateProfileDetails } from "../lib/profiles/details-validation";
import { INTEREST_CATALOG, PROFILE_DETAILS } from "../lib/profiles/catalog";

const base = { aboutMe: "", generalArea: "", pronouns: "", hereFor: [], howToStart: [] };

test("optional disclosures default private without inferring identity, anatomy, interests or discovery", () => {
  const checked = validateProfileDetails({ ...base, pronouns: "she/her", aboutMe: "I enjoy meeting people." });
  assert.deepEqual(checked, { ok: true, value: { ...base, pronouns: "she/her", aboutMe: "I enjoy meeting people.", details: {}, sharedFields: [], interests: [], discoverable: false, discoveryFields: [] } });
  const independent = validateProfileDetails({ ...base, details: { gender: { choices: ["woman"], selfDescription: "" }, penisGirth: "A self-described detail" } });
  assert.ok(independent.ok);
  assert.equal(independent.value.details.penisGirth, "A self-described detail");
  assert.deepEqual(independent.value.sharedFields, []);
});

test("multiple identity choices and self-descriptions validate independently and empty saved values lose sharing", () => {
  const checked = validateProfileDetails({ ...base, aboutMe: "  Introduction  ", details: {
    gender: { choices: ["non_binary", "woman", "woman"], selfDescription: " My own words " },
    identityDescriptors: { choices: ["trans"], selfDescription: "" },
    sexualOrientation: { choices: ["queer", "asexual"], selfDescription: "" },
    anatomy: "", height: "175 cm",
  }, sharedFields: ["aboutMe", "gender", "height", "anatomy", "pronouns"] });
  assert.ok(checked.ok);
  assert.deepEqual(checked.value.details.gender, { choices: ["non_binary", "woman"], selfDescription: "My own words" });
  assert.deepEqual(checked.value.sharedFields, ["aboutMe", "gender", "height"]);
  assert.equal("anatomy" in checked.value.details, false);
  for (const details of [
    { gender: { choices: ["unknown"], selfDescription: "" } }, { gender: { choices: [], selfDescription: "x".repeat(81) } },
    { gender: { choices: [], selfDescription: "", inferred: true } }, { anatomy: { value: "object" } },
    { penisGirth: "x".repeat(81) }, { intimateCharacteristics: "x".repeat(201) }, { ethnicity: "bad\0value" },
    { unknown: "not an editable field" },
  ]) assert.equal(validateProfileDetails({ ...base, details }).ok, false);
  assert.equal(validateProfileDetails({ ...base, sharedFields: ["unknown"] }).ok, false);
  assert.ok(validateProfileDetails({ ...base, details: {}, sharedFields: [], interests: [] }).ok);
});

test("interest role and experience remain contextual while guidance is a separate optional choice", () => {
  const selected = validateProfileDetails({ ...base, interests: [
    { interestId: "social_meetups", guide: true, shared: true },
    { interestId: "bdsm", role: "switch", experience: "enjoy" },
    { interestId: "watersports", role: "giving", experience: "curious", guide: false, shared: false },
  ] });
  assert.ok(selected.ok);
  assert.deepEqual(selected.value.interests[0], { interestId: "social_meetups", role: null, experience: null, guide: true, shared: true, discovery: false });
  assert.equal(selected.value.interests[1].guide, false, "Enjoy it does not volunteer the member to guide anyone");
  assert.equal(selected.value.interests[2].shared, false);
  assert.equal(selected.value.details.gender, undefined);
  for (const role of ["giving", "receiving", "both"]) assert.ok(validateProfileDetails({ ...base, interests: [{ interestId: "watersports", role }] }).ok);
  for (const role of ["dominant", "submissive", "switch"]) assert.ok(validateProfileDetails({ ...base, interests: [{ interestId: "bdsm", role }] }).ok);
  for (const interests of [
    [{ interestId: "social_meetups", role: "giving" }], [{ interestId: "bdsm", role: "receiving" }],
    [{ interestId: "watersports", role: "dominant" }], [{ interestId: "role_play", role: "switch" }],
    [{ interestId: "unknown" }], [{ interestId: "bdsm", experience: "expert" }],
    [{ interestId: "bdsm", guide: "yes" }], [{ interestId: "bdsm", discovery: "yes" }],
    [{ interestId: "bdsm" }, { interestId: "bdsm" }],
  ]) assert.equal(validateProfileDetails({ ...base, interests }).ok, false);
  assert.equal(INTEREST_CATALOG.length, 4);
});

test("native form parsing preserves multiline limits and rejects malformed disclosure payloads", async () => {
  const form = new FormData();
  const aboutMe = "a\n".repeat(249) + "bc";
  form.set("aboutMe", aboutMe);
  form.set("details", JSON.stringify({ anatomy: " Plain\r\ntext " }));
  form.set("sharedFields", JSON.stringify(["aboutMe"]));
  form.set("interests", "[]");
  form.set("memberId", "someone-else");
  form.set("discoverable", "false");
  form.set("discoveryFields", "[]");
  const transported = await new Request("http://localhost/synthetic", { method: "POST", body: form }).formData();
  const parsed = readProfileDetailsForm(transported);
  assert.ok(parsed.ok);
  assert.equal(parsed.value.aboutMe, aboutMe);
  assert.equal(parsed.value.details.anatomy, "Plain\ntext");
  assert.equal("memberId" in parsed.value, false);
  assert.equal(parsed.value.discoverable, false);
  assert.deepEqual(parsed.value.discoveryFields, []);
  assert.deepEqual(Object.keys(parsed.value).sort(), ["aboutMe", "details", "discoverable", "discoveryFields", "generalArea", "hereFor", "howToStart", "interests", "pronouns", "sharedFields"]);
  form.set("details", "not JSON");
  assert.equal(readProfileDetailsForm(form).ok, false);
  form.delete("details");
  assert.equal(readProfileDetailsForm(form).ok, false, "an outdated editor must not clear hidden extended details");
  assert.equal(new Set(PROFILE_DETAILS.map(({ key }) => key)).size, PROFILE_DETAILS.length);
});
