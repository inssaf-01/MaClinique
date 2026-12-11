ALTER TABLE "PrescriptionItem" ADD COLUMN IF NOT EXISTS "quantity" NUMERIC(10, 2);
ALTER TABLE "PrescriptionItem" ALTER COLUMN "quantity" TYPE NUMERIC(10, 2) USING "quantity"::numeric;
