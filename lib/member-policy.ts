export type SignedInUser = Readonly<{ userId: string }>;

export type PublicMember = Readonly<{
  id: string;
  username: string;
}>;

// Keep this allowlist explicit; never include the private User relation.
export const publicMemberSelect = {
  id: true,
  username: true,
} as const;

export const USERNAME_RULES = "Use 3–24 letters, digits or underscores.";

export function isValidUsername(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_]{3,24}$/.test(value);
}

export function usernameKey(username: string): string {
  return username.toLowerCase();
}

export function publicMember(profile: PublicMember): PublicMember {
  return { id: profile.id, username: profile.username };
}

export function signedInUserFromSession(
  session: { user: { id: string; emailVerified: boolean } } | null,
): SignedInUser | null {
  if (!session?.user.emailVerified) return null;
  return { userId: session.user.id };
}

type AccessDependencies = {
  readIdentity: () => Promise<SignedInUser | null>;
  readProfile: (userId: string) => Promise<PublicMember | null>;
  redirect: (path: "/sign-in" | "/onboarding/username") => never;
};

// Both page guards use these same decisions; injecting I/O lets tests exercise
// the authorization boundary without a browser or a mock authentication server.
export function createMemberAccess(dependencies: AccessDependencies) {
  async function requireSignedIn(): Promise<SignedInUser> {
    const identity = await dependencies.readIdentity();
    if (!identity) dependencies.redirect("/sign-in");
    return identity;
  }

  async function requireMember(): Promise<PublicMember> {
    const identity = await requireSignedIn();
    const profile = await dependencies.readProfile(identity.userId);
    if (!profile) dependencies.redirect("/onboarding/username");
    return publicMember(profile);
  }

  return { requireSignedIn, requireMember };
}
