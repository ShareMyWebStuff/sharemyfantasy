import "server-only";
import type { createAgeVerificationRepository, AgeVerificationRecord, AgeVerificationStatus } from "./repository";
import { isDiditSetupIssue, type DiditSetupIssue } from "./setup-issues";
import type { AgeSandboxEnvironment } from "./environment";

export type AgeVerificationView = Readonly<{
  status: "unverified" | "pending" | "in_review" | "declined" | "inconclusive" |
    "abandoned" | "expired" | "verified" | "unsupported" | "unknown" |
    "configuration_error" | "provider_unavailable" | "policy_changed";
  canStart: boolean;
  canRecheck: boolean;
  localSandbox: boolean;
  sandbox: boolean;
  hostedSandbox: boolean;
  retryAfterSeconds?: number;
  setupIssue?: DiditSetupIssue;
}>;

export type ProviderAgeResult = {
  sessionId: string;
  workflowId: string;
  workflowVersion: number;
  vendorData: string;
  environment: "sandbox";
  status: Exclude<AgeVerificationStatus, "CREATING">;
  hostedUrl?: string;
  expiresAt?: Date;
};

export type AgeProvider = {
  workflowId: string;
  workflowVersion: number;
  challengeAge: number;
  policyScope?: string;
  confirmSandbox(): Promise<void>;
  createSession(input: { attemptId: string; callbackURL: string }): Promise<ProviderAgeResult>;
  getDecision(input: { sessionId: string; attemptId: string }): Promise<ProviderAgeResult>;
};

type Dependencies = {
  repository: ReturnType<typeof createAgeVerificationRepository>;
  provider: () => AgeProvider;
  country: () => Promise<"GB" | "unsupported" | "unknown">;
  sandboxEnvironment: () => AgeSandboxEnvironment | null;
  callbackURL: () => string;
  now?: () => Date;
};

const hour = 60 * 60 * 1000;
const pollCooldown = 15_000;
const active = new Set<AgeVerificationStatus>(["CREATING", "PENDING", "IN_REVIEW"]);

export function agePolicyVersion(provider: Pick<AgeProvider, "workflowVersion" | "challengeAge" | "policyScope">): string {
  const policy = `uk-18-v1:workflow-${provider.workflowVersion}:challenge-${provider.challengeAge}`;
  // Preserve existing localhost passes, while a Railway pass is bound to its
  // explicit runtime mode and canonical public origin, even in a shared DB.
  return !provider.policyScope || provider.policyScope === "local"
    ? policy : `${policy}:scope-${provider.policyScope}`;
}

