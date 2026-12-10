import type { Metadata } from "next";
import Link from "next/link";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { MyResponseCard, OwnerPublicationCard } from "@/components/invitations/publication-details";
import { Button } from "@/components/ui/button";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "My invitations | ShareMyFantasy",
  robots: { index: false, follow: false },
};

type ListQuery = { deleted?: string | string[]; notice?: string | string[] };
const notices: Record<string, string> = {
  shared: "Invitation shared.", withdrawn: "Invitation withdrawn. Your private draft is kept.",
  accepted: "Interest accepted.", declined: "Interest declined.",
};

async function InvitationsContent({ searchParams }: { searchParams: Promise<ListQuery> }) {
  const { member } = await requireEligibleMember();
  const publicationsRepository = createPublishedInvitationRepository();
  const [drafts, publications, responses, query] = await Promise.all([
    createInvitationRepository().listDrafts(member.id), publicationsRepository.listOwnPublications(member.id),
    publicationsRepository.listMyResponses(member.id), searchParams,
  ]);
  const notice = typeof query.notice === "string" && Object.hasOwn(notices, query.notice) ? notices[query.notice] : undefined;

  return (
    <InvitationPanel>
      <Link href="/dashboard" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to dashboard</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">My invitations</h1>
          <p className="text-sm leading-6 text-muted-foreground">Your drafts stay private. Sharing creates a separate version for eligible members.</p>
        </div>
        <Button asChild className="h-11 px-4"><Link href="/invitations/new" prefetch={false}>Create invitation</Link></Button>
      </div>
      <Link href="/browse/invitations" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Browse invitations</Link>
      {query.deleted === "1" ? <p role="status" className="mb-5 text-sm font-medium">Draft deleted.</p> : null}
      {notice ? <p role="status" className="mb-5 text-sm font-medium">{notice}</p> : null}
      <section aria-labelledby="private-drafts-heading">
        <h2 id="private-drafts-heading" className="mb-4 text-xl font-semibold">Private drafts</h2>
        <p className="mb-5 text-sm leading-6 text-muted-foreground">Only you can see these drafts. Editing one does not change a version you already shared.</p>
      {drafts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-sm leading-6 text-muted-foreground">
          <p>You haven&apos;t saved any invitations yet. Create a draft whenever you&apos;re ready.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {drafts.map((draft) => (
            <li key={draft.id} className="py-5 first:pt-0 last:pb-0">
              <Link href={`/invitations/${draft.id}`} prefetch={false} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                <h3 className="break-words font-semibold underline decoration-border underline-offset-4">{draft.title || "Untitled invitation"}</h3>
                {draft.description ? <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{draft.description}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  Updated <time dateTime={draft.updatedAt.toISOString()}>{draft.updatedAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </section>
      <section aria-labelledby="shared-invitations-heading" className="mt-9 border-t border-border pt-7">
        <h2 id="shared-invitations-heading" className="text-xl font-semibold">Shared invitations</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Responses and decisions are private to you and each responder. Accepted responses can open a private conversation. Contact details and photo access stay separate.</p>
        {publications.length ? <div className="mt-5 space-y-5">{publications.map((publication) => <OwnerPublicationCard key={publication.id} publication={publication} />)}</div> : <p className="mt-5 text-sm leading-6 text-muted-foreground">You haven&apos;t shared any invitations yet. Open a saved draft to preview and share it.</p>}
      </section>
      <section id="my-responses" aria-labelledby="my-responses-heading" className="mt-9 border-t border-border pt-7">
        <h2 id="my-responses-heading" className="text-xl font-semibold">My responses</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Return here after signing in to see whether your interest is Pending, Accepted or Declined.</p>
        {responses.length ? <ul className="mt-5 space-y-5">{responses.map((response) => <MyResponseCard key={response.id} response={response} />)}</ul> : <p className="mt-5 text-sm leading-6 text-muted-foreground">You haven&apos;t sent any interest yet. <Link href="/browse/invitations" prefetch={false} className="underline underline-offset-4">Browse invitations</Link> to find a shared invitation.</p>}
      </section>
    </InvitationPanel>
  );
}

export default function InvitationsPage({ searchParams }: { searchParams: Promise<ListQuery> }) {
  return <InvitationPage><InvitationsContent searchParams={searchParams} /></InvitationPage>;
}
