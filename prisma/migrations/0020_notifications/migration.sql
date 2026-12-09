-- NTF-02/04/08/11/12: in-app channel, no duplicates, retry tracking, read state, categories, preferences and consent records.
ALTER TYPE "NotifyChannel" ADD VALUE IF NOT EXISTS 'IN_APP';
ALTER TABLE "Notification" ADD COLUMN "dedupeKey" TEXT, ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "lastTriedAt" TIMESTAMP(3), ADD COLUMN "readAt" TIMESTAMP(3), ADD COLUMN "category" TEXT NOT NULL DEFAULT 'GENERAL';
CREATE UNIQUE INDEX "Notification_applicantId_channel_dedupeKey_key" ON "Notification"("applicantId", "channel", "dedupeKey");
CREATE INDEX "Notification_applicantId_channel_readAt_idx" ON "Notification"("applicantId", "channel", "readAt");
CREATE TABLE "NotificationPref" (
  "id" TEXT NOT NULL, "applicantId" TEXT NOT NULL, "category" TEXT NOT NULL, "channel" "NotifyChannel" NOT NULL, "enabled" BOOLEAN NOT NULL DEFAULT true, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationPref_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NotificationPref_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NotificationPref_applicantId_category_channel_key" ON "NotificationPref"("applicantId", "category", "channel");
CREATE TABLE "ConsentRecord" (
  "id" TEXT NOT NULL, "applicantId" TEXT NOT NULL, "channel" "NotifyChannel" NOT NULL, "granted" BOOLEAN NOT NULL, "source" TEXT NOT NULL, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConsentRecord_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ConsentRecord_applicantId_channel_at_idx" ON "ConsentRecord"("applicantId", "channel", "at");
