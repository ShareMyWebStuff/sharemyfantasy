import assert from "node:assert/strict";
import test from "node:test";
import { signInDestination, signInErrorDestination } from "../lib/auth-destination";

test("sign-in defaults to the member dashboard while preserving only the supported business and admin areas", () => {
  assert.equal(signInDestination("/business"), "/business");
  assert.equal(signInDestination("/admin"), "/admin");
  assert.equal(signInDestination("/dashboard"), "/dashboard");
  assert.equal(signInDestination("/account"), "/dashboard");
  for (const value of [undefined, null, "", [], ["/business"], {}, "/business/other", "/business?role=admin",
    "https://example.com", "//example.com", "/\\example.com", "%2Fbusiness", "/admin/../business",
    " /business", "/business\n"]) {
    assert.equal(signInDestination(value), "/dashboard");
  }
});

test("OAuth failures retain the selected area without changing ordinary member sign-in", () => {
  assert.equal(signInErrorDestination("/dashboard"), "/sign-in?error=sign_in_failed");
  assert.equal(signInErrorDestination("/account"), "/sign-in?error=sign_in_failed");
  assert.equal(signInErrorDestination("/business"), "/sign-in?error=sign_in_failed&next=%2Fbusiness");
  assert.equal(signInErrorDestination("/admin"), "/sign-in?error=sign_in_failed&next=%2Fadmin");
  assert.equal(signInErrorDestination("https://example.com"), "/sign-in?error=sign_in_failed");
});
