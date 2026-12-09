import type { Metadata } from "next";
import { InvitationForm } from "@/components/invitations/invitation-form";
import { InvitationPage, InvitationPanel, InvitationsBackLink } from "@/components/invitations/invitation-panel";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "Create invitation | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function NewInvitationContent() {
  await requireEligibleMember();
  return (
    <InvitationPanel>
      <InvitationsBackLink />
      <div className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Create invitation</h1>
        <p className="text-sm leading-6 text-muted-foreground">Write what you have in mind. Only you can see this draft.</p>
      </div>
      <InvitationForm />
    </InvitationPanel>
  );
}

export default function NewInvitationPage() {
  return <InvitationPage><NewInvitationContent /></InvitationPage>;
}
