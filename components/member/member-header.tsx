import { requireMember } from "@/lib/members";
import { ProfilePhotoAvatar } from "@/components/photos/profile-photo-avatar";
import { MemberNavigation } from "./member-navigation";

export async function MemberHeader() {
  // Navigation uses the public identity. Every page/action must still check
  // its own eligibility, including when this shared layout is reused.
  const member = await requireMember();
  return <MemberNavigation username={member.username} avatar={<ProfilePhotoAvatar username={member.username} ownerMemberId={member.id} />} />;
}
