ALTER TABLE "OrganizationRole" ADD COLUMN "isDefault" BOOLEAN NOT NULL DEFAULT false;
UPDATE "OrganizationRole" SET "isDefault" = true WHERE code IN ('ADMIN', 'DOCTOR', 'NURSE', 'SECRETARY');
