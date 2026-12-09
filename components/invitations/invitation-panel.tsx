import Link from "next/link";
import type { ReactNode } from "react";
import { MemberPage } from "@/components/member/member-page";

export function InvitationPanel({ children }: { children: ReactNode }) {
  return (
    <section className="w-full rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      {children}
    </section>
  );
}

export function InvitationPage({ children }: { children: ReactNode }) {
  return (
    <MemberPage loadingLabel="Loading your invitations…">{children}</MemberPage>
  );
}

export function InvitationsBackLink() {
  return (
    <Link href="/invitations" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">
      Back to my invitations
    </Link>
  );
}
