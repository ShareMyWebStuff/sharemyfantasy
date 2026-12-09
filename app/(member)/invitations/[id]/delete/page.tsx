import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteInvitationForm } from "@/components/invitations/delete-invitation-form";
import { InvitationPage, InvitationPanel, InvitationsBackLink } from "@/components/invitations/invitation-panel";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "Delete invitation | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function DeleteInvitationContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const draft = await createInvitationRepository().getDraft(member.id, id);
  if (!draft) notFound();

  return (
    <InvitationPanel>
      <InvitationsBackLink />
      <div className="mb-6 space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Delete this draft?</h1>
        <p className="break-words font-medium">{draft.title || "Untitled invitation"}</p>
        <p className="text-sm leading-6 text-muted-foreground">This permanently deletes your private draft. It also withdraws any shared version, closes new responses and decisions, and prevents other members from reopening the shared content. Choose Cancel to keep the draft and its current sharing state.</p>
      </div>
      <DeleteInvitationForm id={draft.id} />
    </InvitationPanel>
  );
}

export default function DeleteInvitationPage({ params }: { params: Promise<{ id: string }> }) {
  return <InvitationPage><DeleteInvitationContent params={params} /></InvitationPage>;
}
