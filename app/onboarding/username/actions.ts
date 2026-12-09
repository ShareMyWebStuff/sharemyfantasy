"use server";

import { redirect } from "next/navigation";
import { getMemberLandingPath, getMemberProfile, requireSignedIn } from "@/lib/members";
import { isValidUsername, USERNAME_RULES, usernameKey } from "@/lib/member-policy";
import { getPrisma } from "@/lib/prisma";

export type UsernameActionState = { error?: string };

export async function saveUsername(
  _previousState: UsernameActionState,
  formData: FormData,
): Promise<UsernameActionState> {
  // Always authenticate here, even when the page already checked the session.
  const identity = await requireSignedIn();
  if (await getMemberProfile(identity.userId)) redirect(await getMemberLandingPath(identity.userId));

  const username = formData.get("username");
  if (!isValidUsername(username)) return { error: USERNAME_RULES };

  try {
    await getPrisma().memberProfile.create({
      data: {
        userId: identity.userId,
        username,
        usernameKey: usernameKey(username),
      },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      // A second submission for this same member can also hit userId's unique
      // constraint. The first successful submission completes onboarding.
      if (await getMemberProfile(identity.userId)) redirect(await getMemberLandingPath(identity.userId));
      return { error: "That username is taken. Please choose another." };
    }

    return { error: "We couldn't save your username. Please try again." };
  }

  redirect(await getMemberLandingPath(identity.userId));
}
