-- Documents are explicitly owned by an organization, patient and doctor.
ALTER TABLE "DocumentReference"
  ADD COLUMN "organizationId" UUID,
  ADD COLUMN "patientId" UUID,
  ADD COLUMN "doctorId" UUID,
  ADD COLUMN "storageKey" TEXT,
  ADD COLUMN "mimeType" TEXT,
  ADD COLUMN "sizeBytes" INTEGER,
  ADD COLUMN "checksum" TEXT,
  ADD COLUMN "content" BYTEA,
  ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "isEncrypted" BOOLEAN NOT NULL DEFAULT true;

UPDATE "DocumentReference" d
SET "organizationId" = c."organizationId",
    "patientId" = c."patientId",
    "doctorId" = c."doctorId"
FROM "Consultation" c
WHERE c.id = d."consultationId";

ALTER TABLE "DocumentReference"
  ALTER COLUMN "organizationId" SET NOT NULL,
  ALTER COLUMN "patientId" SET NOT NULL,
  ALTER COLUMN "doctorId" SET NOT NULL;

ALTER TABLE "DocumentReference"
  ADD CONSTRAINT "DocumentReference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentReference_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentReference_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "DocumentReference_organizationId_createdAt_idx" ON "DocumentReference"("organizationId", "createdAt");
CREATE INDEX "DocumentReference_patientId_organizationId_createdAt_idx" ON "DocumentReference"("patientId", "organizationId", "createdAt");
CREATE INDEX "DocumentReference_doctorId_organizationId_createdAt_idx" ON "DocumentReference"("doctorId", "organizationId", "createdAt");
