import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const envPath = fileURLToPath(new URL("../.env", import.meta.url));

try {
  const contents = await readFile(envPath, "utf8");
  const pattern = /^BETTER_AUTH_SECRET\s*=([^\r\n]*)/m;
  const existing = contents.match(pattern)?.[1]?.trim();

  if (existing && existing !== '""' && existing !== "''") {
    throw new Error(
      "BETTER_AUTH_SECRET is already set in .env. Keep it to preserve existing sessions.",
    );
  }

  const entry = `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`;
  const updated = pattern.test(contents)
    ? contents.replace(pattern, entry)
    : `${contents.trimEnd()}\n${entry}\n`;

  await writeFile(envPath, updated, { mode: 0o600 });
  console.log("Generated BETTER_AUTH_SECRET in .env. Its value was not printed.");
} catch (error) {
  if (error?.code === "ENOENT") {
    console.error("Create .env from .env.example before running npm run auth:secret.");
  } else {
    console.error(error instanceof Error ? error.message : "Unable to update .env.");
  }
  process.exitCode = 1;
}
