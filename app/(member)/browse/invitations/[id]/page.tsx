import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { ExpressInterestForm } from "@/components/invitations/publication-controls";
import { OpenConversationForm } from "@/components/messages/open-conversation-form";
import { interestStatusLabel, InvitationDate } from "@/components/invitations/publication-details";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { requireEligibleMember } from "@/lib/members";
import { createProfileRepository } from "@/lib/profiles/repository";

export const metadata: Metadata = { title: "Shared invitation | ShareMyFantasy", robots: { index: false, follow: false } };

async function SharedInvitationContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const publication = await createPublishedInvitationRepository().getPublishedInvitation(member.id, id);
  if (!publication) notFound();
  const canViewProfile = await createProfileRepository().canViewProfile(member.id, publication.author.id);
  return <InvitationPanel>
    <Link href="/browse/invitations" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to Browse invitations</Link>
    <h1 className="break-words text-2xl font-semibold tracking-tight">{publication.title}</h1>
    <p className="mt-3 break-words text-xs leading-6 text-muted-foreground">Shared by {publication.author.username} · <InvitationDate date={publication.publishedAt} /></p>
    {canViewProfile ? <Link href={`/members/${publication.author.id}`} prefetch={false} aria-label={`View profile of ${publication.author.username}`} className="mt-3 inline-block rounded text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">View profile</Link> : null}
    <p className="mt-6 whitespace-pre-wrap break-words text-sm leading-7">{publication.description}</p>
    <section aria-labelledby="invitation-response-heading" className="mt-7 border-t border-border pt-6">
      <h2 id="invitation-response-heading" className="text-lg font-semibold">{publication.isOwn ? "Your shared invitation" : "Your response"}</h2>
      {publication.isOwn ? <>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">You shared this invitation. You cannot respond to your own invitation.</p>
        <Link href="/invitations" prefetch={false} className="mt-3 inline-block text-sm underline underline-offset-4">Manage invitations and responses</Link>
      </> : publication.ownInterest ? <>
        {publication.ownInterest.status === "PENDING" ? <p role="status" className="mt-3 text-sm font-medium">Interest sent</p> : null}
        <p className="mt-3 text-sm">{interestStatusLabel(publication.ownInterest.status)}</p>
        {publication.ownInterest.status === "ACCEPTED" ? <OpenConversationForm interestId={publication.ownInterest.id} username={publication.author.username} /> : null}
        <p className="mt-3 text-sm leading-6 text-muted-foreground">You can return to My responses to check the decision. Each member can respond once to this version.</p>
        <Link href="/invitations#my-responses" prefetch={false} className="mt-3 inline-block text-sm underline underline-offset-4">My responses</Link>
      </> : <>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Send your interest without a message. The author can accept or decline it. Acceptance records mutual interest; it does not share contact details or photo access.</p>
        <ExpressInterestForm publicationId={publication.id} />
      </>}
    </section>
  </InvitationPanel>;
}

export default function SharedInvitationPage({ params }: { params: Promise<{ id: string }> }) {
  return <InvitationPage><SharedInvitationContent params={params} /></InvitationPage>;
}
