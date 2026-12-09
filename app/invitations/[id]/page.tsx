import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvitationForm } from "@/components/invitations/invitation-form";
import { InvitationPage, InvitationPanel, InvitationsBackLink } from "@/components/invitations/invitation-panel";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "Edit invitation | ShareMyFantasy",
  robots: { index: false, follow: false },
};

type EditorProps = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

async function InvitationContent({ params, searchParams }: EditorProps) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const draft = await createInvitationRepository().getDraft(member.id, id);
  if (!draft) notFound();
  const { saved } = await searchParams;

  return (
    <InvitationPanel>
      <InvitationsBackLink />
      <div className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Edit invitation</h1>
        <p className="text-sm leading-6 text-muted-foreground">Only you can see this draft.</p>
      </div>
      <InvitationForm draft={{ id: draft.id, title: draft.title, description: draft.description }} saved={saved === "1"} />
    </InvitationPanel>
  );
}

export default function EditInvitationPage(props: EditorProps) {
  return <InvitationPage><InvitationContent {...props} /></InvitationPage>;
}