// Provider-neutral orchestration. A future provider can implement this narrow
// port without changing registration, member identity or the access boundary.
export function createAgeVerificationFlow(dependencies: Dependencies) {
  const now = dependencies.now ?? (() => new Date());
  const repo = dependencies.repository;
  const view = (status: AgeVerificationView["status"], extra: Partial<AgeVerificationView> = {}): AgeVerificationView => {
    const sandbox = dependencies.sandboxEnvironment();
    return {
      status, canStart: false, canRecheck: false,
      sandbox: sandbox !== null, localSandbox: sandbox?.mode === "local", hostedSandbox: sandbox?.mode === "railway",
      ...extra,
    };
  };
  const failure = (error: unknown, record?: AgeVerificationRecord | null): AgeVerificationView => {
    const configuration = typeof error === "object" && error !== null && "code" in error && error.code === "CONFIGURATION";
    const setupIssue = typeof error === "object" && error !== null && "setupIssue" in error && isDiditSetupIssue(error.setupIssue) ? error.setupIssue : undefined;
    return view(configuration ? "configuration_error" : "provider_unavailable", {
      canStart: !configuration && Boolean(record),
      canRecheck: !configuration && Boolean(record?.sessionId) && Boolean(record && active.has(record.status)),
      retryAfterSeconds: record?.status === "CREATING" ? retryIn(record, 30_000) : 15,
      ...(setupIssue ? { setupIssue } : {}),
    });
  };
  function retryIn(record: AgeVerificationRecord, cooldown: number): number {
    return record.lastCheckedAt ? Math.max(0, Math.ceil((record.lastCheckedAt.getTime() + cooldown - now().getTime()) / 1000)) : 0;
  }
  function matches(record: AgeVerificationRecord, provider: AgeProvider): boolean {
    return record.environment === "sandbox" && record.country === "GB" &&
      record.workflowId === provider.workflowId && record.policyVersion === agePolicyVersion(provider);
  }
  function recordView(record: AgeVerificationRecord | null, provider: AgeProvider): AgeVerificationView {
    if (!record) return view("unverified", { canStart: true });
    if (!matches(record, provider)) {
      // Configuration has already been confirmed by prepare(). A stored
      // attempt from an older UK policy is recoverable by an explicit start;
      // it is never an age pass and never starts a session during rendering.
      return record.environment === "sandbox" && record.country === "GB"
        ? view("policy_changed", { canStart: true })
        : view("configuration_error");
    }
    if (record.status === "APPROVED") {
      return record.expiresAt > now() ? view("verified") : view("expired", { canStart: true });
    }
    if (record.status === "CREATING") return view("pending", { canStart: true, retryAfterSeconds: retryIn(record, 30_000) });
    if (record.status === "PENDING" || record.status === "IN_REVIEW") {
      return view(record.status === "IN_REVIEW" ? "in_review" : "pending", {
        canStart: true, canRecheck: true, retryAfterSeconds: retryIn(record, pollCooldown),
      });
    }
    const statuses = { DECLINED: "declined", INCONCLUSIVE: "inconclusive", ABANDONED: "abandoned", EXPIRED: "expired" } as const;
    return view(statuses[record.status], { canStart: true });
  }

  async function prepare(userId: string) {
    const sandbox = dependencies.sandboxEnvironment();
    if (!sandbox) return { kind: "state" as const, state: view("configuration_error", { setupIssue: "LOCAL_ONLY" }) };
    const country = await dependencies.country();
    if (country !== "GB") return { kind: "state" as const, state: view(country) };
    try {
      // Scope is determined on the server from the validated runtime. A
      // provider result or browser return cannot choose its access scope.
      const provider = { ...dependencies.provider(), policyScope: sandbox.policyScope };
      await provider.confirmSandbox();
      const record = await repo.getCurrentAgeVerification(userId);
      return { kind: "ready" as const, provider, record };
    } catch (error) {
      return { kind: "state" as const, state: failure(error) };
    }
  }

  function binding(result: ProviderAgeResult, record: AgeVerificationRecord, provider: AgeProvider): boolean {
    return result.sessionId.length > 0 && result.environment === "sandbox" &&
      result.vendorData === record.attemptId && result.workflowId === record.workflowId &&
      result.workflowVersion === provider.workflowVersion &&
      (!record.sessionId || result.sessionId === record.sessionId);
  }

  async function refresh(userId: string, record: AgeVerificationRecord, provider: AgeProvider) {
    if (!record.sessionId || !matches(record, provider) || !active.has(record.status)) {
      return { state: recordView(record, provider) };
    }
    const checkedAt = now();
    const claim = await repo.claimDecisionCheck({ userId, attemptId: record.attemptId, now: checkedAt, cooldownMs: pollCooldown });
    if (!claim.claimed) return { state: recordView(claim.record, provider) };
    try {
      const result = await provider.getDecision({ sessionId: record.sessionId, attemptId: record.attemptId });
      if (!binding(result, record, provider)) return { state: view("configuration_error") };
      const saved = await repo.applyAgeDecision({
        userId, attemptId: record.attemptId, sessionId: record.sessionId,
        checkedAt, status: result.status,
        // A Sandbox pass lasts 24h. Hosted-link expiry is not a pass TTL.
        ...(result.status === "APPROVED" ? { expiresAt: new Date(checkedAt.getTime() + 24 * hour) } : {}),
      });
      const latest = await repo.getCurrentAgeVerification(userId);
      const state = recordView(latest, provider);
      const canResume = saved && latest?.attemptId === record.attemptId && latest.sessionId === result.sessionId &&
        (state.status === "pending" || state.status === "in_review") && (!result.expiresAt || result.expiresAt > now());
      return { state, ...(canResume && result.hostedUrl ? { hostedUrl: result.hostedUrl } : {}) };
    } catch (error) {
      return { state: failure(error, record) };
    }
  }

  async function getAgeVerificationState(userId: string): Promise<AgeVerificationView> {
    const context = await prepare(userId);
    return context.kind === "state" ? context.state : recordView(context.record, context.provider);
  }

  async function recheckAgeVerification(userId: string, expectedSessionId?: string): Promise<AgeVerificationView> {
    const context = await prepare(userId);
    if (context.kind === "state") return context.state;
    if (!context.record) return recordView(null, context.provider);
    // A browser return may only poll the session that caused that return.
    // Compare inside this request's current-attempt snapshot so a late return
    // cannot retarget itself to the member's replacement session. The existing
    // attempt/session CAS also rejects replacement during an in-flight poll.
    if (expectedSessionId !== undefined && context.record.sessionId !== expectedSessionId) {
      return recordView(context.record, context.provider);
    }
    return (await refresh(userId, context.record, context.provider)).state;
  }

  async function startAgeVerification(userId: string): Promise<{ kind: "redirect"; url: string } | { kind: "state"; state: AgeVerificationView }> {
    const context = await prepare(userId);
    if (context.kind === "state") return context;
    const { provider, record } = context;
    const state = recordView(record, provider);
    if (state.status === "verified" || state.status === "configuration_error") return { kind: "state", state };
    if (record?.sessionId && active.has(record.status) && state.status !== "policy_changed") {
      const result = await refresh(userId, record, provider);
      return result.hostedUrl ? { kind: "redirect", url: result.hostedUrl } : { kind: "state", state: result.state };
    }
    try {
      const reservation = await repo.reserveAgeVerification({
        userId, environment: "sandbox", country: "GB", workflowId: provider.workflowId,
        policyVersion: agePolicyVersion(provider), now: now(), expiresAt: new Date(now().getTime() + hour),
        ...(record && (state.status === "policy_changed" || !active.has(record.status)) ? { replaceAttemptId: record.attemptId } : {}),
      });
      if (!reservation.claimed) return { kind: "state", state: recordView(reservation.record, provider) };
      const result = await provider.createSession({ attemptId: reservation.record.attemptId, callbackURL: dependencies.callbackURL() });
      if (!binding(result, reservation.record, provider) || !result.hostedUrl || (result.expiresAt && result.expiresAt <= now())) {
        return { kind: "state", state: view("configuration_error") };
      }
      await repo.attachAgeSession({
        userId, attemptId: reservation.record.attemptId, sessionId: result.sessionId,
        expiresAt: result.expiresAt ?? new Date(now().getTime() + hour),
      });
      const latest = await repo.getCurrentAgeVerification(userId);
      if (!latest || latest.attemptId !== reservation.record.attemptId || latest.sessionId !== result.sessionId) {
        return { kind: "state", state: recordView(latest, provider) };
      }
      return { kind: "redirect", url: result.hostedUrl };
    } catch (error) {
      return { kind: "state", state: failure(error, await repo.getCurrentAgeVerification(userId)) };
    }
  }

  return { getAgeVerificationState, recheckAgeVerification, startAgeVerification };
}
