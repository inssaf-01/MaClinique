ALTER TYPE "AppointmentType" ADD VALUE IF NOT EXISTS 'OPERATION';

ALTER TABLE "Operation" ADD COLUMN IF NOT EXISTS "appointmentId" UUID;

CREATE UNIQUE INDEX IF NOT EXISTS "Operation_appointmentId_key" ON "Operation"("appointmentId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Operation_appointmentId_fkey'
  ) THEN
    ALTER TABLE "Operation" ADD CONSTRAINT "Operation_appointmentId_fkey"
      FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
