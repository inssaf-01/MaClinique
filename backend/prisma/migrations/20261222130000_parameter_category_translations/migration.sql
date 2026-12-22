ALTER TABLE "ParameterCategory" ADD COLUMN "labelEn" TEXT;

UPDATE "ParameterCategory" SET "labelEn" = CASE "code"
  WHEN 'ROOM_TYPE' THEN 'Room type'
  WHEN 'APPOINTMENT_TYPE' THEN 'Appointment type'
  WHEN 'SERVICE_TYPE' THEN 'Department type'
  WHEN 'ORGANIZATION_TYPE' THEN 'Organization type'
  WHEN 'DOSAGE_UNIT' THEN 'Dosage unit'
  WHEN 'PRESCRIPTION_FREQUENCY' THEN 'Prescription frequency'
  WHEN 'PRESCRIPTION_DURATION' THEN 'Prescription duration'
  ELSE "label"
END;
