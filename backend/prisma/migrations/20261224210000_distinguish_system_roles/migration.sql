ALTER TABLE "OrganizationRole" ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT false;
UPDATE "OrganizationRole"
SET "isSystem" = true
WHERE "isDefault" = true
   OR "code" IN ('ORGANIZATION_ADMIN', 'CABINET_ADMIN', 'DOCTOR', 'NURSE', 'SECRETARY', 'PATIENT');
