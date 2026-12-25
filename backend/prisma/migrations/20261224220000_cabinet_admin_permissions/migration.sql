DELETE FROM "RolePermission" WHERE "role" IN ('ORGANIZATION_ADMIN', 'CABINET_ADMIN');
INSERT INTO "Permission" ("id", "code", "label", "isActive") VALUES (gen_random_uuid(), 'prescriptions:read', 'Ordonnances — lecture', true) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "RolePermission" ("id", "role", "permissionId")
SELECT gen_random_uuid(), 'ORGANIZATION_ADMIN'::"OrganizationMemberRole", p."id"
FROM "Permission" p
WHERE p."code" IN ('documents:read', 'documents:write', 'staff:read', 'staff:write', 'organization:settings');
INSERT INTO "RolePermission" ("id", "role", "permissionId")
SELECT gen_random_uuid(), 'CABINET_ADMIN'::"OrganizationMemberRole", p."id"
FROM "Permission" p
WHERE p."code" IN ('patients:read', 'patients:write', 'appointments:read', 'appointments:write', 'medical-records:read', 'medical-records:write', 'consultations:read', 'consultations:write', 'documents:read', 'documents:write', 'prescriptions:read', 'prescriptions:write', 'operative-records:read', 'operative-records:write', 'operations:read', 'operations:write', 'staff:read', 'staff:write');
