ALTER TABLE "Patient" ADD COLUMN "cinHash" VARCHAR(64), ADD COLUMN "passportCodeHash" VARCHAR(64);
CREATE UNIQUE INDEX "Patient_cinHash_key" ON "Patient"("cinHash");
CREATE UNIQUE INDEX "Patient_passportCodeHash_key" ON "Patient"("passportCodeHash");
