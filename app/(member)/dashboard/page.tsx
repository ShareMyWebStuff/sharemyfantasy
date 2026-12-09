import type { Metadata } from "next";
import Link from "next/link";
import { MemberPage } from "@/components/member/member-page";
import { Button } from "@/components/ui/button";
import { requireEligibleMember } from "@/lib/members";
import { createInvitationRepository } from "@/lib/invitations/repository";

export const metadata: Metadata = {
  title: "Dashboard | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function DashboardContent() {
  const { member } = await requireEligibleMember();
  const latestDraft = await createInvitationRepository().getLatestDraftSummary(member.id);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <p className="mt-2 break-words text-lg">Welcome, <span className="break-all">{member.username}</span></p>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Your invitation drafts are private. Only you can see them.
      </p>
      {latestDraft ? (
        <section aria-labelledby="latest-draft-heading" className="mt-8 space-y-5 rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Your latest draft</p>
            <h2 id="latest-draft-heading" className="break-words text-lg font-semibold">{latestDraft.title || "Untitled invitation"}</h2>
            <p className="text-xs leading-5 text-muted-foreground">
              Last saved <time dateTime={latestDraft.updatedAt.toISOString()}>
                {latestDraft.updatedAt.toLocaleString("en-GB", {
                  dateStyle: "long", timeStyle: "short", timeZone: "Europe/London",
                })}
              </time>
            </p>
          </div>
          <Button asChild className="h-11 w-full px-5 sm:w-auto">
            <Link href={`/invitations/${latestDraft.id}`} prefetch={false}>Continue editing</Link>
          </Button>
          <nav aria-label="Invitation links" className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
            <Link href="/invitations" prefetch={false} className="underline underline-offset-4">My invitations</Link>
            <Link href="/invitations/new" prefetch={false} className="underline underline-offset-4">Create another invitation</Link>
          </nav>
        </section>
      ) : (
        <div className="mt-8">
          <Button asChild className="h-11 w-full px-5 sm:w-auto">
            <Link href="/invitations/new" prefetch={false}>Create your first invitation</Link>
          </Button>
        </div>
      )}
      <nav aria-label="Member invitations" className="mt-8 flex flex-wrap gap-x-5 gap-y-3 text-sm">
        <Link href="/browse/invitations" prefetch={false} className="rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Browse invitations</Link>
        <Link href="/invitations#my-responses" prefetch={false} className="rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">My responses</Link>
      </nav>
    </>
  );
}

export default function DashboardPage() {
  return <MemberPage><DashboardContent /></MemberPage>;
}
