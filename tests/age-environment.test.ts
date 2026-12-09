import assert from "node:assert/strict";
import test from "node:test";
import {
  isAgeSandboxEnabled, isLocalAgeSandbox, isRailwayAgeSandbox, readAgeSandboxEnvironment,
} from "../lib/age-verification/environment";

const local = { NODE_ENV: "development", BETTER_AUTH_URL: "http://localhost:3000" };
const railway = {
  NODE_ENV: "production", RAILWAY_ENVIRONMENT_ID: "fixture-railway-environment",
  AGE_VERIFICATION_MODE: "railway-sandbox", BETTER_AUTH_URL: "https://www.sharemyfantasy.com",
};

test("loopback development keeps its existing Sandbox policy scope", () => {
  for (const origin of ["http://localhost:3000", "https://127.0.0.1:3000", "http://[::1]:3000"]) {
    for (const mode of [undefined, "", "local-sandbox"]) {
      const env = { ...local, BETTER_AUTH_URL: origin, AGE_VERIFICATION_MODE: mode };
      assert.deepEqual(readAgeSandboxEnvironment(env), { mode: "local", origin, policyScope: "local" });
      assert.equal(isAgeSandboxEnabled(env), true);
      assert.equal(isLocalAgeSandbox(env), true);
      assert.equal(isRailwayAgeSandbox(env), false);
    }
  }
});

test("hosted Sandbox requires explicit production Railway opt-in and scopes the canonical origin", () => {
  assert.deepEqual(readAgeSandboxEnvironment(railway), {
    mode: "railway", origin: railway.BETTER_AUTH_URL,
    policyScope: `railway-sandbox:${railway.BETTER_AUTH_URL}`,
  });
  assert.equal(isAgeSandboxEnabled(railway), true);
  assert.equal(isLocalAgeSandbox(railway), false);
  assert.equal(isRailwayAgeSandbox(railway), true);
  assert.equal(readAgeSandboxEnvironment({ ...railway, BETTER_AUTH_URL: "https://WWW.SHAREMYFANTASY.COM:443/" })?.origin, railway.BETTER_AUTH_URL);
  assert.notEqual(readAgeSandboxEnvironment({ ...railway, BETTER_AUTH_URL: "https://preview.sharemyfantasy.com" })?.policyScope,
    readAgeSandboxEnvironment(railway)?.policyScope);
});

test("production, Railway and public development remain disabled without the complete opt-in", () => {
  const disabled = [
    { ...local, NODE_ENV: "production" },
    { ...local, RAILWAY_ENVIRONMENT_ID: "fixture" },
    { ...local, BETTER_AUTH_URL: "https://www.sharemyfantasy.com" },
    { ...railway, AGE_VERIFICATION_MODE: undefined },
    { ...railway, AGE_VERIFICATION_MODE: "local-sandbox" },
    { ...railway, NODE_ENV: "development" },
    { ...railway, NODE_ENV: "test" },
    { ...railway, RAILWAY_ENVIRONMENT_ID: undefined },
    { ...railway, RAILWAY_ENVIRONMENT_ID: "  " },
  ];
  for (const env of disabled) assert.equal(readAgeSandboxEnvironment(env), null);
});

test("live, explicit disable and unrecognized modes fail closed in every runtime", () => {
  for (const mode of ["live", "disabled", "false", "production", "RAILWAY-SANDBOX", "typo"]) {
    for (const env of [local, railway]) {
      assert.equal(isAgeSandboxEnabled({ ...env, AGE_VERIFICATION_MODE: mode }), false);
    }
  }
});

test("hosted mode rejects non-public or ambiguous app origins", () => {
  const origins = [
    "http://www.sharemyfantasy.com", "ftp://www.sharemyfantasy.com",
    "https://localhost", "https://sub.localhost", "https://service.local", "https://service.internal",
    "https://service.test", "https://service.invalid", "https://service.example", "https://service.onion",
    "https://railway", "https://www.sharemyfantasy.com.", "https://-invalid.sharemyfantasy.com",
    "https://127.0.0.1", "https://127.1", "https://2130706433", "https://192.168.1.1",
    "https://10.1.2.3", "https://100.64.0.1", "https://169.254.169.254", "https://203.0.113.5",
    "https://[::1]", "https://[fc00::1]", "https://[2001:db8::1]",
    "https://name:password@www.sharemyfantasy.com", "https://www.sharemyfantasy.com/path",
    "https://www.sharemyfantasy.com?query=1", "https://www.sharemyfantasy.com#fragment", "invalid", "",
  ];
  for (const origin of origins) {
    assert.equal(readAgeSandboxEnvironment({ ...railway, BETTER_AUTH_URL: origin }), null, origin);
  }
});

test("local mode also requires an origin without credentials, paths or browser state", () => {
  for (const origin of [
    "http://name:password@localhost:3000", "http://localhost:3000/app",
    "http://localhost:3000?query=1", "http://localhost:3000#fragment", "file://localhost/",
  ]) assert.equal(readAgeSandboxEnvironment({ ...local, BETTER_AUTH_URL: origin }), null, origin);
});
