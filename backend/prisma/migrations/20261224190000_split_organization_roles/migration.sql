ALTER TYPE "OrganizationMemberRole" RENAME TO "OrganizationMemberRole_old";
CREATE TYPE "OrganizationMemberRole" AS ENUM ('ORGANIZATION_ADMIN', 'CABINET_ADMIN', 'DOCTOR', 'NURSE', 'SECRETARY', 'PATIENT');
ALTER TABLE "OrganizationMember" ALTER COLUMN "role" TYPE "OrganizationMemberRole" USING (CASE WHEN "role"::text = 'ADMIN' THEN 'ORGANIZATION_ADMIN' ELSE "role"::text END)::"OrganizationMemberRole";
ALTER TABLE "RolePermission" ALTER COLUMN "role" TYPE "OrganizationMemberRole" USING (CASE WHEN "role"::text = 'ADMIN' THEN 'ORGANIZATION_ADMIN' ELSE "role"::text END)::"OrganizationMemberRole";
DROP TYPE "OrganizationMemberRole_old";
