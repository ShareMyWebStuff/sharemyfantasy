import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import {
  createMemberAccess,
  publicMember,
  publicMemberSelect,
  signedInUserFromSession,
  type PublicMember,
  type SignedInUser,
} from "@/lib/member-policy";

export async function getSignedInUser(): Promise<SignedInUser | null> {
  const requestHeaders = await headers();
  if (!requestHeaders.get("cookie")) return null;

  const session = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true },
  });

  return signedInUserFromSession(session);
}

export async function getMemberProfile(userId: string): Promise<PublicMember | null> {
  const profile = await getPrisma().memberProfile.findUnique({
    where: { userId },
    select: publicMemberSelect,
  });

  return profile ? publicMember(profile) : null;
}

const access = createMemberAccess({
  readIdentity: getSignedInUser,
  readProfile: getMemberProfile,
  redirect,
});

export const requireSignedIn = access.requireSignedIn;
export const requireMember = access.requireMember;
