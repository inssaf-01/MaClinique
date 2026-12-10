-- Les éléments liés à un patient archivé restent conservés mais sont identifiables.
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';
ALTER TYPE "ConsultationStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';
ALTER TYPE "OperationStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';
