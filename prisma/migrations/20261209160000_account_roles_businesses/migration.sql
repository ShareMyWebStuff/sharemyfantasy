-- Existing accounts retain ordinary access. These additive fields are the
-- installed Better Auth Admin and Organization plugin schemas.
ALTER TABLE "user"
  ADD COLUMN "role" TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN "banned" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "banReason" TEXT,
  ADD COLUMN "banExpires" TIMESTAMP(3);
ALTER TABLE "session"
  ADD COLUMN "impersonatedBy" TEXT,
  ADD COLUMN "activeOrganizationId" TEXT;

CREATE TABLE "organization" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "logo" TEXT,
  "metadata" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "organization_slug_key" ON "organization"("slug");

CREATE TABLE "member" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "member_organizationId_userId_key" ON "member"("organizationId", "userId");
CREATE INDEX "member_userId_idx" ON "member"("userId");
ALTER TABLE "member" ADD CONSTRAINT "member_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member" ADD CONSTRAINT "member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "invitation" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "inviterId" TEXT NOT NULL,
  CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "invitation_organizationId_idx" ON "invitation"("organizationId");
CREATE INDEX "invitation_email_idx" ON "invitation"("email");
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "business_application" (
  "id" TEXT NOT NULL,
  "applicantId" TEXT NOT NULL,
  "businessName" VARCHAR(120) NOT NULL,
  "businessNameKey" VARCHAR(240) NOT NULL,
  "businessType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "organizationId" TEXT,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "business_application_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "business_application_organizationId_key" ON "business_application"("organizationId");
CREATE UNIQUE INDEX "business_application_applicantId_businessNameKey_key" ON "business_application"("applicantId", "businessNameKey");
CREATE INDEX "business_application_status_createdAt_idx" ON "business_application"("status", "createdAt");
ALTER TABLE "business_application" ADD CONSTRAINT "business_application_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "business_application" ADD CONSTRAINT "business_application_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business_application" ADD CONSTRAINT "business_application_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enforce the release's small role vocabulary for every database writer.
ALTER TABLE "user" ADD CONSTRAINT "user_platform_role" CHECK ("role" IN ('user', 'admin'));
ALTER TABLE "member" ADD CONSTRAINT "member_business_role" CHECK ("role" IN ('owner', 'member'));
ALTER TABLE "business_application"
  ADD CONSTRAINT "business_application_name_nonblank" CHECK ("businessName" ~ '[^[:space:]]' AND "businessNameKey" ~ '[^[:space:]]'),
  ADD CONSTRAINT "business_application_type" CHECK ("businessType" IN ('HOTEL_VENUE', 'HOLIDAY_PROVIDER', 'EVENT_ORGANISER')),
  ADD CONSTRAINT "business_application_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'DECLINED')),
  ADD CONSTRAINT "business_application_review_state" CHECK (
    ("status" = 'PENDING' AND "organizationId" IS NULL AND "reviewedAt" IS NULL AND "reviewedById" IS NULL)
    OR ("status" = 'APPROVED' AND "organizationId" IS NOT NULL AND "reviewedAt" IS NOT NULL)
    OR ("status" = 'DECLINED' AND "organizationId" IS NULL AND "reviewedAt" IS NOT NULL)
  );
