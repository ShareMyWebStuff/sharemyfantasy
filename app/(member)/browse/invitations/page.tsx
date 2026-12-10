import type { Metadata } from "next";
import Link from "next/link";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { InvitationDate } from "@/components/invitations/publication-details";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { requireEligibleMember } from "@/lib/members";
import { createProfileRepository } from "@/lib/profiles/repository";

export const metadata: Metadata = { title: "Browse invitations | ShareMyFantasy", robots: { index: false, follow: false } };

async function BrowseInvitationsContent() {
  const { member } = await requireEligibleMember();
  const publications = await createPublishedInvitationRepository().listPublishedInvitations(member.id);
  const profileRepository = createProfileRepository();
  const profileLinks = new Map(await Promise.all([...new Set(publications.map((publication) => publication.author.id))].map(async (authorId) => [authorId, await profileRepository.canViewProfile(member.id, authorId)] as const)));
  return <InvitationPanel>
    <nav aria-label="Invitation links" className="mb-6 flex flex-wrap gap-x-5 gap-y-3 text-sm">
      <Link href="/dashboard" prefetch={false} className="underline underline-offset-4">Back to dashboard</Link>
      <Link href="/invitations" prefetch={false} className="underline underline-offset-4">My invitations</Link>
    </nav>
    <h1 className="text-2xl font-semibold tracking-tight">Browse invitations</h1>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Invitations shared with eligible members of ShareMyFantasy. Newest first.</p>
    {publications.length ? <ul className="mt-7 divide-y divide-border">{publications.map((publication) => <li key={publication.id} className="py-6 first:pt-0 last:pb-0">
      <h2 className="break-words text-lg font-semibold"><Link href={`/browse/invitations/${publication.id}`} prefetch={false} className="rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{publication.title}</Link></h2>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{publication.description}</p>
      <p className="mt-3 break-words text-xs leading-6 text-muted-foreground">Shared by {publication.author.username} · <InvitationDate date={publication.publishedAt} /></p>
      {profileLinks.get(publication.author.id) ? <Link href={`/members/${publication.author.id}`} prefetch={false} aria-label={`View profile of ${publication.author.username}`} className="mt-3 mr-5 inline-block rounded text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">View profile</Link> : null}
      <Link href={`/browse/invitations/${publication.id}`} prefetch={false} aria-label={`Open invitation: ${publication.title}`} className="mt-3 inline-block rounded text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Open invitation</Link>
    </li>)}</ul> : <p className="mt-7 rounded-lg border border-dashed border-border p-5 text-sm leading-6 text-muted-foreground">No invitations are currently shared.</p>}
  </InvitationPanel>;
}

export default function BrowseInvitationsPage() {
  return <InvitationPage><BrowseInvitationsContent /></InvitationPage>;
}
