import type { SignedInUser } from "../member-policy";
import type { Business } from "./repository";

type Dependencies = {
  readIdentity: () => Promise<SignedInUser | null>;
  isPlatformAdmin: (userId: string) => Promise<boolean>;
  getBusiness: (userId: string, organizationId: string) => Promise<Business | null>;
  redirect: (path: string) => never;
  notFound: () => never;
};

export function createBusinessAccess(dependencies: Dependencies) {
  async function requireBusinessUser(returnTo = "/business"): Promise<SignedInUser> {
    const identity = await dependencies.readIdentity();
    if (!identity) {
      const destination = returnTo === "/admin" ? "/admin" : "/business";
      dependencies.redirect(`/sign-in?next=${encodeURIComponent(destination)}`);
    }
    return identity;
  }
  async function requirePlatformAdmin(): Promise<SignedInUser> {
    const identity = await requireBusinessUser("/admin");
    if (!await dependencies.isPlatformAdmin(identity.userId)) dependencies.notFound();
    return identity;
  }
  async function requireBusinessMember(organizationId: string): Promise<SignedInUser & { business: Business }> {
    const identity = await requireBusinessUser("/business");
    const business = await dependencies.getBusiness(identity.userId, organizationId);
    if (!business) dependencies.notFound();
    return { ...identity, business };
  }
  return { requireBusinessUser, requirePlatformAdmin, requireBusinessMember };
}
