-- Archivage réversible des patients sans suppression de leurs dossiers médicaux.
ALTER TABLE "Patient" ADD COLUMN "isArchived" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "Patient_isArchived_idx" ON "Patient"("isArchived");
