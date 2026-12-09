import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export type AgeEnvironment = Readonly<Record<string, string | undefined>>;
export type CountryPolicy = "GB" | "unsupported" | "unknown";

// A sandbox result must never unlock production, even if a development flag
// or a copied local .env accidentally reaches a hosted process.
export function isLocalAgeSandbox(env: AgeEnvironment): boolean {
  if (env.NODE_ENV !== "development" || env.RAILWAY_ENVIRONMENT_ID) return false;
  try {
    const origin = new URL(env.BETTER_AUTH_URL ?? "");
    return ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) &&
      ["http:", "https:"].includes(origin.protocol) &&
      !origin.username && !origin.password && origin.pathname === "/" &&
      !origin.search && !origin.hash;
  } catch {
    return false;
  }
}

function countryPolicy(value: string | null | undefined): CountryPolicy {
  if (!value) return "unknown";
  const country = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || ["XX", "ZZ"].includes(country)) return "unknown";
  if (country === "GB") return "GB";
  // Intl's region data rejects invented country codes. Recognition never
  // enables a policy: every country except GB remains locked in this pilot.
  try {
    const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    return regions.of(country) ? "unsupported" : "unknown";
  } catch {
    return "unknown";
  }
}

export function resolveCountryPolicy(
  requestHeaders: Pick<Headers, "get">,
  env: AgeEnvironment,
): CountryPolicy {
  if (isLocalAgeSandbox(env) && env.AGE_VERIFICATION_DEV_COUNTRY) {
    return countryPolicy(env.AGE_VERIFICATION_DEV_COUNTRY);
  }

  // No connection-country service exists in this repository. An optional
  // authenticated edge may supply the country after stripping incoming copies
  // of BOTH headers. The secret stays on that edge and this server only.
  const secret = env.AGE_VERIFICATION_EDGE_SECRET;
  const supplied = requestHeaders.get("x-smf-edge-key");
  if (!secret || secret.length < 32 || !supplied || supplied.length > 1024) return "unknown";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(secret), digest(supplied))) return "unknown";
  return countryPolicy(requestHeaders.get("x-smf-country"));
}
