-- ADM-09: scholarships, discounts and sponsorship, requested by one person and approved by another.
CREATE TABLE "Award" (
  "id" TEXT NOT NULL, "applicantId" TEXT NOT NULL,
  "type" TEXT NOT NULL, "mode" TEXT NOT NULL, "value" INTEGER NOT NULL,
  "sponsor" TEXT, "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "requestedById" TEXT, "requestedBy" TEXT NOT NULL,
  "decidedById" TEXT, "decidedBy" TEXT, "decidedAt" TIMESTAMP(3), "decisionNote" TEXT,
  "appliedRwf" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Award_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Award_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Award_status_createdAt_idx" ON "Award"("status", "createdAt");
CREATE INDEX "Award_applicantId_idx" ON "Award"("applicantId");
