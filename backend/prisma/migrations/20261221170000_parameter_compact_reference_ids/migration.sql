BEGIN;

-- Les UUID restent les identifiants techniques du référentiel. Les tables
-- volumineuses peuvent utiliser referenceId (4 octets) pour leurs FK métier.
CREATE SEQUENCE IF NOT EXISTS "Parameter_referenceId_seq";
ALTER TABLE "Parameter" ADD COLUMN IF NOT EXISTS "referenceId" INTEGER;
ALTER TABLE "Parameter" ALTER COLUMN "referenceId" SET DEFAULT nextval('"Parameter_referenceId_seq"');
ALTER SEQUENCE "Parameter_referenceId_seq" OWNED BY "Parameter"."referenceId";
UPDATE "Parameter" SET "referenceId" = nextval('"Parameter_referenceId_seq"') WHERE "referenceId" IS NULL;
ALTER TABLE "Parameter" ALTER COLUMN "referenceId" SET NOT NULL;
ALTER TABLE "Parameter" ADD CONSTRAINT "Parameter_referenceId_key" UNIQUE ("referenceId");

COMMIT;
