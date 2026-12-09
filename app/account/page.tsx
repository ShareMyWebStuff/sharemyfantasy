import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthLoading, AuthPanel } from "@/components/auth/auth-panel";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = {
  title: "Your account | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function AccountContent() {
  const { member, ageStatus } = await requireEligibleMember();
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
          <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
          <p className="break-all text-sm text-muted-foreground">{member.username}</p>
        </div>
      </div>
      <p className="mb-4 text-sm leading-6 text-muted-foreground">
        You&apos;re signed in. Only your chosen username represents you to other members.
      </p>
      <p className="mb-6 rounded-lg bg-muted p-3 text-sm leading-6 text-muted-foreground">
        {ageStatus === "verified" ? "Age verified for the UK 18+ sandbox policy." : "Age verification is required."}
      </p>
      <SignOutButton />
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
