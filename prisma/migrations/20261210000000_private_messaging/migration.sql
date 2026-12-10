CREATE TABLE "conversation" (
  "id" TEXT NOT NULL,
  "participantAId" TEXT NOT NULL,
  "participantBId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conversation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "conversation_canonical_pair" CHECK ("participantAId" COLLATE "C" < "participantBId" COLLATE "C")
);
CREATE UNIQUE INDEX "conversation_participantAId_participantBId_key" ON "conversation"("participantAId", "participantBId");
CREATE INDEX "conversation_participantAId_lastActivityAt_idx" ON "conversation"("participantAId", "lastActivityAt" DESC);
CREATE INDEX "conversation_participantBId_lastActivityAt_idx" ON "conversation"("participantBId", "lastActivityAt" DESC);
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_participantAId_fkey" FOREIGN KEY ("participantAId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_participantBId_fkey" FOREIGN KEY ("participantBId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "direct_message" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "senderMemberId" TEXT NOT NULL,
  "clientToken" UUID NOT NULL,
  "body" VARCHAR(2000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "direct_message_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "direct_message_body" CHECK ("body" ~ '[^[:space:]]' AND char_length(regexp_replace("body" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 2000)
);
CREATE UNIQUE INDEX "direct_message_conversationId_senderMemberId_clientToken_key" ON "direct_message"("conversationId", "senderMemberId", "clientToken");
CREATE INDEX "direct_message_conversationId_createdAt_id_idx" ON "direct_message"("conversationId", "createdAt" DESC, "id" DESC);
ALTER TABLE "direct_message" ADD CONSTRAINT "direct_message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "direct_message" ADD CONSTRAINT "direct_message_senderMemberId_fkey" FOREIGN KEY ("senderMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "member_block" (
  "blockerMemberId" TEXT NOT NULL,
  "blockedMemberId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_block_pkey" PRIMARY KEY ("blockerMemberId", "blockedMemberId"),
  CONSTRAINT "member_block_not_self" CHECK ("blockerMemberId" <> "blockedMemberId")
);
CREATE INDEX "member_block_blockedMemberId_idx" ON "member_block"("blockedMemberId");
ALTER TABLE "member_block" ADD CONSTRAINT "member_block_blockerMemberId_fkey" FOREIGN KEY ("blockerMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_block" ADD CONSTRAINT "member_block_blockedMemberId_fkey" FOREIGN KEY ("blockedMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "message_report" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "reporterMemberId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "explanation" VARCHAR(500) NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  CONSTRAINT "message_report_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "message_report_reason" CHECK ("reason" IN ('harassment', 'unwanted_content', 'spam', 'other')),
  CONSTRAINT "message_report_explanation" CHECK (char_length(regexp_replace("explanation" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 500),
  CONSTRAINT "message_report_review" CHECK (
    ("status" = 'PENDING' AND "reviewedAt" IS NULL AND "reviewedById" IS NULL)
    OR ("status" = 'REVIEWED' AND "reviewedAt" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "message_report_reporterMemberId_messageId_key" ON "message_report"("reporterMemberId", "messageId");
CREATE INDEX "message_report_status_createdAt_idx" ON "message_report"("status", "createdAt");
ALTER TABLE "message_report" ADD CONSTRAINT "message_report_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "direct_message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_report" ADD CONSTRAINT "message_report_reporterMemberId_fkey" FOREIGN KEY ("reporterMemberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_report" ADD CONSTRAINT "message_report_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
