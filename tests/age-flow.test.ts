import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  agePolicyVersion, createAgeVerificationFlow,
  type AgeProvider, type ProviderAgeResult,
} from "../lib/age-verification/flow";
import type {
  AgeVerificationRecord, createAgeVerificationRepository,
} from "../lib/age-verification/repository";
import { setupIssueMessage } from "../lib/age-verification/setup-issues";
import type { AgeSandboxEnvironment } from "../lib/age-verification/environment";

type Repository = ReturnType<typeof createAgeVerificationRepository>;
type Country = "GB" | "unsupported" | "unknown";
const terminal = new Set(["APPROVED", "DECLINED", "INCONCLUSIVE", "ABANDONED", "EXPIRED"]);

// A small atomic fixture store supplies the repository port. The actual
// PostgreSQL reservation/CAS constraints are exercised separately by the DB
// integration suite; these tests exercise orchestration and provider calls.
function fixture() {
  const rows = new Map<string, AgeVerificationRecord>();
  let clock = new Date("2026-12-08T12:00:00.000Z");
  let connectionCountry: Country = "GB";
  let sandboxEnvironment: AgeSandboxEnvironment | null = { mode: "local", origin: "http://localhost:3000", policyScope: "local" };
  const calls = { country: 0, provider: 0, confirm: 0, reserve: 0, create: [] as string[], decision: [] as string[] };
  const copy = (row: AgeVerificationRecord) => ({ ...row });
  const repository: Repository = {
    async getCurrentAgeVerification(userId) {
      const row = rows.get(userId);
      return row ? copy(row) : null;
    },
    async reserveAgeVerification(input) {
      calls.reserve++;
      const old = rows.get(input.userId);
      if (old) {
        const sameScope = old.environment === input.environment && old.country === input.country &&
          old.policyVersion === input.policyVersion && old.workflowId === input.workflowId;
        const canReclaim = old.status === "CREATING" && sameScope &&
          (!old.lastCheckedAt || input.now.getTime() - old.lastCheckedAt.getTime() >= 30_000);
        if (canReclaim) {
          const row = { ...old, lastCheckedAt: input.now, updatedAt: input.now };
          rows.set(input.userId, row);
          return { claimed: true, record: copy(row) };
        }
        const stalePolicy = old.environment === input.environment && old.country === input.country &&
          (old.workflowId !== input.workflowId || old.policyVersion !== input.policyVersion);
        if (input.replaceAttemptId !== old.attemptId || (!terminal.has(old.status) && !stalePolicy)) {
          return { claimed: false, record: copy(old) };
        }
      }
      const row: AgeVerificationRecord = {
        userId: input.userId, attemptId: randomUUID(), sessionId: null,
        environment: input.environment, country: input.country,
        policyVersion: input.policyVersion, workflowId: input.workflowId,
        status: "CREATING", startedAt: input.now, updatedAt: input.now,
        expiresAt: input.expiresAt, lastCheckedAt: input.now,
      };
      rows.set(input.userId, row);
      return { claimed: true, record: copy(row) };
    },
    async attachAgeSession(input) {
      const old = rows.get(input.userId);
      if (!old || old.attemptId !== input.attemptId || old.sessionId || old.status !== "CREATING") return false;
      rows.set(input.userId, { ...old, sessionId: input.sessionId, expiresAt: input.expiresAt, status: "PENDING", lastCheckedAt: null });
      return true;
    },
    async claimDecisionCheck(input) {
      const old = rows.get(input.userId);
      assert.ok(old, "The fixture requires a current owned attempt before polling.");
      if (old.attemptId !== input.attemptId || !old.sessionId || !["PENDING", "IN_REVIEW"].includes(old.status) ||
        (old.lastCheckedAt && input.now.getTime() - old.lastCheckedAt.getTime() < input.cooldownMs)) {
        return { claimed: false, record: copy(old) };
      }
      const row = { ...old, lastCheckedAt: input.now, updatedAt: input.now };
      rows.set(input.userId, row);
      return { claimed: true, record: copy(row) };
    },
    async applyAgeDecision(input) {
      const old = rows.get(input.userId);
      if (!old || old.attemptId !== input.attemptId || old.sessionId !== input.sessionId ||
        old.lastCheckedAt?.getTime() !== input.checkedAt.getTime() || !["PENDING", "IN_REVIEW"].includes(old.status)) return false;
      rows.set(input.userId, { ...old, status: input.status, expiresAt: input.expiresAt ?? old.expiresAt, updatedAt: input.checkedAt });
      return true;
    },
  };
  const sessions = new Map<string, string>();
  let decision: (input: { sessionId: string; attemptId: string }) => Promise<ProviderAgeResult>;
  const provider: AgeProvider = {
    workflowId: "fixture-uk-workflow",
    workflowVersion: 1,
    challengeAge: 25,
    async confirmSandbox() { calls.confirm++; },
    async createSession({ attemptId }) {
      calls.create.push(attemptId);
      const sessionId = sessions.get(attemptId) ?? randomUUID();
      sessions.set(attemptId, sessionId);
      return result({ sessionId, vendorData: attemptId, hostedUrl: "https://verify.didit.me/session/fixture" });
    },
    async getDecision(input) {
      calls.decision.push(input.sessionId);
      return decision(input);
    },
  };
  function result(overrides: Partial<ProviderAgeResult> = {}): ProviderAgeResult {
    return {
      sessionId: "fixture-session", vendorData: "fixture-attempt", environment: "sandbox",
      workflowId: provider.workflowId, workflowVersion: provider.workflowVersion,
      status: "PENDING", expiresAt: new Date(clock.getTime() + 3_600_000), ...overrides,
    };
  }
  decision = async ({ sessionId, attemptId }) => result({ sessionId, vendorData: attemptId });
  const flow = createAgeVerificationFlow({
    repository,
    // Each request captures its configuration, like the runtime provider
    // factory. A later configuration change cannot mutate an in-flight call.
    provider: () => { calls.provider++; return { ...provider }; },
    country: async () => { calls.country++; return connectionCountry; },
    sandboxEnvironment: () => sandboxEnvironment,
    callbackURL: () => "http://localhost:3000/onboarding/age-verification/return",
    now: () => new Date(clock),
  });
  function seed(userId: string, overrides: Partial<AgeVerificationRecord> = {}) {
    const row: AgeVerificationRecord = {
      userId, attemptId: randomUUID(), sessionId: randomUUID(), environment: "sandbox", country: "GB",
      policyVersion: agePolicyVersion(provider), workflowId: provider.workflowId, status: "PENDING",
      startedAt: new Date(clock), updatedAt: new Date(clock), lastCheckedAt: null,
      expiresAt: new Date(clock.getTime() + 3_600_000), ...overrides,
    };
    rows.set(userId, row);
    return row;
  }
  return {
    rows, calls, repository, provider, sessions, flow, result, seed,
    advance: (milliseconds: number) => { clock = new Date(clock.getTime() + milliseconds); },
    country: (value: Country) => { connectionCountry = value; },
    local: (value: boolean) => {
      sandboxEnvironment = value ? { mode: "local", origin: "http://localhost:3000", policyScope: "local" } : null;
      provider.policyScope = value ? "local" : undefined;
    },
    railway: (origin = "https://www.sharemyfantasy.com") => {
      sandboxEnvironment = { mode: "railway", origin, policyScope: `railway-sandbox:${origin}` };
      provider.policyScope = sandboxEnvironment.policyScope;
    },
    decide: (callback: typeof decision) => { decision = callback; },
  };
}

