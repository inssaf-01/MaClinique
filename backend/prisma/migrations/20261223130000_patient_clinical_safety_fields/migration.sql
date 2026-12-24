ALTER TABLE "Patient" ADD COLUMN "bloodGroup" TEXT;
ALTER TABLE "Patient" ADD COLUMN "allergies" TEXT;

-- Les infirmiers restent opérationnels, mais ne gèrent ni les stocks,
-- ni les consultations, ni la création de rendez-vous.
DELETE FROM "RolePermission" link
USING "OrganizationRole" role, "Permission" permission
WHERE link."organizationRoleId" = role.id
  AND link."permissionId" = permission.id
  AND role.code = 'NURSE'
  AND permission.code NOT IN ('patients:read', 'appointments:read', 'operations:read');
