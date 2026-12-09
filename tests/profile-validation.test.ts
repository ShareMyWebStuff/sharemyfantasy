import assert from "node:assert/strict";
import test from "node:test";
import {
  ABOUT_ME_LIMIT, GENERAL_AREA_LIMIT, PRONOUNS_LIMIT, HERE_FOR_LIMIT, HOW_TO_START_LIMIT,
  HERE_FOR_OPTIONS, HOW_TO_START_OPTIONS, validateProfile, type ProfileInput,
} from "../lib/profiles/validation";

const empty = { aboutMe: "", generalArea: "", pronouns: "", hereFor: [], howToStart: [] };

test("all profile details are optional and blank or missing values clear an earlier profile", () => {
  assert.deepEqual(validateProfile(empty), { ok: true, value: empty });
  assert.deepEqual(validateProfile({ aboutMe: null, generalArea: undefined, pronouns: "   ", hereFor: undefined, howToStart: null }), { ok: true, value: empty });
});

test("profile validation trims only outer text and preserves plain-text content", () => {
  assert.deepEqual(validateProfile({
    aboutMe: "  A short introduction.\n<script>plain text</script>  ", generalArea: "  West Yorkshire  ", pronouns: " they / them ",
    hereFor: ["friendship", "conversation", "friendship"], howToStart: ["chat_first", "chat_first", "decide_together"],
  }), { ok: true, value: {
    aboutMe: "A short introduction.\n<script>plain text</script>", generalArea: "West Yorkshire", pronouns: "they / them",
    hereFor: ["friendship", "conversation"], howToStart: ["chat_first", "decide_together"],
  } });
});

test("profile text limits match UTF-16 maxlength including supplementary Unicode characters", () => {
  assert.equal(validateProfile({ ...empty, aboutMe: "a".repeat(ABOUT_ME_LIMIT), generalArea: "a".repeat(GENERAL_AREA_LIMIT), pronouns: "a".repeat(PRONOUNS_LIMIT) }).ok, true);
  assert.equal(validateProfile({ ...empty, aboutMe: "🙂".repeat(250), generalArea: "🙂".repeat(40), pronouns: "🙂".repeat(20) }).ok, true);
  for (const [field, limit] of [["aboutMe", ABOUT_ME_LIMIT], ["generalArea", GENERAL_AREA_LIMIT], ["pronouns", PRONOUNS_LIMIT]] as const) {
    for (const value of ["a".repeat(limit + 1), "🙂".repeat(limit / 2 + 1), "a\0b", new File([], "profile"), { set: "text" }, ["text"], 42]) {
      const result = validateProfile({ ...empty, [field]: value });
      assert.equal(result.ok, false, field);
      assert.ok(!result.ok && result.errors[field]);
    }
  }
});

test("profile choices accept only current option keys and enforce unique selection limits", () => {
  assert.equal(HERE_FOR_LIMIT, 3);
  assert.equal(HOW_TO_START_LIMIT, 2);
  for (const option of HERE_FOR_OPTIONS) assert.equal(validateProfile({ ...empty, hereFor: [option.value] }).ok, true);
  for (const option of HOW_TO_START_OPTIONS) assert.equal(validateProfile({ ...empty, howToStart: [option.value] }).ok, true);
  assert.equal(validateProfile({ ...empty, hereFor: HERE_FOR_OPTIONS.slice(0, 3).map((option) => option.value), howToStart: HOW_TO_START_OPTIONS.slice(0, 2).map((option) => option.value) }).ok, true);
  assert.equal(validateProfile({ ...empty, hereFor: HERE_FOR_OPTIONS.slice(0, 4).map((option) => option.value) }).ok, false);
  assert.equal(validateProfile({ ...empty, howToStart: HOW_TO_START_OPTIONS.slice(0, 3).map((option) => option.value) }).ok, false);
  for (const field of ["hereFor", "howToStart"] as const) {
    for (const raw of [["unknown"], ["Conversation"], [" conversation "], [new File([], "choice")], [null], [{ in: ["dating"] }], "conversation", { set: ["dating"] }]) {
      const result = validateProfile({ ...empty, [field]: raw });
      assert.ok(!result.ok && result.errors[field]);
    }
  }
});

test("profile validation returns only editable fields and ignores identity or privilege payloads", () => {
  const payload: ProfileInput & Record<string, unknown> = {
    ...empty, username: "Changed", userId: "foreign-user", memberId: "foreign-profile", email: "private@example.test", role: "admin", ageStatus: "APPROVED",
  };
  assert.deepEqual(validateProfile(payload), { ok: true, value: empty });
});
