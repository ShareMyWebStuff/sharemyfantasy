import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { grantAdminToVerifiedUser } from "../lib/admin-grant";
import { getPrisma } from "../lib/prisma";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== "--user-id" || !args[1]) {
    console.error("Usage: npm run auth:grant-admin -- --user-id <existing-verified-user-id>");
    process.exitCode = 1;
    return;
  }
  let prisma: ReturnType<typeof getPrisma> | undefined;
  try {
    prisma = getPrisma();
    await grantAdminToVerifiedUser(prisma, args[1]);
    console.log(`Admin access granted to existing verified user ID ${args[1]}. No business ownership or member age access was changed.`);
  } catch {
    // Database/provider exceptions may contain credentials or private data.
    console.error("Admin grant failed. Check the database connection and migrations, and use the immutable ID of an existing verified, non-banned user.");
    process.exitCode = 1;
  } finally {
    if (prisma) await prisma.$disconnect().catch(() => {});
  }
}

void main();
