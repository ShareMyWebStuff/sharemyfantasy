import "server-only";
import { getPrisma } from "@/lib/prisma";

// Navigation hints only. Pages and mutations must use their own fresh guards.
export async function getAccountAreaAccess(userId: string) {
  const user = await getPrisma().user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      emailVerified: true,
      banned: true,
      _count: { select: { organizationMemberships: { where: { role: { in: ["owner", "member"] } } } } },
    },
  });
  const active = Boolean(user?.emailVerified && !user.banned);
  return {
    isAdmin: active && user?.role === "admin",
    isVenuePartner: active && (user?._count.organizationMemberships ?? 0) > 0,
  };
}
