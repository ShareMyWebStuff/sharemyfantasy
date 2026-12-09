// Only these static diagnoses may cross into the setup screen. Never
// render provider error bodies, credentials, workflow objects or exception text.
const setupIssues = {
  LOCAL_ONLY: "Sandbox checks are disabled for this server configuration. On Railway, set AGE_VERIFICATION_MODE=railway-sandbox and BETTER_AUTH_URL to the website's HTTPS origin, then redeploy. Local testing uses npm run dev on localhost.",
  APP_ORIGIN: "Set BETTER_AUTH_URL to the website's HTTPS origin with no path, query or fragment. Local development also permits http://localhost:3000. Restart or redeploy after changing settings.",
  API_KEY_MISSING: "Set DIDIT_API_KEY to a Didit Sandbox application API key in the server environment (root .env locally or Railway Variables), then restart or redeploy.",
  WORKFLOW_ID_INVALID: "Set DIDIT_UK_WORKFLOW_ID in the server environment to the workflow's stable UUID, not its name or verification URL.",
  WORKFLOW_VERSION_INVALID: "Set DIDIT_UK_WORKFLOW_VERSION to the positive published version number shown in Didit, then restart or redeploy.",
  CHALLENGE_AGE_INVALID: "AGE_VERIFICATION_CHALLENGE_AGE must be a whole number from 18 to 100; the setup guide uses 25.",
  API_KEY_REJECTED: "Didit rejected the API key (HTTP 401). Check that the key is active, copied correctly and belongs to the Sandbox application.",
  WEBHOOKS_FORBIDDEN: "Didit denied the sandbox-mode check (HTTP 403). Give this Sandbox API key Webhooks Read permission in Didit Console, then check setup again. The integration also needs Workflows Read and Sessions Read/Write.",
  WORKFLOWS_FORBIDDEN: "Didit denied workflow access (HTTP 403). Give this Sandbox API key Workflows Read permission and access to the configured workflow, then check setup again.",
  SESSIONS_FORBIDDEN: "Didit denied session access (HTTP 403). Give this Sandbox API key Sessions Read/Write permission and access to the configured workflow.",
  PROVIDER_FORBIDDEN: "Didit denied the setup request (HTTP 403). Check the Sandbox API key's resource and workflow permissions in Didit Console.",
  PROVIDER_REQUEST_REJECTED: "Didit rejected a setup or session request. Check the published workflow, API key permissions and website callback allowlist in the setup guide.",
  SANDBOX_MODE_UNCONFIRMED: "Didit did not provide a confirmed Sandbox environment. If the Sandbox application has no webhook destinations, add a disabled destination as described in the guide; no public receiver is needed.",
  LIVE_API_KEY: "Didit reports a Live environment for this key. Select Test mode and use the Sandbox application's key. No verification session was started.",
  SANDBOX_CATALOG_UNAVAILABLE: "The Sandbox scenario catalog could not be confirmed. Check Sessions Read permission and the Sandbox application's availability.",
  WORKFLOW_NOT_FOUND: "The configured workflow and published version were not found. Check DIDIT_UK_WORKFLOW_ID and DIDIT_UK_WORKFLOW_VERSION, publish that version, and ensure the key can read it.",
  WORKFLOW_NOT_PUBLISHED: "The configured Didit workflow version is not published. Publish the UK age-assurance workflow and set its published version in the server settings.",
  WORKFLOW_ARCHIVED: "The configured Didit workflow is archived or unavailable. Select an active published UK age-assurance workflow.",
  WORKFLOW_TYPE: "The configured workflow is not a supported age-assurance workflow. Select a published UK workflow with age estimation, liveness and an 18+ document fallback, as described in the guide.",
  WORKFLOW_GRAPH: "The workflow graph could not be verified against this age policy. Every approval route must run age estimation with liveness, and an 18+ document fallback must be reachable. Check the workflow configuration in the guide.",
  RESPONSE_UNEXPECTED: "Didit returned a response this integration could not safely validate. Access stays locked; check the provider configuration and setup guide.",
} as const;

export type DiditSetupIssue = keyof typeof setupIssues;

export function isDiditSetupIssue(value: unknown): value is DiditSetupIssue {
  return typeof value === "string" && Object.hasOwn(setupIssues, value);
}

export function setupIssueMessage(value: unknown): string | undefined {
  return isDiditSetupIssue(value) ? setupIssues[value] : undefined;
}
