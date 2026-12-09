// Only same-origin policy-enforcing handlers are exposed to the browser.
export function protectedPhotoUrl(id: string, variant: "image" | "thumbnail" = "image"): string {
  return `/api/photos/${encodeURIComponent(id)}?variant=${variant}`;
}

export function memberAvatarUrl(ownerMemberId: string, photoId?: string): string {
  const path = `/api/members/${encodeURIComponent(ownerMemberId)}/avatar`;
  return photoId ? `${path}?photo=${encodeURIComponent(photoId)}` : path;
}
