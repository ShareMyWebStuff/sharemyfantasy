import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Next.js and Compose use this same root .env. Railway environment variables win.
config({ path: fileURLToPath(new URL(".env", import.meta.url)), quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Generation needs no credentials or live database; migration commands still
  // require DATABASE_URL to be present before opening a connection.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
