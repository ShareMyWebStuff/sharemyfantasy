import { redirect } from "next/navigation";
import { getMemberLandingPath, getMemberProfile, requireSignedIn } from "@/lib/members";
import { recheckAgeVerification } from "@/lib/age-verification/service";

const sessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const { userId } = await requireSignedIn();
  if (!await getMemberProfile(userId)) redirect("/onboarding/username");

  // The documented session parameter is correlation only, never age evidence.
  // Missing, duplicate, malformed, foreign or old references cannot poll a new
  // attempt. The service compares against the current owned row and retrieves
  // the authoritative provider decision; callback status is always ignored.
  const sessions = new URL(request.url).searchParams.getAll("verificationSessionId");
  if (sessions.length === 1 && sessionIdPattern.test(sessions[0])) {
    await recheckAgeVerification(userId, sessions[0]);
  }
  redirect(await getMemberLandingPath(userId));
}
