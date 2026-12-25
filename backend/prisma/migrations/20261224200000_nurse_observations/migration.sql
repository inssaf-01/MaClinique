CREATE TYPE "NurseObservationStatus" AS ENUM ('PENDING', 'ACKNOWLEDGED', 'COMPLETED');
CREATE TABLE "NurseObservation" (
  "id" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "nurseId" UUID NOT NULL,
  "doctorId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "status" "NurseObservationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NurseObservation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NurseObservation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "NurseObservation_nurseId_fkey" FOREIGN KEY ("nurseId") REFERENCES "Nurse"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "NurseObservation_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "NurseObservation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Nurse"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "NurseObservation_patientId_createdAt_idx" ON "NurseObservation"("patientId", "createdAt");
CREATE INDEX "NurseObservation_nurseId_status_createdAt_idx" ON "NurseObservation"("nurseId", "status", "createdAt");
CREATE INDEX "NurseObservation_doctorId_createdAt_idx" ON "NurseObservation"("doctorId", "createdAt");
