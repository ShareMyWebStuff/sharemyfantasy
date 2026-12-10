import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { publicMemberSelect } from "@/lib/member-policy";
import { PHOTO_LIMIT, isPhotoAudience, selectedUsernameKeys, validPhotoId, validPhotoMemberId, validProcessedPhoto, type PhotoAudience } from "./validation";

export type PhotoStorageRecord = Readonly<{ id: string; imageKey: string; thumbnailKey: string }>;
export type OwnerPhoto = Readonly<{
  id: string; audience: PhotoAudience; isMain: boolean; width: number; height: number; createdAt: Date;
  grants: Array<{ id: string; username: string }>;
}>;
export type AccessiblePhoto = Readonly<{
  id: string; audience: PhotoAudience; width: number; height: number; createdAt: Date; owner: { id: string; username: string };
}>;
export type PhotoAccessRecord = AccessiblePhoto & PhotoStorageRecord & { contentType: "image/webp" };
export type PhotoEligibilityContext = Readonly<{ workflowId: string; policyVersion: string; now: Date }>;
export type ReservePhotoResult = { ok: true; upload: PhotoStorageRecord } | { ok: false; reason: "limit" | "unavailable" };
export type SavePhotoAudienceResult = { ok: true; photo: OwnerPhoto } | { ok: false; reason: "unavailable" | "invalid_audience" | "invalid_recipients" };
type Transaction = Prisma.TransactionClient;
const activeUser = { emailVerified: true, banned: false } as const;
const storageSelect = { id: true, imageKey: true, thumbnailKey: true } as const;
const ownerPhotoSelect = {
  id: true, audience: true, width: true, height: true, createdAt: true,
  grants: { orderBy: { granteeMemberId: "asc" }, select: { grantee: { select: publicMemberSelect } } },
} as const;
const accessibleSelect = {
  id: true, audience: true, width: true, height: true, createdAt: true, owner: { select: publicMemberSelect },
} as const;

