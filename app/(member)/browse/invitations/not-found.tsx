import Link from "next/link";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { requireEligibleMember } from "@/lib/members";

async function NotFoundContent() {
  await requireEligibleMember();
  return <InvitationPanel>
    <h1 className="text-2xl font-semibold tracking-tight">Invitation unavailable</h1>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">This invitation cannot be opened.</p>
    <Link href="/browse/invitations" prefetch={false} className="mt-6 inline-block text-sm underline underline-offset-4">Back to Browse invitations</Link>
  </InvitationPanel>;
}

export default function SharedInvitationNotFound() {
  return <InvitationPage><NotFoundContent /></InvitationPage>;
}
