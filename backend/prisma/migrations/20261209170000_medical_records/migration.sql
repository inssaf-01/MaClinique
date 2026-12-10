CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE "MedicalRecord" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MedicalRecord_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Appointment" ADD COLUMN "medicalRecordId" UUID;
ALTER TABLE "Consultation" ADD COLUMN "medicalRecordId" UUID;

CREATE UNIQUE INDEX "MedicalRecord_organizationId_patientId_key" ON "MedicalRecord"("organizationId", "patientId");
CREATE INDEX "MedicalRecord_patientId_idx" ON "MedicalRecord"("patientId");
CREATE INDEX "Appointment_medicalRecordId_idx" ON "Appointment"("medicalRecordId");
CREATE INDEX "Consultation_medicalRecordId_idx" ON "Consultation"("medicalRecordId");

INSERT INTO "MedicalRecord" ("id", "organizationId", "patientId")
SELECT gen_random_uuid(), "organizationId", "patientId"
FROM "PatientOrganization"
ON CONFLICT ("organizationId", "patientId") DO NOTHING;

UPDATE "Appointment" a SET "medicalRecordId" = mr."id"
FROM "MedicalRecord" mr
WHERE mr."organizationId" = a."organizationId" AND mr."patientId" = a."patientId";

UPDATE "Consultation" c SET "medicalRecordId" = mr."id"
FROM "MedicalRecord" mr
WHERE mr."organizationId" = c."organizationId" AND mr."patientId" = c."patientId";

ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_medicalRecordId_fkey" FOREIGN KEY ("medicalRecordId") REFERENCES "MedicalRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_medicalRecordId_fkey" FOREIGN KEY ("medicalRecordId") REFERENCES "MedicalRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
