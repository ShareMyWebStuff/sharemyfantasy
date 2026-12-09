export type SignInDestination = "/account" | "/business" | "/admin";

// A sign-in URL can select an area, never an arbitrary redirect target.
// Every destination still applies its own server-side authorization checks.
export function signInDestination(value: unknown): SignInDestination {
  return value === "/business" || value === "/admin" ? value : "/account";
}

export function signInErrorDestination(destination: SignInDestination): string {
  const next = signInDestination(destination);
  return next === "/account"
    ? "/sign-in?error=sign_in_failed"
    : `/sign-in?error=sign_in_failed&next=${encodeURIComponent(next)}`;
}
