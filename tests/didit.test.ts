import assert from "node:assert/strict";
import test from "node:test";
import { createDiditProvider, DiditError } from "../lib/age-verification/didit";
import { setupIssueMessage } from "../lib/age-verification/setup-issues";

const workflowId = "10000000-0000-4000-8000-000000000001";
const versionId = "10000000-0000-4000-8000-000000000002";
const sessionId = "20000000-0000-4000-8000-000000000001";
const attemptId = "30000000-0000-4000-8000-000000000001";
const env = {
  NODE_ENV: "development",
  BETTER_AUTH_URL: "http://localhost:3000",
  DIDIT_API_KEY: "test-api-key-never-sent-to-a-real-provider",
  DIDIT_UK_WORKFLOW_ID: workflowId,
  DIDIT_UK_WORKFLOW_VERSION: "3",
  AGE_VERIFICATION_CHALLENGE_AGE: "25",
};
const hostedEnv = {
  ...env,
  NODE_ENV: "production",
  RAILWAY_ENVIRONMENT_ID: "test-railway-environment",
  AGE_VERIFICATION_MODE: "railway-sandbox",
  BETTER_AUTH_URL: "https://www.sharemyfantasy.com",
};
const workflow = {
  uuid: versionId, workflow_id: workflowId, version: 3, status: "published",
  is_archived: false, workflow_type: "adaptive_age_verification",
  is_simple_workflow: true, workflow_graph: null,
};

function decision(overrides: Record<string, unknown> = {}) {
  return {
    session_id: sessionId, session_kind: "user", workflow_id: workflowId,
    vendor_data: attemptId, environment: "sandbox", status: "Approved",
    status_override: null, features: ["AGE_ESTIMATION"],
    session_url: "https://verify.didit.me/session/test_session_token",
    expires_at: "2030-01-01T00:00:00Z",
    liveness_checks: [{ status: "Approved", method: "PASSIVE", score: 95, age_estimation: 30 }],
    ...overrides,
  };
}

function fixture({
  result = decision(),
  mode = "sandbox",
  destinations = [{ environment: mode }],
  config = workflow,
  createVersion = 3,
  createOverrides = {},
  environment = env,
}: {
  result?: Record<string, unknown>;
  mode?: string;
  destinations?: unknown[];
  config?: Record<string, unknown>;
  createVersion?: number;
  createOverrides?: Record<string, unknown>;
  environment?: Readonly<Record<string, string | undefined>>;
} = {}) {
  const requests: { url: string; init?: RequestInit }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    requests.push({ url, init });
    assert.ok(url.startsWith("https://verification.didit.me/"));
    assert.equal(new Headers(init?.headers).get("x-api-key"), env.DIDIT_API_KEY);
    assert.equal(init?.redirect, "error");
    if (url.endsWith("/v3/webhook/destinations/")) return Response.json(destinations);
    if (url.endsWith("/v1/sandbox/scenarios/")) return Response.json({ scenarios: [{ slug: "approve" }] });
    if (url.includes("/v3/workflows/?")) return Response.json({ results: [config], next: null });
    if (url.endsWith(`/v3/workflows/${versionId}/`)) return Response.json(config);
    if (url.endsWith("/v3/session/") && init?.method === "POST") {
      return Response.json({
        session_id: sessionId, session_kind: "user", workflow_id: workflowId,
        workflow_version: createVersion, vendor_data: attemptId,
        status: "Not Started", url: "https://verify.didit.me/session/test_session_token",
        expires_at: "2030-01-01T00:00:00Z",
        ...createOverrides,
      }, { status: 201 });
    }
    if (url.endsWith(`/v3/session/${sessionId}/decision/`)) return Response.json(result);
    throw new Error("Unexpected test request.");
  };
  return { provider: createDiditProvider({ env: environment, fetch: fetcher }), requests };
}

function safeError(code: DiditError["code"]) {
  return (error: unknown) => error instanceof DiditError && error.code === code;
}

