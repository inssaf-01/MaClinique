BEGIN;

CREATE INDEX "Parameter_organizationId_idx" ON "Parameter"("organizationId");
CREATE INDEX "RolePermission_permissionId_idx" ON "RolePermission"("permissionId");
CREATE INDEX "PatientOrganization_portalUserId_idx" ON "PatientOrganization"("portalUserId");

CREATE INDEX "Appointment_patientId_startsAt_idx" ON "Appointment"("patientId", "startsAt");
CREATE INDEX "Appointment_departmentId_idx" ON "Appointment"("departmentId");
CREATE INDEX "Appointment_roomId_idx" ON "Appointment"("roomId");
CREATE INDEX "Appointment_medicalRecordId_idx" ON "Appointment"("medicalRecordId");
CREATE INDEX "AppointmentRequest_doctorId_idx" ON "AppointmentRequest"("doctorId");

CREATE INDEX "Consultation_organizationId_createdAt_idx" ON "Consultation"("organizationId", "createdAt");
CREATE INDEX "Consultation_patientId_organizationId_idx" ON "Consultation"("patientId", "organizationId");
CREATE INDEX "Consultation_doctorId_idx" ON "Consultation"("doctorId");
CREATE INDEX "Prescription_consultationId_idx" ON "Prescription"("consultationId");
CREATE INDEX "PrescriptionItem_prescriptionId_idx" ON "PrescriptionItem"("prescriptionId");
CREATE INDEX "PrescriptionItem_medicationId_idx" ON "PrescriptionItem"("medicationId");

CREATE INDEX "Operation_patientId_scheduledStart_idx" ON "Operation"("patientId", "scheduledStart");
CREATE INDEX "Operation_responsibleDoctorId_scheduledStart_idx" ON "Operation"("responsibleDoctorId", "scheduledStart");
CREATE INDEX "Operation_departmentId_idx" ON "Operation"("departmentId");
CREATE INDEX "Operation_consultationId_idx" ON "Operation"("consultationId");
CREATE INDEX "OperationTeam_operationId_idx" ON "OperationTeam"("operationId");
CREATE INDEX "OperationTeam_doctorId_operationId_idx" ON "OperationTeam"("doctorId", "operationId");
CREATE INDEX "OperationTeam_nurseId_idx" ON "OperationTeam"("nurseId");
CREATE INDEX "OperationMaterial_operationId_idx" ON "OperationMaterial"("operationId");
CREATE INDEX "OperationMaterial_inventoryItemId_idx" ON "OperationMaterial"("inventoryItemId");
CREATE INDEX "OperationMaterial_stockLotId_idx" ON "OperationMaterial"("stockLotId");
CREATE INDEX "OperationMedication_operationId_idx" ON "OperationMedication"("operationId");
CREATE INDEX "OperationMedication_medicationId_idx" ON "OperationMedication"("medicationId");
CREATE INDEX "OperationMedication_stockLotId_idx" ON "OperationMedication"("stockLotId");
CREATE INDEX "StockMovement_stockLotId_idx" ON "StockMovement"("stockLotId");
CREATE INDEX "AuditEvent_userId_idx" ON "AuditEvent"("userId");

COMMIT;