test("unsupported, unknown and disabled requests remain locked with zero provider sessions or rows", async () => {
  for (const country of ["unsupported", "unknown"] as const) {
    const context = fixture();
    context.country(country);
    assert.equal((await context.flow.getAgeVerificationState("member")).status, country);
    assert.equal((await context.flow.startAgeVerification("member")).kind, "state");
    assert.equal((await context.flow.recheckAgeVerification("member")).status, country);
    assert.equal(context.calls.provider, 0);
    assert.equal(context.calls.reserve, 0);
    assert.equal(context.calls.create.length, 0);
    assert.equal(context.rows.size, 0);
  }
  const production = fixture();
  production.local(false);
  production.seed("member", { status: "APPROVED" });
  assert.equal((await production.flow.getAgeVerificationState("member")).status, "configuration_error");
  assert.equal((await production.flow.startAgeVerification("new-member")).kind, "state");
  assert.equal(production.calls.provider, 0);
  assert.equal(production.calls.create.length, 0);
  assert.equal(production.rows.size, 1);
});

test("disabled runtime is diagnosed before country lookup and rejects an existing pass", async () => {
  const context = fixture();
  context.railway();
  context.seed("member", { status: "APPROVED" });
  context.local(false);
  context.country("unknown");
  const state = await context.flow.getAgeVerificationState("member");
  assert.equal(state.status, "configuration_error");
  assert.equal(state.setupIssue, "LOCAL_ONLY");
  assert.equal(state.sandbox, false);
  assert.equal(state.localSandbox, false);
  assert.equal(state.hostedSandbox, false);
  assert.equal((await context.flow.startAgeVerification("member")).kind, "state");
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "configuration_error");
  assert.equal(context.calls.country, 0);
  assert.equal(context.calls.provider, 0);
  assert.equal(context.calls.reserve, 0);
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.get("member")?.status, "APPROVED");
});

