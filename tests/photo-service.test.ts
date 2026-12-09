import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createPhotoService } from "../lib/photos/service";
import type { createPhotoRepository, OwnerPhoto, PhotoAccessRecord, PhotoStorageRecord } from "../lib/photos/repository";
import type { PhotoStorage } from "../lib/photos/storage";
import { PhotoStorageError } from "../lib/photos/storage";

type Repository = ReturnType<typeof createPhotoRepository>;
type Row = PhotoAccessRecord & { status: "uploading" | "ready" | "deleted"; cleaned: boolean };
function deferred<Value = void>() {
  let resolve!: (value: Value | PromiseLike<Value>) => void;
  const promise = new Promise<Value>((done) => { resolve = done; });
  return { promise, resolve };
}
const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

// These fixtures model only the service ports. Actual PostgreSQL ownership,
// locks, limits and policy queries are covered by photos.integration.test.ts.
function fixture() {
  const clock = new Date("2026-12-09T12:00:00.000Z");
  const rows = new Map<string, Row>();
  const objects = new Map<string, Uint8Array>();
  const calls = { eligible: 0, finalize: 0, abort: 0, cleaned: 0, reserve: 0, get: 0 };
  const events: string[] = [];
  let eligible = true;
  let allowed = true;
  let mainId: string | null = null;
  let putHook: (key: string) => Promise<void> = async () => {};
  let getHook: (key: string) => Promise<void> = async () => {};
  let deleteHook: (key: string) => Promise<void> = async () => {};
  const storageRecord = (row: Row): PhotoStorageRecord => ({ id: row.id, imageKey: row.imageKey, thumbnailKey: row.thumbnailKey });
  function row(status: Row["status"] = "ready", createdAt = clock): Row {
    const id = randomUUID();
    return { id, imageKey: `photos/${id}/image.webp`, thumbnailKey: `photos/${id}/thumbnail.webp`, status, cleaned: false,
      audience: "selected_members", owner: { id: "Alice", username: "Alice" }, contentType: "image/webp", width: 640, height: 480, createdAt };
  }
  function own(value: Row): OwnerPhoto {
    return { id: value.id, audience: value.audience, isMain: mainId === value.id, width: value.width, height: value.height, createdAt: value.createdAt, grants: [] };
  }
  function ready(photoId: string): Row | null {
    const value = rows.get(photoId);
    return value?.status === "ready" && allowed ? { ...value } : null;
  }
  const methods: Partial<Repository> = {
    async reservePhoto() {
      calls.reserve++;
      const value = row("uploading");
      rows.set(value.id, value);
      events.push("reserve");
      return { ok: true, upload: storageRecord(value) };
    },
    async finalizePhoto(_ownerId, photoId) {
      calls.finalize++;
      events.push("finalize");
      const value = rows.get(photoId);
      assert.ok(value && value.status === "uploading");
      assert.ok(objects.has(value.imageKey) && objects.has(value.thumbnailKey), "both processed variants must exist before ready");
      value.status = "ready";
      mainId ??= value.id;
      return own(value);
    },
    async abortUpload(_ownerId, photoId) {
      calls.abort++;
      events.push("abort");
      const value = rows.get(photoId);
      if (!value || value.status === "ready") return null;
      value.status = "deleted";
      return storageRecord(value);
    },
    async markPhotoDeleted(_ownerId, photoId) {
      const value = rows.get(photoId);
      if (!value) return null;
      value.status = "deleted";
      if (mainId === photoId) mainId = null;
      events.push("tombstone");
      return storageRecord(value);
    },
    async markPhotoCleaned(_ownerId, photoId) {
      const value = rows.get(photoId);
      assert.ok(value?.status === "deleted");
      value.cleaned = true;
      calls.cleaned++;
      return true;
    },
    async listCleanupPhotos() { return [...rows.values()].filter((value) => value.status === "deleted" && !value.cleaned).map(storageRecord); },
    async expirePendingPhotos(_ownerId, before) {
      let count = 0;
      for (const value of rows.values()) if (value.status === "uploading" && value.createdAt <= before) { value.status = "deleted"; count++; }
      return count;
    },
    async resolvePhotoAccess(_viewerId, photoId) { return ready(photoId); },
    async getMainPhotoAccess() { return mainId ? ready(mainId) : null; },
    async listOwnPhotos() { return [...rows.values()].filter((value) => value.status === "ready").map(own); },
    async listSharedWithMe() { return []; },
    async getOwnPhoto(_ownerId, photoId) { const value = ready(photoId); return value ? own(value) : null; },
  };
  const repository = new Proxy(methods as Repository, {
    get(target, key) { return key in target ? Reflect.get(target, key) : () => { throw new Error(`Unexpected repository call: ${String(key)}`); }; },
  });
  const storage: PhotoStorage = {
    async put(key, bytes) { events.push(`put-start:${key}`); await putHook(key); objects.set(key, bytes.slice()); events.push(`put-end:${key}`); },
    async get(key) { calls.get++; await getHook(key); const bytes = objects.get(key); if (!bytes) throw new PhotoStorageError("UNAVAILABLE"); return bytes.slice(); },
    async delete(key) { events.push(`delete:${key}`); await deleteHook(key); objects.delete(key); },
  };
  const service = createPhotoService({ repository, storage: () => storage, now: () => new Date(clock),
    process: async () => ({ imageBytes: new Uint8Array([1, 2, 3]), thumbnailBytes: new Uint8Array([4, 5]), width: 640, height: 480, format: "webp" }),
    assertEligible: async () => { calls.eligible++; if (!eligible) throw new Error("Fixture eligibility was revoked."); },
  });
  return {
    service, rows, objects, calls, events, clock,
    seed(status: Row["status"] = "ready", createdAt = clock) {
      const value = row(status, createdAt);
      rows.set(value.id, value);
      objects.set(value.imageKey, new Uint8Array([1, 2, 3]));
      objects.set(value.thumbnailKey, new Uint8Array([4, 5]));
      mainId ??= status === "ready" ? value.id : null;
      return value;
    },
    put: (hook: typeof putHook) => { putHook = hook; }, get: (hook: typeof getHook) => { getHook = hook; },
    delete: (hook: typeof deleteHook) => { deleteHook = hook; },
    eligibility: (value: boolean) => { eligible = value; }, access: (value: boolean) => { allowed = value; }, main: (value: string | null) => { mainId = value; },
  };
}
const file = { size: 3, type: "image/png", arrayBuffer: async () => new Uint8Array([137, 80, 78]).buffer };

