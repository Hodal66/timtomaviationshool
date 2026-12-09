-- SYS-03: audit log of changes to grades, payments, certificates, pay, permissions and accounts.
CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "actorId" TEXT, "actorName" TEXT NOT NULL, "actorRole" TEXT,
  "action" TEXT NOT NULL, "entity" TEXT NOT NULL, "entityId" TEXT, "summary" TEXT NOT NULL, "detail" JSONB,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");
