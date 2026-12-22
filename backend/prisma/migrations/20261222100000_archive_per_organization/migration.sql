ALTER TABLE "PatientOrganization" ADD COLUMN "isArchived" BOOLEAN NOT NULL DEFAULT false;
UPDATE "PatientOrganization" po SET "isArchived" = p."isArchived" FROM "Patient" p WHERE p."id" = po."patientId";
