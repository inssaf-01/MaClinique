ALTER TABLE "Department" ADD COLUMN "labelEn" TEXT;

UPDATE "Department"
SET "labelEn" = CASE "name"
  WHEN 'Cardiologie' THEN 'Cardiology'
  WHEN 'Urgences' THEN 'Emergency'
  WHEN 'Médecine générale' THEN 'General medicine'
  WHEN 'Chirurgie' THEN 'Surgery'
  ELSE "name"
END;
