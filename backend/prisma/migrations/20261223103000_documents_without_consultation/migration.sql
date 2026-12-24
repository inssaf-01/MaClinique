ALTER TABLE "DocumentReference" ALTER COLUMN "consultationId" DROP NOT NULL;
ALTER TABLE "DocumentReference" DROP CONSTRAINT IF EXISTS "DocumentReference_consultationId_fkey";
ALTER TABLE "DocumentReference" ADD CONSTRAINT "DocumentReference_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "Consultation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
