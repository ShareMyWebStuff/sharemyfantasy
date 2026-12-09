import { requireMember } from "@/lib/members";
import { MemberNavigation } from "./member-navigation";

export async function MemberHeader() {
  // Read only the public identity needed for navigation. Eligibility belongs
  // to each page/action, including when the shared layout is reused.
  const member = await requireMember();
  return <MemberNavigation username={member.username} />;
}
