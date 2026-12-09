import "server-only";
import { createPhotoRepository, type AccessiblePhoto, type PhotoAccessRecord, type PhotoStorageRecord } from "./repository";
import { processPhoto, PhotoProcessingError } from "./image-processing";
import { createPhotoStorage, PhotoStorageError, type PhotoStorage } from "./storage";
import { validatePhotoUpload } from "./validation";

type Dependencies = {
  repository?: ReturnType<typeof createPhotoRepository>;
  storage?: () => PhotoStorage;
  process?: typeof processPhoto;
  assertEligible?: (memberId: string) => Promise<void>;
  now?: () => Date;
};
export type PhotoUploadResult = { ok: true } | { ok: false; error: string; status: number };

// Never return object keys to a page, client component or public identity DTO.
function summary(photo: PhotoAccessRecord): AccessiblePhoto {
  return { id: photo.id, audience: photo.audience, width: photo.width, height: photo.height,
    createdAt: photo.createdAt, owner: { id: photo.owner.id, username: photo.owner.username } };
}

export function createPhotoService(dependencies: Dependencies = {}) {
  const repository = dependencies.repository ?? createPhotoRepository();
  const storage = dependencies.storage ?? createPhotoStorage;
  const process = dependencies.process ?? processPhoto;
  const now = dependencies.now ?? (() => new Date());
  const assertEligible = dependencies.assertEligible ?? (async (memberId: string) => {
    const { requireEligibleMember } = await import("@/lib/members");
    const { member } = await requireEligibleMember();
    if (member.id !== memberId) throw new Error("Photo access unavailable.");
  });

  async function cleanRecord(ownerId: string, record: PhotoStorageRecord): Promise<boolean> {
    try {
      const objects = storage();
      // Wait for BOTH operations to settle. A rejected sibling must not leave a
      // late-running write/delete that can escape our cleanup bookkeeping.
      const result = await Promise.allSettled([objects.delete(record.imageKey), objects.delete(record.thumbnailKey)]);
      if (result.some((item) => item.status === "rejected")) return false;
      await repository.markPhotoCleaned(ownerId, record.id);
      return true;
    } catch { return false; }
  }

  async function cleanupOwnPhotos(ownerId: string): Promise<void> {
    // A crashed upload never becomes visible. Expiring it also releases its slot.
    await repository.expirePendingPhotos(ownerId, new Date(now().getTime() - 10 * 60_000));
    const records = await repository.listCleanupPhotos(ownerId);
    // Bound housekeeping per request; tombstones remain available for retries.
    await Promise.allSettled(records.slice(0, 6).map((record) => cleanRecord(ownerId, record)));
  }

  async function uploadPhoto(ownerId: string, file: { size: number; type: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<PhotoUploadResult> {
    const validation = validatePhotoUpload(file);
    if (!validation.ok) return { ok: false, error: validation.error, status: file.size > 10 * 1024 * 1024 ? 413 : 400 };
    let upload: PhotoStorageRecord | undefined;
    try {
      // Validate configuration before reserving a scarce gallery slot.
      const objects = storage();
      await assertEligible(ownerId);
      await cleanupOwnPhotos(ownerId);
      const reserved = await repository.reservePhoto(ownerId);
      if (!reserved.ok) return { ok: false, status: reserved.reason === "limit" ? 409 : 404,
        error: reserved.reason === "limit" ? "You have six photos. Delete one before adding another." : "This photo is unavailable." };
      upload = reserved.upload;
      const input = new Uint8Array(await file.arrayBuffer());
      if (input.byteLength !== file.size) throw new PhotoProcessingError("INVALID_IMAGE");
      const processed = await process(input);
      const writes = await Promise.allSettled([
        objects.put(upload.imageKey, processed.imageBytes), objects.put(upload.thumbnailKey, processed.thumbnailBytes),
      ]);
      if (writes.some((item) => item.status === "rejected")) throw new PhotoStorageError("UNAVAILABLE");
      // A pass or session may have expired while the image was being prepared.
      await assertEligible(ownerId);
      const saved = await repository.finalizePhoto(ownerId, upload.id, {
        width: processed.width, height: processed.height, byteSize: processed.imageBytes.byteLength,
      });
      if (!saved) throw new PhotoStorageError("UNAVAILABLE");
      return { ok: true };
    } catch (error) {
      if (upload) {
        // Tombstone FIRST. Storage failure cannot restore access, and cleanup is
        // retried later if either object store operation fails.
        try {
          const aborted = await repository.abortUpload(ownerId, upload.id);
          if (aborted) await cleanRecord(ownerId, aborted);
        } catch { /* Keep the hidden reservation for expiry/retry. */ }
      }
      if (error instanceof PhotoProcessingError) return { ok: false, error: error.message, status: 400 };
      if (error instanceof PhotoStorageError && error.code === "CONFIGURATION") return { ok: false, error: "Photo uploads are not configured yet. Please try again later.", status: 503 };
      // Raw decoder, storage and database errors may contain private data.
      return { ok: false, error: "We couldn't upload this photo. Please try again.", status: 503 };
    }
  }

  async function deleteOwnPhoto(ownerId: string, photoId: string): Promise<boolean> {
    const deleted = await repository.markPhotoDeleted(ownerId, photoId);
    if (!deleted) return false;
    await cleanRecord(ownerId, deleted);
    return true;
  }

  async function getAccessiblePhoto(viewerId: string, photoId: string): Promise<AccessiblePhoto | null> {
    const photo = await repository.resolvePhotoAccess(viewerId, photoId);
    return photo ? summary(photo) : null;
  }
  async function getAccessibleMainPhoto(viewerId: string, ownerId: string): Promise<AccessiblePhoto | null> {
    const photo = await repository.getMainPhotoAccess(viewerId, ownerId);
    return photo ? summary(photo) : null;
  }

  async function readPhotoBytes(viewerId: string, photoId: string, variant: "image" | "thumbnail", ownerAvatarId?: string): Promise<Uint8Array | null> {
    await assertEligible(viewerId);
    const resolve = () => ownerAvatarId ? repository.getMainPhotoAccess(viewerId, ownerAvatarId) : repository.resolvePhotoAccess(viewerId, photoId);
    const photo = await resolve();
    if (!photo || photo.id !== photoId) return null;
    const bytes = await storage().get(variant === "thumbnail" ? photo.thumbnailKey : photo.imageKey);
    // Do not deliver bytes when a grant/main selection was changed during S3 I/O.
    await assertEligible(viewerId);
    const current = await resolve();
    return current?.id === photoId ? bytes : null;
  }

  return { uploadPhoto, deleteOwnPhoto, cleanupOwnPhotos, readPhotoBytes, getAccessiblePhoto, getAccessibleMainPhoto,
    listOwnPhotos: repository.listOwnPhotos, listSharedPhotos: repository.listSharedWithMe, getOwnPhoto: repository.getOwnPhoto };
}

export const listOwnPhotos = (memberId: string) => createPhotoService().listOwnPhotos(memberId);
export const listSharedPhotos = (memberId: string) => createPhotoService().listSharedPhotos(memberId);
export const getOwnPhoto = (memberId: string, photoId: string) => createPhotoService().getOwnPhoto(memberId, photoId);
export const getAccessiblePhoto = (memberId: string, photoId: string) => createPhotoService().getAccessiblePhoto(memberId, photoId);
export const getAccessibleMainPhoto = (memberId: string, ownerId: string) => createPhotoService().getAccessibleMainPhoto(memberId, ownerId);
export const cleanupOwnPhotos = (memberId: string) => createPhotoService().cleanupOwnPhotos(memberId);
