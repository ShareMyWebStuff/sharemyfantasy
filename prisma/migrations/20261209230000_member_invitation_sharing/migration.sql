ALTER TABLE "invitation_draft" ADD COLUMN "publicationRevision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "invitation_draft" ADD CONSTRAINT "invitation_draft_publication_revision" CHECK ("publicationRevision" >= 0);

CREATE TABLE "published_member_invitation" (
  "id" TEXT NOT NULL,
  "draftId" TEXT,
  "authorMemberId" TEXT NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "description" VARCHAR(3000) NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMP(3),
  CONSTRAINT "published_member_invitation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "published_member_invitation_snapshot" CHECK (
    ("withdrawnAt" IS NULL AND "draftId" IS NOT NULL AND "title" ~ '[^[:space:]]' AND "description" ~ '[^[:space:]]')
    OR ("withdrawnAt" IS NOT NULL AND "title" = '' AND "description" = '')
  ),
  CONSTRAINT "published_member_invitation_text_limits" CHECK (
    char_length(regexp_replace("title" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 120
    AND char_length(regexp_replace("description" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 3000
  )
);
CREATE UNIQUE INDEX "published_member_invitation_one_active_draft" ON "published_member_invitation"("draftId") WHERE "withdrawnAt" IS NULL;
CREATE INDEX "published_member_invitation_draftId_idx" ON "published_member_invitation"("draftId");
CREATE INDEX "published_member_invitation_authorMemberId_publishedAt_idx" ON "published_member_invitation"("authorMemberId", "publishedAt" DESC);
CREATE INDEX "published_member_invitation_withdrawnAt_publishedAt_idx" ON "published_member_invitation"("withdrawnAt", "publishedAt" DESC);
ALTER TABLE "published_member_invitation" ADD CONSTRAINT "published_member_invitation_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "invitation_draft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "published_member_invitation" ADD CONSTRAINT "published_member_invitation_authorMemberId_fkey" FOREIGN KEY ("authorMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "invitation_interest" (
  "id" TEXT NOT NULL,
  "publicationId" TEXT NOT NULL,
  "responderMemberId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  CONSTRAINT "invitation_interest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invitation_interest_status" CHECK ("status" IN ('PENDING', 'ACCEPTED', 'DECLINED')),
  CONSTRAINT "invitation_interest_decision" CHECK (("status" = 'PENDING') = ("decidedAt" IS NULL))
);
CREATE UNIQUE INDEX "invitation_interest_publicationId_responderMemberId_key" ON "invitation_interest"("publicationId", "responderMemberId");
CREATE INDEX "invitation_interest_responderMemberId_createdAt_idx" ON "invitation_interest"("responderMemberId", "createdAt" DESC);
ALTER TABLE "invitation_interest" ADD CONSTRAINT "invitation_interest_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "published_member_invitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "invitation_interest" ADD CONSTRAINT "invitation_interest_responderMemberId_fkey" FOREIGN KEY ("responderMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Parent-account/profile cascades can delete the draft before the author FK
-- deletes its publication. Close the snapshot before SET NULL runs, preserving
-- the immediate CHECK and the same draft-then-publication lock order.
CREATE FUNCTION "withdraw_member_invitations_before_draft_delete"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "published_member_invitation"
    SET "withdrawnAt" = CURRENT_TIMESTAMP, "title" = '', "description" = ''
    WHERE "draftId" = OLD."id" AND "withdrawnAt" IS NULL;
  RETURN OLD;
END;
$$;
CREATE TRIGGER "invitation_draft_withdraw_publications"
  BEFORE DELETE ON "invitation_draft" FOR EACH ROW
  EXECUTE FUNCTION "withdraw_member_invitations_before_draft_delete"();
