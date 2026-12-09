import type { Metadata } from "next";
import { AccountAreaNavigation } from "@/components/account-area-navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { MemberAvatar } from "@/components/member/member-avatar";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = { title: "My profile | ShareMyFantasy", robots: { index: false, follow: false } };

async function ProfileContent() {
  const { member } = await requireEligibleMember();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">My profile</h1>
      <section aria-label="Your public profile" className="mt-8 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <MemberAvatar username={member.username} size="large" />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Public username</p>
            <p className="mt-1 break-all text-xl font-semibold">{member.username}</p>
          </div>
        </div>
        <div className="mt-6"><SignOutButton /></div>
      </section>
      <div className="mt-8"><AccountAreaNavigation showRoleLabel={false} /></div>
    </>
  );
}

export default function ProfilePage() {
  return <MemberPage><ProfileContent /></MemberPage>;
}
