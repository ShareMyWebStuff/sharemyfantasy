import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { config } from "dotenv";
import sharp from "sharp";
import { processPhoto } from "../lib/photos/image-processing";
import { createPhotoStorage, readPhotoStorageEnvironment } from "../lib/photos/storage";

config({ path: resolve(process.cwd(), ".env"), quiet: true });

async function main() {
  if (process.argv.length > 2) {
    console.log("Usage: npm run photos:check (local development Garage only; creates and deletes synthetic objects, no database access)");
    if (process.argv.slice(2).join(" ") !== "--help") process.exitCode = 1;
    return;
  }
  let cleanup: (() => Promise<void>) | undefined;
  try {
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: process.env.NODE_ENV ?? "development" };
    const settings = readPhotoStorageEnvironment(env);
    const endpoint = new URL(settings.endpoint);
    if (!["development", "test"].includes(env.NODE_ENV ?? "") || env.RAILWAY_ENVIRONMENT_ID ||
      endpoint.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
      endpoint.port !== "3900" || settings.bucket !== "sharemyfantasy-photos" || !settings.forcePathStyle) {
      throw new Error("LOCAL_ONLY");
    }
    const storage = createPhotoStorage(env);
    const id = randomUUID();
    const imageKey = `photos/${id}/image.webp`;
    const thumbnailKey = `photos/${id}/thumbnail.webp`;
    cleanup = async () => {
      const results = await Promise.allSettled([storage.delete(imageKey), storage.delete(thumbnailKey)]);
      if (results.some((result) => result.status === "rejected")) throw new Error("CLEANUP_FAILED");
    };
    const input = await sharp({ create: { width: 32, height: 24, channels: 3, background: "#d78b7b" } }).png().toBuffer();
    const processed = await processPhoto(input);
    await storage.put(imageKey, processed.imageBytes);
    await storage.put(thumbnailKey, processed.thumbnailBytes);
    for (const [key, expected] of [[imageKey, processed.imageBytes], [thumbnailKey, processed.thumbnailBytes]] as const) {
      const downloaded = await storage.get(key);
      if (!Buffer.from(downloaded).equals(expected)) throw new Error("ROUND_TRIP_FAILED");
      const unsigned = await fetch(new URL(`/${settings.bucket}/${key}`, endpoint), {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
      });
      await unsigned.body?.cancel();
      if (unsigned.status !== 403 && unsigned.status !== 404) throw new Error("PRIVATE_ACCESS_FAILED");
    }
    await cleanup();
    cleanup = undefined;
    console.log("Private photo storage passed: processed image and thumbnail uploaded, read back, denied unsigned access, and deleted. No database or member photos were changed.");
  } catch {
    // Never print provider errors, signed requests or environment credentials.
    console.error("Photo storage check failed. Use the local Garage values from .env.example, run npm run photos:up, and retry. This check refuses Railway, production, and remote storage.");
    process.exitCode = 1;
  } finally {
    if (cleanup) await cleanup().catch(() => {
      console.error("Synthetic-object cleanup failed. Restart local Garage and retry the check; no existing member objects were targeted.");
      process.exitCode = 1;
    });
  }
}

void main();