export function createPhotoRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();
  async function lockOwner(tx: Transaction, ownerId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; mainPhotoId: string | null; hasPhotoHistory: boolean }>>`
      SELECT p."id", p."mainPhotoId", p."hasPhotoHistory" FROM "member_profile" p
      JOIN "user" u ON u."id" = p."userId"
      WHERE p."id" = ${ownerId} AND u."emailVerified" = true AND u."banned" = false FOR UPDATE OF p`;
    return rows[0] ?? null;
  }
  async function ownedPhoto(db: PrismaClient | Transaction, ownerId: string, photoId: string): Promise<OwnerPhoto | null> {
    const row = await db.profilePhoto.findFirst({
      where: { id: photoId, ownerMemberId: ownerId, status: "ready", owner: { user: activeUser } },
      select: { ...ownerPhotoSelect, owner: { select: { mainPhotoId: true } } },
    });
    return row ? {
      id: row.id, audience: row.audience as PhotoAudience, width: row.width!, height: row.height!, createdAt: row.createdAt,
      isMain: row.owner.mainPhotoId === row.id, grants: row.grants.map(({ grantee }) => grantee),
    } : null;
  }
  async function reservePhoto(ownerId: string): Promise<ReservePhotoResult> {
    if (!validPhotoMemberId(ownerId)) return { ok: false, reason: "unavailable" };
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, ownerId)) return { ok: false, reason: "unavailable" };
      const count = await tx.profilePhoto.count({ where: { ownerMemberId: ownerId, status: { in: ["uploading", "ready"] } } });
      if (count >= PHOTO_LIMIT) return { ok: false, reason: "limit" };
      const id = randomUUID();
      const upload = await tx.profilePhoto.create({
        data: { id, ownerMemberId: ownerId, imageKey: `photos/${id}/image.webp`, thumbnailKey: `photos/${id}/thumbnail.webp` }, select: storageSelect,
      });
      return { ok: true, upload };
    });
  }
  async function finalizePhoto(ownerId: string, photoId: string, metadata: { width: number; height: number; byteSize: number }): Promise<OwnerPhoto | null> {
    if (!validPhotoMemberId(ownerId) || !validPhotoId(photoId) || !validProcessedPhoto(metadata)) return null;
    return database().$transaction(async (tx) => {
      const owner = await lockOwner(tx, ownerId);
      if (!owner) return null;
      const photo = await tx.profilePhoto.findFirst({ where: { id: photoId, ownerMemberId: ownerId }, select: { status: true } });
      if (!photo || photo.status === "deleted") return null;
      if (photo.status === "uploading") {
        await tx.profilePhoto.update({ where: { id: photoId, ownerMemberId: ownerId, status: "uploading" }, data: {
          status: "ready", width: metadata.width, height: metadata.height, byteSize: metadata.byteSize,
        } });
        // Reservation order is irrelevant: only the first completed upload
        // ever becomes main automatically. Deletion never resets this history.
        if (!owner.hasPhotoHistory) await tx.memberProfile.update({ where: { id: ownerId }, data: { hasPhotoHistory: true, mainPhotoId: photoId } });
      }
      return ownedPhoto(tx, ownerId, photoId);
    });
  }
  async function listOwnPhotos(ownerId: string): Promise<OwnerPhoto[]> {
    if (!validPhotoMemberId(ownerId)) return [];
    const profile = await database().memberProfile.findFirst({ where: { id: ownerId, user: activeUser }, select: {
      mainPhotoId: true, photos: { where: { status: "ready" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: ownerPhotoSelect },
    } });
    return profile?.photos.map((row) => ({
      id: row.id, audience: row.audience as PhotoAudience, width: row.width!, height: row.height!, createdAt: row.createdAt,
      isMain: row.id === profile.mainPhotoId, grants: row.grants.map(({ grantee }) => grantee),
    })) ?? [];
  }
  async function getOwnPhoto(ownerId: string, photoId: string): Promise<OwnerPhoto | null> {
    if (!validPhotoMemberId(ownerId) || !validPhotoId(photoId)) return null;
    return ownedPhoto(database(), ownerId, photoId);
  }
  async function getOwnerEligibilityContext(ownerId: string, now = new Date()): Promise<PhotoEligibilityContext | null> {
    if (!validPhotoMemberId(ownerId) || !(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
    const profile = await database().memberProfile.findFirst({ where: {
      id: ownerId, user: { ...activeUser, ageVerification: { is: { status: "APPROVED", environment: "sandbox", country: "GB", expiresAt: { gt: now } } } },
    }, select: { user: { select: { ageVerification: { select: { workflowId: true, policyVersion: true } } } } } });
    const age = profile?.user.ageVerification;
    return age ? { workflowId: age.workflowId, policyVersion: age.policyVersion, now } : null;
  }
  async function savePhotoAudience(ownerId: string, photoId: string, audience: PhotoAudience, usernames: string[], eligibility: PhotoEligibilityContext): Promise<SavePhotoAudienceResult> {
    if (!validPhotoMemberId(ownerId) || !validPhotoId(photoId)) return { ok: false, reason: "unavailable" };
    if (!isPhotoAudience(audience)) return { ok: false, reason: "invalid_audience" };
    const keys = audience === "selected_members" ? selectedUsernameKeys(usernames) : [];
    if (!keys) return { ok: false, reason: "invalid_recipients" };
    if (audience === "selected_members" && (!eligibility || typeof eligibility.workflowId !== "string" || !eligibility.workflowId ||
      typeof eligibility.policyVersion !== "string" || !eligibility.policyVersion || !(eligibility.now instanceof Date) || !Number.isFinite(eligibility.now.getTime()))) return { ok: false, reason: "invalid_recipients" };
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, ownerId)) return { ok: false, reason: "unavailable" };
      if (!await tx.profilePhoto.findFirst({ where: { id: photoId, ownerMemberId: ownerId, status: "ready" }, select: { id: true } })) return { ok: false, reason: "unavailable" };
      const recipients = keys.length ? await tx.memberProfile.findMany({ where: {
        id: { not: ownerId }, usernameKey: { in: keys },
        user: { ...activeUser, ageVerification: { is: {
          status: "APPROVED", environment: "sandbox", country: "GB", expiresAt: { gt: eligibility.now },
          workflowId: eligibility.workflowId, policyVersion: eligibility.policyVersion,
        } } },
      }, select: { id: true } }) : [];
      if (recipients.length !== keys.length) return { ok: false, reason: "invalid_recipients" };
      // Replace everything together only on explicit Save. Leaving selected
      // clears old grants, so switching back cannot silently restore access.
      await tx.photoGrant.deleteMany({ where: { photoId } });
      if (recipients.length) await tx.photoGrant.createMany({ data: recipients.map(({ id }) => ({ photoId, granteeMemberId: id })) });
      await tx.profilePhoto.update({ where: { id: photoId, ownerMemberId: ownerId, status: "ready" }, data: { audience } });
      const photo = await ownedPhoto(tx, ownerId, photoId);
      return photo ? { ok: true, photo } : { ok: false, reason: "unavailable" };
    });
  }
  async function setMainPhoto(ownerId: string, photoId: string): Promise<boolean> {
    if (!validPhotoMemberId(ownerId) || !validPhotoId(photoId)) return false;
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, ownerId) || !await tx.profilePhoto.findFirst({ where: { id: photoId, ownerMemberId: ownerId, status: "ready" }, select: { id: true } })) return false;
      await tx.memberProfile.update({ where: { id: ownerId }, data: { mainPhotoId: photoId, hasPhotoHistory: true } });
      return true;
    });
  }
  async function deletePhoto(ownerId: string, photoId: string, onlyUploading: boolean): Promise<PhotoStorageRecord | null> {
    if (!validPhotoMemberId(ownerId) || !validPhotoId(photoId)) return null;
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, ownerId)) return null;
      const photo = await tx.profilePhoto.findFirst({ where: { id: photoId, ownerMemberId: ownerId }, select: { ...storageSelect, status: true } });
      if (!photo || (onlyUploading && photo.status === "ready")) return null;
      if (photo.status !== "deleted") await tx.profilePhoto.update({ where: { id: photoId, ownerMemberId: ownerId }, data: { status: "deleted", deletedAt: new Date() } });
      await tx.photoGrant.deleteMany({ where: { photoId } });
      await tx.memberProfile.updateMany({ where: { id: ownerId, mainPhotoId: photoId }, data: { mainPhotoId: null } });
      return { id: photo.id, imageKey: photo.imageKey, thumbnailKey: photo.thumbnailKey };
    });
  }
  const markPhotoDeleted = (ownerId: string, photoId: string) => deletePhoto(ownerId, photoId, false);
  const abortUpload = (ownerId: string, photoId: string) => deletePhoto(ownerId, photoId, true);
  async function markPhotoCleaned(ownerId: string, photoId: string): Promise<boolean> {
    if (!validPhotoMemberId(ownerId) || !validPhotoId(photoId)) return false;
    const result = await database().profilePhoto.updateMany({
      where: { id: photoId, ownerMemberId: ownerId, status: "deleted", cleanedAt: null, owner: { user: activeUser } }, data: { cleanedAt: new Date() },
    });
    return result.count === 1;
  }
  async function listCleanupPhotos(ownerId: string): Promise<PhotoStorageRecord[]> {
    if (!validPhotoMemberId(ownerId)) return [];
    return database().profilePhoto.findMany({ where: { ownerMemberId: ownerId, status: "deleted", cleanedAt: null, owner: { user: activeUser } }, select: storageSelect });
  }
  async function expirePendingPhotos(ownerId: string, before: Date): Promise<number> {
    if (!validPhotoMemberId(ownerId) || !(before instanceof Date) || !Number.isFinite(before.getTime())) return 0;
    return database().$transaction(async (tx) => {
      if (!await lockOwner(tx, ownerId)) return 0;
      const expired = await tx.profilePhoto.updateMany({ where: { ownerMemberId: ownerId, status: "uploading", createdAt: { lte: before } }, data: { status: "deleted", deletedAt: new Date() } });
      return expired.count;
    });
  }
  function accessibleWhere(viewerId: string, photoId?: string): Prisma.ProfilePhotoWhereInput {
    return {
      ...(photoId ? { id: photoId } : {}), status: "ready", owner: {
        user: activeUser,
        memberBlocks: { none: { blockedMemberId: viewerId } },
        blockedBy: { none: { blockerMemberId: viewerId } },
      },
      OR: [
        { ownerMemberId: viewerId }, { audience: "all_verified_members" },
        { audience: "selected_members", grants: { some: { granteeMemberId: viewerId } } },
      ],
    };
  }
  async function activeViewer(viewerId: string): Promise<boolean> {
    return Boolean(await database().memberProfile.findFirst({ where: { id: viewerId, user: activeUser }, select: { id: true } }));
  }
  // The service must prove CURRENT viewer eligibility on every image/full/
  // thumbnail/avatar request before calling this policy query. No role bypass.
  async function resolvePhotoAccess(viewerId: string, photoId: string): Promise<PhotoAccessRecord | null> {
    if (!validPhotoMemberId(viewerId) || !validPhotoId(photoId) || !await activeViewer(viewerId)) return null;
    const photo = await database().profilePhoto.findFirst({ where: accessibleWhere(viewerId, photoId), select: { ...accessibleSelect, imageKey: true, thumbnailKey: true, contentType: true } });
    return photo ? { ...photo, audience: photo.audience as PhotoAudience, width: photo.width!, height: photo.height!, contentType: "image/webp" } : null;
  }
  async function getMainPhotoAccess(viewerId: string, ownerId: string): Promise<PhotoAccessRecord | null> {
    if (!validPhotoMemberId(viewerId) || !validPhotoMemberId(ownerId)) return null;
    const owner = await database().memberProfile.findFirst({ where: { id: ownerId, user: activeUser }, select: { mainPhotoId: true } });
    const photo = owner?.mainPhotoId ? await resolvePhotoAccess(viewerId, owner.mainPhotoId) : null;
    return photo?.owner.id === ownerId ? photo : null;
  }
  async function listSharedWithMe(viewerId: string): Promise<AccessiblePhoto[]> {
    if (!validPhotoMemberId(viewerId)) return [];
    const photos = await database().profilePhoto.findMany({ where: {
      status: "ready", audience: "selected_members", ownerMemberId: { not: viewerId }, owner: {
        user: activeUser,
        memberBlocks: { none: { blockedMemberId: viewerId } },
        blockedBy: { none: { blockerMemberId: viewerId } },
      },
      grants: { some: { granteeMemberId: viewerId, grantee: { user: activeUser } } },
    }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: accessibleSelect });
    return photos.map((photo) => ({ ...photo, audience: photo.audience as PhotoAudience, width: photo.width!, height: photo.height! }));
  }
  return {
    reservePhoto, finalizePhoto, abortUpload, listOwnPhotos, getOwnPhoto, getOwnerEligibilityContext, savePhotoAudience, setMainPhoto,
    markPhotoDeleted, markPhotoCleaned, listCleanupPhotos, expirePendingPhotos, resolvePhotoAccess, getMainPhotoAccess, listSharedWithMe,
  };
}
