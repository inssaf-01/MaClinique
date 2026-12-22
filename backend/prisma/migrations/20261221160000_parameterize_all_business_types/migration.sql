BEGIN;

INSERT INTO "ParameterCategory" ("code", "label") VALUES
 ('ORGANIZATION_TYPE','Type d’établissement'), ('APPOINTMENT_STATUS','Statut de rendez-vous'),
 ('APPOINTMENT_REQUEST_STATUS','Statut de demande de rendez-vous'), ('CONSULTATION_STATUS','Statut de consultation'),
 ('OPERATION_STATUS','Statut d’opération'), ('OPERATION_TEAM_ROLE','Rôle d’équipe opératoire'),
 ('INVENTORY_TYPE','Type de matériel'), ('STOCK_MOVEMENT_TYPE','Type de mouvement de stock')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "Parameter" ("id","category","code","label","isActive","updatedAt") VALUES
 (gen_random_uuid(),'ORGANIZATION_TYPE','CABINET','Cabinet',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'ORGANIZATION_TYPE','HOSPITAL','Hôpital',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','PLANNED','Planifié',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','CONFIRMED','Confirmé',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','ARRIVED','Arrivé',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','IN_CONSULTATION','En consultation',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','COMPLETED','Terminé',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','CANCELLED','Annulé',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','NO_SHOW','Absent',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'APPOINTMENT_STATUS','ARCHIVED','Archivé',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'CONSULTATION_STATUS','DRAFT','Brouillon',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'CONSULTATION_STATUS','VALIDATED','Validée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','PLANNED','Planifiée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','CONFIRMED','Confirmée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','PREPARATION','Préparation',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','IN_PROGRESS','En cours',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','COMPLETED','Terminée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','CANCELLED','Annulée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'OPERATION_STATUS','POSTPONED','Reportée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'INVENTORY_TYPE','INSTRUMENT','Instrument',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'INVENTORY_TYPE','DEVICE','Dispositif',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'INVENTORY_TYPE','PROSTHESIS','Prothèse',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'INVENTORY_TYPE','CONSUMABLE','Consommable',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'INVENTORY_TYPE','EQUIPMENT','Équipement',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'STOCK_MOVEMENT_TYPE','INBOUND','Entrée',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'STOCK_MOVEMENT_TYPE','OUTBOUND','Sortie',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'STOCK_MOVEMENT_TYPE','RESERVATION','Réservation',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'STOCK_MOVEMENT_TYPE','RELEASE','Libération',true,CURRENT_TIMESTAMP),
 (gen_random_uuid(),'STOCK_MOVEMENT_TYPE','ADJUSTMENT','Ajustement',true,CURRENT_TIMESTAMP)
ON CONFLICT ("category","code","organizationId") DO NOTHING;
INSERT INTO "Parameter" ("id","category","code","label","isActive","updatedAt")
SELECT gen_random_uuid(), v.category, v.code, v.label, true, CURRENT_TIMESTAMP
FROM (VALUES
 ('APPOINTMENT_REQUEST_STATUS','PENDING','En attente'), ('APPOINTMENT_REQUEST_STATUS','PROPOSED','Proposée'), ('APPOINTMENT_REQUEST_STATUS','ACCEPTED','Acceptée'), ('APPOINTMENT_REQUEST_STATUS','DECLINED_BY_DOCTOR','Refusée par le médecin'), ('APPOINTMENT_REQUEST_STATUS','DECLINED_BY_PATIENT','Refusée par le patient'), ('APPOINTMENT_REQUEST_STATUS','CANCELLED','Annulée'),
 ('OPERATION_TEAM_ROLE','SURGEON','Chirurgien'), ('OPERATION_TEAM_ROLE','ANESTHESIOLOGIST','Anesthésiste'), ('OPERATION_TEAM_ROLE','INSTRUMENT_NURSE','Infirmier instrumentiste'), ('OPERATION_TEAM_ROLE','CIRCULATING_NURSE','Infirmier circulant'), ('OPERATION_TEAM_ROLE','ANESTHESIA_NURSE','Infirmier anesthésiste'), ('OPERATION_TEAM_ROLE','ASSISTANT','Assistant')
) AS v(category,code,label)
ON CONFLICT ("category","code","organizationId") DO NOTHING;

ALTER TABLE "Organization" ADD COLUMN "typeParameterId" UUID;
ALTER TABLE "Room" ADD COLUMN "typeParameterId" UUID;
ALTER TABLE "Appointment" ADD COLUMN "statusParameterId" UUID;
ALTER TABLE "AppointmentRequest" ADD COLUMN "statusParameterId" UUID;
ALTER TABLE "Consultation" ADD COLUMN "statusParameterId" UUID;
ALTER TABLE "PrescriptionItem" ADD COLUMN "dosageUnitParameterId" UUID, ADD COLUMN "frequencyParameterId" UUID, ADD COLUMN "durationParameterId" UUID;
ALTER TABLE "Operation" ADD COLUMN "statusParameterId" UUID;
ALTER TABLE "OperationTeam" ADD COLUMN "roleParameterId" UUID;
ALTER TABLE "InventoryItem" ADD COLUMN "typeParameterId" UUID;
ALTER TABLE "StockMovement" ADD COLUMN "typeParameterId" UUID;

UPDATE "Organization" o SET "typeParameterId"=p.id FROM "Parameter" p WHERE p.category='ORGANIZATION_TYPE' AND p.code=o.type::text AND p."organizationId" IS NULL;
UPDATE "Room" r SET "typeParameterId"=p.id FROM "Parameter" p WHERE p.category='ROOM_TYPE' AND p.code=r.type AND p."organizationId" IS NULL;
UPDATE "Appointment" a SET "statusParameterId"=p.id FROM "Parameter" p WHERE p.category='APPOINTMENT_STATUS' AND p.code=a.status::text AND p."organizationId" IS NULL;
UPDATE "AppointmentRequest" a SET "statusParameterId"=p.id FROM "Parameter" p WHERE p.category='APPOINTMENT_REQUEST_STATUS' AND p.code=a.status::text AND p."organizationId" IS NULL;
UPDATE "Consultation" c SET "statusParameterId"=p.id FROM "Parameter" p WHERE p.category='CONSULTATION_STATUS' AND p.code=c.status::text AND p."organizationId" IS NULL;
UPDATE "Operation" o SET "statusParameterId"=p.id FROM "Parameter" p WHERE p.category='OPERATION_STATUS' AND p.code=o.status::text AND p."organizationId" IS NULL;
UPDATE "InventoryItem" i SET "typeParameterId"=p.id FROM "Parameter" p WHERE p.category='INVENTORY_TYPE' AND p.code=i.type::text AND p."organizationId" IS NULL;
UPDATE "StockMovement" s SET "typeParameterId"=p.id FROM "Parameter" p WHERE p.category='STOCK_MOVEMENT_TYPE' AND p.code=s.type::text AND p."organizationId" IS NULL;

ALTER TABLE "Organization" ADD CONSTRAINT "Organization_typeParameterId_fkey" FOREIGN KEY ("typeParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Room" ADD CONSTRAINT "Room_typeParameterId_fkey" FOREIGN KEY ("typeParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_statusParameterId_fkey" FOREIGN KEY ("statusParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AppointmentRequest" ADD CONSTRAINT "AppointmentRequest_statusParameterId_fkey" FOREIGN KEY ("statusParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_statusParameterId_fkey" FOREIGN KEY ("statusParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_dosageUnitParameterId_fkey" FOREIGN KEY ("dosageUnitParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE, ADD CONSTRAINT "PrescriptionItem_frequencyParameterId_fkey" FOREIGN KEY ("frequencyParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE, ADD CONSTRAINT "PrescriptionItem_durationParameterId_fkey" FOREIGN KEY ("durationParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_statusParameterId_fkey" FOREIGN KEY ("statusParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OperationTeam" ADD CONSTRAINT "OperationTeam_roleParameterId_fkey" FOREIGN KEY ("roleParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_typeParameterId_fkey" FOREIGN KEY ("typeParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_typeParameterId_fkey" FOREIGN KEY ("typeParameterId") REFERENCES "Parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
