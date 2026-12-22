ALTER TABLE "Parameter" ADD COLUMN "labelEn" TEXT;
ALTER TYPE "PatientArchiveReason" ADD VALUE IF NOT EXISTS 'AUTOMATIC';
UPDATE "Parameter" SET "labelEn" = CASE "label"
  WHEN 'Opération' THEN 'Surgery' WHEN 'Suivi' THEN 'Follow-up' WHEN 'Contrôle' THEN 'Check-up'
  WHEN 'Urgence' THEN 'Emergency' WHEN 'Téléconsultation' THEN 'Teleconsultation'
  WHEN 'Salle de consultation' THEN 'Consultation room' WHEN 'Laboratoire' THEN 'Laboratory'
  WHEN 'Bloc opératoire' THEN 'Operating theatre' WHEN 'Urgences' THEN 'Emergency department'
  WHEN 'Médecine générale' THEN 'General medicine' WHEN 'Chirurgie' THEN 'Surgery'
  WHEN 'Soins infirmiers' THEN 'Nursing' WHEN 'Comprimé' THEN 'Tablet' WHEN 'Gélule' THEN 'Capsule'
  WHEN 'Cuillère' THEN 'Spoon' WHEN 'Toutes les 8 heures' THEN 'Every 8 hours' WHEN 'Au besoin' THEN 'As needed'
  WHEN '1 jour' THEN '1 day' WHEN '3 jours' THEN '3 days' WHEN '5 jours' THEN '5 days'
  WHEN '7 jours' THEN '7 days' WHEN '14 jours' THEN '14 days' WHEN '15 jours' THEN '15 days'
  WHEN '30 jours' THEN '30 days' WHEN '1 mois' THEN '1 month' ELSE "label" END;
