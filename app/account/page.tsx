import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthLoading, AuthPanel } from "@/components/auth/auth-panel";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Button } from "@/components/ui/button";
import { requireEligibleMember } from "@/lib/members";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { AccountAreaNavigation } from "@/components/account-area-navigation";

export const metadata: Metadata = {
  title: "Your dashboard | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function AccountContent() {
  const { member } = await requireEligibleMember();
  const latestDraft = await createInvitationRepository().getLatestDraftSummary(member.id);
  const initials = member.username.slice(0, 2).toUpperCase();

  return (
    <AuthPanel>
      <div className="mb-6 flex items-center gap-4">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-sm font-semibold text-secondary-foreground"
        >
          {initials}
        </span>
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight">
            Welcome, <span className="break-all">{member.username}</span>
          </h1>
        </div>
      </div>
      <p className="mb-6 text-sm leading-6 text-muted-foreground">
        Your invitation drafts are private. Only you can see them.
      </p>
      {latestDraft ? (
        <section aria-labelledby="latest-draft-heading" className="space-y-4">
          <div className="space-y-2 rounded-lg border border-border bg-muted p-4">
            <p className="text-xs font-medium text-muted-foreground">Your latest draft</p>
            <h2 id="latest-draft-heading" className="break-words text-lg font-semibold">
              {latestDraft.title || "Untitled invitation"}
            </h2>
            <p className="text-xs leading-5 text-muted-foreground">
              Last saved <time dateTime={latestDraft.updatedAt.toISOString()}>
                {latestDraft.updatedAt.toLocaleString("en-GB", {
                  dateStyle: "long", timeStyle: "short", timeZone: "Europe/London",
                })}
              </time>
            </p>
          </div>
          <Button asChild className="h-11 w-full">
            <Link href={`/invitations/${latestDraft.id}`} prefetch={false}>Continue editing</Link>
          </Button>
          <nav aria-label="Invitation links" className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
            <Link href="/invitations" prefetch={false} className="underline underline-offset-4">My invitations</Link>
            <Link href="/invitations/new" prefetch={false} className="underline underline-offset-4">Create another invitation</Link>
          </nav>
        </section>
      ) : (
        <Button asChild className="h-11 w-full">
          <Link href="/invitations/new" prefetch={false}>Create your first invitation</Link>
        </Button>
      )}
      <div className="mt-6 border-t border-border pt-6">
        <div className="mb-5"><AccountAreaNavigation /></div>
        <SignOutButton />
      </div>
    </AuthPanel>
  );
}

export default function AccountPage() {
  return (
    <main className="flex flex-1 items-start justify-center px-6 py-12 sm:py-20">
      <Suspense fallback={<AuthLoading />}>
        <AccountContent />
      </Suspense>
    </main>
  );
}