test("partial storage failure waits for a late sibling write before tombstone cleanup", async () => {
  const context = fixture();
  const lateWrite = deferred();
  const bothStarted = deferred();
  let started = 0;
  context.put(async (key) => {
    if (++started === 2) bothStarted.resolve();
    if (key.endsWith("image.webp")) throw new PhotoStorageError("UNAVAILABLE");
    await lateWrite.promise;
  });
  const upload = context.service.uploadPhoto("Alice", file);
  await bothStarted.promise;
  assert.equal(context.calls.abort, 0);
  assert.equal(context.events.some((event) => event.startsWith("delete:")), false);
  lateWrite.resolve();
  assert.equal((await upload).ok, false);
  assert.equal(context.calls.finalize, 0);
  assert.equal(context.calls.abort, 1);
  assert.equal(context.objects.size, 0);
  const lateFinish = context.events.findIndex((event) => event.startsWith("put-end:"));
  const firstDelete = context.events.findIndex((event) => event.startsWith("delete:"));
  assert.ok(lateFinish >= 0 && lateFinish < firstDelete);
  assert.ok([...context.rows.values()].every((value) => value.status === "deleted" && value.cleaned));
});

test("pending photos remain inaccessible until both processed objects exist", async () => {
  const context = fixture();
  const imageGate = deferred();
  const thumbnailGate = deferred();
  const bothStarted = deferred();
  let started = 0;
  context.put(async (key) => { if (++started === 2) bothStarted.resolve(); await (key.endsWith("image.webp") ? imageGate.promise : thumbnailGate.promise); });
  const upload = context.service.uploadPhoto("Alice", file);
  await bothStarted.promise;
  const photoId = [...context.rows.keys()][0];
  assert.equal(await context.service.getAccessiblePhoto("Alice", photoId), null);
  imageGate.resolve();
  await nextTurn();
  assert.equal(context.objects.size, 1);
  assert.equal(context.calls.finalize, 0);
  assert.equal(await context.service.getAccessiblePhoto("Alice", photoId), null);
  thumbnailGate.resolve();
  assert.deepEqual(await upload, { ok: true });
  assert.equal(context.calls.finalize, 1);
  assert.ok(await context.service.getAccessiblePhoto("Alice", photoId));
});

