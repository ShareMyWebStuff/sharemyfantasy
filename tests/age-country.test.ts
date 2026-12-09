import assert from "node:assert/strict";
import test from "node:test";
import { isLocalAgeSandbox, resolveCountryPolicy } from "../lib/age-verification/country";

const local = { NODE_ENV: "development", BETTER_AUTH_URL: "http://localhost:3000" };

test("local-only country override supports GB, unsupported FR, and unknown without browser input", () => {
  assert.equal(resolveCountryPolicy(new Headers(), { ...local, AGE_VERIFICATION_DEV_COUNTRY: "GB" }), "GB");
  assert.equal(resolveCountryPolicy(new Headers(), { ...local, AGE_VERIFICATION_DEV_COUNTRY: "FR" }), "unsupported");
  assert.equal(resolveCountryPolicy(new Headers(), local), "unknown");
  assert.equal(resolveCountryPolicy(new Headers(), { ...local, AGE_VERIFICATION_DEV_COUNTRY: "QQ" }), "unknown");
});

test("production, hosted development and remote app origins cannot enable the local sandbox override", () => {
  for (const env of [
    { ...local, NODE_ENV: "production" },
    { ...local, NODE_ENV: "test" },
    { ...local, RAILWAY_ENVIRONMENT_ID: "hosted" },
    { ...local, BETTER_AUTH_URL: "https://www.sharemyfantasy.com" },
    { ...local, BETTER_AUTH_URL: "http://localhost.attacker.test" },
  ]) {
    assert.equal(isLocalAgeSandbox(env), false);
    assert.equal(resolveCountryPolicy(new Headers(), { ...env, AGE_VERIFICATION_DEV_COUNTRY: "GB" }), "unknown");
  }
});

test("country headers require an authenticated edge and infrastructure region headers are ignored", () => {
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
  assert.equal(resolveCountryPolicy(headers, env), "unknown");
  headers.set("x-smf-edge-key", "forged");
  assert.equal(resolveCountryPolicy(headers, env), "unknown");
  headers.set("x-smf-edge-key", secret);
  assert.equal(resolveCountryPolicy(headers, env), "GB");
  headers.set("x-smf-country", "FR");
  assert.equal(resolveCountryPolicy(headers, env), "unsupported");
  headers.set("x-smf-country", "ZZ");
  assert.equal(resolveCountryPolicy(headers, env), "unknown");
});
