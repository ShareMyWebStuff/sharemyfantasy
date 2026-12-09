ALTER TABLE "member_profile"
  ADD COLUMN "mainPhotoId" TEXT,
  ADD COLUMN "hasPhotoHistory" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "member_profile_mainPhotoId_key" ON "member_profile"("mainPhotoId");

CREATE TABLE "profile_photo" (
  "id" TEXT NOT NULL,
  "ownerMemberId" TEXT NOT NULL,
  "imageKey" TEXT NOT NULL,
  "thumbnailKey" TEXT NOT NULL,
  "audience" TEXT NOT NULL DEFAULT 'only_me',
  "status" TEXT NOT NULL DEFAULT 'uploading',
  "contentType" TEXT NOT NULL DEFAULT 'image/webp',
  "width" INTEGER,
  "height" INTEGER,
  "byteSize" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "cleanedAt" TIMESTAMP(3),
  CONSTRAINT "profile_photo_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "profile_photo_audience" CHECK ("audience" IN ('only_me', 'selected_members', 'all_verified_members')),
  CONSTRAINT "profile_photo_status" CHECK ("status" IN ('uploading', 'ready', 'deleted')),
  CONSTRAINT "profile_photo_format" CHECK ("contentType" = 'image/webp'),
  CONSTRAINT "profile_photo_dimensions" CHECK ("status" <> 'ready' OR (
    "width" IS NOT NULL AND "height" IS NOT NULL AND "byteSize" IS NOT NULL
    AND "width" BETWEEN 1 AND 1600 AND "height" BETWEEN 1 AND 1600 AND "byteSize" > 0
  )),
  CONSTRAINT "profile_photo_tombstone" CHECK (("status" = 'deleted') = ("deletedAt" IS NOT NULL)),
  CONSTRAINT "profile_photo_cleanup" CHECK ("cleanedAt" IS NULL OR "status" = 'deleted')
);
CREATE UNIQUE INDEX "profile_photo_imageKey_key" ON "profile_photo"("imageKey");
CREATE UNIQUE INDEX "profile_photo_thumbnailKey_key" ON "profile_photo"("thumbnailKey");
CREATE INDEX "profile_photo_ownerMemberId_status_createdAt_idx" ON "profile_photo"("ownerMemberId", "status", "createdAt");
ALTER TABLE "profile_photo" ADD CONSTRAINT "profile_photo_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_profile" ADD CONSTRAINT "member_profile_mainPhotoId_fkey" FOREIGN KEY ("mainPhotoId") REFERENCES "profile_photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "photo_grant" (
  "photoId" TEXT NOT NULL,
  "granteeMemberId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "photo_grant_pkey" PRIMARY KEY ("photoId", "granteeMemberId")
);
CREATE INDEX "photo_grant_granteeMemberId_idx" ON "photo_grant"("granteeMemberId");
ALTER TABLE "photo_grant" ADD CONSTRAINT "photo_grant_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "profile_photo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "photo_grant" ADD CONSTRAINT "photo_grant_granteeMemberId_fkey" FOREIGN KEY ("granteeMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
