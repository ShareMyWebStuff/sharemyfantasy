import "server-only";
import { createPhotoService } from "./service";
import { PHOTO_MAX_BYTES, validPhotoId } from "./validation";

export function privatePhotoHeaders(): Headers {
  return new Headers({
    "Cache-Control": "private, no-store, max-age=0, must-revalidate",
    "CDN-Cache-Control": "no-store", "Surrogate-Control": "no-store", "Pragma": "no-cache", "Expires": "0",
    "Vary": "Cookie", "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
  });
}
export function photoNotFound(): Response {
  return new Response("Photo unavailable.", { status: 404, headers: privatePhotoHeaders() });
}

export async function servePhoto(request: Request, id: string, avatarOwnerId?: string): Promise<Response> {
  try {
    const query = new URL(request.url).searchParams;
    const variant = avatarOwnerId ? "thumbnail" : query.get("variant") ?? "image";
    if (!validPhotoId(id) || (variant !== "image" && variant !== "thumbnail")) return photoNotFound();
    const { requireEligibleMember } = await import("@/lib/members");
    const { member } = await requireEligibleMember();
    const bytes = await createPhotoService().readPhotoBytes(member.id, id, variant, avatarOwnerId);
    if (!bytes) return photoNotFound();
    const headers = privatePhotoHeaders();
    headers.set("Content-Type", "image/webp");
    headers.set("Content-Length", String(bytes.byteLength));
    headers.set("Content-Disposition", 'inline; filename="photo.webp"');
    return new Response(Buffer.from(bytes), { headers });
  } catch {
    // Binary endpoints deliberately turn auth/onboarding redirects into the same
    // non-cacheable denial as an unknown ID. Never redirect to storage or login.
    return photoNotFound();
  }
}

function uploadResponse(value: { ok: true } | { error: string }, status = 200) {
  return Response.json(value, { status, headers: privatePhotoHeaders() });
}

export function sameSitePhotoUpload(request: Request, canonicalUrl = process.env.BETTER_AUTH_URL): boolean {
  try {
    const origin = request.headers.get("origin");
    return Boolean(origin && canonicalUrl && origin === new URL(canonicalUrl).origin &&
      (!request.headers.get("sec-fetch-site") || ["same-origin", "none"].includes(request.headers.get("sec-fetch-site")!)));
  } catch { return false; }
}

// Bound the stream BEFORE formData parsing, including chunked bodies and forged
// Content-Length. Never buffer an unbounded multipart request in application code.
export async function boundedPhotoForm(request: Request): Promise<FormData> {
  const limit = PHOTO_MAX_BYTES + 64 * 1024;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data;")) throw new Error("invalid");
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > limit) throw new RangeError("size");
  if (!request.body) throw new Error("invalid");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > limit) { await reader.cancel(); throw new RangeError("size"); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = Buffer.concat(chunks, total);
  return new Response(bytes, { headers: { "Content-Type": contentType } }).formData();
}

export async function uploadPhotoRequest(request: Request): Promise<Response> {
  if (!sameSitePhotoUpload(request)) return uploadResponse({ error: "This upload is unavailable. Reload the page and try again." }, 403);
  let memberId: string;
  try {
    const { requireEligibleMember } = await import("@/lib/members");
    memberId = (await requireEligibleMember()).member.id;
  }
  catch { return uploadResponse({ error: "Sign in and complete member verification before uploading a photo." }, 401); }
  let data: FormData;
  try { data = await boundedPhotoForm(request); }
  catch (error) { return uploadResponse({ error: error instanceof RangeError ? "Choose a photo of 10 MB or less." : "Choose a JPEG, PNG or WebP photo." }, error instanceof RangeError ? 413 : 400); }
  const fields = [...data.entries()];
  const file = data.get("file");
  if (fields.length !== 1 || !(file instanceof File)) return uploadResponse({ error: "Choose one JPEG, PNG or WebP photo." }, 400);
  const result = await createPhotoService().uploadPhoto(memberId, file);
  return result.ok ? uploadResponse({ ok: true }) : uploadResponse({ error: result.error }, result.status);
}