test("Railway Sandbox refreshes do not create sessions and a returning scoped pass remains valid", async () => {
  const context = fixture();
  context.railway();
  const unverified = await context.flow.getAgeVerificationState("new-member");
  assert.equal(unverified.status, "unverified");
  assert.equal(unverified.sandbox, true);
  assert.equal(unverified.localSandbox, false);
  assert.equal(unverified.hostedSandbox, true);
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.size, 0);

  const pass = context.seed("member", { status: "APPROVED" });
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "verified");
  assert.equal((await context.flow.startAgeVerification("member")).kind, "state");
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.get("member")?.attemptId, pass.attemptId);
});

test("a local pass cannot unlock Railway and a hosted-origin change requires fresh verification", async () => {
  const context = fixture();
  const localPass = context.seed("member", { status: "APPROVED" });
  assert.equal(localPass.policyVersion, "uk-18-v1:workflow-1:challenge-25");
  context.railway();
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "policy_changed");
  assert.equal(context.calls.create.length, 0);
  assert.equal((await context.flow.startAgeVerification("member")).kind, "redirect");
  const railwayAttempt = context.rows.get("member")!;
  assert.notEqual(railwayAttempt.attemptId, localPass.attemptId);
  assert.equal(railwayAttempt.policyVersion, "uk-18-v1:workflow-1:challenge-25:scope-railway-sandbox:https://www.sharemyfantasy.com");
  context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "APPROVED" }));
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "verified");

  context.railway("https://preview.sharemyfantasy.com");
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "policy_changed");
  assert.equal(context.calls.create.length, 1);
  assert.equal((await context.flow.startAgeVerification("member")).kind, "redirect");
  assert.notEqual(context.rows.get("member")?.attemptId, railwayAttempt.attemptId);
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "verified");
  assert.equal(context.calls.create.length, 2);

  context.local(true);
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "policy_changed");
});

