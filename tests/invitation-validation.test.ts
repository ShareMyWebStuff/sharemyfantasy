import assert from "node:assert/strict";
import test from "node:test";
import { validateInvitationDraft } from "../lib/invitations/validation";

test("invitation drafts allow either field to be unfinished and trim outer whitespace", () => {
  assert.deepEqual(validateInvitationDraft({ title: "  A quiet evening  ", description: "\n\t" }), {
    ok: true, value: { title: "A quiet evening", description: "" },
  });
  assert.deepEqual(validateInvitationDraft({ title: null, description: "\nFirst line\nSecond line\n" }), {
    ok: true, value: { title: "", description: "First line\nSecond line" },
  });
});

test("both blank invitation fields are rejected after trimming, including Unicode whitespace", () => {
  for (const blank of ["", " \r\n\t ", "\u00a0\u2003"]) {
    const result = validateInvitationDraft({ title: blank, description: blank });
    assert.ok(!result.ok && result.errors.form);
  }
  assert.equal(validateInvitationDraft({ title: undefined, description: null }).ok, false);
});

test("invitation limits are enforced on the server at 120 title and 3000 description characters", () => {
  assert.equal(validateInvitationDraft({ title: "t".repeat(120), description: "d".repeat(3_000) }).ok, true);
  const title = validateInvitationDraft({ title: "t".repeat(121), description: "text" });
  assert.ok(!title.ok && title.errors.title);
  const description = validateInvitationDraft({ title: "Title", description: "d".repeat(3_001) });
  assert.ok(!description.ok && description.errors.description);
});

test("invitation validation rejects non-text and null bytes while preserving literal markup as plain text", () => {
  const file = validateInvitationDraft({ title: new File(["text"], "title.txt"), description: "" });
  assert.ok(!file.ok && file.errors.title);
  const invalid = validateInvitationDraft({ title: "Title", description: "before\0after" });
  assert.ok(!invalid.ok && invalid.errors.description);
  const markup = "<script>alert('private draft')</script>";
  assert.deepEqual(validateInvitationDraft({ title: "", description: markup }), {
    ok: true, value: { title: "", description: markup },
  });
});
