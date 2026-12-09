import "server-only";
import { headers } from "next/headers";
import { createDiditProvider } from "./didit";
import { resolveCountryPolicy } from "./country";
import { readAgeSandboxEnvironment } from "./environment";
import { createAgeVerificationFlow } from "./flow";
import * as repository from "./repository";

export type { AgeVerificationView } from "./flow";

function flow() {
  return createAgeVerificationFlow({
    repository,
    provider: () => createDiditProvider(),
    country: async () => await resolveCountryPolicy(await headers(), process.env),
    sandboxEnvironment: () => readAgeSandboxEnvironment(process.env),
    callbackURL: () => new URL("/onboarding/age-verification/return", process.env.BETTER_AUTH_URL).href,
  });
}

export const getAgeVerificationState = (userId: string) => flow().getAgeVerificationState(userId);
export const startAgeVerification = (userId: string) => flow().startAgeVerification(userId);
export const recheckAgeVerification = (userId: string, expectedSessionId?: string) =>
  flow().recheckAgeVerification(userId, expectedSessionId);
