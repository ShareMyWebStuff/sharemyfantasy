-- CreateTable
CREATE TABLE "age_verification" (
    "userId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "sessionId" TEXT,
    "environment" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastCheckedAt" TIMESTAMP(3),

    CONSTRAINT "age_verification_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "age_verification_attemptId_key" ON "age_verification"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "age_verification_sessionId_key" ON "age_verification"("sessionId");

-- AddForeignKey
ALTER TABLE "age_verification" ADD CONSTRAINT "age_verification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- This ticket can persist sandbox UK attempts only. Future live verification
-- requires its own reviewed migration and eligibility policy.
ALTER TABLE "age_verification"
    ADD CONSTRAINT "age_verification_environment_check"
        CHECK ("environment" = 'sandbox'),
    ADD CONSTRAINT "age_verification_country_check"
        CHECK ("country" = 'GB'),
    ADD CONSTRAINT "age_verification_status_check"
        CHECK ("status" IN ('CREATING', 'PENDING', 'IN_REVIEW', 'APPROVED', 'DECLINED', 'INCONCLUSIVE', 'ABANDONED', 'EXPIRED'));
