import { redirect } from "next/navigation";
import { getMemberLandingPath, getMemberProfile, requireSignedIn } from "@/lib/members";
import { recheckAgeVerification } from "@/lib/age-verification/service";

export async function GET() {
  const { userId } = await requireSignedIn();
  if (!await getMemberProfile(userId)) redirect("/onboarding/username");

  // All return query parameters are ignored. The service retrieves only this
  // authenticated member's current attempt and verifies its provider binding.
  await recheckAgeVerification(userId);
  redirect(await getMemberLandingPath(userId));
}
