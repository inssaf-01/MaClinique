BEGIN;

ALTER TABLE "RolePermission" ADD COLUMN "organizationRoleId" UUID;
ALTER TABLE "RolePermission" ALTER COLUMN "role" DROP NOT NULL;
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_organizationRoleId_fkey"
  FOREIGN KEY ("organizationRoleId") REFERENCES "OrganizationRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "RolePermission_organizationRoleId_idx" ON "RolePermission"("organizationRoleId");

-- Transforme les permissions génériques existantes en permissions propres à
-- chaque rôle d'établissement. Les anciennes lignes sont conservées pour
-- permettre un retour arrière pendant la transition.
INSERT INTO "RolePermission" ("id", "role", "organizationRoleId", "permissionId", "createdAt")
SELECT gen_random_uuid(), CASE WHEN r.code IN ('ADMIN','DOCTOR','NURSE','SECRETARY','PATIENT') THEN r.code::"OrganizationMemberRole" ELSE NULL END, r.id, rp."permissionId", CURRENT_TIMESTAMP
FROM "RolePermission" rp
JOIN "OrganizationRole" r ON r.code = rp.role::text
WHERE rp."organizationRoleId" IS NULL
ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX "RolePermission_organizationRoleId_permissionId_key"
  ON "RolePermission" ("organizationRoleId", "permissionId")
  WHERE "organizationRoleId" IS NOT NULL;

COMMIT;
