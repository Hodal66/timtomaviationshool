-- AI-01: a metering log for every AI call. It stores counts only, never the text sent or received.
CREATE TABLE "AiCall" (
  "id" TEXT NOT NULL, "feature" TEXT NOT NULL, "actor" TEXT NOT NULL, "model" TEXT,
  "inputTokens" INTEGER NOT NULL DEFAULT 0, "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "ok" BOOLEAN NOT NULL DEFAULT false, "error" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiCall_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiCall_feature_createdAt_idx" ON "AiCall"("feature", "createdAt");
CREATE INDEX "AiCall_actor_createdAt_idx" ON "AiCall"("actor", "createdAt");
