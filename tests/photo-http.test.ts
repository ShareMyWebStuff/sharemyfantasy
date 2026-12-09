import assert from "node:assert/strict";
import test from "node:test";
import { boundedPhotoForm, photoNotFound, privatePhotoHeaders, sameSitePhotoUpload } from "../lib/photos/http";
import { PHOTO_MAX_BYTES } from "../lib/photos/validation";
import { memberAvatarUrl, protectedPhotoUrl } from "../lib/photos/urls";
import nextConfig from "../next.config";

test("all protected byte responses and denials forbid browser and shared caches", async () => {
  const headers = privatePhotoHeaders();
  assert.match(headers.get("cache-control")!, /private, no-store/);
  assert.equal(headers.get("cdn-cache-control"), "no-store");
  assert.equal(headers.get("surrogate-control"), "no-store");
  assert.equal(headers.get("vary"), "Cookie");
  assert.equal(headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.has("etag"), false);
  assert.equal(headers.has("last-modified"), false);
  const denial = photoNotFound();
  assert.equal(denial.status, 404);
  assert.equal(await denial.text(), "Photo unavailable.");
  assert.equal(denial.headers.get("cache-control"), headers.get("cache-control"));
});

test("multipart uploads require the configured same origin, independent of spoofed hosts", () => {
  const request = (origin?: string, site?: string) => new Request("https://spoof.invalid/api/profile/photos", {
    method: "POST", headers: { host: "spoof.invalid", ...(origin ? { origin } : {}), ...(site ? { "sec-fetch-site": site } : {}) },
  });
  assert.equal(sameSitePhotoUpload(request("https://members.example.com", "same-origin"), "https://members.example.com"), true);
  assert.equal(sameSitePhotoUpload(request("https://members.example.com"), "https://members.example.com"), true);
  for (const req of [request(), request("null"), request("https://spoof.invalid"), request("https://members.example.com.attacker.invalid"), request("https://members.example.com", "cross-site")]) {
    assert.equal(sameSitePhotoUpload(req, "https://members.example.com"), false);
  }
  assert.equal(sameSitePhotoUpload(request("https://members.example.com"), "bad URL"), false);
});

test("multipart parsing preserves a synthetic file and bounds declared and chunked request size", async () => {
  const data = new FormData();
  data.set("file", new File([new Uint8Array([1, 2, 3])], "synthetic.png", { type: "image/png" }));
  const parsed = await boundedPhotoForm(new Request("http://localhost/api/profile/photos", { method: "POST", body: data }));
  const file = parsed.get("file");
  assert.ok(file instanceof File);
  assert.equal(file.size, 3);
  const headers = { "content-type": "multipart/form-data; boundary=fixture", "content-length": String(PHOTO_MAX_BYTES + 65537) };
  await assert.rejects(boundedPhotoForm(new Request("http://localhost/", { method: "POST", headers, body: "small" })), RangeError);
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(PHOTO_MAX_BYTES + 65537)); controller.close(); } });
  await assert.rejects(boundedPhotoForm(new Request("http://localhost/", { method: "POST", headers: { "content-type": headers["content-type"] }, body, duplex: "half" } as RequestInit)), RangeError);
  await assert.rejects(boundedPhotoForm(new Request("http://localhost/", { method: "POST", body: "not multipart" })));
});

test("browser URLs never expose object keys, and Next optimization only accepts branding", () => {
  assert.equal(protectedPhotoUrl("photo", "thumbnail"), "/api/photos/photo?variant=thumbnail");
  assert.equal(memberAvatarUrl("member", "photo"), "/api/members/member/avatar?photo=photo");
  assert.equal(protectedPhotoUrl("../../private/key", "image"), "/api/photos/..%2F..%2Fprivate%2Fkey?variant=image");
  assert.deepEqual(nextConfig.images?.localPatterns, [{ pathname: "/branding/**", search: "" }]);
});