test("Didit requires credentials and refuses deployed mode without an explicit valid sandbox opt-in", () => {
  for (const changes of [
    { DIDIT_API_KEY: "" }, { DIDIT_UK_WORKFLOW_VERSION: "" },
    { NODE_ENV: "production" }, { RAILWAY_ENVIRONMENT_ID: "railway-environment" },
    { BETTER_AUTH_URL: "https://www.sharemyfantasy.com" },
    { AGE_VERIFICATION_CHALLENGE_AGE: "17" },
  ]) {
    assert.throws(() => createDiditProvider({ env: { ...env, ...changes } }), safeError("CONFIGURATION"));
  }
});

test("explicit Railway sandbox accepts only a public HTTPS deployment with the Railway runtime flag", () => {
  assert.doesNotThrow(() => createDiditProvider({ env: hostedEnv }));
  for (const changes of [
    { AGE_VERIFICATION_MODE: "" }, { AGE_VERIFICATION_MODE: "live" },
    { AGE_VERIFICATION_MODE: "sandbox" }, { RAILWAY_ENVIRONMENT_ID: "" },
    { NODE_ENV: "development" }, { BETTER_AUTH_URL: "http://www.sharemyfantasy.com" },
    { BETTER_AUTH_URL: "https://localhost:3000" },
    { BETTER_AUTH_URL: "https://127.0.0.1" },
    { BETTER_AUTH_URL: "https://192.168.1.1" },
    { BETTER_AUTH_URL: "https://www.sharemyfantasy.com/another-path" },
    { BETTER_AUTH_URL: "https://user:secret@www.sharemyfantasy.com" },
  ]) {
    assert.throws(() => createDiditProvider({ env: { ...hostedEnv, ...changes } }), safeError("CONFIGURATION"));
  }
});

test("Railway sandbox creates and reads the hosted flow only after confirming real provider sandbox mode", async () => {
  const { provider, requests } = fixture({ environment: hostedEnv });
  const callbackURL = "https://www.sharemyfantasy.com/onboarding/age-verification/return";
  const started = await provider.createSession({ attemptId, callbackURL });
  assert.equal(started.environment, "sandbox");
  assert.equal(started.status, "PENDING");
  assert.equal(provider.policyScope, "railway-sandbox:https://www.sharemyfantasy.com");
  assert.ok(requests[0].url.endsWith("/v3/webhook/destinations/"));
  assert.ok(requests[1].url.endsWith("/v1/sandbox/scenarios/"));
  const create = requests.find(({ init }) => init?.method === "POST");
  assert.ok(create);
  assert.equal(JSON.parse(String(create.init?.body)).callback, callbackURL);
  const verified = await provider.getDecision({ sessionId, attemptId });
  assert.equal(verified.status, "APPROVED");
  assert.equal(verified.environment, "sandbox");
  assert.equal(verified.vendorData, attemptId);
});

test("local, Railway and separate hosted origins use separate policy scopes", () => {
  const local = fixture().provider;
  const hosted = fixture({ environment: { ...hostedEnv, AGE_VERIFICATION_DEV_COUNTRY: "GB" } }).provider;
  const other = fixture({ environment: { ...hostedEnv, BETTER_AUTH_URL: "https://pilot.up.railway.app" } }).provider;
  assert.equal(local.policyScope, "local");
  assert.equal(hosted.policyScope, "railway-sandbox:https://www.sharemyfantasy.com");
  assert.equal(other.policyScope, "railway-sandbox:https://pilot.up.railway.app");
});

test("hosted opt-in cannot bypass live-key checks or use browser-selected callbacks", async () => {
  const live = fixture({ environment: hostedEnv, mode: "live" });
  await assert.rejects(live.provider.createSession({ attemptId, callbackURL: "https://www.sharemyfantasy.com/onboarding/age-verification/return" }), safeError("CONFIGURATION"));
  assert.equal(live.requests.some(({ init }) => init?.method === "POST"), false);
  const liveDecision = fixture({ environment: hostedEnv, result: decision({ environment: "live" }) });
  await assert.rejects(liveDecision.provider.getDecision({ sessionId, attemptId }), safeError("INVALID_RESPONSE"));
  for (const callbackURL of [
    "https://other.example/onboarding/age-verification/return",
    "http://www.sharemyfantasy.com/onboarding/age-verification/return",
    "https://www.sharemyfantasy.com:8443/onboarding/age-verification/return",
    "https://www.sharemyfantasy.com/onboarding/age-verification/return?status=Approved",
    "https://user:secret@www.sharemyfantasy.com/onboarding/age-verification/return",
  ]) {
    const { provider, requests } = fixture({ environment: hostedEnv });
    await assert.rejects(provider.createSession({ attemptId, callbackURL }), safeError("CONFIGURATION"));
    assert.equal(requests.length, 0);
  }
});

