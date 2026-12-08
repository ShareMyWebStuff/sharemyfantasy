import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const databaseGlobal = globalThis as unknown as { prisma?: PrismaClient };

export function getPrisma(): PrismaClient {
  if (!databaseGlobal.prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required.");
    databaseGlobal.prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString }),
      // Never log queries, which can contain login identities and secrets.
      log: [],
    });
  }
  return databaseGlobal.prisma;
}
