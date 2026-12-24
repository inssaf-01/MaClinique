INSERT INTO "Permission" ("id", "code", "label", "description", "isActive")
VALUES (gen_random_uuid(), 'documents:read', 'Documents — lecture', 'Consulter les documents autorisés.', true),
       (gen_random_uuid(), 'documents:write', 'Documents — modification', 'Ajouter et téléverser des documents.', true)
ON CONFLICT ("code") DO UPDATE SET "label" = EXCLUDED."label", "isActive" = true;

INSERT INTO "RolePermission" ("id", "role", "permissionId")
SELECT gen_random_uuid(), r.role, p.id
FROM (VALUES ('ADMIN'::"OrganizationMemberRole"), ('DOCTOR'::"OrganizationMemberRole")) AS r(role)
CROSS JOIN "Permission" p
WHERE p."code" IN ('documents:read', 'documents:write')
ON CONFLICT ("role", "permissionId") DO NOTHING;
