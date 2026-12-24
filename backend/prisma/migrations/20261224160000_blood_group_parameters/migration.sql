INSERT INTO "ParameterCategory" ("code", "label", "labelEn", "description")
VALUES ('BLOOD_GROUP', 'Groupes sanguins', 'Blood groups', 'Valeurs paramétrables des groupes sanguins')
ON CONFLICT ("code") DO UPDATE SET "label" = EXCLUDED."label", "labelEn" = EXCLUDED."labelEn";

INSERT INTO "Parameter" ("id", "category", "code", "label", "labelEn", "isActive", "sortOrder", "createdAt", "updatedAt") VALUES
  (gen_random_uuid(), 'BLOOD_GROUP', 'A_POSITIVE', 'A+', 'A+', true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'A_NEGATIVE', 'A-', 'A-', true, 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'B_POSITIVE', 'B+', 'B+', true, 30, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'B_NEGATIVE', 'B-', 'B-', true, 40, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'AB_POSITIVE', 'AB+', 'AB+', true, 50, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'AB_NEGATIVE', 'AB-', 'AB-', true, 60, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'O_POSITIVE', 'O+', 'O+', true, 70, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'BLOOD_GROUP', 'O_NEGATIVE', 'O-', 'O-', true, 80, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("category", "code", "organizationId") DO UPDATE SET "label" = EXCLUDED."label", "labelEn" = EXCLUDED."labelEn", "isActive" = true, "sortOrder" = EXCLUDED."sortOrder";
