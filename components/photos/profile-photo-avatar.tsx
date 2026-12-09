import "server-only";
import { unstable_rethrow } from "next/navigation";
import { MemberAvatar } from "@/components/member/member-avatar";
import { requireEligibleMember } from "@/lib/members";
import { getAccessibleMainPhoto } from "@/lib/photos/service";
import { memberAvatarUrl } from "@/lib/photos/urls";
import { ProtectedPhotoAvatar } from "./protected-photo-avatar";

export async function ProfilePhotoAvatar({ username, ownerMemberId, size = "small" }: {
  username: string;
  ownerMemberId: string;
  size?: "small" | "large";
}) {
  let photoId: string | undefined;
  try {
    const { member } = await requireEligibleMember();
    const photo = await getAccessibleMainPhoto(member.id, ownerMemberId);
    photoId = photo?.id;
  } catch (error) {
    // Preserve redirects/PPR control flow; media failures show initials.
    unstable_rethrow(error);
  }
  if (photoId) return <ProtectedPhotoAvatar key={photoId} username={username} size={size} src={memberAvatarUrl(ownerMemberId, photoId)} />;
  return <MemberAvatar username={username} size={size} />;
}
