UPDATE "Parameter" SET "labelEn" = CASE "code"
  WHEN 'PRESCRIPTION' THEN 'Prescription'
  WHEN 'RESULT' THEN 'Exam result'
  WHEN 'REPORT' THEN 'Medical report'
  WHEN 'IMAGE' THEN 'Medical image'
  WHEN 'SCAN' THEN 'Scan'
  WHEN 'OTHER' THEN 'Other'
END
WHERE "category" = 'DOCUMENT_TYPE';
