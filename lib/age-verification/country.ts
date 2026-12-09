import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { isLocalAgeSandbox, isRailwayAgeSandbox } from "./environment";
import { lookupCountry } from "./country-lookup";
import { countryPolicy, type CountryPolicy } from "./country-policy";

export type AgeEnvironment = Readonly<Record<string, string | undefined>>;
export { isLocalAgeSandbox } from "./environment";
export type { CountryPolicy } from "./country-policy";

export async function resolveCountryPolicy(
  requestHeaders: Pick<Headers, "get">,
  env: AgeEnvironment,
  { lookup = lookupCountry }: { lookup?: (ip: string | null) => Promise<CountryPolicy> } = {},
): Promise<CountryPolicy> {
  if (isLocalAgeSandbox(env) && env.AGE_VERIFICATION_DEV_COUNTRY) {
    return countryPolicy(env.AGE_VERIFICATION_DEV_COUNTRY);
  }

  // A configured authenticated edge takes precedence. A missing or invalid
  // assertion never falls back to locating a proxy's own address instead.
  const secret = env.AGE_VERIFICATION_EDGE_SECRET;
  if (secret) {
    const supplied = requestHeaders.get("x-smf-edge-key");
    if (secret.length < 32 || !supplied || supplied.length > 1024) return "unknown";
    const digest = (value: string) => createHash("sha256").update(value).digest();
    if (!timingSafeEqual(digest(secret), digest(supplied))) return "unknown";
    return countryPolicy(requestHeaders.get("x-smf-country"));
  }

  // Railway overwrites X-Real-IP at its public edge. Other country/IP headers,
  // region hints and browser inputs are deliberately ignored.
  if (!isRailwayAgeSandbox(env)) return "unknown";
  return lookup(requestHeaders.get("x-real-ip"));
}
