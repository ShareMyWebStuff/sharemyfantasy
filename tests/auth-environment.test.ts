import assert from "node:assert/strict";
import test from "node:test";
import { readAuthEnvironment } from "../lib/auth-environment";

const example = {
  BETTER_AUTH_SECRET: "test-configuration-secret-of-at-least-32-characters",
  BETTER_AUTH_URL: "http://localhost:3000",
};

test("auth requires a secret and an explicit canonical origin", () => {
  assert.throws(() => readAuthEnvironment({ ...example, BETTER_AUTH_SECRET: "" }));
  assert.throws(() => readAuthEnvironment({ ...example, BETTER_AUTH_URL: "" }));
  for (const url of [
    "http://www.sharemyfantasy.com",
    "https://example.com/a-path",
    "https://user:password@example.com",
    "https://example.com?callback=elsewhere",
    "https://example.com#fragment",
  ]) {
    assert.throws(() => readAuthEnvironment({ ...example, BETTER_AUTH_URL: url }));
  }
  assert.equal(readAuthEnvironment(example).baseURL, "http://localhost:3000");
  assert.equal(readAuthEnvironment({ ...example, BETTER_AUTH_URL: "https://www.sharemyfantasy.com/" }).baseURL, "https://www.sharemyfantasy.com");
});

test("only Railway's automatic environment flag enables proxy-header trust", () => {
  assert.equal(readAuthEnvironment(example).railway, false);
  assert.equal(readAuthEnvironment({ ...example, RAILWAY_ENVIRONMENT_ID: "test-environment" }).railway, true);
});
