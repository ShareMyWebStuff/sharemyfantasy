import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { createPhotoStorage, MAX_STORED_PHOTO_BYTES, PhotoStorageError, readPhotoStorageEnvironment, type PhotoStorageTransport } from "../lib/photos/storage";

const env = {
  NODE_ENV: "test", AWS_ENDPOINT_URL_S3: "http://127.0.0.1:3900", AWS_REGION: "garage",
  AWS_ACCESS_KEY_ID: "synthetic-access", AWS_SECRET_ACCESS_KEY: "synthetic-secret", BUCKET_NAME: "synthetic-private-photos",
  PHOTO_STORAGE_FORCE_PATH_STYLE: "true",
};
const key = "photos/10000000-0000-4000-8000-000000000001/image.webp";
const rejects = (code: PhotoStorageError["code"]) => (error: unknown) => error instanceof PhotoStorageError && error.code === code;

test("storage config supports private Tigris HTTPS and explicit loopback development S3 only", () => {
  assert.equal(readPhotoStorageEnvironment(env).forcePathStyle, true);
  const production = readPhotoStorageEnvironment({ ...env, NODE_ENV: "production", RAILWAY_ENVIRONMENT_ID: "railway", AWS_ENDPOINT_URL_S3: "https://t3.storageapi.dev", AWS_REGION: "auto", PHOTO_STORAGE_FORCE_PATH_STYLE: undefined });
  assert.equal(production.endpoint, "https://t3.storageapi.dev");
  assert.equal(production.region, "auto");
  assert.equal(production.forcePathStyle, false);
  assert.equal(readPhotoStorageEnvironment({ ...env, AWS_REGION: undefined }).region, "auto");
  for (const changes of [
    { NODE_ENV: "production" }, { RAILWAY_ENVIRONMENT_ID: "railway" },
    { NODE_ENV: undefined }, { AWS_ENDPOINT_URL_S3: "http://storage.example.com" },
    { AWS_ENDPOINT_URL_S3: "https://username:password@storage.example.com" },
    { AWS_ENDPOINT_URL_S3: "https://storage.example.com/path" },
    { AWS_ENDPOINT_URL_S3: "https://storage.example.com/?bucket=other" },
    { AWS_ENDPOINT_URL_S3: "https://storage.example.com/#other" },
    { AWS_ENDPOINT_URL_S3: "file:///private" }, { AWS_ENDPOINT_URL_S3: "not-a-url" },
    { AWS_ACCESS_KEY_ID: "" }, { AWS_SECRET_ACCESS_KEY: "secret with spaces" },
    { BUCKET_NAME: "public/other" }, { BUCKET_NAME: "UPPERCASE" }, { BUCKET_NAME: "127.0.0.1" },
    { PHOTO_STORAGE_FORCE_PATH_STYLE: "yes" }, { AWS_REGION: "auto/private" },
  ]) assert.throws(() => readPhotoStorageEnvironment({ ...env, ...changes }), rejects("CONFIGURATION"));
});

test("object operations use the fixed bucket, private cache control and no ACLs or public URLs", async () => {
  const commands: (PutObjectCommand | GetObjectCommand | DeleteObjectCommand)[] = [];
  const bytes = Buffer.from("synthetic processed WebP fixture");
  const transport: PhotoStorageTransport = {
    async send(command, options) {
      commands.push(command);
      assert.ok(options?.abortSignal instanceof AbortSignal);
      if (command instanceof GetObjectCommand) return { Body: Readable.from([bytes.subarray(0, 8), bytes.subarray(8)]), ContentType: "image/webp", ContentLength: bytes.length };
      return {};
    },
  };
  const storage = createPhotoStorage(env, { client: transport });
  await storage.put(key, bytes);
  const put = commands[0] as PutObjectCommand;
  assert.equal(put.input.Bucket, env.BUCKET_NAME);
  assert.equal(put.input.Key, key);
  assert.equal(put.input.ContentType, "image/webp");
  assert.equal(put.input.CacheControl, "private, no-store");
  assert.equal(put.input.ACL, undefined);
  assert.equal(put.input.Metadata, undefined);
  assert.deepEqual(await storage.get(key), bytes);
  await storage.delete(key);
  await storage.delete(key);
  assert.equal(commands.filter((command) => command instanceof DeleteObjectCommand).length, 2);
  assert.deepEqual(Object.keys(storage).sort(), ["delete", "get", "put"]);
});

test("invalid keys and object uploads never reach S3", async () => {
  let calls = 0;
  const storage = createPhotoStorage(env, { client: { async send() { calls += 1; return {}; } } });
  for (const bad of ["other-bucket/image.webp", "photos/../private/image.webp", "https://storage.example.com/private", key + "?public=1", key.replace("image.webp", "original.jpg")]) {
    await assert.rejects(storage.get(bad), rejects("INVALID_OBJECT"));
    await assert.rejects(storage.delete(bad), rejects("INVALID_OBJECT"));
    await assert.rejects(storage.put(bad, Buffer.from("x")), rejects("INVALID_OBJECT"));
  }
  await assert.rejects(storage.put(key, Buffer.alloc(0)), rejects("INVALID_OBJECT"));
  await assert.rejects(storage.put(key, Buffer.alloc(MAX_STORED_PHOTO_BYTES + 1)), rejects("INVALID_OBJECT"));
  await assert.rejects(storage.put(key, Buffer.from("x"), "image/png" as "image/webp"), rejects("INVALID_OBJECT"));
  assert.equal(calls, 0);
});

test("downloads enforce declared and actual byte bounds, content type and complete streams", async () => {
  for (const response of [
    { Body: Readable.from([Buffer.from("x")]), ContentType: "image/webp", ContentLength: MAX_STORED_PHOTO_BYTES + 1 },
    { Body: Readable.from([Buffer.alloc(MAX_STORED_PHOTO_BYTES), Buffer.from("x")]), ContentType: "image/webp" },
    { Body: Readable.from([Buffer.from("x")]), ContentType: "text/html", ContentLength: 1 },
    { Body: Readable.from([Buffer.from("x")]), ContentType: "image/webp", ContentLength: 2 },
    { Body: Readable.from([]), ContentType: "image/webp" },
    { Body: Readable.from(["non-binary-data"]), ContentType: "image/webp" },
    { ContentType: "image/webp", ContentLength: 1 },
  ]) {
    const storage = createPhotoStorage(env, { client: { async send() { return response; } } });
    await assert.rejects(storage.get(key), rejects("INVALID_OBJECT"));
    if (response.Body) assert.equal(response.Body.destroyed, true);
  }
});

test("transport failures and timeouts return static errors without private provider data", async () => {
  const secret = "private-key-secret-endpoint-response";
  const failed = createPhotoStorage(env, { client: { async send() { throw new Error(secret); } } });
  await assert.rejects(failed.get(key), (error: unknown) => error instanceof PhotoStorageError && error.code === "UNAVAILABLE" && !String(error).includes(secret));
  let aborted = false;
  const stalled = createPhotoStorage(env, { timeoutMs: 10, client: { async send(_command, options) {
    options?.abortSignal?.addEventListener("abort", () => { aborted = true; });
    return new Promise(() => {});
  } } });
  await assert.rejects(stalled.get(key), rejects("UNAVAILABLE"));
  assert.equal(aborted, true);
  const slowBody = new Readable({ read() {} });
  const stalledBody = createPhotoStorage(env, { timeoutMs: 10, client: { async send() { return { Body: slowBody, ContentType: "image/webp" }; } } });
  await assert.rejects(stalledBody.get(key), rejects("UNAVAILABLE"));
  assert.equal(slowBody.destroyed, true);
});
