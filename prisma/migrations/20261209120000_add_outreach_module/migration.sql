-- Outreach module, PR 1 of 7 (#323). Design: docs/designs/outreach-module.md.
--
-- HAND-WRITTEN on top of `prisma migrate diff`, like every migration in this
-- repo (see 20260728120000 for why `migrate dev` can't run here). Apply with
-- `prisma migrate deploy`.
--
-- Two rules Prisma's schema language can't express are added at the end:
--   1. One LIVE prospect per org key (partial unique index). This is what makes
--      OutreachMessage's plain (prospectId, touch) unique mean "an organization
--      gets one first touch" rather than "a prospect row does".
--   2. A suppression must name something to suppress (CHECK constraint).
--
-- Every table is new and empty, so nothing here locks live data.

-- CreateEnum
CREATE TYPE "OutreachTrack" AS ENUM ('YOUTH', 'ANIMAL_WELFARE', 'FOOD_BANK');

-- CreateEnum
CREATE TYPE "OutreachTouch" AS ENUM ('T1', 'FU1', 'FU2');

-- CreateEnum
CREATE TYPE "OutreachProspectStatus" AS ENUM ('NEW', 'NEEDS_CONTACT', 'MANUAL_REVIEW', 'QUEUED', 'CONTACTED', 'IN_CONVERSATION', 'COMPLETED', 'OPTED_OUT', 'BOUNCED', 'DISQUALIFIED');

-- CreateEnum
CREATE TYPE "OutreachBatchStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENDING', 'SENT', 'REJECTED', 'HELD');

-- CreateEnum
CREATE TYPE "OutreachBatchSource" AS ENUM ('AGENT', 'IMPORT');

-- CreateEnum
CREATE TYPE "OutreachMessageStatus" AS ENUM ('DRAFT', 'APPROVED', 'SCHEDULED', 'SENDING', 'SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'REPLIED', 'SKIPPED', 'HELD');

-- CreateEnum
CREATE TYPE "OutreachInboundClassification" AS ENUM ('HUMAN_REPLY', 'OPT_OUT', 'AUTO_REPLY', 'BOUNCE_NOTICE', 'SPAM');

-- CreateEnum
CREATE TYPE "OutreachReplyMatchKind" AS ENUM ('HEADER', 'ADDRESS', 'DOMAIN');

-- CreateEnum
CREATE TYPE "OutreachSuppressionReason" AS ENUM ('DNC', 'OPT_OUT', 'REPLY', 'BOUNCE', 'COMPLAINT', 'MANUAL');

-- CreateEnum
CREATE TYPE "OutreachSendRunOutcome" AS ENUM ('RUNNING', 'COMPLETED', 'BLOCKED', 'FAILED');

-- CreateTable
CREATE TABLE "OutreachProspect" (
    "id" TEXT NOT NULL,
    "externalLeadId" TEXT,
    "track" "OutreachTrack" NOT NULL,
    "orgName" TEXT NOT NULL,
    "orgKey" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "county" TEXT,
    "segment" TEXT,
    "priority" TEXT,
    "website" TEXT,
    "domain" TEXT,
    "contactName" TEXT,
    "contactRole" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "evidence" JSONB,
    "warnings" JSONB,
    "notes" TEXT,
    "status" "OutreachProspectStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "OutreachProspect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachBatch" (
    "id" TEXT NOT NULL,
    "track" "OutreachTrack" NOT NULL,
    "source" "OutreachBatchSource" NOT NULL DEFAULT 'AGENT',
    "status" "OutreachBatchStatus" NOT NULL DEFAULT 'DRAFT',
    "windowStart" TIMESTAMP(3),
    "windowEnd" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvalHash" TEXT,
    "reviewNote" TEXT,
    "heldReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "OutreachBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachMessage" (
    "id" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "touch" "OutreachTouch" NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "messageIdHeader" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "resendId" TEXT,
    "status" "OutreachMessageStatus" NOT NULL DEFAULT 'DRAFT',
    "skipReason" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "OutreachMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachInboundMessage" (
    "id" TEXT NOT NULL,
    "resendReceivingId" TEXT NOT NULL,
    "rfcMessageId" TEXT,
    "fromEmail" TEXT NOT NULL,
    "toEmails" TEXT[],
    "subject" TEXT NOT NULL,
    "text" TEXT,
    "html" TEXT,
    "inReplyTo" TEXT,
    "references" TEXT[],
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "prospectId" TEXT,
    "matchedMessageId" TEXT,
    "matchKind" "OutreachReplyMatchKind",
    "classification" "OutreachInboundClassification",
    "classifiedAt" TIMESTAMP(3),
    "forwardedAt" TIMESTAMP(3),
    "forwardResendId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "OutreachInboundMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachSuppression" (
    "id" TEXT NOT NULL,
    "prospectId" TEXT,
    "orgKey" TEXT,
    "email" TEXT,
    "domain" TEXT,
    "reason" "OutreachSuppressionReason" NOT NULL,
    "source" TEXT NOT NULL,
    "note" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "OutreachSuppression_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachSendRun" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "outcome" "OutreachSendRunOutcome" NOT NULL DEFAULT 'RUNNING',
    "gateResults" JSONB,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "OutreachSendRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutreachProspect_externalLeadId_key" ON "OutreachProspect"("externalLeadId");

-- CreateIndex
CREATE INDEX "OutreachProspect_orgKey_idx" ON "OutreachProspect"("orgKey");

-- CreateIndex
CREATE INDEX "OutreachProspect_domain_idx" ON "OutreachProspect"("domain");

-- CreateIndex
CREATE INDEX "OutreachProspect_email_idx" ON "OutreachProspect"("email");

-- CreateIndex
CREATE INDEX "OutreachProspect_track_status_idx" ON "OutreachProspect"("track", "status");

-- CreateIndex
CREATE INDEX "OutreachProspect_deletedAt_idx" ON "OutreachProspect"("deletedAt");

-- CreateIndex
CREATE INDEX "OutreachBatch_status_windowStart_idx" ON "OutreachBatch"("status", "windowStart");

-- CreateIndex
CREATE INDEX "OutreachBatch_approvedById_idx" ON "OutreachBatch"("approvedById");

-- CreateIndex
CREATE INDEX "OutreachBatch_deletedAt_idx" ON "OutreachBatch"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_idempotencyKey_key" ON "OutreachMessage"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_messageIdHeader_key" ON "OutreachMessage"("messageIdHeader");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_resendId_key" ON "OutreachMessage"("resendId");

-- CreateIndex
CREATE INDEX "OutreachMessage_batchId_idx" ON "OutreachMessage"("batchId");

-- CreateIndex
CREATE INDEX "OutreachMessage_status_scheduledFor_idx" ON "OutreachMessage"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "OutreachMessage_toEmail_idx" ON "OutreachMessage"("toEmail");

-- CreateIndex
CREATE INDEX "OutreachMessage_deletedAt_idx" ON "OutreachMessage"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_prospectId_touch_key" ON "OutreachMessage"("prospectId", "touch");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachInboundMessage_resendReceivingId_key" ON "OutreachInboundMessage"("resendReceivingId");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachInboundMessage_rfcMessageId_key" ON "OutreachInboundMessage"("rfcMessageId");

-- CreateIndex
CREATE INDEX "OutreachInboundMessage_prospectId_idx" ON "OutreachInboundMessage"("prospectId");

-- CreateIndex
CREATE INDEX "OutreachInboundMessage_matchedMessageId_idx" ON "OutreachInboundMessage"("matchedMessageId");

-- CreateIndex
CREATE INDEX "OutreachInboundMessage_classification_receivedAt_idx" ON "OutreachInboundMessage"("classification", "receivedAt");

-- CreateIndex
CREATE INDEX "OutreachInboundMessage_deletedAt_idx" ON "OutreachInboundMessage"("deletedAt");

-- CreateIndex
CREATE INDEX "OutreachSuppression_orgKey_idx" ON "OutreachSuppression"("orgKey");

-- CreateIndex
CREATE INDEX "OutreachSuppression_email_idx" ON "OutreachSuppression"("email");

-- CreateIndex
CREATE INDEX "OutreachSuppression_domain_idx" ON "OutreachSuppression"("domain");

-- CreateIndex
CREATE INDEX "OutreachSuppression_prospectId_idx" ON "OutreachSuppression"("prospectId");

-- CreateIndex
CREATE INDEX "OutreachSuppression_reason_acknowledgedAt_idx" ON "OutreachSuppression"("reason", "acknowledgedAt");

-- CreateIndex
CREATE INDEX "OutreachSuppression_acknowledgedById_idx" ON "OutreachSuppression"("acknowledgedById");

-- CreateIndex
CREATE INDEX "OutreachSuppression_deletedAt_idx" ON "OutreachSuppression"("deletedAt");

-- CreateIndex
CREATE INDEX "OutreachSendRun_startedAt_idx" ON "OutreachSendRun"("startedAt");

-- CreateIndex
CREATE INDEX "OutreachSendRun_deletedAt_idx" ON "OutreachSendRun"("deletedAt");

-- AddForeignKey
ALTER TABLE "OutreachBatch" ADD CONSTRAINT "OutreachBatch_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachMessage" ADD CONSTRAINT "OutreachMessage_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "OutreachProspect"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachMessage" ADD CONSTRAINT "OutreachMessage_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "OutreachBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachInboundMessage" ADD CONSTRAINT "OutreachInboundMessage_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "OutreachProspect"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachInboundMessage" ADD CONSTRAINT "OutreachInboundMessage_matchedMessageId_fkey" FOREIGN KEY ("matchedMessageId") REFERENCES "OutreachMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachSuppression" ADD CONSTRAINT "OutreachSuppression_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "OutreachProspect"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachSuppression" ADD CONSTRAINT "OutreachSuppression_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One live prospect per organization, across every track. Partial so a
-- soft-deleted (mistaken) prospect doesn't block re-adding the org. Prisma
-- can't see this index: find with findFirst({ orgKey, deletedAt: null }) and
-- catch P2002 on create (isUniqueViolationOn(err, this name)).
CREATE UNIQUE INDEX "OutreachProspect_orgKey_live_key" ON "OutreachProspect"("orgKey") WHERE "deletedAt" IS NULL;

-- A suppression with no target would match nothing and look like protection.
ALTER TABLE "OutreachSuppression" ADD CONSTRAINT "OutreachSuppression_target_check" CHECK ("orgKey" IS NOT NULL OR "email" IS NOT NULL OR "domain" IS NOT NULL);
