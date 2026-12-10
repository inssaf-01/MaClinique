-- DropIndex
DROP INDEX "Appointment_medicalRecordId_idx";

-- DropIndex
DROP INDEX "Patient_isArchived_idx";

-- AlterTable
ALTER TABLE "MedicalRecord" ALTER COLUMN "updatedAt" DROP DEFAULT;
