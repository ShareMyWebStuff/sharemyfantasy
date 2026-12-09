import type { Metadata } from "next";
import Link from "next/link";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";
import { Button } from "@/components/ui/button";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "My invitations | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function InvitationsContent({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { member } = await requireEligibleMember();
  const drafts = await createInvitationRepository().listDrafts(member.id);
  const { deleted } = await searchParams;

  return (
    <InvitationPanel>
      <Link href="/account" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to your account</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">My invitations</h1>
          <p className="text-sm leading-6 text-muted-foreground">Your private drafts. Only you can see them.</p>
        </div>
        <Button asChild className="h-11 px-4"><Link href="/invitations/new" prefetch={false}>Create invitation</Link></Button>
      </div>
      {deleted === "1" ? <p role="status" className="mb-5 text-sm font-medium">Draft deleted.</p> : null}
      {drafts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-sm leading-6 text-muted-foreground">
          <p>You haven&apos;t saved any invitations yet. Create a draft whenever you&apos;re ready.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {drafts.map((draft) => (
            <li key={draft.id} className="py-5 first:pt-0 last:pb-0">
              <Link href={`/invitations/${draft.id}`} prefetch={false} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                <h2 className="break-words font-semibold underline decoration-border underline-offset-4">{draft.title || "Untitled invitation"}</h2>
                {draft.description ? <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{draft.description}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  Updated <time dateTime={draft.updatedAt.toISOString()}>{draft.updatedAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </InvitationPanel>
  );
}

export default function InvitationsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  return <InvitationPage><InvitationsContent searchParams={searchParams} /></InvitationPage>;
}