test("mode is proven read-only before session creation and hosted scenario picker remains available", async () => {
  const { provider, requests } = fixture();
  const result = await provider.createSession({ attemptId, callbackURL: "http://localhost:3000/onboarding/age-verification/return" });
  assert.equal(result.status, "PENDING");
  assert.equal(result.environment, "sandbox");
  assert.equal(result.workflowVersion, 3);
  assert.ok(requests[0].url.endsWith("/v3/webhook/destinations/"));
  assert.ok(requests[1].url.endsWith("/v1/sandbox/scenarios/"));
  const creates = requests.filter(({ init }) => init?.method === "POST");
  assert.equal(creates.length, 1);
  assert.deepEqual(JSON.parse(String(creates[0].init?.body)), {
    workflow_id: workflowId, vendor_data: attemptId,
    callback: "http://localhost:3000/onboarding/age-verification/return",
    callback_method: "both", session_expiration_time: 3600,
  });
});

test("documented create responses can omit session kind; conflicting kinds remain rejected", async () => {
  const { provider } = fixture({ createOverrides: { session_kind: undefined } });
  const result = await provider.createSession({ attemptId, callbackURL: "http://localhost:3000/onboarding/age-verification/return" });
  assert.equal(result.status, "PENDING");
  assert.equal(result.hostedUrl, "https://verify.didit.me/session/test_session_token");

  for (const kind of ["business", "unknown", null]) {
    const { provider: invalid } = fixture({ createOverrides: { session_kind: kind } });
    await assert.rejects(invalid.createSession({ attemptId, callbackURL: "http://localhost:3000/onboarding/age-verification/return" }), safeError("INVALID_RESPONSE"));
  }
});

test("canonical decisions still require an explicit user session kind", async () => {
  for (const kind of [undefined, null, "business", "unknown"]) {
    const { provider } = fixture({ result: decision({ session_kind: kind }) });
    await assert.rejects(provider.getDecision({ sessionId, attemptId }), safeError("INVALID_RESPONSE"));
  }
});

test("Awaiting User is a pending hosted check, not an invalid response", async () => {
  const { provider } = fixture({ result: decision({ status: "Awaiting User" }) });
  const result = await provider.getDecision({ sessionId, attemptId });
  assert.equal(result.status, "PENDING");
  assert.equal(result.hostedUrl, "https://verify.didit.me/session/test_session_token");
});

test("live, mixed or missing mode proof sends zero session creates", async () => {
  for (const destinations of [[], [{ environment: "live" }], [{}], [{ environment: "sandbox" }, { environment: "live" }]]) {
    const { provider, requests } = fixture({ destinations });
    await assert.rejects(provider.createSession({ attemptId, callbackURL: "http://localhost:3000/onboarding/age-verification/return" }), safeError("CONFIGURATION"));
    assert.equal(requests.some(({ init }) => init?.method === "POST"), false);
    assert.equal(requests.length, 1);
  }
});

test("generic KYC, malformed workflow metadata and a changed published version are rejected", async () => {
  for (const config of [
    { ...workflow, workflow_type: "kyc" },
    { ...workflow, is_simple_workflow: false },
    { ...workflow, version: 4 },
  ]) {
    const { provider, requests } = fixture({ config });
    await assert.rejects(provider.confirmSandbox(), safeError("CONFIGURATION"));
    assert.equal(requests.some(({ init }) => init?.method === "POST"), false);
  }
  const { provider } = fixture({ createVersion: 4 });
  await assert.rejects(provider.createSession({ attemptId, callbackURL: "http://localhost:3000/onboarding/age-verification/return" }), safeError("INVALID_RESPONSE"));
});