test("Railway requires confirmed Sandbox mode and a current GB connection even for an approved pass", async () => {
  const context = fixture();
  context.railway();
  context.seed("member", { status: "APPROVED" });
  context.provider.confirmSandbox = async () => { throw { code: "CONFIGURATION", setupIssue: "LIVE_API_KEY" }; };
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "configuration_error");
  assert.equal((await context.flow.startAgeVerification("member")).kind, "state");
  assert.equal(context.calls.create.length, 0);
  context.provider.confirmSandbox = async () => {};
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "verified");
  for (const country of ["unsupported", "unknown"] as const) {
    context.country(country);
    const before = context.calls.provider;
    assert.equal((await context.flow.getAgeVerificationState("member")).status, country);
    assert.equal((await context.flow.startAgeVerification("member")).kind, "state");
    assert.equal(context.calls.provider, before);
    assert.equal(context.calls.create.length, 0);
  }
});

test("view refresh never creates a session and a valid returning member starts no new check", async () => {
  const context = fixture();
  for (let refresh = 0; refresh < 3; refresh++) {
    assert.equal((await context.flow.getAgeVerificationState("new-member")).status, "unverified");
  }
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.size, 0);
  const approved = context.seed("returning", { status: "APPROVED" });
  assert.equal((await context.flow.getAgeVerificationState("returning")).status, "verified");
  assert.equal((await context.flow.startAgeVerification("returning")).kind, "state");
  assert.equal(context.calls.reserve, 0);
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.get("returning")?.attemptId, approved.attemptId);
});

test("country is resolved again before every access, including a previous GB pass", async () => {
  const context = fixture();
  context.seed("returning", { status: "APPROVED" });
  assert.equal((await context.flow.getAgeVerificationState("returning")).status, "verified");
  context.country("unsupported");
  assert.equal((await context.flow.getAgeVerificationState("returning")).status, "unsupported");
  assert.equal((await context.flow.recheckAgeVerification("returning")).status, "unsupported");
  assert.equal((await context.flow.startAgeVerification("returning")).kind, "state");
  assert.equal(context.calls.create.length, 0);
});

test("expired, wrong-policy, wrong-workflow and wrong-environment passes do not grant access", async () => {
  const variations: Partial<AgeVerificationRecord>[] = [
    { expiresAt: new Date("2026-12-08T11:00:00.000Z") },
    { policyVersion: "uk-18-v0" },
    { workflowId: "another-workflow" },
    { environment: "live" as "sandbox" },
    { country: "FR" as "GB" },
  ];
  for (const variation of variations) {
    const context = fixture();
    context.seed("member", { status: "APPROVED", ...variation });
    assert.notEqual((await context.flow.getAgeVerificationState("member")).status, "verified");
    assert.equal(context.calls.create.length, 0);
  }
  const versionChanged = fixture();
  versionChanged.seed("member", { status: "APPROVED" });
  versionChanged.provider.workflowVersion = 2;
  assert.equal((await versionChanged.flow.getAgeVerificationState("member")).status, "policy_changed");
});

test("two simultaneous starts create exactly one active hosted session", async () => {
  const context = fixture();
  const results = await Promise.all([
    context.flow.startAgeVerification("member"), context.flow.startAgeVerification("member"),
  ]);
  assert.equal(context.calls.create.length, 1);
  assert.equal(context.sessions.size, 1);
  assert.equal(results.filter((result) => result.kind === "redirect").length, 1);
  assert.equal(context.rows.get("member")?.status, "PENDING");
});

