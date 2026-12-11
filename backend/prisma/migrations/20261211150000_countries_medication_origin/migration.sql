-- Référentiel des pays : un établissement peut être rattaché à plusieurs pays
-- et chaque médicament peut conserver son pays d'origine.
CREATE TABLE IF NOT EXISTS "Country" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Country_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Country_code_key" ON "Country"("code");
CREATE INDEX IF NOT EXISTS "Country_name_idx" ON "Country"("name");
CREATE INDEX IF NOT EXISTS "Country_isActive_name_idx" ON "Country"("isActive", "name");

INSERT INTO "Country" ("id", "code", "name", "isActive", "updatedAt") VALUES
  ('10000000-0000-4000-8000-000000000001', 'MA', 'Maroc', true, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000002', 'FR', 'France', true, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000003', 'ES', 'Espagne', true, CURRENT_TIMESTAMP),
  ('10000000-0000-4000-8000-000000000004', 'BE', 'Belgique', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name", "isActive" = EXCLUDED."isActive", "updatedAt" = CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS "OrganizationCountry" (
    "organizationId" UUID NOT NULL,
    "countryId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganizationCountry_pkey" PRIMARY KEY ("organizationId", "countryId"),
    CONSTRAINT "OrganizationCountry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrganizationCountry_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "OrganizationCountry_countryId_idx" ON "OrganizationCountry"("countryId");

-- Conserver un pays par défaut pour les établissements déjà existants.
INSERT INTO "OrganizationCountry" ("organizationId", "countryId")
SELECT o."id", '10000000-0000-4000-8000-000000000001'
FROM "Organization" o
ON CONFLICT ("organizationId", "countryId") DO NOTHING;

ALTER TABLE "Medication" ADD COLUMN IF NOT EXISTS "countryId" UUID;
CREATE INDEX IF NOT EXISTS "Medication_countryId_idx" ON "Medication"("countryId");
UPDATE "Medication" SET "countryId" = '10000000-0000-4000-8000-000000000001' WHERE "countryId" IS NULL;
ALTER TABLE "Medication" ALTER COLUMN "countryId" SET NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Medication_countryId_fkey') THEN
    ALTER TABLE "Medication"
      ADD CONSTRAINT "Medication_countryId_fkey"
      FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
