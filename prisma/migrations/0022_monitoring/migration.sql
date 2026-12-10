-- MON-02/05/06: a log of every scheduled-job run, for the health page and for alerts.
CREATE TABLE "CronRun" (
  "id" TEXT NOT NULL, "job" TEXT NOT NULL, "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "finishedAt" TIMESTAMP(3),
  "ok" BOOLEAN NOT NULL DEFAULT false, "summary" JSONB, "error" TEXT,
  CONSTRAINT "CronRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CronRun_job_startedAt_idx" ON "CronRun"("job", "startedAt");