test("changed workflow, version or challenge age offers an explicit restart for every old active state and pass", async () => {
  const changes = [
    (provider: AgeProvider) => { provider.workflowId = "replacement-uk-workflow"; },
    (provider: AgeProvider) => { provider.workflowVersion = 2; },
    (provider: AgeProvider) => { provider.challengeAge = 30; },
  ];
  for (const status of ["CREATING", "PENDING", "IN_REVIEW", "APPROVED"] as const) {
    for (const change of changes) {
      const context = fixture();
      const old = context.seed("member", { status, ...(status === "CREATING" ? { sessionId: null } : {}) });
      change(context.provider);
      const changed = await context.flow.getAgeVerificationState("member");
      assert.equal(changed.status, "policy_changed");
      assert.equal(changed.canStart, true);
      assert.equal(changed.canRecheck, false);
      assert.equal((await context.flow.recheckAgeVerification("member")).status, "policy_changed");
      assert.equal(context.calls.create.length, 0);
      assert.equal(context.calls.decision.length, 0);
      assert.equal(context.rows.get("member")?.attemptId, old.attemptId);

      const starts = await Promise.all([
        context.flow.startAgeVerification("member"), context.flow.startAgeVerification("member"),
      ]);
      assert.equal(context.calls.create.length, 1);
      assert.equal(starts.filter((result) => result.kind === "redirect").length, 1);
      const replacement = context.rows.get("member")!;
      assert.notEqual(replacement.attemptId, old.attemptId);
      assert.equal(replacement.workflowId, context.provider.workflowId);
      assert.equal(replacement.policyVersion, agePolicyVersion(context.provider));
      assert.equal(replacement.status, "PENDING");
      context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "APPROVED" }));
      assert.equal((await context.flow.recheckAgeVerification("member")).status, "verified");
    }
  }
});

test("genuine setup failures are distinct from an old member policy and cannot start a replacement", async () => {
  const context = fixture();
  const old = context.seed("member");
  context.provider.workflowVersion = 2;
  context.provider.confirmSandbox = async () => { throw { code: "CONFIGURATION", setupIssue: "WORKFLOW_NOT_FOUND" }; };
  const state = await context.flow.getAgeVerificationState("member");
  assert.equal(state.status, "configuration_error");
  assert.equal(state.canStart, false);
  const started = await context.flow.startAgeVerification("member");
  assert.ok(started.kind === "state" && started.state.status === "configuration_error");
  assert.equal(context.calls.reserve, 0);
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.get("member")?.attemptId, old.attemptId);
});

test("a late old-policy create cannot attach or redirect after an explicit replacement", async () => {
  const context = fixture();
  const originalCreate = context.provider.createSession;
  let releaseOld: (() => void) | undefined;
  let first = true;
  context.provider.createSession = async (input) => {
    const result = await originalCreate(input);
    if (first) {
      first = false;
      await new Promise<void>((resolve) => { releaseOld = resolve; });
    }
    return result;
  };
  const oldStart = context.flow.startAgeVerification("member");
  for (let turn = 0; turn < 10 && !releaseOld; turn++) await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(releaseOld, "The old provider create must be in flight.");
  const oldId = context.rows.get("member")!.attemptId;
  context.provider.workflowVersion = 2;
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "policy_changed");
  assert.equal((await context.flow.startAgeVerification("member")).kind, "redirect");
  const replacement = context.rows.get("member")!;
  assert.notEqual(replacement.attemptId, oldId);
  releaseOld();
  assert.equal((await oldStart).kind, "state");
  assert.equal(context.rows.get("member")?.attemptId, replacement.attemptId);
  assert.equal(context.rows.get("member")?.sessionId, replacement.sessionId);
  assert.equal(context.rows.get("member")?.status, "PENDING");
});

test("a late old-policy approval cannot overwrite a successfully verified replacement", async () => {
  const context = fixture();
  const old = context.seed("member");
  let releaseOld: ((result: ProviderAgeResult) => void) | undefined;
  context.decide(() => new Promise((resolve) => { releaseOld = resolve; }));
  const oldCheck = context.flow.recheckAgeVerification("member");
  for (let turn = 0; turn < 10 && !releaseOld; turn++) await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(releaseOld, "The old provider decision must be in flight.");
  context.provider.challengeAge = 30;
  assert.equal((await context.flow.startAgeVerification("member")).kind, "redirect");
  const replacement = context.rows.get("member")!;
  context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "APPROVED" }));
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "verified");
  releaseOld(context.result({
    sessionId: old.sessionId!, vendorData: old.attemptId, workflowId: old.workflowId,
    workflowVersion: 1, status: "APPROVED",
  }));
  assert.notEqual((await oldCheck).status, "verified");
  assert.equal(context.rows.get("member")?.attemptId, replacement.attemptId);
  assert.equal(context.rows.get("member")?.policyVersion, agePolicyVersion(context.provider));
  assert.equal(context.rows.get("member")?.status, "APPROVED");
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "verified");
});

