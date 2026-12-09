import "server-only";
import { isIP } from "node:net";

type Environment = Readonly<Record<string, string | undefined>>;

export type AgeSandboxEnvironment = Readonly<{
  mode: "local" | "railway";
  origin: string;
  policyScope: string;
}>;

function publicHostname(hostname: string): boolean {
  const hostnameWithoutBrackets = hostname.replace(/^\[|\]$/g, "");
  // Hosted mode uses a public DNS origin, never a loopback/private/reserved IP
  // literal or an internal hostname. URL already canonicalizes IP spellings.
  if (isIP(hostnameWithoutBrackets) || !hostname.includes(".") || hostname.length > 253) return false;
  if (["localhost", "local", "internal", "test", "invalid", "example", "onion"].some((suffix) =>
    hostname === suffix || hostname.endsWith(`.${suffix}`),
  )) return false;
  return hostname.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

// This authorizes Sandbox runtime locations only. It never establishes Didit
// credential mode or age evidence; the provider must independently prove both.
export function readAgeSandboxEnvironment(env: Environment = process.env): AgeSandboxEnvironment | null {
  let origin: URL;
  try { origin = new URL(env.BETTER_AUTH_URL ?? ""); } catch { return null; }
  if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return null;

  const requested = env.AGE_VERIFICATION_MODE?.trim() ?? "";
  if (!requested || requested === "local-sandbox") {
    if (env.NODE_ENV !== "development" || env.RAILWAY_ENVIRONMENT_ID) return null;
    if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
      !["http:", "https:"].includes(origin.protocol)) return null;
    return { mode: "local", origin: origin.origin, policyScope: "local" };
  }

  if (requested === "railway-sandbox") {
    if (env.NODE_ENV !== "production" || !env.RAILWAY_ENVIRONMENT_ID?.trim() ||
      origin.protocol !== "https:" || !publicHostname(origin.hostname)) return null;
    return { mode: "railway", origin: origin.origin, policyScope: `railway-sandbox:${origin.origin}` };
  }

  // Explicit disable, live, typos and unknown modes all fail closed.
  return null;
}

export const isAgeSandboxEnabled = (env: Environment = process.env): boolean =>
  readAgeSandboxEnvironment(env) !== null;
export const isLocalAgeSandbox = (env: Environment = process.env): boolean =>
  readAgeSandboxEnvironment(env)?.mode === "local";
export const isRailwayAgeSandbox = (env: Environment = process.env): boolean =>
  readAgeSandboxEnvironment(env)?.mode === "railway";
