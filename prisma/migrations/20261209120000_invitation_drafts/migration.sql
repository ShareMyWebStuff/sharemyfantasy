-- CreateTable
CREATE TABLE "invitation_draft" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL DEFAULT '',
    "description" VARCHAR(3000) NOT NULL DEFAULT '',
    "memberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invitation_draft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "invitation_draft_memberId_updatedAt_idx" ON "invitation_draft"("memberId", "updatedAt" DESC);

-- AddForeignKey
ALTER TABLE "invitation_draft" ADD CONSTRAINT "invitation_draft_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Form validation is repeated at the database boundary for every writer.
-- PostgreSQL's POSIX space class covers spaces, tabs and line endings.
ALTER TABLE "invitation_draft"
    ADD CONSTRAINT "invitation_draft_content_nonblank"
        CHECK ("title" ~ '[^[:space:]]' OR "description" ~ '[^[:space:]]');
