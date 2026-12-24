INSERT INTO "ParameterCategory" ("code", "label", "labelEn")
VALUES ('PATIENT_DOCTOR_STATUS', 'Statut de relation patient-médecin', 'Patient-doctor relationship status')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "Parameter" ("id", "category", "code", "label", "labelEn", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'PATIENT_DOCTOR_STATUS', 'ACTIVE', 'Actif', 'Active', true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'PATIENT_DOCTOR_STATUS', 'ARCHIVED', 'Archivé', 'Archived', true, 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'PATIENT_DOCTOR_STATUS', 'REMOVED', 'Retiré', 'Removed', true, 30, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("category", "code", "organizationId") DO NOTHING;

CREATE TABLE "PatientDoctor" (
  "id" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "doctorId" UUID NOT NULL,
  "statusParameterId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PatientDoctor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PatientDoctor_patientId_organizationId_doctorId_key"
  ON "PatientDoctor" ("patientId", "organizationId", "doctorId");
CREATE INDEX "PatientDoctor_organizationId_doctorId_statusParameterId_idx"
  ON "PatientDoctor" ("organizationId", "doctorId", "statusParameterId");
CREATE INDEX "PatientDoctor_patientId_organizationId_idx"
  ON "PatientDoctor" ("patientId", "organizationId");

ALTER TABLE "PatientDoctor" ADD CONSTRAINT "PatientDoctor_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PatientDoctor" ADD CONSTRAINT "PatientDoctor_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PatientDoctor" ADD CONSTRAINT "PatientDoctor_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PatientDoctor" ADD CONSTRAINT "PatientDoctor_statusParameterId_fkey"
  FOREIGN KEY ("statusParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Initialisation à partir des relations médicales existantes.
INSERT INTO "PatientDoctor" ("id", "patientId", "organizationId", "doctorId", "statusParameterId", "updatedAt")
SELECT gen_random_uuid(), source."patientId", source."organizationId", source."doctorId", status.id, CURRENT_TIMESTAMP
FROM (
  SELECT "patientId", "organizationId", "doctorId" FROM "MedicalRecord"
  UNION
  SELECT "patientId", "organizationId", "doctorId" FROM "Appointment"
  UNION
  SELECT "patientId", "organizationId", "doctorId" FROM "Consultation"
  UNION
  SELECT "patientId", "organizationId", "responsibleDoctorId" AS "doctorId" FROM "Operation"
) source
JOIN "Parameter" status ON status."category" = 'PATIENT_DOCTOR_STATUS' AND status."code" = 'ACTIVE'
JOIN "Doctor" d ON d."id" = source."doctorId"
ON CONFLICT ("patientId", "organizationId", "doctorId") DO NOTHING;
