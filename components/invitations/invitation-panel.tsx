import Link from "next/link";
import { Suspense, type ReactNode } from "react";

export function InvitationPanel({ children }: { children: ReactNode }) {
  return (
    <section className="w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      {children}
    </section>
  );
}

export function InvitationPage({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 items-start justify-center px-6 py-12 sm:py-20">
      <Suspense fallback={(
        <InvitationPanel>
          <p role="status" className="text-sm text-muted-foreground">Loading your invitations…</p>
        </InvitationPanel>
      )}>
        {children}
      </Suspense>
    </main>
  );
}

export function InvitationsBackLink() {
  return (
    <Link href="/invitations" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">
      Back to my invitations
    </Link>
  );
}
