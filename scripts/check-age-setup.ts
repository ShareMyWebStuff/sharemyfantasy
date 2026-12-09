import "dotenv/config";
import { createDiditProvider, DiditError } from "../lib/age-verification/didit";
import { setupIssueMessage } from "../lib/age-verification/setup-issues";
import { readAgeSandboxEnvironment } from "../lib/age-verification/environment";

async function checkSetup() {
  try {
    // Match Next's normal default for `next dev` locally and `next start` on
    // Railway. Keep an explicitly configured NODE_ENV and never create a session.
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV ?? (process.env.RAILWAY_ENVIRONMENT_ID ? "production" : "development"),
    };
    await createDiditProvider({ env }).confirmSandbox();
    const runtime = readAgeSandboxEnvironment(env);
    console.log(`Didit Sandbox setup passed (${runtime?.mode === "railway" ? "Railway HTTPS" : "local development"}). No verification session was created.`);
    if (runtime?.mode === "railway") {
      console.log(env.AGE_VERIFICATION_EDGE_SECRET
        ? "Country source: configured authenticated proxy. It must send the matching country and authentication headers on every request."
        : "Country source: Railway client IP via Country.is. A visitor request is needed to determine their country.");
    }
    console.log("Open the age-verification page and choose Start age check.");
  } catch (error) {
    const issue = error instanceof DiditError ? error.setupIssue : undefined;
    console.error(`Age setup failed${issue ? ` [${issue}]` : ""}: ${setupIssueMessage(issue) ?? "The setup check could not be completed. Please try again shortly."}`);
    process.exitCode = 1;
  }
}

void checkSetup();
