import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoading, AuthPanel } from "@/components/auth/auth-panel";
import { SignInForm } from "@/components/auth/sign-in-form";
import { getMemberLandingPath, getMemberProfile, getSignedInUser } from "@/lib/members";
import { signInDestination } from "@/lib/auth-destination";

export const metadata: Metadata = {
  title: "Sign in | ShareMyFantasy",
  robots: { index: false, follow: false },
};

type SignInPageProps = {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
};

async function SignInContent({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const destination = signInDestination(params.next);
  const identity = await getSignedInUser();
  if (identity) {
    if (destination !== "/dashboard") redirect(destination);
    const member = await getMemberProfile(identity.userId);
    redirect(member ? await getMemberLandingPath(identity.userId) : "/onboarding/username");
  }

  return (
    <AuthPanel>
      <div className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          Welcome to ShareMyFantasy. Sign in or create an account with an email code or Google.
        </p>
        {destination === "/business" ? (
          <p className="text-sm leading-6 text-muted-foreground">
            You’ll return to business applications after signing in. Joining as a
            business contact doesn’t create a public dating profile.
          </p>
        ) : null}
      </div>
      <SignInForm callbackFailed={Boolean(params.error)} destination={destination} />
    </AuthPanel>
  );
}

export default function SignInPage(props: SignInPageProps) {
  return (
    <main className="flex flex-1 items-start justify-center px-6 py-12 sm:py-20">
      <Suspense fallback={<AuthLoading />}>
        <SignInContent {...props} />
      </Suspense>
    </main>
  );
}
