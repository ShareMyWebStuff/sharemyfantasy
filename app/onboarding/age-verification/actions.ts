"use server";

import { redirect } from "next/navigation";
import { getMemberProfile, requireSignedIn } from "@/lib/members";
import {
  getAgeVerificationState,
  recheckAgeVerification,
  startAgeVerification,
  type AgeVerificationView,
} from "@/lib/age-verification/service";

export async function ageVerificationAction(
  _previousState: AgeVerificationView,
  formData: FormData,
): Promise<AgeVerificationView> {
  // The browser never supplies an account, attempt or provider session ID.
  const { userId } = await requireSignedIn();
  if (!await getMemberProfile(userId)) redirect("/onboarding/username");

  const intent = formData.get("intent");
  if (intent === "start") {
    const result = await startAgeVerification(userId);
    if (result.kind === "redirect") redirect(result.url);
    if (result.state.status === "verified") redirect("/dashboard");
    return result.state;
  }

  const state = intent === "check"
    ? await recheckAgeVerification(userId)
    : await getAgeVerificationState(userId);
  if (state.status === "verified") redirect("/dashboard");
  return state;
}
