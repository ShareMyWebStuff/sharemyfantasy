export type SignInDestination = "/dashboard" | "/business" | "/admin";

// A sign-in URL can select an area, never an arbitrary redirect target.
// Every destination still applies its own server-side authorization checks.
export function signInDestination(value: unknown): SignInDestination {
  // Legacy /account return parameters use the normal member journey too.
  return value === "/business" || value === "/admin" ? value : "/dashboard";
}

export function signInErrorDestination(destination: unknown): string {
  const next = signInDestination(destination);
  return next === "/dashboard"
    ? "/sign-in?error=sign_in_failed"
    : `/sign-in?error=sign_in_failed&next=${encodeURIComponent(next)}`;
}
