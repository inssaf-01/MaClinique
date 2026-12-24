BEGIN;

-- Les rôles système sont identifiés par isDefault. Les rôles personnalisés
-- gardent leur propre code et ne doivent jamais être traités comme un rôle
-- système, même s'ils ont été créés avant cette migration.
UPDATE "OrganizationRole"
SET "isDefault" = (code IN ('ADMIN', 'DOCTOR', 'NURSE', 'SECRETARY', 'PATIENT'))
WHERE "isDefault" IS DISTINCT FROM (code IN ('ADMIN', 'DOCTOR', 'NURSE', 'SECRETARY', 'PATIENT'));

-- Répare les anciennes affiliations créées sans roleId. La permission est
-- ensuite résolue dans le rôle de l'établissement actif, et non dans un rôle
-- portant le même code dans un autre établissement.
UPDATE "OrganizationMember" member
SET "roleId" = role.id
FROM "OrganizationRole" role
WHERE member."organizationId" = role."organizationId"
  AND member.role::text = role.code
  AND role."isDefault" = true
  AND role."isActive" = true
  AND member."roleId" IS NULL;

COMMIT;
