import type { PhotoAudience } from "./validation";

// The caller must establish current member eligibility from this request.
// Platform/business roles and partner relationships have no place in policy.
export function canViewPhoto(input: {
  viewerMemberId: string | null; ownerMemberId: string; audience: PhotoAudience;
  status: string; viewerEligible: boolean; viewerActive: boolean; ownerActive: boolean; hasGrant: boolean; blocked?: boolean;
}): boolean {
  if (!input.viewerMemberId || !input.viewerEligible || !input.viewerActive || !input.ownerActive || input.blocked || input.status !== "ready") return false;
  return input.viewerMemberId === input.ownerMemberId || input.audience === "all_verified_members" ||
    (input.audience === "selected_members" && input.hasGrant);
}
