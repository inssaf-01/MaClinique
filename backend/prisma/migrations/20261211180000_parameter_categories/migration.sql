BEGIN;

ALTER TABLE "Parameter" ALTER COLUMN "category" TYPE TEXT USING "category"::TEXT;
DROP TYPE "ParameterCategory";

CREATE TABLE "ParameterCategory" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    CONSTRAINT "ParameterCategory_pkey" PRIMARY KEY ("code")
);

INSERT INTO "ParameterCategory" ("code", "label") VALUES
    ('ORGANIZATION_TYPE', 'Type d’établissement'),
    ('APPOINTMENT_TYPE', 'Type de rendez-vous'),
    ('ROOM_TYPE', 'Type de salle'),
    ('SERVICE_TYPE', 'Type de service'),
    ('DOSAGE_UNIT', 'Unité de dosage'),
    ('PRESCRIPTION_FREQUENCY', 'Fréquence de prescription'),
    ('PRESCRIPTION_DURATION', 'Durée de prescription');

INSERT INTO "ParameterCategory" ("code", "label")
SELECT DISTINCT "category", "category" FROM "Parameter"
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "Parameter" ADD CONSTRAINT "Parameter_category_fkey"
    FOREIGN KEY ("category") REFERENCES "ParameterCategory"("code")
    ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
