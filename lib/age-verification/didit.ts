import "server-only";
import type { DiditSetupIssue } from "./setup-issues";
import { isSupportedAgeWorkflow } from "./workflow-policy";

const API_ORIGIN = "https://verification.didit.me";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CALLBACK_PATH = "/onboarding/age-verification/return";
const MINIMUM_LIVENESS_SCORE = 70;
const MINIMUM_FACE_MATCH_SCORE = 60;

export type DiditStatus =
  | "PENDING" | "IN_REVIEW" | "APPROVED" | "DECLINED"
  | "INCONCLUSIVE" | "ABANDONED" | "EXPIRED";

export type DiditResult = Readonly<{
  sessionId: string;
  workflowId: string;
  workflowVersion: number;
  vendorData: string;
  environment: "sandbox";
  status: DiditStatus;
  hostedUrl?: string;
  expiresAt?: Date;
}>;

export class DiditError extends Error {
  constructor(
    public readonly code: "CONFIGURATION" | "UNAVAILABLE" | "INVALID_RESPONSE",
    message: string,
    public readonly setupIssue?: DiditSetupIssue,
  ) {
    super(message);
    this.name = "DiditError";
  }
}

type Environment = Readonly<Record<string, string | undefined>>;
type JsonObject = Record<string, unknown>;

function configurationError(setupIssue: DiditSetupIssue = "SANDBOX_MODE_UNCONFIRMED") {
  return new DiditError("CONFIGURATION", "The local Didit sandbox is not configured or its sandbox mode could not be confirmed.", setupIssue);
}

function invalidResponse() {
  return new DiditError("INVALID_RESPONSE", "Didit returned a result that could not be safely matched to this age check.", "RESPONSE_UNEXPECTED");
}

function object(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonObject : null;
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function date(value: unknown): Date | undefined {
  if (typeof value !== "string") return undefined;
  const result = new Date(value);
  if (!Number.isFinite(result.getTime())) throw invalidResponse();
  return result;
}

function hostedUrl(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== "string") throw invalidResponse();
  let url: URL;
  try { url = new URL(value); } catch { throw invalidResponse(); }
  // Sandbox custom domains are unsupported. Never redirect to an arbitrary
  // origin supplied in a malformed response, and never persist this secret URL.
  if (
    url.protocol !== "https:" || url.hostname !== "verify.didit.me" ||
    url.port || url.username || url.password || url.hash ||
    !/^\/(?:[a-z]{2}\/)?session\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)
  ) throw invalidResponse();
  return url.href;
}

function reports(value: unknown): JsonObject[] {
  if (!Array.isArray(value)) return [];
  return value.map(object).filter((entry): entry is JsonObject => entry !== null);
}

function hasRisk(report: JsonObject, risks: readonly string[]) {
  return reports(report.warnings).some((warning) => typeof warning.risk === "string" && risks.includes(warning.risk));
}

// The sandbox intentionally exposes these simulated per-check values even on
// ISO/IEC 27566-1 workflows. Reduce them to a status here; callers never receive
// age estimates, DOB, documents, selfies, scores, or complete provider payloads.
function ageStatus(payload: JsonObject, challengeAge: number): DiditStatus {
  const status = payload.status;
  if (status === "Expired" || status === "Kyc Expired") return "EXPIRED";
  if (status === "Abandoned") return "ABANDONED";
  if (["Not Started", "In Progress", "Awaiting User", "Resubmitted"].includes(String(status))) return "PENDING";
  if (status === "In Review") return "IN_REVIEW";
  if (status !== "Approved" && status !== "Declined") throw invalidResponse();

  const features = Array.isArray(payload.features) ? payload.features : [];
  if (!features.includes("AGE_ESTIMATION")) return "INCONCLUSIVE";
  const liveness = reports(payload.liveness_checks);
  const documents = reports(payload.id_verifications);
  const matches = reports(payload.face_matches);
  const approvedLiveness = liveness.filter((report) =>
    report.status === "Approved" && ["PASSIVE", "FLASHING", "ACTIVE_3D"].includes(String(report.method)) &&
    finiteNumber(report.score) && report.score >= MINIMUM_LIVENESS_SCORE && report.score <= 100,
  );
  const adultDocument = documents.some((report) =>
    report.status === "Approved" && finiteNumber(report.age) && report.age >= 18 && report.age <= 120,
  );
  const underageDocument = documents.some((report) =>
    finiteNumber(report.age) && report.age < 18 && report.age >= 0 &&
    (report.status === "Approved" || hasRisk(report, ["MINIMUM_AGE_NOT_MET"])),
  );

  if (underageDocument) return "DECLINED";
  if (status === "Declined") {
    const uncertainEstimate = liveness.some((report) =>
      hasRisk(report, ["AGE_NOT_DETECTED", "AGE_BELOW_MINIMUM"]) ||
      (report.status === "Approved" && finiteNumber(report.age_estimation) && report.age_estimation < challengeAge),
    );
    return uncertainEstimate ? "INCONCLUSIVE" : "DECLINED";
  }
  // A manual change of the overall status alone is never age evidence.
  if (payload.status_override !== null && payload.status_override !== undefined) return "IN_REVIEW";
  const clearEstimate = approvedLiveness.some((report) =>
    finiteNumber(report.age_estimation) && report.age_estimation >= challengeAge && report.age_estimation <= 120,
  );
  const boundDocument = adultDocument && features.includes("ID_VERIFICATION") && features.includes("FACE_MATCH") &&
    matches.some((report) => report.status === "Approved" && finiteNumber(report.score) && report.score >= MINIMUM_FACE_MATCH_SCORE && report.score <= 100);
  return approvedLiveness.length > 0 && (clearEstimate || boundDocument) ? "APPROVED" : "INCONCLUSIVE";
}

