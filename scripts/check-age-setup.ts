import "dotenv/config";
import { createDiditProvider, DiditError } from "../lib/age-verification/didit";
import { setupIssueMessage } from "../lib/age-verification/setup-issues";

async function checkSetup() {
  try {
    // Match local `next dev` when launched from a normal shell. Never override an
    // explicit production mode or Railway flag, and never create a session here.
    const env = { ...process.env, NODE_ENV: process.env.NODE_ENV ?? "development" };
    await createDiditProvider({ env }).confirmSandbox();
    console.log("Didit Sandbox setup passed. No verification session was created. Open the age-verification page and choose Start age check.");
  } catch (error) {
    const issue = error instanceof DiditError ? error.setupIssue : undefined;
    console.error(`Age setup failed${issue ? ` [${issue}]` : ""}: ${setupIssueMessage(issue) ?? "The setup check could not be completed. Please try again shortly."}`);
    process.exitCode = 1;
  }
}

void checkSetup();
