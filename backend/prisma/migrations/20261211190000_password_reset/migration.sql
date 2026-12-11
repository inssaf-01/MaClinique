BEGIN;

ALTER TABLE "User" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0;

CREATE TYPE "PasswordResetEventType" AS ENUM (
    'REQUESTED',
    'REQUEST_LIMITED',
    'DELIVERY_ACCEPTED',
    'DELIVERY_FAILED',
    'VERIFY_REJECTED',
    'VERIFY_LIMITED',
    'PASSWORD_RESET'
);

CREATE TABLE "PasswordResetChallenge" (
    "userId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "emailKey" CHAR(64) NOT NULL,
    "codeDigest" CHAR(64),
    "authVersion" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PasswordResetChallenge_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "PasswordResetChallenge_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PasswordResetEvent" (
    "id" UUID NOT NULL,
    "type" "PasswordResetEventType" NOT NULL,
    "userId" UUID,
    "challengeId" UUID,
    "emailKey" CHAR(64) NOT NULL,
    "ipKey" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordResetEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PasswordResetEvent_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PasswordResetChallenge_id_key" ON "PasswordResetChallenge"("id");
CREATE INDEX "PasswordResetEvent_emailKey_type_createdAt_idx" ON "PasswordResetEvent"("emailKey", "type", "createdAt");
CREATE INDEX "PasswordResetEvent_ipKey_type_createdAt_idx" ON "PasswordResetEvent"("ipKey", "type", "createdAt");
CREATE INDEX "PasswordResetEvent_userId_createdAt_idx" ON "PasswordResetEvent"("userId", "createdAt");
CREATE INDEX "PasswordResetEvent_createdAt_idx" ON "PasswordResetEvent"("createdAt");

COMMIT;
