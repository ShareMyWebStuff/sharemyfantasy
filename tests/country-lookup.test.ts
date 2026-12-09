import assert from "node:assert/strict";
import test from "node:test";
import { createCountryLookup, publicIp } from "../lib/age-verification/country-lookup";

function fixture({
  country = "GB", responseIp, status = 200,
}: { country?: unknown; responseIp?: unknown; status?: number } = {}) {
  const requests: { url: string; init?: RequestInit }[] = [];
  let time = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    requests.push({ url, init });
    const ip = decodeURIComponent(new URL(url).pathname.slice(1));
    return Response.json({ ip: responseIp ?? ip, country }, { status });
  };
  return {
    lookup: createCountryLookup({ fetch: fetcher, now: () => time }), requests,
    advance: (ms: number) => { time += ms; },
  };
}

test("strict public address validation supports IPv4 and IPv6 without accepting private or special ranges", () => {
  assert.equal(publicIp("8.8.8.8"), "8.8.8.8");
  assert.equal(publicIp("::ffff:8.8.8.8"), "8.8.8.8");
  assert.equal(publicIp("2A00:23C4:0000:0000:0000:0000:0000:0001"), "2a00:23c4::1");
  for (const ip of [
    null, "", "not-an-ip", "8.8.8.8, 1.1.1.1", "8.8.8.8:443", "https://8.8.8.8/", "8.8.8.8/path",
    "008.008.008.008", "127.1", "2130706433", "0x7f000001", "0.0.0.0", "127.0.0.1", "10.0.0.1",
    "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "192.0.2.1", "198.51.100.1",
    "203.0.113.1", "198.18.0.1", "224.0.0.1", "255.255.255.255", "::", "::1", "fc00::1", "fe80::1",
    "fe80::1%eth0", "[2001:4860::1]", "2001:db8::1", "3fff::1", "2002:0808:0808::1", "2001::1",
    "64:ff9b::808:808", "4000::1", "::ffff:127.0.0.1", "::ffff:192.168.1.1",
  ]) assert.equal(publicIp(ip), null, String(ip));
});

test("lookup sends only the canonical IP to the fixed country endpoint with bounded uncached requests", async () => {
  const { lookup, requests } = fixture();
  assert.equal(await lookup("2a00:23c4::1"), "GB");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.country.is/2a00%3A23c4%3A%3A1");
  assert.equal(requests[0].init?.cache, "no-store");
  assert.equal(requests[0].init?.redirect, "error");
  assert.equal(requests[0].init?.signal instanceof AbortSignal, true);
  assert.deepEqual([...new Headers(requests[0].init?.headers)], [["accept", "application/json"]]);
  assert.equal(await lookup("127.0.0.1"), "unknown");
  assert.equal(requests.length, 1);
});

test("malformed or mismatched country data, HTTP errors, network failures and aborts fail closed", async () => {
  assert.equal(await fixture({ country: "FR" }).lookup("8.8.8.8"), "unsupported");
  for (const country of [null, 123, "", "gb", "GB ", "QQ", "XX", "ZZ", "GBR"]) {
    assert.equal(await fixture({ country }).lookup("8.8.8.8"), "unknown");
  }
  assert.equal(await fixture({ responseIp: "1.1.1.1" }).lookup("8.8.8.8"), "unknown");
  for (const status of [400, 404, 429, 500]) {
    assert.equal(await fixture({ status }).lookup("8.8.8.8"), "unknown");
  }
  for (const response of [null, [], "GB", { country: "GB" }, { ip: "127.0.0.1", country: "GB" }]) {
    const lookup = createCountryLookup({ fetch: async () => Response.json(response) });
    assert.equal(await lookup("8.8.8.8"), "unknown");
  }
  for (const error of [new Error("private response details"), new DOMException("aborted", "AbortError")]) {
    const lookup = createCountryLookup({ fetch: async () => { throw error; } });
    assert.equal(await lookup("8.8.8.8"), "unknown");
  }
  const invalidJson = createCountryLookup({ fetch: async () => new Response("not json") });
  assert.equal(await invalidJson("8.8.8.8"), "unknown");
});

test("equivalent IPv6 spellings share a short cache entry and changed connections are looked up separately", async () => {
  const { lookup, requests, advance } = fixture();
  assert.equal(await lookup("2a00:23c4::1"), "GB");
  assert.equal(await lookup("2A00:23C4:0:0:0:0:0:1"), "GB");
  assert.equal(requests.length, 1);
  assert.equal(await lookup("2a00:23c4::2"), "GB");
  assert.equal(requests.length, 2);
  advance(60_000);
  assert.equal(await lookup("2a00:23c4::1"), "GB");
  assert.equal(requests.length, 3);
});

test("concurrent lookups are coalesced and failures expire sooner than country results", async () => {
  let calls = 0;
  let complete!: (response: Response) => void;
  const lookup = createCountryLookup({ fetch: async () => { calls += 1; return new Promise<Response>((resolve) => { complete = resolve; }); } });
  const first = lookup("8.8.8.8");
  const second = lookup("::ffff:8.8.8.8");
  assert.equal(calls, 1);
  complete(Response.json({ ip: "8.8.8.8", country: "GB" }));
  assert.deepEqual(await Promise.all([first, second]), ["GB", "GB"]);
  const failure = fixture({ status: 429 });
  assert.equal(await failure.lookup("8.8.8.8"), "unknown");
  failure.advance(4_999);
  assert.equal(await failure.lookup("8.8.8.8"), "unknown");
  assert.equal(failure.requests.length, 1);
  failure.advance(1);
  assert.equal(await failure.lookup("8.8.8.8"), "unknown");
  assert.equal(failure.requests.length, 2);
});

test("lookup rate and cache memory stay bounded for distinct addresses", async () => {
  const { lookup, requests, advance } = fixture();
  for (let index = 0; index < 8; index += 1) assert.equal(await lookup(`8.8.0.${index}`), "GB");
  assert.equal(await lookup("8.8.0.8"), "unknown");
  assert.equal(requests.length, 8);
  advance(1_000);
  assert.equal(await lookup("8.8.0.8"), "GB");
  for (let index = 9; index <= 256; index += 1) {
    if (index % 8 === 0) advance(1_000);
    assert.equal(await lookup(`8.8.${Math.floor(index / 256)}.${index % 256}`), "GB");
  }
  assert.equal(requests.length, 257);
  advance(1_000);
  assert.equal(await lookup("8.8.0.0"), "GB");
  assert.equal(requests.length, 258);
  assert.equal(await lookup("8.8.1.0"), "GB");
  assert.equal(requests.length, 258);
});
