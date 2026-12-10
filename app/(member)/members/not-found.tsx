import Link from "next/link";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";

async function UnavailableProfile() {
  await requireEligibleMember();
  return <>
    <h1 className="text-2xl font-semibold tracking-tight">Profile unavailable</h1>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">This member profile cannot be opened.</p>
    <Link href="/browse/invitations" prefetch={false} className="mt-6 inline-block rounded text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Back to Browse invitations</Link>
  </>;
}

export default function MemberProfileNotFound() {
  return <MemberPage><UnavailableProfile /></MemberPage>;
}
