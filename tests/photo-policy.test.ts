import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { canViewPhoto } from "../lib/photos/policy";
import { PHOTO_MAX_BYTES, PHOTO_AUDIENCE_OPTIONS, isPhotoAudience, selectedUsernameKeys, validPhotoId, validatePhotoUpload, validProcessedPhoto } from "../lib/photos/validation";

test("photo audience policy isolates Alice, selected Ben, unrelated Charlie and unauthenticated viewers", () => {
  const base = { viewerMemberId: "Alice", ownerMemberId: "Alice", audience: "only_me" as const, status: "ready", viewerEligible: true, viewerActive: true, ownerActive: true, hasGrant: false };
  assert.equal(canViewPhoto(base), true);
  for (const viewerMemberId of ["Ben", "Charlie", null]) assert.equal(canViewPhoto({ ...base, viewerMemberId }), false);
  assert.equal(canViewPhoto({ ...base, viewerMemberId: "Ben", audience: "selected_members", hasGrant: true }), true);
  assert.equal(canViewPhoto({ ...base, viewerMemberId: "Charlie", audience: "selected_members" }), false);
  assert.equal(canViewPhoto({ ...base, viewerMemberId: "Ben", hasGrant: true }), false);
  for (const viewerMemberId of ["Ben", "Charlie"]) assert.equal(canViewPhoto({ ...base, viewerMemberId, audience: "all_verified_members" }), true);
});

test("every photo variant denies inactive or ineligible parties, pending/deleted photos and privileged-role shortcuts", () => {
  const shared = { viewerMemberId: "Charlie", ownerMemberId: "Alice", audience: "all_verified_members" as const, status: "ready", viewerEligible: true, viewerActive: true, ownerActive: true, hasGrant: true };
  for (const revoked of [{ viewerEligible: false }, { viewerActive: false }, { ownerActive: false }, { blocked: true }, { status: "uploading" }, { status: "deleted" }, { viewerMemberId: null }]) assert.equal(canViewPhoto({ ...shared, ...revoked }), false);
  const adminBusinessPartner = { ...shared, audience: "only_me" as const, platformRole: "admin", businessRole: "owner", linkedPartner: true };
  assert.equal(canViewPhoto(adminBusinessPartner), false);
  assert.equal(canViewPhoto({ ...shared, audience: "selected_members", hasGrant: false }), false);
});

test("photo input validation rejects oversized or unsupported uploads before decoding", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp"]) assert.deepEqual(validatePhotoUpload({ size: PHOTO_MAX_BYTES, type }), { ok: true });
  for (const size of [0, -1, NaN, Infinity, 1.5, "10", PHOTO_MAX_BYTES + 1]) assert.equal(validatePhotoUpload({ size, type: "image/png" }).ok, false);
  for (const type of ["image/gif", "image/svg+xml", "image/heic", "application/octet-stream", null, {}]) assert.equal(validatePhotoUpload({ size: 10, type }).ok, false);
  assert.equal(validProcessedPhoto({ width: 1600, height: 1, byteSize: 1 }), true);
  for (const invalid of [{ width: 1601 }, { width: 0 }, { height: -1 }, { height: 0.5 }, { byteSize: 0 }, { byteSize: Infinity }]) assert.equal(validProcessedPhoto({ width: 100, height: 100, byteSize: 10, ...invalid }), false);
});

test("photo IDs, audiences and exact usernames cannot become Prisma filter objects or a directory search", () => {
  assert.equal(validPhotoId(randomUUID()), true);
  for (const value of [undefined, null, {}, { not: "" }, [randomUUID()], "", "*", "non-uuid"]) assert.equal(validPhotoId(value), false);
  for (const option of PHOTO_AUDIENCE_OPTIONS) assert.equal(isPhotoAudience(option.value), true);
  for (const value of ["public", "admin", "friends", {}, null]) assert.equal(isPhotoAudience(value), false);
  assert.deepEqual(selectedUsernameKeys(["RiverMoon", "rivermoon", "Ben_123"]), ["rivermoon", "ben_123"]);
  for (const value of ["Ben", ["Ben*"], [" Ben "], ["ab"], [new File([], "username")], [{ contains: "Ben" }], null]) assert.equal(selectedUsernameKeys(value), null);
});
