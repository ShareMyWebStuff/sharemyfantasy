import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InvitationForm } from "@/components/invitations/invitation-form";
import { InvitationPage, InvitationPanel, InvitationsBackLink } from "@/components/invitations/invitation-panel";
import { SharedInvitationText } from "@/components/invitations/publication-details";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "Edit invitation | ShareMyFantasy",
  robots: { index: false, follow: false },
};

type EditorProps = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

async function InvitationContent({ params, searchParams }: EditorProps) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const [draft, publication] = await Promise.all([
    createInvitationRepository().getDraft(member.id, id),
    createPublishedInvitationRepository().getOwnPublication(member.id, id),
  ]);
  if (!draft) notFound();
  const { saved } = await searchParams;
  const active = publication && !publication.withdrawnAt ? publication : null;

  return (
    <InvitationPanel>
      <InvitationsBackLink />
      <div className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Edit invitation</h1>
        <p className="text-sm leading-6 text-muted-foreground">Only you can see this draft.</p>
      </div>
      <InvitationForm draft={{ id: draft.id, title: draft.title, description: draft.description }} saved={saved === "1"} />
      <section aria-labelledby="draft-sharing-heading" className="mt-8 border-t border-border pt-7">
        <h2 id="draft-sharing-heading" className="text-xl font-semibold">{active ? "Shared version" : "Share this invitation"}</h2>
        {active ? <>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">This snapshot is already shared with eligible members of ShareMyFantasy. Changes you save in the private draft above stay private. Withdraw this version before sharing a new snapshot.</p>
          <div className="mt-5 rounded-xl border border-border bg-background p-5"><SharedInvitationText title={active.title ?? ""} description={active.description ?? ""} headingLevel={3} /></div>
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-3 text-sm"><Link href={`/browse/invitations/${active.id}`} prefetch={false} className="underline underline-offset-4">View shared invitation</Link><Link href={`/invitations/${id}/withdraw`} prefetch={false} className="underline underline-offset-4">Withdraw invitation</Link><Link href={`/invitations#publication-${active.id}`} prefetch={false} className="underline underline-offset-4">View responses</Link></div>
        </> : <>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Share invitation uses your last saved draft. Save any changes first, then preview exactly what eligible members will see. Both a title and a description are needed to share.</p>
          <Link href={`/invitations/${id}/share`} prefetch={false} className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Share invitation</Link>
        </>}
      </section>
    </InvitationPanel>
  );
}

export default function EditInvitationPage(props: EditorProps) {
  return <InvitationPage><InvitationContent {...props} /></InvitationPage>;
}