test("eligibility lost during upload prevents finalization and removes both processed variants", async () => {
  const context = fixture();
  context.put(async (key) => { if (key.endsWith("thumbnail.webp")) context.eligibility(false); });
  const result = await context.service.uploadPhoto("Alice", file);
  assert.equal(result.ok, false);
  assert.ok(context.calls.eligible >= 2);
  assert.equal(context.calls.finalize, 0);
  assert.equal(context.calls.abort, 1);
  assert.equal(context.objects.size, 0);
  assert.ok([...context.rows.values()].every((value) => value.status === "deleted"));
});

test("storage delete failure leaves a denied tombstone and later housekeeping retries cleanup", async () => {
  const context = fixture();
  const photo = context.seed();
  context.delete(async (key) => { if (key === photo.imageKey) throw new PhotoStorageError("UNAVAILABLE"); });
  assert.equal(await context.service.deleteOwnPhoto("Alice", photo.id), true);
  assert.equal(context.rows.get(photo.id)?.status, "deleted");
  assert.equal(await context.service.getAccessiblePhoto("Ben", photo.id), null);
  assert.equal(context.calls.cleaned, 0);
  assert.equal(context.objects.size, 1);
  assert.ok(context.events.indexOf("tombstone") < context.events.findIndex((event) => event.startsWith("delete:")));
  context.delete(async () => {});
  await context.service.cleanupOwnPhotos("Alice");
  assert.equal(context.objects.size, 0);
  assert.equal(context.calls.cleaned, 1);
  assert.equal(context.rows.get(photo.id)?.cleaned, true);
});

test("revoked grants or eligibility during storage reads deny the previously working image URL", async () => {
  for (const revokeEligibility of [false, true]) {
    const context = fixture();
    const photo = context.seed();
    const entered = deferred();
    const release = deferred();
    context.get(async () => { entered.resolve(); await release.promise; });
    const reading = context.service.readPhotoBytes("Ben", photo.id, "image");
    await entered.promise;
    if (revokeEligibility) context.eligibility(false); else context.access(false);
    release.resolve();
    if (revokeEligibility) await assert.rejects(reading, /eligibility was revoked/);
    else assert.equal(await reading, null);
  }
});

test("an avatar request cannot return an old main photo after the owner selects a replacement", async () => {
  const context = fixture();
  const oldMain = context.seed();
  const replacement = context.seed();
  const entered = deferred();
  const release = deferred();
  context.get(async () => { entered.resolve(); await release.promise; });
  const reading = context.service.readPhotoBytes("Ben", oldMain.id, "thumbnail", "Alice");
  await entered.promise;
  context.main(replacement.id);
  release.resolve();
  assert.equal(await reading, null);
  const before = context.calls.get;
  assert.equal(await context.service.readPhotoBytes("Ben", oldMain.id, "thumbnail", "Alice"), null);
  assert.equal(context.calls.get, before);
});

test("accessible summaries omit storage keys and extra private owner data", async () => {
  const context = fixture();
  const photo = context.seed();
  Object.assign(photo, { privateExtra: "private profile details", owner: { ...photo.owner, email: "private@example.test", aboutMe: "private introduction" } });
  for (const summary of [await context.service.getAccessiblePhoto("Ben", photo.id), await context.service.getAccessibleMainPhoto("Ben", "Alice")]) {
    assert.ok(summary);
    assert.deepEqual(Object.keys(summary).sort(), ["audience", "createdAt", "height", "id", "owner", "width"]);
    assert.deepEqual(Object.keys(summary.owner).sort(), ["id", "username"]);
    assert.equal(JSON.stringify(summary).includes("private"), false);
    assert.equal(JSON.stringify(summary).includes("photos/"), false);
  }
});

test("housekeeping expires crashed uploads after ten minutes while keeping recent pending and ready photos", async () => {
  const context = fixture();
  const expired = context.seed("uploading", new Date(context.clock.getTime() - 11 * 60_000));
  const recent = context.seed("uploading", new Date(context.clock.getTime() - 9 * 60_000));
  const readyPhoto = context.seed();
  await context.service.cleanupOwnPhotos("Alice");
  assert.equal(context.rows.get(expired.id)?.status, "deleted");
  assert.equal(context.rows.get(expired.id)?.cleaned, true);
  assert.equal(context.objects.has(expired.imageKey), false);
  assert.equal(context.objects.has(expired.thumbnailKey), false);
  assert.equal(context.rows.get(recent.id)?.status, "uploading");
  assert.equal(context.objects.has(recent.imageKey), true);
  assert.equal(context.rows.get(readyPhoto.id)?.status, "ready");
  assert.ok(await context.service.getAccessiblePhoto("Alice", readyPhoto.id));
});