test("old or foreign browser returns cannot poll or approve the current replacement session", async () => {
  const context = fixture();
  const old = context.seed("member");
  context.provider.workflowVersion = 2;
  assert.equal((await context.flow.startAgeVerification("member")).kind, "redirect");
  const replacement = context.rows.get("member")!;
  assert.notEqual(replacement.sessionId, old.sessionId);
  context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "APPROVED" }));

  for (const callbackSession of [old.sessionId!, randomUUID()]) {
    assert.equal((await context.flow.recheckAgeVerification("member", callbackSession)).status, "pending");
    assert.equal(context.calls.decision.length, 0);
    assert.equal(context.rows.get("member")?.attemptId, replacement.attemptId);
    assert.equal(context.rows.get("member")?.lastCheckedAt, null);
    assert.equal(context.rows.get("member")?.status, "PENDING");
  }

  assert.equal((await context.flow.recheckAgeVerification("member", replacement.sessionId!)).status, "verified");
  assert.equal(context.calls.decision.length, 1);
  assert.equal(context.calls.decision[0], replacement.sessionId);
  // Repeated current-session returns remain idempotent after the pass.
  assert.equal((await context.flow.recheckAgeVerification("member", replacement.sessionId!)).status, "verified");
  assert.equal(context.calls.decision.length, 1);
});

test("an ambiguous create retries the same opaque reference only after its lease", async () => {
  const context = fixture();
  const create = context.provider.createSession;
  let first = true;
  context.provider.createSession = async (input) => {
    const result = await create(input);
    if (first) { first = false; throw new Error("Fixture lost the create response."); }
    return result;
  };
  const failed = await context.flow.startAgeVerification("member");
  assert.ok(failed.kind === "state" && failed.state.status === "provider_unavailable");
  const initialReference = context.rows.get("member")?.attemptId;
  assert.equal(context.rows.get("member")?.status, "CREATING");
  await context.flow.startAgeVerification("member");
  assert.equal(context.calls.create.length, 1);
  context.advance(31_000);
  assert.equal((await context.flow.startAgeVerification("member")).kind, "redirect");
  assert.equal(context.calls.create.length, 2);
  assert.equal(new Set(context.calls.create).size, 1);
  assert.equal(context.sessions.size, 1);
  assert.equal(context.rows.get("member")?.attemptId, initialReference);
});

test("foreign vendor, session, workflow, version and live results cannot approve an owned attempt", async () => {
  const mismatches: Partial<ProviderAgeResult>[] = [
    { vendorData: "another-members-attempt" },
    { sessionId: "another-members-session" },
    { workflowId: "another-workflow" },
    { workflowVersion: 2 },
    { environment: "live" as "sandbox" },
  ];
  for (const mismatch of mismatches) {
    const context = fixture();
    const owned = context.seed("member");
    const other = context.seed("another-member");
    context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "APPROVED", ...mismatch }));
    assert.equal((await context.flow.recheckAgeVerification("member")).status, "configuration_error");
    assert.equal(context.rows.get("member")?.status, "PENDING");
    assert.equal(context.rows.get("member")?.attemptId, owned.attemptId);
    assert.equal(context.rows.get("another-member")?.attemptId, other.attemptId);
    assert.equal(context.rows.get("another-member")?.status, "PENDING");
    assert.notEqual((await context.flow.getAgeVerificationState("member")).status, "verified");
  }
});

test("a mismatched create response is never attached or redirected", async () => {
  const context = fixture();
  context.provider.createSession = async () => context.result({ vendorData: "foreign-attempt", hostedUrl: "https://verify.didit.me/session/fixture" });
  const result = await context.flow.startAgeVerification("member");
  assert.ok(result.kind === "state" && result.state.status === "configuration_error");
  assert.equal(context.rows.get("member")?.sessionId, null);
  assert.equal(context.rows.get("member")?.status, "CREATING");
});

