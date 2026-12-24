INSERT INTO "ParameterCategory" ("code", "label", "labelEn")
VALUES ('DOCUMENT_TYPE', 'Type de document', 'Document type')
ON CONFLICT ("code") DO UPDATE SET "label" = EXCLUDED."label", "labelEn" = EXCLUDED."labelEn";
