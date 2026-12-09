import "server-only";
import { headers } from "next/headers";
import { createDiditProvider } from "./didit";
import { isLocalAgeSandbox, resolveCountryPolicy } from "./country";
import { createAgeVerificationFlow } from "./flow";
import * as repository from "./repository";

export type { AgeVerificationView } from "./flow";

function flow() {
  return createAgeVerificationFlow({
    repository,
    provider: () => createDiditProvider(),
    country: async () => resolveCountryPolicy(await headers(), process.env),
    localSandbox: () => isLocalAgeSandbox(process.env),
    callbackURL: () => new URL("/onboarding/age-verification/return", process.env.BETTER_AUTH_URL).href,
  });
}

export const getAgeVerificationState = (userId: string) => flow().getAgeVerificationState(userId);
export const startAgeVerification = (userId: string) => flow().startAgeVerification(userId);
export const recheckAgeVerification = (userId: string) => flow().recheckAgeVerification(userId);
