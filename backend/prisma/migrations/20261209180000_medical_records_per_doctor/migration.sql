-- Un dossier médical est propre au couple patient/médecin dans un établissement.
ALTER TABLE "MedicalRecord" ADD COLUMN "doctorId" UUID;

-- Rattacher les dossiers existants à un médecin connu par une note ou un rendez-vous.
UPDATE "MedicalRecord" mr
SET "doctorId" = COALESCE(
  (SELECT c."doctorId" FROM "Consultation" c WHERE c."medicalRecordId" = mr."id" LIMIT 1),
  (SELECT a."doctorId" FROM "Appointment" a WHERE a."medicalRecordId" = mr."id" LIMIT 1),
  (SELECT a."doctorId" FROM "Appointment" a WHERE a."organizationId" = mr."organizationId" AND a."patientId" = mr."patientId" ORDER BY a."startsAt" LIMIT 1)
);

-- Un patient sans rendez-vous/note n'a pas encore de dossier médical.
DELETE FROM "MedicalRecord" WHERE "doctorId" IS NULL;

DROP INDEX IF EXISTS "MedicalRecord_organizationId_patientId_key";
ALTER TABLE "MedicalRecord" ALTER COLUMN "doctorId" SET NOT NULL;
CREATE UNIQUE INDEX "MedicalRecord_organizationId_patientId_doctorId_key" ON "MedicalRecord"("organizationId", "patientId", "doctorId");
CREATE INDEX "MedicalRecord_doctorId_idx" ON "MedicalRecord"("doctorId");
ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
