import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { WithdrawInvitationForm } from "@/components/invitations/publication-controls";
import { SharedInvitationText } from "@/components/invitations/publication-details";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = { title: "Withdraw invitation | ShareMyFantasy", robots: { index: false, follow: false } };

async function WithdrawInvitationContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const [draft, publication] = await Promise.all([createInvitationRepository().getDraft(member.id, id), createPublishedInvitationRepository().getOwnPublication(member.id, id)]);
  if (!draft) notFound();
  const active = publication && !publication.withdrawnAt ? publication : null;
  return <InvitationPanel>
    <Link href={`/invitations/${id}`} prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to private draft</Link>
    <h1 className="text-2xl font-semibold tracking-tight">Withdraw invitation</h1>
    {active ? <>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Withdrawal removes this version from browsing, closes new responses and decisions, and prevents other members from reopening its content through an old link. Your private draft is kept.</p>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Sharing again creates a new version with no earlier responses or decisions.</p>
      <section aria-label="Shared version to withdraw" className="mt-6 rounded-xl border border-border bg-background p-5 sm:p-6"><SharedInvitationText title={active.title ?? ""} description={active.description ?? ""} /></section>
      <WithdrawInvitationForm draftId={id} publicationId={active.id} />
    </> : <p className="mt-4 text-sm leading-6 text-muted-foreground">This draft has no active shared version. Your private draft is still available to edit.</p>}
  </InvitationPanel>;
}

export default function WithdrawInvitationPage({ params }: { params: Promise<{ id: string }> }) {
  return <InvitationPage><WithdrawInvitationContent params={params} /></InvitationPage>;
}
