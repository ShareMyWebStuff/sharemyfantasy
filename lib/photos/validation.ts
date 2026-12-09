import { isValidUsername, usernameKey } from "../member-policy";

export const PHOTO_LIMIT = 6;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const PHOTO_ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PHOTO_AUDIENCE_OPTIONS = [
  { value: "only_me", label: "Only me" },
  { value: "selected_members", label: "Selected members" },
  { value: "all_verified_members", label: "All verified members" },
] as const;
export type PhotoAudience = typeof PHOTO_AUDIENCE_OPTIONS[number]["value"];

export function isPhotoAudience(value: unknown): value is PhotoAudience {
  return typeof value === "string" && PHOTO_AUDIENCE_OPTIONS.some((option) => option.value === value);
}
export function validPhotoId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
export function validPhotoMemberId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(value);
}
export function validatePhotoUpload(input: { size: unknown; type: unknown }): { ok: true } | { ok: false; error: string } {
  if (typeof input.size !== "number" || !Number.isSafeInteger(input.size) || input.size <= 0) return { ok: false, error: "Choose a photo to upload." };
  if (input.size > PHOTO_MAX_BYTES) return { ok: false, error: "Choose a photo of 10 MB or less." };
  if (typeof input.type !== "string" || !PHOTO_ACCEPTED_TYPES.includes(input.type as typeof PHOTO_ACCEPTED_TYPES[number])) return { ok: false, error: "Choose a JPEG, PNG or WebP photo." };
  // The server still decodes, checks format/pixels/animation, and re-encodes.
  return { ok: true };
}
export function selectedUsernameKeys(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((item) => !isValidUsername(item))) return null;
  return [...new Set(value.map(usernameKey))];
}
export function validProcessedPhoto(value: { width: unknown; height: unknown; byteSize: unknown }): boolean {
  return typeof value.width === "number" && Number.isInteger(value.width) && value.width >= 1 && value.width <= 1600 &&
    typeof value.height === "number" && Number.isInteger(value.height) && value.height >= 1 && value.height <= 1600 &&
    typeof value.byteSize === "number" && Number.isInteger(value.byteSize) && value.byteSize > 0 && value.byteSize <= 2_147_483_647;
}
