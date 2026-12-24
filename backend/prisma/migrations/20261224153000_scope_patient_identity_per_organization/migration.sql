ALTER TABLE "PatientOrganization"
  ADD COLUMN "cinHash" VARCHAR(64),
  ADD COLUMN "passportCodeHash" VARCHAR(64);

UPDATE "PatientOrganization" po
SET "cinHash" = p."cinHash", "passportCodeHash" = p."passportCodeHash"
FROM "Patient" p
WHERE p."id" = po."patientId";

DROP INDEX IF EXISTS "Patient_cinHash_key";
DROP INDEX IF EXISTS "Patient_passportCodeHash_key";

CREATE UNIQUE INDEX "PatientOrganization_organizationId_cinHash_key"
  ON "PatientOrganization" ("organizationId", "cinHash");
CREATE UNIQUE INDEX "PatientOrganization_organizationId_passportCodeHash_key"
  ON "PatientOrganization" ("organizationId", "passportCodeHash");
