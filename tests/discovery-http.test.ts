import assert from "node:assert/strict";
import test from "node:test";
import { discoveryRequest, type DiscoveryDependencies } from "../lib/discovery/http";

const origin = "https://members.example.com";
function request(body: unknown = { criteria: [], page: 1 }, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/discover`, { method: "POST", headers: { origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}
function fixture() {
  const calls: { memberId: string; input: unknown }[] = [];
  const dependencies: DiscoveryDependencies = {
    canonicalUrl: origin,
    requireMemberId: async () => "ben",
    search: async (memberId, input) => { calls.push({ memberId, input }); return { members: [{ id: "alice", username: "Alice", privateField: "never return" }], page: input.page, hasMore: false }; },
    avatar: async (viewer, owner) => viewer === "ben" && owner === "alice" ? "/api/members/alice/avatar?photo=synthetic" : null,
  };
  return { calls, dependencies };
}

test("Discover accepts a private POST body and returns only narrow result identities and allowed avatar URLs", async () => {
  const { calls, dependencies } = fixture();
  const criteria = [{ kind: "field", field: "penisGirth", value: "thick", priority: "required" }];
  const response = await discoveryRequest(request({ criteria, page: 3 }), dependencies);
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { members: [{ id: "alice", username: "Alice", avatarUrl: "/api/members/alice/avatar?photo=synthetic" }], page: 3, hasMore: false });
  assert.equal(text.includes("thick"), false);
  assert.equal(text.includes("privateField"), false);
  assert.deepEqual(calls, [{ memberId: "ben", input: { criteria, page: 3 } }]);
  assert.match(response.headers.get("cache-control")!, /private, no-store/);
  assert.equal(response.headers.get("cdn-cache-control"), "no-store");
  assert.equal(response.headers.get("surrogate-control"), "no-store");
  assert.equal(response.headers.has("etag"), false);
  assert.equal(response.headers.has("set-cookie"), false);
});

test("Discover rechecks member access for each page and rejects cross-origin requests before searching", async () => {
  const { calls, dependencies } = fixture();
  dependencies.requireMemberId = async () => { throw new Error("expired verification"); };
  for (const page of [1, 2]) {
    const response = await discoveryRequest(request({ criteria: [], page }), dependencies);
    assert.equal(response.status, 401);
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
  const origins: Record<string, string>[] = [{ origin: "https://attacker.invalid" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }];
  for (const headers of origins) {
    assert.equal((await discoveryRequest(request(undefined, headers), dependencies)).status, 403);
  }
  assert.equal(calls.length, 0);
});

test("malformed required filters and bounded JSON failures never execute a broader query", async () => {
  const { calls, dependencies } = fixture();
  const invalid = await discoveryRequest(request({ criteria: [{ kind: "field", field: "secret", value: "canary", priority: "required" }] }), dependencies);
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.text()).includes("canary"), false);
  for (const req of [
    request({}, { "content-length": "30000" }),
    new Request(`${origin}/api/discover`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: "not json" }),
    request({}, { "content-type": "text/plain" }),
    new Request(`${origin}/api/discover`, { method: "POST", headers: { origin, "content-type": "application/json" },
      body: new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(25000)); controller.close(); } }), duplex: "half" } as RequestInit),
  ]) assert.equal((await discoveryRequest(req, dependencies)).status, 400);
  assert.equal(calls.length, 0);
});

test("query errors never echo sensitive selections or database details", async () => {
  const { dependencies } = fixture();
  dependencies.search = async () => { throw new Error("Database error with secret criteria and member values"); };
  const response = await discoveryRequest(request(), dependencies);
  assert.equal(response.status, 500);
  assert.equal((await response.text()).includes("secret"), false);
  assert.match(response.headers.get("cache-control")!, /no-store/);
});