test("repeat callbacks and bounded rechecks reuse one session and a terminal pass is idempotent", async () => {
  const context = fixture();
  const owned = context.seed("member");
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "pending");
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "pending");
  assert.equal(context.calls.decision.length, 1);
  context.advance(15_000);
  context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "APPROVED" }));
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "verified");
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "verified");
  assert.equal(context.calls.decision.length, 2);
  assert.ok(context.calls.decision.every((sessionId) => sessionId === owned.sessionId));
  assert.equal(context.calls.create.length, 0);
});

test("a slower old decision cannot overwrite a newer authoritative result", async () => {
  const context = fixture();
  const owned = context.seed("member");
  let resolveOld: ((value: ProviderAgeResult) => void) | undefined;
  context.decide(() => new Promise((resolve) => { resolveOld = resolve; }));
  const oldCheck = context.flow.recheckAgeVerification("member");
  // Wait for the first decision call, without relying on arbitrary sleeps.
  for (let turn = 0; turn < 10 && !resolveOld; turn++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.ok(resolveOld, "The owned pending attempt must reach a decision request.");
  context.advance(16_000);
  context.decide(async ({ sessionId, attemptId }) => context.result({ sessionId, vendorData: attemptId, status: "DECLINED" }));
  assert.equal((await context.flow.recheckAgeVerification("member")).status, "declined");
  resolveOld(context.result({ sessionId: owned.sessionId!, vendorData: owned.attemptId, status: "APPROVED" }));
  assert.equal((await oldCheck).status, "declined");
  assert.equal(context.rows.get("member")?.status, "DECLINED");
});

test("configuration and provider failures remain recoverable and never manufacture a pass", async () => {
  const context = fixture();
  context.provider.confirmSandbox = async () => { throw { code: "CONFIGURATION" }; };
  assert.equal((await context.flow.getAgeVerificationState("member")).status, "configuration_error");
  assert.equal(context.rows.size, 0);
  assert.equal(context.calls.create.length, 0);
  const unavailable = fixture();
  unavailable.seed("member");
  unavailable.decide(async () => { throw new Error("Fixture provider unavailable."); });
  const state = await unavailable.flow.recheckAgeVerification("member");
  assert.equal(state.status, "provider_unavailable");
  assert.equal(state.canRecheck, true);
  assert.equal(unavailable.rows.get("member")?.status, "PENDING");
});

test("setup recovery shows only allowlisted issues and enables Start without creating a session", async () => {
  const context = fixture();
  context.provider.confirmSandbox = async () => {
    throw { code: "CONFIGURATION", setupIssue: "WEBHOOKS_FORBIDDEN", message: "private-provider-details" };
  };
  const blocked = await context.flow.getAgeVerificationState("member");
  assert.equal(blocked.status, "configuration_error");
  assert.equal(blocked.setupIssue, "WEBHOOKS_FORBIDDEN");
  assert.ok(setupIssueMessage(blocked.setupIssue)?.includes("Webhooks Read"));
  assert.equal(JSON.stringify(blocked).includes("private-provider-details"), false);
  assert.equal(context.calls.create.length, 0);

  context.provider.confirmSandbox = async () => {
    throw { code: "CONFIGURATION", setupIssue: "untrusted-provider-body" };
  };
  assert.equal((await context.flow.getAgeVerificationState("member")).setupIssue, undefined);
  context.provider.confirmSandbox = async () => {};
  const ready = await context.flow.getAgeVerificationState("member");
  assert.equal(ready.status, "unverified");
  assert.equal(ready.canStart, true);
  assert.equal(ready.setupIssue, undefined);
  assert.equal(context.calls.create.length, 0);
  assert.equal(context.rows.size, 0);
});
