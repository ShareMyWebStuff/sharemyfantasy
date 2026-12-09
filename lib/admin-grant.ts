import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";

/** Operator-only primitive: never import this into an HTTP route or action. */
export async function grantAdminToVerifiedUser(prisma: PrismaClient, userId: string): Promise<void> {
  if (!userId || userId.length > 128 || userId.trim() !== userId || /[\s\0]/.test(userId)) {
    throw new Error("Supply the immutable ID of an existing verified user.");
  }
  // The verification and ban checks are in the write itself, not a preceding
  // lookup. Repeating this exact operator command is safe and changes no owner
  // memberships, usernames, age results or invitation permissions.
  const result = await prisma.user.updateMany({
    where: { id: userId, emailVerified: true, banned: false },
    data: { role: "admin" },
  });
  if (result.count !== 1) throw new Error("The target must be an existing verified user who is not banned. No role was granted.");
}
