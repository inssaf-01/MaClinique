BEGIN;

CREATE TABLE "OrganizationRole" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizationRole_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizationRole_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OrganizationRole_organizationId_code_key" ON "OrganizationRole"("organizationId", "code");
CREATE INDEX "OrganizationRole_organizationId_isActive_idx" ON "OrganizationRole"("organizationId", "isActive");
ALTER TABLE "OrganizationMember" ADD COLUMN "roleId" UUID;
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "OrganizationRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD COLUMN "typeParameterId" UUID;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_typeParameterId_fkey" FOREIGN KEY ("typeParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Appointment_typeParameterId_idx" ON "Appointment"("typeParameterId");

INSERT INTO "OrganizationRole" ("id", "organizationId", "code", "label", "updatedAt")
SELECT gen_random_uuid(), o.id, r.code, r.label, CURRENT_TIMESTAMP
FROM "Organization" o CROSS JOIN (VALUES
 ('ADMIN','Administrateur'), ('DOCTOR','Médecin'), ('NURSE','Infirmier'), ('SECRETARY','Secrétaire'), ('PATIENT','Patient')
) AS r(code,label)
ON CONFLICT ("organizationId", "code") DO NOTHING;
UPDATE "OrganizationMember" m SET "roleId" = r.id
FROM "OrganizationRole" r WHERE r."organizationId" = m."organizationId" AND r.code = m.role::text;
UPDATE "Appointment" a SET "typeParameterId" = p.id
FROM "Parameter" p WHERE p.category = 'APPOINTMENT_TYPE' AND p.code = a.type::text AND p."organizationId" IS NULL;

COMMIT;
