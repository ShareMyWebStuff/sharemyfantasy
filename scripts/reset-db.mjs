import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const root = fileURLToPath(new URL("../", import.meta.url));
config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

function resetDatabase() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--dry-run")) {
    console.error("Usage: npm run db:reset [-- --dry-run]");
    return 1;
  }

  if (process.env.NODE_ENV === "production" || process.env.RAILWAY_ENVIRONMENT_ID) {
    console.error("db:reset is available only for the local development database.");
    return 1;
  }

  let database;
  try { database = new URL(process.env.DATABASE_URL ?? ""); } catch {
    console.error("Set DATABASE_URL in the root .env before running db:reset.");
    return 1;
  }

  // Keep this destructive helper scoped to the project's local public schema.
  // Disallow connection-query overrides such as host/socket and other schemas.
  if (
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(database.hostname) ||
    database.pathname !== "/sharemyfantasy" || database.hash ||
    [...database.searchParams].some(([key, value]) => key !== "schema" || value !== "public") ||
    database.searchParams.getAll("schema").length > 1
  ) {
    console.error("db:reset requires the local sharemyfantasy PostgreSQL database and public schema. Only the optional schema=public URL parameter is supported.");
    return 1;
  }

  if (args[0] === "--dry-run") {
    console.log("Dry run: clear the local sharemyfantasy public schema, reapply all migrations from prisma/migrations, then regenerate Prisma Client. No database changes made.");
    return 0;
  }

  console.log("Resetting the local database: all local members, sessions and age-check records will be deleted.");
  const cli = fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url));
  const configPath = fileURLToPath(new URL("../prisma7.config.ts", import.meta.url));
  for (const command of [["migrate", "reset", "--force"], ["generate"]]) {
    const result = spawnSync(process.execPath, [cli, ...command, "--config", configPath], {
      cwd: root, env: process.env, stdio: "inherit", shell: false,
    });
    if (result.error || result.status === null) {
      console.error("Prisma could not complete the database reset. Check dependencies and start the database with npm run db:up.");
      return 1;
    }
    if (result.status !== 0) return result.status;
  }
  console.log("Database reset complete. All migrations applied and Prisma Client regenerated.");
  return 0;
}

process.exitCode = resetDatabase();
