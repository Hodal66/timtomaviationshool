-- SYS-04 / NTF-03: editable message and letter templates. A draft is edited freely; publishing copies it to the live text. No row means the built-in text is used.
CREATE TABLE "Template" (
  "id" TEXT NOT NULL, "kind" TEXT NOT NULL, "key" TEXT NOT NULL,
  "subject" TEXT, "body" TEXT NOT NULL, "liveSubject" TEXT, "liveBody" TEXT,
  "version" INTEGER NOT NULL DEFAULT 0, "publishedAt" TIMESTAMP(3), "publishedBy" TEXT, "updatedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Template_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Template_kind_key_key" ON "Template"("kind", "key");
