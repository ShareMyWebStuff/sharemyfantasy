import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { countryPolicy, type CountryPolicy } from "./country-policy";

const CACHE_TTL_MS = 60_000;
const FAILURE_TTL_MS = 5_000;
const MAX_CACHE_ENTRIES = 256;
const MAX_IN_FLIGHT = 32;
const REQUESTS_PER_SECOND = 8;

/** Only canonical public addresses can appear in a lookup URL. */
export function publicIp(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const input = value.trim();
  if (!/^[\da-f:.]+$/i.test(input) || !isIP(input)) return null;
  try {
    // Normalize IPv4-mapped IPv6 too, checking its underlying IPv4 range.
    const address = ipaddr.process(input);
    if (address.range() !== "unicast") return null;
    // Limit IPv6 to allocated global unicast, excluding transition and special
    // ranges classified by ipaddr.js (Teredo, 6to4, NAT64, documentation, etc.).
    if (address.kind() === "ipv6" && !(address instanceof ipaddr.IPv6 && address.parts[0] >= 0x2000 && address.parts[0] < 0x4000)) return null;
    return address.toString();
  } catch {
    return null;
  }
}

export function createCountryLookup({
  fetch: fetcher = globalThis.fetch,
  now = Date.now,
}: { fetch?: typeof globalThis.fetch; now?: () => number } = {}) {
  // Memory only: cache keys cannot identify an IP without this process's salt.
  const salt = randomBytes(32);
  const cache = new Map<string, { policy: CountryPolicy; expiresAt: number }>();
  const inFlight = new Map<string, Promise<CountryPolicy>>();
  let starts: number[] = [];

  async function request(ip: string): Promise<CountryPolicy> {
    try {
      // Explicit-IP path is essential: GET / alone locates the Railway server.
      // country.is returns only { ip, country } without optional ?fields=.
      const response = await fetcher(`https://api.country.is/${encodeURIComponent(ip)}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) return "unknown";
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "unknown";
      const result = payload as Record<string, unknown>;
      if (publicIp(result.ip) !== ip || typeof result.country !== "string" || !/^[A-Z]{2}$/.test(result.country)) return "unknown";
      return countryPolicy(result.country);
    } catch {
      // Raw addresses and third-party responses never become logs or errors.
      return "unknown";
    }
  }

  return async function lookupCountry(value: string | null): Promise<CountryPolicy> {
    const ip = publicIp(value);
    if (!ip) return "unknown";
    const key = createHmac("sha256", salt).update(ip).digest("hex");
    const time = now();
    for (const [cachedKey, entry] of cache) {
      if (entry.expiresAt <= time) cache.delete(cachedKey);
    }
    const hit = cache.get(key);
    if (hit) return hit.policy;
    const pending = inFlight.get(key);
    if (pending) return pending;

    // The public service allows 10 requests/second per egress IP. Bound this
    // process below that, fail closed instead of queuing visitor requests, and
    // coalesce concurrent requests for the same address before counting them.
    starts = starts.filter((started) => started > time - 1_000);
    if (starts.length >= REQUESTS_PER_SECOND || inFlight.size >= MAX_IN_FLIGHT) return "unknown";
    starts.push(time);
    const lookup = request(ip).then((policy) => {
      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, { policy, expiresAt: now() + (policy === "unknown" ? FAILURE_TTL_MS : CACHE_TTL_MS) });
      return policy;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, lookup);
    return lookup;
  };
}

export const lookupCountry = createCountryLookup();
