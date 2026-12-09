import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { ShareInvitationForm } from "@/components/invitations/publication-controls";
import { SharedInvitationText } from "@/components/invitations/publication-details";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = { title: "Share invitation | ShareMyFantasy", robots: { index: false, follow: false } };

type PreviewProps = { params: Promise<{ id: string }>; searchParams: Promise<{ changed?: string | string[] }> };

async function ShareInvitationContent({ params, searchParams }: PreviewProps) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const repository = createPublishedInvitationRepository();
  const [preview, publication, query] = await Promise.all([repository.getSharePreview(member.id, id), repository.getOwnPublication(member.id, id), searchParams]);
  if (!preview) notFound();
  const active = publication && !publication.withdrawnAt ? publication : null;
  const complete = Boolean(preview.title && preview.description);
  return <InvitationPanel>
    <Link href={`/invitations/${id}`} prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to private draft</Link>
    <h1 className="text-2xl font-semibold tracking-tight">Share invitation</h1>
    {active ? <>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">This draft already has a shared version. Further edits stay private. Withdraw that version before sharing a new snapshot.</p>
      <div className="mt-5 flex flex-wrap gap-5 text-sm"><Link href={`/browse/invitations/${active.id}`} prefetch={false} className="underline underline-offset-4">View shared invitation</Link><Link href={`/invitations/${id}/withdraw`} prefetch={false} className="underline underline-offset-4">Withdraw invitation</Link></div>
    </> : <>
      {query.changed === "1" ? <p role="alert" className="mt-4 text-sm leading-6 font-medium">Your draft changed. Review this updated preview before sharing.</p> : null}
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Preview the saved title and description below. Confirming shares this snapshot. Later changes to your private draft stay private.</p>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Members will also see your public username and the date you share. No profile details or photos are included.</p>
      <p className="mt-4 text-sm font-medium">Audience: Eligible members of ShareMyFantasy</p>
      {complete ? <>
        <section aria-label="Invitation preview" className="mt-6 rounded-xl border border-border bg-background p-5 sm:p-6"><SharedInvitationText title={preview.title} description={preview.description} /><p className="mt-4 break-words text-xs leading-6 text-muted-foreground">Shared by {member.username} · Sharing date added on confirmation</p></section>
        <ShareInvitationForm key={preview.revision} draftId={id} revision={preview.revision} />
      </> : <div className="mt-6 rounded-xl border border-border p-5">
        <p className="text-sm leading-6">Add both a title and a description before sharing. You can keep saving an incomplete draft privately.</p>
        <Link href={`/invitations/${id}`} prefetch={false} className="mt-3 inline-block text-sm underline underline-offset-4">Edit private draft</Link>
      </div>}
    </>}
  </InvitationPanel>;
}

export default function ShareInvitationPage(props: PreviewProps) {
  return <InvitationPage><ShareInvitationContent {...props} /></InvitationPage>;
}