export function createDiditProvider({
  env = process.env,
  fetch: fetcher = globalThis.fetch,
}: { env?: Environment; fetch?: typeof globalThis.fetch } = {}) {
  const origin = (() => {
    try { return new URL(env.BETTER_AUTH_URL ?? ""); } catch { throw configurationError("APP_ORIGIN"); }
  })();
  // This ticket cannot create or accept verifications in a deployed environment.
  if (env.NODE_ENV !== "development" || env.RAILWAY_ENVIRONMENT_ID) throw configurationError("LOCAL_ONLY");
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
    !["http:", "https:"].includes(origin.protocol) || origin.username || origin.password ||
    origin.pathname !== "/" || origin.search || origin.hash
  ) throw configurationError("APP_ORIGIN");
  const apiKey = env.DIDIT_API_KEY?.trim();
  const workflowId = env.DIDIT_UK_WORKFLOW_ID ?? "";
  const workflowVersion = Number(env.DIDIT_UK_WORKFLOW_VERSION);
  const challengeAge = Number(env.AGE_VERIFICATION_CHALLENGE_AGE || 25);
  if (!apiKey) throw configurationError("API_KEY_MISSING");
  if (!UUID.test(workflowId)) throw configurationError("WORKFLOW_ID_INVALID");
  if (!Number.isInteger(workflowVersion) || workflowVersion < 1) throw configurationError("WORKFLOW_VERSION_INVALID");
  if (!Number.isInteger(challengeAge) || challengeAge < 18 || challengeAge > 100) throw configurationError("CHALLENGE_AGE_INVALID");

  let sandboxConfirmedUntil = 0;
  let workflowConfirmedUntil = 0;

  async function request(path: string, body?: JsonObject): Promise<unknown> {
    let response: Response;
    try {
      response = await fetcher(`${API_ORIGIN}${path}`, {
        method: body ? "POST" : "GET",
        headers: { "x-api-key": apiKey!, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new DiditError("UNAVAILABLE", "The Didit sandbox could not be reached. Please try again shortly.");
    }
    if (!response.ok) {
      if (response.status === 401) throw configurationError("API_KEY_REJECTED");
      if (response.status === 403) {
        const issue = path.startsWith("/v3/webhook/") ? "WEBHOOKS_FORBIDDEN" :
          path.startsWith("/v3/workflows/") ? "WORKFLOWS_FORBIDDEN" :
          path.startsWith("/v3/session/") || path.startsWith("/v1/sandbox/") ? "SESSIONS_FORBIDDEN" : "PROVIDER_FORBIDDEN";
        throw configurationError(issue);
      }
      if ([400, 404].includes(response.status)) throw configurationError("PROVIDER_REQUEST_REJECTED");
      throw new DiditError("UNAVAILABLE", "The Didit sandbox is temporarily unavailable. Please try again shortly.");
    }
    try { return await response.json(); } catch { throw invalidResponse(); }
  }

  async function confirmSandboxMode(): Promise<void> {
    if (Date.now() < sandboxConfirmedUntil) return;
    // The official integration prompt names destination.environment as a
    // read-only mode proof. Catalog access alone does NOT prove an API key's mode.
    const destinations = await request("/v3/webhook/destinations/");
    if (Array.isArray(destinations) && destinations.some((destination) => object(destination)?.environment === "live")) {
      throw configurationError("LIVE_API_KEY");
    }
    if (
      !Array.isArray(destinations) || destinations.length === 0 ||
      !destinations.every((destination) => object(destination)?.environment === "sandbox")
    ) throw configurationError();
    // Exercise the documented sandbox capability without creating a session or
    // choosing sandbox_scenario, leaving the hosted scenario picker available.
    const catalog = object(await request("/v1/sandbox/scenarios/"));
    if (!catalog || !Array.isArray(catalog.scenarios) || catalog.scenarios.length === 0) throw configurationError("SANDBOX_CATALOG_UNAVAILABLE");
    sandboxConfirmedUntil = Date.now() + 30_000;
  }

  async function confirmWorkflow(): Promise<void> {
    await confirmSandboxMode();
    if (Date.now() < workflowConfirmedUntil) return;
    let versionId: string | undefined;
    for (let offset = 0; offset < 500; offset += 50) {
      const page = object(await request(`/v3/workflows/?limit=50&offset=${offset}`));
      if (!page || !Array.isArray(page.results)) throw invalidResponse();
      const workflow = reports(page.results).find((entry) =>
        entry.workflow_id === workflowId && entry.version === workflowVersion && entry.status === "published" && entry.is_archived === false,
      );
      if (typeof workflow?.uuid === "string" && UUID.test(workflow.uuid)) { versionId = workflow.uuid; break; }
      if (!page.next) break;
    }
    if (!versionId) throw configurationError("WORKFLOW_NOT_FOUND");
    const workflow = object(await request(`/v3/workflows/${versionId}/`));
    if (
      !workflow || workflow.workflow_id !== workflowId || workflow.version !== workflowVersion ||
      workflow.status !== "published"
    ) throw configurationError("WORKFLOW_NOT_PUBLISHED");
    if (workflow.is_archived !== false) throw configurationError("WORKFLOW_ARCHIVED");
    if (!isSupportedAgeWorkflow(workflow, challengeAge)) {
      throw configurationError(workflow.workflow_graph ? "WORKFLOW_GRAPH" : "WORKFLOW_TYPE");
    }
    // Pin and validate the age workflow, including supported graph templates.
    // Independent per-check evidence is still required for every adult pass.
    workflowConfirmedUntil = Date.now() + 30_000;
  }

  function envelope(payload: unknown, expected: { sessionId?: string; attemptId: string }, creating: boolean): DiditResult {
    const result = object(payload);
    if (
      !result || typeof result.session_id !== "string" || !UUID.test(result.session_id) ||
      (expected.sessionId !== undefined && result.session_id !== expected.sessionId) ||
      result.workflow_id !== workflowId || result.vendor_data !== expected.attemptId ||
      // The session-create OpenAPI response omits session_kind. The pinned age
      // workflow establishes the user journey at creation; reject any explicit
      // conflicting kind and require the discriminator on canonical decisions.
      (result.session_kind !== "user" && (!creating || result.session_kind !== undefined)) ||
      (creating ? result.workflow_version !== workflowVersion : result.environment !== "sandbox") ||
      (result.environment !== undefined && result.environment !== "sandbox")
    ) throw invalidResponse();
    const status = ageStatus(result, challengeAge);
    return {
      sessionId: result.session_id,
      workflowId,
      workflowVersion,
      vendorData: expected.attemptId,
      environment: "sandbox",
      status,
      hostedUrl: hostedUrl(creating ? result.url : result.session_url),
      expiresAt: date(result.expires_at),
    };
  }

  return {
    workflowId,
    workflowVersion,
    challengeAge,
    // State reads and reservations also attest the workflow. A correctly
    // labelled sandbox key alone must not make a misconfigured workflow usable.
    confirmSandbox: confirmWorkflow,
    async createSession({ attemptId, callbackURL }: { attemptId: string; callbackURL: string }): Promise<DiditResult> {
      if (!UUID.test(attemptId)) throw invalidResponse();
      let callback: URL;
      try { callback = new URL(callbackURL); } catch { throw configurationError(); }
      if (callback.origin !== origin.origin || callback.pathname !== CALLBACK_PATH || callback.search || callback.hash) throw configurationError();
      await confirmWorkflow();
      const result = envelope(await request("/v3/session/", {
        workflow_id: workflowId,
        vendor_data: attemptId,
        callback: callback.href,
        callback_method: "both",
        session_expiration_time: 3600,
      }), { attemptId }, true);
      if (!result.hostedUrl) throw invalidResponse();
      return result;
    },
    async getDecision({ sessionId, attemptId }: { sessionId: string; attemptId: string }): Promise<DiditResult> {
      if (!UUID.test(sessionId) || !UUID.test(attemptId)) throw invalidResponse();
      await confirmWorkflow();
      return envelope(await request(`/v3/session/${sessionId}/decision/`), { sessionId, attemptId }, false);
    },
  };
}

export type DiditProvider = ReturnType<typeof createDiditProvider>;
