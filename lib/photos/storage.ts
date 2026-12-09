import "server-only";
import { isIP } from "node:net";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export const MAX_STORED_PHOTO_BYTES = 10 * 1024 * 1024;
const OBJECT_KEY = /^photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:image|thumbnail)\.webp$/;
type Environment = Readonly<Record<string, string | undefined>>;

export class PhotoStorageError extends Error {
  constructor(public readonly code: "CONFIGURATION" | "UNAVAILABLE" | "INVALID_OBJECT") {
    super(code === "CONFIGURATION" ? "Private photo storage is not configured." : "The private photo could not be stored or retrieved. Please try again.");
    this.name = "PhotoStorageError";
  }
}

export function readPhotoStorageEnvironment(env: Environment = process.env) {
  const fail = () => { throw new PhotoStorageError("CONFIGURATION"); };
  let endpoint: URL;
  try { endpoint = new URL(env.AWS_ENDPOINT_URL_S3 ?? ""); } catch { return fail(); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  const allowLocalHttp = local && ["development", "test"].includes(env.NODE_ENV ?? "") && !env.RAILWAY_ENVIRONMENT_ID;
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== "/" ||
    (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && allowLocalHttp))) return fail();
  const bucket = env.BUCKET_NAME ?? "";
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) || bucket.includes("..") ||
    bucket.includes(".-") || bucket.includes("-.") || isIP(bucket)) return fail();
  const accessKeyId = env.AWS_ACCESS_KEY_ID ?? "";
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY ?? "";
  if (!accessKeyId || !secretAccessKey || /\s/.test(accessKeyId) || /\s/.test(secretAccessKey)) return fail();
  const region = env.AWS_REGION || "auto";
  if (!/^[a-z0-9-]{1,64}$/.test(region)) return fail();
  const pathStyle = env.PHOTO_STORAGE_FORCE_PATH_STYLE;
  if (pathStyle !== undefined && pathStyle !== "" && pathStyle !== "true" && pathStyle !== "false") return fail();
  return { endpoint: endpoint.origin, bucket, region, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: pathStyle === "true" };
}

export type PhotoStorage = {
  put(key: string, bytes: Uint8Array, contentType?: "image/webp"): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
};
export type PhotoStorageTransport = {
  send(command: PutObjectCommand | GetObjectCommand | DeleteObjectCommand, options?: { abortSignal?: AbortSignal }): Promise<unknown>;
};
type StreamBody = AsyncIterable<unknown> & { destroy?: () => void };

/** Lazily construct from server configuration, never during module import. */
export function createPhotoStorage(
  env: Environment = process.env,
  { client: injectedClient, timeoutMs = 10_000 }: { client?: PhotoStorageTransport; timeoutMs?: number } = {},
): PhotoStorage {
  const config = readPhotoStorageEnvironment(env);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10_000) throw new PhotoStorageError("CONFIGURATION");
  const client: PhotoStorageTransport = injectedClient ?? new S3Client({
    endpoint: config.endpoint, region: config.region, credentials: config.credentials,
    forcePathStyle: config.forcePathStyle, maxAttempts: 2, followRegionRedirects: false,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });

  function keyCheck(key: string) {
    if (typeof key !== "string" || !OBJECT_KEY.test(key)) throw new PhotoStorageError("INVALID_OBJECT");
  }

  async function operation<Value>(run: (signal: AbortSignal, registerBody: (body: StreamBody) => void) => Promise<Value>): Promise<Value> {
    const controller = new AbortController();
    let body: StreamBody | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const destroyBody = () => { try { body?.destroy?.(); } catch { /* Do not expose transport failures. */ } };
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        destroyBody();
        reject(new PhotoStorageError("UNAVAILABLE"));
      }, timeoutMs);
    });
    try {
      return await Promise.race([run(controller.signal, (stream) => { body = stream; }), deadline]);
    } catch (error) {
      controller.abort();
      destroyBody();
      if (error instanceof PhotoStorageError) throw error;
      // Never expose/log SDK errors: they can contain endpoints or credentials.
      throw new PhotoStorageError("UNAVAILABLE");
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  return {
    async put(key, bytes, contentType = "image/webp") {
      keyCheck(key);
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > MAX_STORED_PHOTO_BYTES || contentType !== "image/webp") {
        throw new PhotoStorageError("INVALID_OBJECT");
      }
      await operation(async (abortSignal) => {
        await client.send(new PutObjectCommand({
          Bucket: config.bucket, Key: key, Body: bytes, ContentType: "image/webp",
          ContentLength: bytes.byteLength, CacheControl: "private, no-store",
          // ACLs are omitted for Tigris and bucket-owner-enforced compatibility.
          // The configured bucket must be private; no public URL is generated.
        }), { abortSignal });
      });
    },
    async get(key) {
      keyCheck(key);
      return operation(async (abortSignal, registerBody) => {
        const response = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }), { abortSignal }) as {
          Body?: StreamBody; ContentLength?: number; ContentType?: string;
        };
        const body = response.Body;
        if (!body || typeof body[Symbol.asyncIterator] !== "function") throw new PhotoStorageError("INVALID_OBJECT");
        registerBody(body);
        if (response.ContentType !== "image/webp" || (response.ContentLength !== undefined &&
          (!Number.isInteger(response.ContentLength) || response.ContentLength < 1 || response.ContentLength > MAX_STORED_PHOTO_BYTES))) {
          throw new PhotoStorageError("INVALID_OBJECT");
        }
        const chunks: Uint8Array[] = [];
        let size = 0;
        for await (const chunk of body) {
          if (!(chunk instanceof Uint8Array)) throw new PhotoStorageError("INVALID_OBJECT");
          size += chunk.byteLength;
          if (size > MAX_STORED_PHOTO_BYTES) throw new PhotoStorageError("INVALID_OBJECT");
          chunks.push(chunk);
        }
        if (!size || (response.ContentLength !== undefined && response.ContentLength !== size)) throw new PhotoStorageError("INVALID_OBJECT");
        return Buffer.concat(chunks, size);
      });
    },
    async delete(key) {
      keyCheck(key);
      await operation(async (abortSignal) => {
        // S3 deletion is idempotent, including an object already removed by a
        // prior retry. Authorization is the caller's database policy boundary.
        await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }), { abortSignal });
      });
    },
  };
}
