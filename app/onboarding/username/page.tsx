import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoading, AuthPanel } from "@/components/auth/auth-panel";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { UsernameForm } from "@/components/auth/username-form";
import { getMemberLandingPath, getMemberProfile, requireSignedIn } from "@/lib/members";

export const metadata: Metadata = {
  title: "Choose a username | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function UsernameContent() {
  const { userId } = await requireSignedIn();
  const member = await getMemberProfile(userId);
  if (member) redirect(await getMemberLandingPath(userId));

  return (
    <AuthPanel>
      <div className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Choose your username</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          This is how other members will know you. Your login email, real name and Google photo stay private.
        </p>
      </div>
      <UsernameForm />
      <div className="mt-6 border-t border-border pt-6">
        <SignOutButton />
      </div>
    </AuthPanel>
  );
}

export default function UsernamePage() {
  return (
    <main className="flex flex-1 items-start justify-center px-6 py-12 sm:py-20">
      <Suspense fallback={<AuthLoading />}>
        <UsernameContent />
      </Suspense>
    </main>
  );
}
