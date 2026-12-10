import "server-only";
import { validateDiscoverySearch, type DiscoverySearch } from "./validation";

type SearchPage = { members: { id: string; username: string }[]; hasMore: boolean; page: number };
export type DiscoveryDependencies = {
  canonicalUrl: string | undefined;
  requireMemberId: () => Promise<string>;
  search: (memberId: string, input: DiscoverySearch) => Promise<SearchPage>;
  avatar: (memberId: string, ownerId: string) => Promise<string | null>;
};

export function privateDiscoveryHeaders(): Headers {
  return new Headers({
    "Cache-Control": "private, no-store, max-age=0, must-revalidate",
    "CDN-Cache-Control": "no-store", "Surrogate-Control": "no-store", "Pragma": "no-cache", "Expires": "0",
    "Vary": "Cookie, Origin", "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
  });
}
function response(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateDiscoveryHeaders() });
}

async function boundedJson(request: Request): Promise<unknown> {
  const limit = 24 * 1024;
  if ((request.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase() !== "application/json" ||
    Number(request.headers.get("content-length")) > limit || !request.body) throw new Error("invalid");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > limit) { await reader.cancel(); throw new Error("invalid"); }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks, total).toString("utf8"));
}

export async function discoveryRequest(request: Request, dependencies: DiscoveryDependencies): Promise<Response> {
  // Sensitive selections are accepted only in a same-origin POST body.
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(dependencies.canonicalUrl && request.headers.get("origin") === new URL(dependencies.canonicalUrl).origin &&
      (!request.headers.get("sec-fetch-site") || request.headers.get("sec-fetch-site") === "same-origin"));
  } catch { /* A missing/invalid canonical origin fails closed. */ }
  if (request.method !== "POST" || !sameOrigin) return response({ error: "Reload Discover and try again." }, 403);
  let memberId: string;
  try { memberId = await dependencies.requireMemberId(); }
  catch { return response({ error: "Your member access needs to be checked again. Return to the dashboard to continue." }, 401); }
  let input: unknown;
  try { input = await boundedJson(request); }
  catch { return response({ error: "Check the filters and try again." }, 400); }
  const checked = validateDiscoverySearch(input);
  if (!checked.ok) return response({ error: checked.error }, 400);
  try {
    const result = await dependencies.search(memberId, checked.value);
    const members = await Promise.all(result.members.map(async (member) => ({
      id: member.id, username: member.username, avatarUrl: await dependencies.avatar(memberId, member.id),
    })));
    return response({ members, hasMore: result.hasMore, page: result.page });
  } catch {
    // Database exceptions can contain selected criteria: never log or echo them.
    return response({ error: "We couldn't load Discover. Please try again." }, 500);
  }
}
