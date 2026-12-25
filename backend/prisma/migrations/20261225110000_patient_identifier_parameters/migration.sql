INSERT INTO "ParameterCategory" ("code", "label", "labelEn")
VALUES ('PATIENT_IDENTIFIER_TYPE', 'Type d’identifiant patient', 'Patient identifier type')
ON CONFLICT ("code") DO UPDATE SET "label" = EXCLUDED."label", "labelEn" = EXCLUDED."labelEn";

INSERT INTO "Parameter" ("id", "category", "code", "label", "labelEn", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'PATIENT_IDENTIFIER_TYPE', 'CIN', 'CIN', 'National ID', true, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'PATIENT_IDENTIFIER_TYPE', 'PASSPORT', 'Passeport', 'Passport', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("category", "code", "organizationId") DO UPDATE SET "label" = EXCLUDED."label", "labelEn" = EXCLUDED."labelEn", "isActive" = true;