test("a published age-assurance graph passes setup and can start a hosted sandbox session", async () => {
  const { provider, requests } = fixture({ config: {
    ...workflow, workflow_type: null, is_simple_workflow: false,
    workflow_graph: { start_node: "age", nodes: {
      age: { node_type: "feature", feature: "AGE_ESTIMATION", next: "route", config: {
        face_liveness_method: "FLASHING", minimum_age_threshold: 18,
        enable_id_verification_fallback: true,
        borderline_minimum_age_threshold: 15, borderline_maximum_age_threshold: 25,
      } },
      route: { node_type: "branch", branches: [{ goto: "document", rules: [] }, { goto: "result", rules: [] }] },
      document: { node_type: "feature", feature: "OCR", config: { minimum_age: 18, minimum_age_action: "DECLINE" }, next: "result" },
      result: { node_type: "status", session_status: "Determine" },
    } },
  } });
  await provider.confirmSandbox();
  assert.equal(requests.some(({ init }) => init?.method === "POST"), false);
  const result = await provider.createSession({ attemptId, callbackURL: "http://localhost:3000/onboarding/age-verification/return" });
  assert.equal(result.status, "PENDING");
  assert.equal(result.hostedUrl, "https://verify.didit.me/session/test_session_token");
  assert.equal(requests.filter(({ init }) => init?.method === "POST").length, 1);
});

test("authoritative decision requires exact session, opaque member binding, workflow, sandbox and user kind", async () => {
  for (const changes of [
    { session_id: "20000000-0000-4000-8000-000000000099" },
    { vendor_data: "another-member-attempt" },
    { workflow_id: "10000000-0000-4000-8000-000000000099" },
    { environment: "live" }, { environment: undefined }, { session_kind: "business" },
  ]) {
    const { provider } = fixture({ result: decision(changes) });
    await assert.rejects(provider.getDecision({ sessionId, attemptId }), safeError("INVALID_RESPONSE"));
  }
});

test("only safe challenge-age evidence or an adult document bound to a live face can approve", async () => {
  const clear = fixture();
  const result = await clear.provider.getDecision({ sessionId, attemptId });
  assert.equal(result.status, "APPROVED");
  assert.deepEqual(Object.keys(result).sort(), ["environment", "expiresAt", "hostedUrl", "sessionId", "status", "vendorData", "workflowId", "workflowVersion"]);

  const fallback = fixture({ result: decision({
    features: ["AGE_ESTIMATION", "ID_VERIFICATION", "FACE_MATCH"],
    liveness_checks: [{ status: "Approved", method: "ACTIVE_3D", score: 95, age_estimation: 17 }],
    id_verifications: [{ status: "Approved", age: 19, date_of_birth: "not-returned-or-retained" }],
    face_matches: [{ status: "Approved", score: 90 }],
  }) });
  assert.equal((await fallback.provider.getDecision({ sessionId, attemptId })).status, "APPROVED");
  for (const changes of [
    { features: ["PHONE"] }, { liveness_checks: null },
    { liveness_checks: [{ status: "Declined", method: "PASSIVE", score: 95, age_estimation: 30 }] },
    { liveness_checks: [{ status: "Approved", method: "PASSIVE", score: 1, age_estimation: 30 }] },
    { liveness_checks: [{ status: "Approved", method: "PASSIVE", score: 95, age_estimation: 24.9 }] },
    { liveness_checks: [{ status: "Approved", method: "PASSIVE", score: 95, age_estimation: null }] },
    { status_override: { actor: "manual" } },
  ]) {
    const { provider } = fixture({ result: decision(changes) });
    assert.notEqual((await provider.getDecision({ sessionId, attemptId })).status, "APPROVED");
  }
});

