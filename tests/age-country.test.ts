import assert from "node:assert/strict";
import test from "node:test";
import { isLocalAgeSandbox, resolveCountryPolicy } from "../lib/age-verification/country";

const local = { NODE_ENV: "development", BETTER_AUTH_URL: "http://localhost:3000" };

test("local-only country override supports GB, unsupported FR, and unknown without browser input", async () => {
  assert.equal(await resolveCountryPolicy(new Headers(), { ...local, AGE_VERIFICATION_DEV_COUNTRY: "GB" }), "GB");
  assert.equal(await resolveCountryPolicy(new Headers(), { ...local, AGE_VERIFICATION_DEV_COUNTRY: "FR" }), "unsupported");
  assert.equal(await resolveCountryPolicy(new Headers(), local), "unknown");
  assert.equal(await resolveCountryPolicy(new Headers(), { ...local, AGE_VERIFICATION_DEV_COUNTRY: "QQ" }), "unknown");
});

test("production, hosted development and remote app origins cannot enable the local sandbox override", async () => {
  for (const env of [
    { ...local, NODE_ENV: "production" },
    { ...local, NODE_ENV: "test" },
    { ...local, RAILWAY_ENVIRONMENT_ID: "hosted" },
    { ...local, BETTER_AUTH_URL: "https://www.sharemyfantasy.com" },
    { ...local, BETTER_AUTH_URL: "http://localhost.attacker.test" },
  ]) {
    assert.equal(isLocalAgeSandbox(env), false);
    assert.equal(await resolveCountryPolicy(new Headers(), { ...env, AGE_VERIFICATION_DEV_COUNTRY: "GB" }), "unknown");
  }
});

test("country headers require an authenticated edge and infrastructure region headers are ignored", async () => {
  const secret = "edge-only-test-secret-with-at-least-32-characters";
  const env = { NODE_ENV: "production", BETTER_AUTH_URL: "https://www.sharemyfantasy.com", AGE_VERIFICATION_EDGE_SECRET: secret };
  const headers = new Headers({
    "x-smf-country": "GB",
    "cf-ipcountry": "GB",
    "x-country-code": "GB",
    "x-railway-edge": "GB",
    "x-railway-region": "europe-west",
    "accept-language": "en-GB",
    "cookie": "country=GB",
    "x-real-ip": "198.51.100.1",
  });
  assert.equal(await resolveCountryPolicy(headers, env), "unknown");
  headers.set("x-smf-edge-key", "forged");
  assert.equal(await resolveCountryPolicy(headers, env), "unknown");
  headers.set("x-smf-edge-key", secret);
  assert.equal(await resolveCountryPolicy(headers, env), "GB");
  headers.set("x-smf-country", "FR");
  assert.equal(await resolveCountryPolicy(headers, env), "unsupported");
  headers.set("x-smf-country", "ZZ");
  assert.equal(await resolveCountryPolicy(headers, env), "unknown");
});

const railway = {
  NODE_ENV: "production", RAILWAY_ENVIRONMENT_ID: "sandbox-environment",
  BETTER_AUTH_URL: "https://staging.sharemyfantasy.com", AGE_VERIFICATION_MODE: "railway-sandbox",
};

test("explicit Railway sandbox uses only Railway's client address and ignores a copied local override", async () => {
  const seen: (string | null)[] = [];
  const lookup = async (ip: string | null) => { seen.push(ip); return "unsupported" as const; };
  const headers = new Headers({
    "x-real-ip": "8.8.8.8", "x-forwarded-for": "1.1.1.1", "cf-connecting-ip": "1.1.1.1",
    "x-smf-country": "GB", "cf-ipcountry": "GB", "x-railway-edge": "GB", "accept-language": "en-GB",
  });
  assert.equal(await resolveCountryPolicy(headers, { ...railway, AGE_VERIFICATION_DEV_COUNTRY: "GB" }, { lookup }), "unsupported");
  assert.deepEqual(seen, ["8.8.8.8"]);
});

test("IP geolocation is disabled unless every hosted sandbox guard passes", async () => {
  let calls = 0;
  const lookup = async () => { calls += 1; return "GB" as const; };
  for (const changes of [
    { AGE_VERIFICATION_MODE: undefined }, { AGE_VERIFICATION_MODE: "live" },
    { AGE_VERIFICATION_MODE: "disabled" }, { RAILWAY_ENVIRONMENT_ID: undefined },
    { NODE_ENV: "development" }, { BETTER_AUTH_URL: "http://staging.sharemyfantasy.com" },
    { BETTER_AUTH_URL: "http://localhost:3000" },
  ]) {
    assert.equal(await resolveCountryPolicy(new Headers({ "x-real-ip": "8.8.8.8" }), { ...railway, ...changes }, { lookup }), "unknown");
  }
  assert.equal(calls, 0);
});

test("a configured edge cannot silently fall back to locating its proxy", async () => {
  const secret = "edge-only-test-secret-with-at-least-32-characters";
  const env = { ...railway, AGE_VERIFICATION_EDGE_SECRET: secret };
  let calls = 0;
  const lookup = async () => { calls += 1; return "GB" as const; };
  const headers = new Headers({ "x-real-ip": "8.8.8.8", "x-smf-country": "GB" });
  assert.equal(await resolveCountryPolicy(headers, env, { lookup }), "unknown");
  headers.set("x-smf-edge-key", "wrong");
  assert.equal(await resolveCountryPolicy(headers, env, { lookup }), "unknown");
  headers.set("x-smf-edge-key", secret);
  assert.equal(await resolveCountryPolicy(headers, env, { lookup }), "GB");
  headers.set("x-smf-country", "ZZ");
  assert.equal(await resolveCountryPolicy(headers, env, { lookup }), "unknown");
  assert.equal(calls, 0);
});
