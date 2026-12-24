-- Repair migration: the original document migration may have been recorded
-- before all metadata columns were present. Keep this migration idempotent.
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "organizationId" UUID;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "patientId" UUID;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "doctorId" UUID;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "storageKey" TEXT;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "mimeType" TEXT;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "sizeBytes" INTEGER;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "checksum" TEXT;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "content" BYTEA;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "isPrivate" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "DocumentReference" ADD COLUMN IF NOT EXISTS "isEncrypted" BOOLEAN NOT NULL DEFAULT true;

UPDATE "DocumentReference" d
SET "organizationId" = c."organizationId", "patientId" = c."patientId", "doctorId" = c."doctorId"
FROM "Consultation" c
WHERE c.id = d."consultationId"
  AND (d."organizationId" IS NULL OR d."patientId" IS NULL OR d."doctorId" IS NULL);

ALTER TABLE "DocumentReference" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "DocumentReference" ALTER COLUMN "patientId" SET NOT NULL;
ALTER TABLE "DocumentReference" ALTER COLUMN "doctorId" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "DocumentReference_organizationId_createdAt_idx" ON "DocumentReference"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "DocumentReference_patientId_organizationId_createdAt_idx" ON "DocumentReference"("patientId", "organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "DocumentReference_doctorId_organizationId_createdAt_idx" ON "DocumentReference"("doctorId", "organizationId", "createdAt");