test("inconclusive estimates differ from confirmed under-18 documents; pending fallback stays pending", async () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ status: "In Progress", liveness_checks: [{ status: "Approved", method: "PASSIVE", score: 95, age_estimation: 17 }] }, "PENDING"],
    [{ status: "Approved", liveness_checks: [{ status: "Approved", method: "PASSIVE", score: 95, age_estimation: 17 }] }, "INCONCLUSIVE"],
    [{ status: "Approved", id_verifications: [{ status: "Approved", age: 17 }] }, "DECLINED"],
    [{ status: "In Review" }, "IN_REVIEW"], [{ status: "Abandoned" }, "ABANDONED"],
    [{ status: "Expired" }, "EXPIRED"], [{ status: "Kyc Expired" }, "EXPIRED"],
    [{ status: "Resubmitted" }, "PENDING"], [{ status: "Declined" }, "DECLINED"],
  ];
  for (const [changes, expected] of cases) {
    const { provider } = fixture({ result: decision(changes) });
    assert.equal((await provider.getDecision({ sessionId, attemptId })).status, expected);
  }
});

test("untrusted callback URLs and external hosted origins never become redirects", async () => {
  const { provider, requests } = fixture();
  await assert.rejects(provider.createSession({ attemptId, callbackURL: "https://attacker.example/onboarding/age-verification/return" }), safeError("CONFIGURATION"));
  assert.equal(requests.length, 0);
  const external = fixture({ result: decision({ session_url: "https://attacker.example/session/test" }) });
  await assert.rejects(external.provider.getDecision({ sessionId, attemptId }), safeError("INVALID_RESPONSE"));
});

test("provider errors expose neither underlying payloads nor credentials", async () => {
  const provider = createDiditProvider({
    env,
    fetch: async () => { throw new Error("sensitive-injected-provider-details"); },
  });
  await assert.rejects(provider.confirmSandbox(), (error: unknown) => {
    assert.ok(error instanceof DiditError);
    assert.equal(error.code, "UNAVAILABLE");
    assert.equal(error.message.includes("sensitive-injected-provider-details"), false);
    assert.equal(error.message.includes(env.DIDIT_API_KEY), false);
    return true;
  });
});

test("a forbidden sandbox probe identifies Webhooks Read permission without exposing the response or key", async () => {
  let requests = 0;
  const provider = createDiditProvider({
    env,
    fetch: async (_input, init) => {
      requests++;
      assert.equal(init?.method, "GET");
      return Response.json({ detail: "sensitive-provider-response-do-not-display" }, { status: 403 });
    },
  });
  await assert.rejects(provider.confirmSandbox(), (error: unknown) => {
    assert.ok(error instanceof DiditError);
    assert.equal(error.code, "CONFIGURATION");
    assert.equal(error.setupIssue, "WEBHOOKS_FORBIDDEN");
    const message = setupIssueMessage(error.setupIssue);
    assert.ok(message?.includes("Webhooks Read"));
    assert.ok(message?.includes("403"));
    assert.equal(message?.includes("sensitive-provider-response"), false);
    assert.equal(message?.includes(env.DIDIT_API_KEY), false);
    return true;
  });
  assert.equal(requests, 1);
});

test("setup diagnoses distinguish missing local values from unavailable mode proof", async () => {
  for (const [changes, issue] of [
    [{ DIDIT_API_KEY: "" }, "API_KEY_MISSING"],
    [{ DIDIT_UK_WORKFLOW_ID: "not-a-workflow-uuid" }, "WORKFLOW_ID_INVALID"],
    [{ DIDIT_UK_WORKFLOW_VERSION: "" }, "WORKFLOW_VERSION_INVALID"],
    [{ AGE_VERIFICATION_CHALLENGE_AGE: "17" }, "CHALLENGE_AGE_INVALID"],
  ] as const) {
    assert.throws(() => createDiditProvider({ env: { ...env, ...changes } }), (error: unknown) =>
      error instanceof DiditError && error.setupIssue === issue);
  }
  const empty = fixture({ destinations: [] });
  await assert.rejects(empty.provider.confirmSandbox(), (error: unknown) =>
    error instanceof DiditError && error.setupIssue === "SANDBOX_MODE_UNCONFIRMED");
  const live = fixture({ destinations: [{ environment: "live" }] });
  await assert.rejects(live.provider.confirmSandbox(), (error: unknown) =>
    error instanceof DiditError && error.setupIssue === "LIVE_API_KEY");
  for (const untrusted of ["__proto__", "toString", "sensitive-provider-response", null, {}]) {
    assert.equal(setupIssueMessage(untrusted), undefined);
  }
});
