import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoading, AuthPanel } from "@/components/auth/auth-panel";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AgeVerificationControls } from "@/components/age-verification/age-verification-controls";
import { getMemberProfile, requireSignedIn } from "@/lib/members";
import { getAgeVerificationState } from "@/lib/age-verification/service";

export const metadata: Metadata = {
  title: "Age verification | ShareMyFantasy",
  robots: { index: false, follow: false },
};

async function AgeVerificationContent() {
  // Username onboarding is required, but age eligibility is deliberately not:
  // members must be able to finish the check and sign out from this screen.
  const { userId } = await requireSignedIn();
  if (!await getMemberProfile(userId)) redirect("/onboarding/username");
  const state = await getAgeVerificationState(userId);
  if (state.status === "verified") redirect("/dashboard");

  return (
    <AuthPanel>
      <div className="mb-6 space-y-3">
        {state.sandbox ? (
          <p className="inline-flex rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
            {state.hostedSandbox ? "Hosted sandbox testing" : "Local sandbox testing"}
          </p>
        ) : null}
        {state.sandbox ? (
          <p className="text-xs leading-5 text-muted-foreground">
            Test mode: Didit results are simulated. This does not establish a live age-verification pass.
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight">Verify you are 18 or over</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          This UK pilot needs a private age-assurance result before you can enter the member area.
          Didit handles the check. We keep only the private result and references needed to manage it.
        </p>
        <p className="text-xs leading-5 text-muted-foreground">
          We do not keep your selfie, identity documents, date of birth or estimated age.
          Your chosen username stays your public identity.
        </p>
        {state.hostedSandbox && !process.env.AGE_VERIFICATION_EDGE_SECRET ? (
          <p className="text-xs leading-5 text-muted-foreground">
            Country.is uses your connection&apos;s IP address to identify the country for this UK pilot.
            We do not store your IP address for this country check.
          </p>
        ) : null}
      </div>
      <AgeVerificationControls key={JSON.stringify(state)} initialState={state} />
      <div className="mt-6 border-t border-border pt-6">
        <SignOutButton />
      </div>
    </AuthPanel>
  );
}

export default function AgeVerificationPage() {
  return (
    <main className="flex flex-1 items-start justify-center px-6 py-12 sm:py-20">
      <Suspense fallback={<AuthLoading />}>
        <AgeVerificationContent />
      </Suspense>
    </main>
  );
}
