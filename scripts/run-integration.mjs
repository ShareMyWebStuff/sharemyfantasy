import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { createDisposableDatabase } from "./disposable-db.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const args = process.argv.slice(2);

if (args.length > 1 || (args.length === 1 && args[0] !== "--migrations-only")) {
  console.error("Usage: npm run test:integration, or npm run db:check");
  process.exitCode = 1;
} else {
  let disposable;
  try {
    disposable = await createDisposableDatabase();
    console.log("Created a fresh disposable PostgreSQL database; developer data is untouched.");
    const environment = { ...process.env, DATABASE_URL: disposable.url };
    const prisma = fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url));
    const prismaConfig = fileURLToPath(new URL("../prisma7.config.ts", import.meta.url));

    function printSafely(value) {
      let text = value ?? "";
      for (const databaseUrl of [process.env.DATABASE_URL, disposable.url]) {
        if (!databaseUrl) continue;
        const parsed = new URL(databaseUrl);
        for (const secret of [databaseUrl, parsed.toString(), parsed.username, parsed.password,
          decodeURIComponent(parsed.username), decodeURIComponent(parsed.password)]) {
          if (secret) text = text.split(secret).join("[redacted]");
        }
      }
      if (text.trim()) process.stdout.write(text);
    }

    function run(commandArgs, label, showSuccessOutput = false) {
      const result = spawnSync(process.execPath, commandArgs, {
        cwd: root,
        env: environment,
        encoding: "utf8",
        shell: false,
        timeout: 120_000,
        maxBuffer: 10 * 1024 * 1024,
      });
      if (showSuccessOutput || result.status !== 0) {
        printSafely(result.stdout);
        printSafely(result.stderr);
      }
      if (result.error || result.status !== 0) {
        throw new Error(`${label} failed${result.status === null ? " or timed out" : ` (exit ${result.status})`}.`);
      }
      console.log(`${label} passed.`);
    }

    run([prisma, "migrate", "deploy", "--config", prismaConfig], "Fresh migration deployment");
    run([prisma, "migrate", "status", "--config", prismaConfig], "Committed migration status");
    run([prisma, "migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--exit-code", "--config", prismaConfig], "Migration/schema drift check");

    if (args[0] !== "--migrations-only") {
      const tests = globSync("tests/integration/**/*.test.ts", { cwd: root }).sort();
      if (!tests.length) throw new Error("No integration test files were found.");
      run(["--conditions=react-server", "--import", "tsx", "--test", ...tests], "Integration tests", true);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Disposable database checks failed.");
    process.exitCode = 1;
  } finally {
    if (disposable) {
      try {
        await disposable.dispose();
        console.log("Removed this run's disposable database; developer data is untouched.");
      } catch (error) {
        console.error(error instanceof Error ? error.message : "Disposable database cleanup failed.");
        process.exitCode = 1;
      }
    }
  }
}
